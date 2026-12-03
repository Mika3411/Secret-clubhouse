import { Capacitor } from "@capacitor/core";
import {
  clearNativeSessionToken,
  readNativeSessionToken,
  writeNativeSessionToken,
} from "./native-session-memory.js";

const LEGACY_TOKEN_KEY = "secret-clubhouse-session";
const NATIVE_DEVICE_KEY = "secret-clubhouse-native-installation";
const WEB_DEVICE_KEY = "secret-clubhouse-web-installation";
const API_ORIGIN = (import.meta.env?.VITE_API_URL || "").replace(/\/$/, "");
const isNativeClient = Capacitor.isNativePlatform();
let nativeSessionToken = null;
let nativeSessionRevision = 0;

function readOrCreateDeviceId() {
  const storageKey = isNativeClient ? NATIVE_DEVICE_KEY : WEB_DEVICE_KEY;
  try {
    const current = globalThis.localStorage?.getItem(storageKey);
    if (/^[A-Za-z0-9._:-]{8,160}$/u.test(String(current || ""))) return current;
    const generated = globalThis.crypto?.randomUUID?.()
      ?? `installation-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    globalThis.localStorage?.setItem(storageKey, generated);
    return generated;
  } catch {
    return `installation-${globalThis.crypto?.randomUUID?.() ?? Date.now()}`;
  }
}

function sessionDeviceLabel() {
  if (isNativeClient) {
    if (Capacitor.getPlatform() === "ios") return "Application iPhone ou iPad";
    if (Capacitor.getPlatform() === "android") return "Application Android";
    return "Application mobile";
  }
  const userAgent = String(globalThis.navigator?.userAgent || "");
  if (/iPhone|iPad|iPod|Android|Mobile/iu.test(userAgent)) return "Navigateur mobile";
  return "Navigateur web";
}

const sessionDeviceId = readOrCreateDeviceId();
const deviceLabel = sessionDeviceLabel();

function removeLegacyStoredToken() {
  for (const storageName of ["sessionStorage", "localStorage"]) {
    try {
      globalThis[storageName]?.removeItem(LEGACY_TOKEN_KEY);
    } catch {
      // Une ancienne zone de stockage indisponible ne doit pas bloquer l’application.
    }
  }
}

const restoredSessionRevision = nativeSessionRevision;
let nativeSessionReady = isNativeClient
  ? readNativeSessionToken()
      .then((token) => {
        if (nativeSessionRevision === restoredSessionRevision && token) {
          nativeSessionToken = token;
        }
      })
      .catch(() => undefined)
  : Promise.resolve();

const waitForNativeSession = () => nativeSessionReady;

export const hasNativeSession = () => isNativeClient && Boolean(nativeSessionToken);

export const clearToken = () => {
  nativeSessionRevision += 1;
  nativeSessionToken = null;
  removeLegacyStoredToken();
  nativeSessionReady = isNativeClient
    ? clearNativeSessionToken().catch(() => undefined)
    : Promise.resolve();
  return nativeSessionReady;
};

const storeToken = async (token) => {
  if (!isNativeClient) return;
  if (typeof token !== "string" || !token.trim()) throw new Error("Session native invalide.");
  nativeSessionRevision += 1;
  nativeSessionToken = token;
  nativeSessionReady = writeNativeSessionToken(token).catch(() => undefined);
  await nativeSessionReady;
};

async function request(path, options = {}) {
  await waitForNativeSession();
  const headers = new Headers(options.headers);
  headers.set("X-Secret-Clubhouse-Device", sessionDeviceId);
  headers.set("X-Secret-Clubhouse-Device-Label", deviceLabel);
  if (isNativeClient && nativeSessionToken) {
    headers.set("Authorization", `Bearer ${nativeSessionToken}`);
  }
  if (isNativeClient) headers.set("X-Secret-Clubhouse-Client", "native");
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_ORIGIN}/api${path}`, {
    ...options,
    headers,
    credentials: isNativeClient ? "omit" : "include",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 || payload.accountSuspended) await clearToken();
    if (response.status === 423 && payload.processingRestricted && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("secret-clubhouse:processing-restricted", { detail: payload }));
    }
    const error = new Error(payload.error || "Le serveur est indisponible.");
    error.status = response.status;
    error.payload = payload;
    const retryAfter = Number.parseInt(response.headers?.get?.("Retry-After") || "", 10);
    if (Number.isFinite(retryAfter) && retryAfter > 0) error.retryAfter = retryAfter;
    throw error;
  }
  if (payload.token) await storeToken(payload.token);
  return payload;
}

// Supprime sans le relire tout secret laissé par une ancienne version.
removeLegacyStoredToken();

export const api = {
  register: (data) => request("/auth/register", { method: "POST", body: JSON.stringify(data) }),
  registerWithFamilyInvite: (data) => request("/auth/register-with-invite", { method: "POST", body: JSON.stringify(data) }),
  login: (data) => request("/auth/login", { method: "POST", body: JSON.stringify(data) }),
  logout: async () => {
    try {
      await request("/auth/logout", { method: "POST" });
    } finally {
      await clearToken();
    }
  },
  me: () => request("/me"),
  adminAnalytics: () => request("/admin/analytics"),
  adminFamilies: ({ search = "", status = "all", page = 1, pageSize = 20 } = {}) => {
    const params = new URLSearchParams({
      search,
      status,
      page: String(page),
      pageSize: String(pageSize),
    });
    return request(`/admin/families?${params.toString()}`);
  },
  updateAdminAccountStatus: (accountId, data) => request(
    `/admin/accounts/${encodeURIComponent(accountId)}/status`,
    { method: "PATCH", body: JSON.stringify(data) },
  ),
  privacyContact: () => request("/privacy/contact"),
  privacyRequests: () => request("/privacy/requests"),
  submitPrivacyRequest: (data) => request("/privacy/requests", { method: "POST", body: JSON.stringify(data) }),
  privacyExport: (subjectId) => request(`/privacy/export?subjectId=${encodeURIComponent(subjectId)}`),
  deleteParentAccount: (data) => request("/account", { method: "DELETE", body: JSON.stringify(data) }),
  deleteFamily: (data) => request("/family", { method: "DELETE", body: JSON.stringify(data) }),
  family: () => request("/family"),
  familyInvitation: (token) => request("/family/invitations/preview", { method: "POST", body: JSON.stringify({ token }) }),
  inviteFamilyParent: (data) => request("/family/invitations", {
    method: "POST",
    body: JSON.stringify(typeof data === "string" ? { email: data } : data),
  }),
  acceptFamilyInvitation: (token, data = {}) => request("/family/invitations/accept", {
    method: "POST",
    body: JSON.stringify({ token, birthDate: data.birthDate }),
  }),
  revokeFamilyInvitation: (invitationId) => request(`/family/invitations/${encodeURIComponent(invitationId)}`, { method: "DELETE" }),
  removeFamilyParent: (accountId) => request(`/family/members/${encodeURIComponent(accountId)}`, { method: "DELETE" }),
  removeTrustedAdult: (accountId) => request(`/family/trusted-adults/${encodeURIComponent(accountId)}`, { method: "DELETE" }),
  updateParentPassword: (data) => request("/account/password", { method: "PATCH", body: JSON.stringify(data) }),
  accountSessions: () => request("/account/sessions"),
  revokeAccountSession: (sessionId) => request(`/account/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" }),
  revokeOtherAccountSessions: () => request("/account/sessions/revoke-others", { method: "POST" }),
  updateAvatar: (avatar) => request("/account/avatar", { method: "PATCH", body: JSON.stringify({ avatar }) }),
  clubhouse: () => request("/clubhouse"),
  completeClubhouseActivity: (activityId) => request(`/clubhouse/activities/${encodeURIComponent(activityId)}/complete`, { method: "POST" }),
  updateClubhouseAppearance: (unlockId) => request("/clubhouse/appearance", {
    method: "PATCH",
    body: JSON.stringify({ unlockId }),
  }),
  children: () => request("/children"),
  createChild: (data) => request("/children", { method: "POST", body: JSON.stringify(data) }),
  updateChild: (childId, data) => request(`/children/${encodeURIComponent(childId)}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteChild: (childId) => request(`/children/${encodeURIComponent(childId)}`, { method: "DELETE" }),
  heartbeat: (state = "foreground", { keepalive = false } = {}) => request("/presence/heartbeat", {
    method: "POST",
    body: JSON.stringify({ state }),
    keepalive,
  }),
  presence: (contactIds) => request(`/presence?contactIds=${encodeURIComponent(contactIds.join(","))}`),
  notificationConsent: () => request("/privacy/notification-consent"),
  setNotificationConsent: (agreed) => request("/privacy/notification-consent", {
    method: "PUT",
    body: JSON.stringify({ agreed }),
  }),
  childNotificationConsent: (childId) => request(`/children/${encodeURIComponent(childId)}/privacy/notification-consent`),
  setChildNotificationConsent: (childId, agreed) => request(`/children/${encodeURIComponent(childId)}/privacy/notification-consent`, {
    method: "PUT",
    body: JSON.stringify({ agreed }),
  }),
  pushPublicKey: () => request("/push/public-key"),
  subscribePush: (subscription, vapidKeyId = "") => request("/push/subscribe", {
    method: "POST",
    body: JSON.stringify({ subscription, vapidKeyId }),
  }),
  unsubscribePush: (endpoint) => request("/push/subscribe", { method: "DELETE", body: JSON.stringify({ endpoint }) }),
  saveNativePushToken: (token, details = {}) => request("/push/native-token", {
    method: "POST",
    body: JSON.stringify({
      token,
      ...(typeof details === "string" ? { platform: details } : details),
    }),
  }),
  nativePushStatus: (deviceId) => request(`/push/native-token?deviceId=${encodeURIComponent(deviceId)}`),
  deleteNativePushToken: (details = {}) => request("/push/native-token", {
    method: "DELETE",
    body: JSON.stringify(details),
  }),
  conversations: () => request("/conversations"),
  setConversationContactAlias: (conversationId, alias) => request(
    `/conversations/${encodeURIComponent(conversationId)}/contact-alias`,
    {
      method: "PATCH",
      body: JSON.stringify({ alias }),
    },
  ),
  conversationMessages: (conversationId, { before = "", limit = 50 } = {}) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (before) params.set("before", before);
    return request(`/conversations/${encodeURIComponent(conversationId)}/messages?${params.toString()}`);
  },
  syncConversations: (cursor = "0") => request(`/conversations/sync?cursor=${encodeURIComponent(cursor)}`),
  openFamilyConversation: (contactId) => request("/family-conversations", { method: "POST", body: JSON.stringify({ contactId }) }),
  contactRequests: () => request("/contact-requests"),
  addContact: (contactId, requesterContactId = "") => request("/contact-requests", {
    method: "POST",
    body: JSON.stringify({ contactId, ...(requesterContactId ? { requesterContactId } : {}) }),
  }),
  respondToContactRequest: (requestId, action) => request(`/contact-requests/${encodeURIComponent(requestId)}`, {
    method: "PATCH",
    body: JSON.stringify({ action }),
  }),
  games: () => request("/games"),
  gameContacts: () => request("/game-contacts"),
  inviteGame: (contactId, gameType = "connect_four") => request("/games", { method: "POST", body: JSON.stringify({ contactId, gameType }) }),
  respondToGame: (gameId, action) => request(`/games/${encodeURIComponent(gameId)}`, { method: "PATCH", body: JSON.stringify({ action }) }),
  stopGame: (gameId) => request(`/games/${encodeURIComponent(gameId)}`, { method: "PATCH", body: JSON.stringify({ action: "stop" }) }),
  playGameMove: (gameId, move) => request(`/games/${encodeURIComponent(gameId)}/moves`, { method: "POST", body: JSON.stringify({ move }) }),
  sendMessage: (conversationId, text, { replyToMessageId = null } = {}) => request(
    `/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({ text, replyToMessageId }),
    },
  ),
  blockContact: (contactId, forContactId = "") => request("/blocks", {
    method: "POST",
    body: JSON.stringify({ contactId, ...(forContactId ? { forContactId } : {}) }),
  }),
  unblockContact: (contactId, forContactId = "") => request("/blocks", {
    method: "DELETE",
    body: JSON.stringify({ contactId, ...(forContactId ? { forContactId } : {}) }),
  }),
  deleteMessage: (conversationId, messageId) => request(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
    { method: "DELETE" },
  ),
  removeConversation: (conversationId) => request(
    `/conversations/${encodeURIComponent(conversationId)}`,
    { method: "DELETE" },
  ),
  reactToMessage: (conversationId, messageId, reactionCode) => request(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/reaction`,
    {
      method: "PUT",
      body: JSON.stringify({ reactionCode }),
    },
  ),
  forwardMessage: (conversationId, messageId, targetConversationId) => request(
    `/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}/forward`,
    {
      method: "POST",
      body: JSON.stringify({ targetConversationId }),
    },
  ),
  markConversationRead: (conversationId, messageIds = []) => request(`/conversations/${encodeURIComponent(conversationId)}/read`, {
    method: "POST",
    body: JSON.stringify({ messageIds }),
  }),
  calls: () => request("/calls"),
  startCall: (conversationId, callType) => request(`/conversations/${encodeURIComponent(conversationId)}/calls`, { method: "POST", body: JSON.stringify({ callType }) }),
  call: (callId, afterSignal = 0) => request(`/calls/${encodeURIComponent(callId)}?afterSignal=${encodeURIComponent(afterSignal)}`),
  sendCallSignal: (callId, signalType, payload) => request(`/calls/${encodeURIComponent(callId)}/signals`, { method: "POST", body: JSON.stringify({ signalType, payload }) }),
  respondToCall: (callId, action) => request(`/calls/${encodeURIComponent(callId)}`, { method: "PATCH", body: JSON.stringify({ action }) }),
  typing: (conversationId) => request(`/conversations/${encodeURIComponent(conversationId)}/typing`),
  setTyping: (conversationId, active) => request(`/conversations/${encodeURIComponent(conversationId)}/typing`, { method: "POST", body: JSON.stringify({ active }) }),
  sendMedia: (conversationId, files) => { const body = new FormData(); files.forEach((file) => body.append("media", file)); return request(`/conversations/${conversationId}/media`, { method: "POST", body }); },
  media: async (messageId) => {
    await waitForNativeSession();
    const headers = new Headers();
    headers.set("X-Secret-Clubhouse-Device", sessionDeviceId);
    headers.set("X-Secret-Clubhouse-Device-Label", deviceLabel);
    if (isNativeClient && nativeSessionToken) {
      headers.set("Authorization", `Bearer ${nativeSessionToken}`);
    }
    if (isNativeClient) {
      headers.set("X-Secret-Clubhouse-Client", "native");
    }
    const response = await fetch(`${API_ORIGIN}/api/media/${messageId}`, {
      headers,
      credentials: isNativeClient ? "omit" : "include",
    });
    if (!response.ok) {
      if (response.status === 401) await clearToken();
      throw new Error("Média indisponible.");
    }
    return URL.createObjectURL(await response.blob());
  },
};
