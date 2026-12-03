import test from "node:test";
import assert from "node:assert/strict";
import { registrationLegalEvidence } from "../src/legal-framework.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("bloquer / débloquer un contact : enfant et parent, dans les deux sens, jamais la famille", {
  skip: testDatabaseUrl ? false : "TEST_DATABASE_URL non configurée",
}, async (t) => {
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.JWT_SECRET = "contact-blocks-integration-secret-with-32-chars";
  process.env.CONTENT_ENCRYPTION_KEY = "contact-blocks-content-key-with-at-least-32-bytes";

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
  const registerFamily = async (label, childLabels) => {
    const registration = await api("/auth/register", {
      method: "POST",
      body: {
        name: `Parent ${label}`,
        email: `blocage-${label}-${suffix}@example.test`,
        password: `Parent-${label}-secret`,
        legal: registrationLegalEvidence(),
      },
    });
    assert.equal(registration.status, 201, JSON.stringify(registration.payload));
    const children = [];
    for (const childLabel of childLabels) {
      const username = `bloc-${childLabel}-${suffix}`;
      const creation = await api("/children", {
        token: registration.payload.token,
        method: "POST",
        body: { name: `Enfant ${childLabel}`, age: 10, username, color: "mint", password: "Enfant-secret" },
      });
      assert.equal(creation.status, 201, JSON.stringify(creation.payload));
      const login = await api("/auth/login", { method: "POST", body: { username, password: "Enfant-secret" } });
      children.push({ ...creation.payload.child, token: login.payload.token });
    }
    await pool.query(
      "update accounts set communication_schedule=jsonb_set(communication_schedule,'{enabled}','false'::jsonb) where id=any($1::uuid[])",
      [children.map((child) => child.id)],
    );
    return { token: registration.payload.token, account: registration.payload.account, children };
  };

  const familyA = await registerFamily("a", ["a1", "a2"]);
  const familyB = await registerFamily("b", ["b1"]);
  const [childA, siblingA] = familyA.children;
  const [childB] = familyB.children;

  const request = await api("/contact-requests", {
    token: familyA.token,
    method: "POST",
    body: { requesterContactId: childA.contactId, contactId: childB.contactId },
  });
  assert.equal(request.status, 201, JSON.stringify(request.payload));
  const approval = await api(`/contact-requests/${request.payload.request.id}`, {
    token: familyB.token,
    method: "PATCH",
    body: { action: "accept" },
  });
  assert.equal(approval.status, 200, JSON.stringify(approval.payload));
  const conversationId = approval.payload.request.conversationId;
  const send = (child, text) => api(`/conversations/${conversationId}/messages`, { token: child.token, method: "POST", body: { text } });
  assert.equal((await send(childB, "Salut !")).status, 201);

  // La famille et les proches ne peuvent pas être bloqués par ce moyen.
  const siblingBlock = await api("/blocks", { token: childA.token, method: "POST", body: { contactId: siblingA.contactId } });
  assert.equal(siblingBlock.status, 400);
  const parentBlock = await api("/blocks", { token: childA.token, method: "POST", body: { contactId: familyA.account.contactId } });
  assert.equal(parentBlock.status, 400);

  // L’enfant bloque son ami : plus rien ne passe, dans un sens comme dans l’autre.
  const block = await api("/blocks", { token: childA.token, method: "POST", body: { contactId: childB.contactId } });
  assert.equal(block.status, 200, JSON.stringify(block.payload));
  const fromBlocked = await send(childB, "Tu es là ?");
  assert.equal(fromBlocked.status, 403);
  assert.equal(fromBlocked.payload.error, "Ce contact est momentanément indisponible.");
  assert.doesNotMatch(JSON.stringify(fromBlocked.payload), /bloqu/i, "la personne bloquée n’est pas prévenue");
  assert.equal((await send(childA, "Coucou")).status, 403);
  const typing = await api(`/conversations/${conversationId}/typing`, { token: childB.token, method: "POST", body: { active: true } });
  assert.equal(typing.status, 403);
  const call = await api(`/conversations/${conversationId}/calls`, { token: childB.token, method: "POST", body: { callType: "audio" } });
  assert.ok([403, 404, 409].includes(call.status), `appel → ${call.status}`);
  const game = await api("/games", { token: childB.token, method: "POST", body: { contactId: childA.contactId, gameType: "tic_tac_toe" } });
  assert.equal(game.status, 403);
  assert.equal(game.payload.error, "Ce contact est momentanément indisponible.");
  const presence = await api(`/presence?contactIds=${childA.contactId}`, { token: childB.token });
  assert.equal(presence.payload.presence?.[childA.contactId], undefined);
  const gameContacts = await api("/game-contacts", { token: childB.token });
  assert.ok(!gameContacts.payload.contacts.some((contact) => contact.contactId === childA.contactId));

  // L’état est visible pour l’enfant qui bloque et pour ses parents, pas pour l’autre.
  const listA = await api("/conversations", { token: childA.token });
  assert.equal(listA.payload.conversations.find((item) => item.id === conversationId)?.blocked_by_me, true);
  const listB = await api("/conversations", { token: childB.token });
  assert.equal(listB.payload.conversations.find((item) => item.id === conversationId)?.blocked_by_me, false);
  const parentView = await api("/contact-requests", { token: familyA.token });
  assert.equal(parentView.payload.contacts.find((contact) => contact.contact.contactId === childB.contactId)?.blocked, true);
  const otherParentView = await api("/contact-requests", { token: familyB.token });
  assert.equal(otherParentView.payload.contacts.find((contact) => contact.contact.contactId === childA.contactId)?.blocked, false);

  // Un parent débloque pour son enfant ; l’enfant peut ensuite rebloquer et débloquer seul.
  const parentUnblock = await api("/blocks", {
    token: familyA.token,
    method: "DELETE",
    body: { contactId: childB.contactId, forContactId: childA.contactId },
  });
  assert.equal(parentUnblock.status, 200, JSON.stringify(parentUnblock.payload));
  assert.equal((await send(childB, "Re-salut")).status, 201);
  assert.equal((await api("/blocks", { token: childA.token, method: "POST", body: { contactId: childB.contactId } })).status, 200);
  assert.equal((await api("/blocks", { token: childA.token, method: "DELETE", body: { contactId: childB.contactId } })).status, 200);
  assert.equal((await send(childA, "On rejoue ?")).status, 201);

  // Un parent ne peut pas agir pour l’enfant d’une autre famille.
  const foreign = await api("/blocks", {
    token: familyA.token,
    method: "POST",
    body: { contactId: childA.contactId, forContactId: childB.contactId },
  });
  assert.equal(foreign.status, 404);

  // Un parent bloque puis débloque son propre contact adulte (créé par l’acceptation).
  const adultBlock = await api("/blocks", { token: familyA.token, method: "POST", body: { contactId: familyB.account.contactId } });
  assert.equal(adultBlock.status, 200, JSON.stringify(adultBlock.payload));
  const adultConversation = (await api("/conversations", { token: familyB.token })).payload.conversations
    .find((item) => item.contact_id === familyA.account.contactId);
  assert.ok(adultConversation);
  const adultMessage = await api(`/conversations/${adultConversation.id}/messages`, { token: familyB.token, method: "POST", body: { text: "Bonjour" } });
  assert.equal(adultMessage.status, 403);
  assert.equal((await api("/blocks", { token: familyA.token, method: "DELETE", body: { contactId: familyB.account.contactId } })).status, 200);
  const adultAfter = await api(`/conversations/${adultConversation.id}/messages`, { token: familyB.token, method: "POST", body: { text: "Bonjour" } });
  assert.equal(adultAfter.status, 201, JSON.stringify(adultAfter.payload));

  // Les messages chiffrés avec la clé de ce test ne doivent pas rester pour
  // les tests de migration qui valident chaque ligne avec leur propre clé.
  await pool.query(
    "delete from messages where sender_id=any($1::uuid[])",
    [[familyA.account.id, familyB.account.id, childA.id, siblingA.id, childB.id]],
  );
});
