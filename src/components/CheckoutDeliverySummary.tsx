import { CalendarDays, MapPin } from "lucide-react";
import type { Address } from "@/lib/customer-checkout";
import { calendarDate } from "./DeliveryDatePicker";

const dateFormat = new Intl.DateTimeFormat("en-NG", { dateStyle: "full" });

export default function CheckoutDeliverySummary({ address, date, onEdit, disabled }: {
  address: Address; date: string; onEdit?: () => void; disabled?: boolean;
}) {
  return <section className="customer-section">
    <div className="flex items-baseline justify-between gap-4">
      <h2>Delivery details</h2>
      {onEdit && <button type="button" className="customer-link customer-small" disabled={disabled} onClick={onEdit}>Edit delivery details</button>}
    </div>
    <dl className="mt-2 space-y-3">
      <div className="flex items-start gap-2"><MapPin size={18} aria-hidden="true" className="shrink-0" />
        <div><dt className="font-semibold">Delivery address</dt><dd>{address.formatted}</dd></div>
      </div>
      <div className="flex items-start gap-2"><CalendarDays size={18} aria-hidden="true" className="shrink-0" />
        <div><dt className="font-semibold">Delivery date</dt><dd><time dateTime={date}>{dateFormat.format(calendarDate(date))}</time></dd></div>
      </div>
    </dl>
  </section>;
}
