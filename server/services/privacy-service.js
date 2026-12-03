import { publicHttpError } from "../http-errors.js";
import { decryptMessageContent } from "../encryption/message-content.js";

export const privacyRequestTypes = new Set([
  "access",
  "rectification",
  "erasure",
  "restriction",
  "objection",
]);

const safeDate = (value) => value ? new Date(value).toISOString() : null;

const trustedRelationshipLabels = Object.freeze({
  grandparent: "Grand-parent",
  uncle_aunt: "Oncle ou tante",
  godparent: "Parrain ou marraine",
  family_friend: "Autre proche",
});

const conversationTypeLabels = Object.freeze({
  sibling: "frères et sœurs",
  family: "famille",
  family_parents: "parents de la famille",
  approved_contact: "contact approuvé",
});

const blockAuthorLabels = Object.freeze({
  self: "Bloqué par la personne concernée",
  parent: "Bloqué par un parent de la famille",
  unknown: "Auteur du blocage non conservé",
});

export function serializePrivacyRequest(row) {
  return {
    id: row.id,
    type: row.request_type,
    status: row.status,
    details: row.details,
    response: row.response_text ?? null,
    responseActor: row.response_actor ?? null,
    subject: {
      id: row.subject_account_id ?? null,
      name: row.subject_display_name,
      role: row.subject_role,
    },
    createdAt: safeDate(row.created_at),
    acknowledgedAt: safeDate(row.acknowledged_at),
    dueAt: safeDate(row.due_at),
    respondedAt: safeDate(row.responded_at),
    completedAt: safeDate(row.completed_at),
    restrictionAppliedAt: safeDate(row.restriction_applied_at),
    restrictionLiftedAt: safeDate(row.restriction_lifted_at),
    backupExpiresAt: safeDate(row.backup_expires_at),
    overdue: !["completed", "rejected", "cancelled"].includes(row.status)
      && new Date(row.due_at).getTime() < Date.now(),
  };
}

export async function resolvePrivacySubject(executor, requesterId, requestedSubjectId = null, { lock = false } = {}) {
  const subjectId = requestedSubjectId || requesterId;
  const result = await executor.query(
    `select subject.*,
       requester.role as requester_role,
       requester.email as requester_email,
       requester.contact_id as requester_contact_id,
       coalesce(requester_membership.family_id,requester_child.family_id) as requester_family_id,
       coalesce(
         subject_membership.family_id,
         subject_child.family_id,
         (select trusted.family_id
          from family_trusted_adults trusted
          where trusted.account_id=subject.id
          order by trusted.joined_at,trusted.family_id
          limit 1)
       ) as subject_family_id
     from accounts requester
     join accounts subject on subject.id=$2
     left join family_memberships requester_membership on requester_membership.parent_id=requester.id
     left join family_children requester_child on requester_child.child_id=requester.id
     left join family_memberships subject_membership on subject_membership.parent_id=subject.id
     left join family_children subject_child on subject_child.child_id=subject.id
     where requester.id=$1
       and (
         subject.id=requester.id
         or (
           requester.role='parent'
           and subject.role='child'
           and requester_membership.family_id=subject_child.family_id
         )
       )
     ${lock ? "for key share of requester,subject" : ""}`,
    [requesterId, subjectId],
  );
  return result.rows[0] ?? null;
}

export async function createPrivacyRequest(executor, {
  requesterId,
  subjectId = null,
  requestType,
  details,
}) {
  if (!privacyRequestTypes.has(requestType)) return null;
  const subject = await resolvePrivacySubject(executor, requesterId, subjectId, { lock: true });
  if (!subject) return null;

  const duplicate = await executor.query(
    `select id
     from privacy_requests
     where requester_account_id=$1
       and subject_account_id=$2
       and request_type=$3
       and status in ('submitted','in_review')
     limit 1`,
    [requesterId, subject.id, requestType],
  );
  if (duplicate.rowCount) {
    throw publicHttpError(409, "Une demande identique est déjà en cours.");
  }

  const inserted = await executor.query(
    `insert into privacy_requests(
       requester_account_id,subject_account_id,family_id,
       requester_email,requester_contact_id,subject_display_name,subject_role,
       request_type,details
     ) values($1,$2,$3,$4,$5,$6,$7,$8,$9)
     returning *`,
    [
      requesterId,
      subject.id,
      subject.subject_family_id,
      subject.requester_email,
      subject.requester_contact_id,
      subject.display_name,
      subject.role,
      requestType,
      details,
    ],
  );
  const request = inserted.rows[0];
  await executor.query(
    `insert into privacy_request_events(request_id,actor_type,event_type,note)
     values($1,'requester','submitted',$2),($1,'system','acknowledged','Accusé de réception immédiat ; réponse attendue sous un mois.')`,
    [request.id, details],
  );
  return request;
}

export async function listPrivacyRequests(executor, accountId) {
  const result = await executor.query(
    `select *
     from privacy_requests
     where requester_account_id=$1 or subject_account_id=$1
     order by created_at desc`,
    [accountId],
  );
  return result.rows.map(serializePrivacyRequest);
}

export async function createReadablePrivacyExport(executor, {
  requesterId,
  subjectId = null,
  controllerEmail,
  decryptContent = decryptMessageContent,
}) {
  const subject = await resolvePrivacySubject(executor, requesterId, subjectId);
  if (!subject) return null;
  const canReadAllAuthoredContent = requesterId === subject.id;

  const [
    familyResult,
    relationshipsResult,
    contactAliasesResult,
    contactRequestsResult,
    messagesResult,
    reactionsResult,
    activitiesResult,
    clubhouseDailyResult,
    gamesResult,
    callsResult,
    notificationsResult,
    requestsResult,
    devicesResult,
    consentsResult,
    legalEventsResult,
    trustedAdultResult,
    conversationsResult,
    conversationRemovalsResult,
    blocksResult,
  ] = await Promise.all([
    executor.query(
      `select family.id,family.name,membership.role as parent_role
       from families family
       left join family_memberships membership on membership.family_id=family.id and membership.parent_id=$1
       where family.id=$2`,
      [subject.id, subject.subject_family_id],
    ),
    executor.query(
      `select relationship.created_at,relationship.conversation_id,
        other.display_name as contact_name,other.contact_id,other.role as contact_role,
        exists(select 1 from account_blocks block
          where block.account_id=$1 and block.blocked_account_id=other.id) as blocked
       from contact_relationships relationship
       join accounts other on other.id=case
         when relationship.account_one_id=$1 then relationship.account_two_id
         else relationship.account_one_id
       end
       where relationship.account_one_id=$1 or relationship.account_two_id=$1
       order by relationship.created_at`,
      [subject.id],
    ),
    executor.query(
      `select contact_alias.alias,contact_alias.created_at,contact_alias.updated_at,
        target.display_name as original_name,target.contact_id,target.role as contact_role
       from account_contact_aliases contact_alias
       join accounts target on target.id=contact_alias.target_account_id
       where contact_alias.owner_account_id=$1
       order by contact_alias.updated_at,target.display_name`,
      [subject.id],
    ),
    executor.query(
      `select request.id,request.status,request.created_at,request.updated_at,request.resolved_at,
        case when request.requester_id=$1 then 'sent' else 'received' end as direction,
        other.display_name as contact_name,other.contact_id
       from contact_requests request
       join accounts other on other.id=case
         when request.requester_id=$1 then request.target_account_id
         else request.requester_id
       end
       where request.requester_id=$1 or request.target_account_id=$1
       order by request.created_at`,
      [subject.id],
    ),
    executor.query(
      `select
        message.id,message.conversation_id,message.sender_id,
        message.body,message.media_name,message.media_type,
        message.body_ciphertext,message.media_name_ciphertext,
        message.media_type_ciphertext,
        message.content_encryption_version,message.content_encryption_key_id,
        message.message_kind,message.reply_to_message_id,message.is_forwarded,
        message.created_at,message.expires_at,
        exists(
          select 1 from conversation_members requester_member
          where requester_member.conversation_id=message.conversation_id
            and requester_member.account_id=$2
        ) as requester_is_member
       from messages message
       where message.sender_id=$1
       order by message.created_at`,
      [subject.id, requesterId],
    ),
    executor.query(
      `select reaction.message_id,message.conversation_id,reaction.reaction_code,
        reaction.created_at,reaction.updated_at
       from message_reactions reaction
       join messages message on message.id=reaction.message_id
       where reaction.account_id=$1
       order by reaction.created_at`,
      [subject.id],
    ),
    subject.role === "child"
      ? executor.query(
          `select progress.activity_id,progress.first_completed_at,progress.last_completed_at,
            progress.completion_count,progress.awarded_stars,
            activity.unlock_id,unlock.kind as unlock_kind,unlock.label as unlock_label,
            appearance.unlock_id=activity.unlock_id as reward_is_equipped
           from clubhouse_activity_progress progress
           left join clubhouse_activities activity on activity.id=progress.activity_id
           left join clubhouse_unlocks unlock on unlock.id=activity.unlock_id
           left join clubhouse_appearance appearance on appearance.child_id=progress.child_id
           where progress.child_id=$1
           order by progress.first_completed_at`,
          [subject.id],
        )
      : Promise.resolve({ rows: [] }),
    subject.role === "child"
      ? executor.query(
          `select activity.activity_date::text as activity_date,
            challenge.activity_id as completed_daily_challenge_id
           from clubhouse_daily_activity activity
           left join clubhouse_daily_challenges challenge
             on challenge.child_id=activity.child_id
             and challenge.challenge_date=activity.activity_date
           where activity.child_id=$1
           order by activity.activity_date`,
          [subject.id],
        )
      : Promise.resolve({ rows: [] }),
    executor.query(
      `select game.id,game.game_type,game.status,game.created_at,game.updated_at,
        opponent.display_name as opponent_name,opponent.contact_id as opponent_contact_id,
        game.winner_id=$1 as subject_won
       from game_sessions game
       join accounts opponent on opponent.id=case
         when game.player_one_id=$1 then game.player_two_id else game.player_one_id
       end
       where game.player_one_id=$1 or game.player_two_id=$1
       order by game.created_at`,
      [subject.id],
    ),
    executor.query(
      `select call.id,call.call_type,call.status,call.created_at,call.answered_at,call.ended_at,
        other.display_name as contact_name,other.contact_id
       from call_sessions call
       join accounts other on other.id=case when call.caller_id=$1 then call.callee_id else call.caller_id end
       where call.caller_id=$1 or call.callee_id=$1
       order by call.created_at`,
      [subject.id],
    ),
    executor.query(
      `select 'web_push' as registration_type,created_at,updated_at,expires_at,null::text as platform,null::text as token_kind
       from push_subscriptions where account_id=$1
       union all
       select 'native_push',created_at,updated_at,expires_at,platform,token_kind
       from native_push_tokens where account_id=$1
       order by created_at`,
      [subject.id],
    ),
    executor.query(
      `select * from privacy_requests
       where requester_account_id=$1 or subject_account_id=$1
       order by created_at`,
      [subject.id],
    ),
    // Appareils : jamais d’empreinte de jeton, d’identifiant d’installation ni de secret.
    executor.query(
      `select session.device_label,session.client_type,session.created_at,session.last_used_at,
        session.expires_at,session.revoked_at
       from auth_sessions session
       where session.account_id=$1
       order by session.created_at`,
      [subject.id],
    ),
    executor.query(
      `select consent.purpose,consent.subject_agreed_at,consent.subject_document_version,
        consent.guardian_agreed_at,consent.guardian_document_version,consent.updated_at,
        consent.subject_account_id=$1 as concerns_subject,
        consent.guardian_account_id is not distinct from $1 as given_by_subject_as_guardian,
        concerned.display_name as concerned_name,
        guardian.display_name as guardian_name
       from account_consent_preferences consent
       join accounts concerned on concerned.id=consent.subject_account_id
       left join accounts guardian on guardian.id=consent.guardian_account_id
       where consent.subject_account_id=$1 or consent.guardian_account_id=$1
       order by consent.updated_at`,
      [subject.id],
    ),
    executor.query(
      `select legal_event.event_type,legal_event.purpose,legal_event.legal_basis,
        legal_event.document_version,legal_event.evidence,legal_event.occurred_at,
        legal_event.retain_until,
        legal_event.subject_account_id=$1 as concerns_subject,
        legal_event.actor_account_id is not distinct from $1 as acted_by_subject,
        concerned.display_name as concerned_name
       from legal_events legal_event
       left join accounts concerned on concerned.id=legal_event.subject_account_id
       where legal_event.subject_account_id=$1 or legal_event.actor_account_id=$1
       order by legal_event.occurred_at`,
      [subject.id],
    ),
    subject.role === "relative"
      ? executor.query(
          `select family.name as family_name,trusted.relationship_type,trusted.joined_at,
            coalesce(
              json_agg(json_build_object(
                'childName',child.display_name,
                'messages',access.messages_enabled,
                'audioCalls',access.audio_calls_enabled,
                'videoCalls',access.video_calls_enabled,
                'games',access.games_enabled,
                'grantedAt',access.granted_at
              ) order by child.display_name) filter (where access.child_id is not null),
              '[]'::json
            ) as children
           from family_trusted_adults trusted
           join families family on family.id=trusted.family_id
           left join family_trusted_adult_children access
             on access.family_id=trusted.family_id and access.adult_id=trusted.account_id
           left join accounts child on child.id=access.child_id
           where trusted.account_id=$1
           group by family.id,family.name,trusted.relationship_type,trusted.joined_at
           order by trusted.joined_at,family.name`,
          [subject.id],
        )
      : Promise.resolve({ rows: [] }),
    // Liste des conversations : type et interlocuteur seulement, jamais de contenu.
    executor.query(
      `select conversation_link.conversation_id,conversation_link.conversation_type,
        conversation_link.created_at,
        other.display_name as contact_name,other.contact_id,other.role as contact_role
       from (
         select sibling.conversation_id,'sibling' as conversation_type,sibling.created_at,
           case when sibling.child_one_id=$1 then sibling.child_two_id else sibling.child_one_id end as other_id
         from family_sibling_conversations sibling
         where sibling.child_one_id=$1 or sibling.child_two_id=$1
         union all
         select family_link.conversation_id,'family',family_link.created_at,
           case when family_link.parent_id=$1 then family_link.child_id else family_link.parent_id end
         from family_conversations family_link
         where family_link.parent_id=$1 or family_link.child_id=$1
         union all
         select parents.conversation_id,'family_parents',parents.created_at,
           case when parents.parent_one_id=$1 then parents.parent_two_id else parents.parent_one_id end
         from family_parent_conversations parents
         where parents.parent_one_id=$1 or parents.parent_two_id=$1
         union all
         select approved.conversation_id,'approved_contact',approved.created_at,
           case when approved.account_one_id=$1 then approved.account_two_id else approved.account_one_id end
         from contact_relationships approved
         where approved.account_one_id=$1 or approved.account_two_id=$1
       ) conversation_link
       join conversation_members member
         on member.conversation_id=conversation_link.conversation_id and member.account_id=$1
       join accounts other on other.id=conversation_link.other_id
       order by conversation_link.created_at,conversation_link.conversation_id`,
      [subject.id],
    ),
    executor.query(
      `select removal.conversation_id,removal.removed_at
       from conversation_removals removal
       where removal.account_id=$1
       order by removal.removed_at`,
      [subject.id],
    ),
    // Seuls les blocages décidés pour la personne concernée : on ne révèle
    // jamais à quelqu’un qu’il a été bloqué ni par qui.
    executor.query(
      `select blocked.display_name as contact_name,blocked.contact_id,blocked.role as contact_role,
        subject_block.created_at,
        case
          when subject_block.blocked_by_account_id=$1 then 'self'
          when subject_block.blocked_by_account_id is not null then 'parent'
          else 'unknown'
        end as blocked_by
       from account_blocks subject_block
       join accounts blocked on blocked.id=subject_block.blocked_account_id
       where subject_block.account_id=$1
       order by subject_block.created_at`,
      [subject.id],
    ),
  ]);

  const messages = messagesResult.rows.map((message) => {
    const contentVisible = canReadAllAuthoredContent || message.requester_is_member;
    const content = contentVisible ? decryptContent(message) : null;
    return {
      id: message.id,
      conversationId: message.conversation_id,
      kind: message.message_kind,
      replyToMessageId: message.reply_to_message_id ?? null,
      forwarded: Boolean(message.is_forwarded),
      createdAt: safeDate(message.created_at),
      expiresAt: safeDate(message.expires_at),
      content: content?.body ?? null,
      media: (message.media_type || message.media_type_ciphertext)
        ? {
            type: contentVisible ? content?.mediaType ?? null : null,
            name: contentVisible ? content?.mediaName ?? null : null,
            note: contentVisible
              ? "Le fichier peut être téléchargé depuis la conversation tant qu’il n’a pas expiré."
              : "Le contenu est masqué car le parent ne participe pas à cette conversation.",
          }
        : null,
      contentWithheld: !contentVisible,
    };
  });

  return {
    exportVersion: 1,
    generatedAt: new Date().toISOString(),
    controller: {
      name: "Secret Clubhouse",
      privacyContact: controllerEmail,
    },
    scope: {
      requestedBy: requesterId,
      subjectId: subject.id,
      childExportRequestedByParent: subject.role === "child" && requesterId !== subject.id,
      privacyRule: "Les contenus d’une conversation enfant–ami ou entre frères et sœurs sont masqués au parent qui n’y participe pas.",
    },
    account: {
      id: subject.id,
      role: subject.role,
      name: subject.display_name,
      email: subject.email,
      contactId: subject.contact_id,
      username: subject.username,
      age: subject.age === null ? null : Number(subject.age),
      trustedAgeVerified: subject.role === "relative" ? Boolean(subject.trusted_age_verified_at) : null,
      trustedAgeVerifiedAt: subject.role === "relative" ? safeDate(subject.trusted_age_verified_at) : null,
      avatar: subject.avatar_config,
      status: subject.status,
      safetySettings: subject.safety_settings,
      communicationSchedule: subject.communication_schedule,
      createdAt: safeDate(subject.created_at),
      lastActivityAt: safeDate(subject.last_activity_at),
      processingRestrictedAt: safeDate(subject.processing_restricted_at),
    },
    family: familyResult.rows[0] ?? null,
    approvedContacts: relationshipsResult.rows,
    privateContactNames: contactAliasesResult.rows,
    contactRequests: contactRequestsResult.rows,
    authoredMessages: messages,
    messageReactions: reactionsResult.rows.map((reaction) => ({
      messageId: reaction.message_id,
      conversationId: reaction.conversation_id,
      reactionCode: reaction.reaction_code,
      createdAt: safeDate(reaction.created_at),
      updatedAt: safeDate(reaction.updated_at),
    })),
    clubhouseProgress: activitiesResult.rows,
    clubhouseDailyActivity: clubhouseDailyResult.rows,
    games: gamesResult.rows,
    calls: callsResult.rows,
    notificationRegistrations: notificationsResult.rows,
    rightsRequests: requestsResult.rows.map(serializePrivacyRequest),
    devices: devicesResult.rows.map((session) => ({
      deviceLabel: session.device_label ?? null,
      clientType: session.client_type,
      createdAt: safeDate(session.created_at),
      lastUsedAt: safeDate(session.last_used_at),
      expiresAt: safeDate(session.expires_at),
      revokedAt: safeDate(session.revoked_at),
    })),
    consents: consentsResult.rows.map((consent) => ({
      purpose: consent.purpose,
      concernsSubject: Boolean(consent.concerns_subject),
      concernedName: consent.concerned_name ?? null,
      givenBySubjectAsGuardian: Boolean(consent.given_by_subject_as_guardian),
      subjectAgreedAt: safeDate(consent.subject_agreed_at),
      subjectDocumentVersion: consent.subject_document_version ?? null,
      guardianAgreedAt: safeDate(consent.guardian_agreed_at),
      guardianDocumentVersion: consent.guardian_document_version ?? null,
      guardianName: consent.guardian_name ?? null,
      updatedAt: safeDate(consent.updated_at),
    })),
    legalEvidence: legalEventsResult.rows.map((event) => ({
      eventType: event.event_type,
      purpose: event.purpose,
      legalBasis: event.legal_basis,
      documentVersion: event.document_version,
      evidence: event.evidence ?? {},
      concernsSubject: Boolean(event.concerns_subject),
      concernedName: event.concerned_name ?? null,
      actedBySubject: Boolean(event.acted_by_subject),
      occurredAt: safeDate(event.occurred_at),
      retainUntil: safeDate(event.retain_until),
    })),
    trustedAdultAccess: subject.role === "relative"
      ? trustedAdultResult.rows.map((access) => ({
          familyName: access.family_name,
          relationship: access.relationship_type,
          relationshipLabel: trustedRelationshipLabels[access.relationship_type] ?? access.relationship_type,
          joinedAt: safeDate(access.joined_at),
          children: (Array.isArray(access.children) ? access.children : []).map((child) => ({
            name: child.childName,
            permissions: {
              messages: Boolean(child.messages),
              audioCalls: Boolean(child.audioCalls),
              videoCalls: Boolean(child.videoCalls),
              games: Boolean(child.games),
            },
            grantedAt: safeDate(child.grantedAt),
          })),
        }))
      : null,
    conversations: conversationsResult.rows.map((conversation) => ({
      conversationId: conversation.conversation_id,
      type: conversation.conversation_type,
      typeLabel: conversationTypeLabels[conversation.conversation_type] ?? conversation.conversation_type,
      contactName: conversation.contact_name,
      contactId: conversation.contact_id,
      contactRole: conversation.contact_role,
      createdAt: safeDate(conversation.created_at),
    })),
    conversationRemovals: conversationRemovalsResult.rows.map((removal) => ({
      conversationId: removal.conversation_id,
      removedAt: safeDate(removal.removed_at),
    })),
    contactBlocks: blocksResult.rows.map((block) => ({
      contactName: block.contact_name,
      contactId: block.contact_id,
      contactRole: block.contact_role,
      blockedAt: safeDate(block.created_at),
      blockedBy: block.blocked_by,
      blockedByLabel: blockAuthorLabels[block.blocked_by] ?? blockAuthorLabels.unknown,
    })),
  };
}
