"use client";

import { doc, getDocFromServer } from "firebase/firestore";
import { useEffect, useState } from "react";
import Link from "next/link";
import { logReferralVisit, startReferralVisit, type AgentReferralVisit } from "@/lib/agent-referral-visit";
import { getFirebaseClient } from "@/lib/firebase";

const APP_URL = "https://play.google.com/store/apps/details?id=com.ipinnu.AutodriveNew";

type PublicAgent = {
  name: string;
  agentId?: string;
  photoUrl?: string;
  credentials?: string;
  experience?: string;
};

function InvitePhoto({ photoUrl, name }: { photoUrl?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().split(/\s+/).slice(0, 2)
    .map((word) => Array.from(word)[0]).join("").toUpperCase();

  return (
    <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-navy text-xl font-semibold text-white">
      {photoUrl?.startsWith("https://") && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Approved photos can come from different HTTPS hosts.
        <img src={photoUrl} alt="" referrerPolicy="no-referrer"
          className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : <span aria-hidden="true">{initials}</span>}
    </div>
  );
}

export default function AgentInvite({ code }: { code: string }) {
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
          experience: typeof data.experience === "string" ? data.experience.trim() : undefined,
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
    <section aria-label="Agent invite" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-sm sm:p-8">
        {profile === undefined ? (
          <p role="status">Looking up your agent…</p>
        ) : profile === null ? (
          <p role="status">This agent preview is unavailable. You can still get AutoDrive and enter an agent code when you sign up.</p>
        ) : (
          <>
            <h2 className="mb-4 font-lora text-2xl font-bold text-navy">Meet your agent</h2>
            <div className="flex items-center gap-4">
              <InvitePhoto photoUrl={profile.photoUrl} name={profile.name} />
              <p className="min-w-0 break-words text-xl font-semibold text-navy">{profile.name}</p>
            </div>
            {(profile.credentials || profile.experience) && (
              <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
                {profile.credentials && <div><dt className="font-semibold text-navy">Credentials</dt><dd className="break-words">{profile.credentials}</dd></div>}
                {profile.experience && <div><dt className="font-semibold text-navy">Experience</dt><dd className="break-words">{profile.experience}</dd></div>}
              </dl>
            )}
            <p className="mt-5 text-sm font-semibold text-navy">Agent ID</p>
            <p className="select-all break-all font-mono text-sm text-navy">{profile.agentId ?? lookupId}</p>
          </>
        )}
        <p className="my-5 text-sm">The app is the easiest way to sign up, renew your vehicle documents, and track your requests.</p>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <a href={APP_URL} onClick={() => { if (visit) void logReferralVisit("store", visit); }} className="rounded-lg bg-navy px-4 py-3 text-center font-semibold text-white hover:bg-navy/90">
            Get the AutoDrive app
          </a>
          {profile && (
            <Link href={`/renew/sign-up?agent=${encodeURIComponent(referralCode)}`}
              className="rounded-lg border border-navy/20 px-4 py-3 text-center font-semibold text-navy hover:bg-navy/5">
              Sign up on the website
            </Link>
          )}
          {profile && (
            <button type="button" onClick={copyAgentCode}
              className="rounded-lg border border-navy/20 px-4 py-3 text-center font-semibold text-navy hover:bg-navy/5">
              Copy agent code
            </button>
          )}
        </div>
        {profile && <p role="status" className="mt-3 text-sm">{copyStatus}</p>}
      </div>
    </section>
  );
}
