// Conversations automatiques entre frères et sœurs d’une même famille.
// Chaque paire d’enfants rattachés à la même famille reçoit une conversation
// privée à deux membres, sans demande d’ami : les deux enfants sont déjà sous
// l’autorité des mêmes parents. Les règles parentales (pause, horaires,
// médias) restent appliquées par les contrôles habituels de conversation, qui
// vérifient chaque enfant membre.

/**
 * Retourne toutes les paires ordonnées (id le plus petit en premier) d’une
 * liste d’identifiants d’enfants, sans doublon.
 * @param {string[]} childIds
 * @returns {Array<[string, string]>}
 */
export function siblingPairs(childIds) {
  const ids = [...new Set((childIds ?? []).filter(Boolean).map(String))].sort();
  const pairs = [];
  for (let first = 0; first < ids.length; first += 1) {
    for (let second = first + 1; second < ids.length; second += 1) {
      pairs.push([ids[first], ids[second]]);
    }
  }
  return pairs;
}

/**
 * Crée ou répare, dans la transaction de l’appelant, une conversation privée
 * pour chaque paire d’enfants de la famille. Idempotent.
 * @param {{ query: Function }} executor client PostgreSQL déjà en transaction
 * @param {string} familyId
 * @returns {Promise<number>} nombre de conversations nouvellement créées
 */
export async function provisionFamilySiblingConversations(executor, familyId) {
  if (!familyId) return 0;
  // Chemin rapide : la liste des conversations est chargée souvent ; sans
  // paire manquante ni adhésion perdue, aucun verrou familial n’est pris.
  const missingResult = await executor.query(
    `select exists(
       select 1
       from family_children first_child
       join accounts first_account on first_account.id=first_child.child_id and first_account.role='child'
       join family_children second_child
         on second_child.family_id=first_child.family_id and first_child.child_id<second_child.child_id
       join accounts second_account on second_account.id=second_child.child_id and second_account.role='child'
       where first_child.family_id=$1
         and not exists(
           select 1 from family_sibling_conversations sibling
           join conversation_members first_member
             on first_member.conversation_id=sibling.conversation_id and first_member.account_id=sibling.child_one_id
           join conversation_members second_member
             on second_member.conversation_id=sibling.conversation_id and second_member.account_id=sibling.child_two_id
           where sibling.child_one_id=first_child.child_id and sibling.child_two_id=second_child.child_id
         )
     ) as missing`,
    [familyId],
  );
  if (!missingResult.rows[0]?.missing) return 0;
  await executor.query(
    "select pg_advisory_xact_lock(hashtext('family-siblings'),hashtext($1))",
    [familyId],
  );
  const childrenResult = await executor.query(
    `select family_child.child_id
     from family_children family_child
     join accounts child on child.id=family_child.child_id and child.role='child'
     where family_child.family_id=$1
     order by family_child.child_id`,
    [familyId],
  );
  const pairs = siblingPairs(childrenResult.rows.map((row) => row.child_id));
  let created = 0;
  for (const [childOneId, childTwoId] of pairs) {
    const existing = await executor.query(
      `select conversation_id from family_sibling_conversations
       where child_one_id=$1 and child_two_id=$2`,
      [childOneId, childTwoId],
    );
    let conversationId = existing.rows[0]?.conversation_id;
    if (!conversationId) {
      // Réutilise une conversation à deux déjà ouverte entre eux (par exemple
      // par une partie multijoueur) pour ne jamais dupliquer leur historique.
      const reusable = await executor.query(
        `select conversation.id
         from conversations conversation
         where conversation.kind='child'
           and exists(select 1 from conversation_members member
             where member.conversation_id=conversation.id and member.account_id=$1)
           and exists(select 1 from conversation_members member
             where member.conversation_id=conversation.id and member.account_id=$2)
           and (select count(*) from conversation_members member
             where member.conversation_id=conversation.id)=2
           and not exists(select 1 from family_sibling_conversations sibling
             where sibling.conversation_id=conversation.id)
         order by conversation.created_at,conversation.id
         limit 1`,
        [childOneId, childTwoId],
      );
      conversationId = reusable.rows[0]?.id;
      if (!conversationId) {
        const conversation = await executor.query(
          "insert into conversations(kind) values('child') returning id",
        );
        conversationId = conversation.rows[0].id;
        created += 1;
      }
      await executor.query(
        `insert into family_sibling_conversations(family_id,child_one_id,child_two_id,conversation_id)
         values($1,$2,$3,$4)
         on conflict(child_one_id,child_two_id) do nothing`,
        [familyId, childOneId, childTwoId, conversationId],
      );
    }
    await executor.query(
      `insert into conversation_members(conversation_id,account_id) values($1,$2),($1,$3)
       on conflict(conversation_id,account_id) do nothing`,
      [conversationId, childOneId, childTwoId],
    );
  }
  return created;
}

/**
 * Provisionne les conversations de fratrie de la famille d’un parent ou d’un
 * enfant. Les proches autorisés n’ont aucune famille gérée : rien à faire.
 * @param {{ query: Function }} executor
 * @param {string} accountId
 */
export async function provisionSiblingConversationsForAccount(executor, accountId) {
  const familyResult = await executor.query(
    `select family_id from family_memberships where parent_id=$1
     union
     select family_id from family_children where child_id=$1`,
    [accountId],
  );
  let created = 0;
  for (const row of familyResult.rows) {
    created += await provisionFamilySiblingConversations(executor, row.family_id);
  }
  return created;
}
