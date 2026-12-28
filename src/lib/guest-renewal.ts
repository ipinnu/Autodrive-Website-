import { CustomerError } from "./customer-errors";
import { collection, doc, getDocs, limit, query, runTransaction, where } from "firebase/firestore";
import type { User } from "firebase/auth";
import { client, DOCUMENTS, normalizeExpiry, registrationAgent, registrationData, STATES } from "./customer";
import type { PlateResult } from "./plate-lookup";
import { saveRenewalDraft } from "./renewal-draft";

export type GuestVehicle = {
  plate: string; make: string; model: string; type?: "Jeep" | "Salon"; expiryDates?: Record<string, string>;
};
export type GuestSelection = GuestVehicle & {
  year: number | null; state: string; documents: string[];
};

export type GuestRenewal = GuestSelection & { fullName?: string; paymentDraftId?: string };

const key = "autodrive-guest-renewal-vehicle";
const draftKey = "autodrive-guest-checkout";
const lifetime = 3_600_000;
const validPlate = /^[A-Z0-9]{5,12}$/;

export function guestVehicleFromLookup(plate: string, result: PlateResult | null): GuestVehicle {
  const category = result?.vehicle?.appVehicleType;
  const expiryDates = Object.fromEntries((result?.documents ?? []).flatMap(({ type, expiryDate }) => {
    const date = normalizeExpiry(expiryDate);
    return DOCUMENTS.includes(type) && date !== "Not Set" ? [[type, date]] : [];
  }));
  return {
    plate,
    make: result?.vehicle?.make ?? "",
    model: result?.vehicle?.model ?? "",
    type: category === "Salon" || category === "Jeep" ? category : undefined,
    expiryDates,
  };
}

export function saveGuestVehicle(vehicle: GuestVehicle) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ vehicle, expires: Date.now() + lifetime }));
    sessionStorage.removeItem(draftKey);
    return true;
  } catch { return false; }
}

export function readGuestVehicle(): GuestVehicle | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key) || "null");
    if (stored?.expires > Date.now() && validPlate.test(stored.vehicle?.plate) &&
      typeof stored.vehicle.make === "string" && typeof stored.vehicle.model === "string") {
      return stored.vehicle;
    }
  } catch { /* A fresh lookup is available. */ }
  return null;
}

export function validateGuestSelection(draft: GuestSelection) {
  if (!validPlate.test(draft.plate) || draft.make.length > 60 || draft.model.length > 60 ||
    (draft.year !== null && (!Number.isInteger(draft.year) || draft.year < 1950 || draft.year > new Date().getFullYear() + 1)) ||
    (draft.type !== undefined && draft.type !== "Salon" && draft.type !== "Jeep") || !STATES.includes(draft.state)) {
    throw new CustomerError("Check the vehicle details before continuing.");
  }
  if (!draft.documents.length || draft.documents.length > DOCUMENTS.length ||
    new Set(draft.documents).size !== draft.documents.length ||
    draft.documents.some((item) => !DOCUMENTS.includes(item))) {
    throw new CustomerError("Choose the papers you want to renew.");
  }
}

export function saveGuestSelection(draft: GuestSelection) {
  validateGuestSelection(draft);
  try {
    sessionStorage.setItem(draftKey, JSON.stringify({ draft, expires: Date.now() + lifetime }));
  } catch {
    throw new CustomerError("Allow browser storage to keep your renewal details for checkout.");
  }
}

export function readGuestSelection(): GuestSelection | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(draftKey) || "null");
    if (!stored || stored.expires <= Date.now()) return null;
    const draft = stored.draft as GuestSelection;
    validateGuestSelection(draft);
    return draft;
  } catch { return null; }
}

export function validateGuestRenewal(draft: GuestRenewal) {
  validateGuestSelection(draft);
  if (draft.fullName !== undefined && (draft.fullName.trim().length < 2 || draft.fullName.length > 120)) {
    throw new CustomerError("Enter your full name.");
  }
}

export async function saveVerifiedGuestRenewal(user: User, draft: GuestRenewal) {
  validateGuestRenewal(draft);
  if (!draft.type) throw new CustomerError("We couldn’t confirm pricing for this plate. Reopen your checkout and try again.");
  const type = draft.type;
  const { auth, db } = client();
  if (!user.emailVerified || !user.email || auth.currentUser?.uid !== user.uid) {
    throw new CustomerError("Verify your email before continuing to payment.");
  }

  const profile = doc(db, "users", user.uid);
  const cars = collection(db, "cars", user.uid, "carDetails");
  const storedCars = await getDocs(query(cars, where("registration.plateNumber", "==", draft.plate), limit(1)));
  const vehicle = storedCars.docs[0]?.ref || doc(cars, `guest-plate-${draft.plate}`);
  const agentId = await registrationAgent("");
  const contact = registrationData({
    uid: user.uid, fullName: draft.fullName ?? (user.displayName?.trim().slice(0, 120) || "Guest customer"),
    email: user.email, agentId, accountType: "personal",
  });
  const selection = await runTransaction(db, async (transaction) => {
    const [person, car] = await Promise.all([transaction.get(profile), transaction.get(vehicle)]);
    if (person.exists() && person.get("role") !== "buyer") {
      throw new CustomerError("Use a customer email address to continue this renewal.");
    }
    const refs = draft.documents.map((type) => doc(vehicle, "documents", type));
    const documents = await Promise.all(refs.map((ref) => transaction.get(ref)));
    if (!person.exists()) transaction.set(profile, { ...contact, buyerOnboardingCompleted: true });
    else if (!person.get("buyerOnboardingCompleted") || !person.get("fullName") || !person.get("agentId")) {
      transaction.update(profile, {
        buyerOnboardingCompleted: true,
        ...(!person.get("fullName") ? { fullName: contact.fullName, firstName: contact.firstName, lastName: contact.lastName } : {}),
        ...(!person.get("agentId") ? { agentId } : {}),
      });
    }
    if (!car.exists()) {
      transaction.set(vehicle, {
        carId: vehicle.id, userId: user.uid, name: [draft.make, draft.model].filter(Boolean).join(" ") || draft.plate,
        make: draft.make, model: draft.model, ...(draft.year !== null ? { year: draft.year } : {}), type,
        registration: { plateNumber: draft.plate, state: draft.state, profileCompletedAt: new Date() },
      });
    }
    documents.forEach((document, index) => {
      if (document.exists()) return;
      const type = draft.documents[index];
      const expiration = normalizeExpiry(draft.expiryDates?.[type]);
      transaction.set(refs[index], { type, expiration, expirationDate: expiration });
    });
    return refs.map((ref) => ({ carId: vehicle.id, documentId: ref.id }));
  });
  if (auth.currentUser?.uid !== user.uid) throw new CustomerError("Your session changed. Verify your email again.");
  saveRenewalDraft(user.uid, selection);
}
