"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { retryPendingState } from "@/lib/api/state";
import { useAuth } from "@/context/AuthContext";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";

type Notice = { id: string; message: string; error?: boolean; durationMs?: number; expiresAt?: number; action?: { label: string; run: () => Promise<unknown> } };
type ConfirmationOptions = { title?: string; confirmLabel?: string; cancelLabel?: string; holdToConfirm?: boolean };
type Confirmation = ConfirmationOptions & { message: string; resolve: (value: boolean) => void };
export function notify(message: string, options: Omit<Notice, "id" | "message" | "expiresAt"> = {}) {
  window.dispatchEvent(new CustomEvent("studyflow-notice", { detail: { id: crypto.randomUUID(), message, ...options } }));
}
export function confirmAction(message: string, options: ConfirmationOptions = {}): Promise<boolean> {
  return new Promise((resolve) => window.dispatchEvent(new CustomEvent("studyflow-confirm", { detail: { message, resolve, ...options } })));
}

function HoldConfirmButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [holding, setHolding] = useState(false);
  const timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdMs = 1200;

  const cancelHold = useCallback(() => {
    if (timeout.current !== null) clearTimeout(timeout.current);
    timeout.current = null;
    setHolding(false);
  }, []);

  useEffect(() => {
    window.addEventListener("blur", cancelHold);
    return () => {
      window.removeEventListener("blur", cancelHold);
      if (timeout.current !== null) clearTimeout(timeout.current);
    };
  }, [cancelHold]);

  return <button type="button" className="quiet-action quiet-danger hold-confirm"
    data-holding={holding} style={{ "--hold-duration": `${holdMs}ms` } as React.CSSProperties}
    aria-label={label} aria-describedby="hold-confirm-help"
    onPointerDown={(event) => {
      if (event.button !== 0 || !event.isPrimary || timeout.current !== null) return;
      setHolding(true);
      timeout.current = setTimeout(() => { timeout.current = null; onConfirm(); }, holdMs);
    }}
    onPointerMove={(event) => {
      if (timeout.current === null) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) cancelHold();
    }}
    onPointerUp={cancelHold} onPointerCancel={cancelHold} onPointerLeave={cancelHold}
    onBlur={cancelHold}
    onClick={(event) => { if (event.detail === 0) { cancelHold(); onConfirm(); } }}>
    <span aria-hidden="true" className="hold-confirm-fill" />
    <span className="hold-confirm-label">
      <span aria-hidden={holding}>Hold to {label.toLowerCase()}</span>
      <span aria-hidden={!holding}>Keep holding…</span>
    </span>
  </button>;
}

export default function DataSyncStatus() {
  const { user } = useAuth();
  const [message, setMessage] = useState("");
  const [notices, setNotices] = useState<Notice[]>([]);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const dismissNotice = useCallback((id: string) => {
    setNotices((items) => items.filter((item) => item.id !== id));
  }, []);
  useEffect(() => {
    const failed = (event: Event) => setMessage((event as CustomEvent<string>).detail);
    const notice = (event: Event) => {
      const detail = (event as CustomEvent<Notice>).detail;
      const duration = detail.durationMs ?? (!detail.action && !detail.error ? 8000 : undefined);
      const expiresAt = duration === undefined ? undefined : Date.now() + duration;
      setNotices((previous) => [...previous, { ...detail, expiresAt }]);
    };
    const confirm = (event: Event) => setConfirmation((previous) => { previous?.resolve(false); return (event as CustomEvent<Confirmation>).detail; });
    const reset = (event: Event) => { if ((event as CustomEvent<boolean>).detail) setNotices([]); };
    window.addEventListener("studyflow-sync-error", failed);
    window.addEventListener("studyflow-notice", notice);
    window.addEventListener("studyflow-confirm", confirm);
    window.addEventListener("studyflow-reset-state", reset);
    return () => { window.removeEventListener("studyflow-sync-error", failed); window.removeEventListener("studyflow-notice", notice); window.removeEventListener("studyflow-confirm", confirm); window.removeEventListener("studyflow-reset-state", reset); };
  }, [user?.id]);
  useEffect(() => {
    const handles = notices.filter((notice) => notice.expiresAt !== undefined).map((notice) => setTimeout(
      () => dismissNotice(notice.id),
      Math.max(0, notice.expiresAt! - Date.now())
    ));
    const removeExpired = () => {
      const now = Date.now();
      setNotices((items) => {
        const remaining = items.filter((item) => item.expiresAt === undefined || item.expiresAt > now);
        return remaining.length === items.length ? items : remaining;
      });
    };
    window.addEventListener("focus", removeExpired);
    document.addEventListener("visibilitychange", removeExpired);
    return () => {
      handles.forEach(clearTimeout);
      window.removeEventListener("focus", removeExpired);
      document.removeEventListener("visibilitychange", removeExpired);
    };
  }, [notices, dismissNotice]);
  useEffect(() => { if (confirmation && dialog.current && !dialog.current.open) dialog.current.showModal(); }, [confirmation]);
  const close = (result: boolean) => { confirmation?.resolve(result); dialog.current?.close(); setConfirmation(null); };
  return <>
    {message && <div role="alert" className="feedback-error"><p className="hardware-badge hardware-error"><span className="hardware-led" aria-hidden="true" /><span>{message}</span></p><button type="button" onClick={async () => { try { await retryPendingState(); setMessage(""); } catch { /* Keep the error visible. */ } }} className="control-surface">Retry sync</button></div>}
    <div className="feedback-stack" aria-label="Activity feedback">{notices.map((notice) => <div key={notice.id} role={notice.error ? "alert" : "status"} data-timed={notice.durationMs !== undefined || undefined} className={`feedback-notice${notice.error ? " feedback-notice-error" : ""}`}>
      <p className={`hardware-badge${notice.error ? " hardware-error" : ""}`}><span className="hardware-led" aria-hidden="true" /><span>{notice.message}</span></p>{notice.action && <div className="mt-2"><button disabled={pending === notice.id} onClick={async () => {
        setPending(notice.id); try { await notice.action!.run(); dismissNotice(notice.id); }
        catch (failure) { notify(failure instanceof Error ? failure.message : "Unable to complete this action. Try again.", { error: true }); }
        finally { setPending(null); }
      }} className="control-surface">{pending === notice.id ? "Working…" : notice.action.label}</button></div>}
      {notice.durationMs === undefined && <button type="button" disabled={pending === notice.id} aria-label={`Close notification: ${notice.message}`} title="Close notification" onClick={() => dismissNotice(notice.id)} className="icon-button-flat feedback-close"><FontAwesomeIcon icon={faXmark} aria-hidden="true" /></button>}
      {notice.durationMs !== undefined && <><span className="sr-only">Closes automatically after {notice.durationMs / 1000} seconds.</span><div className="feedback-progress" aria-hidden="true"><span style={{ animationDuration: `${notice.durationMs}ms` }} onAnimationEnd={(event) => { if (event.target === event.currentTarget && event.animationName === "notice-countdown") dismissNotice(notice.id); }} /></div></>}
    </div>)}</div>
    {confirmation && <dialog ref={dialog} className="feedback-dialog" aria-labelledby="confirmation-title" onCancel={(event) => { event.preventDefault(); close(false); }}>
      <h2 id="confirmation-title">{confirmation.title ?? "Confirm data reset"}</h2>
      <p>{confirmation.message}</p>
      {confirmation.holdToConfirm && <p id="hold-confirm-help" className="text-muted text-sm mt-3">Hold for a moment to confirm, or use Enter or Space while the confirm button is focused.</p>}
      <div className="feedback-dialog-actions">
        <button type="button" className="quiet-action" autoFocus onClick={() => close(false)}>{confirmation.cancelLabel ?? "Cancel"}</button>
        {confirmation.holdToConfirm
          ? <HoldConfirmButton label={confirmation.confirmLabel ?? "Delete study data"} onConfirm={() => close(true)} />
          : <button type="button" className="quiet-action quiet-danger" onClick={() => close(true)}>{confirmation.confirmLabel ?? "Delete study data"}</button>}
      </div>
    </dialog>}
  </>;
}
