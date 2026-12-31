"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import PaperExpiry, { roadworthinessInspectionCopy } from "@/components/PaperExpiry";
import GuestRenewalHeader from "@/components/GuestRenewalHeader";
import VehicleIcon from "@/components/VehicleIcon";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { errorMessage } from "@/lib/customer-errors";
import { DOCUMENTS, STATES } from "@/lib/customer";
import {
  readGuestSelection, readGuestVehicle, saveGuestSelection, type GuestSelection, type GuestVehicle,
} from "@/lib/guest-renewal";

type Details = Omit<GuestSelection, "plate" | "year" | "type" | "expiryDates"> & { year: string };
const initialDetails: Details = { make: "", model: "", year: "", state: "", documents: [] };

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
        const { make, model, state, documents, year } = previous;
        setDetails({ make, model, state, documents, year: year?.toString() ?? "" });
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
    try {
      const previous = readGuestSelection();
      saveGuestSelection({
        ...details, type: (previous?.plate === vehicle.plate ? previous.type : undefined) ?? vehicle.type, make: details.make.trim(), model: details.model.trim(),
        year: details.year ? Number(details.year) : null, plate: vehicle.plate, expiryDates: vehicle.expiryDates,
      });
      router.push("/renew/checkout/guest");
    } catch (failure) { setError(errorMessage(failure)); }
  }

  return <div className="customer">
    <GuestRenewalHeader />
    <main className="customer-main">
      <div className="customer-card customer-narrow mt-0">
        <Link className="customer-secondary mb-4" href="/renew/check-plate"><ArrowLeft size={16} aria-hidden="true" /> Back to plate check</Link>
        {vehicle === undefined ? <p role="status">Opening your renewal…</p>
        : !vehicle ? <>
          <h1>Renew your papers</h1><p>Start with your licence plate.</p>
          <Link className="customer-primary" href="/renew/check-plate">Check my plate</Link>
        </> : <>
          <div className="mb-4 flex items-center gap-3">
            <VehicleIcon make={details.make} />
            <div>
              <h1>{[details.make.trim(), details.model.trim(), details.year].filter(Boolean).join(" ") || "Vehicle details"}</h1>
              <p className="text-lg font-bold text-navy">{vehicle.plate}</p>
            </div>
          </div>
          <form onSubmit={continueRenewal}>
            <details className="mb-5">
              <summary className="customer-link cursor-pointer">
                {vehicle.make || vehicle.model ? "Change vehicle details" : "Add vehicle details"}
              </summary>
              <div className="mt-3 grid gap-x-4 sm:grid-cols-2">
                <label className="customer-field"><span>Make</span><input maxLength={60} value={details.make} onChange={(event) => setDetails({ ...details, make: event.target.value })} placeholder="Toyota" /></label>
                <label className="customer-field"><span>Model</span><input maxLength={60} value={details.model} onChange={(event) => setDetails({ ...details, model: event.target.value })} placeholder="Corolla" /></label>
                <label className="customer-field"><span>Year</span><input type="number" min={1950} max={new Date().getFullYear() + 1} value={details.year} onChange={(event) => setDetails({ ...details, year: event.target.value })} /></label>
              </div>
            </details>
            <label className="customer-field"><span>Registration state</span><select required value={details.state} onChange={(event) => setDetails({ ...details, state: event.target.value })}><option value="">Select state</option>{STATES.map((state) => <option key={state}>{state}</option>)}</select></label>
            <fieldset className="customer-section">
              <legend>Choose your papers</legend>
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
        </>}
      </div>
    </main>
  </div>;
}
