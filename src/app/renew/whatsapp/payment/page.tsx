import GuestRenewalHeader from "@/components/GuestRenewalHeader";

export default function WhatsAppPaymentReturn() {
  const number = process.env.WHATSAPP_PUBLIC_NUMBER?.trim() ?? "";
  const chat = /^\d{8,15}$/.test(number) ? `https://wa.me/${number}?text=STATUS` : null;
  return <div className="customer">
    <GuestRenewalHeader />
    <main className="customer-main">
      <section className="customer-card customer-narrow mt-0">
        <h1>Check your renewal in WhatsApp</h1>
        <p>Return to your AutoDrive chat for payment confirmation and your receipt.</p>
        {chat && <a href={chat} className="customer-primary customer-full">Open WhatsApp</a>}
      </section>
    </main>
  </div>;
}
