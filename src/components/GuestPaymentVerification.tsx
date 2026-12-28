"use client";

import { useEffect, useRef, useState } from "react";
import { browserSessionPersistence, isSignInWithEmailLink, setPersistence, signInWithEmailLink, signOut, type User } from "firebase/auth";
import { client } from "@/lib/customer";
import { CustomerError, errorMessage } from "@/lib/customer-errors";
import { clearEmailDraft, clearVerifiedPlate, readEmailDraft, requestEmailLink } from "@/lib/email-link";
import { rememberVerifiedGuestPayment } from "@/lib/guest-payment-draft";
import { saveVerifiedGuestRenewal } from "@/lib/guest-renewal";

export default function GuestPaymentVerification({ draftId }: { draftId: string }) {
  const started = useRef(false);
  const provenUser = useRef<User | null>(null);
  const [status, setStatus] = useState<"verifying" | "retry" | "expired" | "missing" | "resending" | "sent">("verifying");
  const [error, setError] = useState("");

  async function verify(id: string) {
    const draft = readEmailDraft(id);
    if (!draft?.guestRenewal) {
      setStatus("missing");
      return;
    }
    setError("");
    setStatus("verifying");
    try {
      const { auth } = client();
      let user = provenUser.current;
      if (!user) {
        const link = window.location.href;
        if (!isSignInWithEmailLink(auth, link)) {
          setStatus("expired");
          return;
        }
        await auth.authStateReady();
        if (auth.currentUser) await signOut(auth);
        clearVerifiedPlate();
        await setPersistence(auth, browserSessionPersistence);
        user = (await signInWithEmailLink(auth, draft.email, link)).user;
        provenUser.current = user;
        window.history.replaceState(null, "", "/renew/checkout/guest");
      }
      if (!user.emailVerified || user.email?.toLowerCase() !== draft.email || auth.currentUser?.uid !== user.uid) {
        throw new CustomerError("We couldn’t verify this email. Return to checkout and request a new link.");
      }
      await saveVerifiedGuestRenewal(user, draft.guestRenewal);
      clearEmailDraft(id);
      if (draft.guestRenewal.paymentDraftId) {
        rememberVerifiedGuestPayment(user.uid, draft.guestRenewal.paymentDraftId);
        window.location.replace("/renew/checkout");
      } else {
        window.location.replace("/renew/orders");
      }
    } catch (failure) {
      const code = (failure as { code?: string })?.code;
      if (code === "auth/invalid-action-code" || code === "auth/expired-action-code") {
        setStatus("expired");
        return;
      }
      setError(errorMessage(failure, "Couldn’t continue to payment. Try again."));
      setStatus("retry");
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void verify(draftId);
  }, [draftId]);

  async function resend() {
    const draft = readEmailDraft(draftId);
    if (!draft?.guestRenewal) {
      setStatus("missing");
      return;
    }
    setError("");
    setStatus("resending");
    try {
      await requestEmailLink(draft.email, undefined, draft.guestRenewal);
      setStatus("sent");
    } catch (failure) {
      setError(errorMessage(failure, "Couldn’t send a new link. Return to checkout and try again."));
      setStatus("expired");
    }
  }

  return <section aria-labelledby="guest-payment-heading">
    <h1 id="guest-payment-heading">Payment</h1>
    {status === "verifying" && <p role="status">Verifying your email and getting your payment ready…</p>}
    {status === "missing" && <p role="alert">Open the email link in the browser you used to start checkout, or return to checkout for a new link.</p>}
    {status === "expired" && <p>This email link has expired or has already been used.</p>}
    {status === "sent" && <p role="status">Open the new verification link in this browser to continue to payment.</p>}
    {error && <p className="customer-error" role="alert">{error}</p>}
    {status === "retry" && <button type="button" className="customer-primary" onClick={() => void verify(draftId)}>Try again</button>}
    {(status === "expired" || status === "resending") && <button type="button" className="customer-primary"
      disabled={status === "resending"} onClick={() => void resend()}>
      {status === "resending" ? "Sending…" : "Send a new verification link"}
    </button>}
    {status !== "verifying" && <button type="button" className="customer-link customer-small mt-4 block"
      onClick={() => window.location.replace("/renew/checkout/guest")}>Return to checkout</button>}
  </section>;
}
