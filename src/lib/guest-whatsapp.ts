import type { GuestSelection } from "./guest-renewal";

const supportNumber = "2349048231449";

export function normalizeWhatsAppNumber(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, "");
  if (/^0[789]\d{9}$/.test(compact)) return "+234" + compact.slice(1);
  if (/^\+?234[789]\d{9}$/.test(compact)) return "+" + compact.replace(/^\+/, "");
  if (!/^\+234/.test(compact) && /^\+[1-9]\d{7,14}$/.test(compact)) return compact;
  return null;
}

export function guestWhatsAppUrl(phone: string, selection: GuestSelection): string {
  const papers = selection.documents.map((document) => document === "Vehicle License" ? "Vehicle Licence" : document);
  const message = [
    "Hi AutoDrive, I’d like to finish my renewal.",
    "WhatsApp number: " + phone,
    "Licence plate: " + selection.plate,
    "Vehicle type: " + (selection.type === "Salon" ? "Saloon" : "SUV / Jeep"),
    "Registration state: " + selection.state,
    "Papers: " + papers.join(", "),
  ].join("\n");
  const url = new URL("https://wa.me/" + supportNumber);
  url.searchParams.set("text", message);
  return url.href;
}
