import { NextRequest, NextResponse } from "next/server";
import { photonAddresses } from "@/lib/photon-address";
export const maxDuration = 30;
const guestLimits = new Map<string, { count: number; expires: number }>();

function allowGuestSearch(request: NextRequest) {
  const now = Date.now();
  const key = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim() || "guest";
  const current = guestLimits.get(key);
  if (current && current.expires > now) return ++current.count <= 24;
  if (guestLimits.size >= 1024) {
    for (const [ip, limit] of guestLimits) {
      if (limit.expires <= now) guestLimits.delete(ip);
    }
    if (guestLimits.size >= 1024) return false;
  }
  guestLimits.set(key, { count: 1, expires: now + 60_000 });
  return true;
}

export async function GET(request: NextRequest) {
  const guest = request.nextUrl.searchParams.get("guest") === "1";
  if (guest && request.headers.get("sec-fetch-site") === "cross-site") {
    return NextResponse.json({ message: "Open checkout on AutoDrive." }, { status: 403 });
  }
  const token = request.headers.get("authorization") || "";
  if (!guest && !/^Bearer \S+$/.test(token)) return NextResponse.json({ message: "Please sign in." }, { status: 401 });
  const q = request.nextUrl.searchParams.get("q")?.trim() || "";
  if (q.length < 3 || q.length > 180) return NextResponse.json({ message: "Enter a more specific delivery address." }, { status: 400 });
  if (guest && !allowGuestSearch(request)) {
    return NextResponse.json({ message: "Address search is busy. Wait a moment and try again, or enter your address manually." }, { status: 429 });
  }
  try {
    if (!guest) {
      const backend = process.env.DELIVERY_API_BASE_URL || "https://autodrive-delivery-api.autodrive-ng-f0f.workers.dev";
      const guard = await fetch(`${backend.replace(/\/$/, "")}/v1/web/customer-session`, { headers: { Authorization: token }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
      if (!guard.ok) return NextResponse.json({ message: "Please sign in with a verified customer account." }, { status: guard.status });
    }
    const url = new URL(process.env.ADDRESS_SEARCH_BASE_URL || "https://photon.komoot.io/api/");
    for (const [key, value] of Object.entries({ q, countrycode: "NG", limit: "8", lang: "en" })) url.searchParams.set(key, value);
    const response = await fetch(url, { headers: { "User-Agent": "AutoDrive/1.0 (https://www.autodrive.com.ng)", Accept: "application/json" }, cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, AbortSignal.timeout(12000)]) });
    if (response.status === 429) return NextResponse.json({ message: "Address search is busy. Wait a moment and try again, or enter your address manually." }, { status: 429 });
    if (!response.ok) throw new Error();
    const results = photonAddresses(await response.json());
    return NextResponse.json(results, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return NextResponse.json({ message: "Address search is temporarily unavailable. Please try again." }, { status: 503 }); }
}
