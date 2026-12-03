import test from "node:test";
import assert from "node:assert/strict";
import {
  provisionFamilySiblingConversations,
  provisionSiblingConversationsForAccount,
  siblingPairs,
} from "./family-sibling-conversations.js";

test("siblingPairs couvre chaque paire d’enfants une seule fois, dans l’ordre", () => {
  assert.deepEqual(siblingPairs([]), []);
  assert.deepEqual(siblingPairs(["a"]), []);
  assert.deepEqual(siblingPairs(["c", "a", "b", "a", null]), [["a", "b"], ["a", "c"], ["b", "c"]]);
  assert.equal(siblingPairs(["1", "2", "3", "4"]).length, 6);
});

function fakeExecutor({ children = [], existing = {}, reusable = {}, missing = true } = {}) {
  const state = {
    queries: [],
    siblingRows: { ...existing },
    members: new Set(),
    createdConversations: 0,
  };
  return {
    state,
    async query(sql, params = []) {
      state.queries.push(sql);
      if (sql.includes("as missing")) return { rows: [{ missing }], rowCount: 1 };
      if (sql.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
      if (sql.includes("from family_children family_child")) {
        return { rows: children.map((child_id) => ({ child_id })), rowCount: children.length };
      }
      if (sql.includes("select conversation_id from family_sibling_conversations")) {
        const id = state.siblingRows[`${params[0]}:${params[1]}`];
        return { rows: id ? [{ conversation_id: id }] : [], rowCount: id ? 1 : 0 };
      }
      if (sql.includes("from conversations conversation")) {
        const id = reusable[`${params[0]}:${params[1]}`];
        return { rows: id ? [{ id }] : [], rowCount: id ? 1 : 0 };
      }
      if (sql.includes("insert into conversations")) {
        state.createdConversations += 1;
        return { rows: [{ id: `conversation-${state.createdConversations}` }], rowCount: 1 };
      }
      if (sql.includes("insert into family_sibling_conversations")) {
        const key = `${params[1]}:${params[2]}`;
        state.siblingRows[key] ??= params[3];
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("insert into conversation_members")) {
        state.members.add(`${params[0]}:${params[1]}`);
        state.members.add(`${params[0]}:${params[2]}`);
        return { rows: [], rowCount: 2 };
      }
      if (sql.includes("from family_memberships where parent_id")) {
        return { rows: [{ family_id: "family-1" }], rowCount: 1 };
      }
      throw new Error(`Requête inattendue : ${sql}`);
    },
  };
}

test("chaque paire de frères et sœurs reçoit une conversation à deux membres", async () => {
  const executor = fakeExecutor({ children: ["c", "a", "b"] });
  const created = await provisionFamilySiblingConversations(executor, "family-1");
  assert.equal(created, 3);
  assert.deepEqual(Object.keys(executor.state.siblingRows).sort(), ["a:b", "a:c", "b:c"]);
  for (const [pair, conversationId] of Object.entries(executor.state.siblingRows)) {
    const [first, second] = pair.split(":");
    assert.ok(executor.state.members.has(`${conversationId}:${first}`));
    assert.ok(executor.state.members.has(`${conversationId}:${second}`));
  }
  assert.match(executor.state.queries[0], /as missing/);
  assert.match(executor.state.queries[1], /pg_advisory_xact_lock/);
});

test("le provisionnement est idempotent et répare les adhésions sans recréer", async () => {
  const executor = fakeExecutor({ children: ["a", "b"], existing: { "a:b": "existing-conversation" } });
  assert.equal(await provisionFamilySiblingConversations(executor, "family-1"), 0);
  assert.equal(executor.state.createdConversations, 0);
  assert.ok(executor.state.members.has("existing-conversation:a"));
  assert.ok(executor.state.members.has("existing-conversation:b"));
});

test("une conversation à deux déjà ouverte (partie multijoueur) est réutilisée", async () => {
  const executor = fakeExecutor({ children: ["a", "b"], reusable: { "a:b": "game-conversation" } });
  assert.equal(await provisionFamilySiblingConversations(executor, "family-1"), 0);
  assert.equal(executor.state.siblingRows["a:b"], "game-conversation");
});

test("un enfant unique ou une famille absente ne crée rien", async () => {
  const single = fakeExecutor({ children: ["a"] });
  assert.equal(await provisionFamilySiblingConversations(single, "family-1"), 0);
  assert.equal(single.state.createdConversations, 0);
  const none = fakeExecutor();
  assert.equal(await provisionFamilySiblingConversations(none, null), 0);
  assert.equal(none.state.queries.length, 0);
});

test("le provisionnement par compte cible la famille du parent ou de l’enfant", async () => {
  const executor = fakeExecutor({ children: ["a", "b"] });
  assert.equal(await provisionSiblingConversationsForAccount(executor, "parent-1"), 1);
});

test("sans paire manquante, aucun verrou familial ni écriture n’est pris", async () => {
  const executor = fakeExecutor({ children: ["a", "b"], missing: false });
  assert.equal(await provisionFamilySiblingConversations(executor, "family-1"), 0);
  assert.equal(executor.state.queries.length, 1);
  assert.doesNotMatch(executor.state.queries[0], /pg_advisory_xact_lock/);
});
