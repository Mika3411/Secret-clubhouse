import { lazy, Suspense, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { CheckCircle } from "@phosphor-icons/react/CheckCircle";
import { Copy } from "@phosphor-icons/react/Copy";
import { IdentificationCard } from "@phosphor-icons/react/IdentificationCard";
import { PaperPlaneTilt } from "@phosphor-icons/react/PaperPlaneTilt";
import { QrCode } from "@phosphor-icons/react/QrCode";
import { ShieldCheck } from "@phosphor-icons/react/ShieldCheck";
import { UserPlus } from "@phosphor-icons/react/UserPlus";
import { X } from "@phosphor-icons/react/X";
import { copyContactId } from "./AuthenticatedShared";
import { createContactQrUrl } from "../public-app-url";
import "../styles/qr-modal.css";

const QrCodeGraphic = lazy(() => import("./QrCodeGraphic").then((module) => ({ default: module.QrCodeGraphic })));

export function QrModal({ child, onClose, onRequestAdd }) {
  const [idCopied, setIdCopied] = useState(false);
  const [mode, setMode] = useState("add");
  const [contactId, setContactId] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sentContactId, setSentContactId] = useState("");
  const contactUrl = createContactQrUrl({
    contactId: child.contactId,
    publicAppUrl: import.meta.env?.VITE_PUBLIC_APP_URL,
    browserOrigin: window.location.origin,
    native: Capacitor.isNativePlatform(),
  });

  const copyId = async () => {
    await copyContactId(child.contactId);
    setIdCopied(true);
  };

  const askParent = async (event) => {
    event.preventDefault();
    if (isSending) return;
    const normalizedId = contactId.trim().toUpperCase();
    if (!/^SC-\d{3}-\d{3}-\d{3}$/.test(normalizedId)) {
      setError("Saisis un identifiant au format SC-123-456-789.");
      return;
    }
    if (normalizedId === child.contactId) {
      setError("Choisis l’identifiant d’un autre enfant.");
      return;
    }
    setIsSending(true);
    setError("");
    try {
      const result = await onRequestAdd(normalizedId);
      if (result?.sentCount) setSentContactId(normalizedId);
    } catch (requestError) {
      setError(requestError instanceof Error && requestError.message ? requestError.message : "La demande n’a pas pu être envoyée. Réessaie dans un instant.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="qr-modal" role="dialog" aria-modal="true" aria-labelledby="qr-title" onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Fermer"><X size={21} weight="bold" /></button>
        <div className="qr-modal-tabs" role="tablist" aria-label="Ajouter un ami">
          <button type="button" role="tab" aria-selected={mode === "add"} className={mode === "add" ? "is-active" : ""} onClick={() => setMode("add")}><UserPlus size={17} weight="bold" /> Ajouter</button>
          <button type="button" role="tab" aria-selected={mode === "share"} className={mode === "share" ? "is-active" : ""} onClick={() => setMode("share")}><QrCode size={17} weight="bold" /> Mon QR</button>
        </div>
        {mode === "add" && sentContactId ? <>
          <span className="add-friend-modal-icon"><CheckCircle size={31} weight="fill" /></span>
          <h2 id="qr-title">Demande envoyée</h2>
          <p>Ton parent a reçu ta demande pour {sentContactId} dans votre conversation. Il pourra la confirmer depuis son espace.</p>
          <button className="primary-button" type="button" onClick={onClose}>J’ai compris</button>
        </> : mode === "add" ? <>
          <span className="add-friend-modal-icon"><UserPlus size={31} weight="fill" /></span>
          <h2 id="qr-title">Ajouter un ami</h2>
          <p>Saisis l’identifiant affiché sur son QR code. Ta demande sera envoyée à ton parent dans votre conversation.</p>
          <form className="child-add-friend-form" onSubmit={askParent}>
            <label htmlFor="friend-contact-id">Identifiant de ton ami</label>
            <input id="friend-contact-id" value={contactId} onChange={(event) => { setContactId(event.target.value.toUpperCase().slice(0, 14)); setError(""); }} placeholder="SC-123-456-789" autoComplete="off" autoFocus />
            {error && <p className="child-add-friend-error" role="alert">{error}</p>}
            <div className="friend-approval-flow" aria-label="Les deux validations nécessaires">
              <div className="friend-approval-flow__title"><ShieldCheck size={18} weight="fill" /><strong>Deux validations avant d’être amis</strong></div>
              <ol>
                <li>
                  <span>1</span>
                  <div><strong>Ton parent confirme l’envoi</strong><small>Il reçoit ta demande dans votre conversation.</small></div>
                </li>
                <li>
                  <span>2</span>
                  <div><strong>Le parent de ton ami accepte</strong><small>Ton ami apparaîtra seulement après.</small></div>
                </li>
              </ol>
            </div>
            <button className="primary-button" type="submit" disabled={isSending}><PaperPlaneTilt size={18} weight="fill" /> {isSending ? "Envoi…" : "Demander à un parent"}</button>
          </form>
        </> : <>
          {contactUrl ? (
            <div className="real-contact-qr" aria-label={`QR code de contact de ${child.name}`}>
              <Suspense fallback={<span className="session-restoring__spinner" role="status" aria-label="Création du QR code" />}>
                <QrCodeGraphic value={contactUrl} childName={child.name} contactId={child.contactId} />
              </Suspense>
            </div>
          ) : <p className="child-add-friend-error" role="alert">Le QR code est temporairement indisponible.</p>}
          <h2 id="qr-title">Identifiant de {child.name}</h2>
          <p>Présente ce QR code ou cet identifiant avec l’aide de ton parent.</p>
          <button type="button" className={`qr-contact-id ${idCopied ? "is-copied" : ""}`} onClick={copyId}><IdentificationCard size={18} weight="fill" /><span>{idCopied ? "Identifiant copié !" : child.contactId}</span>{idCopied ? <CheckCircle size={18} weight="fill" /> : <Copy size={17} weight="bold" />}</button>
          <div className="approval-steps">
            <span><CheckCircle size={17} weight="fill" /> L’identifiant cible un seul compte</span>
            <span><ShieldCheck size={17} weight="fill" /> Le parent approuve la demande</span>
          </div>
          <button className="primary-button" type="button" onClick={onClose}>J’ai compris</button>
        </>}
      </section>
    </div>
  );
}
