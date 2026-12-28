"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import PaperExpiry, { roadworthinessInspectionCopy } from "@/components/PaperExpiry";
import GuestRenewalHeader from "@/components/GuestRenewalHeader";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { errorMessage } from "@/lib/customer-errors";
import { DOCUMENTS, STATES } from "@/lib/customer";
import {
  readGuestSelection, readGuestVehicle, saveGuestSelection, type GuestSelection, type GuestVehicle,
} from "@/lib/guest-renewal";

type Details = Omit<GuestSelection, "plate" | "year" | "type" | "expiryDates"> & { year: string; type: GuestSelection["type"] | "" };
const initialDetails: Details = { make: "", model: "", year: "", type: "", state: "", documents: [] };

export default function GuestRenewalStart() {
  const [vehicle, setVehicle] = useState<GuestVehicle | null>();
  const [details, setDetails] = useState(initialDetails);
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    const saved = readGuestVehicle();
    setVehicle(saved);
    if (saved) {
      const previous = readGuestSelection();
      if (previous?.plate === saved.plate) {
        const { make, model, type, state, documents, year } = previous;
        setDetails({ make, model, type, state, documents, year: year?.toString() ?? "" });
      } else {
        setDetails((current) => ({ ...current, make: saved.make, model: saved.model }));
      }
    }
  }, []);

  function choosePaper(paper: string, selected: boolean) {
    setDetails((current) => ({
      ...current,
      documents: selected ? [...current.documents, paper] : current.documents.filter((item) => item !== paper),
    }));
  }

  function continueRenewal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!vehicle) return;
    setError("");
    if (!details.type) { setError("Choose your vehicle type."); return; }
    try {
      saveGuestSelection({
        ...details, type: details.type, make: details.make.trim(), model: details.model.trim(),
        year: details.year ? Number(details.year) : null, plate: vehicle.plate, expiryDates: vehicle.expiryDates,
      });
      router.push("/renew/checkout/guest");
    } catch (failure) { setError(errorMessage(failure)); }
  }

  return <div className="customer">
    <GuestRenewalHeader />
    <main className="customer-main">
      <Link className="customer-back" href="/#plate-check"><ArrowLeft size={16} /> Back to plate check</Link>
      {vehicle === undefined ? <p role="status">Opening your renewal…</p>
        : !vehicle ? <div className="customer-card customer-narrow">
          <h1>Renew your papers</h1><p>Start with your licence plate.</p>
          <Link className="customer-primary" href="/#plate-check">Check my plate</Link>
        </div>
        : <div className="customer-card customer-narrow mt-0">
          <h1>Choose your papers</h1>
          <p><strong>Licence plate</strong> {vehicle.plate}</p>
          <form onSubmit={continueRenewal}>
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
                <span>{paper === "Vehicle License" ? "Vehicle Licence" : paper}
                  <PaperExpiry value={vehicle.expiryDates?.[paper]} />
                </span>
              </label>)}
              {details.documents.includes("Road Worthiness") && <p className="customer-small mt-3">{roadworthinessInspectionCopy}</p>}
            </fieldset>
            {error && <p role="alert" className="customer-error">{error}</p>}
            <button type="submit" className="customer-primary customer-full">
              Continue to checkout <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>
        </div>}
    </main>
  </div>;
}
