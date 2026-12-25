"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import GuestRenewalHeader from "@/components/GuestRenewalHeader";
import { errorMessage } from "@/lib/customer-errors";
import { requestEmailLink } from "@/lib/email-link";
import { readGuestSelection, type GuestSelection } from "@/lib/guest-renewal";

export default function GuestCheckout() {
  const [selection, setSelection] = useState<GuestSelection | null>();
  const [method, setMethod] = useState<"whatsapp" | "email">("whatsapp");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => setSelection(readGuestSelection()), []);

  async function verifyEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || busy) return;
    setError("");
    setBusy(true);
    try {
      await requestEmailLink(email, undefined, selection);
      setSent(true);
    } catch (failure) {
      setError(errorMessage(failure, "Couldn’t send the verification link. Try again."));
    } finally { setBusy(false); }
  }

  return <div className="customer">
    <GuestRenewalHeader />
    <main className="customer-main">
      <Link className="customer-back" href="/renew/start"><ArrowLeft size={16} aria-hidden="true" /> Back to your papers</Link>
      <div className="customer-card customer-narrow mt-0">
        <h1>Checkout</h1>
        {selection === undefined ? <p role="status">Loading your renewal…</p>
          : !selection ? <><p>Choose the papers you want to renew to continue.</p><Link className="customer-primary" href="/renew/start">Choose your papers</Link></>
          : <>
            <p><strong>Licence plate</strong> {selection.plate}</p>
            <ul className="mb-5 list-disc pl-5 text-sm">
              {selection.documents.map((paper) => <li key={paper}>{paper === "Vehicle License" ? "Vehicle Licence" : paper}</li>)}
            </ul>
            <section className="customer-section" aria-labelledby="guest-contact-heading">
              <h2 id="guest-contact-heading">Verify your contact</h2>
              {method === "whatsapp" ? <>
                <label className="customer-field">
                  <span>WhatsApp phone number</span>
                  <input type="tel" autoComplete="tel" inputMode="tel" placeholder="0801 234 5678" disabled
                    aria-describedby="guest-phone-help" />
                </label>
                <p id="guest-phone-help" className="customer-small">WhatsApp verification is currently unavailable.</p>
                <button type="button" className="customer-link customer-small mt-2" onClick={() => setMethod("email")}>
                  I can’t verify with my number
                </button>
              </> : sent ? <>
                <p role="status">Check <strong className="break-all">{email.trim()}</strong> for your verification link. Open it in this browser to continue to payment.</p>
                <button type="button" className="customer-link customer-small" onClick={() => setSent(false)}>Change email or resend link</button>
              </> : <form onSubmit={verifyEmail}>
                <label className="customer-field">
                  <span>Email address</span>
                  <input type="email" autoComplete="email" required maxLength={254} value={email} disabled={busy}
                    aria-describedby={error ? "guest-email-error" : undefined} onChange={(event) => { setEmail(event.target.value); setError(""); }} />
                </label>
                {error && <p id="guest-email-error" role="alert" className="customer-error">{error}</p>}
                <button type="submit" className="customer-primary customer-full mt-2" disabled={busy}>
                  <Mail size={18} aria-hidden="true" /> {busy ? "Sending…" : "Send verification link"}
                </button>
                <button type="button" className="customer-link customer-small mt-3" disabled={busy}
                  onClick={() => { setError(""); setMethod("whatsapp"); }}>Use my WhatsApp number</button>
              </form>}
            </section>
          </>}
      </div>
    </main>
  </div>;
}
