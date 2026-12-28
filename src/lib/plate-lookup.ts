import { CustomerError, errorMessage } from "./customer-errors";

const apiBase = process.env.NEXT_PUBLIC_DELIVERY_API_BASE_URL ||
  "https://autodrive-delivery-api.autodrive-ng-f0f.workers.dev";

export type Status = "expired" | "watch" | "current" | "unknown";
export type PlateResult = {
  vehicle?: { make: string; model: string; appVehicleType?: "Jeep" | "Salon" };
  documents: { type: string; expiryDate: string | null; status: Status }[];
};

export const statusLabels: Record<Status, string> = {
  expired: "Expired",
  watch: "Expiring soon",
  current: "Current",
  unknown: "Expiry date not confirmed",
};

export class PlateLookupUnavailable extends CustomerError {}

const unavailableMessage = "Plate check is unavailable. Try again later.";
const timeoutMessage = "Plate check timed out. Try again.";
const noExpiry = (value: unknown) => value === null || value === undefined || value === "";

export async function lookupPlate(plateNumber: string): Promise<PlateResult> {
  const signal = AbortSignal.timeout(30_000);
  try {
    const response = await fetch(`${apiBase.replace(/\/$/, "")}/v1/public/plate/lookup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plateNumber }),
      signal,
    });
    if (!response.ok) {
      if (response.status === 429) throw new CustomerError("Too many checks. Wait a moment and try again.");
      if (response.status === 408 || response.status === 504) throw new PlateLookupUnavailable(timeoutMessage);
      if (response.status >= 500) throw new PlateLookupUnavailable(unavailableMessage);

      const failure = await response.json().catch(() => null);
      if (signal.aborted) throw new PlateLookupUnavailable(timeoutMessage);
      if (response.status === 400 && failure?.error === "invalid_plate") {
        throw new CustomerError("Enter a valid plate number.");
      }
      if (response.status === 404 && failure?.error === "vehicle_not_found") {
        throw new CustomerError("No vehicle found. Double-check your plate number.");
      }
      if (response.status === 400 && failure?.error === "invalid_json") {
        throw new CustomerError("Couldn’t send the plate check. Try again.");
      }
      throw new CustomerError("Couldn’t check your plate. Try again later.");
    }

    const result: PlateResult = await response.json();
    if ((result?.vehicle && (typeof result.vehicle.make !== "string" || typeof result.vehicle.model !== "string")) ||
      !Array.isArray(result?.documents) || result.documents.some((document) =>
      typeof document?.type !== "string" || !Object.hasOwn(statusLabels, document.status) ||
      (!noExpiry(document.expiryDate) && (typeof document.expiryDate !== "string" || !Number.isFinite(Date.parse(document.expiryDate))))
    )) throw new PlateLookupUnavailable(unavailableMessage);
    return { ...result, documents: result.documents.map((document) => ({
      ...document,
      expiryDate: noExpiry(document.expiryDate) ? null : document.expiryDate,
    })) };
  } catch (error) {
    if (signal.aborted) throw new PlateLookupUnavailable(timeoutMessage);
    if (error instanceof CustomerError) throw error;
    const fallback = error instanceof SyntaxError ? unavailableMessage : "Couldn’t reach the plate checker. Try again.";
    throw new PlateLookupUnavailable(errorMessage(error, fallback));
  }
}
