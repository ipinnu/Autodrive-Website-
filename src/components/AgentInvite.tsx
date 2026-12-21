"use client";

import { ArrowUpRight, BadgeCheck, Copy, UserRound } from "lucide-react";
import { doc, getDocFromServer } from "firebase/firestore";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { logReferralVisit, startReferralVisit, type AgentReferralVisit } from "@/lib/agent-referral-visit";
import { getFirebaseClient } from "@/lib/firebase";

const APP_URL = "https://play.google.com/store/apps/details?id=com.ipinnu.AutodriveNew";
const approvedExperience: ReadonlyMap<string, string> = new Map([
  [
    "LYGsfXwVQ3a5DrFuh5Ca9yi0m7H3",
    "With 15 years of experience in motor vehicle licensing and driver education, Oyetunji helps drivers navigate the paperwork with confidence and get back to their day.",
  ],
]);

type PublicAgent = {
  name: string;
  agentId?: string;
  photoUrl?: string;
  credentials?: string;
  experience?: string;
};

function InvitePhoto({ photoUrl, name }: { photoUrl?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative grid aspect-[5/3] w-full place-items-center overflow-hidden rounded-2xl border border-navy/10 bg-[#e9edf4] sm:aspect-[3/4]">
      {photoUrl?.startsWith("https://") && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Approved photos can come from different HTTPS hosts.
        <img
          src={photoUrl}
          alt={`Portrait of ${name}`}
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-[center_30%]"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="grid justify-items-center gap-2 px-4 text-center text-navy/75">
          <UserRound aria-hidden="true" size={40} strokeWidth={1.4} />
          <span className="text-sm font-semibold">Photo unavailable</span>
        </div>
      )}
    </div>
  );
}

export default function AgentInvite() {
  const params = useSearchParams();
  const agents = params.getAll("agent");
  const code = agents.length === 1 ? agents[0].trim() : "";
  return code ? <AgentInviteCard key={code} code={code} /> : null;
}

function AgentInviteCard({ code }: { code: string }) {
  const shortCode = /^(?:AD-?)?([0-9]{6})$/i.exec(code);
  const lookupId = shortCode ? `AD-${shortCode[1]}` : code;
  const [profile, setProfile] = useState<PublicAgent | null | undefined>(undefined);
  const [copyStatus, setCopyStatus] = useState("");
  const [visit, setVisit] = useState<AgentReferralVisit | null>(null);
  const referralCode = profile ? (profile.agentId ?? lookupId) : "";
  useEffect(() => {
    if (!referralCode) return;
    const current = startReferralVisit(referralCode);
    setVisit(current);
    void logReferralVisit("view", current);
  }, [referralCode]);

  useEffect(() => {
    let cancelled = false;
    async function loadAgent() {
      try {
        const firebase = getFirebaseClient();
        if (!firebase || !/^[A-Za-z0-9_-]{1,128}$/.test(lookupId)) {
          if (!cancelled) setProfile(null);
          return;
        }
        const record = await getDocFromServer(doc(firebase.db, "public_agent_profiles", lookupId));
        let data = record.data();
        const canonicalId = data?.agentId;
        if (typeof canonicalId === "string" && /^AD-[0-9]{6}$/.test(canonicalId) &&
            canonicalId !== lookupId) {
          const canonical = await getDocFromServer(
            doc(firebase.db, "public_agent_profiles", canonicalId),
          );
          data = canonical.data();
        }
        if (cancelled) return;
        if (typeof data?.name !== "string" || !data.name.trim()) {
          setProfile(null);
          return;
        }
        setProfile({
          name: data.name.trim(),
          agentId: typeof data.agentId === "string" && /^AD-[0-9]{6}$/.test(data.agentId)
            ? data.agentId : undefined,
          photoUrl: typeof data.photoUrl === "string" ? data.photoUrl : undefined,
          credentials: typeof data.credentials === "string" ? data.credentials.trim() : undefined,
          experience:
            (typeof data.experience === "string" ? data.experience.trim() : "") ||
            approvedExperience.get(lookupId),
        });
      } catch {
        if (!cancelled) setProfile(null);
      }
    }
    void loadAgent();
    return () => { cancelled = true; };
  }, [lookupId]);

  async function copyAgentCode() {
    try {
      await navigator.clipboard.writeText(profile?.agentId ?? lookupId);
      setCopyStatus("Agent code copied.");
    } catch {
      setCopyStatus("Copy is unavailable. Select the Agent ID above to copy it.");
    }
  }

  return (
    <section aria-label="Agent invite" className="bg-[#f1f4fa] px-4 py-6 sm:px-6 sm:py-12 lg:py-16">
      {profile ? (
        <article className="mx-auto grid max-w-5xl gap-5 rounded-3xl border border-navy/10 bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] sm:gap-8 sm:p-6 lg:gap-12 lg:p-8">
          <div className="min-w-0">
            <InvitePhoto key={profile.photoUrl} photoUrl={profile.photoUrl} name={profile.name} />
          </div>
          <div className="min-w-0 self-center px-1 pb-2 sm:px-0 sm:pb-0">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy">
              <BadgeCheck aria-hidden="true" className="shrink-0 text-[#806520]" size={20} />
              Verified AutoDrive agent
            </p>
            <h2 className="break-words font-lora text-3xl font-bold leading-[1.12] tracking-tight text-navy sm:text-4xl lg:text-5xl">
              {profile.name}
            </h2>
            <div aria-hidden="true" className="my-4 h-1 w-10 rounded-full bg-gold sm:my-5" />
            {profile.experience && (
              <p className="break-words text-base leading-relaxed text-navy/85 sm:text-lg">{profile.experience}</p>
            )}
            {profile.credentials && (
              <dl className="mt-4 text-sm">
                <dt className="font-semibold text-navy">Credentials</dt>
                <dd className="mt-1 break-words text-navy/85">{profile.credentials}</dd>
              </dl>
            )}
            <div className="mt-6 rounded-2xl border border-navy/10 bg-[#f6f8fc] p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy">Agent ID</p>
                  <p className="select-all break-all font-mono text-sm text-navy">{profile.agentId ?? lookupId}</p>
                </div>
                <button
                  type="button"
                  onClick={copyAgentCode}
                  className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-navy/20 bg-white px-3 text-sm font-semibold text-navy hover:bg-navy/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-navy"
                >
                  <Copy aria-hidden="true" size={16} />
                  Copy agent code
                </button>
              </div>
              <p role="status" className={copyStatus ? "mt-2 text-sm text-navy" : "sr-only"}>{copyStatus}</p>
            </div>
            <a
              href={APP_URL}
              onClick={() => { if (visit) void logReferralVisit("store", visit); }}
              className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy px-5 py-3 text-center font-semibold text-white hover:bg-navy/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy sm:w-auto">
              Get the AutoDrive app
              <ArrowUpRight aria-hidden="true" size={18} />
            </a>
            <p className="mt-2 text-sm text-navy/75">Enter your agent code when you sign up.</p>
            <Link
              href={`/renew/sign-up?agent=${encodeURIComponent(referralCode)}`}
              className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-navy/20 px-4 text-sm font-semibold text-navy hover:bg-navy/5"
            >
              Sign up on the website
            </Link>
          </div>
        </article>
      ) : (
        <div className="mx-auto max-w-3xl rounded-2xl border border-navy/10 bg-white p-5 sm:p-8">
          <h2 className="font-lora text-2xl font-bold text-navy">Your AutoDrive invite</h2>
          <p className="mt-3 text-navy/80" role="status">
            {profile === undefined
              ? "Looking up your agent…"
              : "This agent preview is unavailable. You can still get AutoDrive and enter an agent code when you sign up."}
          </p>
          {profile === null && (
            <a href={APP_URL} className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-navy px-5 py-3 font-semibold text-white hover:bg-navy/90">
              Get the AutoDrive app
            </a>
          )}
        </div>
      )}
    </section>
  );
}
