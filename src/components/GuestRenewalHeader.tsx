import Image from "next/image";
import Link from "next/link";

export default function GuestRenewalHeader() {
  return <header className="customer-header"><div className="customer-header-inner">
    <Link href="/" aria-label="AutoDrive home"><Image src="/images/logo-full.png" alt="AutoDrive" width={145} height={48} priority /></Link>
    <div className="flex items-center gap-2 sm:gap-3" role="group" aria-label="Account">
      <Link className="customer-link inline-flex min-h-11 items-center px-2 text-sm" href="/renew/sign-in">Sign in</Link>
      <Link className="inline-flex min-h-11 items-center rounded-lg bg-navy px-3 text-sm font-semibold text-white" href="/renew/sign-up">Register</Link>
    </div>
  </div></header>;
}
