import test from "node:test";
import assert from "node:assert/strict";
import { registrationLegalEvidence } from "../src/legal-framework.js";
import { selectClubhouseCatalog } from "./clubhouse-progress.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("robustesse : identifiants d’URL, pagination, droits des proches, filigrane de synchro", {
  skip: testDatabaseUrl ? false : "TEST_DATABASE_URL non configurée",
}, async (t) => {
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.JWT_SECRET = "app-robustness-integration-secret-with-32-chars";
  process.env.CONTENT_ENCRYPTION_KEY = "app-robustness-content-key-with-at-least-32-bytes";

  const [{ app }, { initializeDatabase, pool }] = await Promise.all([
    import("./index.js"),
    import("./db.js"),
  ]);
  await initializeDatabase();
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.once("error", reject);
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await pool.end();
  });
  const api = async (path, { token, method = "GET", body } = {}) => {
    const response = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: {
        "X-Secret-Clubhouse-Client": "native",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, payload: await response.json().catch(() => ({})) };
  };
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const registration = await api("/auth/register", {
    method: "POST",
    body: {
      name: "Parent Robuste",
      email: `robuste-${suffix}@example.test`,
      password: "Parent-robuste-secret",
      legal: registrationLegalEvidence(),
    },
  });
  assert.equal(registration.status, 201, JSON.stringify(registration.payload));
  const token = registration.payload.token;
  const child = await api("/children", {
    token,
    method: "POST",
    body: { name: "Lou", age: 9, username: `lou-${suffix}`, color: "mint", password: "Enfant-secret" },
  });
  assert.equal(child.status, 201, JSON.stringify(child.payload));

  // 1. Un identifiant mal formé donne 404, jamais « Erreur interne. ».
  for (const path of ["/conversations/pas-un-uuid/messages", "/games/pas-un-uuid/moves", "/calls/pas-un-uuid"]) {
    const result = await api(path, { token, method: path.endsWith("moves") ? "POST" : "GET", body: path.endsWith("moves") ? {} : undefined });
    assert.equal(result.status, 404, `${path} → ${result.status}`);
  }

  // 2. La pagination ne saute aucun message créé dans la même milliseconde.
  const conversations = await api("/conversations", { token });
  const familyConversation = conversations.payload.conversations.find((item) => item.contact_id === child.payload.child.contactId);
  assert.ok(familyConversation);
  const sameInstant = await pool.query(
    `insert into messages(conversation_id,sender_id,body,created_at)
     select $1,$2,'Message '||serie,'2026-12-01T10:00:00.123456Z'::timestamptz
     from generate_series(1,5) serie
     returning id`,
    [familyConversation.id, registration.payload.account.id],
  );
  assert.equal(sameInstant.rowCount, 5);
  const seen = new Set();
  let before = "";
  for (let page = 0; page < 10; page += 1) {
    const result = await api(`/conversations/${familyConversation.id}/messages?limit=2${before ? `&before=${encodeURIComponent(before)}` : ""}`, { token });
    assert.equal(result.status, 200, JSON.stringify(result.payload));
    result.payload.messages.forEach((message) => seen.add(message.id));
    if (!result.payload.pageInfo.hasMore) break;
    before = result.payload.pageInfo.nextCursor;
  }
  for (const row of sameInstant.rows) assert.ok(seen.has(row.id), `message ${row.id} sauté par la pagination`);

  // 3. Un proche autorisé peut déposer une demande de droits (contrainte élargie).
  await pool.query(
    `insert into privacy_requests(subject_display_name,subject_role,request_type,due_at)
     values('Proche','relative','access',now()+interval '1 month')`,
  ).catch(async (error) => {
    if (error.code === "23502") {
      // Colonnes obligatoires supplémentaires : seule la contrainte de rôle nous intéresse ici.
      const constraint = await pool.query(
        "select pg_get_constraintdef(oid) as definition from pg_constraint where conname='privacy_requests_subject_role_check'",
      );
      assert.match(constraint.rows[0].definition, /relative/);
      return;
    }
    throw error;
  });

  // 4. Le filigrane de synchronisation n’avance pas au-delà d’une écriture en cours.
  const writer = await pool.connect();
  try {
    await writer.query("begin");
    const pending = await writer.query(
      "insert into messages(conversation_id,sender_id,body) values($1,$2,'En cours') returning id,sync_version",
      [familyConversation.id, registration.payload.account.id],
    );
    const pendingVersion = BigInt(pending.rows[0].sync_version);
    const childLogin = await api("/auth/login", { method: "POST", body: { username: `lou-${suffix}`, password: "Enfant-secret" } });
    const watermark = await api("/conversations", { token: childLogin.payload.token });
    assert.ok(BigInt(watermark.payload.syncCursor) < pendingVersion, "le filigrane ne doit pas dépasser une version non validée");
    await writer.query("commit");
    const synced = await api(`/conversations/sync?cursor=${watermark.payload.syncCursor}`, { token: childLogin.payload.token });
    assert.ok(synced.payload.messages.some((message) => message.id === pending.rows[0].id), "le message validé ensuite doit être synchronisé");
  } finally {
    await writer.query("rollback").catch(() => undefined);
    writer.release();
  }
  // Ces messages en clair ne servent qu’au test : on les retire pour ne pas
  // fausser les tests qui vérifient l’absence de contenu non chiffré.
  await pool.query("delete from messages where conversation_id=$1", [familyConversation.id]);

  const childToken = (await api("/auth/login", { method: "POST", body: { username: `lou-${suffix}`, password: "Enfant-secret" } })).payload.token;
  const childId = child.payload.child.id;
  // Horaires ouverts pour isoler chaque scénario de l’heure d’exécution.
  await pool.query(
    "update accounts set communication_schedule=jsonb_set(communication_schedule,'{enabled}','false'::jsonb) where id=$1",
    [childId],
  );

  // 5. Suppression d’un message : réservée à l’auteur, contenu effacé, trace synchronisée.
  const sent = await api(`/conversations/${familyConversation.id}/messages`, { token: childToken, method: "POST", body: { text: "Secret à effacer" } });
  assert.equal(sent.status, 201, JSON.stringify(sent.payload));
  const notAuthor = await api(`/conversations/${familyConversation.id}/messages/${sent.payload.message.id}`, { token, method: "DELETE" });
  assert.equal(notAuthor.status, 403);
  const deletion = await api(`/conversations/${familyConversation.id}/messages/${sent.payload.message.id}`, { token: childToken, method: "DELETE" });
  assert.equal(deletion.status, 200, JSON.stringify(deletion.payload));
  assert.ok(deletion.payload.message.deletedAt);
  assert.equal(deletion.payload.message.text, null);
  const stored = await pool.query(
    "select body,body_ciphertext,media_ciphertext,deleted_at from messages where id=$1",
    [sent.payload.message.id],
  );
  assert.equal(stored.rows[0].body_ciphertext, null);
  assert.equal(stored.rows[0].body, null);
  assert.ok(stored.rows[0].deleted_at);
  const parentPage = await api(`/conversations/${familyConversation.id}/messages`, { token });
  const tombstone = parentPage.payload.messages.find((message) => message.id === sent.payload.message.id);
  assert.ok(tombstone?.deletedAt && tombstone.text === null, "la trace vide doit être visible côté parent");

  // 6. Retrait d’une conversation : propre au compte, retour avec un nouveau message.
  const removal = await api(`/conversations/${familyConversation.id}`, { token: childToken, method: "DELETE" });
  assert.equal(removal.status, 204);
  const afterRemoval = await api("/conversations", { token: childToken });
  assert.ok(!afterRemoval.payload.conversations.some((item) => item.id === familyConversation.id));
  const parentStillSees = await api("/conversations", { token });
  assert.ok(parentStillSees.payload.conversations.some((item) => item.id === familyConversation.id));
  const newMessage = await api(`/conversations/${familyConversation.id}/messages`, { token, method: "POST", body: { text: "Coucou de retour" } });
  assert.equal(newMessage.status, 201, JSON.stringify(newMessage.payload));
  const reappeared = await api("/conversations", { token: childToken });
  assert.ok(reappeared.payload.conversations.some((item) => item.id === familyConversation.id));
  const childPage = await api(`/conversations/${familyConversation.id}/messages`, { token: childToken });
  assert.deepEqual(childPage.payload.messages.map((message) => message.id), [newMessage.payload.message.id]);

  // 7. Réponse automatique hors horaires, une seule fois par heure.
  await pool.query(
    `update accounts set communication_schedule=jsonb_set(jsonb_set(
       jsonb_set(communication_schedule,'{enabled}','true'::jsonb),
       '{messages}','{"enabled":true,"start":"00:00","end":"00:01"}'::jsonb),
       '{autoReply}','{"enabled":true,"message":"Je réponds plus tard."}'::jsonb)
     where id=$1`,
    [childId],
  );
  const blocked = await api(`/conversations/${familyConversation.id}/messages`, { token, method: "POST", body: { text: "Tu es là ?" } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.payload.autoReplySent, true);
  const blockedAgain = await api(`/conversations/${familyConversation.id}/messages`, { token, method: "POST", body: { text: "Et maintenant ?" } });
  assert.equal(blockedAgain.status, 403);
  assert.notEqual(blockedAgain.payload.autoReplySent, true);
  const automatic = await pool.query(
    "select count(*)::int as count from messages where conversation_id=$1 and sender_id=$2 and message_kind='automatic'",
    [familyConversation.id, childId],
  );
  assert.equal(automatic.rows[0].count, 1);
  await pool.query(
    "update accounts set communication_schedule=jsonb_set(communication_schedule,'{enabled}','false'::jsonb) where id=$1",
    [childId],
  );

  // 8. Limitation RGPD : personne ne peut écrire au compte limité.
  await pool.query("update accounts set processing_restricted_at=now() where id=$1", [childId]);
  const toRestricted = await api(`/conversations/${familyConversation.id}/messages`, { token, method: "POST", body: { text: "Bonjour" } });
  assert.equal(toRestricted.status, 403);
  assert.match(toRestricted.payload.error, /indisponible/);
  await pool.query("update accounts set processing_restricted_at=null where id=$1", [childId]);
  await pool.query("delete from messages where conversation_id=$1", [familyConversation.id]);

  // 9. Un défi sorti du catalogue de la semaine ne rapporte plus d’étoiles.
  const catalog = await pool.query(
    `select id,reward,kind,rotation_rank,fixed_catalog,daily_eligible,unlock_id
     from clubhouse_activities where active=true order by kind,rotation_rank,id`,
  );
  const today = (await pool.query("select (now() at time zone 'Europe/Paris')::date::text as today")).rows[0].today;
  const weekly = new Set(selectClubhouseCatalog(catalog.rows, today).map((activity) => activity.id));
  const clubhouse = await api("/clubhouse", { token: childToken });
  const dailyId = clubhouse.payload.clubhouse?.dailyChallenge?.activityId ?? clubhouse.payload.clubhouse?.dailyChallenge?.id;
  const outOfRotation = catalog.rows.find((activity) => !weekly.has(activity.id) && activity.id !== dailyId);
  if (outOfRotation) {
    const completion = await api(`/clubhouse/activities/${outOfRotation.id}/complete`, { token: childToken, method: "POST", body: {} });
    assert.equal(completion.status, 409, JSON.stringify(completion.payload));
  }
  const inRotation = [...weekly][0];
  const allowed = await api(`/clubhouse/activities/${inRotation}/complete`, { token: childToken, method: "POST", body: {} });
  assert.equal(allowed.status, 200, JSON.stringify(allowed.payload));
});
