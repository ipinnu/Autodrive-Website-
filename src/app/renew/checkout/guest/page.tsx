"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Mail, MessageCircle } from "lucide-react";
import PaperExpiry, { roadworthinessInspectionCopy } from "@/components/PaperExpiry";
import CheckoutDeliverySummary from "@/components/CheckoutDeliverySummary";
import DeliveryAddressPicker from "@/components/DeliveryAddressPicker";
import DeliveryDatePicker from "@/components/DeliveryDatePicker";
import GuestRenewalHeader from "@/components/GuestRenewalHeader";
import GuestPaymentVerification from "@/components/GuestPaymentVerification";
import VehicleIcon from "@/components/VehicleIcon";
import { money } from "@/lib/customer-checkout";
import { CustomerError, errorMessage } from "@/lib/customer-errors";
import { requestEmailLink } from "@/lib/email-link";
import { saveGuestPaymentDetails, type GuestPaymentDetails } from "@/lib/guest-payment-draft";
import { guestVehicleFromLookup, readGuestSelection, saveGuestSelection, type GuestSelection } from "@/lib/guest-renewal";

import { lookupPlate } from "@/lib/plate-lookup";

type Handoff = { checkoutId: string; browserKey: string; whatsappUrl: string; status: "waiting" | "expired" | "verified" };
type Price = {
  lines: { paper: string; documentAmount: number }[];
  documentSubtotal: number;
  serviceFees: number;
  subtotal: number;
  deliveryFee: number | null;
  earliestDeliveryDate: string;
  uploads: { type: string; label: string }[];
};
const handoffKey = "autodrive-whatsapp-checkout";
const whatsappEnabled = process.env.NEXT_PUBLIC_WHATSAPP_PILOT_ENABLED === "true";
const paperLabel = (paper: string) => paper === "Vehicle License" ? "Vehicle Licence" : paper === "poc" ? "Proof of ownership" : paper;
const emptyDetails: GuestPaymentDetails = { address: { addressLine: "", city: "", state: "Lagos", postcode: "", formatted: "" }, date: "", files: {} };

async function pilot<T>(action: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/renewal-pilot/${action}`, {
    method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload), signal,
  });
  const value = await response.json().catch(() => null);
  if (!response.ok || !value) throw new CustomerError(value?.message || "Couldn’t update checkout. Try again.");
  return value as T;
}

function saveHandoff(selection: GuestSelection, handoff?: Handoff) {
  try {
    if (handoff) sessionStorage.setItem(handoffKey, JSON.stringify({ selection, handoff }));
    else sessionStorage.removeItem(handoffKey);
  } catch { /* The current view retains the handoff. */ }
}

function openChat(url: string) {
  const target = new URL(url);
  if (target.protocol !== "https:" || target.hostname !== "wa.me" || !/^\/\d{8,15}$/.test(target.pathname)) {
    throw new CustomerError("WhatsApp is unavailable. You can continue on the website.");
  }
  window.location.assign(target.href);
}

export default function GuestCheckout() {
  const [selection, setSelection] = useState<GuestSelection | null>();
  const [verificationDraft, setVerificationDraft] = useState<string | null>(null);
  const [price, setPrice] = useState<Price>();
  const [priceError, setPriceError] = useState(false);
  const [priceAttempt, setPriceAttempt] = useState(0);
  const [handoff, setHandoff] = useState<Handoff>();
  const [mode, setMode] = useState<"review" | "website" | "email" | "sent">("review");
  const [details, setDetails] = useState(emptyDetails);
  const [addressConfirmed, setAddressConfirmed] = useState(false);
  const [addressEditing, setAddressEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const paymentId = useRef<string>();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("guest") || params.has("oobCode")) {
      setVerificationDraft(params.get("draft") ?? "");
    } else {
      const saved = readGuestSelection();
      setSelection(saved);
      if (!whatsappEnabled || !saved) return;
      try {
        const value = JSON.parse(sessionStorage.getItem(handoffKey) || "null");
        if (JSON.stringify(value?.selection) === JSON.stringify(saved)) setHandoff(value.handoff as Handoff);
      } catch { /* A new handoff can be created. */ }
    }
  }, []);

  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    setPriceError(false);
    if (!selection.type) {
      void lookupPlate(selection.plate).then((result) => {
        if (controller.signal.aborted) return;
        const vehicle = guestVehicleFromLookup(selection.plate, result);
        if (!vehicle.type) { setPriceError(true); return; }
        const updated = {
          ...selection,
          type: vehicle.type,
          make: selection.make || vehicle.make,
          model: selection.model || vehicle.model,
          expiryDates: vehicle.expiryDates,
        };
        saveGuestSelection(updated);
        setSelection(updated);
      }).catch(() => { if (!controller.signal.aborted) setPriceError(true); });
      return () => controller.abort();
    }
    void pilot<Price>("price", { type: selection.type, documents: selection.documents }, controller.signal)
      .then((result) => { setPrice(result); setDetails((current) => ({ ...current, date: current.date || result.earliestDeliveryDate })); })
      .catch(() => { if (!controller.signal.aborted) setPriceError(true); });
    return () => controller.abort();
  }, [selection, priceAttempt]);

  useEffect(() => {
    if (!whatsappEnabled || !selection || !handoff || handoff.status !== "waiting" || mode !== "review") return;
    const controller = new AbortController();
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const result = await pilot<Pick<Handoff, "status"> & Partial<Pick<Handoff, "whatsappUrl">>>("status", {
          checkoutId: handoff.checkoutId, browserKey: handoff.browserKey,
        }, controller.signal);
        if (result.status !== "waiting" && !controller.signal.aborted) {
          const next = { ...handoff, ...result };
          setHandoff(next);
          saveHandoff(selection, next);
        }
      } catch { /* Keep the handoff available while the status service reconnects. */ }
    };
    const timer = window.setInterval(() => void check(), 5000);
    document.addEventListener("visibilitychange", check);
    void check();
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [handoff, mode, selection]);

  async function verifyWhatsApp() {
    if (!whatsappEnabled || !selection || busy) return;
    setBusy(true);
    setError("");
    try {
      if (handoff?.status === "verified") { openChat(handoff.whatsappUrl); return; }
      if (handoff?.status === "waiting") {
        const current = await pilot<Pick<Handoff, "status"> & Partial<Pick<Handoff, "whatsappUrl">>>("status", {
          checkoutId: handoff.checkoutId, browserKey: handoff.browserKey,
        });
        if (current.status !== "expired") {
          const next = { ...handoff, ...current };
          setHandoff(next);
          saveHandoff(selection, next);
          openChat(next.whatsappUrl);
          return;
        }
      }
      const saved = await pilot<Handoff>("start", {
        vehicle: selection, ...(handoff ? { checkoutId: handoff.checkoutId, browserKey: handoff.browserKey } : {}),
      });
      setHandoff(saved);
      saveHandoff(selection, saved);
      openChat(saved.whatsappUrl);
    } catch (failure) { setError(errorMessage(failure, "Couldn’t open WhatsApp. Try again.")); }
    finally { setBusy(false); }
  }

  async function continueOnWebsite() {
    if (!selection || busy) return;
    setBusy(true);
    setError("");
    try {
      if (handoff) {
        await pilot("cancel", { checkoutId: handoff.checkoutId, browserKey: handoff.browserKey });
        setHandoff(undefined);
        saveHandoff(selection);
      }
      setMode("website");
    } catch (failure) { setError(errorMessage(failure, "Couldn’t switch checkout. Try again.")); }
    finally { setBusy(false); }
  }

  const maxDate = price ? new Date(Date.parse(price.earliestDeliveryDate) + 90 * 86_400_000).toISOString().slice(0, 10) : "";

  function collectPaymentDetails() {
    if (!addressConfirmed || addressEditing) {
      setError("Choose and confirm your delivery address.");
      return;
    }
    if (!price || details.date < price.earliestDeliveryDate || details.date > maxDate) {
      setError("Choose an available delivery date.");
      return;
    }
    if (price.uploads.some((slot) => !details.files[slot.type])) {
      setError("Add all required document copies to continue.");
      return;
    }
    setError("");
    setMode("email");
  }

  async function verifyEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection || busy) return;
    setError("");
    setBusy(true);
    try {
      const id = paymentId.current ?? crypto.randomUUID();
      paymentId.current = id;
      try { await saveGuestPaymentDetails(id, details); }
      catch { throw new CustomerError("Allow browser storage to keep your delivery details and uploads."); }
      await requestEmailLink(email, undefined, { ...selection, paymentDraftId: id });
      setMode("sent");
    } catch (failure) { setError(errorMessage(failure, "Couldn’t send the verification link. Try again.")); }
    finally { setBusy(false); }
  }

  function editDeliveryDetails() {
    setError("");
    setMode("website");
  }

  return <div className="customer">
    <GuestRenewalHeader />
    <main className="customer-main">
      <Link className="customer-back" href="/renew/start"><ArrowLeft size={16} aria-hidden="true" /> Back to your papers</Link>
      <div className="customer-card customer-narrow mt-0">
        {verificationDraft !== null ? <GuestPaymentVerification draftId={verificationDraft} /> : <>
        <h1>Review price</h1>
        {selection === undefined ? <p role="status">Loading your renewal…</p>
          : !selection ? <><p>Choose the papers you want to renew to continue.</p><Link className="customer-primary" href="/renew/start">Choose your papers</Link></>
          : <>
            <div className="my-4 flex items-center gap-3">
              <VehicleIcon make={selection.make} />
              <div>
                <strong>{[selection.make, selection.model, selection.year].filter(Boolean).join(" ") || "Vehicle"}</strong>
                <p className="customer-small">{selection.plate}</p>
              </div>
            </div>
            <ul className="customer-price-lines" aria-label="Selected papers">
              {selection.documents.map((paper) => {
                const line = price?.lines.find((entry) => entry.paper === paper);
                return <li key={paper}><div>{paperLabel(paper)}<PaperExpiry value={selection.expiryDates?.[paper]} /></div>
                  {line && <strong>{money(line.documentAmount)}</strong>}
                </li>;
              })}
            </ul>
            {selection.documents.includes("Road Worthiness") && <p className="customer-small">{roadworthinessInspectionCopy}</p>}
            {price ? <>
              <dl className="space-y-2 border-t border-slate-200 pt-3 text-sm">
                <div className="flex justify-between gap-4"><dt>Paper charges</dt><dd>{money(price.documentSubtotal)}</dd></div>
                <div className="flex justify-between gap-4"><dt>AutoDrive service fees</dt><dd>{money(price.serviceFees)}</dd></div>
                <div className="flex justify-between gap-4"><dt>Delivery</dt>
                  <dd>{price.deliveryFee === null ? "Before payment" : money(price.deliveryFee)}</dd>
                </div>
              </dl>
              <div className="customer-price-total">
                <span>{price.deliveryFee === null ? "Subtotal" : "Total payable"}</span>
                <strong>{money(price.subtotal + (price.deliveryFee ?? 0))}</strong>
              </div>
            </> : priceError
              ? <p role="alert" className="customer-small">{selection.type ? "Prices are temporarily unavailable." : "We couldn’t confirm pricing for this plate. Your selection is saved."} <button className="customer-link" onClick={() => setPriceAttempt((count) => count + 1)}>Retry prices</button></p>
              : <p role="status" className="customer-small">Loading current prices…</p>}
            {mode === "review" && whatsappEnabled && <div className="mt-5">
              {handoff?.status === "verified"
                ? <p role="status" className="customer-notice flex gap-2"><CheckCircle2 aria-hidden="true" size={18} />Your contact has been verified.</p>
                : handoff?.status === "expired" ? <p role="status">Your selection has been saved.</p>
                : handoff?.status === "waiting" ? <p role="status">Send the prepared message on WhatsApp to verify your contact.</p> : null}
              <button type="button" onClick={() => void verifyWhatsApp()} disabled={busy || (!price && handoff?.status !== "verified")} className="customer-primary customer-full">
                <MessageCircle size={18} aria-hidden="true" />
                {busy ? "Please wait…" : handoff?.status === "verified" ? "Open WhatsApp" : handoff?.status === "waiting" ? "Open WhatsApp again" : "Verify on WhatsApp"}
              </button>
              {handoff?.status !== "verified" && <button type="button" className="customer-link customer-small mt-3" disabled={busy} onClick={() => void continueOnWebsite()}>
                Continue by email
              </button>}
            </div>}
            {mode === "review" && !whatsappEnabled && <div className="mt-5">
              <button type="button" onClick={() => setMode("website")} className="customer-primary customer-full" disabled={!price}>
                Continue by email
              </button>
            </div>}
            {mode === "website" && <section className="customer-section mt-5">
              <h2>Delivery details</h2>
              <DeliveryAddressPicker guest addresses={[]} address={details.address.addressLine ? details.address : null}
                confirmed={addressConfirmed} disabled={busy} onEditingChange={setAddressEditing} onConfirm={setAddressConfirmed}
                onSelect={(address) => {
                  setDetails((current) => ({ ...current, address: address ?? emptyDetails.address }));
                  setError("");
                }} />
              {price && <DeliveryDatePicker min={price.earliestDeliveryDate} max={maxDate} value={details.date}
                onChange={(date) => setDetails((current) => ({ ...current, date }))} />}
              {price && price.uploads.length > 0 && <h2>Document copies</h2>}
              {price?.uploads.map((slot) => <label key={slot.type} className="customer-field">
                <span>{slot.label}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" required={!details.files[slot.type]} onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 8 * 1024 * 1024) {
                    event.target.value = "";
                    setDetails((current) => {
                      const files = { ...current.files };
                      delete files[slot.type];
                      return { ...current, files };
                    });
                    setError("Choose a JPEG, PNG or WebP photo up to 8 MB.");
                    return;
                  }
                  setDetails((current) => ({ ...current, files: { ...current.files, [slot.type]: file } }));
                  setError("");
                }} />
                {details.files[slot.type] && <small>{details.files[slot.type].name}</small>}
              </label>)}
              <button type="button" className="customer-primary customer-full" disabled={!price || busy} onClick={collectPaymentDetails}>Continue to payment</button>
              {whatsappEnabled && <button type="button" className="customer-link customer-small mt-3" onClick={() => { setError(""); setMode("review"); }}>Use WhatsApp instead</button>}
            </section>}
            {(mode === "email" || mode === "sent") && <CheckoutDeliverySummary address={details.address} date={details.date}
              onEdit={editDeliveryDetails} disabled={busy} />}
            {mode === "email" && <form className="customer-section mt-5" onSubmit={verifyEmail}>
              <h2>Verify your email to pay</h2>
              <label className="customer-field"><span>Email address</span><input type="email" autoComplete="email" required maxLength={254}
                value={email} disabled={busy} onChange={(event) => { setEmail(event.target.value); setError(""); }} /></label>
              <button type="submit" className="customer-primary customer-full" disabled={busy}><Mail size={18} aria-hidden="true" /> {busy ? "Sending…" : "Send verification link"}</button>
            </form>}
            {mode === "sent" && <div className="customer-section mt-5">
              <h2>Check your inbox</h2>
              <p role="status">Open the link sent to <strong className="break-all">{email.trim()}</strong> in this browser to continue to payment.</p>
              <button type="button" className="customer-link customer-small" onClick={() => setMode("email")}>Change email or resend link</button>
            </div>}
            {error && <p role="alert" className="customer-error mt-3">{error}</p>}
          </>}
        </>}
      </div>
    </main>
  </div>;
}
