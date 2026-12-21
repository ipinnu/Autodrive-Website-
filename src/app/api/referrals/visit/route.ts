import { NextRequest, NextResponse } from "next/server";
import { readBoundedBody } from "@/lib/bounded-request";

export async function POST(request: NextRequest) {
  try {
    const body = await readBoundedBody(request, 2048);
    if (body === null) return new NextResponse(null, {status: 413});
    const backend = process.env.DELIVERY_API_BASE_URL ||
      "https://autodrive-delivery-api.autodrive-ng-f0f.workers.dev";
    const response = await fetch(backend.replace(/\/$/, "") + "/v1/referrals/visit", {
      method: "POST", body, cache: "no-store", redirect: "error",
      headers: {"Content-Type": "application/json"},
      signal: AbortSignal.timeout(5000),
    });
    return new NextResponse(null, {status: response.ok ? 204 : response.status});
  } catch {
    return new NextResponse(null, {status: 503});
  }
}
