import test from "node:test";
import assert from "node:assert/strict";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("cycle PostgreSQL enfant → demande/export et confidentialité parent", {
  skip: testDatabaseUrl ? false : "TEST_DATABASE_URL non configurée",
}, async () => {
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.CONTENT_ENCRYPTION_KEY = "privacy-integration-content-key-32-bytes-minimum";
  const [{ initializeDatabase, pool }, { createPrivacyRequest, createReadablePrivacyExport }] = await Promise.all([
    import("./db.js"),
    import("./privacy-service.js"),
  ]);

  await initializeDatabase();
  const client = await pool.connect();
  try {
    await client.query("begin");
    const suffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const parent = (await client.query(
      `insert into accounts(role,email,contact_id,password_hash,display_name)
       values('parent',$1,$2,'hash','Parent test') returning id`,
      [`privacy-parent-${suffix}@example.test`, `SC-${String(Date.now()).slice(-3)}-731-${String(Math.random()).slice(2, 5)}`],
    )).rows[0];
    const family = (await client.query(
      "insert into families(name,legacy_owner_id) values('Famille droits',$1) returning id",
      [parent.id],
    )).rows[0];
    await client.query(
      "insert into family_memberships(family_id,parent_id,role) values($1,$2,'primary')",
      [family.id, parent.id],
    );
    const child = (await client.query(
      `insert into accounts(role,contact_id,password_hash,display_name,parent_id,age,username)
       values('child',$1,'hash','Lina',$2,9,$3) returning id`,
      [`SC-${String(Date.now() + 1).slice(-3)}-732-${String(Math.random()).slice(2, 5)}`, parent.id, `lina-${suffix}`],
    )).rows[0];

    const otherParent = (await client.query(
      `insert into accounts(role,email,contact_id,password_hash,display_name)
       values('parent',$1,$2,'hash','Autre parent') returning id`,
      [`privacy-other-${suffix}@example.test`, `SC-${String(Date.now() + 2).slice(-3)}-733-${String(Math.random()).slice(2, 5)}`],
    )).rows[0];
    const otherFamily = (await client.query(
      "insert into families(name,legacy_owner_id) values('Autre famille',$1) returning id",
      [otherParent.id],
    )).rows[0];
    await client.query(
      "insert into family_memberships(family_id,parent_id,role) values($1,$2,'primary')",
      [otherFamily.id, otherParent.id],
    );
    const friend = (await client.query(
      `insert into accounts(role,contact_id,password_hash,display_name,parent_id,age,username)
       values('child',$1,'hash','Ami',$2,10,$3) returning id`,
      [`SC-${String(Date.now() + 3).slice(-3)}-734-${String(Math.random()).slice(2, 5)}`, otherParent.id, `ami-${suffix}`],
    )).rows[0];
    const conversation = (await client.query(
      "insert into conversations(kind) values('child') returning id",
    )).rows[0];
    await client.query(
      `insert into conversation_members(conversation_id,account_id)
       values($1,$2),($1,$3)`,
      [conversation.id, child.id, friend.id],
    );
    await client.query(
      "insert into messages(conversation_id,sender_id,body) values($1,$2,'Message privé de Lina')",
      [conversation.id, child.id],
    );

    const request = await createPrivacyRequest(client, {
      requesterId: child.id,
      subjectId: child.id,
      requestType: "rectification",
      details: "Je veux corriger mon prénom affiché.",
    });
    assert.equal(request.status, "submitted");
    assert.ok(new Date(request.due_at).getTime() > new Date(request.created_at).getTime());

    const parentExport = await createReadablePrivacyExport(client, {
      requesterId: parent.id,
      subjectId: child.id,
      controllerEmail: "contact@example.test",
    });
    assert.equal(parentExport.authoredMessages[0].content, null);
    assert.equal(parentExport.authoredMessages[0].contentWithheld, true);

    const childExport = await createReadablePrivacyExport(client, {
      requesterId: child.id,
      subjectId: child.id,
      controllerEmail: "contact@example.test",
    });
    assert.equal(childExport.authoredMessages[0].content, "Message privé de Lina");
    assert.equal(childExport.rightsRequests.length, 1);

    // Catégories complémentaires : appareils, consentements, preuves légales,
    // conversations, retraits, blocages et accès des proches autorisés.
    const [accountOne, accountTwo] = [child.id, friend.id].sort();
    await client.query(
      "insert into contact_relationships(account_one_id,account_two_id,conversation_id) values($1,$2,$3)",
      [accountOne, accountTwo, conversation.id],
    );
    await client.query(
      `insert into auth_sessions(account_id,token_hash,client_type,device_id,device_label,expires_at)
       values($1,repeat('a',64),'native','device-secret-id','Tablette Android',now()+interval '30 days')`,
      [child.id],
    );
    await client.query(
      `insert into account_consent_preferences(
         subject_account_id,purpose,subject_agreed_at,subject_document_version,
         guardian_agreed_at,guardian_document_version,guardian_account_id
       ) values($1,'notifications',now(),'v-test',now(),'v-test',$2)`,
      [child.id, parent.id],
    );
    await client.query(
      `insert into legal_events(subject_account_id,actor_account_id,event_type,purpose,legal_basis,document_version)
       values($1,$2,'guardian_consent_granted','notifications','consent','v-test')`,
      [child.id, parent.id],
    );
    const removedConversation = (await client.query(
      "insert into conversations(kind) values('child') returning id",
    )).rows[0];
    await client.query(
      "insert into conversation_removals(conversation_id,account_id) values($1,$2)",
      [removedConversation.id, child.id],
    );
    await client.query(
      `insert into account_blocks(account_id,blocked_account_id,blocked_by_account_id)
       values($1,$2,$3),($2,$1,$4)`,
      [child.id, friend.id, parent.id, otherParent.id],
    );
    const relative = (await client.query(
      `insert into accounts(role,email,contact_id,password_hash,display_name)
       values('relative',$1,$2,'hash','Mamie') returning id`,
      [`privacy-relative-${suffix}@example.test`, `SC-${String(Date.now() + 4).slice(-3)}-735-${String(Math.random()).slice(2, 5)}`],
    )).rows[0];
    await client.query(
      "insert into family_trusted_adults(family_id,account_id,relationship_type,invited_by) values($1,$2,'grandparent',$3)",
      [family.id, relative.id, parent.id],
    );
    await client.query(
      `insert into family_trusted_adult_children(family_id,adult_id,child_id,video_calls_enabled,games_enabled)
       values($1,$2,$3,true,false)`,
      [family.id, relative.id, child.id],
    );

    for (const requesterId of [child.id, parent.id]) {
      const fullExport = await createReadablePrivacyExport(client, {
        requesterId,
        subjectId: child.id,
        controllerEmail: "contact@example.test",
      });
      assert.equal(fullExport.devices.length, 1);
      assert.equal(fullExport.devices[0].deviceLabel, "Tablette Android");
      assert.equal(fullExport.devices[0].clientType, "native");
      const serialized = JSON.stringify(fullExport);
      assert.equal(serialized.includes("device-secret-id"), false);
      assert.equal(serialized.includes("a".repeat(64)), false);
      assert.equal(fullExport.consents[0].purpose, "notifications");
      assert.equal(fullExport.consents[0].guardianName, "Parent test");
      assert.equal(fullExport.legalEvidence[0].eventType, "guardian_consent_granted");
      const approved = fullExport.conversations.find((entry) => entry.conversationId === conversation.id);
      assert.equal(approved.type, "approved_contact");
      assert.equal(approved.typeLabel, "contact approuvé");
      assert.equal(approved.contactName, "Ami");
      assert.ok(fullExport.conversationRemovals.some((entry) => entry.conversationId === removedConversation.id));
      assert.equal(fullExport.contactBlocks.length, 1);
      assert.equal(fullExport.contactBlocks[0].contactName, "Ami");
      assert.equal(fullExport.contactBlocks[0].blockedBy, "parent");
      assert.equal(fullExport.trustedAdultAccess, null);
    }

    const friendExport = await createReadablePrivacyExport(client, {
      requesterId: friend.id,
      subjectId: friend.id,
      controllerEmail: "contact@example.test",
    });
    assert.equal(friendExport.contactBlocks.length, 1);
    assert.equal(friendExport.contactBlocks[0].contactName, "Lina");
    assert.equal(friendExport.contactBlocks[0].blockedBy, "parent");
    assert.equal(JSON.stringify(friendExport.contactBlocks).includes("Autre parent"), false);

    const relativeExport = await createReadablePrivacyExport(client, {
      requesterId: relative.id,
      controllerEmail: "contact@example.test",
    });
    assert.equal(relativeExport.family?.id, family.id);
    assert.deepEqual(relativeExport.trustedAdultAccess.map((access) => ({
      familyName: access.familyName,
      relationshipLabel: access.relationshipLabel,
      children: access.children.map(({ name, permissions }) => ({ name, permissions })),
    })), [{
      familyName: "Famille droits",
      relationshipLabel: "Grand-parent",
      children: [{
        name: "Lina",
        permissions: { messages: true, audioCalls: true, videoCalls: true, games: false },
      }],
    }]);
  } finally {
    await client.query("rollback").catch(() => undefined);
    client.release();
    await pool.end();
  }
});
