import test from "node:test";
import assert from "node:assert/strict";
import { registrationLegalEvidence } from "../src/legal-framework.js";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("conversations entre enfants : amis approuvés et frères et sœurs automatiques", {
  skip: testDatabaseUrl ? false : "TEST_DATABASE_URL non configurée",
}, async (t) => {
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.JWT_SECRET = "sibling-conversations-integration-secret-32-chars";
  process.env.CONTENT_ENCRYPTION_KEY = "sibling-conversations-content-key-with-32-bytes-min";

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

  const registerParent = async (label) => {
    const registration = await api("/auth/register", {
      method: "POST",
      body: {
        name: `Parent ${label}`,
        email: `parent-${label}-${suffix}@example.test`,
        password: `Parent-${label}-secret`,
        legal: registrationLegalEvidence(),
      },
    });
    assert.equal(registration.status, 201, JSON.stringify(registration.payload));
    return registration.payload.token;
  };
  const addChild = async (parentToken, label) => {
    const username = `enfant-${label}-${suffix}`;
    const password = `Enfant-${label}-secret`;
    const creation = await api("/children", {
      token: parentToken,
      method: "POST",
      body: { name: `Enfant ${label}`, age: 9, username, color: "mint", password },
    });
    assert.equal(creation.status, 201, JSON.stringify(creation.payload));
    const login = await api("/auth/login", { method: "POST", body: { username, password } });
    assert.equal(login.status, 200, JSON.stringify(login.payload));
    return { ...creation.payload.child, token: login.payload.token };
  };
  const childConversations = async (child) => {
    const result = await api("/conversations", { token: child.token });
    assert.equal(result.status, 200, JSON.stringify(result.payload));
    return result.payload;
  };

  // --- Problème 1 : après acceptation, la conversation apparaît chez les deux enfants.
  const parentA = await registerParent("a");
  const parentB = await registerParent("b");
  const childA = await addChild(parentA, "a");
  const childB = await addChild(parentB, "b");
  const initialA = await childConversations(childA);
  const initialB = await childConversations(childB);

  const request = await api("/contact-requests", {
    token: parentA,
    method: "POST",
    body: { requesterContactId: childA.contactId, contactId: childB.contactId },
  });
  assert.equal(request.status, 201, JSON.stringify(request.payload));
  const approval = await api(`/contact-requests/${request.payload.request.id}`, {
    token: parentB,
    method: "PATCH",
    body: { action: "accept" },
  });
  assert.equal(approval.status, 200, JSON.stringify(approval.payload));
  const friendConversationId = approval.payload.request.conversationId;

  for (const [child, initial, friend] of [[childA, initialA, childB], [childB, initialB, childA]]) {
    const synced = await api(`/conversations/sync?cursor=${initial.syncCursor}`, { token: child.token });
    assert.equal(synced.status, 200, JSON.stringify(synced.payload));
    const summary = synced.payload.conversations.find((conversation) => conversation.id === friendConversationId);
    assert.ok(summary, "la conversation approuvée doit apparaître dans la synchronisation de l’enfant");
    assert.equal(summary.contact_id, friend.contactId);
    assert.equal(summary.is_sibling, false);
  }

  // Une adhésion perdue est rétablie au prochain chargement de la liste.
  await pool.query(
    "delete from conversation_members where conversation_id=$1 and account_id=$2",
    [friendConversationId, childB.id],
  );
  assert.ok((await childConversations(childB)).conversations.some((conversation) => conversation.id === friendConversationId));

  // --- Problème 2 : frères et sœurs.
  const siblingOne = await addChild(parentA, "s1");
  const siblingTwo = await addChild(parentA, "s2");
  const family = [childA, siblingOne, siblingTwo];
  // Tout est créé dès la création du compte, avant tout chargement de liste.
  const provisioned = await pool.query(
    `select
       (select count(*)::int from family_sibling_conversations where $1 in (child_one_id,child_two_id)) as siblings,
       (select count(*)::int from family_conversations where child_id=$1) as parents`,
    [siblingTwo.id],
  );
  assert.deepEqual(provisioned.rows[0], { siblings: 2, parents: 1 });
  // Les horaires parentaux dépendent de l’heure d’exécution : ils sont
  // désactivés ici pour isoler le comportement de fratrie et de pause.
  await pool.query(
    `update accounts set communication_schedule=jsonb_set(communication_schedule,'{enabled}','false'::jsonb)
     where id=any($1::uuid[])`,
    [family.map((child) => child.id)],
  );

  const siblingConversationIds = new Map();
  for (const child of family) {
    const { conversations } = await childConversations(child);
    const siblings = conversations.filter((conversation) => conversation.is_sibling);
    assert.deepEqual(
      siblings.map((conversation) => conversation.contact_id).sort(),
      family.filter((other) => other.id !== child.id).map((other) => other.contactId).sort(),
    );
    for (const conversation of siblings) {
      assert.equal(conversation.kind, "child");
      assert.equal(conversation.contact_role, "child");
      siblingConversationIds.set([child.id, conversation.contact_id].join(":"), conversation.id);
    }
    // L’ami externe reste un ami, jamais un frère ou une sœur.
    assert.ok(!conversations.some((conversation) => conversation.is_sibling && conversation.contact_id === childB.contactId));
  }
  const sharedRows = await pool.query(
    `select count(*)::int as pairs, count(distinct conversation_id)::int as conversations
     from family_sibling_conversations
     where child_one_id=any($1::uuid[])`,
    [family.map((child) => child.id)],
  );
  assert.deepEqual(sharedRows.rows[0], { pairs: 3, conversations: 3 });

  // Le parent ne voit pas la conversation privée entre ses enfants.
  const parentList = await api("/conversations", { token: parentA });
  const siblingIds = new Set(siblingConversationIds.values());
  assert.ok(!parentList.payload.conversations.some((conversation) => siblingIds.has(conversation.id)));

  // Les frères et sœurs peuvent s’écrire sans demande d’ami.
  const siblingConversationId = siblingConversationIds.get([siblingOne.id, siblingTwo.contactId].join(":"));
  const sent = await api(`/conversations/${siblingConversationId}/messages`, {
    token: siblingOne.token,
    method: "POST",
    body: { text: "Coucou !" },
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.payload));

  // Une demande d’ami entre frères et sœurs est inutile et refusée avec douceur.
  const siblingRequest = await api("/contact-requests", {
    token: parentA,
    method: "POST",
    body: { requesterContactId: siblingOne.contactId, contactId: siblingTwo.contactId },
  });
  assert.equal(siblingRequest.status, 400);
  assert.match(siblingRequest.payload.error, /frères et sœurs/);

  // Un enfant en pause ne peut plus écrire dans la conversation de fratrie.
  const pause = await api(`/children/${siblingTwo.id}`, {
    token: parentA,
    method: "PATCH",
    body: { status: "paused" },
  });
  assert.equal(pause.status, 200, JSON.stringify(pause.payload));
  const blocked = await api(`/conversations/${siblingConversationId}/messages`, {
    token: siblingOne.token,
    method: "POST",
    body: { text: "Tu es là ?" },
  });
  assert.equal(blocked.status, 403, JSON.stringify(blocked.payload));
  const resume = await api(`/children/${siblingTwo.id}`, {
    token: parentA,
    method: "PATCH",
    body: { status: "active" },
  });
  assert.equal(resume.status, 200, JSON.stringify(resume.payload));

  // Réparation des familles existantes : la liste recrée une paire manquante.
  await pool.query("delete from family_sibling_conversations where conversation_id=$1", [siblingConversationId]);
  const repaired = await childConversations(siblingOne);
  assert.ok(repaired.conversations.some((conversation) => (
    conversation.is_sibling && conversation.contact_id === siblingTwo.contactId
  )));

  // Supprimer un enfant supprime ses conversations de fratrie.
  const deletion = await api(`/children/${siblingTwo.id}`, { token: parentA, method: "DELETE" });
  assert.equal(deletion.status, 204, JSON.stringify(deletion.payload));
  const remaining = await pool.query(
    "select count(*)::int as count from family_sibling_conversations where $1 in (child_one_id,child_two_id)",
    [siblingTwo.id],
  );
  assert.equal(remaining.rows[0].count, 0);
  const afterDeletion = await childConversations(siblingOne);
  assert.ok(!afterDeletion.conversations.some((conversation) => conversation.contact_id === siblingTwo.contactId));
  assert.ok(afterDeletion.conversations.some((conversation) => (
    conversation.is_sibling && conversation.contact_id === childA.contactId
  )));
});
