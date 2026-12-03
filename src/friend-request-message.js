const friendRequestHeading = "Demande d’ami";
const contactIdPattern = /^SC-\d{3}-\d{3}-\d{3}$/u;
const friendRequestMessagePattern = /^🤝 Demande d[’']ami\s*\n[\s\S]*?\b(SC-\d{3}-\d{3}-\d{3})\b/u;

/**
 * Builds the message a child sends to their parents to ask for a friend request.
 * @param {string} contactId
 */
export function createFriendRequestMessage(contactId) {
  const normalizedId = String(contactId ?? "").trim().toUpperCase();
  if (!contactIdPattern.test(normalizedId)) throw new Error("Identifiant de contact invalide.");
  return `🤝 ${friendRequestHeading}\nPeux-tu envoyer une demande d’ami à ${normalizedId} ?`;
}

/**
 * Returns the requested friend contact ID when a message is a child's friend request.
 * @param {unknown} text
 * @returns {string}
 */
export function parseFriendRequestMessage(text) {
  return String(text ?? "").match(friendRequestMessagePattern)?.[1] ?? "";
}
