import GuestRenewalHeader from "@/components/GuestRenewalHeader";
import PlateCheckSection from "@/components/PlateCheckSection";

export default function RenewalPlateCheckPage() {
  return <div className="customer">
    <GuestRenewalHeader />
    <main className="mx-auto w-full max-w-3xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
      <PlateCheckSection renewal />
    </main>
  </div>;
}
