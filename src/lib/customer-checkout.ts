import { CustomerError, readServiceResponse } from "./customer-errors";
import { collection, doc, getDocs, serverTimestamp, writeBatch } from "firebase/firestore";
import { client, track } from "./customer";
export type Selection = { carId: string; documentId: string };
export type Quote = { quoteToken: string; txRef: string; amount: number; logisticsFeeNGN: number; expiresAt: number;
  earliestDeliveryDate: string; selectedDocuments: Array<Selection & { car: string; customerPriceNGN: number }>;
  requiredUploads: Array<{ carId: string; carName: string; evidenceType: string; label: string }> };
export type Address = { addressId?: string; addressLine: string; city: string; state: string; postcode: string; formatted: string; latitude?: number; longitude?: number; isPrimary?: boolean };
export const money = (v: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(v);
async function customerRequest(path: string, body: unknown) {
  const user = client().auth.currentUser;
  if (!user) throw new CustomerError("Please sign in.");
  const token = await user.getIdToken();
  return fetch(`/api/customer/${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
}
export async function customerApi<T>(path: string, body: unknown): Promise<T> {
  return readServiceResponse<T>(await customerRequest(path, body));
}
export async function downloadCustomerFile(path: string, body: unknown, fallbackFilename: string) {
  const response = await customerRequest(path, body);
  if (!response.ok) await readServiceResponse(response);
  const disposition = response.headers.get("content-disposition") ?? "";
  const filename = /filename="([A-Za-z0-9_.-]+)"/.exec(disposition)?.[1] ?? fallbackFilename;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export async function savedAddresses(): Promise<Address[]> {
  const { auth, db } = client();
  if (!auth.currentUser) return [];
  const snapshot = await getDocs(collection(db, "UserInfo", auth.currentUser.uid, "addresses"));
  return snapshot.docs.map((d) => {
    const data = d.data();
    const fields = { addressLine: String(data.addressLine || ""), city: String(data.city || ""), state: String(data.state || ""), postcode: String(data.postcode || "") };
    return { ...data, ...fields, addressId: d.id, formatted: String(data.formatted || Object.values(fields).filter(Boolean).join(", ")) } as Address;
  });
}
const addressSearchCache = new Map<string, { expires: number; addresses: Address[] }>();
export async function searchAddresses(q: string, signal?: AbortSignal, guest = false): Promise<Address[]> {
  const user = guest ? null : client().auth.currentUser;
  if (!guest && !user) throw new CustomerError("Please sign in to search for an address.");
  const query = q.trim().replace(/\s+/g, " ");
  if (query.length < 3) throw new CustomerError("Enter a street or area and city to search.");
  const key = (guest ? "guest:" : "customer:") + query.toLowerCase();
  const cached = addressSearchCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.addresses;
  const headers = user ? { Authorization: `Bearer ${await user.getIdToken()}` } : undefined;
  const response = await fetch(`/api/addresses/search?q=${encodeURIComponent(query)}${guest ? "&guest=1" : ""}`,
    { headers, signal: signal || AbortSignal.timeout(25000) });
  const results = await readServiceResponse<unknown>(response);
  if (!Array.isArray(results)) throw new Error("Invalid address search response");
  const addresses = (results as Array<Record<string, unknown>>).map((r) => {
    const address = r.address as Record<string, string> || {};
    const street = `${address.house_number || ""} ${address.road || address.pedestrian || address.residential || address.neighbourhood || ""}`.trim();
    return { addressLine: street || String(r.name || ""), city: address.city || address.town || address.village || address.municipality || address.county || "",
      state: address.state || "", postcode: address.postcode || "", formatted: String(r.display_name || ""), latitude: Number(r.lat), longitude: Number(r.lon) };
  });
  if (addressSearchCache.size >= 30) addressSearchCache.delete(addressSearchCache.keys().next().value!);
  addressSearchCache.set(key, { expires: Date.now() + 5 * 60000, addresses });
  return addresses;
}
export async function saveAddress(address: Address): Promise<Address> {
  const { auth, db } = client();
  if (!auth.currentUser) throw new CustomerError("Please sign in.");
  if (!address.addressLine.trim() || !address.city.trim() || !address.state.trim()) throw new CustomerError("Add the street, city and state for delivery.");
  const existing = await savedAddresses();
  const current = existing.find((item) => item.addressId === address.addressId);
  if (current?.isPrimary && ["addressLine", "city", "state", "postcode"].every((field) => String(current[field as keyof Address] || "").trim() === String(address[field as keyof Address] || "").trim())) {
    return current;
  }
  const ref = address.addressId ? doc(db, "UserInfo", auth.currentUser.uid, "addresses", address.addressId) : doc(collection(db, "UserInfo", auth.currentUser.uid, "addresses"));
  const batch = writeBatch(db);
  existing.filter((a) => a.isPrimary && a.addressId !== ref.id).forEach((a) => batch.set(doc(db, "UserInfo", auth.currentUser!.uid, "addresses", a.addressId!), { isPrimary: false }, { merge: true }));
  const formatted = [address.addressLine, address.city, address.state, address.postcode].filter(Boolean).join(", ");
  const value = { ...address, addressId: ref.id, formatted, isPrimary: true };
  batch.set(ref, { ...value, updatedAt: serverTimestamp(), ...(!address.addressId ? { createdAt: serverTimestamp() } : {}) }, { merge: true });
  await batch.commit(); void track("cta_tapped", { screenName: "checkout_address_confirmation", ctaLabel: "Save and use address" });
  return value;
}
export async function uploadEvidence(file: File, quote: Quote, carId: string, evidenceType: string): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024 || !file.size) throw new CustomerError("Upload a JPEG, PNG or WebP image smaller than 8 MB.");
  const token = await client().auth.currentUser?.getIdToken();
  const backend = process.env.NEXT_PUBLIC_DELIVERY_API_BASE_URL || "https://autodrive-delivery-api.autodrive-ng-f0f.workers.dev";
  const response = await fetch(`${backend}/v1/uploads/poc`, { method: "POST", body: file,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": file.type, "X-Upload-Tx-Ref": quote.txRef, "X-Car-Id": carId, "X-Evidence-Type": evidenceType }, signal: AbortSignal.timeout(45000) });
  const result = await readServiceResponse<{ objectKey?: string }>(response);
  if (typeof result?.objectKey !== "string" || !result.objectKey) throw new Error("Invalid upload response");
  return result.objectKey;
}
