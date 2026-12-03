import { e2eIds, e2eUsers, queryE2eDatabase } from "./database.js";
import { expect, test } from "./fixtures.js";
import { expectNoHorizontalOverflow, loginChild, loginParent } from "./helpers.js";

const insertGame = (status, winnerId, currentPlayerId = null) => queryE2eDatabase(
  `insert into game_sessions(
     game_type,player_one_id,player_two_id,invited_by,conversation_id,status,current_player_id,winner_id
   ) values('tic_tac_toe',$1,$2,$1,$3,$4,$5,$6) returning id`,
  [e2eIds.alice, e2eIds.dorian, e2eIds.aliceDorianConversation, status, currentPlayerId, winnerId],
);

test("une partie terminée quitte la conversation et le score victoires/défaites s’affiche", async ({ page }) => {
  await insertGame("completed", e2eIds.alice);
  await insertGame("completed", e2eIds.alice);
  await insertGame("completed", e2eIds.dorian);
  await insertGame("completed", null);
  const activeGame = await insertGame("active", null, e2eIds.alice);

  await page.setViewportSize({ width: 390, height: 844 });
  await loginChild(page, e2eUsers.alice);
  await page.locator("button.conversation-row").filter({ hasText: "Dorian" }).click();
  const conversation = page.getByRole("region", { name: "Conversation avec Dorian" });
  await expect(conversation).toBeVisible();

  const score = conversation.getByRole("status", { name: /^Score des parties/u });
  await expect(score).toHaveAccessibleName("Score des parties : Toi 2, Dorian 1 · 1 égalité");
  await expect(conversation.locator(".conversation-game-card")).toHaveCount(1);
  await expect(conversation.getByText("Partie acceptée · prête à continuer")).toBeVisible();
  await expect(conversation.getByText("Partie terminée")).toHaveCount(0);
  await expect(conversation.getByText("Match nul")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);

  await queryE2eDatabase(
    "update game_sessions set status='completed',current_player_id=null,winner_id=$1,updated_at=now() where id=$2",
    [e2eIds.alice, activeGame.rows[0].id],
  );
  await expect(score).toHaveAccessibleName("Score des parties : Toi 3, Dorian 1 · 1 égalité", { timeout: 15_000 });
  await expect(conversation.locator(".conversation-game-card")).toHaveCount(0);
  await page.screenshot({ path: "test-results/game-score-child.png" });
});

test("le parent voit le score de ses parties avec son enfant dans sa conversation familiale", async ({ page }) => {
  for (const winnerId of [e2eIds.parent, e2eIds.alice, e2eIds.alice]) {
    await queryE2eDatabase(
      `insert into game_sessions(game_type,player_one_id,player_two_id,invited_by,status,winner_id)
       values('connect_four',$1,$2,$1,'completed',$3)`,
      [e2eIds.parent, e2eIds.alice, winnerId],
    );
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await loginParent(page);
  await page.getByRole("button", { name: "Conversations" }).click();
  await page.getByRole("button", { name: `Ouvrir la conversation avec ${e2eUsers.alice.name}` }).click();
  const thread = page.locator(".parent-thread-messages");
  await expect(thread.getByRole("status", { name: /^Score des parties/u }))
    .toHaveAccessibleName(`Score des parties : Vous 1, ${e2eUsers.alice.name} 2`);
  await expect(thread.locator(".conversation-game-card")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/game-score-parent.png" });
});

test("le hub Multijoueur affiche le bilan total et par jeu des parties terminées", async ({ page }) => {
  const games = [
    ["tic_tac_toe", e2eIds.parent],
    ["tic_tac_toe", e2eIds.alice],
    ["tic_tac_toe", null],
    ["connect_four", e2eIds.parent],
    ["naval_battle", e2eIds.alice],
  ];
  for (const [gameType, winnerId] of games) {
    await queryE2eDatabase(
      `insert into game_sessions(game_type,player_one_id,player_two_id,invited_by,status,winner_id)
       values($1,$2,$3,$2,'completed',$4)`,
      [gameType, e2eIds.parent, e2eIds.alice, winnerId],
    );
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await loginParent(page);
  await page.getByRole("button", { name: /Jouer ensemble/u }).click();

  const recordSection = page.getByRole("region", { name: "Mon bilan" });
  await expect(recordSection.getByRole("group", { name: "Total : 2 victoires, 2 défaites, 1 match nul" })).toBeVisible();
  await expect(recordSection.getByRole("listitem", { name: "Puissance 4 : 1 victoire, 0 défaite, 0 match nul" })).toBeVisible();
  await expect(recordSection.getByRole("listitem", { name: "Morpion : 1 victoire, 1 défaite, 1 match nul" })).toBeVisible();
  await expect(recordSection.getByRole("listitem", { name: "Bataille navale : 0 victoire, 1 défaite, 0 match nul" })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: "test-results/game-record-hub.png" });
});
