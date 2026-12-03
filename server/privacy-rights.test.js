import test from "node:test";
import assert from "node:assert/strict";
import {
  createPrivacyRequest,
  createReadablePrivacyExport,
  serializePrivacyRequest,
} from "./privacy-service.js";

process.env.CONTENT_ENCRYPTION_KEY = "privacy-rights-unit-test-content-key-with-at-least-32-bytes";

const parentId = "11111111-1111-4111-8111-111111111111";
const childId = "22222222-2222-4222-8222-222222222222";
const familyId = "33333333-3333-4333-8333-333333333333";
const relativeId = "77777777-7777-4777-8777-777777777777";

function subjectRow(requesterId = parentId) {
  return {
    id: childId,
    role: "child",
    display_name: "Lina",
    email: null,
    contact_id: "SC-222-222-222",
    username: "lina",
    age: 9,
    avatar_config: {},
    status: "active",
    safety_settings: {},
    communication_schedule: {},
    created_at: "2026-07-01T10:00:00.000Z",
    last_activity_at: "2026-07-23T10:00:00.000Z",
    processing_restricted_at: null,
    requester_role: requesterId === childId ? "child" : "parent",
    requester_email: requesterId === childId ? null : "parent@example.test",
    requester_contact_id: requesterId === childId ? "SC-222-222-222" : "SC-111-111-111",
    requester_family_id: familyId,
    subject_family_id: familyId,
  };
}

function exportExecutor(requesterId, exportedSubject = subjectRow(requesterId)) {
  return {
    async query(sql) {
      const statement = String(sql);
      if (statement.includes("from accounts requester")) return { rows: [exportedSubject], rowCount: 1 };
      if (statement.includes("from auth_sessions session")) {
        assert.equal(/token_hash|device_id/.test(statement), false);
        return {
          rows: [{
            device_label: "Téléphone Android",
            client_type: "native",
            created_at: "2026-07-01T10:00:00.000Z",
            last_used_at: "2026-07-23T10:00:00.000Z",
            expires_at: "2026-08-22T10:00:00.000Z",
            revoked_at: null,
          }],
        };
      }
      if (statement.includes("from account_consent_preferences consent")) {
        return {
          rows: [{
            purpose: "notifications",
            concerns_subject: true,
            concerned_name: exportedSubject.display_name,
            given_by_subject_as_guardian: false,
            subject_agreed_at: "2026-07-02T10:00:00.000Z",
            subject_document_version: "notifications-v1",
            guardian_agreed_at: "2026-07-02T10:05:00.000Z",
            guardian_document_version: "notifications-v1",
            guardian_name: "Mickael",
            updated_at: "2026-07-02T10:05:00.000Z",
          }],
        };
      }
      if (statement.includes("from legal_events legal_event")) {
        return {
          rows: [{
            event_type: "guardian_consent_granted",
            purpose: "notifications",
            legal_basis: "consent",
            document_version: "notifications-v1",
            evidence: { actorRole: "parent" },
            concerns_subject: true,
            acted_by_subject: false,
            concerned_name: exportedSubject.display_name,
            occurred_at: "2026-07-02T10:05:00.000Z",
            retain_until: "2031-07-02T10:05:00.000Z",
          }],
        };
      }
      if (statement.includes("from family_trusted_adults trusted")) {
        return {
          rows: [{
            family_name: "Famille test",
            relationship_type: "family_friend",
            joined_at: "2026-07-27T15:30:00.000Z",
            children: [{
              childName: "Lina",
              messages: true,
              audioCalls: true,
              videoCalls: false,
              games: true,
              grantedAt: "2026-07-27T15:30:00.000Z",
            }],
          }],
        };
      }
      if (statement.includes("from family_sibling_conversations sibling")) {
        return {
          rows: [{
            conversation_id: "55555555-5555-4555-8555-555555555555",
            conversation_type: "sibling",
            created_at: "2026-07-01T10:00:00.000Z",
            contact_name: "Noé",
            contact_id: "SC-888-888-888",
            contact_role: "child",
          }],
        };
      }
      if (statement.includes("from conversation_removals removal")) {
        return { rows: [{ conversation_id: "99999999-9999-4999-8999-999999999999", removed_at: "2026-07-20T10:00:00.000Z" }] };
      }
      if (statement.includes("from account_blocks subject_block")) {
        assert.match(statement, /where subject_block\.account_id=\$1/);
        return {
          rows: [{
            contact_name: "Max",
            contact_id: "SC-999-999-999",
            contact_role: "child",
            created_at: "2026-07-21T10:00:00.000Z",
            blocked_by: "parent",
          }],
        };
      }
      if (statement.includes("from families family")) return { rows: [{ id: familyId, name: "Famille test", parent_role: requesterId === parentId ? "primary" : null }] };
      if (statement.includes("from contact_relationships")) return { rows: [] };
      if (statement.includes("from account_contact_aliases")) {
        return {
          rows: [{
            alias: "Papou",
            original_name: "Mickael",
            contact_id: "SC-111-111-111",
            contact_role: "parent",
          }],
        };
      }
      if (statement.includes("from contact_requests request")) return { rows: [] };
      if (statement.includes("from messages message")) {
        return {
          rows: [{
            id: "44444444-4444-4444-8444-444444444444",
            conversation_id: "55555555-5555-4555-8555-555555555555",
            body: "Un contenu privé entre enfants",
            media_name: "photo-privee.jpg",
            media_type: "image/jpeg",
            message_kind: "user",
            created_at: "2026-07-22T10:00:00.000Z",
            expires_at: "2026-10-20T10:00:00.000Z",
            requester_is_member: false,
          }],
        };
      }
      if (statement.includes("from message_reactions reaction")) {
        return {
          rows: [{
            message_id: "44444444-4444-4444-8444-444444444444",
            conversation_id: "55555555-5555-4555-8555-555555555555",
            reaction_code: "heart",
            created_at: "2026-07-22T10:01:00.000Z",
            updated_at: "2026-07-22T10:01:00.000Z",
          }],
        };
      }
      if (statement.includes("from clubhouse_activity_progress")) return { rows: [] };
      if (statement.includes("from clubhouse_daily_activity")) return { rows: [] };
      if (statement.includes("from game_sessions")) return { rows: [] };
      if (statement.includes("from call_sessions")) return { rows: [] };
      if (statement.includes("from push_subscriptions")) return { rows: [] };
      if (statement.includes("from privacy_requests")) return { rows: [] };
      throw new Error(`Requête inattendue : ${statement}`);
    },
  };
}

test("l’export parent masque les contenus enfant–ami auxquels le parent ne participe pas", async () => {
  const exported = await createReadablePrivacyExport(exportExecutor(parentId), {
    requesterId: parentId,
    subjectId: childId,
    controllerEmail: "contact@example.test",
    decryptContent: (message) => ({ body: message.body, mediaName: message.media_name, mediaType: message.media_type }),
  });

  assert.equal(exported.scope.childExportRequestedByParent, true);
  assert.equal(exported.authoredMessages[0].content, null);
  assert.equal(exported.authoredMessages[0].media.name, null);
  assert.equal(exported.authoredMessages[0].contentWithheld, true);
  assert.equal(exported.messageReactions[0].reactionCode, "heart");
  assert.equal(exported.privateContactNames[0].alias, "Papou");
  assert.deepEqual(exported.devices, [{
    deviceLabel: "Téléphone Android",
    clientType: "native",
    createdAt: "2026-07-01T10:00:00.000Z",
    lastUsedAt: "2026-07-23T10:00:00.000Z",
    expiresAt: "2026-08-22T10:00:00.000Z",
    revokedAt: null,
  }]);
  assert.equal(exported.consents[0].purpose, "notifications");
  assert.equal(exported.consents[0].guardianName, "Mickael");
  assert.equal(exported.legalEvidence[0].eventType, "guardian_consent_granted");
  assert.equal(exported.legalEvidence[0].actedBySubject, false);
  assert.equal(exported.trustedAdultAccess, null);
  assert.deepEqual(exported.conversations.map(({ type, typeLabel, contactId }) => ({ type, typeLabel, contactId })), [
    { type: "sibling", typeLabel: "frères et sœurs", contactId: "SC-888-888-888" },
  ]);
  assert.equal(Object.hasOwn(exported.conversations[0], "content"), false);
  assert.equal(exported.conversationRemovals[0].removedAt, "2026-07-20T10:00:00.000Z");
  assert.deepEqual(exported.contactBlocks, [{
    contactName: "Max",
    contactId: "SC-999-999-999",
    contactRole: "child",
    blockedAt: "2026-07-21T10:00:00.000Z",
    blockedBy: "parent",
    blockedByLabel: "Bloqué par un parent de la famille",
  }]);
  assert.equal(JSON.stringify(exported).includes("token_hash"), false);
});

test("l’enfant retrouve le contenu de ses propres messages dans son export", async () => {
  const exported = await createReadablePrivacyExport(exportExecutor(childId), {
    requesterId: childId,
    subjectId: childId,
    controllerEmail: "contact@example.test",
    decryptContent: (message) => ({ body: message.body, mediaName: message.media_name, mediaType: message.media_type }),
  });

  assert.equal(exported.scope.childExportRequestedByParent, false);
  assert.equal(exported.authoredMessages[0].content, "Un contenu privé entre enfants");
  assert.equal(exported.authoredMessages[0].media.name, "photo-privee.jpg");
  assert.equal(exported.authoredMessages[0].contentWithheld, false);
  assert.equal(exported.messageReactions[0].messageId, "44444444-4444-4444-8444-444444444444");
  assert.equal(exported.privateContactNames[0].original_name, "Mickael");
});

test("l’export d’un autre proche contient seulement le résultat et la date de vérification 14+", async () => {
  const verifiedAt = "2026-07-27T15:30:00.000Z";
  const relativeSubject = {
    ...subjectRow(relativeId),
    id: relativeId,
    role: "relative",
    display_name: "Sam",
    email: "sam@example.test",
    contact_id: "SC-777-777-777",
    username: null,
    age: null,
    trusted_age_verified_at: verifiedAt,
    requester_role: "relative",
    requester_email: "sam@example.test",
    requester_contact_id: "SC-777-777-777",
  };
  const exported = await createReadablePrivacyExport(
    exportExecutor(relativeId, relativeSubject),
    {
      requesterId: relativeId,
      subjectId: relativeId,
      controllerEmail: "contact@example.test",
      decryptContent: (message) => ({
        body: message.body,
        mediaName: message.media_name,
        mediaType: message.media_type,
      }),
    },
  );

  assert.equal(exported.account.trustedAgeVerified, true);
  assert.equal(exported.account.trustedAgeVerifiedAt, verifiedAt);
  assert.equal(Object.hasOwn(exported.account, "birthDate"), false);
  assert.deepEqual(exported.trustedAdultAccess, [{
    familyName: "Famille test",
    relationship: "family_friend",
    relationshipLabel: "Autre proche",
    joinedAt: "2026-07-27T15:30:00.000Z",
    children: [{
      name: "Lina",
      permissions: { messages: true, audioCalls: true, videoCalls: false, games: true },
      grantedAt: "2026-07-27T15:30:00.000Z",
    }],
  }]);
});

test("une demande déposée par l’enfant est accusée et tracée", async () => {
  const statements = [];
  const requestRow = {
    id: "66666666-6666-4666-8666-666666666666",
    request_type: "rectification",
    status: "submitted",
    details: "Je veux corriger mon prénom.",
    subject_account_id: childId,
    subject_display_name: "Lina",
    subject_role: "child",
    created_at: "2026-07-23T10:00:00.000Z",
    acknowledged_at: "2026-07-23T10:00:00.000Z",
    due_at: "2026-08-23T10:00:00.000Z",
  };
  const executor = {
    async query(sql) {
      const statement = String(sql);
      statements.push(statement);
      if (statement.includes("from accounts requester")) return { rows: [subjectRow(childId)], rowCount: 1 };
      if (statement.includes("from privacy_requests") && statement.includes("status in")) return { rows: [], rowCount: 0 };
      if (statement.includes("insert into privacy_requests")) return { rows: [requestRow], rowCount: 1 };
      if (statement.includes("insert into privacy_request_events")) return { rows: [], rowCount: 2 };
      throw new Error(`Requête inattendue : ${statement}`);
    },
  };

  const request = await createPrivacyRequest(executor, {
    requesterId: childId,
    subjectId: childId,
    requestType: "rectification",
    details: "Je veux corriger mon prénom.",
  });

  assert.equal(serializePrivacyRequest(request).dueAt, "2026-08-23T10:00:00.000Z");
  assert.ok(statements.some((statement) => statement.includes("'requester','submitted'")));
  assert.ok(statements.some((statement) => statement.includes("'system','acknowledged'")));
});
