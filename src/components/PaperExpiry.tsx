import { normalizeExpiry } from "@/lib/customer";

const dateFormat = new Intl.DateTimeFormat("en-NG", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export const roadworthinessInspectionCopy =
  "For Roadworthiness, AutoDrive books your inspection slot. Attend on your scheduled date. We’ll guide you if repairs or a retest are needed.";

export default function PaperExpiry({ value }: { value?: string | null }) {
  const date = normalizeExpiry(value);
  if (date === "Not Set") return null;
  return <time className="block text-sm text-slate-600" dateTime={date}>Expires {dateFormat.format(new Date(date))}</time>;
}
