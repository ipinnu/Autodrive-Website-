import type { Address } from "./customer-checkout";

export type GuestPaymentDetails = { address: Address; date: string; files: Record<string, File> };
const context = "autodrive-verified-guest-payment";

async function openDraftStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("autodrive-guest-payment", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveGuestPaymentDetails(id: string, details: GuestPaymentDetails) {
  const db = await openDraftStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction("drafts", "readwrite");
      transaction.objectStore("drafts").put({ details, expires: Date.now() + 3_600_000 }, "pending");
      transaction.objectStore("drafts").put(id, "reference");
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

export function rememberVerifiedGuestPayment(uid: string, id: string) {
  try { sessionStorage.setItem(context, JSON.stringify({ uid, id })); } catch { /* Checkout can collect details again. */ }
}

export async function readVerifiedGuestPayment(uid: string): Promise<GuestPaymentDetails | undefined> {
  try {
    const owner = JSON.parse(sessionStorage.getItem(context) || "null");
    if (owner?.uid !== uid || typeof owner.id !== "string") return;
    const db = await openDraftStore();
    try {
      return await new Promise((resolve, reject) => {
        const store = db.transaction("drafts", "readonly").objectStore("drafts");
        const reference = store.get("reference");
        const pending = store.get("pending");
        pending.onsuccess = () => {
          const value = pending.result;
          resolve(reference.result === owner.id && Number(value?.expires) > Date.now() ? value.details : undefined);
        };
        pending.onerror = () => reject(pending.error);
      });
    } finally { db.close(); }
  } catch { /* Checkout can collect details again. */ }
}

export function clearVerifiedGuestPayment() {
  try { sessionStorage.removeItem(context); } catch { /* Storage may be unavailable. */ }
  void openDraftStore().then((db) => {
    const transaction = db.transaction("drafts", "readwrite");
    transaction.objectStore("drafts").clear();
    transaction.oncomplete = () => db.close();
    transaction.onabort = () => db.close();
  }).catch(() => {});
}
