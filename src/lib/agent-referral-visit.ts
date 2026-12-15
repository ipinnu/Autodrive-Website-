const storageKey = "autodrive-agent-referral-visit";

export type AgentReferralVisit = { code: string; visitId: string; expires: number };

export function readReferralVisit(): AgentReferralVisit | null {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "null") as AgentReferralVisit | null;
    return value && value.expires > Date.now() && typeof value.code === "string" &&
      /^[a-f0-9-]{36}$/i.test(value.visitId) ? value : null;
  } catch {
    return null;
  }
}

export function startReferralVisit(code: string): AgentReferralVisit {
  const previous = readReferralVisit();
  if (previous?.code === code) return previous;
  const visit = {code, visitId: crypto.randomUUID(), expires: Date.now() + 30 * 86400000};
  try {
    localStorage.setItem(storageKey, JSON.stringify(visit));
  } catch { /* The current page still has an anonymous visit ID. */ }
  return visit;
}

export async function logReferralVisit(kind: "view" | "store", visit: AgentReferralVisit) {
  try {
    await fetch("/api/referrals/visit", {
      method: "POST", keepalive: true,
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({kind, code: visit.code, visitId: visit.visitId}),
    });
  } catch { /* Keep invites usable if analytics is temporarily unavailable. */ }
}
