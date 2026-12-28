import { NextRequest, NextResponse } from "next/server";
import { readBoundedBody } from "@/lib/bounded-request";

const actions = new Set(["start", "status", "cancel", "price"]);

export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!actions.has(action)) return NextResponse.json({ message: "Not found." }, { status: 404 });
  if (action !== "price" && process.env.NEXT_PUBLIC_WHATSAPP_PILOT_ENABLED !== "true") {
    return NextResponse.json({ message: "WhatsApp verification is unavailable. You can continue on the website." }, { status: 503 });
  }
  if (request.headers.get("sec-fetch-site") === "cross-site") return NextResponse.json({ message: "Open checkout on AutoDrive." }, { status: 403 });
  const body = await readBoundedBody(request, 8 * 1024);
  if (body === null) return NextResponse.json({ message: "Request is too large." }, { status: 413 });
  try {
    const backend = process.env.DELIVERY_API_BASE_URL || "https://autodrive-delivery-api.autodrive-ng-f0f.workers.dev";
    const response = await fetch(`${backend.replace(/\/$/, "")}/v1/public/whatsapp-pilot/${action}`, {
      method: "POST", cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      const failure = await response.json().catch(() => null);
      return NextResponse.json({ message: failure?.error === "whatsapp_unavailable"
        ? "WhatsApp verification is unavailable. You can continue on the website."
        : response.status === 429 ? "Wait a moment and try again."
        : "Couldn’t update checkout. Try again." }, { status: response.status });
    }
    return new NextResponse(response.body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "Checkout is temporarily unavailable. Try again." }, { status: 503 });
  }
}
