"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { guestVehicleFromLookup, readGuestVehicle, saveGuestVehicle } from "@/lib/guest-renewal";
import { ArrowLeft, ArrowRight, Bell, MailCheck, Search } from "lucide-react";
import { normalizePlate, requestEmailLink, type PlateIntent } from "@/lib/email-link";
import { track, validateDetails } from "@/lib/customer";
import { errorMessage } from "@/lib/customer-errors";
import { lookupPlate, PlateLookupUnavailable, statusLabels, type PlateResult, type Status } from "@/lib/plate-lookup";
import VehicleIcon from "./VehicleIcon";

const statusStyles: Record<Status, string> = {
  expired: "text-red-800",
  watch: "text-[#735621]",
  current: "text-emerald-800",
  unknown: "text-slate-600",
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(new Date(date));
}

export default function PlateCheckSection({ renewal = false }: { renewal?: boolean }) {
  const router = useRouter();
  const [lookupUnavailable, setLookupUnavailable] = useState(false);
  const [plate, setPlate] = useState("");
  const [result, setResult] = useState<PlateResult | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [reminderError, setReminderError] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [intent, setIntent] = useState<PlateIntent>();
  const [sent, setSent] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const confirmationHeading = useRef<HTMLHeadingElement>(null);
  const resultPanel = useRef<HTMLDivElement>(null);
  const screenName = renewal ? "web_renewal_plate_check" : "web_home_plate_check";
  const inputId = renewal ? "renewal-plate-number" : "home-plate-number";
  const Heading = renewal ? "h1" : "h2";
  const ResultHeading = renewal ? "h2" : "h3";

  useEffect(() => {
    if (renewal) setPlate(readGuestVehicle()?.plate ?? "");
  }, [renewal]);

  useEffect(() => {
    if (renewal && result) resultPanel.current?.focus();
  }, [renewal, result]);

  useEffect(() => {
    if (sent) confirmationHeading.current?.focus();
  }, [sent]);

  async function checkPlate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookingUp || saving) return;
    setResult(null);
    setLookupError("");
    setLookupUnavailable(false);
    setReminderError("");
    setIntent(undefined);
    setSent(false);
    setFullName("");
    setEmail("");
    const normalized = normalizePlate(plate);
    if (!/^[A-Z0-9]{5,12}$/.test(normalized)) {
      setLookupError("Enter a valid plate number.");
      return;
    }
    setLookingUp(true);
    void track("cta_tapped", { screenName, ctaLabel: "Check my plate" });
    try {
      setResult(await lookupPlate(normalized));
    } catch (error) {
      setLookupUnavailable(error instanceof PlateLookupUnavailable);
      setLookupError(error instanceof PlateLookupUnavailable
        ? "The plate service is temporarily unavailable. You can continue with this plate."
        : errorMessage(error, "Couldn’t check your plate. Try again later."));
    } finally {
      setLookingUp(false);
    }
  }

  function beginRenewal() {
    const saved = saveGuestVehicle(guestVehicleFromLookup(normalizePlate(plate), result));
    if (!saved) {
      setLookupError("This browser couldn’t keep your plate for the next step. Allow browser storage and try again.");
      return;
    }
    void track("cta_tapped", { screenName, ctaLabel: renewal ? "Choose your papers" : "Renew these papers" });
    router.push("/renew/start");
  }

  function chooseIntent(next: PlateIntent) {
    setIntent(next);
    setSent(false);
    setReminderError("");
    void track("cta_tapped", { screenName: "web_home_plate_check", ctaLabel: next === "renew" ? "Renew these papers" : "Remind me when it’s due" });
  }

  async function startSignup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!result || !intent || saving) return;
    setSaving(true);
    setReminderError("");
    try {
      validateDetails(fullName, undefined);
      await requestEmailLink(email, { plate: normalizePlate(plate), fullName: fullName.trim(), intent });
      setSent(true);
    } catch (error) {
      setReminderError(errorMessage(error, intent === "remind"
        ? "Couldn’t send your reminder email. Try again."
        : "Couldn’t send the link. Try again."));
    } finally { setSaving(false); }
  }

  const expired = result?.documents.some(({ status }) => status === "expired");
  const watch = result?.documents.some(({ status }) => status === "watch");
  const hasKnownDates = result?.documents.some(({ status }) => status !== "unknown");
  const incomplete = result?.documents.some(({ status }) => status === "unknown");
  const remindFirst = !renewal && !expired && result?.documents.some(({ status, expiryDate }) => Boolean(expiryDate) && (status === "watch" || status === "current"));
  const reminderPanel = "mt-6 rounded-2xl border border-[#e6d9be] bg-[#fcf9f2] p-4 sm:p-6";
  const fieldStyle = "min-h-12 w-full rounded-xl border border-[#b7c8e2] bg-white px-4 text-navy outline-none focus:border-[#a1824a] focus:ring-2 focus:ring-[#a1824a]/30";
  const buttonStyle = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-navy px-5 font-semibold text-white hover:bg-[#204583] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a1824a] disabled:opacity-60";

  return (
    <section id="plate-check" aria-labelledby="plate-check-title" className={renewal ? "" : "scroll-mt-28 bg-[#f0f5fd] section-padding"}>
      <div className={renewal ? "" : "container-wide"}>
        <div className="mx-auto max-w-3xl rounded-[1.75rem] border border-[#dbe6f5] bg-white p-5 shadow-[0_24px_65px_-44px_rgba(18,49,107,0.5)] sm:p-10">
          {renewal
            ? <Link href="/" className="customer-secondary mb-5"><ArrowLeft size={16} aria-hidden="true" /> Back to home</Link>
            : <div aria-hidden="true" className="mb-5 h-0.5 w-10 rounded-full bg-gold" />}
          <Heading id="plate-check-title" className="font-lora text-3xl font-bold tracking-tight text-navy sm:text-4xl">
            {renewal ? "Check your plate" : "Check your car papers"}
          </Heading>
          <p className="mt-3 text-navy/75">{renewal
            ? "Enter your licence plate to find your vehicle. Next, you’ll choose the papers you want to renew."
            : "Enter your plate number to see when your papers expire."}</p>
          <form onSubmit={checkPlate} className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label htmlFor={inputId} className="min-w-0 flex-1 text-sm font-semibold text-navy">
              Licence plate number
              <input id={inputId} className={`mt-2 ${fieldStyle}`} value={plate}
                onChange={(event) => { setPlate(event.target.value.toUpperCase()); setResult(null); setLookupError(""); setLookupUnavailable(false); }}
                placeholder="ABC123DE" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                maxLength={24} required disabled={lookingUp || saving} />
            </label>
            <button type="submit" className={buttonStyle} disabled={lookingUp || saving}>
              <Search size={18} className="text-[#e9cd94]" aria-hidden="true" /> {lookingUp ? "Checking…" : "Check my plate"}
            </button>
          </form>
          {lookingUp && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-navy/75"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-gold motion-safe:animate-pulse" />Looking up your vehicle papers…</p>}
          {lookupError && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{lookupError}</p>}

          {lookupUnavailable && <button type="button" className={`mt-3 ${buttonStyle}`} onClick={beginRenewal}>
            Continue with this plate <ArrowRight size={17} aria-hidden="true" />
          </button>}

          {result && <div ref={resultPanel} tabIndex={renewal ? -1 : undefined} role={renewal ? "region" : undefined} aria-label={renewal ? "Plate check results" : undefined} className="mt-7 border-t border-[#e6d9be] pt-6">
            {result.vehicle && (
              <header className="mb-4 flex items-center gap-3 sm:gap-4">
                <div className="flex shrink-0 items-center justify-center">
                  <VehicleIcon make={result.vehicle.make} />
                </div>
                <ResultHeading className="min-w-0 break-words text-navy">
                  {result.vehicle.make && (
                    <span className={result.vehicle.model
                      ? "block text-xs font-semibold uppercase tracking-[0.18em] text-[#735621]"
                      : "block font-lora text-2xl font-semibold sm:text-3xl"}>
                      {result.vehicle.make}
                    </span>
                  )}
                  {result.vehicle.model && (
                    <span className="block font-lora text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
                      {result.vehicle.model}
                    </span>
                  )}
                </ResultHeading>
              </header>
            )}
            <p className="mb-3 text-sm font-semibold text-navy">Plate: {normalizePlate(plate)}</p>
            <div role="status" className={`rounded-xl border p-4 ${expired ? "border-red-200 bg-red-50 text-red-900" :
              watch ? "border-[#e6d9be] bg-[#fcf9f2] text-[#624a20]" :
                !hasKnownDates || incomplete ? "border-blue-200 bg-blue-50 text-navy" : "border-emerald-200 bg-emerald-50 text-emerald-950"}`}>
              <p className="font-semibold">{expired ? "One or more documents have expired" :
                watch ? "A document expires within three months" :
                  !hasKnownDates ? "We couldn’t confirm your expiry dates" : incomplete ? "We couldn’t confirm some expiry dates" : "Your checked documents are up to date"}</p>
              {expired && <p className="mt-1 text-sm">Renew today to avoid fines of up to ₦25,000.</p>}
              {watch && !expired && <p className="mt-1 text-sm">Keep a close eye on it and renew before it expires.</p>}
              {incomplete && <p className="mt-1 text-sm">You can check again in a few minutes for any dates we couldn’t confirm.</p>}
            </div>
            <dl className="mt-4 divide-y divide-[#eee7d8]">
              {result.documents.map((document) => <div key={document.type} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <dt className="font-semibold text-navy">{document.type === "Vehicle License" ? "Vehicle Licence" : document.type}</dt>
                <dd className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-left sm:justify-end ${statusStyles[document.status]}`}>
                  <span className="font-medium">{statusLabels[document.status]}</span>
                  {document.expiryDate && <time dateTime={document.expiryDate} className="border-l border-[#d6c299] pl-2 text-navy/75">
                    {formatDate(document.expiryDate)}
                  </time>}
                </dd>
              </div>)}
            </dl>
            {!sent && <div className="mt-5 flex flex-wrap gap-3">
              {remindFirst && <button type="button" className={buttonStyle} disabled={saving} onClick={() => chooseIntent("remind")}>
                <Bell size={17} aria-hidden="true" /> Remind me when it’s due
              </button>}
              <button type="button" className={remindFirst ? "min-h-12 rounded-xl border border-navy px-5 font-semibold text-navy" : buttonStyle}
                disabled={saving} onClick={beginRenewal}>
                {renewal ? "Choose your papers" : "Renew these papers"} <ArrowRight size={17} className="ml-1 inline" aria-hidden="true" />
              </button>
            </div>}
            {intent && !sent && <div className={reminderPanel}>
              <h3 className="mb-2 font-semibold text-navy">{intent === "renew" ? "Continue with this vehicle" : "Save this vehicle in AutoDrive"}</h3>
              <form onSubmit={startSignup}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-navy">Full name
                    <input required autoComplete="name" maxLength={120} className={"mt-2 " + fieldStyle} value={fullName} onChange={(event) => setFullName(event.target.value)} />
                  </label>
                  <label className="text-sm font-semibold text-navy">Email address
                    <input required type="email" autoComplete="email" maxLength={254} className={"mt-2 " + fieldStyle} value={email} onChange={(event) => setEmail(event.target.value)} />
                  </label>
                </div>
                {reminderError && <p role="alert" className="mt-3 text-sm text-red-800">{reminderError}</p>}
                <button type="submit" className={"mt-4 " + buttonStyle} disabled={saving}>
                  {saving ? "Confirming…" : intent === "renew" ? "Confirm your renewal" : "Confirm your reminder"}
                </button>
              </form>
            </div>}
            {intent && sent && <div className={reminderPanel}>
              <div className="flex items-center gap-2 text-navy">
                <MailCheck size={22} aria-hidden="true" />
                <h3 ref={confirmationHeading} tabIndex={-1} className="text-xl font-bold">Check your email</h3>
              </div>
              <p className="mt-2 text-sm text-navy/90">
                Almost done. Open the sign-in link we sent to <strong className="break-all">{email.trim()}</strong> to
                {intent === "renew" ? " continue your renewal." : " finish setting up your reminder."}
              </p>
              {reminderError && <p role="alert" className="mt-3 text-sm text-red-800">{reminderError}</p>}
              <form onSubmit={startSignup} className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-navy">
                <button type="submit" className="underline underline-offset-4" disabled={saving}>{saving ? "Sending…" : "Send another link"}</button>
                <button type="button" className="underline underline-offset-4" disabled={saving} onClick={() => {
                  setSent(false);
                  setReminderError("");
                }}>Change email address</button>
              </form>
            </div>}
          </div>}
        </div>
      </div>
    </section>
  );
}

