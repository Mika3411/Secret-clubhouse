import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";

const testJwtSecret = "test-only-secret-with-more-than-thirty-two-characters";
process.env.JWT_SECRET = testJwtSecret;

const [{ app }, { pool }] = await Promise.all([
  import("./index.js"),
  import("./db.js"),
]);

const queryResult = (rows = []) => ({ rows, rowCount: rows.length });

async function startTestServer() {
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.once("error", reject);
  });
  return {
    server,
    baseUrl: `http://127.0.0.1:${server.address().port}`,
  };
}

async function stopTestServer(server) {
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

test("les routes applicatives protègent la connexion et la présence", async (t) => {
  const originalPoolQuery = pool.query;
  const { server, baseUrl } = await startTestServer();

  t.after(async () => {
    pool.query = originalPoolQuery;
    await stopTestServer(server);
  });

  await t.test("refuse une inscription qui ne transmet pas les preuves légales versionnées", async () => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Parent test",
        email: "parent-registration@example.test",
        password: "MotDePasseValide!",
      }),
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /conditions d’utilisation.*autorité parentale/i);
  });

  await t.test("connecte l’enfant par pseudo privé sans laisser son ID de contact verrouiller ce compte", async (subtest) => {
    const passwordHash = await bcrypt.hash("MotDePasseEnfant!", 4);
    const originalCompare = bcrypt.compare;
    const limiterState = new Map();
    const usernameLookups = [];
    let contactIdLookups = 0;
    bcrypt.compare = async (submittedPassword, storedHash) => (
      submittedPassword === "MotDePasseEnfant!" && storedHash === passwordHash
    );
    subtest.after(() => {
      bcrypt.compare = originalCompare;
    });

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.startsWith("select blocked_until from login_rate_limits")) {
        const now = Date.now();
        const activeBlocks = [
          limiterState.get(`identity:${params[0]}`)?.blockedUntil,
          limiterState.get(`ip:${params[1]}`)?.blockedUntil,
        ].filter((blockedUntil) => blockedUntil > now);
        const blockedUntil = activeBlocks.sort((first, second) => second - first)[0];
        return queryResult(blockedUntil ? [{ blocked_until: new Date(blockedUntil).toISOString() }] : []);
      }
      if (statement.startsWith("insert into login_rate_limits")) {
        const [scope, keyHash, windowSeconds, maxFailures, blockSeconds] = params;
        const stateKey = `${scope}:${keyHash}`;
        const now = Date.now();
        const existing = limiterState.get(stateKey);
        const windowExpired = !existing || existing.windowStartedAt <= now - (windowSeconds * 1000);
        const failureCount = windowExpired ? 1 : existing.failureCount + 1;
        const blockedUntil = existing?.blockedUntil > now
          ? existing.blockedUntil
          : failureCount >= maxFailures
            ? now + (blockSeconds * 1000)
            : null;
        limiterState.set(stateKey, {
          failureCount,
          windowStartedAt: windowExpired ? now : existing.windowStartedAt,
          blockedUntil,
        });
        return queryResult([{ blocked_until: blockedUntil ? new Date(blockedUntil).toISOString() : null }]);
      }
      if (statement.includes("role='child' and contact_id=$1")) {
        contactIdLookups += 1;
        return queryResult();
      }
      if (statement.includes("role='child' and lower(username)=$1")) {
        usernameLookups.push(params[0]);
        if (params[0] !== "lina.club") return queryResult();
        return queryResult([{
          id: "33333333-3333-4333-8333-333333333333",
          role: "child",
          email: null,
          contact_id: "SC-333-444-555",
          username: "lina.club",
          password_hash: passwordHash,
          display_name: "Lina",
          parent_id: "22222222-2222-4222-8222-222222222222",
          age: 9,
          avatar_color: "mint",
          status: "active",
          safety_settings: {},
          communication_schedule: {},
        }]);
      }
      if (statement.startsWith("delete from login_rate_limits where scope='identity'")) {
        limiterState.delete(`identity:${params[0]}`);
        return queryResult();
      }
      if (statement.startsWith("update accounts set last_activity_at=now()")) return queryResult();
      if (statement.startsWith("insert into security_events")) return queryResult();
      if (statement.startsWith("insert into auth_sessions")) {
        return queryResult([{
          id: "44444444-4444-4444-8444-444444444444",
          account_id: "33333333-3333-4333-8333-333333333333",
          client_type: "native",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: params[5],
          revoked_at: null,
        }]);
      }
      throw new Error(`Requête SQL inattendue pendant le test de connexion enfant : ${statement}`);
    };

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "SC-333-444-555",
          password: "MotDePasseEnfant!",
        }),
      });
      // Un identifiant de contact est refusé avant toute recherche ou tout
      // compteur : il ne peut ni authentifier ni verrouiller un pseudo.
      assert.equal(response.status, 400);
      const refusal = await response.json();
      assert.equal(refusal.contactIdLogin, true);
    }

    const validResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Secret-Clubhouse-Client": "native",
      },
      body: JSON.stringify({
        username: "Lina Club",
        password: "MotDePasseEnfant!",
      }),
    });
    const payload = await validResponse.json();
    assert.equal(validResponse.status, 200);
    assert.equal(payload.account.role, "child");
    assert.equal(payload.account.username, "lina.club");
    assert.equal(payload.account.schedule.timeZone, "Europe/Paris");
    assert.equal(typeof payload.token, "string");
    assert.equal(contactIdLookups, 0);
    assert.deepEqual(usernameLookups, ["lina.club"]);
  });

  await t.test("bloque une identité après cinq échecs sans continuer à lire le compte", async () => {
    const passwordHash = await bcrypt.hash("MotDePasseValide!", 4);
    const limiterState = new Map();
    let accountLookups = 0;

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.startsWith("select blocked_until from login_rate_limits")) {
        const now = Date.now();
        const activeBlocks = [
          limiterState.get(`identity:${params[0]}`)?.blockedUntil,
          limiterState.get(`ip:${params[1]}`)?.blockedUntil,
        ].filter((blockedUntil) => blockedUntil > now);
        const blockedUntil = activeBlocks.sort((first, second) => second - first)[0];
        return queryResult(blockedUntil ? [{ blocked_until: new Date(blockedUntil).toISOString() }] : []);
      }
      if (statement.startsWith("insert into login_rate_limits")) {
        const [scope, keyHash, windowSeconds, maxFailures, blockSeconds] = params;
        const stateKey = `${scope}:${keyHash}`;
        const now = Date.now();
        const existing = limiterState.get(stateKey);
        const windowExpired = !existing || existing.windowStartedAt <= now - (windowSeconds * 1000);
        const failureCount = windowExpired ? 1 : existing.failureCount + 1;
        const blockedUntil = existing?.blockedUntil > now
          ? existing.blockedUntil
          : failureCount >= maxFailures
            ? now + (blockSeconds * 1000)
            : null;
        limiterState.set(stateKey, {
          failureCount,
          windowStartedAt: windowExpired ? now : existing.windowStartedAt,
          blockedUntil,
        });
        return queryResult([{ blocked_until: blockedUntil ? new Date(blockedUntil).toISOString() : null }]);
      }
      if (statement.startsWith("delete from login_rate_limits where scope='identity'")) {
        limiterState.delete(`identity:${params[0]}`);
        return queryResult();
      }
      if (statement.startsWith("insert into security_events")) return queryResult();
      if (statement.includes("select * from accounts where role='parent' and email=$1")) {
        accountLookups += 1;
        return queryResult([{
          id: "11111111-1111-4111-8111-111111111111",
          role: "parent",
          email: params[0],
          contact_id: "SC-100-200-300",
          password_hash: passwordHash,
          display_name: "Parent test",
        }]);
      }
      throw new Error(`Requête SQL inattendue pendant le test de connexion : ${statement}`);
    };

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "parent@example.test", password: "incorrect" }),
      });
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), { error: "Identifiants incorrects." });
    }

    const thresholdResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "parent@example.test", password: "incorrect" }),
    });
    assert.equal(thresholdResponse.status, 429);
    assert.match(thresholdResponse.headers.get("retry-after") ?? "", /^\d+$/);
    assert.deepEqual(await thresholdResponse.json(), { error: "Trop de tentatives. Réessayez plus tard." });

    const blockedResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "parent@example.test", password: "MotDePasseValide!" }),
    });
    assert.equal(blockedResponse.status, 429);
    assert.equal(accountLookups, 5);
  });

  await t.test("bloque une même adresse IP qui essaie trop d’identités", async () => {
    const passwordHash = await bcrypt.hash("MotDePasseValide!", 4);
    const limiterState = new Map();
    let accountLookups = 0;

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.startsWith("select blocked_until from login_rate_limits")) {
        const now = Date.now();
        const activeBlocks = [
          limiterState.get(`identity:${params[0]}`)?.blockedUntil,
          limiterState.get(`ip:${params[1]}`)?.blockedUntil,
        ].filter((blockedUntil) => blockedUntil > now);
        const blockedUntil = activeBlocks.sort((first, second) => second - first)[0];
        return queryResult(blockedUntil ? [{ blocked_until: new Date(blockedUntil).toISOString() }] : []);
      }
      if (statement.startsWith("insert into login_rate_limits")) {
        const [scope, keyHash, windowSeconds, maxFailures, blockSeconds] = params;
        const stateKey = `${scope}:${keyHash}`;
        const now = Date.now();
        const existing = limiterState.get(stateKey);
        const windowExpired = !existing || existing.windowStartedAt <= now - (windowSeconds * 1000);
        const failureCount = windowExpired ? 1 : existing.failureCount + 1;
        const blockedUntil = existing?.blockedUntil > now
          ? existing.blockedUntil
          : failureCount >= maxFailures
            ? now + (blockSeconds * 1000)
            : null;
        limiterState.set(stateKey, {
          failureCount,
          windowStartedAt: windowExpired ? now : existing.windowStartedAt,
          blockedUntil,
        });
        return queryResult([{ blocked_until: blockedUntil ? new Date(blockedUntil).toISOString() : null }]);
      }
      if (statement.startsWith("insert into security_events")) return queryResult();
      if (statement.includes("select * from accounts where role='parent' and email=$1")) {
        accountLookups += 1;
        return queryResult([{
          id: "11111111-1111-4111-8111-111111111111",
          role: "parent",
          email: params[0],
          contact_id: "SC-100-200-300",
          password_hash: passwordHash,
          display_name: "Parent test",
        }]);
      }
      throw new Error(`Requête SQL inattendue pendant le test de limitation IP : ${statement}`);
    };

    for (let attempt = 1; attempt <= 24; attempt += 1) {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: `essai-${attempt}@example.test`, password: "incorrect" }),
      });
      assert.equal(response.status, 401);
      await response.body.cancel();
    }

    const thresholdResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "essai-25@example.test", password: "incorrect" }),
    });
    assert.equal(thresholdResponse.status, 429);
    await thresholdResponse.body.cancel();

    const blockedResponse = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "nouvelle-identite@example.test", password: "MotDePasseValide!" }),
    });
    assert.equal(blockedResponse.status, 429);
    await blockedResponse.body.cancel();
    assert.equal(accountLookups, 25);
  });

  await t.test("efface la limitation de l’identité après une connexion valide", async () => {
    const passwordHash = await bcrypt.hash("MotDePasseValide!", 4);
    let identityCleared = false;

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.startsWith("select blocked_until from login_rate_limits")) return queryResult();
      if (statement.includes("select * from accounts where role='parent' and email=$1")) {
        return queryResult([{
          id: "22222222-2222-4222-8222-222222222222",
          role: "parent",
          email: params[0],
          contact_id: "SC-101-201-301",
          password_hash: passwordHash,
          display_name: "Parent valide",
        }]);
      }
      if (statement.startsWith("delete from login_rate_limits where scope='identity'")) {
        identityCleared = true;
        return queryResult();
      }
      if (statement.startsWith("update accounts set last_activity_at=now()")) return queryResult();
      if (statement.startsWith("insert into security_events")) return queryResult();
      if (statement.startsWith("insert into auth_sessions")) return queryResult();
      throw new Error(`Requête SQL inattendue pendant le test de connexion valide : ${statement}`);
    };

    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Secret-Clubhouse-Client": "native",
      },
      body: JSON.stringify({ email: "valide@example.test", password: "MotDePasseValide!" }),
    });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.equal(payload.account.email, "valide@example.test");
    assert.equal(typeof payload.token, "string");
    assert.equal(identityCleared, true);
  });

  await t.test("la connexion web utilise un cookie HttpOnly SameSite sans jeton JSON puis le logout révoque la session", async () => {
    const passwordHash = await bcrypt.hash("MotDePasseValide!", 4);
    const accountId = "77777777-7777-4777-8777-777777777777";
    const sessionId = "88888888-8888-4888-8888-888888888888";
    const originalNodeEnv = process.env.NODE_ENV;
    let sessionHash = "";
    let revoked = false;

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.startsWith("select blocked_until from login_rate_limits")) return queryResult();
      if (statement.includes("select * from accounts where role='parent' and email=$1")) {
        return queryResult([{
          id: accountId,
          role: "parent",
          email: params[0],
          contact_id: "SC-707-808-909",
          password_hash: passwordHash,
          display_name: "Parent cookie",
        }]);
      }
      if (statement.startsWith("delete from login_rate_limits where scope='identity'")) return queryResult();
      if (statement.startsWith("update accounts set last_activity_at=now()")) return queryResult();
      if (statement.startsWith("insert into security_events")) return queryResult();
      if (statement.startsWith("insert into auth_sessions")) {
        sessionHash = params[1];
        return queryResult([{
          id: sessionId,
          account_id: accountId,
          client_type: "web",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: params[5],
          revoked_at: null,
        }]);
      }
      if (statement.includes("where session.token_hash=$1")) {
        assert.equal(params[0], sessionHash);
        return revoked
          ? queryResult()
          : queryResult([{
              id: sessionId,
              account_id: accountId,
              role: "parent",
              client_type: "web",
              device_id: null,
              created_at: new Date().toISOString(),
              expires_at: new Date(Date.now() + 300_000).toISOString(),
              revoked_at: null,
            }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        return queryResult([{ processing_restricted_at: null, processing_restriction_reason: null }]);
      }
      if (statement.startsWith("update auth_sessions set expires_at=")) {
        assert.equal(params[0], sessionHash);
        return queryResult([{
          id: sessionId,
          account_id: accountId,
          client_type: "web",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: params[2],
          revoked_at: null,
        }]);
      }
      if (statement.startsWith("update auth_sessions set revoked_at=")) {
        assert.equal(params[0], sessionHash);
        assert.equal(params[2], "logout");
        revoked = true;
        return queryResult([{
          id: sessionId,
          account_id: accountId,
          client_type: "web",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: params[1],
        }]);
      }
      throw new Error(`Requête SQL inattendue pendant le test de session web : ${statement}`);
    };

    process.env.NODE_ENV = "production";
    try {
      const loginResponse = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "cookie@example.test",
          password: "MotDePasseValide!",
        }),
      });
      const setCookie = loginResponse.headers.get("set-cookie") ?? "";
      const cookiePair = setCookie.split(";", 1)[0];
      const rawSessionToken = cookiePair.slice(cookiePair.indexOf("=") + 1);
      const loginText = await loginResponse.text();
      const loginPayload = JSON.parse(loginText);

      assert.equal(loginResponse.status, 200);
      assert.match(setCookie, /^__Host-sc_session=[A-Za-z0-9_-]{43};/);
      assert.match(setCookie, /; HttpOnly(?:;|$)/);
      assert.match(setCookie, /; SameSite=Lax(?:;|$)/);
      assert.match(setCookie, /; Secure(?:;|$)/);
      assert.equal(Object.hasOwn(loginPayload, "token"), false);
      assert.equal(loginText.includes(rawSessionToken), false);
      assert.match(sessionHash, /^[a-f0-9]{64}$/);

      const logoutResponse = await fetch(`${baseUrl}/api/auth/logout`, {
        method: "POST",
        headers: {
          Cookie: cookiePair,
          Origin: baseUrl,
          "Sec-Fetch-Site": "same-origin",
        },
      });
      const clearedCookie = logoutResponse.headers.get("set-cookie") ?? "";

      assert.equal(logoutResponse.status, 204);
      assert.equal(revoked, true);
      assert.match(clearedCookie, /(?:^|, )__Host-sc_session=;/);
      assert.match(clearedCookie, /Max-Age=0/);
      assert.match(clearedCookie, /HttpOnly/);
      assert.match(clearedCookie, /SameSite=Lax/);

      const afterLogout = await fetch(`${baseUrl}/api/me`, {
        headers: { Cookie: cookiePair },
      });
      assert.equal(afterLogout.status, 401);
    } finally {
      if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalNodeEnv;
    }
  });

  await t.test("une erreur interne sentinelle n’est jamais renvoyée au client", async () => {
    const sentinel = "POSTGRES_INTERNE_SENTINEL_password=secret_table=messages";
    const internalError = new Error(sentinel);
    internalError.statusCode = 400;
    internalError.detail = `select contenu_prive from messages -- ${sentinel}`;
    const originalConsoleError = console.error;

    pool.query = async () => {
      throw internalError;
    };
    console.error = () => undefined;
    try {
      const response = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "erreur@example.test",
          password: "MotDePasseValide!",
        }),
      });
      const responseText = await response.text();
      const payload = JSON.parse(responseText);

      assert.equal(response.status, 500);
      assert.equal(payload.error, "Erreur interne.");
      assert.match(payload.requestId, /^[0-9a-f-]{36}$/i);
      assert.equal(responseText.includes(sentinel), false);
      assert.equal(responseText.includes("select contenu_prive"), false);
    } finally {
      console.error = originalConsoleError;
    }
  });

  await t.test("refuse en HTTP un faux message vocal avant toute insertion", async () => {
    const accountId = "99999999-9999-4999-8999-999999999999";
    const conversationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    let membershipChecks = 0;

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.includes("from auth_sessions session")) {
        return queryResult([{
          id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
          account_id: accountId,
          client_type: "native",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: null,
          role: "parent",
        }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        return queryResult([{ processing_restricted_at: null, processing_restriction_reason: null }]);
      }
      if (statement.startsWith("select 1 from conversation_members member")) {
        membershipChecks += 1;
        assert.deepEqual(params, [accountId, conversationId]);
        return queryResult([{ "?column?": 1 }]);
      }
      if (statement.includes("from family_conversations family_conversation")
        && statement.includes("family_trusted_adult_children")) {
        return queryResult();
      }
      // Fermeture par défaut d’une conversation enfant–proche non enregistrée :
      // aucun proche autorisé n’est membre de cette conversation parent–enfant.
      if (statement.includes("from conversation_members adult_member")
        && statement.includes("adult.role='relative'")) {
        assert.deepEqual(params, [conversationId]);
        return queryResult();
      }
      if (statement.includes("from conversation_members member join accounts account")) {
        assert.deepEqual(params, [conversationId]);
        return queryResult();
      }
      // Aucun participant n’est sous limitation RGPD ni bloqué dans ce scénario.
      if (statement.includes("from conversation_members restricted_member")
      || statement.startsWith("select 1 from account_blocks block join conversation_members blocker_member")) {
        return queryResult();
      }
      throw new Error(`Requête SQL inattendue pendant le test du message vocal : ${statement}`);
    };

    const form = new FormData();
    form.append(
      "media",
      new Blob(["contenu qui n'est pas un fichier audio"], { type: "audio/wav" }),
      "message-vocal.wav",
    );
    const token = Buffer.alloc(32, 9).toString("base64url");
    const response = await fetch(`${baseUrl}/api/conversations/${conversationId}/media`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Secret-Clubhouse-Client": "native",
      },
      body: form,
    });
    const payload = await response.json();

    assert.equal(response.status, 415);
    assert.match(payload.error, /contenu du média n’est pas reconnu/i);
    assert.equal(membershipChecks, 1);
  });

  await t.test("bloque la mutation du consentement quand le traitement RGPD est restreint", async () => {
    const accountId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    let queryCount = 0;

    pool.query = async (sql) => {
      queryCount += 1;
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.includes("from auth_sessions session")) {
        return queryResult([{
          id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          account_id: accountId,
          client_type: "native",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: null,
          role: "parent",
        }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        return queryResult([{
          processing_restricted_at: new Date().toISOString(),
          processing_restriction_reason: "Demande de limitation en cours",
        }]);
      }
      throw new Error(`La route restreinte a poursuivi son traitement : ${statement}`);
    };

    const token = Buffer.alloc(32, 10).toString("base64url");
    const response = await fetch(`${baseUrl}/api/privacy/notification-consent`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Secret-Clubhouse-Client": "native",
      },
      body: JSON.stringify({ agreed: true }),
    });
    const payload = await response.json();

    assert.equal(response.status, 423);
    assert.equal(payload.processingRestricted, true);
    assert.equal(queryCount, 2);
  });

  await t.test("omet la présence d’un identifiant sans relation autorisée", async () => {
    const accountId = "33333333-3333-4333-8333-333333333333";
    const authorizedContactId = "SC-111-222-333";
    const unrelatedContactId = "SC-444-555-666";
    let presenceQuery = "";

    pool.query = async (sql, params = []) => {
      const statement = String(sql);
      if (statement.includes("where session.token_hash=$1")) {
        return queryResult([{
          id: "55555555-5555-4555-8555-555555555555",
          account_id: accountId,
          client_type: "native",
          device_id: null,
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: null,
          role: "parent",
        }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        assert.deepEqual(params, [accountId]);
        return queryResult([{ processing_restricted_at: null, processing_restriction_reason: null }]);
      }
      presenceQuery = statement;
      assert.deepEqual(params, [[authorizedContactId, unrelatedContactId], accountId, false, false]);
      return queryResult([{
        contact_id: authorizedContactId,
        role: "parent",
        status: "active",
        processing_restricted_at: null,
        connected: true,
        recently_online: true,
        background_reachable: false,
      }]);
    };

    const unauthenticated = await fetch(`${baseUrl}/api/presence?contactIds=${authorizedContactId}`);
    assert.equal(unauthenticated.status, 401);

    const token = Buffer.alloc(32, 7).toString("base64url");
    const response = await fetch(
      `${baseUrl}/api/presence?contactIds=${authorizedContactId},${unrelatedContactId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Secret-Clubhouse-Client": "native",
        },
      },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      presence: {
        [authorizedContactId]: {
          state: "online",
          connected: true,
          online: true,
          canCall: true,
        },
      },
    });
    assert.match(presenceQuery, /contact_relationships/);
    assert.match(presenceQuery, /family_memberships/);
    assert.match(presenceQuery, /family_children/);
    assert.match(presenceQuery, /join authorized_accounts/);
  });

  await t.test("un participant peut arrêter une partie pour les deux joueurs", async (subtest) => {
    const playerOneId = "12345678-1234-4234-8234-123456789012";
    const playerTwoId = "87654321-4321-4321-8321-210987654321";
    const outsiderId = "99999999-9999-4999-8999-999999999999";
    const gameId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const originalPoolConnect = pool.connect;
    let authenticatedId = outsiderId;
    let gameStopped = false;
    let updateCount = 0;
    subtest.after(() => {
      pool.connect = originalPoolConnect;
    });

    pool.query = async (sql) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.includes("from auth_sessions session")) {
        return queryResult([{
          id: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
          account_id: authenticatedId,
          client_type: "native",
          device_id: "device.test.game",
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: null,
          role: "parent",
        }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        return queryResult([{ processing_restricted_at: null, processing_restriction_reason: null }]);
      }
      throw new Error(`Requête SQL globale inattendue pendant l’arrêt de partie : ${statement}`);
    };

    const gameRow = () => ({
      id: gameId,
      game_type: "connect_four",
      player_one_id: playerOneId,
      player_two_id: playerTwoId,
      invited_by: playerOneId,
      status: gameStopped ? "cancelled" : "active",
      board: Array(42).fill(0),
      current_player_id: gameStopped ? null : playerOneId,
      winner_id: null,
      player_one_name: "Parent joueur",
      player_two_name: "Enfant joueur",
      player_one_contact_id: "SC-111-222-333",
      player_two_contact_id: "SC-444-555-666",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const client = {
      async query(sql, params = []) {
        const statement = String(sql).replace(/\s+/g, " ").trim();
        if (statement === "begin" || statement === "commit" || statement === "rollback") return queryResult();
        if (statement === "select * from game_sessions where id=$1 for update") {
          assert.deepEqual(params, [gameId]);
          return queryResult([gameRow()]);
        }
        if (statement.startsWith("update game_sessions set status='cancelled'")) {
          assert.deepEqual(params, [gameId]);
          assert.match(statement, /current_player_id=null,winner_id=null/u);
          gameStopped = true;
          updateCount += 1;
          return queryResult();
        }
        if (statement.includes("from game_sessions g join accounts p1")) {
          assert.deepEqual(params, [gameId]);
          return queryResult([gameRow()]);
        }
        throw new Error(`Requête SQL transactionnelle inattendue pendant l’arrêt de partie : ${statement}`);
      },
      release() {},
    };
    pool.connect = async () => client;

    const stopRequest = () => fetch(`${baseUrl}/api/games/${gameId}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${Buffer.alloc(32, 12).toString("base64url")}`,
        "Content-Type": "application/json",
        "X-Secret-Clubhouse-Client": "native",
      },
      body: JSON.stringify({ action: "stop" }),
    });

    const outsiderResponse = await stopRequest();
    assert.equal(outsiderResponse.status, 404);
    assert.equal(updateCount, 0);

    authenticatedId = playerOneId;
    const participantResponse = await stopRequest();
    const payload = await participantResponse.json();
    assert.equal(participantResponse.status, 200);
    assert.equal(payload.game.status, "cancelled");
    assert.equal(payload.game.current_player_id, null);
    assert.equal(updateCount, 1);
  });

  await t.test("renvoie le score victoires/défaites par adversaire à partir des parties terminées", async () => {
    const viewerId = "12345678-1234-4234-8234-123456789012";
    let scoreParams = null;
    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.includes("from auth_sessions session")) {
        return queryResult([{
          id: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
          account_id: viewerId,
          client_type: "native",
          device_id: "device.test.score",
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: null,
          role: "parent",
        }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        return queryResult([{ processing_restricted_at: null, processing_restriction_reason: null }]);
      }
      if (statement.includes("count(*) filter (where g.winner_id=$1)")) {
        assert.match(statement, /g\.status='completed'/u);
        scoreParams = params;
        assert.match(statement, /group by opponent\.contact_id,g\.game_type/u);
        return queryResult([
          { contact_id: "SC-444-555-666", game_type: "connect_four", wins: 2, losses: 1, draws: 0 },
          { contact_id: "SC-444-555-666", game_type: "tic_tac_toe", wins: 1, losses: 1, draws: 1 },
          { contact_id: "SC-777-888-999", game_type: "naval_battle", wins: 0, losses: 2, draws: 0 },
        ]);
      }
      if (statement.includes("from game_sessions g join accounts p1")) return queryResult([]);
      throw new Error(`Requête SQL inattendue pendant la lecture des scores : ${statement}`);
    };

    const response = await fetch(`${baseUrl}/api/games`, {
      headers: {
        Authorization: `Bearer ${Buffer.alloc(32, 13).toString("base64url")}`,
        "X-Secret-Clubhouse-Client": "native",
      },
    });
    const payload = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(scoreParams, [viewerId]);
    assert.deepEqual(payload.games, []);
    assert.deepEqual(payload.scores, [
      { contactId: "SC-444-555-666", wins: 3, losses: 2, draws: 1 },
      { contactId: "SC-777-888-999", wins: 0, losses: 2, draws: 0 },
    ]);
    assert.deepEqual(payload.record, {
      total: { wins: 3, losses: 4, draws: 1 },
      byGameType: {
        connect_four: { wins: 2, losses: 1, draws: 0 },
        tic_tac_toe: { wins: 1, losses: 1, draws: 1 },
        naval_battle: { wins: 0, losses: 2, draws: 0 },
      },
    });
  });

  await t.test("refuse de créer un appel quand le destinataire est réellement déconnecté", async (subtest) => {
    const callerId = "12345678-1234-4234-8234-123456789012";
    const calleeId = "87654321-4321-4321-8321-210987654321";
    const conversationId = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const originalPoolConnect = pool.connect;
    let rolledBack = false;
    let insertedCall = false;
    subtest.after(() => {
      pool.connect = originalPoolConnect;
    });

    pool.query = async (sql, params = []) => {
      const statement = String(sql).replace(/\s+/g, " ").trim();
      if (statement.includes("from auth_sessions session")) {
        return queryResult([{
          id: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",
          account_id: callerId,
          client_type: "native",
          device_id: "device.test.caller",
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 300_000).toISOString(),
          revoked_at: null,
          role: "parent",
        }]);
      }
      if (statement.includes("select processing_restricted_at,processing_restriction_reason from accounts")) {
        return queryResult([{ processing_restricted_at: null, processing_restriction_reason: null }]);
      }
      if (statement.startsWith("select 1 from conversation_members member")) {
        assert.deepEqual(params, [callerId, conversationId]);
        return queryResult([{ "?column?": 1 }]);
      }
      throw new Error(`Requête SQL globale inattendue pendant le test d’appel : ${statement}`);
    };

    const client = {
      async query(sql, params = []) {
        const statement = String(sql).replace(/\s+/g, " ").trim();
        if (statement === "begin") return queryResult();
        if (statement === "rollback") {
          rolledBack = true;
          return queryResult();
        }
        if (statement.startsWith("update call_sessions set status='missed'")) return queryResult();
        if (statement.includes("from conversation_members member join accounts account")) {
          assert.deepEqual(params, [conversationId]);
          return queryResult([
            {
              id: callerId,
              role: "parent",
              display_name: "Parent appelant",
              contact_id: "SC-111-222-333",
              status: "active",
              safety_settings: {},
              communication_schedule: {},
            },
            {
              id: calleeId,
              role: "parent",
              display_name: "Parent déconnecté",
              contact_id: "SC-444-555-666",
              status: "active",
              safety_settings: {},
              communication_schedule: {},
            },
          ]);
        }
        if (statement.includes("from accounts account") && statement.includes("where account.id=$1")) {
          assert.deepEqual(params, [calleeId, false, false]);
          return queryResult([{
            role: "parent",
            status: "active",
            processing_restricted_at: null,
            connected: false,
            recently_online: false,
            background_reachable: false,
          }]);
        }
        if (statement.includes("from family_conversations family_conversation")
          && statement.includes("family_trusted_adult_children")) {
          return queryResult();
        }
        if (statement.includes("from conversation_members adult_member")
          && statement.includes("adult.role='relative'")) {
          return queryResult();
        }
        if (statement.startsWith("insert into call_sessions")) {
          insertedCall = true;
          return queryResult();
        }
        // Aucun participant n’est sous limitation RGPD ni bloqué dans ce scénario.
        if (statement.includes("from conversation_members restricted_member")
      || statement.startsWith("select 1 from account_blocks block join conversation_members blocker_member")) {
          return queryResult();
        }
        throw new Error(`Requête SQL transactionnelle inattendue pendant le test d’appel : ${statement}`);
      },
      release() {},
    };
    pool.connect = async () => client;

    const token = Buffer.alloc(32, 11).toString("base64url");
    const response = await fetch(`${baseUrl}/api/conversations/${conversationId}/calls`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "X-Secret-Clubhouse-Client": "native",
      },
      body: JSON.stringify({ callType: "video" }),
    });
    const payload = await response.json();

    assert.equal(response.status, 409);
    assert.match(payload.error, /déconnectée/u);
    assert.equal(rolledBack, true);
    assert.equal(insertedCall, false);
  });
});
