"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import GuestRenewalHeader from "@/components/GuestRenewalHeader";
import { track } from "@/lib/customer";
import { readGuestSelection, type GuestSelection } from "@/lib/guest-renewal";
import { guestWhatsAppUrl, normalizeWhatsAppNumber } from "@/lib/guest-whatsapp";

export default function GuestCheckout() {
  const [selection, setSelection] = useState<GuestSelection | null>();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");

  useEffect(() => setSelection(readGuestSelection()), []);

  function openWhatsApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection) return;
    const number = normalizeWhatsAppNumber(phone);
    if (!number) {
      setError("Enter a valid WhatsApp phone number.");
      return;
    }
    void track("cta_tapped", { screenName: "web_guest_checkout", ctaLabel: "Message AutoDrive on WhatsApp" });
    window.location.assign(guestWhatsAppUrl(number, selection));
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
            <form onSubmit={openWhatsApp}>
              <label className="customer-field">
                <span>WhatsApp phone number</span>
                <input type="tel" autoComplete="tel" inputMode="tel" required maxLength={25}
                  placeholder="0801 234 5678" value={phone} aria-invalid={Boolean(error)}
                  aria-describedby={error ? "guest-phone-help guest-phone-error" : "guest-phone-help"}
                  onChange={(event) => { setPhone(event.target.value); setError(""); }} />
              </label>
              <p id="guest-phone-help" className="customer-small">Send the prepared message from this number so AutoDrive can confirm your contact and help you finish checkout.</p>
              {error && <p id="guest-phone-error" role="alert" className="customer-error">{error}</p>}
              <button type="submit" className="customer-primary customer-full mt-4">
                <MessageCircle size={18} aria-hidden="true" /> Message AutoDrive on WhatsApp
              </button>
            </form>
          </>}
      </div>
    </main>
  </div>;
}
