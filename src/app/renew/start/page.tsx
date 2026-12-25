"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { errorMessage } from "@/lib/customer-errors";
import { DOCUMENTS, STATES } from "@/lib/customer";
import { requestEmailLink } from "@/lib/email-link";
import {
  readGuestVehicle, validateGuestRenewal, validateGuestSelection, type GuestRenewal, type GuestVehicle,
} from "@/lib/guest-renewal";

type Details = Omit<GuestRenewal, "plate" | "fullName" | "year" | "type"> & { year: string; type: GuestRenewal["type"] | "" };
const initialDetails: Details = { make: "", model: "", year: "", type: "", state: "", documents: [] };

export default function GuestRenewalStart() {
  const [vehicle, setVehicle] = useState<GuestVehicle | null>();
  const [details, setDetails] = useState(initialDetails);
  const [checkingOut, setCheckingOut] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const saved = readGuestVehicle();
    setVehicle(saved);
    if (saved) setDetails((current) => ({ ...current, make: saved.make, model: saved.model }));
  }, []);

  useEffect(() => { if (checkingOut) heading.current?.focus(); }, [checkingOut, sent]);

  function choosePaper(paper: string, selected: boolean) {
    setDetails((current) => ({
      ...current,
      documents: selected ? [...current.documents, paper] : current.documents.filter((item) => item !== paper),
    }));
  }

  async function continueRenewal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!vehicle || busy) return;
    setError("");
    if (!details.type) { setError("Choose your vehicle type."); return; }
    const draft = {
      ...details, type: details.type, make: details.make.trim(), model: details.model.trim(),
      year: details.year ? Number(details.year) : null, plate: vehicle.plate, fullName: fullName.trim(),
    };
    if (!checkingOut) {
      try {
        validateGuestSelection(draft);
        setCheckingOut(true);
      } catch (failure) { setError(errorMessage(failure)); }
      return;
    }
    setBusy(true);
    try {
      validateGuestRenewal(draft);
      await requestEmailLink(email, undefined, draft);
      setSent(true);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  return <div className="customer">
    <header className="customer-header"><div className="customer-header-inner">
      <Link href="/" aria-label="AutoDrive home"><Image src="/images/logo-full.png" alt="AutoDrive" width={145} height={48} priority /></Link>
      <div className="flex items-center gap-2 sm:gap-3" role="group" aria-label="Account">
        <Link className="customer-link inline-flex min-h-11 items-center px-2 text-sm" href="/renew/sign-in">Sign in</Link>
        <Link className="inline-flex min-h-11 items-center rounded-lg bg-navy px-3 text-sm font-semibold text-white" href="/renew/sign-up">Register</Link>
      </div>
    </div></header>
    <main className="customer-main">
      <Link className="customer-back" href="/#plate-check"><ArrowLeft size={16} /> Back to plate check</Link>
      {vehicle === undefined ? <p role="status">Opening your renewal…</p>
        : !vehicle ? <div className="customer-card customer-narrow">
          <h1>Renew your papers</h1><p>Start with your licence plate.</p>
          <Link className="customer-primary" href="/#plate-check">Check my plate</Link>
        </div>
        : <div className="customer-card customer-narrow mt-0">
          <h1 tabIndex={-1} ref={heading}>{sent ? "Check your email" : checkingOut ? "Verify your contact" : "Choose your papers"}</h1>
          <p><strong>Licence plate</strong> {vehicle.plate}</p>
          {sent ? <>
            <p role="status">We sent a verification link to <strong className="break-all">{email.trim()}</strong>. Open it in this browser to keep your renewal selections.</p>
            <button className="customer-link" onClick={() => setSent(false)}>Change email or send another link</button>
          </> : <form onSubmit={continueRenewal}>
            {checkingOut ? <>
              <p>Your choices are saved for this checkout. Verify your email to continue to price review.</p>
              <p className="customer-small">{details.documents.join(", ")}</p>
              <label className="customer-field"><span>Full name</span><input required autoComplete="name" maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label>
              <label className="customer-field"><span>Email address</span><input required type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <button type="button" className="customer-link mb-4" disabled={busy} onClick={() => { setCheckingOut(false); setError(""); }}>Edit papers or vehicle details</button>
            </> : <>
              {(vehicle.make || vehicle.model) && <p className="customer-small">{[vehicle.make, vehicle.model].filter(Boolean).join(" ")}</p>}
              <div className="grid gap-x-4 sm:grid-cols-2">
                <label className="customer-field"><span>Vehicle type</span><select required value={details.type} onChange={(event) => setDetails({ ...details, type: event.target.value as Details["type"] })}><option value="">Select vehicle type</option><option value="Salon">Saloon</option><option value="Jeep">SUV / Jeep</option></select></label>
                <label className="customer-field"><span>Registration state</span><select required value={details.state} onChange={(event) => setDetails({ ...details, state: event.target.value })}><option value="">Select state</option>{STATES.map((state) => <option key={state}>{state}</option>)}</select></label>
              </div>
              <details className="mb-4">
                <summary className="customer-link cursor-pointer">Add or correct vehicle details (optional)</summary>
                <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
                  <label className="customer-field"><span>Make</span><input maxLength={60} value={details.make} onChange={(event) => setDetails({ ...details, make: event.target.value })} placeholder="Toyota" /></label>
                  <label className="customer-field"><span>Model</span><input maxLength={60} value={details.model} onChange={(event) => setDetails({ ...details, model: event.target.value })} placeholder="Corolla" /></label>
                  <label className="customer-field"><span>Year</span><input type="number" min={1950} max={new Date().getFullYear() + 1} value={details.year} onChange={(event) => setDetails({ ...details, year: event.target.value })} /></label>
                </div>
              </details>
              <fieldset className="customer-section">
                <legend>What are you renewing?</legend>
                {DOCUMENTS.map((paper) => <label key={paper} className="customer-checkbox customer-document-choice">
                  <input type="checkbox" checked={details.documents.includes(paper)} onChange={(event) => choosePaper(paper, event.target.checked)} />
                  <span>{paper === "Vehicle License" ? "Vehicle Licence" : paper}</span>
                </label>)}
                {details.documents.includes("Road Worthiness") && <p className="customer-small mt-3">AutoDrive helps with the referral. You take the vehicle to the inspection centre. If it fails, you handle the repairs and retest. We can explain the findings and next steps.</p>}
              </fieldset>
            </>}
            {error && <p role="alert" className="customer-error">{error}</p>}
            <button type="submit" className="customer-primary customer-full" disabled={busy}>
              {busy ? "Sending…" : checkingOut ? "Email me a verification link" : "Continue to checkout"} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>}
        </div>}
    </main>
  </div>;
}
