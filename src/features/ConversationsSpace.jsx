import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Anchor } from "@phosphor-icons/react/Anchor";
import { ArrowLeft } from "@phosphor-icons/react/ArrowLeft";
import { ArrowBendUpLeft } from "@phosphor-icons/react/ArrowBendUpLeft";
import { CaretRight } from "@phosphor-icons/react/CaretRight";
import { ChatCircleDots } from "@phosphor-icons/react/ChatCircleDots";
import { Check } from "@phosphor-icons/react/Check";
import { CheckCircle } from "@phosphor-icons/react/CheckCircle";
import { Clock } from "@phosphor-icons/react/Clock";
import { Copy } from "@phosphor-icons/react/Copy";
import { DotsThree } from "@phosphor-icons/react/DotsThree";
import { GameController } from "@phosphor-icons/react/GameController";
import { GridFour } from "@phosphor-icons/react/GridFour";
import { LockKey } from "@phosphor-icons/react/LockKey";
import { Microphone } from "@phosphor-icons/react/Microphone";
import { MicrophoneSlash } from "@phosphor-icons/react/MicrophoneSlash";
import { PaperPlaneTilt } from "@phosphor-icons/react/PaperPlaneTilt";
import { PencilSimple } from "@phosphor-icons/react/PencilSimple";
import { Phone } from "@phosphor-icons/react/Phone";
import { PhoneDisconnect } from "@phosphor-icons/react/PhoneDisconnect";
import { Plus } from "@phosphor-icons/react/Plus";
import { Shield } from "@phosphor-icons/react/Shield";
import { ShieldCheck } from "@phosphor-icons/react/ShieldCheck";
import { ShareFat } from "@phosphor-icons/react/ShareFat";
import { Trash } from "@phosphor-icons/react/Trash";
import { Prohibit } from "@phosphor-icons/react/Prohibit";
import { Smiley } from "@phosphor-icons/react/Smiley";
import { SpeakerHigh } from "@phosphor-icons/react/SpeakerHigh";
import { SpeakerSlash } from "@phosphor-icons/react/SpeakerSlash";
import { Trophy } from "@phosphor-icons/react/Trophy";
import { UserCircle } from "@phosphor-icons/react/UserCircle";
import { UserPlus } from "@phosphor-icons/react/UserPlus";
import { VideoCamera } from "@phosphor-icons/react/VideoCamera";
import { VideoCameraSlash } from "@phosphor-icons/react/VideoCameraSlash";
import { X } from "@phosphor-icons/react/X";
import { api } from "../api";
import { createWebRtcSession, getChannelPolicy, openCameraStream, openMicrophoneStream, stopMediaStream } from "../webrtc";
import { clearContactRequestFromUrl, formatServerMessageTime } from "../app-core";
import { splitMessageLinks } from "../message-links";
import { parseFriendRequestMessage } from "../friend-request-message";
import {
  describeMessageContent,
  getMessageReactionOption,
  messageReactionOptions,
} from "../../shared/message-interactions";
import {
  callAvailabilityPolicy,
  normalizePresenceAvailability,
} from "../presence";
import "../styles/conversations.css";
import { Capacitor, endNativeSystemCall } from "../native-notifications";
import { beginIncomingCallAlert } from "../incoming-call-alerts";
import { Avatar, ParentModeNavigation, TrustedAdultNavigation } from "./AuthenticatedShared";
import {
  ConversationMediaMessage,
  ConversationVoiceMessage,
  MessageStatus,
  VoiceMessage,
  VoiceRecorder,
} from "./conversations/media/ConversationMedia";
import {
  TypingIndicator,
  useTypingIndicator,
} from "./conversations/thread/TypingIndicator";
import { useConversationBottom } from "./conversations/thread/useConversationBottom";
export { TypingIndicator, useTypingIndicator } from "./conversations/thread/TypingIndicator";
export { scrollConversationToLatest } from "./conversations/thread/useConversationBottom";

function MessageText({ text }) {
  return (
    <span className="message-text">
      {splitMessageLinks(text).map((part, index) => part.type === "link"
        ? (
          <a
            className="message-link"
            href={part.href}
            key={`link-${index}`}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
          >
            {part.value}
          </a>
          )
        : <span key={`text-${index}`}>{part.value}</span>)}
    </span>
  );
}

async function copyTextToClipboard(text) {
  const value = String(text ?? "").trim();
  if (!value) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Certains WebView refusent l’API moderne malgré une action utilisateur.
    }
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();
  return copied;
}

function MessageReplyQuote({ message, messages, parent = false }) {
  if (!message.replyToMessageId) return null;
  const original = messages.find((candidate) => candidate.id === message.replyToMessageId);
  return (
    <div className={`message-reply-quote${parent ? " message-reply-quote--parent" : ""}`}>
      <ArrowBendUpLeft size={14} weight="bold" aria-hidden="true" />
      <span><strong>Réponse</strong><small>{describeMessageContent(original)}</small></span>
    </div>
  );
}

function MessageReactionBar({ message, parent = false, disabled = false, onReact }) {
  if (!message.reactions?.length) return null;
  return (
    <div className={`message-reactions${parent ? " message-reactions--parent" : ""}`} aria-label="Réactions au message">
      {message.reactions.map((reaction) => {
        const option = getMessageReactionOption(reaction.code);
        if (!option) return null;
        return (
          <button
            type="button"
            className={reaction.reactedByMe ? "is-mine" : ""}
            key={reaction.code}
            aria-label={`${option.label}, ${reaction.count} réaction${reaction.count > 1 ? "s" : ""}`}
            aria-pressed={reaction.reactedByMe}
            disabled={disabled}
            onClick={() => onReact?.(message, reaction.reactedByMe ? null : reaction.code)}
          >
            <span aria-hidden="true">{option.emoji}</span>
            <strong>{reaction.count}</strong>
          </button>
        );
      })}
    </div>
  );
}

function MessageActionSheet({
  message,
  forwardTargets = [],
  parent = false,
  busy = false,
  feedback = "",
  onClose,
  onReply,
  onCopy,
  onForward,
  onReact,
  onDelete,
}) {
  const [showForwardTargets, setShowForwardTargets] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const canDelete = Boolean(onDelete) && message.direction === "sent" && message.messageKind === "user" && !message.deleted;
  const currentReaction = message.reactions?.find((reaction) => reaction.reactedByMe)?.code ?? null;

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [busy, onClose]);

  return createPortal((
    <div className="message-action-backdrop" role="presentation" onMouseDown={() => { if (!busy) onClose(); }}>
      <section
        className={`message-action-sheet${parent ? " message-action-sheet--parent" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="message-action-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <span>Message</span>
            <h2 id="message-action-title">{confirmDelete ? "Supprimer ce message ?" : showForwardTargets ? "Transférer à…" : "Que voulez-vous faire ?"}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer les actions"><X size={22} weight="bold" /></button>
        </header>

        {confirmDelete ? (
          <div className="message-delete-confirm">
            <p>{parent
              ? "Le message sera effacé pour tout le monde dans cette conversation. Cette action est définitive."
              : "Ton message disparaîtra pour tout le monde dans cette conversation. Tu ne pourras pas le récupérer."}</p>
            <div className="message-delete-confirm__actions">
              <button type="button" onClick={() => setConfirmDelete(false)} disabled={busy}>Annuler</button>
              <button type="button" className="is-danger" onClick={onDelete} disabled={busy}><Trash size={19} weight="bold" aria-hidden="true" /> Supprimer</button>
            </div>
          </div>
        ) : showForwardTargets ? (
          <div className="message-forward-targets">
            {forwardTargets.length ? forwardTargets.map((target) => (
              <button type="button" key={target.id} disabled={busy} onClick={() => onForward(target)}>
                <span aria-hidden="true">{target.initials || String(target.name ?? "?").slice(0, 2).toUpperCase()}</span>
                <strong>{target.name}</strong>
                <small>{target.relation || (target.isFamily ? "Famille" : "Contact autorisé")}</small>
                <CaretRight size={18} weight="bold" aria-hidden="true" />
              </button>
            )) : (
              <p>Aucune autre conversation n’est disponible pour le moment.</p>
            )}
            <button type="button" className="message-forward-back" onClick={() => setShowForwardTargets(false)} disabled={busy}>
              <ArrowLeft size={17} weight="bold" /> Retour aux actions
            </button>
          </div>
        ) : (
          <>
            <div className="message-reaction-picker" aria-label="Choisir une réaction">
              {messageReactionOptions.map((reaction) => (
                <button
                  type="button"
                  className={currentReaction === reaction.code ? "is-selected" : ""}
                  key={reaction.code}
                  aria-label={reaction.label}
                  aria-pressed={currentReaction === reaction.code}
                  disabled={busy}
                  onClick={() => onReact(currentReaction === reaction.code ? null : reaction.code)}
                >
                  <span aria-hidden="true">{reaction.emoji}</span>
                </button>
              ))}
            </div>
            <div className="message-action-grid">
              <button type="button" disabled={busy} onClick={onReply}><ArrowBendUpLeft size={21} weight="bold" /><span>Répondre</span></button>
              <button type="button" disabled={busy || !message.text} onClick={onCopy}><Copy size={21} weight="bold" /><span>Copier</span></button>
              <button type="button" disabled={busy || !forwardTargets.length || message.messageKind !== "user"} onClick={() => setShowForwardTargets(true)}><ShareFat size={21} weight="fill" /><span>Transférer</span></button>
              {canDelete && <button type="button" className="is-danger" disabled={busy} onClick={() => setConfirmDelete(true)}><Trash size={21} weight="bold" /><span>Supprimer</span></button>}
            </div>
          </>
        )}
        {feedback && <p className="message-action-feedback" role="status">{feedback}</p>}
      </section>
    </div>
  ), document.body);
}

function InteractiveConversationMessage({
  message,
  messages,
  parent = false,
  interactionsDisabled = false,
  friendRequestContactId = "",
  onReviewFriendRequest,
  onOpenActions,
  onReact,
}) {
  const textMessage = message.type === "text";
  if (message.type === "deleted") {
    return (
      <div className={`interactive-message interactive-message--${message.direction}${parent ? " interactive-message--parent" : ""}`}>
        <div className="interactive-message__content">
          <div className={parent ? `parent-message-bubble parent-message-bubble--${message.direction} is-deleted` : `bubble bubble--${message.direction} bubble--deleted`}>
            <p><em>Message supprimé</em></p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={`interactive-message interactive-message--${message.direction}${parent ? " interactive-message--parent" : ""}`}>
      <div className="interactive-message__content">
        {!textMessage && <MessageReplyQuote message={message} messages={messages} parent={parent} />}
        {message.isForwarded && <span className="message-forwarded-label"><ShareFat size={13} weight="fill" /> Transféré</span>}
        {message.type === "audio"
          ? <ConversationVoiceMessage message={message} parent={parent} />
          : message.type === "image" || message.type === "video"
            ? <ConversationMediaMessage message={message} parent={parent} />
            : parent
              ? (
                <div className={`parent-message-bubble parent-message-bubble--${message.direction} ${message.messageKind === "automatic" ? "is-automatic" : ""}`}>
                  <MessageReplyQuote message={message} messages={messages} parent />
                  <p><MessageText text={message.text} /></p>
                  <span className="parent-message-meta">{message.messageKind === "automatic" && <em>Automatique</em>}<time>{message.time}</time>{message.direction === "sent" && <MessageStatus status={message.status ?? "sent"} />}</span>
                  {friendRequestContactId && onReviewFriendRequest && (
                    <button type="button" className="parent-friend-request-action" onClick={() => onReviewFriendRequest(friendRequestContactId)}>
                      <UserPlus size={17} weight="bold" aria-hidden="true" /> Vérifier et envoyer la demande
                    </button>
                  )}
                </div>
                )
              : (
                <div className={`bubble bubble--${message.direction} bubble--interactive ${message.messageKind === "automatic" ? "bubble--automatic" : ""}`}>
                  <MessageReplyQuote message={message} messages={messages} />
                  <MessageText text={message.text} />
                  <span className="bubble__meta">{message.messageKind === "automatic" && <small>Automatique</small>}{message.direction === "sent" && <MessageStatus status={message.status ?? "sent"} />}</span>
                </div>
                )}
        <MessageReactionBar message={message} parent={parent} disabled={interactionsDisabled} onReact={onReact} />
      </div>
      <button
        type="button"
        className="message-action-trigger"
        onClick={() => onOpenActions(message)}
        aria-label="Actions du message"
      >
        <DotsThree size={22} weight="bold" aria-hidden="true" />
      </button>
    </div>
  );
}

// Retirer une conversation de sa propre liste, après confirmation. L’autre
// participant garde son historique ; la conversation revient avec un nouveau
// message.
function ConversationRemovalControl({ contactName, parent = false, onRemove }) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await onRemove();
    } catch (removeError) {
      setError(removeError?.message || "La conversation n’a pas pu être retirée.");
      setBusy(false);
    }
  };
  if (!isConfirming) {
    return (
      <button type="button" className="conversation-removal-trigger" onClick={() => setIsConfirming(true)}>
        <Trash size={16} weight="bold" aria-hidden="true" /> {parent ? "Retirer cette conversation de ma liste" : "Retirer de ma liste"}
      </button>
    );
  }
  return (
    <div className="conversation-removal-confirm" role="group" aria-label="Confirmer le retrait de la conversation">
      <p>{parent
        ? `La conversation avec ${contactName} disparaîtra de vos appareils. ${contactName} garde son historique, et la conversation reviendra avec un nouveau message.`
        : `La discussion avec ${contactName} disparaîtra de ta liste. Elle reviendra si quelqu’un t’écrit de nouveau.`}</p>
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" onClick={() => { setIsConfirming(false); setError(""); }} disabled={busy}>Annuler</button>
        <button type="button" className="is-danger" onClick={() => void remove()} disabled={busy}>{busy ? "Retrait…" : "Retirer"}</button>
      </div>
    </div>
  );
}

// Bloquer ou débloquer un contact approuvé, avec confirmation. La personne
// bloquée n’est pas prévenue ; un parent de l’enfant reçoit une alerte.
function ContactBlockControl({ contactName, blocked = false, byParent = false, parent = false, onToggle }) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      await onToggle();
      setIsConfirming(false);
    } catch (toggleError) {
      setError(toggleError?.message || "Cette action n’a pas pu être enregistrée.");
    } finally {
      setBusy(false);
    }
  };
  if (blocked) {
    return (
      <div className="contact-block-banner" role="status">
        <p>{parent
          ? `Vous avez bloqué ${contactName}. Vous ne pouvez plus vous écrire, vous appeler ni jouer ensemble.`
          : byParent
            ? `Ton parent a bloqué ${contactName}. Vous ne pouvez plus vous écrire, vous appeler ni jouer ensemble. Parles-en avec lui si tu veux comprendre pourquoi.`
            : `Tu as bloqué ${contactName}. Vous ne pouvez plus vous écrire, vous appeler ni jouer ensemble.`}</p>
        {error && <p role="alert">{error}</p>}
        <button type="button" onClick={() => void toggle()} disabled={busy}>{busy ? "Déblocage…" : "Débloquer"}</button>
      </div>
    );
  }
  if (!isConfirming) {
    return (
      <button type="button" className="conversation-removal-trigger contact-block-trigger" onClick={() => setIsConfirming(true)}>
        <Prohibit size={16} weight="bold" aria-hidden="true" /> {parent ? `Bloquer ${contactName}` : "Bloquer"}
      </button>
    );
  }
  return (
    <div className="conversation-removal-confirm" role="group" aria-label="Confirmer le blocage">
      <p>{parent
        ? `${contactName} ne pourra plus vous écrire, vous appeler ni jouer avec vous. Il ou elle ne sera pas prévenu(e). Vous pourrez débloquer à tout moment.`
        : `${contactName} ne pourra plus t’écrire, t’appeler ni jouer avec toi. Ton parent sera prévenu. Tu pourras débloquer quand tu veux.`}</p>
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" onClick={() => { setIsConfirming(false); setError(""); }} disabled={busy}>Annuler</button>
        <button type="button" className="is-danger" onClick={() => void toggle()} disabled={busy}>{busy ? "Blocage…" : "Bloquer"}</button>
      </div>
    </div>
  );
}

// Séparateur de jour réel (Aujourd’hui, Hier, 12 nov.) au lieu d’un
// « Aujourd’hui » figé, y compris pour les messages plus anciens chargés.
function messageDayKey(createdAt) {
  const date = new Date(createdAt ?? "");
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("fr-FR");
}

function messageDayLabel(createdAt) {
  const date = new Date(createdAt ?? "");
  if (Number.isNaN(date.getTime())) return "Aujourd’hui";
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Aujourd’hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: "numeric" }),
  });
}

function renderDaySeparator(messages, index, className) {
  const key = messageDayKey(messages[index]?.createdAt);
  if (index > 0 && key === messageDayKey(messages[index - 1]?.createdAt)) return null;
  return <div key={`day-${messages[index].id}`} className={className}>{messageDayLabel(messages[index]?.createdAt)}</div>;
}

export const conversationGameOptions = [
  {
    id: "connect_four",
    title: "Puissance 4",
    description: "Aligne quatre jetons avant ton adversaire.",
    Icon: GameController,
  },
  {
    id: "tic_tac_toe",
    title: "Morpion",
    description: "Aligne trois symboles sur une grille de neuf cases.",
    Icon: GridFour,
  },
  {
    id: "naval_battle",
    title: "Bataille navale",
    description: "Repère la flotte adverse sur une grille 5 × 5.",
    Icon: Anchor,
  },
];

export const conversationGameById = Object.fromEntries(
  conversationGameOptions.map((game) => [game.id, game]),
);

export const normalizeConversationGame = (game) => ({
  ...game,
  id: game.id,
  gameType: game.gameType ?? game.game_type ?? "connect_four",
  status: game.status ?? "pending",
  playerOneId: game.playerOneId ?? game.player_one_id,
  playerTwoId: game.playerTwoId ?? game.player_two_id,
  playerOneName: game.playerOneName ?? game.player_one_name ?? "",
  playerTwoName: game.playerTwoName ?? game.player_two_name ?? "",
  playerOneContactId: game.playerOneContactId ?? game.player_one_contact_id ?? "",
  playerTwoContactId: game.playerTwoContactId ?? game.player_two_contact_id ?? "",
  currentPlayerId: game.currentPlayerId ?? game.current_player_id ?? null,
  winnerId: game.winnerId ?? game.winner_id ?? null,
  createdAt: game.createdAt ?? game.created_at ?? new Date().toISOString(),
  updatedAt: game.updatedAt ?? game.updated_at ?? game.createdAt ?? game.created_at ?? new Date().toISOString(),
});

export const isGameWithContact = (game, contactId) => (
  game.playerOneContactId === contactId || game.playerTwoContactId === contactId
);

// A finished or stopped game no longer needs a card in the conversation; its result lives in the score.
export const isConversationGameCardVisible = (game) => game.status !== "cancelled" && game.status !== "completed";

export const findConversationGameScore = (scores, contactId) => {
  const entry = (scores ?? []).find((item) => (item.contactId ?? item.contact_id) === contactId);
  return {
    wins: Number(entry?.wins) || 0,
    losses: Number(entry?.losses) || 0,
    draws: Number(entry?.draws) || 0,
  };
};

export function ConversationGameScore({ score, contactName, parent = false }) {
  if (!score) return null;
  const selfLabel = parent ? "Vous" : "Toi";
  const drawsLabel = score.draws ? ` · ${score.draws} égalité${score.draws > 1 ? "s" : ""}` : "";
  const summary = `Score des parties : ${selfLabel} ${score.wins}, ${contactName} ${score.losses}${drawsLabel}`;
  return (
    <div className={`conversation-game-score ${parent ? "conversation-game-score--parent" : ""}`} role="status" aria-label={summary}>
      <Trophy size={17} weight="fill" aria-hidden="true" />
      <span className="conversation-game-score__label">Score</span>
      <span className="conversation-game-score__board" aria-hidden="true">
        <span><small>{selfLabel}</small><strong>{score.wins}</strong></span>
        <em>–</em>
        <span><strong>{score.losses}</strong><small>{contactName}</small></span>
      </span>
      {score.draws > 0 && <span className="conversation-game-score__draws" aria-hidden="true">{score.draws} égalité{score.draws > 1 ? "s" : ""}</span>}
    </div>
  );
}

export function useConversationGameInvites({ contactId, enabled, inviteGame }) {
  const [games, setGames] = useState([]);
  const [score, setScore] = useState(null);
  const [actionError, setActionError] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const actionLockRef = useRef(false);

  useEffect(() => {
    let isActive = true;
    setGames([]);
    setScore(null);
    setActionError("");
    if (!enabled || !contactId) return () => { isActive = false; };

    const refresh = async () => {
      try {
        const result = await api.games();
        if (!isActive) return;
        const nextGames = (result.games ?? [])
          .map(normalizeConversationGame)
          .filter((game) => isGameWithContact(game, contactId));
        setGames(nextGames);
        if (Array.isArray(result.scores)) setScore(findConversationGameScore(result.scores, contactId));
      } catch {
        // Messaging remains usable if the game list cannot be refreshed.
      }
    };

    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => {
      isActive = false;
      window.clearInterval(timer);
    };
  }, [contactId, enabled]);

  const sendInvitation = async (gameType) => {
    if (actionLockRef.current) throw new Error("Une invitation est déjà en cours d’envoi.");
    if (games.some((game) => game.gameType === gameType && game.status === "pending")) {
      throw new Error(`Une invitation à ${conversationGameById[gameType]?.title ?? "ce jeu"} est déjà en attente.`);
    }
    actionLockRef.current = true;
    setBusyAction("invite");
    setActionError("");
    try {
      const result = inviteGame
        ? await inviteGame(contactId, gameType)
        : await api.inviteGame(contactId, gameType);
      const game = normalizeConversationGame(result.game ?? result);
      setGames((current) => [game, ...current.filter((item) => item.id !== game.id)]);
      return game;
    } catch (error) {
      setActionError(error.message);
      throw error;
    } finally {
      actionLockRef.current = false;
      setBusyAction("");
    }
  };

  const respondToInvitation = async (game, action) => {
    if (actionLockRef.current) return null;
    actionLockRef.current = true;
    setBusyAction(`${action}:${game.id}`);
    setActionError("");
    try {
      const result = await api.respondToGame(game.id, action);
      const updated = normalizeConversationGame(result.game ?? result);
      setGames((current) => action === "stop"
        ? current.filter((item) => item.id !== updated.id)
        : current.map((item) => item.id === updated.id ? updated : item));
      return updated;
    } catch (error) {
      setActionError(error.message);
      throw error;
    } finally {
      actionLockRef.current = false;
      setBusyAction("");
    }
  };

  const visibleGames = useMemo(() => [...games]
    .filter(isConversationGameCardVisible)
    .sort((first, second) => new Date(first.updatedAt).getTime() - new Date(second.updatedAt).getTime())
    .slice(-3), [games]);

  return {
    games: visibleGames,
    score,
    actionError,
    busyAction,
    clearActionError: () => setActionError(""),
    sendInvitation,
    respondToInvitation,
  };
}

export function ConversationGameInviteDialog({ contactName, relation, parent = false, onClose, onSend }) {
  const [selectedGameType, setSelectedGameType] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape" && !isSending) onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isSending, onClose]);

  const submitInvitation = async (event) => {
    event.preventDefault();
    if (!selectedGameType || isSending) return;
    setIsSending(true);
    setError("");
    try {
      await onSend(selectedGameType);
      onClose();
    } catch (requestError) {
      setError(requestError.message || "L’invitation n’a pas pu être envoyée.");
      setIsSending(false);
    }
  };

  return createPortal((
    <div className="conversation-game-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isSending) onClose();
    }}>
      <section className={`conversation-game-dialog ${parent ? "conversation-game-dialog--parent" : ""}`} role="dialog" aria-modal="true" aria-labelledby="conversation-game-title">
        <button type="button" className="conversation-game-dialog__close" onClick={onClose} disabled={isSending} aria-label="Fermer le choix du jeu"><X size={21} weight="bold" /></button>
        <div className="conversation-game-dialog__heading">
          <span><GameController size={30} weight="fill" /></span>
          <div><small>Invitation privée</small><h2 id="conversation-game-title">Inviter {contactName} à jouer</h2></div>
        </div>
        <div className="conversation-game-dialog__target">
          <ShieldCheck size={19} weight="fill" />
          <span><strong>{contactName}</strong><small>{relation || "Contact autorisé"} · destinataire verrouillé</small></span>
          <CheckCircle size={19} weight="fill" />
        </div>
        <form onSubmit={submitInvitation}>
          <fieldset>
            <legend>Choisis un jeu</legend>
            <div className="conversation-game-options">
              {conversationGameOptions.map(({ id, title, description, Icon }) => (
                <button type="button" key={id} className={selectedGameType === id ? "is-selected" : ""} onClick={() => { setSelectedGameType(id); setError(""); }} aria-pressed={selectedGameType === id}>
                  <span><Icon size={23} weight="fill" /></span>
                  <span><strong>{title}</strong><small>{description}</small></span>
                  <span className="conversation-game-option__check">{selectedGameType === id && <Check size={15} weight="bold" />}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {error && <p className="conversation-game-dialog__error" role="alert">{error}</p>}
          <button type="submit" className="conversation-game-dialog__send" disabled={!selectedGameType || isSending}>
            <PaperPlaneTilt size={19} weight="fill" />
            {isSending ? "Envoi de l’invitation…" : "Envoyer l’invitation"}
          </button>
        </form>
        <p className="conversation-game-dialog__privacy"><LockKey size={15} weight="fill" /> La partie reste privée dans Secret Clubhouse.</p>
      </section>
    </div>
  ), document.body);
}

export function ConversationGameInviteCard({ game, contactId, contactName, parent = false, busyAction, onRespond, onOpenGames }) {
  const [error, setError] = useState("");
  const [isConfirmingStop, setIsConfirmingStop] = useState(false);
  const gameDetails = conversationGameById[game.gameType] ?? conversationGameById.connect_four;
  const GameIcon = gameDetails.Icon;
  const direction = game.playerTwoContactId === contactId ? "sent" : "received";
  const isReceivedInvitation = game.status === "pending" && direction === "received";
  const isBusy = busyAction.endsWith(`:${game.id}`);
  const canStop = game.status === "active" || (game.status === "pending" && direction === "sent");
  const statusCopy = game.status === "pending"
    ? direction === "sent"
      ? "Invitation envoyée · en attente de réponse"
      : parent ? `${contactName} vous invite à jouer` : `${contactName} t’invite à jouer`
    : game.status === "active"
      ? "Partie acceptée · prête à continuer"
      : game.status === "declined"
        ? "Invitation refusée"
        : game.status === "cancelled"
          ? "Partie arrêtée"
          : game.winnerId ? "Partie terminée" : "Match nul";

  useEffect(() => {
    if (!canStop) setIsConfirmingStop(false);
  }, [canStop]);

  const respond = async (action) => {
    setError("");
    try {
      await onRespond(game, action);
      if (action === "stop") setIsConfirmingStop(false);
    } catch (requestError) {
      setError(requestError.message || "Cette partie n’est plus disponible.");
    }
  };

  return (
    <article className={`conversation-game-card conversation-game-card--${direction} ${parent ? "conversation-game-card--parent" : ""}`}>
      <span className="conversation-game-card__icon"><GameIcon size={25} weight="fill" /></span>
      <div className="conversation-game-card__copy">
        <small>Invitation à jouer</small>
        <strong>{gameDetails.title}</strong>
        <span>{statusCopy}</span>
      </div>
      {isReceivedInvitation && (
        <div className="conversation-game-card__actions">
          <button type="button" className="is-secondary" onClick={() => void respond("decline")} disabled={isBusy}>Refuser</button>
          <button type="button" onClick={() => void respond("accept")} disabled={isBusy}>{isBusy ? "Réponse…" : "Accepter"}</button>
        </div>
      )}
      {canStop && !isConfirmingStop && (
        <div className={`conversation-game-card__controls ${game.status === "pending" ? "is-single" : ""}`}>
          {game.status === "active" && <button type="button" className="conversation-game-card__open" onClick={() => onOpenGames?.(game)} disabled={isBusy}><GameController size={17} weight="fill" /> Jouer</button>}
          <button type="button" className="conversation-game-card__stop" onClick={() => { setIsConfirmingStop(true); setError(""); }} disabled={isBusy}>
            <X size={16} weight="bold" />
            {game.status === "pending" ? "Annuler l’invitation" : "Arrêter"}
          </button>
        </div>
      )}
      {canStop && isConfirmingStop && (
        <div className="conversation-game-card__stop-confirmation">
          <strong>{game.status === "pending" ? "Annuler cette invitation ?" : "Arrêter la partie pour vous deux ?"}</strong>
          <div>
            <button type="button" onClick={() => setIsConfirmingStop(false)} disabled={isBusy}>Garder</button>
            <button type="button" onClick={() => void respond("stop")} disabled={isBusy}>{isBusy ? "Arrêt…" : "Oui, arrêter"}</button>
          </div>
        </div>
      )}
      <span className="conversation-game-card__meta"><Clock size={12} weight="fill" /> {formatServerMessageTime(game.createdAt)}</span>
      {error && <p className="conversation-game-card__error" role="alert">{error}</p>}
    </article>
  );
}

export function formatCallDuration(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function AudioCallScreen({ child, conversation, policy, autoReply, onClose }) {
  const remoteAudioRef = useRef(null);
  const localStreamRef = useRef(null);
  const receivedStreamRef = useRef(null);
  const remoteSourceRef = useRef(null);
  const rtcSessionRef = useRef(null);
  const streamCleanupsRef = useRef([]);
  const [phase, setPhase] = useState("ready");
  const [error, setError] = useState("");
  const [connectionState, setConnectionState] = useState("new");
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOff, setIsSpeakerOff] = useState(false);
  const [duration, setDuration] = useState(0);

  const cleanUpCall = () => {
    rtcSessionRef.current?.close();
    rtcSessionRef.current = null;
    stopMediaStream(localStreamRef.current);
    stopMediaStream(remoteSourceRef.current);
    localStreamRef.current = null;
    receivedStreamRef.current = null;
    remoteSourceRef.current = null;
    streamCleanupsRef.current.forEach((cleanup) => cleanup());
    streamCleanupsRef.current = [];
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
  };

  useEffect(() => () => cleanUpCall(), []);

  useEffect(() => {
    if (phase !== "active") return undefined;
    const timer = window.setInterval(() => setDuration((current) => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (remoteAudioRef.current && receivedStreamRef.current) remoteAudioRef.current.srcObject = receivedStreamRef.current;
  }, [phase]);

  const startCall = async () => {
    if (!policy.allowed || phase === "connecting") return;
    cleanUpCall();
    setError("");
    setDuration(0);
    setIsMuted(false);
    setIsSpeakerOff(false);
    setConnectionState("connecting");
    setPhase("connecting");

    try {
      throw new Error("Utilisez le flux d’appel serveur depuis une conversation authentifiée.");
    } catch (callError) {
      cleanUpCall();
      setPhase("error");
      setConnectionState("failed");
      setError(callError?.name === "NotAllowedError"
        ? "Le micro est fermé pour le moment. Demande de l’aide à un adulte, puis réessaie."
        : callError?.message ?? "Impossible de démarrer l’appel audio sur cet appareil.");
    }
  };

  const toggleMicrophone = () => {
    const nextMuted = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !nextMuted; });
    setIsMuted(nextMuted);
  };

  const toggleSpeaker = () => {
    const nextSpeakerOff = !isSpeakerOff;
    if (remoteAudioRef.current) remoteAudioRef.current.muted = nextSpeakerOff;
    setIsSpeakerOff(nextSpeakerOff);
  };

  const endCall = () => {
    cleanUpCall();
    onClose();
  };

  const isInCall = phase === "connecting" || phase === "active";

  if (!isInCall) {
    return (
      <section className="audio-call-screen audio-call-screen--lobby" aria-label={`Préparer l’appel audio avec ${conversation.name}`}>
        <header className="video-call-topbar">
          <button type="button" className="video-call-back" onClick={onClose} aria-label="Retour à la conversation"><ArrowLeft size={23} weight="bold" /></button>
          <span><ShieldCheck size={17} weight="fill" /> Appel protégé</span>
        </header>
        <div className="audio-lobby-card">
          <div className="audio-lobby-avatar"><Avatar person={conversation} size="hero" availability={conversation.availability} /><span><Phone size={25} weight="fill" /></span></div>
          <small>Contact approuvé</small>
          <h1>Appeler {conversation.name} ?</h1>
          <p>Le micro reste actif uniquement pendant l’appel.</p>
          <div className={`video-policy ${policy.allowed ? "is-allowed" : "is-blocked"}`}>
            {policy.allowed ? <ShieldCheck size={20} weight="fill" /> : <LockKey size={20} weight="fill" />}
            <span><strong>{policy.allowed ? "Tu peux appeler maintenant" : policy.reason}</strong><small>{policy.detail}</small></span>
          </div>
          {!policy.allowed && autoReply?.enabled && autoReply.message.trim() && <div className="call-auto-reply"><ChatCircleDots size={20} weight="fill" /><span><strong>Réponse automatique à l’appelant</strong><p>« {autoReply.message} »</p></span></div>}
          {error && <div className="video-call-error" role="alert"><MicrophoneSlash size={20} weight="fill" /><span>{error}</span></div>}
          <div className="video-lobby-actions">
            <button type="button" className="audio-start-button" onClick={startCall} disabled={!policy.allowed}>
              <Microphone size={21} weight="fill" /> Démarrer avec mon micro
            </button>
          </div>
          <div className="video-privacy-note"><LockKey size={15} weight="fill" /> Aucun numéro de téléphone n’est partagé.</div>
        </div>
      </section>
    );
  }

  return (
    <section className="audio-call-screen audio-call-screen--active" aria-label={`Appel audio avec ${conversation.name}`}>
      <audio ref={remoteAudioRef} autoPlay aria-label={`Audio de ${conversation.name}`} />
      <header className="audio-call-topbar">
        <span className={`connection-dot ${connectionState === "connected" ? "is-connected" : ""}`} />
        <span>{connectionState === "connected" ? "WebRTC connecté" : "Connexion sécurisée…"}</span>
        <strong>{formatCallDuration(duration)}</strong>
      </header>
      <div className="audio-call-center">
        <div className="audio-call-avatar">
          <span className="audio-pulse audio-pulse--one" />
          <span className="audio-pulse audio-pulse--two" />
          <Avatar person={conversation} size="hero" availability={conversation.availability} />
        </div>
        <h1>{conversation.name}</h1>
        <p>En appel avec {child.name}</p>
        <div className="audio-waveform" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <span key={index} style={{ "--wave-index": index }} />)}</div>
      </div>
      <div className="video-call-controls audio-call-controls" aria-label="Contrôles de l’appel audio">
        <button type="button" onClick={toggleMicrophone} className={isMuted ? "is-off" : ""} aria-label={isMuted ? "Réactiver le micro" : "Couper le micro"} aria-pressed={isMuted}>
          {isMuted ? <MicrophoneSlash size={25} weight="fill" /> : <Microphone size={25} weight="fill" />}
          <span>{isMuted ? "Micro coupé" : "Micro"}</span>
        </button>
        <button type="button" onClick={endCall} className="hangup-button" aria-label="Raccrocher">
          <PhoneDisconnect size={27} weight="fill" />
          <span>Raccrocher</span>
        </button>
        <button type="button" onClick={toggleSpeaker} className={isSpeakerOff ? "is-off" : ""} aria-label={isSpeakerOff ? "Réactiver le haut-parleur" : "Couper le haut-parleur"} aria-pressed={isSpeakerOff}>
          {isSpeakerOff ? <SpeakerSlash size={25} weight="fill" /> : <SpeakerHigh size={25} weight="fill" />}
          <span>{isSpeakerOff ? "Son coupé" : "Haut-parleur"}</span>
        </button>
      </div>
    </section>
  );
}

export function VideoCallScreen({ child, conversation, policy, autoReply, onClose }) {
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const receivedStreamRef = useRef(null);
  const remoteSourceRef = useRef(null);
  const rtcSessionRef = useRef(null);
  const streamCleanupsRef = useRef([]);
  const [phase, setPhase] = useState("ready");
  const [error, setError] = useState("");
  const [connectionState, setConnectionState] = useState("new");
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [duration, setDuration] = useState(0);

  const cleanUpCall = () => {
    rtcSessionRef.current?.close();
    rtcSessionRef.current = null;
    stopMediaStream(localStreamRef.current);
    stopMediaStream(remoteSourceRef.current);
    localStreamRef.current = null;
    receivedStreamRef.current = null;
    remoteSourceRef.current = null;
    streamCleanupsRef.current.forEach((cleanup) => cleanup());
    streamCleanupsRef.current = [];
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  };

  useEffect(() => () => cleanUpCall(), []);

  useEffect(() => {
    if (phase !== "active") return undefined;
    const timer = window.setInterval(() => setDuration((current) => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (!isInCall) return;
    if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
    if (remoteVideoRef.current && receivedStreamRef.current) remoteVideoRef.current.srcObject = receivedStreamRef.current;
  }, [phase]);

  const startCall = async () => {
    if (!policy.allowed || phase === "connecting") return;
    cleanUpCall();
    setError("");
    setDuration(0);
    setIsMuted(false);
    setIsCameraOff(false);
    setConnectionState("connecting");
    setPhase("connecting");

    try {
      throw new Error("Utilisez le flux d’appel serveur depuis une conversation authentifiée.");
    } catch (callError) {
      cleanUpCall();
      setPhase("error");
      setConnectionState("failed");
      setError(callError?.name === "NotAllowedError"
        ? "La caméra ou le micro est fermé pour le moment. Demande de l’aide à un adulte, puis réessaie."
        : callError?.message ?? "Impossible de démarrer la visio sur cet appareil.");
    }
  };

  const toggleMicrophone = () => {
    const audioTracks = localStreamRef.current?.getAudioTracks() ?? [];
    if (!audioTracks.length) return;
    const nextMuted = !isMuted;
    audioTracks.forEach((track) => { track.enabled = !nextMuted; });
    setIsMuted(nextMuted);
  };

  const toggleCamera = () => {
    const videoTracks = localStreamRef.current?.getVideoTracks() ?? [];
    const nextCameraOff = !isCameraOff;
    videoTracks.forEach((track) => { track.enabled = !nextCameraOff; });
    setIsCameraOff(nextCameraOff);
  };

  const endCall = () => {
    cleanUpCall();
    onClose();
  };

  const hasMicrophone = (localStreamRef.current?.getAudioTracks().length ?? 0) > 0;
  const isInCall = phase === "connecting" || phase === "active";

  if (!isInCall) {
    return (
      <section className="video-call-screen video-call-screen--lobby" aria-label={`Préparer la visio avec ${conversation.name}`}>
        <header className="video-call-topbar">
          <button type="button" className="video-call-back" onClick={onClose} aria-label="Retour à la conversation"><ArrowLeft size={23} weight="bold" /></button>
          <span><ShieldCheck size={17} weight="fill" /> Visio protégée</span>
        </header>
        <div className="video-lobby-card">
          <div className="video-lobby-avatar"><Avatar person={conversation} size="hero" availability={conversation.availability} /><span><VideoCamera size={26} weight="fill" /></span></div>
          <small>Contact approuvé</small>
          <h1>Appeler {conversation.name} en visio ?</h1>
          <p>La caméra et le micro restent actifs uniquement pendant l’appel.</p>
          <div className={`video-policy ${policy.allowed ? "is-allowed" : "is-blocked"}`}>
            {policy.allowed ? <ShieldCheck size={20} weight="fill" /> : <LockKey size={20} weight="fill" />}
            <span><strong>{policy.allowed ? "Tu peux appeler maintenant" : policy.reason}</strong><small>{policy.detail}</small></span>
          </div>
          {!policy.allowed && autoReply?.enabled && autoReply.message.trim() && <div className="call-auto-reply"><ChatCircleDots size={20} weight="fill" /><span><strong>Réponse automatique à l’appelant</strong><p>« {autoReply.message} »</p></span></div>}
          {error && <div className="video-call-error" role="alert"><VideoCameraSlash size={20} weight="fill" /><span>{error}</span></div>}
          <div className="video-lobby-actions">
            <button type="button" className="video-start-button" onClick={startCall} disabled={!policy.allowed}>
              <VideoCamera size={21} weight="fill" /> Démarrer avec ma caméra
            </button>
          </div>
          <div className="video-privacy-note"><LockKey size={15} weight="fill" /> Aucun numéro de téléphone n’est partagé.</div>
        </div>
      </section>
    );
  }

  return (
    <section className="video-call-screen" aria-label={`Visio avec ${conversation.name}`}>
      <video ref={remoteVideoRef} className="remote-video" autoPlay playsInline aria-label={`Vidéo de ${conversation.name}`} />
      <div className="video-call-shade" />
      <header className="video-call-topbar video-call-topbar--active">
        <div><span className={`connection-dot ${connectionState === "connected" ? "is-connected" : ""}`} /><span>{connectionState === "connected" ? "WebRTC connecté" : "Connexion sécurisée…"}</span></div>
        <strong>{formatCallDuration(duration)}</strong>
      </header>
      <div className="video-call-person">
        <strong>{conversation.name}</strong>
        <span>Contact approuvé</span>
      </div>
      <div className={`local-video-wrap ${isCameraOff ? "is-off" : ""}`}>
        <video ref={localVideoRef} className="local-video" autoPlay playsInline muted aria-label={`Aperçu caméra de ${child.name}`} />
        {isCameraOff && <span><VideoCameraSlash size={21} weight="fill" /> Caméra coupée</span>}
        <small>Toi</small>
      </div>
      <div className="video-call-controls" aria-label="Contrôles de l’appel">
        <button type="button" onClick={toggleMicrophone} className={isMuted ? "is-off" : ""} disabled={!hasMicrophone} aria-label={hasMicrophone ? (isMuted ? "Réactiver le micro" : "Couper le micro") : "Micro indisponible"} aria-pressed={isMuted}>
          {isMuted ? <MicrophoneSlash size={25} weight="fill" /> : <Microphone size={25} weight="fill" />}
          <span>{hasMicrophone ? (isMuted ? "Micro coupé" : "Micro") : "Sans micro"}</span>
        </button>
        <button type="button" onClick={endCall} className="hangup-button" aria-label="Raccrocher">
          <PhoneDisconnect size={27} weight="fill" />
          <span>Raccrocher</span>
        </button>
        <button type="button" onClick={toggleCamera} className={isCameraOff ? "is-off" : ""} aria-label={isCameraOff ? "Réactiver la caméra" : "Couper la caméra"} aria-pressed={isCameraOff}>
          {isCameraOff ? <VideoCameraSlash size={25} weight="fill" /> : <VideoCamera size={25} weight="fill" />}
          <span>{isCameraOff ? "Caméra coupée" : "Caméra"}</span>
        </button>
      </div>
    </section>
  );
}

export function RealtimeCallScreen({
  account,
  conversation,
  callType,
  direction = "outgoing",
  initialCall = null,
  initialIceServers = [],
  acceptedNatively = false,
  webNotificationEnabled = false,
  policy,
  onClose,
  onConversationRefresh,
}) {
  const isVideo = callType === "video";
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const rtcSessionRef = useRef(null);
  const callRef = useRef(initialCall);
  const lastSignalIdRef = useRef("0");
  const processingSignalsRef = useRef(false);
  const acceptedOfferRef = useRef(false);
  const acceptedAnswerRef = useRef(false);
  const closedExplicitlyRef = useRef(false);
  const callScreenUnmountedRef = useRef(false);
  const nativeResumeStartedRef = useRef(false);
  const acceptedNativelyRef = useRef(acceptedNatively);
  const [call, setCall] = useState(initialCall);
  const [phase, setPhase] = useState(direction === "incoming" ? (acceptedNatively ? "requesting-media" : "incoming") : "ready");
  const [error, setError] = useState("");
  const [connectionState, setConnectionState] = useState("new");
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isSpeakerOff, setIsSpeakerOff] = useState(false);
  const [isRemoteVideoReady, setIsRemoteVideoReady] = useState(false);
  const [duration, setDuration] = useState(0);
  const configuredPolicy = policy ?? { allowed: true, detail: "Tout est prêt." };
  const availabilityPolicy = callAvailabilityPolicy(conversation.availability);
  const effectivePolicy = direction === "outgoing" && configuredPolicy.allowed && !availabilityPolicy.allowed
    ? availabilityPolicy
    : configuredPolicy;
  acceptedNativelyRef.current = acceptedNatively;

  const releaseMedia = () => {
    rtcSessionRef.current?.close();
    rtcSessionRef.current = null;
    stopMediaStream(localStreamRef.current);
    stopMediaStream(remoteStreamRef.current);
    localStreamRef.current = null;
    remoteStreamRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    setIsRemoteVideoReady(false);
  };

  const updateCall = (nextCall) => {
    callRef.current = nextCall;
    setCall(nextCall);
  };

  const attachStreams = () => {
    if (localVideoRef.current && localStreamRef.current) localVideoRef.current.srcObject = localStreamRef.current;
    if (remoteVideoRef.current && remoteStreamRef.current && remoteVideoRef.current.srcObject !== remoteStreamRef.current) {
      setIsRemoteVideoReady(false);
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) remoteAudioRef.current.srcObject = remoteStreamRef.current;
  };

  const openLocalStream = () => isVideo ? openCameraStream() : openMicrophoneStream();

  const createPeer = (localStream, iceServers, callId) => {
    const session = createWebRtcSession({
      localStream,
      iceServers,
      onIceCandidate: (candidate) => api.sendCallSignal(callId, "ice", candidate),
      onRemoteStream: (stream) => {
        remoteStreamRef.current = stream;
        attachStreams();
      },
      onStateChange: (state) => {
        setConnectionState(state);
        if (state === "connected") setPhase("active");
        if (state === "failed") {
          setError("La connexion WebRTC a échoué. Vérifiez le réseau ou la configuration TURN.");
          setPhase("error");
        }
      },
    });
    rtcSessionRef.current = session;
    return session;
  };

  useEffect(() => {
    if (!acceptedNatively || initialCall?.status !== "accepted") return;
    callRef.current = initialCall;
    setCall(initialCall);
  }, [acceptedNatively, initialCall]);

  useEffect(() => {
    if (!acceptedNatively || direction !== "incoming" || nativeResumeStartedRef.current) return undefined;
    nativeResumeStartedRef.current = true;
    let active = true;
    const resumeAcceptedCall = async () => {
      try {
        if (!callRef.current || callRef.current.status !== "accepted") throw new Error("Cet appel n’est plus actif.");
        setPhase("requesting-media");
        const localStream = await openLocalStream();
        if (!active) {
          stopMediaStream(localStream);
          return;
        }
        localStreamRef.current = localStream;
        createPeer(localStream, initialIceServers, callRef.current.id);
        setConnectionState("connecting");
        setPhase("connecting");
        attachStreams();
      } catch (callError) {
        releaseMedia();
        if (callRef.current?.status === "accepted") {
          void endNativeSystemCall(callRef.current.id, "ended");
          try {
            const ended = await api.respondToCall(callRef.current.id, "hangup");
            updateCall(ended.call);
            closedExplicitlyRef.current = true;
          } catch {
            // Le serveur ou l’autre participant a peut-être déjà terminé l’appel.
          }
        }
        if (!active) return;
        setPhase("error");
        setError(callError?.name === "NotAllowedError"
          ? `${isVideo ? "La caméra ou le micro est fermé" : "Le micro est fermé"} pour le moment. L’appel a été terminé.`
          : callError?.message ?? "Impossible de reprendre l’appel accepté.");
      }
    };
    void resumeAcceptedCall();
    return () => { active = false; };
  }, [acceptedNatively]);

  useEffect(() => {
    attachStreams();
  }, [phase]);

  useEffect(() => {
    if (phase !== "active") return undefined;
    const timer = window.setInterval(() => setDuration((current) => current + 1), 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()
      || direction !== "incoming"
      || phase !== "incoming"
      || call?.status !== "ringing") return undefined;
    return beginIncomingCallAlert({
      callId: call.id,
      conversationId: call.conversationId,
      expiresAt: call.expiresAt,
      showNotification: webNotificationEnabled,
    });
  }, [call?.id, call?.status, direction, phase, webNotificationEnabled]);

  useEffect(() => {
    callScreenUnmountedRef.current = false;
    return () => {
    callScreenUnmountedRef.current = true;
    const currentCall = callRef.current;
    if (!closedExplicitlyRef.current && currentCall && ["ringing", "accepted"].includes(currentCall.status)) {
      void api.respondToCall(currentCall.id, "hangup").catch(() => undefined);
      void endNativeSystemCall(currentCall.id, "ended");
    }
    releaseMedia();
    };
  }, []);

  const processSignals = async (signals) => {
    const session = rtcSessionRef.current;
    if (!session) return;
    for (const signal of signals) {
      if (signal.signalType === "offer" && direction === "incoming" && !acceptedOfferRef.current) {
        const answer = await session.acceptOffer(signal.payload);
        acceptedOfferRef.current = true;
        await api.sendCallSignal(callRef.current.id, "answer", answer);
      } else if (signal.signalType === "answer" && direction === "outgoing" && !acceptedAnswerRef.current) {
        await session.acceptAnswer(signal.payload);
        acceptedAnswerRef.current = true;
      } else if (signal.signalType === "ice") {
        try {
          await session.addRemoteCandidate(signal.payload);
        } catch {
          // Un candidat réseau invalide est ignoré : le relire toutes les
          // 750 ms bloquerait les signaux suivants pour toute la durée de l’appel.
        }
      }
      lastSignalIdRef.current = String(signal.id);
    }
  };

  useEffect(() => {
    if (!call?.id || !["incoming", "outgoing-ringing", "connecting", "active"].includes(phase)) return undefined;
    let active = true;
    const refresh = async () => {
      if (!active || processingSignalsRef.current) return;
      processingSignalsRef.current = true;
      try {
        const result = await api.call(call.id, lastSignalIdRef.current);
        if (!active) return;
        updateCall(result.call);
        await processSignals(result.signals ?? []);
        if (result.call.status === "accepted" && phase === "outgoing-ringing") setPhase("connecting");
        if (result.call.status === "accepted" && direction === "incoming" && phase === "incoming" && !acceptedNativelyRef.current) {
          closedExplicitlyRef.current = true;
          releaseMedia();
          setPhase("answered-elsewhere");
        } else if (result.call.status === "declined") {
          releaseMedia();
          void endNativeSystemCall(result.call.id, "declined");
          setPhase("declined");
          void onConversationRefresh?.();
        } else if (result.call.status === "cancelled") {
          releaseMedia();
          void endNativeSystemCall(result.call.id, "cancelled");
          setPhase("cancelled");
        } else if (result.call.status === "missed") {
          releaseMedia();
          void endNativeSystemCall(result.call.id, "missed");
          setPhase("missed");
        } else if (result.call.status === "ended") {
          releaseMedia();
          void endNativeSystemCall(result.call.id, "ended");
          setPhase("ended");
        }
      } catch (refreshError) {
        if (active && refreshError.status !== 404) setError(refreshError.message);
      } finally {
        processingSignalsRef.current = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 750);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [call?.id, phase]);

  const startOutgoingCall = async () => {
    if (!effectivePolicy.allowed || phase !== "ready") return;
    setError("");
    setPhase("requesting-media");
    try {
      const localStream = await openLocalStream();
      // L’écran a pu être fermé pendant la demande caméra/micro : on rend
      // aussitôt le matériel au lieu de faire sonner le contact.
      if (callScreenUnmountedRef.current) {
        localStream.getTracks().forEach((track) => track.stop());
        return;
      }
      localStreamRef.current = localStream;
      const result = await api.startCall(conversation.id, callType);
      if (callScreenUnmountedRef.current) {
        localStream.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
        void api.respondToCall(result.call.id, "hangup").catch(() => undefined);
        return;
      }
      updateCall(result.call);
      const session = createPeer(localStream, result.iceServers, result.call.id);
      const offer = await session.createOffer();
      await api.sendCallSignal(result.call.id, "offer", offer);
      setConnectionState("connecting");
      setPhase("outgoing-ringing");
      attachStreams();
    } catch (callError) {
      releaseMedia();
      setPhase("error");
      setError(callError?.name === "NotAllowedError"
        ? `${isVideo ? "La caméra ou le micro est fermé" : "Le micro est fermé"} pour le moment. Demande de l’aide à un adulte, puis réessaie.`
        : callError?.message ?? "Impossible de démarrer l’appel.");
      if (callError?.payload?.autoReplySent) void onConversationRefresh?.();
    }
  };

  const acceptIncomingCall = async () => {
    if (!callRef.current || phase !== "incoming") return;
    setError("");
    setPhase("requesting-media");
    try {
      const localStream = await openLocalStream();
      localStreamRef.current = localStream;
      const result = await api.respondToCall(callRef.current.id, "accept");
      updateCall(result.call);
      createPeer(localStream, result.iceServers, result.call.id);
      setConnectionState("connecting");
      setPhase("connecting");
      attachStreams();
    } catch (callError) {
      releaseMedia();
      if (callRef.current?.status === "ringing") {
        try {
          const declined = await api.respondToCall(callRef.current.id, "decline");
          updateCall(declined.call);
          closedExplicitlyRef.current = true;
          void onConversationRefresh?.();
        } catch {
          // L’appel peut avoir expiré ou avoir déjà été annulé par l’appelant.
        }
      }
      setPhase("error");
      setError(callError?.name === "NotAllowedError"
        ? `${isVideo ? "La caméra ou le micro est fermé" : "Le micro est fermé"} pour le moment. L’appel n’a pas pu commencer.`
        : callError?.message ?? "Impossible d’accepter l’appel.");
    }
  };

  const declineIncomingCall = async () => {
    if (!callRef.current) return;
    setPhase("responding");
    void endNativeSystemCall(callRef.current.id, "declined");
    try {
      await api.respondToCall(callRef.current.id, "decline");
      closedExplicitlyRef.current = true;
      await onConversationRefresh?.();
      onClose();
    } catch (callError) {
      setError(callError.message);
      setPhase("incoming");
    }
  };

  const finishCall = async () => {
    const currentCall = callRef.current;
    setPhase("ending");
    if (currentCall) void endNativeSystemCall(currentCall.id, "ended");
    try {
      if (currentCall && ["ringing", "accepted"].includes(currentCall.status)) {
        await api.respondToCall(currentCall.id, "hangup");
      }
    } catch {
      // La fermeture locale doit rester immédiate même si le réseau vient de tomber.
    }
    closedExplicitlyRef.current = true;
    releaseMedia();
    await onConversationRefresh?.();
    onClose();
  };

  const closeTerminalState = async () => {
    closedExplicitlyRef.current = true;
    releaseMedia();
    await onConversationRefresh?.();
    onClose();
  };

  const toggleMicrophone = () => {
    const nextMuted = !isMuted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !nextMuted; });
    setIsMuted(nextMuted);
  };

  const toggleCamera = () => {
    const nextCameraOff = !isCameraOff;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = !nextCameraOff; });
    setIsCameraOff(nextCameraOff);
  };

  const toggleSpeaker = () => {
    const nextSpeakerOff = !isSpeakerOff;
    if (remoteAudioRef.current) remoteAudioRef.current.muted = nextSpeakerOff;
    setIsSpeakerOff(nextSpeakerOff);
  };

  const terminalCopy = {
    declined: ["Appel refusé", `${conversation.name} ne peut pas répondre pour le moment.`],
    "answered-elsewhere": ["Appel pris sur un autre appareil", "La sonnerie a été arrêtée ici."],
    cancelled: ["Appel annulé", "L’appel a été annulé avant la connexion."],
    missed: ["Pas de réponse", `${conversation.name} n’a pas répondu à temps.`],
    ended: ["Appel terminé", `La conversation avec ${conversation.name} est terminée.`],
    error: ["Appel impossible", error || "La connexion n’a pas pu être établie."],
  };
  const isTerminal = Boolean(terminalCopy[phase]);
  const isPreparing = phase === "requesting-media";
  const isIncoming = direction === "incoming" && (phase === "incoming" || phase === "responding" || isPreparing);
  const isLive = ["outgoing-ringing", "connecting", "active", "ending"].includes(phase);
  const connectionLabel = phase === "outgoing-ringing"
    ? `Appel de ${conversation.name}…`
    : phase === "active" || connectionState === "connected"
      ? "WebRTC connecté"
      : "Connexion sécurisée…";

  if (!isLive) {
    const [terminalTitle, terminalDetail] = terminalCopy[phase] ?? [];
    return (
      <section className={`${isVideo ? "video" : "audio"}-call-screen ${isVideo ? "video" : "audio"}-call-screen--lobby`} aria-label={isIncoming ? `Appel entrant de ${conversation.name}` : `Préparer l’appel avec ${conversation.name}`}>
        <header className="video-call-topbar">
          {!isIncoming && <button type="button" className="video-call-back" onClick={isTerminal ? closeTerminalState : onClose} aria-label="Retour à la conversation"><ArrowLeft size={23} weight="bold" /></button>}
          <span><ShieldCheck size={17} weight="fill" /> {isIncoming ? "Appel entrant privé" : "Appel protégé"}</span>
        </header>
        <div className={isVideo ? "video-lobby-card" : "audio-lobby-card"}>
          <div className={isVideo ? "video-lobby-avatar" : "audio-lobby-avatar"}><Avatar person={conversation} size="hero" availability={conversation.availability} /><span>{isVideo ? <VideoCamera size={26} weight="fill" /> : <Phone size={25} weight="fill" />}</span></div>
          <small>{isIncoming ? "Contact autorisé" : "Conversation privée"}</small>
          <h1>{isTerminal ? terminalTitle : isIncoming ? `${conversation.name} vous appelle` : `Appeler ${conversation.name} ?`}</h1>
          <p>{isTerminal ? terminalDetail : isIncoming ? `${isVideo ? "Appel vidéo" : "Appel audio"} — choisis accepter ou refuser.` : "Secret Clubhouse vérifie que tout est prêt avant la sonnerie."}</p>
          {!isIncoming && !isTerminal && <div className={`video-policy ${effectivePolicy.allowed ? "is-allowed" : "is-blocked"}`}>
            {effectivePolicy.allowed ? <ShieldCheck size={20} weight="fill" /> : <LockKey size={20} weight="fill" />}
            <span><strong>{effectivePolicy.allowed ? "Tout est prêt" : effectivePolicy.reason}</strong><small>{effectivePolicy.detail}</small></span>
          </div>}
          {error && !isTerminal && <div className="video-call-error" role="alert">{isVideo ? <VideoCameraSlash size={20} weight="fill" /> : <MicrophoneSlash size={20} weight="fill" />}<span>{error}</span></div>}
          <div className={`video-lobby-actions ${isIncoming ? "video-lobby-actions--incoming" : ""}`}>
            {isIncoming ? <>
              <button type="button" className="call-decline-button" onClick={declineIncomingCall} disabled={phase === "responding" || isPreparing}><PhoneDisconnect size={22} weight="fill" /> Refuser</button>
              <button type="button" className={isVideo ? "video-start-button" : "audio-start-button"} onClick={acceptIncomingCall} disabled={phase === "responding" || isPreparing}>{isVideo ? <VideoCamera size={21} weight="fill" /> : <Phone size={21} weight="fill" />}{isPreparing ? "Préparation…" : "Accepter"}</button>
            </> : isTerminal
              ? <button type="button" className={isVideo ? "video-start-button" : "audio-start-button"} onClick={closeTerminalState}>Retour à la conversation</button>
              : <button type="button" className={isVideo ? "video-start-button" : "audio-start-button"} onClick={startOutgoingCall} disabled={!effectivePolicy.allowed || isPreparing}>{isVideo ? <VideoCamera size={21} weight="fill" /> : <Phone size={21} weight="fill" />}{isPreparing ? "Préparation…" : isVideo ? "Appeler en visio" : "Appeler en audio"}</button>}
          </div>
          <div className="video-privacy-note"><LockKey size={15} weight="fill" /> Cet appel reste privé dans Secret Clubhouse.</div>
        </div>
      </section>
    );
  }

  if (!isVideo) {
    return (
      <section className="audio-call-screen audio-call-screen--active" aria-label={`Appel audio avec ${conversation.name}`}>
        <audio ref={remoteAudioRef} autoPlay aria-label={`Audio de ${conversation.name}`} />
        <header className="audio-call-topbar"><span className={`connection-dot ${connectionState === "connected" ? "is-connected" : ""}`} /><span>{connectionLabel}</span><strong>{formatCallDuration(duration)}</strong></header>
        <div className="audio-call-center">
          <div className="audio-call-avatar"><span className="audio-pulse audio-pulse--one" /><span className="audio-pulse audio-pulse--two" /><Avatar person={conversation} size="hero" availability={conversation.availability} /></div>
          <h1>{conversation.name}</h1>
          <p>{phase === "outgoing-ringing" ? "En attente de sa réponse" : `En appel avec ${account.name}`}</p>
          <div className="audio-waveform" aria-hidden="true">{Array.from({ length: 18 }, (_, index) => <span key={index} style={{ "--wave-index": index }} />)}</div>
        </div>
        <div className="video-call-controls audio-call-controls" aria-label="Contrôles de l’appel audio">
          <button type="button" onClick={toggleMicrophone} className={isMuted ? "is-off" : ""} aria-label={isMuted ? "Réactiver le micro" : "Couper le micro"} aria-pressed={isMuted}>{isMuted ? <MicrophoneSlash size={25} weight="fill" /> : <Microphone size={25} weight="fill" />}<span>{isMuted ? "Micro coupé" : "Micro"}</span></button>
          <button type="button" onClick={finishCall} className="hangup-button" aria-label="Raccrocher"><PhoneDisconnect size={27} weight="fill" /><span>{phase === "outgoing-ringing" ? "Annuler" : "Raccrocher"}</span></button>
          <button type="button" onClick={toggleSpeaker} className={isSpeakerOff ? "is-off" : ""} aria-label={isSpeakerOff ? "Réactiver le haut-parleur" : "Couper le haut-parleur"} aria-pressed={isSpeakerOff}>{isSpeakerOff ? <SpeakerSlash size={25} weight="fill" /> : <SpeakerHigh size={25} weight="fill" />}<span>{isSpeakerOff ? "Son coupé" : "Haut-parleur"}</span></button>
        </div>
      </section>
    );
  }

  return (
    <section className="video-call-screen" aria-label={`Visio avec ${conversation.name}`}>
      <div className={`remote-video-placeholder ${isRemoteVideoReady ? "is-hidden" : ""}`} role="status" aria-live="polite" aria-hidden={isRemoteVideoReady}>
        <Avatar person={conversation} size="hero" />
        <strong>{phase === "outgoing-ringing" ? "En attente de sa réponse" : "Connexion de la vidéo…"}</strong>
        <span>L’image de {conversation.name} apparaîtra ici.</span>
      </div>
      <video
        ref={remoteVideoRef}
        className={`remote-video remote-video--guarded ${isRemoteVideoReady ? "is-ready" : ""}`}
        autoPlay
        playsInline
        disablePictureInPicture
        aria-hidden={!isRemoteVideoReady}
        aria-label={`Vidéo de ${conversation.name}`}
        onLoadedData={() => setIsRemoteVideoReady(true)}
        onPlaying={() => setIsRemoteVideoReady(true)}
        onEmptied={() => setIsRemoteVideoReady(false)}
      />
      <div className="video-call-shade" />
      <header className="video-call-topbar video-call-topbar--active"><div><span className={`connection-dot ${connectionState === "connected" ? "is-connected" : ""}`} /><span>{connectionLabel}</span></div><strong>{formatCallDuration(duration)}</strong></header>
      <div className="video-call-person"><strong>{conversation.name}</strong><span>{phase === "outgoing-ringing" ? "En attente de sa réponse" : "Contact autorisé"}</span></div>
      <div className={`local-video-wrap ${isCameraOff ? "is-off" : ""}`}><video ref={localVideoRef} className="local-video" autoPlay playsInline muted aria-label={`Aperçu caméra de ${account.name}`} />{isCameraOff && <span><VideoCameraSlash size={21} weight="fill" /> Caméra coupée</span>}<small>Vous</small></div>
      <div className="video-call-controls" aria-label="Contrôles de l’appel">
        <button type="button" onClick={toggleMicrophone} className={isMuted ? "is-off" : ""} aria-label={isMuted ? "Réactiver le micro" : "Couper le micro"} aria-pressed={isMuted}>{isMuted ? <MicrophoneSlash size={25} weight="fill" /> : <Microphone size={25} weight="fill" />}<span>{isMuted ? "Micro coupé" : "Micro"}</span></button>
        <button type="button" onClick={finishCall} className="hangup-button" aria-label="Raccrocher"><PhoneDisconnect size={27} weight="fill" /><span>{phase === "outgoing-ringing" ? "Annuler" : "Raccrocher"}</span></button>
        <button type="button" onClick={toggleCamera} className={isCameraOff ? "is-off" : ""} aria-label={isCameraOff ? "Réactiver la caméra" : "Couper la caméra"} aria-pressed={isCameraOff}>{isCameraOff ? <VideoCameraSlash size={25} weight="fill" /> : <VideoCamera size={25} weight="fill" />}<span>{isCameraOff ? "Caméra coupée" : "Caméra"}</span></button>
      </div>
    </section>
  );
}

const childContactAliasSuggestions = ["Papa", "Maman", "Papi", "Mamie", "Papou", "Mamou", "Tonton", "Tata"];

function ChildContactAliasDialog({ conversation, onClose, onSave }) {
  const originalName = conversation.canonicalName || conversation.name;
  const [alias, setAlias] = useState(conversation.contactAlias || conversation.name);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event) => {
      if (event.key === "Escape" && !isSaving) onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [isSaving, onClose]);

  const saveAlias = async (nextAlias) => {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    try {
      await onSave(nextAlias);
      onClose();
    } catch (requestError) {
      setError(requestError.message || "Ce petit nom n’a pas été enregistré. Réessaie.");
      setIsSaving(false);
    }
  };

  return createPortal((
    <div className="child-contact-alias-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isSaving) onClose();
    }}>
      <section className="child-contact-alias-dialog" role="dialog" aria-modal="true" aria-labelledby="child-contact-alias-title">
        <button className="child-contact-alias-dialog__close" type="button" onClick={onClose} disabled={isSaving} aria-label="Fermer"><X size={21} weight="bold" /></button>
        <div className="child-contact-alias-dialog__icon"><PencilSimple size={29} weight="fill" /></div>
        <span className="child-contact-alias-dialog__eyebrow">Rien que pour toi</span>
        <h2 id="child-contact-alias-title">Comment veux-tu l’appeler&nbsp;?</h2>
        <p>Son prénom est <strong>{originalName}</strong>. Choisis le petit nom que tu verras dans tes conversations et tes appels.</p>
        <div className="child-contact-alias-suggestions" aria-label="Idées de petits noms">
          {childContactAliasSuggestions.map((suggestion) => (
            <button
              type="button"
              key={suggestion}
              className={alias === suggestion ? "is-selected" : ""}
              aria-pressed={alias === suggestion}
              onClick={() => {
                setAlias(suggestion);
                setError("");
                inputRef.current?.focus();
              }}
              disabled={isSaving}
            >
              {suggestion}
            </button>
          ))}
        </div>
        <form onSubmit={(event) => {
          event.preventDefault();
          void saveAlias(alias);
        }}>
          <label htmlFor="child-contact-alias-input">Son petit nom</label>
          <input
            ref={inputRef}
            id="child-contact-alias-input"
            value={alias}
            maxLength={32}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "child-contact-alias-error" : "child-contact-alias-help"}
            onChange={(event) => {
              setAlias(event.target.value);
              setError("");
            }}
            disabled={isSaving}
          />
          <small id="child-contact-alias-help">Ce petit nom reste privé dans ton espace.</small>
          {error && <p id="child-contact-alias-error" className="child-contact-alias-dialog__error" role="alert">{error}</p>}
          <div className="child-contact-alias-dialog__actions">
            {conversation.contactAlias && (
              <button className="child-contact-alias-dialog__reset" type="button" onClick={() => void saveAlias("")} disabled={isSaving}>
                Revenir à {originalName}
              </button>
            )}
            <button className="child-contact-alias-dialog__save" type="submit" disabled={isSaving || !alias.trim()}>
              <Check size={19} weight="bold" />
              {isSaving ? "J’enregistre…" : "Garder ce petit nom"}
            </button>
          </div>
        </form>
      </section>
    </div>
  ), document.body);
}

export function ChatScreen({
  conversation,
  settings,
  schedule,
  forwardTargets = [],
  onBack,
  onLoadOlderMessages,
  onRetryMessages,
  onSendMessage,
  onSendMedia,
  onReactMessage,
  onForwardMessage,
  onDeleteMessage,
  onRemoveConversation,
  onToggleBlock,
  onRenameContact,
  onInviteGame,
  onOpenGames,
  onStartCall,
}) {
  const [draft, setDraft] = useState("");
  const sendingMessageRef = useRef(false);
  const [sentMessages, setSentMessages] = useState([]);
  const [mediaError, setMediaError] = useState("");
  const [messageError, setMessageError] = useState("");
  const [isGameInviteOpen, setIsGameInviteOpen] = useState(false);
  const [isContactAliasOpen, setIsContactAliasOpen] = useState(false);
  const [activeMessageAction, setActiveMessageAction] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [interactionBusy, setInteractionBusy] = useState(false);
  const [interactionFeedback, setInteractionFeedback] = useState("");
  const mediaInputRef = useRef(null);
  const draftInputRef = useRef(null);
  const mediaUrlsRef = useRef([]);
  const messagePolicy = getChannelPolicy(schedule, "messages");
  const audioCallPolicy = getChannelPolicy(schedule, "calls");
  const videoCallPolicy = getChannelPolicy(schedule, "video");
  const availability = normalizePresenceAvailability(conversation.availability);
  const availabilityPolicy = callAvailabilityPolicy(availability);
  const effectiveAudioCallPolicy = audioCallPolicy.allowed ? availabilityPolicy : audioCallPolicy;
  const effectiveVideoCallPolicy = videoCallPolicy.allowed ? availabilityPolicy : videoCallPolicy;
  const nextMessageTime = schedule.messages.start.endsWith(":00")
    ? `${schedule.messages.start.slice(0, 2).replace(/^0/, "")} h`
    : schedule.messages.start.replace(/^0/, "").replace(":", " h ");
  const { typingName, notifyTyping, stopTyping } = useTypingIndicator(conversation.id, Boolean(conversation.serverBacked));
  const canInviteToGame = Boolean(
    conversation.contactId
    && !conversation.blockedByMe
    && conversation.trustedAccess?.games !== false
    && (conversation.serverBacked || onInviteGame),
  );
  const canCall = Boolean(conversation.serverBacked && onStartCall && !conversation.blockedByMe);
  const canCallAudio = canCall && conversation.trustedAccess?.audioCalls !== false;
  const canCallVideo = canCall && conversation.trustedAccess?.videoCalls !== false;
  const {
    games: conversationGames,
    score: gameScore,
    busyAction: gameBusyAction,
    sendInvitation: sendGameInvitation,
    respondToInvitation: respondToGameInvitation,
  } = useConversationGameInvites({
    contactId: conversation.contactId,
    enabled: Boolean(conversation.serverBacked),
    inviteGame: onInviteGame,
  });
  const latestMessage = conversation.serverBacked
    ? conversation.messages.at(-1)
    : sentMessages.at(-1);
  const latestConversationItemKey = [
    latestMessage?.id ?? "",
    conversation.serverBacked ? "server" : conversation.received.length,
    conversation.serverBacked ? 0 : Number(Boolean(conversation.sent)),
    sentMessages.length,
    conversationGames.at(-1)?.updatedAt ?? conversationGames.at(-1)?.id ?? "",
  ].join(":");
  const chatBodyRef = useConversationBottom(conversation.id, latestConversationItemKey);

  useEffect(() => () => {
    mediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  useEffect(() => {
    if (!activeMessageAction) return;
    const updatedMessage = conversation.messages.find((message) => message.id === activeMessageAction.id);
    if (updatedMessage && updatedMessage !== activeMessageAction) setActiveMessageAction(updatedMessage);
  }, [activeMessageAction, conversation.messages]);

  const reactToMessage = async (message, reactionCode) => {
    if (!conversation.serverBacked || !onReactMessage || interactionBusy) return;
    setInteractionBusy(true);
    setInteractionFeedback("");
    try {
      await onReactMessage(conversation.id, message.id, reactionCode);
    } catch (error) {
      setInteractionFeedback(error.message || "La réaction n’a pas pu être ajoutée.");
    } finally {
      setInteractionBusy(false);
    }
  };

  const deleteActiveMessage = async () => {
    if (!activeMessageAction || !conversation.serverBacked || !onDeleteMessage || interactionBusy) return;
    setInteractionBusy(true);
    setInteractionFeedback("");
    try {
      await onDeleteMessage(conversation.id, activeMessageAction.id);
      setActiveMessageAction(null);
    } catch (error) {
      setInteractionFeedback(error.message || "Le message n’a pas pu être supprimé.");
    } finally {
      setInteractionBusy(false);
    }
  };

  const copyActiveMessage = async () => {
    try {
      const copied = await copyTextToClipboard(activeMessageAction?.text);
      setInteractionFeedback(copied ? "Message copié." : "Ce message ne peut pas être copié.");
    } catch {
      setInteractionFeedback("La copie n’est pas disponible sur cet appareil.");
    }
  };

  const replyToActiveMessage = () => {
    setReplyingTo(activeMessageAction);
    setActiveMessageAction(null);
    setInteractionFeedback("");
    window.requestAnimationFrame(() => draftInputRef.current?.focus());
  };

  const forwardActiveMessage = async (target) => {
    if (!activeMessageAction || !onForwardMessage || interactionBusy) return;
    setInteractionBusy(true);
    setInteractionFeedback("");
    try {
      await onForwardMessage(conversation.id, activeMessageAction.id, target.id);
      setInteractionFeedback(`Message transféré à ${target.name}.`);
    } catch (error) {
      setInteractionFeedback(error.message || "Le message n’a pas pu être transféré.");
    } finally {
      setInteractionBusy(false);
    }
  };

  const sendMessage = async () => {
    if (!messagePolicy.allowed || sendingMessageRef.current) return;
    const message = draft.trim();
    if (!message) return;
    // Un double appui ou Entrée répétée sur un réseau lent n’envoie qu’un message.
    sendingMessageRef.current = true;
    setMessageError("");
    try {
      const sent = await onSendMessage?.(conversation.id, message, {
        replyToMessageId: replyingTo?.id ?? null,
      });
      if (!conversation.serverBacked) {
        setSentMessages((current) => [...current, {
          id: sent?.id ?? `message-${Date.now()}`,
          direction: "sent",
          type: "text",
          text: message,
          status: "sent",
          replyToMessageId: replyingTo?.id ?? null,
          reactions: [],
        }]);
      }
      setDraft("");
      setReplyingTo(null);
      stopTyping();
    } catch (error) {
      setMessageError(error?.status === 403 || error?.status === 409 || error?.status === 423
        ? messagePolicy.allowed
          ? "Cette personne n’est pas disponible pour le moment. Réessaie un peu plus tard."
          : `${messagePolicy.reason} ${messagePolicy.detail}`
        : "Ton message n’est pas parti. Vérifie ta connexion, puis réessaie.");
    } finally {
      sendingMessageRef.current = false;
    }
  };

  const sendMedia = async (event) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!settings.media || !messagePolicy.allowed || !files.length) return;
    const supportedFiles = files.filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    const oversizedFile = supportedFiles.find((file) => file.size > 25 * 1024 * 1024);
    if (oversizedFile) {
      setMediaError("Chaque photo ou vidéo doit faire moins de 25 Mo.");
      return;
    }
    if (!supportedFiles.length) {
      setMediaError("Choisis une image, une photo ou une vidéo.");
      return;
    }
    try {
      if (conversation.serverBacked) {
        await onSendMedia?.(conversation.id, supportedFiles);
      } else {
        const mediaMessages = supportedFiles.map((file, index) => {
          const url = URL.createObjectURL(file);
          mediaUrlsRef.current.push(url);
          return { id: `media-${Date.now()}-${index}`, direction: "sent", type: file.type.startsWith("video/") ? "video" : "image", url, name: file.name, status: "sent" };
        });
        setSentMessages((current) => [...current, ...mediaMessages]);
      }
      setMediaError("");
    } catch (error) {
      setMediaError(error?.status === 403 || error?.status === 409 || error?.status === 423
        ? messagePolicy.allowed
          ? "Cette personne n’est pas disponible pour le moment. Réessaie un peu plus tard."
          : `${messagePolicy.reason} ${messagePolicy.detail}`
        : "Ta photo ou ta vidéo n’est pas partie. Vérifie ta connexion, puis réessaie.");
    }
  };

  const sendVoiceMessage = async (blob, duration) => {
    if (!messagePolicy.allowed) return;
    const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `message-vocal-${duration}s.${extension}`, { type: blob.type || "audio/webm" });
    await onSendMedia?.(conversation.id, [file]);
  };

  return (
    <section className="chat-screen" aria-label={`Conversation avec ${conversation.name}`}>
      <header className="chat-header">
        <button className="icon-button" type="button" onClick={onBack} aria-label="Retour aux conversations">
          <ArrowLeft size={23} weight="bold" />
        </button>
        <Avatar person={conversation} size="chat" availability={availability} />
        <div className="chat-header__copy">
          {conversation.isFamily && onRenameContact ? (
            <button
              className="chat-contact-alias-button"
              type="button"
              onClick={() => setIsContactAliasOpen(true)}
              aria-label={`Changer le petit nom de ${conversation.canonicalName}`}
              title="Changer son petit nom"
            >
              <strong>{conversation.name}</strong>
              <PencilSimple size={15} weight="bold" />
            </button>
          ) : <strong>{conversation.name}</strong>}
          <span><ShieldCheck size={13} weight="fill" /> {conversation.contactRole === "relative" ? "Ton proche" : conversation.isFamily ? "Ton parent" : conversation.isSibling ? "Ta famille" : "Ton ami approuvé"}</span>
          <small className={`presence-label is-${availability.state}`}>{availability.label}</small>
        </div>
        <div className="conversation-actions">
          {canCallAudio && <button className={`icon-button audio-call-button ${effectiveAudioCallPolicy.allowed ? "" : "is-restricted"}`} type="button" onClick={() => onStartCall(conversation, "audio", effectiveAudioCallPolicy)} disabled={!effectiveAudioCallPolicy.allowed} title={effectiveAudioCallPolicy.allowed ? `Appeler ${conversation.name}` : effectiveAudioCallPolicy.detail} aria-label={effectiveAudioCallPolicy.allowed ? `Appeler ${conversation.name} en audio` : `Appel audio indisponible : ${effectiveAudioCallPolicy.detail}`}><Phone size={21} weight="fill" /></button>}
          {canCallVideo && <button className={`icon-button video-call-button ${effectiveVideoCallPolicy.allowed ? "" : "is-restricted"}`} type="button" onClick={() => onStartCall(conversation, "video", effectiveVideoCallPolicy)} disabled={!effectiveVideoCallPolicy.allowed} title={effectiveVideoCallPolicy.allowed ? `Appeler ${conversation.name} en visio` : effectiveVideoCallPolicy.detail} aria-label={effectiveVideoCallPolicy.allowed ? `Appeler ${conversation.name} en vidéo` : `Appel vidéo indisponible : ${effectiveVideoCallPolicy.detail}`}><VideoCamera size={21} weight="fill" /></button>}
          {canInviteToGame && <button className="chat-game-button" type="button" onClick={() => setIsGameInviteOpen(true)} aria-label={`Inviter ${conversation.name} à jouer`}><GameController size={20} weight="fill" /><span>Jouer</span></button>}
        </div>
      </header>

      <div ref={chatBodyRef} className="chat-body" aria-live="polite">
        {canInviteToGame && <ConversationGameScore score={gameScore} contactName={conversation.name} />}
        <div className="message-history-controls">
          {conversation.serverBacked && onRemoveConversation && (
            <ConversationRemovalControl contactName={conversation.name} onRemove={() => onRemoveConversation(conversation.id)} />
          )}
          {conversation.serverBacked && conversation.canBlock && !conversation.blockedByMe && onToggleBlock && (
            <ContactBlockControl contactName={conversation.name} onToggle={() => onToggleBlock(conversation, true)} />
          )}
          {conversation.hasMoreMessages && <button type="button" onClick={() => onLoadOlderMessages?.(conversation.id)} disabled={conversation.messagesLoading}>{conversation.messagesLoading ? "Chargement…" : "Afficher les messages précédents"}</button>}
          {conversation.messagesLoading && !conversation.messagesLoaded && <span role="status">Chargement des messages…</span>}
          {conversation.messagesError && <span role="alert">{conversation.messagesError} <button type="button" onClick={() => onRetryMessages?.(conversation.id)}>Réessayer</button></span>}
        </div>
        {!(conversation.serverBacked && conversation.messages.length) && <div className="chat-day">Aujourd’hui</div>}
        {!messagePolicy.allowed && (
          <div className="chat-quiet-banner" role="status"><Clock size={18} weight="fill" /><span><strong>{messagePolicy.reason}</strong><small>{messagePolicy.detail}</small></span></div>
        )}
        {conversation.serverBacked ? conversation.messages.flatMap((message, index, list) => [
          renderDaySeparator(list, index, "chat-day"),
          <InteractiveConversationMessage
            key={message.id}
            message={message}
            messages={conversation.messages}
            interactionsDisabled={interactionBusy}
            onOpenActions={(selectedMessage) => {
              setActiveMessageAction(selectedMessage);
              setInteractionFeedback("");
            }}
            onReact={reactToMessage}
          />,
        ]) : <>
          {conversation.received.map((message) => <p className="bubble bubble--received" key={message}><MessageText text={message} /></p>)}
          {conversation.sent && <p className="bubble bubble--sent"><MessageText text={conversation.sent} /><MessageStatus status="sent" /></p>}
        </>}
        {sentMessages.map((message) => {
          if (message.type === "text") return <InteractiveConversationMessage key={message.id} message={message} messages={sentMessages} onOpenActions={(selectedMessage) => setActiveMessageAction(selectedMessage)} />;
          if (message.type === "audio") return <VoiceMessage key={message.id} url={message.url} duration={message.duration} status={message.status} />;
          return <ConversationMediaMessage key={message.id} message={message} />;
        })}
        {conversationGames.map((game) => <ConversationGameInviteCard key={game.id} game={game} contactId={conversation.contactId} contactName={conversation.name} busyAction={gameBusyAction} onRespond={respondToGameInvitation} onOpenGames={onOpenGames} />)}
        <TypingIndicator name={typingName} />
        <div className="safety-reminder"><LockKey size={16} weight="fill" /> {conversation.contactRole === "relative"
          ? "Cette discussion reste entre toi et ton proche."
          : conversation.isFamily
            ? "Cette discussion familiale reste entre toi et ton parent."
            : conversation.isSibling
              ? "Cette discussion reste entre toi et ton frère ou ta sœur."
              : "Cette discussion reste entre amis approuvés."}</div>
      </div>

      <div className="chat-composer-area">
        {messageError && <div className="media-error" role="alert">{messageError}</div>}
        {mediaError && <div className="media-error" role="alert">{mediaError}</div>}
        {replyingTo && (
          <div className="composer-reply">
            <ArrowBendUpLeft size={18} weight="bold" aria-hidden="true" />
            <span><strong>Répondre au message</strong><small>{describeMessageContent(replyingTo)}</small></span>
            <button type="button" onClick={() => setReplyingTo(null)} aria-label="Annuler la réponse"><X size={18} weight="bold" /></button>
          </div>
        )}
        {conversation.trustedAccess?.messages === false && !conversation.blockedByMe ? (
          <div className="contact-block-banner" role="status"><p>{`Ton parent n’a pas activé les messages avec ${conversation.name}. Vous pouvez quand même vous retrouver pour les activités qu’il a autorisées.`}</p></div>
        ) : conversation.blockedByMe ? (
          <ContactBlockControl blocked byParent={conversation.blockedByParent} contactName={conversation.name} onToggle={() => onToggleBlock?.(conversation, false)} />
        ) : (
        <>
        <form className={`composer ${messagePolicy.allowed ? "" : "is-quiet"}`} onSubmit={(event) => { event.preventDefault(); sendMessage(); }}>
          <input ref={mediaInputRef} className="sr-only" type="file" accept="image/*,video/*" multiple onChange={sendMedia} disabled={!messagePolicy.allowed || !settings.media} />
          <button type="button" className={`composer__control ${settings.media ? "" : "is-restricted"}`} aria-label={settings.media ? "Ajouter des photos ou vidéos" : "Photos et vidéos désactivées par un parent"} title={settings.media ? "Ajouter des photos ou vidéos" : "Désactivé par un parent"} onClick={() => mediaInputRef.current?.click()} disabled={!messagePolicy.allowed || !settings.media}><Plus size={22} weight="bold" /></button>
          <label className="composer__field">
            <span className="sr-only">Écris un message</span>
            <input ref={draftInputRef} value={draft} onChange={(event) => { setDraft(event.target.value); if (event.target.value.trim()) notifyTyping(); else stopTyping(); }} placeholder={messagePolicy.allowed ? "Écris un message…" : `Disponible à ${nextMessageTime}`} disabled={!messagePolicy.allowed} />
            {messagePolicy.allowed ? <Smiley size={21} aria-hidden="true" /> : <Clock size={20} aria-hidden="true" />}
          </label>
          <VoiceRecorder disabled={!messagePolicy.allowed} onSend={sendVoiceMessage} />
          <button type="submit" className="send-button" aria-label="Envoyer le message" disabled={!messagePolicy.allowed}><PaperPlaneTilt size={21} weight="fill" /></button>
        </form>
        </>
        )}
      </div>
      {isContactAliasOpen && (
        <ChildContactAliasDialog
          conversation={conversation}
          onClose={() => setIsContactAliasOpen(false)}
          onSave={(alias) => onRenameContact(conversation.id, alias)}
        />
      )}
      {isGameInviteOpen && <ConversationGameInviteDialog contactName={conversation.name} relation={conversation.isFamily || conversation.isSibling ? "Membre de ta famille" : "Contact approuvé"} onClose={() => setIsGameInviteOpen(false)} onSend={sendGameInvitation} />}
      {activeMessageAction && (
        <MessageActionSheet
          message={activeMessageAction}
          forwardTargets={forwardTargets.filter((target) => target.id !== conversation.id)}
          busy={interactionBusy}
          feedback={interactionFeedback}
          onClose={() => {
            setActiveMessageAction(null);
            setInteractionFeedback("");
          }}
          onReply={replyToActiveMessage}
          onCopy={copyActiveMessage}
          onForward={forwardActiveMessage}
          onReact={(reactionCode) => reactToMessage(activeMessageAction, reactionCode)}
          onDelete={conversation.serverBacked && onDeleteMessage ? deleteActiveMessage : undefined}
        />
      )}
    </section>
  );
}

export function ParentMessagesScreen({ trustedAdult = false, parentName, parentContactId = "", familyChildren, threads, selectedThreadId, onSelectThread, onLoadOlderMessages, onRetryMessages, onHome, onManagement, onHelp, onSend, onSendMedia, onReactMessage, onForwardMessage, onDeleteMessage, onRemoveConversation, onToggleBlock, onInviteGame, onOpenGames, onOpenFamilyConversation, onStartCall, onContactRequestCreated, onReviewFriendRequest, conversationSyncError = "", onRetryConversationSync, initialContactId = "", initialRequesterContactId = "", onContactHandled }) {
  const availableRequesterIds = [parentContactId, ...familyChildren.map((child) => child.contactId)].filter(Boolean);
  const handoffRequester = initialContactId && initialRequesterContactId
    ? initialRequesterContactId === parentContactId
      ? { contactId: parentContactId, name: parentName, relation: "Parent" }
      : familyChildren.find((child) => child.contactId === initialRequesterContactId)
    : null;
  const requesterProfileMismatch = Boolean(
    initialContactId
    && initialRequesterContactId
    && !availableRequesterIds.includes(initialRequesterContactId),
  );
  const initialRequester = initialContactId
    ? availableRequesterIds.includes(initialRequesterContactId) ? initialRequesterContactId : ""
    : parentContactId;
  const [draft, setDraft] = useState("");
  const sendingParentMessageRef = useRef(false);
  const [mediaByThread, setMediaByThread] = useState({});
  const [mediaError, setMediaError] = useState("");
  const [isGameInviteOpen, setIsGameInviteOpen] = useState(false);
  const [isAddingContact, setIsAddingContact] = useState(Boolean(initialContactId));
  const [contactId, setContactId] = useState(initialContactId);
  const [requesterContactId, setRequesterContactId] = useState(initialRequester);
  const [contactFeedback, setContactFeedback] = useState(null);
  const [isSubmittingContact, setIsSubmittingContact] = useState(false);
  const [messageError, setMessageError] = useState("");
  const [activeMessageAction, setActiveMessageAction] = useState(null);
  const [replyingTo, setReplyingTo] = useState(null);
  const [interactionBusy, setInteractionBusy] = useState(false);
  const [interactionFeedback, setInteractionFeedback] = useState("");
  const effectiveRequesterContactId = handoffRequester?.contactId ?? requesterContactId;
  const parentMediaInputRef = useRef(null);
  const parentDraftInputRef = useRef(null);
  const parentMediaUrlsRef = useRef([]);
  const visibleThreads = trustedAdult
    ? threads.map((thread) => {
        const child = familyChildren.find((item) => item.contactId === thread.contactId);
        const trustedFamily = child?.trustedFamily ?? null;
        return trustedFamily
          ? {
              ...thread,
              trustedFamily,
              relation: `${trustedFamily.relationshipLabel || "Proche autorisé"} · ${trustedFamily.name}`,
            }
          : thread;
      })
    : threads;
  const selectedThread = visibleThreads.find((thread) => thread.id === selectedThreadId) ?? null;
  const selectedAvailability = normalizePresenceAvailability(selectedThread?.availability);
  const selectedCallPolicy = callAvailabilityPolicy(selectedAvailability);
  const { typingName, notifyTyping, stopTyping } = useTypingIndicator(selectedThread?.id, Boolean(selectedThread?.serverBacked));
  const canInviteToGame = Boolean(selectedThread?.contactId
    && !selectedThread.blockedByMe
    && (!trustedAdult || selectedThread.trustedAccess?.games === true)
    && (selectedThread.serverBacked || onInviteGame));
  const canStartAudioCall = !selectedThread?.blockedByMe && (!trustedAdult || selectedThread?.trustedAccess?.audioCalls === true);
  const canStartVideoCall = !selectedThread?.blockedByMe && (!trustedAdult || selectedThread?.trustedAccess?.videoCalls === true);
  const {
    games: conversationGames,
    score: gameScore,
    busyAction: gameBusyAction,
    sendInvitation: sendGameInvitation,
    respondToInvitation: respondToGameInvitation,
  } = useConversationGameInvites({
    contactId: selectedThread?.contactId ?? "",
    enabled: Boolean(selectedThread?.serverBacked),
    inviteGame: onInviteGame,
  });
  const latestParentMessage = selectedThread?.messages?.at(-1);
  const latestParentConversationItemKey = [
    latestParentMessage?.id ?? "",
    selectedThread ? (mediaByThread[selectedThread.id] ?? []).length : 0,
    conversationGames.at(-1)?.updatedAt ?? conversationGames.at(-1)?.id ?? "",
  ].join(":");
  const parentThreadMessagesRef = useConversationBottom(
    selectedThread?.id ?? "",
    latestParentConversationItemKey,
  );

  useEffect(() => {
    setIsGameInviteOpen(false);
    setActiveMessageAction(null);
    setReplyingTo(null);
    setInteractionFeedback("");
  }, [selectedThreadId]);
  useEffect(() => {
    if (!activeMessageAction || !selectedThread) return;
    const updatedMessage = selectedThread.messages.find((message) => message.id === activeMessageAction.id);
    if (updatedMessage && updatedMessage !== activeMessageAction) setActiveMessageAction(updatedMessage);
  }, [activeMessageAction, selectedThread]);
  useEffect(() => {
    if (!initialContactId) return;
    setContactId(initialContactId);
    setRequesterContactId(availableRequesterIds.includes(initialRequesterContactId) ? initialRequesterContactId : "");
    setContactFeedback(null);
    setIsAddingContact(true);
  }, [familyChildren, initialContactId, initialRequesterContactId, parentContactId, requesterProfileMismatch]);

  useEffect(() => {
    if (requesterProfileMismatch) return;
    if (availableRequesterIds.includes(requesterContactId)) return;
    setRequesterContactId(initialContactId ? "" : parentContactId || "");
  }, [familyChildren, initialContactId, parentContactId, requesterContactId, requesterProfileMismatch]);

  const closeContactModal = () => {
    setIsAddingContact(false);
    setContactFeedback(null);
    if (initialContactId) {
      clearContactRequestFromUrl();
      onContactHandled?.();
    }
  };

  const submitContact = async (event) => {
    event.preventDefault();
    const normalizedId = contactId.trim().toUpperCase();
    if (requesterProfileMismatch) {
      setContactFeedback({ type: "error", text: "Connectez un parent de la famille du profil qui a lancé cette demande." });
      return;
    }
    if (!effectiveRequesterContactId) {
      setContactFeedback({ type: "error", text: "Choisissez le membre de votre famille qui souhaite ajouter ce contact." });
      return;
    }
    if (!/^SC-\d{3}-\d{3}-\d{3}$/.test(normalizedId)) {
      setContactFeedback({ type: "error", text: "Utilisez le format SC-123-456-789." });
      return;
    }
    setIsSubmittingContact(true);
    setContactFeedback(null);
    try {
      const familyChild = familyChildren.find((child) => child.contactId === normalizedId);
      if (familyChild) {
        await onOpenFamilyConversation(normalizedId);
        setContactId("");
        setIsAddingContact(false);
        clearContactRequestFromUrl();
        onContactHandled?.();
        return;
      }
      await api.addContact(normalizedId, effectiveRequesterContactId);
      await Promise.resolve(onContactRequestCreated?.()).catch(() => undefined);
      setContactFeedback({ type: "success", text: "Demande envoyée au parent du contact." });
      setContactId("");
      clearContactRequestFromUrl();
      onContactHandled?.();
    } catch (error) {
      setContactFeedback({ type: "error", text: error.message });
    } finally {
      setIsSubmittingContact(false);
    }
  };

  useEffect(() => () => parentMediaUrlsRef.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const submitMessage = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !selectedThread || sendingParentMessageRef.current) return;
    sendingParentMessageRef.current = true;
    setMessageError("");
    try {
      await onSend(selectedThread.id, message, {
        replyToMessageId: replyingTo?.id ?? null,
      });
      setDraft("");
      setReplyingTo(null);
      stopTyping();
    } catch (error) {
      setMessageError(error.message);
    } finally {
      sendingParentMessageRef.current = false;
    }
  };

  const sendParentMedia = async (event) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!selectedThread || !files.length) return;
    const supportedFiles = files.filter((file) => file.type.startsWith("image/") || file.type.startsWith("video/"));
    if (supportedFiles.some((file) => file.size > 25 * 1024 * 1024)) {
      setMediaError("Chaque photo ou vidéo doit faire moins de 25 Mo.");
      return;
    }
    if (!supportedFiles.length) {
      setMediaError("Choisissez une image, une photo ou une vidéo.");
      return;
    }
    try {
      if (selectedThread.serverBacked) {
        await onSendMedia(selectedThread.id, supportedFiles);
      } else {
        const media = supportedFiles.map((file) => {
          const url = URL.createObjectURL(file);
          parentMediaUrlsRef.current.push(url);
          return { id: `parent-media-${Date.now()}-${file.name}`, direction: "sent", type: file.type.startsWith("video/") ? "video" : "image", url, name: file.name, status: "sent" };
        });
        setMediaByThread((current) => ({ ...current, [selectedThread.id]: [...(current[selectedThread.id] ?? []), ...media] }));
      }
      setMediaError("");
    } catch (error) {
      setMediaError(error.message || "La photo n’a pas pu être envoyée.");
    }
  };

  const sendParentVoice = async (blob, duration) => {
    if (!selectedThread) return;
    const extension = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `message-vocal-${duration}s.${extension}`, { type: blob.type || "audio/webm" });
    await onSendMedia(selectedThread.id, [file]);
  };

  const reactToParentMessage = async (message, reactionCode) => {
    if (!selectedThread?.serverBacked || !onReactMessage || interactionBusy) return;
    setInteractionBusy(true);
    setInteractionFeedback("");
    try {
      await onReactMessage(selectedThread.id, message.id, reactionCode);
    } catch (error) {
      setInteractionFeedback(error.message || "La réaction n’a pas pu être ajoutée.");
    } finally {
      setInteractionBusy(false);
    }
  };

  const deleteParentMessage = async () => {
    if (!activeMessageAction || !selectedThread?.serverBacked || !onDeleteMessage || interactionBusy) return;
    setInteractionBusy(true);
    setInteractionFeedback("");
    try {
      await onDeleteMessage(selectedThread.id, activeMessageAction.id);
      setActiveMessageAction(null);
    } catch (error) {
      setInteractionFeedback(error.message || "Le message n’a pas pu être supprimé.");
    } finally {
      setInteractionBusy(false);
    }
  };

  const copyParentMessage = async () => {
    try {
      const copied = await copyTextToClipboard(activeMessageAction?.text);
      setInteractionFeedback(copied ? "Message copié." : "Ce message ne peut pas être copié.");
    } catch {
      setInteractionFeedback("La copie n’est pas disponible sur cet appareil.");
    }
  };

  const replyToParentMessage = () => {
    setReplyingTo(activeMessageAction);
    setActiveMessageAction(null);
    setInteractionFeedback("");
    window.requestAnimationFrame(() => parentDraftInputRef.current?.focus());
  };

  const forwardParentMessage = async (target) => {
    if (!selectedThread || !activeMessageAction || !onForwardMessage || interactionBusy) return;
    setInteractionBusy(true);
    setInteractionFeedback("");
    try {
      await onForwardMessage(selectedThread.id, activeMessageAction.id, target.id);
      setInteractionFeedback(`Message transféré à ${target.name}.`);
    } catch (error) {
      setInteractionFeedback(error.message || "Le message n’a pas pu être transféré.");
    } finally {
      setInteractionBusy(false);
    }
  };

  return (
    <section className={`parent-messages-screen parent-messages-workspace${selectedThread ? " has-selected-thread" : ""}`} aria-labelledby="parent-messages-title">
      <header className="parent-messages-header">
        <span className="parent-messages-header__shield"><ShieldCheck size={22} weight="fill" /></span>
        <div><span>{trustedAdult ? "Proche autorisé" : "Mode parent"}</span><h1 id="parent-messages-title">{trustedAdult ? "Conversations familiales" : "Messagerie parentale"}</h1></div>
        <span className="parent-avatar" aria-label={`Profil de ${parentName}`} role="img"><UserCircle size={28} weight="fill" /></span>
      </header>
      <div className="parent-inbox-layout">
        <aside className="parent-messages-content parent-inbox-master" aria-label="Liste des conversations parentales">
          <div className="parent-inbox-intro"><span><LockKey size={21} weight="fill" /></span><div><strong>Votre messagerie protégée</strong><p>{trustedAdult ? "Vous voyez uniquement les enfants et les échanges autorisés par leur famille." : "Parlez à votre famille et aux parents autorisés, sans voir les discussions entre enfants."}</p></div></div>
          {conversationSyncError && <div className="family-conversation-warning" role="alert"><Shield size={18} weight="fill" /><span>{conversationSyncError}</span><button type="button" onClick={onRetryConversationSync}>Réessayer</button></div>}
          <div className="parent-inbox-title"><div><h2>Conversations</h2><span>{visibleThreads.length} contact{visibleThreads.length > 1 ? "s" : ""}</span></div>{!trustedAdult && <button type="button" className="parent-add-contact" onClick={() => { setRequesterContactId(parentContactId || familyChildren[0]?.contactId || ""); setIsAddingContact(true); setContactFeedback(null); }}><UserPlus size={18} weight="bold" /><span>Ajouter</span></button>}</div>
          <div className="parent-thread-list">
            {visibleThreads.map((thread) => (
              <button type="button" className={`parent-thread-row${selectedThread?.id === thread.id ? " is-selected" : ""}`} key={thread.id} onClick={() => onSelectThread(thread.id)} aria-label={`Ouvrir la conversation avec ${thread.name}`} aria-current={selectedThread?.id === thread.id ? "true" : undefined}>
                <span className="parent-contact-avatar parent-contact-avatar--with-presence" aria-hidden="true">{thread.initials}<i className={`online-dot is-${normalizePresenceAvailability(thread.availability).state}`} /></span>
                <span className="parent-thread-row__copy"><span><strong>{thread.name}</strong><small>{thread.time}</small></span><em>{thread.relation} · <span className={`presence-label is-${normalizePresenceAvailability(thread.availability).state}`}>{normalizePresenceAvailability(thread.availability).shortLabel}</span></em><p>{thread.preview}</p></span>
                {thread.unread > 0 ? <span className="parent-thread-unread">{thread.unread}</span> : <CaretRight size={18} weight="bold" aria-hidden="true" />}
              </button>
            ))}
            {visibleThreads.length === 0 && <div className="parent-inbox-empty"><ChatCircleDots size={31} weight="fill" /><strong>Aucune conversation</strong><span>{trustedAdult ? "La famille n’a pas encore autorisé de conversation." : "Écrivez à l’un de vos enfants ou ajoutez un contact."}</span></div>}
          </div>
        </aside>

        <section className={`parent-thread-detail parent-thread-screen${selectedThread ? " has-thread" : ""}`} aria-label={selectedThread ? `Conversation parentale avec ${selectedThread.name}` : "Aucune conversation sélectionnée"}>
          {selectedThread ? <>
            <header className="parent-thread-header">
              <button type="button" className="parent-back-button" onClick={() => onSelectThread(null)} aria-label="Retour aux conversations parentales"><ArrowLeft size={22} weight="bold" /></button>
              <span className="parent-contact-avatar parent-contact-avatar--with-presence" aria-hidden="true">{selectedThread.initials}<i className={`online-dot is-${selectedAvailability.state}`} /></span>
              <div className="parent-thread-header__copy"><strong>{selectedThread.name}</strong><small>{selectedThread.isFamily ? trustedAdult ? `${selectedThread.relation} · Conversation familiale` : "Mon enfant · Conversation familiale" : selectedThread.isHouseholdParent ? "Parent de la famille · Discussion privée" : `${selectedThread.relation} · Contact adulte`}</small><small className={`presence-label is-${selectedAvailability.state}`}>{selectedAvailability.label}</small></div>
              <div className="conversation-actions conversation-actions--parent">
                {onStartCall && canStartAudioCall && <button type="button" className={`icon-button audio-call-button ${selectedCallPolicy.allowed ? "" : "is-restricted"}`} onClick={() => onStartCall(selectedThread, "audio", selectedCallPolicy)} disabled={!selectedCallPolicy.allowed} title={selectedCallPolicy.allowed ? `Appeler ${selectedThread.name}` : selectedCallPolicy.detail} aria-label={selectedCallPolicy.allowed ? `Appeler ${selectedThread.name} en audio` : `Appel audio indisponible : ${selectedCallPolicy.detail}`}><Phone size={20} weight="fill" /></button>}
                {onStartCall && canStartVideoCall && <button type="button" className={`icon-button video-call-button ${selectedCallPolicy.allowed ? "" : "is-restricted"}`} onClick={() => onStartCall(selectedThread, "video", selectedCallPolicy)} disabled={!selectedCallPolicy.allowed} title={selectedCallPolicy.allowed ? `Appeler ${selectedThread.name} en visio` : selectedCallPolicy.detail} aria-label={selectedCallPolicy.allowed ? `Appeler ${selectedThread.name} en vidéo` : `Appel vidéo indisponible : ${selectedCallPolicy.detail}`}><VideoCamera size={20} weight="fill" /></button>}
                {canInviteToGame && <button type="button" className="parent-thread-game-button" onClick={() => setIsGameInviteOpen(true)} aria-label={`Inviter ${selectedThread.name} à jouer`}><GameController size={19} weight="fill" /><span>Jouer</span></button>}
              </div>
            </header>
            <div className="parent-thread-safety"><ShieldCheck size={17} weight="fill" /><span>{trustedAdult ? `${selectedThread.trustedFamily?.name || `La famille de ${selectedThread.name}`} a approuvé cet accès.` : selectedThread.isFamily ? `Discussion familiale directe avec ${selectedThread.name}.` : selectedThread.isHouseholdParent ? "Discussion privée entre les parents de votre famille." : "Discussion entre adultes, séparée de la messagerie des enfants."}</span></div>
            <div ref={parentThreadMessagesRef} className="parent-thread-messages" aria-live="polite">
              {canInviteToGame && <ConversationGameScore score={gameScore} contactName={selectedThread.name} parent />}
              <div className="message-history-controls message-history-controls--parent">
                {selectedThread.serverBacked && onRemoveConversation && (
                  <ConversationRemovalControl parent contactName={selectedThread.name} onRemove={() => onRemoveConversation(selectedThread.id)} />
                )}
                {selectedThread.serverBacked && selectedThread.canBlock && !selectedThread.blockedByMe && onToggleBlock && (
                  <ContactBlockControl parent contactName={selectedThread.name} onToggle={() => onToggleBlock(selectedThread, true)} />
                )}
                {selectedThread.hasMoreMessages && <button type="button" onClick={() => onLoadOlderMessages?.(selectedThread.id)} disabled={selectedThread.messagesLoading}>{selectedThread.messagesLoading ? "Chargement…" : "Afficher les messages précédents"}</button>}
                {selectedThread.messagesLoading && !selectedThread.messagesLoaded && <span role="status">Chargement des messages…</span>}
                {selectedThread.messagesError && <span role="alert">{selectedThread.messagesError} <button type="button" onClick={() => onRetryMessages?.(selectedThread.id)}>Réessayer</button></span>}
              </div>
              {!selectedThread.messages.length && <span className="parent-thread-day">Aujourd’hui</span>}
              {selectedThread.messages.flatMap((message, index, list) => [
                renderDaySeparator(list, index, "parent-thread-day"),
                <InteractiveConversationMessage
                  key={message.id}
                  message={message}
                  messages={selectedThread.messages}
                  parent
                  interactionsDisabled={interactionBusy}
                  friendRequestContactId={onReviewFriendRequest && selectedThread.isFamily && selectedThread.contactRole === "child" && message.direction === "received" && message.type === "text" ? parseFriendRequestMessage(message.text) : ""}
                  onReviewFriendRequest={(friendContactId) => onReviewFriendRequest?.(friendContactId, selectedThread.contactId)}
                  onOpenActions={(selectedMessage) => {
                    setActiveMessageAction(selectedMessage);
                    setInteractionFeedback("");
                  }}
                  onReact={reactToParentMessage}
                />,
              ])}
              {(mediaByThread[selectedThread.id] ?? []).map((media) => media.type === "audio"
                ? <VoiceMessage key={media.id} url={media.url} duration={media.duration} status={media.status} parent />
                : <ConversationMediaMessage key={media.id} message={media} parent />)}
              {conversationGames.map((game) => <ConversationGameInviteCard key={game.id} game={game} contactId={selectedThread.contactId} contactName={selectedThread.name} parent busyAction={gameBusyAction} onRespond={respondToGameInvitation} onOpenGames={onOpenGames} />)}
              <TypingIndicator name={typingName} />
            </div>
            <div className="parent-composer-area">
              {messageError && <div className="parent-media-error" role="alert">{messageError}</div>}
              {mediaError && <div className="parent-media-error" role="alert">{mediaError}</div>}
              {replyingTo && (
                <div className="composer-reply composer-reply--parent">
                  <ArrowBendUpLeft size={18} weight="bold" aria-hidden="true" />
                  <span><strong>Répondre au message</strong><small>{describeMessageContent(replyingTo)}</small></span>
                  <button type="button" onClick={() => setReplyingTo(null)} aria-label="Annuler la réponse"><X size={18} weight="bold" /></button>
                </div>
              )}
              {trustedAdult && selectedThread.trustedAccess?.messages !== true && !selectedThread.blockedByMe ? (
                <div className="contact-block-banner" role="status"><p>{`Les messages avec ${selectedThread.name} ne sont pas activés par sa famille. Les autres autorisations restent disponibles.`}</p></div>
              ) : selectedThread.blockedByMe ? (
                <ContactBlockControl parent blocked contactName={selectedThread.name} onToggle={() => onToggleBlock?.(selectedThread, false)} />
              ) : (
              <>
              <form className="parent-message-composer" onSubmit={submitMessage}>
                <input ref={parentMediaInputRef} className="sr-only" type="file" accept="image/*,video/*" multiple onChange={sendParentMedia} />
                <button type="button" className="parent-media-button" onClick={() => parentMediaInputRef.current?.click()} aria-label="Ajouter des photos ou vidéos"><Plus size={21} weight="bold" /></button>
                <label><span className="sr-only">Écrire un message à {selectedThread.name}</span><input ref={parentDraftInputRef} value={draft} onChange={(event) => { setDraft(event.target.value); if (event.target.value.trim()) notifyTyping(); else stopTyping(); }} placeholder="Votre message…" /></label>
                <VoiceRecorder onSend={sendParentVoice} parent />
                <button type="submit" disabled={!draft.trim()} aria-label="Envoyer le message"><PaperPlaneTilt size={21} weight="fill" /></button>
              </form>
              </>
              )}
            </div>
            {isGameInviteOpen && <ConversationGameInviteDialog contactName={selectedThread.name} relation={selectedThread.isFamily ? "Votre enfant" : selectedThread.isHouseholdParent ? "Parent de votre famille" : "Contact adulte autorisé"} parent onClose={() => setIsGameInviteOpen(false)} onSend={sendGameInvitation} />}
            {activeMessageAction && (
              <MessageActionSheet
                message={activeMessageAction}
                forwardTargets={visibleThreads.filter((thread) => thread.id !== selectedThread.id)}
                parent
                busy={interactionBusy}
                feedback={interactionFeedback}
                onClose={() => {
                  setActiveMessageAction(null);
                  setInteractionFeedback("");
                }}
                onReply={replyToParentMessage}
                onCopy={copyParentMessage}
                onForward={forwardParentMessage}
                onReact={(reactionCode) => reactToParentMessage(activeMessageAction, reactionCode)}
                onDelete={selectedThread.serverBacked && onDeleteMessage ? deleteParentMessage : undefined}
              />
            )}
          </> : (
            <div className="parent-thread-placeholder">
              <span><ChatCircleDots size={34} weight="fill" /></span>
              <strong>Choisissez une conversation</strong>
              <p>Les échanges s’ouvriront ici tout en gardant votre liste à portée de main.</p>
            </div>
          )}
        </section>
      </div>
      {trustedAdult
        ? <TrustedAdultNavigation active="conversations" unreadMessages={visibleThreads.reduce((total, thread) => total + (thread.unread ?? 0), 0)} onHome={onHome} onConversations={() => {}} />
        : <ParentModeNavigation active="conversations" unreadMessages={visibleThreads.reduce((total, thread) => total + (thread.unread ?? 0), 0)} onHome={onHome} onManagement={onManagement} onConversations={() => {}} onHelp={onHelp} />}
      {!trustedAdult && isAddingContact && <div className="modal-backdrop" role="presentation" onMouseDown={closeContactModal}>
        <section className="add-contact-modal" role="dialog" aria-modal="true" aria-labelledby="add-contact-title" onMouseDown={(event) => event.stopPropagation()}>
          <span className="add-contact-icon"><UserPlus size={27} weight="fill" /></span>
          <h2 id="add-contact-title">{handoffRequester ? `Demande pour ${handoffRequester.name}` : "Ajouter un contact"}</h2>
          <p>{handoffRequester ? "Confirmez l’envoi. Le parent de l’autre enfant devra ensuite accepter la demande." : "Un enfant de votre famille s’ouvre directement. Pour un contact extérieur, son parent devra approuver la demande."}</p>
          <form onSubmit={submitContact}>
            {handoffRequester ? (
              <div className="contact-request-profile" aria-label={`Profil concerné : ${handoffRequester.name}`}>
                <ShieldCheck size={20} weight="fill" />
                <span><small>Profil concerné</small><strong>{handoffRequester.name}</strong></span>
                <CheckCircle size={19} weight="fill" />
              </div>
            ) : <>
              <label htmlFor="contact-requester-id">Ajouter pour</label>
              <select id="contact-requester-id" value={requesterContactId} disabled={requesterProfileMismatch} onChange={(event) => { setRequesterContactId(event.target.value); setContactFeedback(null); }}>
                <option value="" disabled>Choisir un profil</option>
                <option value={parentContactId}>{parentName} · parent</option>
                {familyChildren.map((child) => <option key={child.id} value={child.contactId}>{child.name} · enfant</option>)}
              </select>
            </>}
            <label htmlFor="new-contact-id">Identifiant du contact</label>
            <input id="new-contact-id" value={contactId} onChange={(event) => { setContactId(event.target.value.toUpperCase().slice(0, 14)); setContactFeedback(null); }} placeholder="SC-123-456-789" autoComplete="off" autoFocus />
            {requesterProfileMismatch && <div className="contact-feedback contact-feedback--error" role="alert"><Shield size={17} weight="fill" /><span>Connectez un parent de la famille du profil qui a lancé cette demande.</span></div>}
            {!requesterProfileMismatch && contactFeedback && <div className={`contact-feedback contact-feedback--${contactFeedback.type}`} role="status">{contactFeedback.type === "success" ? <CheckCircle size={17} weight="fill" /> : <Shield size={17} weight="fill" />}<span>{contactFeedback.text}</span></div>}
            <div className="add-contact-actions"><button type="button" onClick={closeContactModal}>Annuler</button><button type="submit" disabled={isSubmittingContact || requesterProfileMismatch}>{isSubmittingContact ? "Envoi…" : handoffRequester ? "Confirmer et envoyer" : "Continuer"}</button></div>
          </form>
        </section>
      </div>}
    </section>
  );
}
