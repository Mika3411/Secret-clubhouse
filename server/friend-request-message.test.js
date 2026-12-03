import assert from "node:assert/strict";
import test from "node:test";
import { createFriendRequestMessage, parseFriendRequestMessage } from "../src/friend-request-message.js";

test("a child friend request message round-trips the requested contact ID", () => {
  const message = createFriendRequestMessage(" sc-123-456-789 ");
  assert.match(message, /^🤝 Demande d’ami\n/u);
  assert.equal(parseFriendRequestMessage(message), "SC-123-456-789");
});

test("ordinary messages are not treated as friend requests", () => {
  assert.equal(parseFriendRequestMessage("Mon code est SC-123-456-789"), "");
  assert.equal(parseFriendRequestMessage(""), "");
  assert.equal(parseFriendRequestMessage(null), "");
});

test("an invalid contact ID cannot build a friend request message", () => {
  assert.throws(() => createFriendRequestMessage("SC-12"));
});
