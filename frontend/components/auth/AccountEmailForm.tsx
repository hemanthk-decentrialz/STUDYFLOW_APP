"use client";

import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import { requestAccountEmail, confirmAccountEmail } from "@/lib/api/auth";
import { useAuth } from "@/context/AuthContext";
import { announceAuthChange } from "@/lib/auth";
import { validAccountPassword } from "@/utils/password";
import Button from "@/components/ui/Button";

function subscribeHash(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}

function readToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
}

type Mode = "verify" | "forgot" | "reset";

export default function AccountEmailForm({ mode }: { mode: Mode }) {
  const token = useSyncExternalStore(subscribeHash, readToken, () => "");
  const { user, retrySession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState(false);
  const pending = useRef(false);
  const verification = mode === "verify";
  const confirming = mode === "reset" || (verification && (!!token || completed));
  const purpose = verification ? "email-verification" : "password-reset";
  const title = verification ? (confirming ? "Verify your email" : "Resend verification email") : mode === "forgot" ? "Forgot your password?" : "Choose a new password";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    setError(""); setMessage("");
    if (mode === "reset" && (!validAccountPassword(password) || password !== confirmation)) {
      setError(password !== confirmation ? "Passwords do not match." : "Use at least 12 characters with lowercase, uppercase, a digit, and a symbol.");
      return;
    }
    pending.current = true; setBusy(true);
    try {
      const result = confirming
        ? await confirmAccountEmail(purpose, token, password)
        : await requestAccountEmail(purpose, email.trim());
      setMessage(result);
      if (confirming) {
        setCompleted(true);
        setPassword(""); setConfirmation("");
        window.history.replaceState(null, "", window.location.pathname);
        if (mode === "reset" && user?.id === token.split(".")[0]) {
          window.dispatchEvent(new Event("studyflow-session-expired"));
          announceAuthChange();
        } else if (verification && user?.id === token.split(".")[0]) {
          retrySession();
        }
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Please try again.");
    } finally { pending.current = false; setBusy(false); }
  }

  return <div className="auth-form">
    <div className="auth-form-heading">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-muted mt-2">{verification && confirming ? "Confirm your account password to verify this email address." : mode === "reset" ? "Set a strong new password for your Studyflow account." : "Enter the email address associated with your Studyflow account."}</p>
    </div>
    {mode === "reset" && !token && !message ? <p role="alert" className="status-error text-sm">This reset link is missing or invalid. <Link href="/forgot-password" className="text-action">Request a new email.</Link></p> : !completed && <form className="space-y-5" onSubmit={submit} aria-busy={busy}>
      <fieldset disabled={busy} className="space-y-5">
        {confirming ? <>
          <label className="block text-sm font-medium" htmlFor="account-password">{verification ? "Account password" : "New password"}</label>
          <input required maxLength={1024} id="account-password" type="password" autoComplete={verification ? "current-password" : "new-password"} className="input-theme w-full rounded-xl px-4 py-3" value={password} onChange={(event) => setPassword(event.target.value)} />
          {!verification && <>
            <label className="block text-sm font-medium" htmlFor="account-password-confirm">Confirm new password</label>
            <input required maxLength={1024} id="account-password-confirm" type="password" autoComplete="new-password" className="input-theme w-full rounded-xl px-4 py-3" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
            <p className="text-muted text-xs">At least 12 characters, including uppercase, lowercase, a number and a symbol.</p>
          </>}
        </> : <div>
          <label className="mb-2 block text-sm font-medium" htmlFor="account-email">Email address</label>
          <input required id="account-email" type="email" autoComplete="email" className="input-theme w-full rounded-xl px-4 py-3" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>}
        <Button type="submit" loading={busy}>{confirming ? (verification ? "Verify email" : "Reset password") : "Send email"}</Button>
      </fieldset>
    </form>}
    {error && <p role="alert" className="status-error text-sm mt-4">{error}</p>}
    {message && <p role="status" className="text-(--success-text) text-sm mt-4">{message}</p>}
    {mode === "forgot" && <p className="text-muted text-xs mt-4">If you created your account before email verification was introduced, verify your address from Profile before using password recovery.</p>}
    <div className="mt-6 flex flex-wrap gap-4 text-sm">
      <Link href="/login" className="text-action">Back to login</Link>
      {verification && confirming && <Link href="/forgot-password" className="text-action">Forgot password?</Link>}
      {mode === "reset" && !completed && <Link href="/forgot-password" className="text-action">Request another link</Link>}
      {verification && confirming && !completed && <Link href="/verify-email" className="text-action" onClick={() => { window.location.hash = ""; setError(""); }}>Resend email</Link>}
    </div>
  </div>;
}
