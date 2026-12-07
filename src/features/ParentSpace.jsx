import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { mobileAppVersion } from "../mobile-app-version";
import { Bell } from "@phosphor-icons/react/Bell";
import { CaretRight } from "@phosphor-icons/react/CaretRight";
import { ChatCircleDots } from "@phosphor-icons/react/ChatCircleDots";
import { Check } from "@phosphor-icons/react/Check";
import { CheckCircle } from "@phosphor-icons/react/CheckCircle";
import { Clock } from "@phosphor-icons/react/Clock";
import { Copy } from "@phosphor-icons/react/Copy";
import { DeviceMobile } from "@phosphor-icons/react/DeviceMobile";
import { DownloadSimple } from "@phosphor-icons/react/DownloadSimple";
import { Eye } from "@phosphor-icons/react/Eye";
import { EyeSlash } from "@phosphor-icons/react/EyeSlash";
import { GameController } from "@phosphor-icons/react/GameController";
import { GearSix } from "@phosphor-icons/react/GearSix";
import { IdentificationCard } from "@phosphor-icons/react/IdentificationCard";
import { LockKey } from "@phosphor-icons/react/LockKey";
import { PencilSimple } from "@phosphor-icons/react/PencilSimple";
import { Phone } from "@phosphor-icons/react/Phone";
import { Plus } from "@phosphor-icons/react/Plus";
import { Shield } from "@phosphor-icons/react/Shield";
import { Prohibit } from "@phosphor-icons/react/Prohibit";
import { ShieldCheck } from "@phosphor-icons/react/ShieldCheck";
import { SignOut } from "@phosphor-icons/react/SignOut";
import { Trash } from "@phosphor-icons/react/Trash";
import { UserCircle } from "@phosphor-icons/react/UserCircle";
import { UserPlus } from "@phosphor-icons/react/UserPlus";
import { UsersThree } from "@phosphor-icons/react/UsersThree";
import { VideoCamera } from "@phosphor-icons/react/VideoCamera";
import { X } from "@phosphor-icons/react/X";
import { defaultCommunicationSchedule } from "../app-core";
import { childUsernameMaxLength, normalizeChildUsername } from "../child-username";
import {
  evaluateTrustedAdultBirthDate,
  maximumTrustedAdultBirthDate,
} from "../../shared/trusted-adult-age";
import { Avatar, ParentModeNavigation, TrustedAdultNavigation, copyContactId } from "./AuthenticatedShared";
import { ChildNotificationConsentSetting, PushNotificationButton } from "./NotificationSettings";
import "../styles/parent.css";

export function ParentPasswordModal({ onClose, onSave }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [revokedSessions, setRevokedSessions] = useState(0);

  const submitPassword = async (event) => {
    event.preventDefault();
    if (currentPassword.length < 8) {
      setError("Saisissez votre mot de passe actuel.");
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      setError("Le nouveau mot de passe doit contenir entre 8 et 128 caractères.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Choisissez un mot de passe différent de l’ancien.");
      return;
    }
    if (newPassword !== confirmation) {
      setError("Les deux nouveaux mots de passe ne correspondent pas.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      const result = await onSave({ currentPassword, newPassword });
      setRevokedSessions(Number(result?.revokedSessions ?? 0));
      setIsComplete(true);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={isSaving ? undefined : onClose}>
      <section className="parent-password-modal" role="dialog" aria-modal="true" aria-labelledby="parent-password-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer" disabled={isSaving}><X size={21} weight="bold" /></button>
        {isComplete ? <div className="parent-password-success"><span><CheckCircle size={36} weight="fill" /></span><h2 id="parent-password-title">Mot de passe modifié</h2><p>Votre session actuelle reste ouverte. {revokedSessions > 0 ? `${revokedSessions} autre${revokedSessions > 1 ? "s" : ""} session${revokedSessions > 1 ? "s ont" : " a"} été déconnectée${revokedSessions > 1 ? "s" : ""}.` : "Aucune autre session n’était connectée."}</p><button type="button" className="primary-button" onClick={onClose}>Terminer</button></div> : <>
          <div className="parent-password-heading"><span><LockKey size={28} weight="fill" /></span><div><small>Sécurité du compte parent</small><h2 id="parent-password-title">Modifier le mot de passe</h2><p>Confirmez d’abord votre mot de passe actuel.</p></div></div>
          <form className="parent-password-form" onSubmit={submitPassword}>
            <label><span>Mot de passe actuel</span><span className="parent-password-field"><input type={showCurrentPassword ? "text" : "password"} value={currentPassword} onChange={(event) => { setCurrentPassword(event.target.value); setError(""); }} autoComplete="current-password" placeholder="Votre mot de passe actuel" autoFocus /><button type="button" onClick={() => setShowCurrentPassword((current) => !current)} aria-label={showCurrentPassword ? "Masquer le mot de passe actuel" : "Afficher le mot de passe actuel"}>{showCurrentPassword ? <EyeSlash size={19} weight="bold" /> : <Eye size={19} weight="bold" />}</button></span></label>
            <label><span>Nouveau mot de passe</span><span className="parent-password-field"><input type={showNewPassword ? "text" : "password"} value={newPassword} onChange={(event) => { setNewPassword(event.target.value); setError(""); }} autoComplete="new-password" placeholder="8 caractères minimum" maxLength={128} /><button type="button" onClick={() => setShowNewPassword((current) => !current)} aria-label={showNewPassword ? "Masquer le nouveau mot de passe" : "Afficher le nouveau mot de passe"}>{showNewPassword ? <EyeSlash size={19} weight="bold" /> : <Eye size={19} weight="bold" />}</button></span></label>
            <label><span>Confirmer le nouveau mot de passe</span><input type="password" value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(""); }} autoComplete="new-password" placeholder="Retapez le nouveau mot de passe" maxLength={128} /></label>
            <div className="password-security-note"><ShieldCheck size={17} weight="fill" /><span>Le mot de passe est protégé de façon sécurisée et n’est jamais affiché aux enfants.</span></div>
            {error && <p className="parent-password-error" role="alert">{error}</p>}
            <div className="parent-password-actions"><button type="button" onClick={onClose} disabled={isSaving}>Annuler</button><button type="submit" disabled={isSaving}>{isSaving ? "Enregistrement…" : "Modifier le mot de passe"}</button></div>
          </form>
        </>}
      </section>
    </div>
  );
}

const sessionDateFormatter = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatSessionDate(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? sessionDateFormatter.format(date) : "activité inconnue";
}

export function ParentSessionsModal({ onClose, onLoad, onRevoke, onRevokeOthers }) {
  const [sessions, setSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busySessionId, setBusySessionId] = useState("");
  const [confirmSessionId, setConfirmSessionId] = useState("");
  const [confirmOthers, setConfirmOthers] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError("");
    void onLoad()
      .then((result) => {
        if (active) setSessions(result.sessions ?? []);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || "Impossible de charger les appareils connectés.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [onLoad]);

  const revokeSession = async (sessionId) => {
    if (confirmSessionId !== sessionId) {
      setConfirmSessionId(sessionId);
      setConfirmOthers(false);
      setNotice("");
      return;
    }
    setBusySessionId(sessionId);
    setError("");
    try {
      await onRevoke(sessionId);
      setSessions((current) => current.filter((session) => session.id !== sessionId));
      setConfirmSessionId("");
      setNotice("Cet appareil a été déconnecté.");
    } catch (revokeError) {
      setError(revokeError.message || "Impossible de déconnecter cet appareil.");
    } finally {
      setBusySessionId("");
    }
  };

  const revokeOthers = async () => {
    if (!confirmOthers) {
      setConfirmOthers(true);
      setConfirmSessionId("");
      setNotice("");
      return;
    }
    setBusySessionId("others");
    setError("");
    try {
      const result = await onRevokeOthers();
      setSessions((current) => current.filter((session) => session.current));
      setConfirmOthers(false);
      const count = Number(result.revokedSessions ?? 0);
      setNotice(count > 0
        ? `${count} autre${count > 1 ? "s" : ""} appareil${count > 1 ? "s ont" : " a"} été déconnecté${count > 1 ? "s" : ""}.`
        : "Aucun autre appareil n’était connecté.");
    } catch (revokeError) {
      setError(revokeError.message || "Impossible de déconnecter les autres appareils.");
    } finally {
      setBusySessionId("");
    }
  };

  const otherSessionCount = sessions.filter((session) => !session.current).length;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={busySessionId ? undefined : onClose}>
      <section className="parent-sessions-modal" role="dialog" aria-modal="true" aria-labelledby="parent-sessions-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer" disabled={Boolean(busySessionId)}><X size={21} weight="bold" /></button>
        <div className="parent-sessions-heading">
          <span><DeviceMobile size={28} weight="fill" /></span>
          <div><small>Sécurité du compte parent</small><h2 id="parent-sessions-title">Appareils connectés</h2><p>Chaque appareil peut être déconnecté immédiatement.</p></div>
        </div>

        <div className="parent-sessions-safety"><ShieldCheck size={18} weight="fill" /><span>La déconnexion révoque la session côté serveur. Aucun mot de passe ni jeton secret n’est affiché ici.</span></div>

        {isLoading ? <p className="parent-sessions-status" role="status">Chargement des appareils…</p> : (
          <div className="parent-session-list">
            {sessions.map((session) => (
              <article className={`parent-session-card ${session.current ? "is-current" : ""}`} key={session.id}>
                <span className="parent-session-card__icon"><DeviceMobile size={22} weight="fill" /></span>
                <div className="parent-session-card__copy">
                  <div><strong>{session.deviceLabel}</strong>{session.current && <span>Appareil actuel</span>}</div>
                  <small>Dernière activité : {formatSessionDate(session.lastUsedAt)}</small>
                  <small>Connecté le {formatSessionDate(session.createdAt)}</small>
                </div>
                {!session.current && (
                  <button
                    type="button"
                    className={confirmSessionId === session.id ? "is-confirming" : ""}
                    onClick={() => revokeSession(session.id)}
                    disabled={Boolean(busySessionId)}
                  >
                    <SignOut size={17} weight="bold" />
                    {busySessionId === session.id ? "Déconnexion…" : confirmSessionId === session.id ? "Confirmer" : "Déconnecter"}
                  </button>
                )}
              </article>
            ))}
            {!sessions.length && <p className="parent-sessions-status">Aucune session active n’a été trouvée.</p>}
          </div>
        )}

        {confirmOthers && <div className="parent-sessions-confirmation" role="alert"><strong>Déconnecter tous les autres appareils ?</strong><span>Ils devront saisir de nouveau le mot de passe parent.</span><button type="button" onClick={() => setConfirmOthers(false)} disabled={Boolean(busySessionId)}>Annuler</button></div>}
        {notice && <p className="parent-sessions-notice" role="status">{notice}</p>}
        {error && <p className="parent-password-error" role="alert">{error}</p>}
        <button type="button" className="parent-sessions-revoke-all" onClick={revokeOthers} disabled={isLoading || Boolean(busySessionId) || otherSessionCount === 0}>
          <SignOut size={19} weight="bold" />
          {busySessionId === "others" ? "Déconnexion…" : confirmOthers ? "Confirmer la déconnexion" : "Déconnecter tous les autres appareils"}
        </button>
      </section>
    </div>
  );
}

export function FamilyInviteAcceptanceModal({ invitation, parent, onAccept, onUseAnotherAccount, onDismiss }) {
  const [isAccepting, setIsAccepting] = useState(false);
  const [error, setError] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const birthDateRef = useRef(null);
  const emailMatches = !invitation.email || invitation.email.toLowerCase() === String(parent.email ?? "").toLowerCase();
  const isRelative = invitation.role === "relative";
  const requiresAgeVerification = isRelative
    && invitation.relationshipType === "family_friend"
    && parent.requiresTrustedAdultAgeVerification;

  const accept = async () => {
    const submittedBirthDate = birthDateRef.current?.value || birthDate;
    if (requiresAgeVerification) {
      const ageCheck = evaluateTrustedAdultBirthDate(submittedBirthDate);
      if (!ageCheck.valid) {
        setError(ageCheck.reason === "underage"
          ? "À 13 ans ou moins, cette personne doit utiliser un profil enfant géré par un parent."
          : "Indiquez une date de naissance valide pour confirmer que vous avez au moins 14 ans.");
        window.requestAnimationFrame(() => birthDateRef.current?.focus());
        return;
      }
    }
    setIsAccepting(true);
    setError("");
    try {
      await onAccept({ birthDate: requiresAgeVerification ? submittedBirthDate : undefined });
    } catch (acceptError) {
      setError(acceptError.message || "Impossible d’accepter cette invitation.");
    } finally {
      setIsAccepting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section className="family-invite-acceptance" role="dialog" aria-modal="true" aria-labelledby="family-invite-acceptance-title">
        <button type="button" className="modal-close" onClick={onDismiss} aria-label="Fermer" disabled={isAccepting}><X size={21} weight="bold" /></button>
        <span className="family-invite-acceptance__icon"><UsersThree size={34} weight="fill" /></span>
        <small>{isRelative ? `Invitation · ${invitation.relationshipLabel || "Proche autorisé"}` : "Invitation de co-parent"}</small>
        <h2 id="family-invite-acceptance-title">Rejoindre {invitation.familyName}</h2>
        <p>{isRelative
          ? <><strong>{invitation.invitedByName}</strong> vous ouvre un accès personnel pour parler avec {(invitation.children ?? []).map((child) => child.name).join(" et ") || "les enfants choisis"}, sans gestion familiale.</>
          : <><strong>{invitation.invitedByName}</strong> souhaite vous donner accès aux mêmes profils enfant et réglages familiaux.</>}</p>
        <div className={`family-invite-account ${emailMatches ? "" : "has-error"}`}><UserCircle size={23} weight="fill" /><span><strong>{parent.name}</strong><small>{parent.email}</small></span>{emailMatches ? <CheckCircle size={19} weight="fill" /> : <X size={18} weight="bold" />}</div>
        {requiresAgeVerification && <label className="family-invite-age-field">
          <span>Date de naissance</span>
          <input
            ref={birthDateRef}
            type="date"
            value={birthDate}
            max={maximumTrustedAdultBirthDate()}
            onChange={(event) => { setBirthDate(event.target.value); setError(""); }}
            autoComplete="bday"
            aria-describedby="family-invite-age-help"
          />
          <small id="family-invite-age-help">Une seule vérification : ce compte doit appartenir à une personne de 14 ans ou plus. La date sert au contrôle immédiat puis n’est pas enregistrée.</small>
        </label>}
        {!emailMatches && <p className="family-invite-error" role="alert">Cette invitation est destinée à {invitation.email}. Utilisez le compte correspondant.</p>}
        {error && <p className="family-invite-error" role="alert">{error}</p>}
        <div className="family-invite-acceptance__actions">
          <button type="button" onClick={onUseAnotherAccount} disabled={isAccepting}>Utiliser un autre compte</button>
          <button type="button" onClick={accept} disabled={!emailMatches || isAccepting || (requiresAgeVerification && !birthDate)}><CheckCircle size={18} weight="fill" /> {isAccepting ? "Acceptation…" : "Accepter l’invitation"}</button>
        </div>
      </section>
    </div>
  );
}

export function FamilyInviteErrorModal({ message, onDismiss }) {
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onDismiss}>
      <section className="family-invite-acceptance" role="dialog" aria-modal="true" aria-labelledby="family-invite-error-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onDismiss} aria-label="Fermer"><X size={21} weight="bold" /></button>
        <span className="family-invite-acceptance__icon family-invite-acceptance__icon--error"><X size={30} weight="bold" /></span>
        <small>Invitation indisponible</small>
        <h2 id="family-invite-error-title">Ce lien ne peut plus être utilisé</h2>
        <p>{message}</p>
        <button type="button" className="primary-button family-parents-close" onClick={onDismiss}>Revenir à ma famille</button>
      </section>
    </div>
  );
}

export function FamilyParentsModal({ family, currentParent, onClose, onInvite, onRevoke, onRemove }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [createdInvitation, setCreatedInvitation] = useState(null);
  const [copiedInvitationId, setCopiedInvitationId] = useState(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState(null);
  const isPrimary = family?.role === "primary";
  const members = family?.members ?? [];
  const invitations = family?.pendingInvitations ?? [];

  const inviteParent = async (event) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Saisissez l’adresse e-mail valide du co-parent.");
      return;
    }
    setBusyAction("invite");
    setError("");
    try {
      const result = await onInvite(cleanEmail);
      const invitation = result?.invitation ?? result;
      setCreatedInvitation(invitation);
      setEmail("");
    } catch (inviteError) {
      setError(inviteError.message || "Impossible de créer l’invitation.");
    } finally {
      setBusyAction("");
    }
  };

  const copyInvitationLink = async (invitation) => {
    const link = invitation?.link ?? invitation?.inviteUrl ?? invitation?.invite_url;
    if (!link) {
      setError("Le lien secret n’est affiché qu’au moment de créer l’invitation. Révoquez-la et créez-en une nouvelle si nécessaire.");
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInvitationId(invitation.id ?? "new");
    } catch {
      setError("Le presse-papiers est indisponible. Sélectionnez et copiez le lien manuellement.");
    }
  };

  const revokeInvitation = async (invitationId) => {
    setBusyAction(`revoke-${invitationId}`);
    setError("");
    try {
      await onRevoke(invitationId);
      if (createdInvitation?.id === invitationId) setCreatedInvitation(null);
    } catch (revokeError) {
      setError(revokeError.message || "Impossible de révoquer cette invitation.");
    } finally {
      setBusyAction("");
    }
  };

  const removeParent = async (member) => {
    if (confirmRemoveId !== member.id) {
      setConfirmRemoveId(member.id);
      return;
    }
    setBusyAction(`remove-${member.id}`);
    setError("");
    try {
      await onRemove(member.id);
      setConfirmRemoveId(null);
    } catch (removeError) {
      setError(removeError.message || "Impossible de retirer ce co-parent.");
    } finally {
      setBusyAction("");
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={busyAction ? undefined : onClose}>
      <section className="family-parents-modal" role="dialog" aria-modal="true" aria-labelledby="family-parents-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer" disabled={Boolean(busyAction)}><X size={21} weight="bold" /></button>
        <div className="family-parents-heading"><span><UsersThree size={29} weight="fill" /></span><div><small>Accès adultes protégés</small><h2 id="family-parents-title">Parents de la famille</h2><p>Chaque parent utilise son propre compte.</p></div></div>

        <div className="family-role-note"><ShieldCheck size={18} weight="fill" /><span><strong>{isPrimary ? "Vous êtes le parent principal" : "Vous êtes co-parent"}</strong><small>{isPrimary ? "Vous contrôlez les invitations, les retraits et les suppressions définitives." : "Vous pouvez gérer les profils et leurs règles, sans supprimer la famille."}</small></span></div>

        <div className="family-parent-list">
          {members.map((member) => {
            const isCurrent = member.isCurrent || member.id === currentParent.id;
            const canRemove = isPrimary && member.role === "coparent" && !isCurrent;
            return <article className="family-parent-card" key={member.id}>
              <span className={`family-parent-avatar ${member.role === "primary" ? "is-primary" : ""}`}><UserCircle size={27} weight="fill" /></span>
              <div><strong>{member.name}{isCurrent ? " · vous" : ""}</strong><small>{member.email}</small><span>{member.role === "primary" ? "Parent principal" : "Co-parent"}</span></div>
              {canRemove ? <button type="button" className={confirmRemoveId === member.id ? "is-confirming" : ""} onClick={() => removeParent(member)} disabled={busyAction === `remove-${member.id}`} aria-label={`Retirer ${member.name}`}><Trash size={16} weight="bold" /><span>{busyAction === `remove-${member.id}` ? "Retrait…" : confirmRemoveId === member.id ? "Confirmer" : "Retirer"}</span></button> : <ShieldCheck size={19} weight="fill" />}
            </article>;
          })}
        </div>

        {isPrimary && <form className="family-invite-form" onSubmit={inviteParent}>
          <div><span><UserPlus size={20} weight="fill" /></span><div><strong>Inviter un co-parent</strong><small>Le lien expire et fonctionne seulement avec cette adresse e-mail.</small></div></div>
          <label htmlFor="coparent-email">Adresse e-mail</label>
          <div className="family-invite-field"><input id="coparent-email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} placeholder="coparent@exemple.fr" autoComplete="email" disabled={busyAction === "invite"} /><button type="submit" disabled={busyAction === "invite"}><UserPlus size={17} weight="bold" /> {busyAction === "invite" ? "Création…" : "Inviter"}</button></div>
        </form>}

        {createdInvitation?.link && <div className="family-created-invite" role="status"><CheckCircle size={19} weight="fill" /><span><strong>Invitation prête pour {createdInvitation.email}</strong><small>Copiez ce lien maintenant : le secret ne sera plus affiché ensuite.</small><code>{createdInvitation.link}</code></span><button type="button" onClick={() => copyInvitationLink(createdInvitation)}>{copiedInvitationId === createdInvitation.id ? <CheckCircle size={17} weight="fill" /> : <Copy size={17} weight="bold" />}{copiedInvitationId === createdInvitation.id ? "Copié" : "Copier"}</button></div>}

        {invitations.length > 0 && <section className="family-pending-invites" aria-labelledby="pending-family-invites-title"><h3 id="pending-family-invites-title">Invitations en attente</h3>{invitations.map((invitation) => <article key={invitation.id}><span><strong>{invitation.email}</strong><small>Expire le {new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(invitation.expiresAt))}</small></span>{isPrimary && <button type="button" onClick={() => revokeInvitation(invitation.id)} disabled={busyAction === `revoke-${invitation.id}`}><X size={15} weight="bold" /> {busyAction === `revoke-${invitation.id}` ? "Révocation…" : "Révoquer"}</button>}</article>)}</section>}

        {error && <p className="family-invite-error" role="alert">{error}</p>}
        <button type="button" className="primary-button family-parents-close" onClick={onClose} disabled={Boolean(busyAction)}>Terminer</button>
      </section>
    </div>
  );
}

export function FamilyAdultsModal({ family, children = [], currentParent, onClose, onInvite, onRevoke, onRemove, onRemoveTrusted }) {
  const [inviteRole, setInviteRole] = useState("relative");
  const [email, setEmail] = useState("");
  const [relationshipType, setRelationshipType] = useState("grandparent");
  const [selectedChildIds, setSelectedChildIds] = useState(() => children[0]?.id ? [children[0].id] : []);
  const [permissions, setPermissions] = useState({ messages: true, audioCalls: true, videoCalls: false, games: true });
  const [createdInvitation, setCreatedInvitation] = useState(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState("");
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const isPrimary = family?.role === "primary";

  const submitInvite = async (event) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Saisissez une adresse e-mail valide.");
      return;
    }
    if (inviteRole === "relative" && !selectedChildIds.length) {
      setError("Choisissez au moins un enfant pour ce proche.");
      return;
    }
    setBusyAction("invite");
    setError("");
    try {
      const result = await onInvite({
        email: cleanEmail,
        role: inviteRole,
        relationshipType: inviteRole === "relative" ? relationshipType : undefined,
        childIds: inviteRole === "relative" ? selectedChildIds : undefined,
        permissions: inviteRole === "relative" ? permissions : undefined,
      });
      setCreatedInvitation(result?.invitation ?? result);
      setEmail("");
      setCopied(false);
    } catch (inviteError) {
      setError(inviteError.message || "Impossible de créer l’invitation.");
    } finally {
      setBusyAction("");
    }
  };

  const removeAdult = async (adult, trusted = false) => {
    if (confirmRemoveId !== adult.id) {
      setConfirmRemoveId(adult.id);
      return;
    }
    setBusyAction(`remove-${adult.id}`);
    setError("");
    try {
      await (trusted ? onRemoveTrusted(adult.id) : onRemove(adult.id));
      setConfirmRemoveId("");
    } catch (removeError) {
      setError(removeError.message || "Impossible de retirer cet accès.");
    } finally {
      setBusyAction("");
    }
  };

  const revokeInvitation = async (id) => {
    setBusyAction(`revoke-${id}`);
    setError("");
    try {
      await onRevoke(id);
      if (createdInvitation?.id === id) setCreatedInvitation(null);
    } catch (revokeError) {
      setError(revokeError.message || "Impossible de révoquer cette invitation.");
    } finally {
      setBusyAction("");
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(createdInvitation.link);
      setCopied(true);
    } catch {
      setError("Le presse-papiers est indisponible. Sélectionnez le lien et copiez-le manuellement.");
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={busyAction ? undefined : onClose}>
      <section className="family-parents-modal family-adults-modal" role="dialog" aria-modal="true" aria-labelledby="family-adults-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer" disabled={Boolean(busyAction)}><X size={21} weight="bold" /></button>
        <div className="family-parents-heading"><span><UsersThree size={29} weight="fill" /></span><div><small>Accès adultes protégés</small><h2 id="family-adults-title">Adultes de la famille</h2><p>Les co-parents gèrent. Les proches communiquent seulement avec les enfants choisis.</p></div></div>
        <div className="family-role-note"><ShieldCheck size={18} weight="fill" /><span><strong>{isPrimary ? "Vous contrôlez tous les accès" : "Vous êtes co-parent"}</strong><small>Un proche autorisé ne voit jamais la gestion, les demandes d’amis ou les conversations entre enfants.</small></span></div>

        <section className="adult-access-section" aria-labelledby="coparents-title">
          <h3 id="coparents-title">Parents gestionnaires</h3>
          <div className="family-parent-list">
            {(family?.members ?? []).map((member) => {
              const isCurrent = member.isCurrent || member.id === currentParent.id;
              const removable = isPrimary && member.role === "coparent" && !isCurrent;
              return <article className="family-parent-card" key={member.id}>
                <span className={`family-parent-avatar ${member.role === "primary" ? "is-primary" : ""}`}><UserCircle size={27} weight="fill" /></span>
                <div><strong>{member.name}{isCurrent ? " · vous" : ""}</strong><small>{member.email}</small><span>{member.role === "primary" ? "Parent principal" : "Co-parent · gestion complète"}</span></div>
                {removable ? <button type="button" className={confirmRemoveId === member.id ? "is-confirming" : ""} onClick={() => removeAdult(member)} disabled={busyAction === `remove-${member.id}`}><Trash size={16} weight="bold" /><span>{confirmRemoveId === member.id ? "Confirmer" : "Retirer"}</span></button> : <ShieldCheck size={19} weight="fill" />}
              </article>;
            })}
          </div>
        </section>

        <section className="adult-access-section trusted-adult-list" aria-labelledby="trusted-adults-title">
          <h3 id="trusted-adults-title">Proches autorisés</h3>
          {(family?.trustedAdults ?? []).map((adult) => <article className="trusted-adult-card" key={adult.id}>
            <span className="family-parent-avatar"><UserCircle size={27} weight="fill" /></span>
            <div className="trusted-adult-card__copy">
              <strong>{adult.name}</strong>
              <small>{adult.relationshipLabel} · {adult.email}</small>
              <span>{adult.children.map((child) => child.name).join(", ")}</span>
              <div className="trusted-permission-chips">
                {adult.children.some((child) => child.permissions?.messages) && <em><ChatCircleDots size={14} weight="fill" /> Messages</em>}
                {adult.children.some((child) => child.permissions?.audioCalls) && <em><Phone size={14} weight="fill" /> Audio</em>}
                {adult.children.some((child) => child.permissions?.videoCalls) && <em><VideoCamera size={14} weight="fill" /> Vidéo</em>}
                {adult.children.some((child) => child.permissions?.games) && <em><GameController size={14} weight="fill" /> Jeux</em>}
              </div>
            </div>
            {isPrimary && <button type="button" className={confirmRemoveId === adult.id ? "is-confirming" : ""} onClick={() => removeAdult(adult, true)} disabled={busyAction === `remove-${adult.id}`}><Trash size={16} weight="bold" /><span>{confirmRemoveId === adult.id ? "Confirmer" : "Retirer"}</span></button>}
          </article>)}
          {!(family?.trustedAdults ?? []).length && <p className="trusted-adult-empty">Aucun proche n’a encore un accès personnel.</p>}
        </section>

        {isPrimary && <form className="family-invite-form trusted-invite-form" onSubmit={submitInvite}>
          <div><span><UserPlus size={20} weight="fill" /></span><div><strong>Inviter un adulte</strong><small>Le lien est personnel, expire après sept jours et ne fonctionne qu’avec cette adresse.</small></div></div>
          <div className="adult-invite-role-tabs" role="tablist" aria-label="Type d’accès adulte">
            <button type="button" role="tab" aria-selected={inviteRole === "relative"} className={inviteRole === "relative" ? "is-active" : ""} onClick={() => setInviteRole("relative")}>Proche autorisé</button>
            <button type="button" role="tab" aria-selected={inviteRole === "coparent"} className={inviteRole === "coparent" ? "is-active" : ""} onClick={() => setInviteRole("coparent")}>Co-parent</button>
          </div>
          {inviteRole === "relative" && <>
            <label htmlFor="trusted-relationship">Lien avec les enfants</label>
            <select id="trusted-relationship" value={relationshipType} onChange={(event) => setRelationshipType(event.target.value)}>
              <option value="grandparent">Grand-parent</option><option value="uncle_aunt">Oncle ou tante</option><option value="godparent">Parrain ou marraine</option><option value="family_friend">Autre proche (sœur, frère, cousin…)</option>
            </select>
            <fieldset className="trusted-child-picker"><legend>Peut parler avec</legend>{children.map((child) => <label key={child.id}><input type="checkbox" checked={selectedChildIds.includes(child.id)} onChange={(event) => setSelectedChildIds((current) => event.target.checked ? [...new Set([...current, child.id])] : current.filter((id) => id !== child.id))} /><span>{child.name}</span></label>)}</fieldset>
            <fieldset className="trusted-permission-picker"><legend>Autorisations</legend>{[
              ["messages", "Messages", ChatCircleDots], ["audioCalls", "Appels audio", Phone], ["videoCalls", "Appels vidéo", VideoCamera], ["games", "Jeux ensemble", GameController],
            ].map(([key, label, Icon]) => <label key={key}><input type="checkbox" checked={permissions[key]} onChange={(event) => setPermissions((current) => ({ ...current, [key]: event.target.checked }))} /><Icon size={17} weight="fill" /><span>{label}</span></label>)}</fieldset>
            <p className="trusted-access-note"><ShieldCheck size={17} weight="fill" /> Aucune gestion de famille, d’amis ou de protections.</p>
            {relationshipType === "family_friend" && <p className="trusted-access-note trusted-access-note--age"><ShieldCheck size={17} weight="fill" /> Pour « Autre proche » — par exemple une grande sœur ou une cousine — la personne devra confirmer qu’elle a 14 ans ou plus.</p>}
          </>}
          <label htmlFor="adult-invite-email">Adresse e-mail</label>
          <div className="family-invite-field"><input id="adult-invite-email" type="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} placeholder={inviteRole === "relative" ? "proche@exemple.fr" : "coparent@exemple.fr"} autoComplete="email" /><button type="submit" disabled={busyAction === "invite"}><UserPlus size={17} weight="bold" /> {busyAction === "invite" ? "Création…" : "Inviter"}</button></div>
        </form>}

        {createdInvitation?.link && <div className="family-created-invite" role="status"><CheckCircle size={19} weight="fill" /><span><strong>Invitation prête pour {createdInvitation.email}</strong><small>Copiez ce lien maintenant : le secret ne sera plus affiché ensuite.</small><code>{createdInvitation.link}</code></span><button type="button" onClick={copyLink}>{copied ? <CheckCircle size={17} weight="fill" /> : <Copy size={17} weight="bold" />}{copied ? "Copié" : "Copier"}</button></div>}
        {(family?.pendingInvitations ?? []).length > 0 && <section className="family-pending-invites" aria-labelledby="pending-family-invites-title"><h3 id="pending-family-invites-title">Invitations en attente</h3>{family.pendingInvitations.map((invitation) => <article key={invitation.id}><span><strong>{invitation.email}</strong><small>{invitation.role === "relative" ? `${invitation.relationshipLabel || "Proche"} · ${(invitation.children ?? []).map((child) => child.name).join(", ")}` : "Co-parent"}</small></span>{isPrimary && <button type="button" onClick={() => revokeInvitation(invitation.id)} disabled={busyAction === `revoke-${invitation.id}`}><X size={15} weight="bold" /> Révoquer</button>}</article>)}</section>}
        {error && <p className="family-invite-error" role="alert">{error}</p>}
        <button type="button" className="primary-button family-parents-close" onClick={onClose} disabled={Boolean(busyAction)}>Terminer</button>
      </section>
    </div>
  );
}

export function PausedChildScreen({ child, onParentLogin }) {
  return (
    <section className="feature-screen paused-child-screen" aria-labelledby="paused-child-title">
      <span className="paused-lock"><LockKey size={38} weight="fill" /></span>
      <span className="eyebrow">Compte en pause</span>
      <h1 id="paused-child-title">À bientôt, {child.name}</h1>
      <p>Un parent a temporairement mis ce profil en pause.</p>
      <button className="primary-button" type="button" onClick={onParentLogin}><ShieldCheck size={19} weight="fill" /> Connexion parent</button>
    </section>
  );
}

export function NoChildScreen({ onOpenParent }) {
  return (
    <section className="feature-screen paused-child-screen" aria-labelledby="no-child-title">
      <span className="paused-lock"><UserPlus size={38} weight="fill" /></span>
      <span className="eyebrow">Espace familial</span>
      <h1 id="no-child-title">Aucun profil enfant</h1>
      <p>Ajoutez un enfant depuis l’espace parent pour commencer.</p>
      <button className="primary-button" type="button" onClick={onOpenParent}><ShieldCheck size={19} weight="fill" /> Ouvrir l’espace parent</button>
    </section>
  );
}

export function SafetyToggle({ icon: Icon, title, detail, checked, onChange }) {
  return (
    <button className="safety-setting" type="button" role="switch" aria-checked={checked} onClick={onChange}>
      <span className="setting-icon"><Icon size={20} weight="fill" /></span>
      <span className="setting-copy"><strong>{title}</strong><small>{detail}</small></span>
      <span className={`toggle ${checked ? "is-on" : ""}`} aria-hidden="true"><span /></span>
    </button>
  );
}

export function ChildProfilesPanel({ children, activeChildId, onSelectChild, onAddChild }) {
  return (
    <section className="children-panel" aria-labelledby="children-title" data-profile-count={children.length}>
      <div className="children-panel__heading">
        <div><span>Famille</span><h2 id="children-title">Mes enfants</h2></div>
        <button type="button" className="add-child-button" onClick={onAddChild}><Plus size={18} weight="bold" /> Ajouter</button>
      </div>
      <div className={`child-profile-list child-profile-list--count-${Math.min(children.length, 4)}`}>
        {children.map((child) => (
          <button
            key={child.id}
            type="button"
            className={`child-profile-chip ${activeChildId === child.id ? "is-selected" : ""}`}
            onClick={() => onSelectChild(child.id)}
            aria-pressed={activeChildId === child.id}
          >
            <Avatar person={child} size="child-tab" />
            <span><strong>{child.name}</strong><small>{child.age} ans · {child.status === "active" ? "Actif" : "En pause"}</small></span>
            {activeChildId === child.id && <CheckCircle size={18} weight="fill" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </section>
  );
}

export function formatScheduleTime(value) {
  const [hours, minutes] = value.split(":");
  return `${Number(hours)} h ${minutes}`;
}

export function TrustedAdultDashboard({ adult, family, children = [], unreadMessages = 0, onMessageChild, onOpenMessages, onOpenPassword, onOpenSessions, onOpenDataRights, onLogout }) {
  const configuredFamilies = family?.families?.length
    ? family.families
    : family?.id
      ? [{
          id: family.id,
          name: family.name,
          relationshipType: family.relationshipType,
          relationshipLabel: family.relationshipLabel,
        }]
      : [];
  const familyGroups = configuredFamilies.map((item) => ({
    ...item,
    children: children.filter((child) => (child.trustedFamily?.id ?? family?.id) === item.id),
  }));
  const groupedChildIds = new Set(familyGroups.flatMap((item) => item.children.map((child) => child.id)));
  const ungroupedChildren = children.filter((child) => !groupedChildIds.has(child.id));
  if (ungroupedChildren.length) {
    familyGroups.push({
      id: "trusted-family-other",
      name: "Autre famille",
      relationshipLabel: "Proche autorisé",
      children: ungroupedChildren,
    });
  }
  const relationshipLabel = familyGroups.length === 1
    ? familyGroups[0].relationshipLabel || "Proche autorisé"
    : `Proche autorisé · ${familyGroups.length} familles`;
  return (
    <section className="parent-dashboard trusted-adult-dashboard" aria-labelledby="trusted-dashboard-title">
      <header className="parent-topbar trusted-adult-topbar">
        <div><span className="parent-topbar__eyebrow"><ShieldCheck size={15} weight="fill" /> Cercle familial</span><h1>Secret Clubhouse</h1></div>
        <div className="parent-topbar__actions">
          <span className="parent-avatar" aria-label={`Profil de ${adult.name}`} role="img"><UserCircle size={30} weight="fill" /></span>
          <button type="button" className="parent-logout-button" onClick={onLogout}><SignOut size={18} weight="bold" /><span>Se déconnecter</span></button>
        </div>
      </header>
      <div className="parent-content trusted-adult-content">
        <section className="trusted-adult-hero">
          <span className="trusted-adult-hero__icon"><UsersThree size={30} weight="fill" /></span>
          <div><small>{relationshipLabel}</small><h1 id="trusted-dashboard-title">Bonjour, {adult.name}</h1><p>{familyGroups.length > 1 ? "Vos familles ont réuni ici les enfants avec qui vous pouvez rester en contact, sans mélanger leurs accès." : "La famille vous a ouvert un espace simple pour rester proche, sans vous confier la gestion des enfants."}</p></div>
          <span className="trusted-approved-badge"><ShieldCheck size={17} weight="fill" /> Accès approuvé</span>
        </section>

        <section className="trusted-children-section" aria-labelledby="trusted-children-title">
          <div className="trusted-section-heading"><div><small>Votre cercle</small><h2 id="trusted-children-title">Avec qui voulez-vous parler ?</h2></div><button type="button" onClick={onOpenMessages}><ChatCircleDots size={18} weight="fill" /> Toutes les conversations{unreadMessages > 0 ? ` · ${unreadMessages}` : ""}</button></div>
          {children.length > 0
            ? <div className="trusted-family-list">
                {familyGroups.map((item) => item.children.length > 0 && <section className="trusted-family-group" key={item.id} aria-label={`${item.name}, ${item.relationshipLabel || "proche autorisé"}`}>
                  <header className="trusted-family-group__heading">
                    <span><UsersThree size={18} weight="fill" /></span>
                    <div><strong>{item.name}</strong><small>{item.relationshipLabel || "Proche autorisé"} · {item.children.length} {item.children.length > 1 ? "enfants autorisés" : "enfant autorisé"}</small></div>
                  </header>
                  <div className="trusted-child-grid">
                    {item.children.map((child) => <article className="trusted-child-card" key={child.id}>
                      <Avatar person={child} size="medium" />
                      <div className="trusted-child-card__copy"><strong>{child.name}</strong><small>{child.age} ans · {item.name}</small></div>
                      <div className="trusted-permission-chips" aria-label={`Autorisations avec ${child.name}`}>
                        {child.trustedAccess?.messages && <em><ChatCircleDots size={14} weight="fill" /> Messages</em>}
                        {child.trustedAccess?.audioCalls && <em><Phone size={14} weight="fill" /> Audio</em>}
                        {child.trustedAccess?.videoCalls && <em><VideoCamera size={14} weight="fill" /> Vidéo</em>}
                        {child.trustedAccess?.games && <em><GameController size={14} weight="fill" /> Jeux</em>}
                      </div>
                      <button type="button" className="primary-button trusted-message-button" onClick={() => onMessageChild(child)} disabled={!child.trustedAccess?.messages}><ChatCircleDots size={18} weight="fill" /> {child.trustedAccess?.messages ? `Écrire à ${child.name}` : "Messages non autorisés"}</button>
                    </article>)}
                  </div>
                </section>)}
              </div>
            : <div className="trusted-adult-empty-state"><Shield size={28} weight="fill" /><strong>Aucun enfant n’est encore associé</strong><p>Le parent principal peut choisir les enfants depuis son espace de gestion.</p></div>}
        </section>

        <section className="trusted-boundaries-card">
          <span><LockKey size={23} weight="fill" /></span>
          <div><strong>Un accès volontairement limité</strong><p>Vous ne pouvez pas ajouter d’amis, changer les protections, voir les conversations entre enfants ou gérer la famille.</p></div>
        </section>

        <details className="trusted-account-card">
          <summary><span><UserCircle size={22} weight="fill" /></span><span><strong>Mon compte</strong><small>Mot de passe, appareils et droits sur vos données</small></span><CaretRight size={18} weight="bold" /></summary>
          <div>
            <button type="button" onClick={onOpenPassword}><LockKey size={18} weight="fill" /> Modifier mon mot de passe</button>
            <button type="button" onClick={onOpenSessions}><DeviceMobile size={18} weight="fill" /> Mes appareils connectés</button>
            <button type="button" onClick={onOpenDataRights}><ShieldCheck size={18} weight="fill" /> Mes données et mes droits</button>
          </div>
        </details>
      </div>
      <TrustedAdultNavigation active="home" unreadMessages={unreadMessages} onHome={() => {}} onConversations={onOpenMessages} />
    </section>
  );
}

// Contacts externes approuvés de la famille : un parent peut bloquer ou
// débloquer chacun d’eux à tout moment, sans que la personne soit prévenue.
function ApprovedContactsSection({ contactRelationships, currentAccountId, onToggleContactBlock }) {
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const blockedCount = contactRelationships.filter((relationship) => relationship.blocked).length;
  const toggle = async (relationship) => {
    const key = `${relationship.account.id}:${relationship.contact.id}`;
    setBusyKey(key);
    setError("");
    try {
      await onToggleContactBlock?.(relationship, !relationship.blocked);
    } catch (toggleError) {
      setError(toggleError?.message || "Cette action n’a pas pu être enregistrée.");
    } finally {
      setBusyKey("");
    }
  };
  return (
    <section className="parent-section" aria-labelledby="approved-contacts-title">
      <details className="parent-settings-disclosure">
        <summary>
          <span><Prohibit size={18} weight="bold" /></span>
          <span>
            <strong id="approved-contacts-title">Contacts approuvés</strong>
            <small>{contactRelationships.length} contact{contactRelationships.length > 1 ? "s" : ""}{blockedCount ? ` · ${blockedCount} bloqué${blockedCount > 1 ? "s" : ""}` : ""} · bloquer ou débloquer</small>
          </span>
          <CaretRight size={17} weight="bold" aria-hidden="true" />
        </summary>
        {error && <div className="request-sync-error" role="alert"><Shield size={17} weight="fill" /><span>{error}</span></div>}
        <ul className="approved-contact-list">
          {contactRelationships.map((relationship) => {
            const key = `${relationship.account.id}:${relationship.contact.id}`;
            return (
              <li key={key} className={relationship.blocked ? "is-blocked" : ""}>
                <span className="request-avatar" aria-hidden="true">{relationship.contact.name?.trim().charAt(0).toUpperCase() || "?"}</span>
                <span className="approved-contact-list__copy">
                  <strong>{relationship.contact.name}</strong>
                  <small>{relationship.account.role === "child"
                    ? `Ami de ${relationship.account.name}`
                    : relationship.account.id === currentAccountId ? "Votre contact adulte" : `Contact de ${relationship.account.name}`}{relationship.blocked ? " · Bloqué" : ""}</small>
                </span>
                {/* Un co-parent ne bloque pas les contacts adultes personnels de l’autre parent. */}
                {(relationship.account.role === "child" || relationship.account.id === currentAccountId) && (
                  <button type="button" disabled={busyKey === key} onClick={() => void toggle(relationship)}>
                    {busyKey === key ? "…" : relationship.blocked ? "Débloquer" : "Bloquer"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </details>
    </section>
  );
}

export function ParentDashboard({ activeSection, onChangeSection, parentName, family, children, child, features, onSelectChild, onAddChild, onEditChild, onMessageChild, settings, onToggleSetting, schedule, contactRequests = [], contactRelationships = [], contactRequestBusyId = "", contactRequestError = "", onRespondToContactRequest, onToggleContactBlock, currentAccountId = "", onRetryContactRequests, unreadMessages, onOpenMessages, onOpenGames, onOpenFamilyParents, onOpenContactIds, onOpenPassword, onOpenSessions, onOpenDataRights, onEditSchedule, onLogout }) {
  const notificationsEnabled = Capacitor.isNativePlatform()
    ? features?.nativePush === true
    : features?.webPush === true;
  const scheduleDetail = schedule.enabled ? `Messages ${formatScheduleTime(schedule.messages.start)}–${formatScheduleTime(schedule.messages.end)}` : "Planification désactivée";
  const isHome = activeSection === "home";
  const isHelp = activeSection === "help";
  const pendingRequests = contactRequests.filter((request) => request.status === "pending");
  const incomingRequests = pendingRequests.filter((request) => request.direction === "incoming");
  const outgoingRequests = pendingRequests.filter((request) => request.direction === "outgoing");
  const selectedChildRequests = child
    ? incomingRequests.filter((request) => request.requester.id === child.id || request.target.id === child.id)
    : [];
  // Les contacts bloqués ne comptent plus parmi les contacts « approuvés » actifs.
  const selectedChildContacts = child
    ? contactRelationships.filter((relationship) => relationship.account.id === child.id && !relationship.blocked)
    : [];
  const selectedChildBlockedContacts = child
    ? contactRelationships.filter((relationship) => relationship.account.id === child.id && relationship.blocked)
    : [];
  const renderContactRequest = (request) => {
    const isIncoming = request.direction === "incoming";
    const displayedContact = isIncoming ? request.requester : request.target;
    const familyProfile = isIncoming ? request.target : request.requester;
    const isBusy = contactRequestBusyId === request.id;
    return (
      <article className={`friend-request ${isIncoming ? "friend-request--incoming" : "friend-request--outgoing"}`} key={request.id}>
        <span className="request-avatar" aria-hidden="true">{displayedContact.name?.trim().charAt(0).toUpperCase() || "?"}</span>
        <div className="request-copy">
          <strong>{displayedContact.name}</strong>
          <span>{displayedContact.contactId}</span>
          <small>{isIncoming ? `Demande pour ${familyProfile.name}` : `Envoyée par ${familyProfile.name}`}</small>
        </div>
        {isIncoming && request.canRespond
          ? <div className="request-actions">
              <button type="button" className="decline-button" disabled={isBusy} onClick={() => onRespondToContactRequest(request.id, "decline")}><X size={16} weight="bold" /> Refuser</button>
              <button type="button" className="approve-button" disabled={isBusy} onClick={() => onRespondToContactRequest(request.id, "accept")}><Check size={16} weight="bold" /> {isBusy ? "Traitement…" : "Accepter"}</button>
            </div>
          : <div className="request-pending-note"><Clock size={15} weight="fill" /> En attente de l’autre famille</div>}
      </article>
    );
  };

  return (
    <section className="parent-dashboard" aria-labelledby="parent-dashboard-title">
      <header className="parent-topbar">
        <div>
          <span className="parent-topbar__eyebrow"><ShieldCheck size={15} weight="fill" /> Mode parent</span>
          <h1 id="parent-dashboard-title">{isHome ? `Bonjour, ${parentName}` : isHelp ? "Notice parent" : "Gestion de la famille"}</h1>
        </div>
        <div className="parent-topbar__actions">
          <span className="parent-avatar" aria-label={`Profil de ${parentName}`} role="img"><UserCircle size={30} weight="fill" /></span>
          <button type="button" className="parent-logout-button" onClick={onLogout}><SignOut size={19} weight="bold" /><span>Déconnexion</span></button>
        </div>
      </header>
      <div className={`parent-content parent-content--${activeSection}`}>
        {isHome && <>
        {!child && (
          <section className="empty-family-card" aria-labelledby="empty-family-title">
            <span><UserPlus size={34} weight="fill" /></span>
            <div><span>Première étape</span><h2 id="empty-family-title">Ajoutez votre premier enfant</h2><p>Créez un pseudo et un mot de passe privés, adaptés aux 6–13 ans. Aucun numéro de téléphone ne sera demandé.</p></div>
            <button className="primary-button" type="button" onClick={onAddChild}><Plus size={18} weight="bold" /> Créer un profil enfant</button>
          </section>
        )}

        {child && incomingRequests.length > 0 && (
          <section className="parent-attention-card" aria-labelledby="parent-attention-title">
            <span className="parent-attention-card__icon"><Bell size={24} weight="fill" /></span>
            <div>
              <small>Votre attention</small>
              <h2 id="parent-attention-title">{incomingRequests.length} demande{incomingRequests.length > 1 ? "s" : ""} à vérifier</h2>
              <p>{selectedChildRequests.length > 0 ? `${selectedChildRequests.length} concerne${selectedChildRequests.length > 1 ? "nt" : ""} ${child.name}.` : "Une autre personne de la famille est concernée."}</p>
            </div>
            <button type="button" onClick={() => onChangeSection("management")}>Examiner <CaretRight size={17} weight="bold" /></button>
          </section>
        )}

        {child && incomingRequests.length === 0 && (
          <section className="parent-all-clear" aria-label="État de la famille">
            <span><CheckCircle size={22} weight="fill" /></span>
            <div><strong>Tout va bien</strong><small>Aucune demande ni alerte n’attend votre réponse.</small></div>
          </section>
        )}

        {child && <>
        <section className={`child-overview ${child.status === "paused" ? "is-paused" : ""}`} aria-label={`Compte enfant de ${child.name}`}>
          <Avatar person={child} size="parent-child" />
          <div><span>Enfant actuellement sélectionné</span><strong>{child.name}</strong><small>@{child.username} · {child.age} ans · {child.status === "active" ? "Compte actif" : "Compte en pause"}</small></div>
          <div className="child-overview__actions">
            <button type="button" className="child-message-action" onClick={onMessageChild} disabled={child.status !== "active"} aria-label={child.status === "active" ? `Écrire à ${child.name}` : `${child.name} est en pause : réactivez son profil pour lui écrire`} title={child.status === "active" ? `Écrire à ${child.name}` : `${child.name} est en pause`}><ChatCircleDots size={20} weight="fill" /></button>
            <button type="button" className="child-edit-button" onClick={onEditChild} aria-label={`Modifier le profil de ${child.name}`} title="Modifier le profil"><PencilSimple size={19} weight="bold" /></button>
          </div>
        </section>

        <section className="parent-protection-summary" aria-labelledby="parent-protection-title">
          <div className="parent-protection-summary__heading">
            <span className="section-icon section-icon--violet"><ShieldCheck size={20} weight="fill" /></span>
            <div><small>État des protections</small><h2 id="parent-protection-title">Protections de {child.name}</h2></div>
            <strong className={child.status === "active" ? "is-safe" : "is-paused"}>{child.status === "active" ? "Actives" : "En pause"}</strong>
          </div>
          <div className="parent-protection-summary__items">
            <span><Shield size={18} weight="fill" /><strong>Contacts</strong><small>{selectedChildContacts.length} approuvé{selectedChildContacts.length > 1 ? "s" : ""}</small></span>
            <span><Clock size={18} weight="fill" /><strong>Mode calme</strong><small>{schedule.enabled ? `${formatScheduleTime(schedule.messages.start)}–${formatScheduleTime(schedule.messages.end)}` : "À configurer"}</small></span>
            <span><DeviceMobile size={18} weight="fill" /><strong>Médias</strong><small>{settings.media ? "Autorisés" : "Bloqués"}</small></span>
          </div>
          <button type="button" onClick={onEditSchedule}><Clock size={17} weight="fill" /> Ajuster les horaires</button>
        </section>
        </>}

        {child && <section className="parent-section parent-activity" aria-labelledby="activity-title">
          <div className="parent-section__title">
            <div><span className="section-icon section-icon--sun"><Bell size={19} weight="fill" /></span><div><h2 id="activity-title">Activité récente</h2><p>Un résumé qui respecte ses conversations.</p></div></div>
          </div>
          {(() => {
            // Donnée réelle : contacts bloqués pour cet enfant (aucun faux « signalement »).
            const blockedContacts = selectedChildBlockedContacts.length;
            return blockedContacts
              ? <div className="activity-row"><Prohibit size={19} weight="bold" /><span><strong>{blockedContacts} contact{blockedContacts > 1 ? "s" : ""} bloqué{blockedContacts > 1 ? "s" : ""}</strong><small>Débloquez à tout moment dans « Gestion › Contacts approuvés »</small></span></div>
              : <div className="activity-row"><CheckCircle size={19} weight="fill" /><span><strong>Aucun contact bloqué</strong><small>Tous ses contacts approuvés peuvent lui écrire</small></span></div>;
          })()}
          <div className="activity-row"><UsersThree size={19} weight="fill" /><span><strong>{selectedChildContacts.length} contact{selectedChildContacts.length > 1 ? "s" : ""} approuvé{selectedChildContacts.length > 1 ? "s" : ""}</strong><small>Relations autorisées pour {child.name}</small></span></div>
          <div className="privacy-note"><LockKey size={16} weight="fill" /> Le contenu des messages reste privé : vous voyez seulement ses contacts et leur état.</div>
        </section>}

        {child && <section className="parent-now" aria-labelledby="parent-now-title">
          <div className="parent-now__heading"><span>Que puis-je faire maintenant ?</span><h2 id="parent-now-title">Actions utiles</h2></div>
          <div className="parent-now__actions">
            <button type="button" onClick={child.status === "active" ? onMessageChild : onEditChild}>
              <span><ChatCircleDots size={21} weight="fill" /></span>
              <strong>{child.status === "active" ? `Écrire à ${child.name}` : `Réactiver ${child.name}`}</strong>
              <small>{child.status === "active" ? "Conversation familiale directe" : "Ouvrir les réglages du profil"}</small>
              <CaretRight size={17} weight="bold" />
            </button>
            {unreadMessages > 0 ? (
              <button type="button" onClick={onOpenMessages}>
                <span><Bell size={21} weight="fill" /></span>
                <strong>Lire {unreadMessages} nouveau{unreadMessages > 1 ? "x" : ""} message{unreadMessages > 1 ? "s" : ""}</strong>
                <small>Dans votre messagerie parentale</small>
                <CaretRight size={17} weight="bold" />
              </button>
            ) : (
              <button type="button" onClick={onOpenGames}>
                <span><GameController size={21} weight="fill" /></span>
                <strong>Jouer ensemble</strong>
                <small>Puissance 4, Morpion ou Bataille navale</small>
                <CaretRight size={17} weight="bold" />
              </button>
            )}
          </div>
        </section>}
        </>}

        {isHelp && <>
        <section className="parent-help-hero" aria-labelledby="parent-help-title">
          <span className="parent-help-hero__icon"><ShieldCheck size={30} weight="fill" /></span>
          <div>
            <small>Repères essentiels</small>
            <h2 id="parent-help-title">Accompagner votre famille simplement</h2>
            <p>Cette notice suit le parcours réel, du premier profil enfant aux contacts approuvés, sans afficher le contenu privé de ses conversations.</p>
          </div>
        </section>

        <section className="parent-help-section" aria-labelledby="parent-help-start-title">
          <div className="parent-help-section__heading">
            <span><UserCircle size={22} weight="fill" /></span>
            <div><small>Premiers pas</small><h2 id="parent-help-start-title">Du compte parent à l’espace enfant</h2></div>
          </div>
          <ol className="parent-help-steps">
            <li><span>1</span><div><strong>Créez votre compte parent</strong><p>L’inscription annonce immédiatement l’étape suivante : ajouter le profil de votre premier enfant.</p></div></li>
            <li><span>2</span><div><strong>Ajoutez le profil de votre enfant</strong><p>Choisissez son prénom, son âge, un pseudo privé de connexion et un mot de passe qu’il utilisera seul.</p></div></li>
            <li><span>3</span><div><strong>Gardez les deux identifiants distincts</strong><p>Le pseudo et le mot de passe servent à se connecter. Le code SC- sert uniquement à partager un contact ou un QR.</p></div></li>
            <li><span>4</span><div><strong>Passez à son espace quand vous êtes prêt</strong><p>Après la création, vous pouvez rester dans l’espace parent ou ouvrir directement la connexion de l’enfant avec son pseudo déjà rempli.</p></div></li>
          </ol>
          <div className="parent-help-callout"><LockKey size={18} weight="fill" /><p>Le mot de passe enfant n’est affiché qu’au moment de la création. Vous pourrez ensuite revoir son pseudo ou remplacer son mot de passe depuis « Gestion ».</p></div>
        </section>

        <section className="parent-help-section parent-help-section--contacts" aria-labelledby="parent-help-contacts-title">
          <div className="parent-help-section__heading">
            <span><UserPlus size={22} weight="fill" /></span>
            <div><small>Ajouter un ami</small><h2 id="parent-help-contacts-title">Deux familles valident la demande</h2></div>
          </div>
          <ol className="parent-help-steps">
            <li><span>1</span><div><strong>L’enfant saisit l’identifiant de contact de son ami</strong><p>Il utilise le code exact commençant par SC-. Il n’existe ni recherche publique ni ajout par numéro de téléphone.</p></div></li>
            <li><span>2</span><div><strong>Son parent reçoit la demande dans leur conversation</strong><p>Le bouton « Vérifier et envoyer la demande » ouvre « Demande pour [prénom] » avec le bon profil déjà verrouillé. Il reste seulement à confirmer l’envoi.</p></div></li>
            <li><span>3</span><div><strong>La demande apparaît dans « Envoyées »</strong><p>Elle reste visible avec la mention « En attente de l’autre famille » et ne demande plus d’action à votre famille.</p></div></li>
            <li><span>4</span><div><strong>L’autre famille la retrouve dans « À valider »</strong><p>Un parent ou coparent de l’enfant destinataire accepte ou refuse depuis son espace protégé.</p></div></li>
            <li><span>5</span><div><strong>Le contact devient disponible</strong><p>Après acceptation seulement, la relation et la conversation privée entre les deux enfants sont créées.</p></div></li>
          </ol>
          <div className="parent-help-callout"><LockKey size={18} weight="fill" /><p>Un identifiant personnel, invalide, déjà en attente, déjà approuvé ou appartenant à la même famille est refusé. Un enfant peut uniquement demander l’ajout d’un autre enfant. Les frères et sœurs n’ont besoin d’aucune demande : leur conversation privée est créée automatiquement avec chaque profil enfant, et vous ne voyez pas son contenu.</p></div>
          <button type="button" className="parent-help-action" onClick={onOpenMessages}><ChatCircleDots size={19} weight="fill" /> Ouvrir les conversations</button>
        </section>

        <div className="parent-help-grid">
          <section className="parent-help-section" aria-labelledby="parent-help-protection-title">
            <div className="parent-help-section__heading">
              <span><Shield size={22} weight="fill" /></span>
              <div><small>Protections</small><h2 id="parent-help-protection-title">Ce que vous gardez sous contrôle</h2></div>
            </div>
            <ul className="parent-help-list">
              <li><CheckCircle size={17} weight="fill" /><span><strong>Contacts approuvés</strong><small>Messages, appels et jeux restent limités aux relations autorisées.</small></span></li>
              <li><Prohibit size={17} weight="bold" /><span><strong>Bloquer un contact</strong><small>Votre enfant peut bloquer un ami depuis la conversation, et vous pouvez bloquer ou débloquer tout contact extérieur dans « Gestion ». La personne n’est pas prévenue et ne peut plus écrire, appeler ni jouer. La famille ne peut pas être bloquée.</small></span></li>
              <li><Clock size={17} weight="fill" /><span><strong>Horaires séparés</strong><small>Messages, appels audio et vidéo suivent les plages définies pour chaque enfant.</small></span></li>
              <li><PencilSimple size={17} weight="fill" /><span><strong>Partage de médias</strong><small>Photos et vidéos restent bloquées tant que vous ne les avez pas autorisées.</small></span></li>
            </ul>
            <button type="button" className="parent-help-action parent-help-action--secondary" onClick={() => onChangeSection("management")}><GearSix size={19} weight="fill" /> Vérifier les réglages</button>
          </section>

          <section className="parent-help-section" aria-labelledby="parent-help-sessions-title">
            <div className="parent-help-section__heading">
              <span><DeviceMobile size={22} weight="fill" /></span>
              <div><small>Connexions</small><h2 id="parent-help-sessions-title">Appareils et perte du téléphone</h2></div>
            </div>
            <ul className="parent-help-list">
              <li><DeviceMobile size={17} weight="fill" /><span><strong>Chaque appareil reste révocable</strong><small>Vous pouvez consulter les appareils, en retirer un ou déconnecter tous les autres.</small></span></li>
              <li><LockKey size={17} weight="fill" /><span><strong>Les mots de passe protègent les accès</strong><small>Changer le mot de passe parent révoque les autres sessions. Changer celui d’un enfant révoque toutes ses sessions.</small></span></li>
            </ul>
            <button type="button" className="parent-help-action parent-help-action--secondary" onClick={onOpenSessions}><DeviceMobile size={19} weight="fill" /> Gérer les appareils</button>
          </section>

          <section className="parent-help-section" aria-labelledby="parent-help-relatives-title">
            <div className="parent-help-section__heading">
              <span><UsersThree size={22} weight="fill" /></span>
              <div><small>Grands-parents et proches</small><h2 id="parent-help-relatives-title">Un accès personnel et limité</h2></div>
            </div>
            <ul className="parent-help-list">
              <li><CheckCircle size={17} weight="fill" /><span><strong>Vous choisissez les enfants concernés</strong><small>Le grand-parent, l’oncle ou la tante voit uniquement les enfants inclus dans son invitation.</small></span></li>
              <li><LockKey size={17} weight="fill" /><span><strong>Chaque proche possède son propre compte</strong><small>Son accès reste séparé du compte parent et peut réunir plusieurs familles qui l’ont invité.</small></span></li>
              <li><Shield size={17} weight="fill" /><span><strong>Il ne gère pas la famille</strong><small>Il peut parler et jouer selon vos autorisations, sans modifier les profils, contacts ou protections.</small></span></li>
              <li><ShieldCheck size={17} weight="fill" /><span><strong>Le contrôle d’âge reste ciblé</strong><small>Seule la relation « Autre proche » — sœur, frère, cousine, cousin ou personne de confiance — demande de confirmer 14 ans ou plus. Les grands-parents, oncles, tantes, parrains et marraines n’ont pas ce contrôle.</small></span></li>
            </ul>
            <button type="button" className="parent-help-action parent-help-action--secondary" onClick={() => onChangeSection("management")}><UsersThree size={19} weight="fill" /> Gérer les adultes</button>
          </section>
        </div>

        <section className="parent-help-section parent-help-section--privacy" aria-labelledby="parent-help-privacy-title">
          <div className="parent-help-section__heading">
            <span><LockKey size={22} weight="fill" /></span>
            <div><small>Vie privée et assistance</small><h2 id="parent-help-privacy-title">Des échanges privés, des recours accessibles</h2></div>
          </div>
          <p>Le tableau de bord présente les autorisations et l’activité générale, pas le contenu des conversations entre votre enfant et ses amis. Vous pouvez exporter les données ou exercer les droits de votre famille depuis « Gestion ».</p>
          <div className="parent-help-links">
            <a href="/confidentialite">Politique de confidentialité</a>
            <a href="/confidentialite-enfants">Version expliquée aux enfants</a>
          </div>
        </section>
        </>}

        {!isHome && !isHelp && <>
        <div className="parent-section-intro">
          <span><GearSix size={22} weight="fill" /></span>
          <div><strong>Tout gérer au même endroit</strong><small>Profils, contacts, sécurité et compte parent.</small></div>
        </div>

        <ChildProfilesPanel children={children} activeChildId={child?.id} onSelectChild={onSelectChild} onAddChild={onAddChild} />

        {child && (
          <button type="button" className="child-login-access-card" onClick={onEditChild} aria-label={`Revoir les accès de connexion de ${child.name}`}>
            <span className="child-login-access-card__icon"><LockKey size={21} weight="fill" /></span>
            <span className="child-login-access-card__copy"><small>Connexion enfant</small><strong>{child.name} peut se connecter</strong><span>Pseudo privé : @{child.username}</span></span>
            <span className="child-login-access-card__action">Revoir ses accès <CaretRight size={16} weight="bold" /></span>
          </button>
        )}

        {!child && (
          <section className="empty-family-card" aria-labelledby="empty-family-management-title">
            <span><UserPlus size={34} weight="fill" /></span>
            <div><span>Première étape</span><h2 id="empty-family-management-title">Ajoutez votre premier enfant</h2><p>Créez un pseudo et un mot de passe privés, adaptés aux 6–13 ans. Aucun numéro de téléphone ne sera demandé.</p></div>
            <button className="primary-button" type="button" onClick={onAddChild}><Plus size={18} weight="bold" /> Créer un profil enfant</button>
          </section>
        )}

        <div className="parent-management-grid">
          <div className="parent-management-column">
            <section className="parent-section" aria-labelledby="requests-title">
              <div className="parent-section__title">
                <div><span className="section-icon section-icon--mint"><UserPlus size={19} weight="fill" /></span><div><h2 id="requests-title">Demandes d’amis</h2><p>Validez les demandes reçues et suivez celles déjà envoyées.</p></div></div>
                {incomingRequests.length > 0 && <span className="status-pill">{incomingRequests.length}</span>}
              </div>
              {contactRequestError && <div className="request-sync-error" role="alert"><Shield size={17} weight="fill" /><span>{contactRequestError}</span><button type="button" onClick={onRetryContactRequests}>Réessayer</button></div>}
              <div className="request-groups">
                <section className="request-group request-group--incoming" aria-labelledby="requests-incoming-title">
                  <div className="request-group__heading">
                    <div><strong id="requests-incoming-title">À valider</strong><small>Une réponse de votre famille est nécessaire.</small></div>
                    <span>{incomingRequests.length}</span>
                  </div>
                  {incomingRequests.length > 0
                    ? <div className="request-group__list">{incomingRequests.map(renderContactRequest)}</div>
                    : <div className="request-group__empty"><CheckCircle size={17} weight="fill" /> Aucune demande à valider</div>}
                </section>

                <section className="request-group request-group--outgoing" aria-labelledby="requests-outgoing-title">
                  <div className="request-group__heading">
                    <div><strong id="requests-outgoing-title">Envoyées</strong><small>Le parent de l’ami doit encore accepter.</small></div>
                    <span>{outgoingRequests.length}</span>
                  </div>
                  {outgoingRequests.length > 0
                    ? <div className="request-group__list">{outgoingRequests.map(renderContactRequest)}</div>
                    : <div className="request-group__empty"><Clock size={17} weight="fill" /> Aucune demande envoyée en attente</div>}
                </section>
              </div>
            </section>

            {contactRelationships.length > 0 && <ApprovedContactsSection contactRelationships={contactRelationships} currentAccountId={currentAccountId} onToggleContactBlock={onToggleContactBlock} />}

            {child && <section className="parent-section" aria-labelledby="safety-title">
              <div className="parent-section__title">
                <div><span className="section-icon section-icon--violet"><ShieldCheck size={19} weight="fill" /></span><div><h2 id="safety-title">Protections de {child.name}</h2><p>L’essentiel d’abord, les réglages fins à la demande.</p></div></div>
              </div>

              <div className="parent-safety-status-grid" aria-label={`État des protections de ${child.name}`}>
                <span><Clock size={18} weight="fill" /><strong>Mode calme</strong><small>{schedule.enabled ? "Planifié" : "Non planifié"}</small></span>
                <span><PencilSimple size={18} weight="fill" /><strong>Médias</strong><small>{settings.media ? "Autorisés" : "Bloqués"}</small></span>
                <span><Bell size={18} weight="fill" /><strong>Alertes</strong><small>{notificationsEnabled ? "Disponibles" : "Indisponibles"}</small></span>
              </div>

              <button className="parent-schedule-detail-entry" type="button" onClick={onEditSchedule} aria-label={`Ouvrir les horaires détaillés de ${child.name}`}>
                <span className="setting-icon"><Clock size={20} weight="fill" /></span>
                <span><strong>Horaires des messages et appels</strong><small>{scheduleDetail} · audio et vidéo réglables séparément</small></span>
                <CaretRight size={17} weight="bold" aria-hidden="true" />
              </button>

              <details className="parent-settings-disclosure">
                <summary>
                  <span><GearSix size={18} weight="fill" /></span>
                  <span><strong>Autres réglages</strong><small>Médias et notifications de {child.name}</small></span>
                  <CaretRight size={17} weight="bold" aria-hidden="true" />
                </summary>
                <div className="settings-list">
                  <SafetyToggle icon={PencilSimple} title="Photos, images et vidéos" detail="Autoriser l’envoi entre contacts approuvés" checked={settings.media} onChange={() => onToggleSetting("media")} />
                  {notificationsEnabled && <ChildNotificationConsentSetting child={child} />}
                </div>
              </details>
            </section>}
          </div>

          <div className="parent-management-column">
            <button type="button" className="family-parents-entry" onClick={onOpenFamilyParents}>
              <span><UsersThree size={23} weight="fill" /></span>
              <span><strong>Adultes de la famille</strong><small>{family?.role === "primary" ? "Gérez les co-parents et les proches autorisés." : "Consultez les accès adultes de la famille."}</small></span>
              <span className="family-parents-count">{(family?.members?.length ?? 1) + (family?.trustedAdults?.length ?? 0)}{family?.pendingInvitations?.length ? <small>+{family.pendingInvitations.length}</small> : null}</span>
              <CaretRight size={18} weight="bold" aria-hidden="true" />
            </button>

            <button type="button" className="family-ids-entry" onClick={onOpenContactIds}>
              <span><IdentificationCard size={23} weight="fill" /></span>
              <span><strong>Identifiants de contact</strong><small>Un numéro unique et non réutilisable par membre.</small></span>
              <span className="family-ids-count">{children.length + (family?.members?.length ?? 1)}</span>
              <CaretRight size={18} weight="bold" aria-hidden="true" />
            </button>

            <section className="parent-account-app-panel" aria-labelledby="parent-account-app-title">
              <div className="parent-account-app-panel__title">
                <span><DeviceMobile size={20} weight="fill" /></span>
                <div><h2 id="parent-account-app-title">Compte et application</h2><p>Connexion, droits et installation de Secret Clubhouse.</p></div>
              </div>

              <button type="button" className="parent-password-entry" onClick={onOpenPassword}>
                <span><LockKey size={22} weight="fill" /></span>
                <span><strong>Mot de passe parent</strong><small>Modifier vos informations de connexion.</small></span>
                <CaretRight size={18} weight="bold" aria-hidden="true" />
              </button>

              <button type="button" className="parent-sessions-entry" onClick={onOpenSessions}>
                <span><DeviceMobile size={22} weight="fill" /></span>
                <span><strong>Appareils connectés</strong><small>Consulter ou révoquer les sessions actives.</small></span>
                <CaretRight size={18} weight="bold" aria-hidden="true" />
              </button>

              <button type="button" className="parent-data-rights-entry" onClick={onOpenDataRights}>
                <span><ShieldCheck size={22} weight="fill" /></span>
                <span><strong>Données et droits RGPD</strong><small>Exporter, corriger, limiter, s’opposer ou supprimer.</small></span>
                <CaretRight size={18} weight="bold" aria-hidden="true" />
              </button>

              <PushNotificationButton features={features} />

              {!Capacitor.isNativePlatform() && (
                <a className="parent-apk-entry" href="/downloads/Secret-Clubhouse.apk" download="Secret-Clubhouse.apk">
                  <span><DownloadSimple size={23} weight="bold" /></span>
                  <span><strong>Installer sur Android</strong><small>Version {mobileAppVersion} · application Android</small></span>
                  <span className="parent-apk-badge">APK</span>
                  <CaretRight size={18} weight="bold" aria-hidden="true" />
                </a>
              )}
            </section>
          </div>
        </div>
        </>}
      </div>
      <ParentModeNavigation
        active={activeSection}
        unreadMessages={unreadMessages}
        onHome={() => onChangeSection("home")}
        onManagement={() => onChangeSection("management")}
        onConversations={onOpenMessages}
        onHelp={() => onChangeSection("help")}
      />
    </section>
  );
}

export function toUsername(value) {
  return normalizeChildUsername(value);
}

export function ChildAccountModal({ child, canDelete = true, onClose, onSave, onDelete, onSwitchToChild }) {
  const isEditing = Boolean(child);
  const [name, setName] = useState(child?.name ?? "");
  const [age, setAge] = useState(child?.age ?? 8);
  const [username, setUsername] = useState(child?.username ?? "");
  const [usernameEdited, setUsernameEdited] = useState(isEditing);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [createdAccount, setCreatedAccount] = useState(null);
  const [showCreatedPassword, setShowCreatedPassword] = useState(false);
  const [copiedCredential, setCopiedCredential] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [color, setColor] = useState(child?.color ?? "mint");
  const [isActive, setIsActive] = useState(child?.status !== "paused");
  const [error, setError] = useState("");
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const avatarColors = ["mint", "violet", "sun", "coral"];

  const updateName = (value) => {
    setName(value.slice(0, 24));
    if (!usernameEdited) setUsername(toUsername(value));
    setError("");
  };

  const submitChild = async (event) => {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanUsername = toUsername(username);
    const numericAge = Number(age);
    if (cleanName.length < 2 || cleanUsername.length < 3 || numericAge < 6 || numericAge > 13) {
      setError("Vérifiez le prénom, l’âge et l’identifiant.");
      return;
    }
    if ((!isEditing && password.length < 6) || (isEditing && password.length > 0 && password.length < 6)) {
      setError("Le mot de passe enfant doit contenir au moins 6 caractères.");
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      const savedChild = await onSave({
        ...child,
        name: cleanName,
        age: numericAge,
        username: cleanUsername,
        password: password || child?.password,
        image: child?.image ?? null,
        color,
        status: isActive ? "active" : "paused",
      });
      if (isEditing) {
        onClose();
        return;
      }
      setCreatedAccount({
        ...savedChild,
        name: savedChild?.name ?? cleanName,
        username: savedChild?.username ?? cleanUsername,
        password,
        color: savedChild?.color ?? color,
      });
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const copyCredential = async (value, credential) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCredential(credential);
      setError("");
    } catch {
      setError("La copie automatique est indisponible. Maintenez le texte appuyé pour le copier.");
    }
  };

  const deleteChildAccount = async () => {
    if (deleteConfirmation !== "SUPPRIMER") {
      setError("Tapez SUPPRIMER pour confirmer la suppression définitive.");
      return;
    }
    setIsDeleting(true);
    setError("");
    try {
      await onDelete(child.id);
    } catch (deleteError) {
      setError(deleteError.message);
      setIsDeleting(false);
    }
  };

  if (createdAccount) {
    return (
      <div className="modal-backdrop" role="presentation">
        <section className="child-account-modal child-account-success" role="dialog" aria-modal="true" aria-labelledby="child-account-success-title">
          <div className="child-account-success__heading">
            <Avatar person={createdAccount} size="child-form" />
            <div><span>Compte enfant créé</span><h2 id="child-account-success-title">Le compte de {createdAccount.name} est prêt !</h2><p>Voici ce qu’il faut lui donner pour se connecter.</p></div>
          </div>

          <section className="child-account-success__section" aria-labelledby="child-login-credentials-title">
            <div className="child-account-success__section-title"><LockKey size={19} weight="fill" /><strong id="child-login-credentials-title">Pour se connecter</strong></div>
            <div className="child-credential-row">
              <span><small>Pseudo privé</small><code>@{createdAccount.username}</code></span>
              <button type="button" onClick={() => copyCredential(createdAccount.username, "username")} aria-label={`Copier le pseudo de ${createdAccount.name}`}>{copiedCredential === "username" ? <CheckCircle size={17} weight="fill" /> : <Copy size={17} weight="bold" />}{copiedCredential === "username" ? "Copié" : "Copier"}</button>
            </div>
            <div className="child-credential-row">
              <span><small>Mot de passe</small><code>{showCreatedPassword ? createdAccount.password : "••••••••"}</code></span>
              <div className="child-credential-row__actions">
                <button type="button" onClick={() => setShowCreatedPassword((current) => !current)} aria-label={showCreatedPassword ? "Masquer le mot de passe enfant" : "Afficher le mot de passe enfant"}>{showCreatedPassword ? <EyeSlash size={17} weight="bold" /> : <Eye size={17} weight="bold" />}<span>{showCreatedPassword ? "Masquer" : "Afficher"}</span></button>
                <button type="button" onClick={() => copyCredential(createdAccount.password, "password")} aria-label={`Copier le mot de passe de ${createdAccount.name}`}>{copiedCredential === "password" ? <CheckCircle size={17} weight="fill" /> : <Copy size={17} weight="bold" />}<span>{copiedCredential === "password" ? "Copié" : "Copier"}</span></button>
              </div>
            </div>
            <p className="child-account-success__privacy"><ShieldCheck size={16} weight="fill" /> Le mot de passe ne sera plus affiché après la fermeture de cet écran.</p>
          </section>

          <section className="child-account-success__section child-account-success__section--contact" aria-labelledby="child-contact-credentials-title">
            <div className="child-account-success__section-title"><IdentificationCard size={19} weight="fill" /><strong id="child-contact-credentials-title">Pour ajouter des amis</strong></div>
            <div className="child-credential-row">
              <span><small>Code de contact</small><code>{createdAccount.contactId}</code></span>
              <button type="button" onClick={() => copyCredential(createdAccount.contactId, "contact")} aria-label={`Copier le code de contact de ${createdAccount.name}`}>{copiedCredential === "contact" ? <CheckCircle size={17} weight="fill" /> : <Copy size={17} weight="bold" />}{copiedCredential === "contact" ? "Copié" : "Copier"}</button>
            </div>
            <p className="child-account-success__warning"><LockKey size={16} weight="fill" /> Ce code ne permet pas de se connecter.</p>
          </section>

          {error && <p className="child-form-error" role="alert">{error}</p>}
          <div className="child-account-success__next"><strong>Que voulez-vous faire maintenant ?</strong><small>Vous pourrez retrouver le pseudo et changer le mot de passe depuis « Mes enfants ».</small></div>
          <div className="child-account-success__actions">
            <button type="button" onClick={onClose}><ShieldCheck size={18} weight="fill" /> Continuer dans mon espace parent</button>
            <button type="button" onClick={() => onSwitchToChild?.(createdAccount)}><UserCircle size={18} weight="fill" /> Passer à l’espace de {createdAccount.name}</button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form className="child-account-modal" onSubmit={submitChild} onMouseDown={(event) => event.stopPropagation()} aria-labelledby="child-modal-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer"><X size={21} weight="bold" /></button>
        <div className="child-modal-heading">
          <Avatar person={{ name: name || "?", image: child?.image ?? null, color }} size="child-form" />
          <div><span>Compte sans numéro de téléphone</span><h2 id="child-modal-title">{isEditing ? `Modifier ${child.name}` : "Créer un compte enfant"}</h2></div>
        </div>

        <div className="child-form-grid">
          <label className="form-field"><span>Prénom</span><input value={name} onChange={(event) => updateName(event.target.value)} placeholder="Ex. Jules" autoFocus /></label>
          <label className="form-field"><span>Âge</span><select value={age} onChange={(event) => setAge(event.target.value)}>{Array.from({ length: 8 }, (_, index) => index + 6).map((value) => <option key={value} value={value}>{value} ans</option>)}</select></label>
          <label className="form-field form-field--full"><span>Pseudo privé de connexion</span><div className="username-field"><span>@</span><input value={username} onChange={(event) => { setUsername(event.target.value); setUsernameEdited(true); setError(""); }} maxLength={childUsernameMaxLength} autoComplete="off" autoCapitalize="none" spellCheck="false" placeholder="jules.club" /></div><small>Votre enfant l’utilise avec son mot de passe pour se connecter. Il n’apparaît jamais dans son QR et ne sert pas à ajouter un contact.</small></label>
          <label className="form-field form-field--full"><span>{isEditing ? "Nouveau mot de passe enfant" : "Mot de passe enfant"}</span><div className="child-password-field"><input type={showPassword ? "text" : "password"} value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} autoComplete="new-password" placeholder={isEditing ? "Laisser vide pour ne pas le changer" : "6 caractères minimum"} /><button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Masquer le mot de passe enfant" : "Afficher le mot de passe enfant"}>{showPassword ? "Masquer" : "Afficher"}</button></div><small>{isEditing ? "Tout nouveau mot de passe déconnecte immédiatement l’enfant de tous ses appareils." : "Transmettez-le uniquement à votre enfant."}</small></label>
        </div>

        {!child?.image && (
          <fieldset className="avatar-colors"><legend>Couleur de l’avatar</legend><div>{avatarColors.map((item) => <button key={item} type="button" className={`avatar-color avatar-color--${item} ${color === item ? "is-selected" : ""}`} onClick={() => setColor(item)} aria-label={`Couleur ${item}`} aria-pressed={color === item}><span>{(name || "?").slice(0, 1).toUpperCase()}</span></button>)}</div></fieldset>
        )}

        {isEditing && (
          <button className="account-status-setting" type="button" role="switch" aria-checked={isActive} onClick={() => setIsActive((current) => !current)}>
            <span><strong>Compte actif</strong><small>{isActive ? "L’enfant peut utiliser son espace." : "Le profil affichera un écran de pause."}</small></span>
            <span className={`toggle ${isActive ? "is-on" : ""}`} aria-hidden="true"><span /></span>
          </button>
        )}

        {isEditing && canDelete && !isConfirmingDelete && (
          <button className="delete-child-trigger" type="button" onClick={() => { setIsConfirmingDelete(true); setError(""); }}><Trash size={17} weight="bold" /> Supprimer ce compte enfant</button>
        )}

        {isEditing && canDelete && isConfirmingDelete && (
          <section className="delete-child-confirmation" aria-labelledby="delete-child-title">
            <div><Trash size={20} weight="fill" /><span><strong id="delete-child-title">Supprimer définitivement {child.name} ?</strong><small>Son compte, ses contacts et toutes ses conversations seront supprimés. Cette action est irréversible.</small></span></div>
            <label htmlFor="delete-child-confirmation"><span>Tapez <strong>SUPPRIMER</strong> pour confirmer</span><input id="delete-child-confirmation" value={deleteConfirmation} onChange={(event) => { setDeleteConfirmation(event.target.value.toUpperCase()); setError(""); }} autoComplete="off" disabled={isDeleting} /></label>
            <div><button type="button" onClick={() => { setIsConfirmingDelete(false); setDeleteConfirmation(""); setError(""); }} disabled={isDeleting}>Garder le compte</button><button type="button" onClick={deleteChildAccount} disabled={deleteConfirmation !== "SUPPRIMER" || isDeleting}>{isDeleting ? "Suppression…" : "Supprimer définitivement"}</button></div>
          </section>
        )}

        {error && <p className="child-form-error" role="alert">{error}</p>}
        <div className="child-modal-actions">
          <button type="button" className="decline-button" onClick={onClose}>Annuler</button>
          <button type="submit" className="primary-button" disabled={isDeleting || isSaving}><CheckCircle size={18} weight="fill" /> {isSaving ? "Enregistrement…" : isEditing ? "Enregistrer" : "Créer le compte"}</button>
        </div>
      </form>
    </div>
  );
}

export function ContactIdsModal({ parent, family, children, onClose }) {
  const [copiedMemberId, setCopiedMemberId] = useState(null);
  const parents = family?.members?.length ? family.members : [{ id: parent.id ?? "parent", name: parent.name, contactId: parent.contactId, role: "primary" }];
  const members = [
    ...parents.map((member) => ({ ...member, roleLabel: member.role === "primary" ? "Parent principal" : "Co-parent", isParent: true })),
    ...children.map((child) => ({ ...child, roleLabel: `Compte enfant · ${child.age} ans` })),
  ];

  const copyMemberId = async (member) => {
    await copyContactId(member.contactId);
    setCopiedMemberId(member.id);
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="contact-ids-modal" role="dialog" aria-modal="true" aria-labelledby="contact-ids-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer"><X size={21} weight="bold" /></button>
        <div className="contact-ids-heading"><span><IdentificationCard size={28} weight="fill" /></span><div><small>{family?.name ?? `Famille de ${parent.name}`}</small><h2 id="contact-ids-title">Identifiants de contact</h2><p>Un numéro opaque et unique pour chaque membre.</p></div></div>
        <div className="contact-id-safety"><ShieldCheck size={18} weight="fill" /><span>Seul ce numéro exact cible un compte. Le pseudo n’est jamais utilisé pour démarrer une discussion.</span></div>
        <div className="contact-member-list">
          {members.map((member) => (
            <article className="contact-member-card" key={member.id}>
              {member.isParent ? <span className="contact-parent-avatar"><UserCircle size={29} weight="fill" /></span> : <Avatar person={member} size="child-tab" />}
              <div className="contact-member-copy"><strong>{member.name}</strong><small>{member.roleLabel}</small><span>ID {member.contactId}</span></div>
              <button type="button" className={copiedMemberId === member.id ? "is-copied" : ""} onClick={() => copyMemberId(member)} aria-label={`Copier l’identifiant de ${member.name}`}>{copiedMemberId === member.id ? <CheckCircle size={18} weight="fill" /> : <Copy size={18} weight="bold" />}<span>{copiedMemberId === member.id ? "Copié" : "Copier"}</span></button>
            </article>
          ))}
        </div>
        <button className="primary-button contact-ids-close" type="button" onClick={onClose}>Terminer</button>
      </section>
    </div>
  );
}

export function ScheduleModal({ childName, schedule, onClose, onSave }) {
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({
    ...schedule,
    messages: { ...schedule.messages },
    calls: { ...schedule.calls },
    video: { ...schedule.video },
    autoReply: { ...defaultCommunicationSchedule.autoReply, ...schedule.autoReply },
  });
  const channels = [
    { key: "messages", title: "Messages", detail: "Envoi et notifications", Icon: ChatCircleDots },
    { key: "calls", title: "Appels audio", detail: "Appels entre amis approuvés", Icon: Phone },
    { key: "video", title: "Appels visio", detail: "Caméra avec contacts approuvés", Icon: VideoCamera },
  ];
  const scheduleTimeZone = schedule.timeZone || "Europe/Paris";
  const scheduleTimeZoneLabel = scheduleTimeZone === "Europe/Paris"
    ? "l’heure de Paris"
    : `le fuseau ${scheduleTimeZone}`;

  const updateChannel = (key, values) => {
    setDraft((current) => ({ ...current, [key]: { ...current[key], ...values } }));
  };

  const copyMessageHours = () => {
    setDraft((current) => ({
      ...current,
      calls: { ...current.calls, start: current.messages.start, end: current.messages.end },
      video: { ...current.video, start: current.messages.start, end: current.messages.end },
    }));
  };

  const saveSchedule = async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const scheduleWithCurrentTimes = ["messages", "calls", "video"].reduce(
      (current, key) => ({
        ...current,
        [key]: {
          ...current[key],
          start: formData.get(`${key}-start`) || current[key].start,
          end: formData.get(`${key}-end`) || current[key].end,
        },
      }),
      draft,
    );
    try {
      await onSave(scheduleWithCurrentTimes);
    } catch (saveError) {
      setError(saveError.message);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <form className="schedule-modal" onSubmit={saveSchedule} onMouseDown={(event) => event.stopPropagation()} aria-labelledby="schedule-title">
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer"><X size={21} weight="bold" /></button>
        <div className="schedule-modal__heading"><span><Clock size={27} weight="fill" /></span><div><small>Règles de {childName}</small><h2 id="schedule-title">Horaires autorisés</h2><p>Définissez quand les échanges sont disponibles.</p></div></div>

        <button className="schedule-master" type="button" role="switch" aria-checked={draft.enabled} onClick={() => setDraft((current) => ({ ...current, enabled: !current.enabled }))}>
          <span><strong>Planification active</strong><small>Les règles s’appliquent tous les jours.</small></span>
          <span className={`toggle ${draft.enabled ? "is-on" : ""}`} aria-hidden="true"><span /></span>
        </button>

        <div className={`schedule-channels ${draft.enabled ? "" : "is-disabled"}`}>
          {channels.map(({ key, title, detail, Icon }) => (
            <section className="schedule-channel" key={key} aria-label={title}>
              <div className="schedule-channel__heading">
                <span className="schedule-channel__icon"><Icon size={19} weight="fill" /></span>
                <span className="schedule-channel__copy"><strong>{title}</strong><small>{detail}</small></span>
                <button type="button" className="schedule-channel__switch" role="switch" aria-checked={draft[key].enabled} aria-label={`${title} autorisés`} onClick={() => updateChannel(key, { enabled: !draft[key].enabled })} disabled={!draft.enabled}>
                  <span className={`toggle ${draft[key].enabled ? "is-on" : ""}`} aria-hidden="true"><span /></span>
                </button>
              </div>
              <div className="time-range">
                <label><span>À partir de</span><input type="time" name={`${key}-start`} aria-label={`Début ${title}`} value={draft[key].start} onChange={(event) => updateChannel(key, { start: event.target.value })} disabled={!draft.enabled || !draft[key].enabled} /></label>
                <span className="time-range__arrow">→</span>
                <label><span>Jusqu’à</span><input type="time" name={`${key}-end`} aria-label={`Fin ${title}`} value={draft[key].end} onChange={(event) => updateChannel(key, { end: event.target.value })} disabled={!draft.enabled || !draft[key].enabled} /></label>
              </div>
            </section>
          ))}
        </div>

        <section className={`auto-reply-setting ${draft.enabled ? "" : "is-disabled"}`} aria-label="Réponse automatique hors horaires">
          <div className="auto-reply-setting__heading">
            <span className="schedule-channel__icon"><ChatCircleDots size={19} weight="fill" /></span>
            <span className="schedule-channel__copy"><strong>Réponse automatique</strong><small>Messages et appels refusés pendant le mode calme</small></span>
            <button type="button" className="schedule-channel__switch" role="switch" aria-checked={draft.autoReply.enabled} aria-label="Réponse automatique hors horaires" onClick={() => setDraft((current) => ({ ...current, autoReply: { ...current.autoReply, enabled: !current.autoReply.enabled } }))} disabled={!draft.enabled}>
              <span className={`toggle ${draft.autoReply.enabled ? "is-on" : ""}`} aria-hidden="true"><span /></span>
            </button>
          </div>
          <label className="auto-reply-message"><span>Message envoyé</span><textarea value={draft.autoReply.message} onChange={(event) => setDraft((current) => ({ ...current, autoReply: { ...current.autoReply, message: event.target.value.slice(0, 240) } }))} maxLength={240} rows={3} aria-label="Message automatique" disabled={!draft.enabled || !draft.autoReply.enabled} /><small>{draft.autoReply.message.length}/240</small></label>
          <div className="auto-reply-preview"><span>Automatique</span><p>{draft.autoReply.message || "Aucun message renseigné."}</p></div>
        </section>

        <button className="copy-hours-button" type="button" onClick={copyMessageHours} disabled={!draft.enabled}><Clock size={16} weight="bold" /> Utiliser l’horaire des messages pour tout</button>
        <div className="schedule-note"><Clock size={17} weight="fill" /><span>Ces horaires suivent {scheduleTimeZoneLabel}, même si le téléphone voyage.</span></div>
        <div className="schedule-note"><ShieldCheck size={17} weight="fill" /><span>En dehors de ces horaires, les messages et les appels audio ou visio sont refusés. L’expéditeur reçoit cette réponse automatique, au plus une fois par heure pour les messages.</span></div>
        {error && <p className="child-form-error" role="alert">{error}</p>}
        <div className="child-modal-actions"><button type="button" className="decline-button" onClick={onClose}>Annuler</button><button type="submit" className="primary-button"><CheckCircle size={18} weight="fill" /> Enregistrer</button></div>
      </form>
    </div>
  );
}
