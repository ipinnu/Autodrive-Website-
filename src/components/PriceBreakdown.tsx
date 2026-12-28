import PaperExpiry, { roadworthinessInspectionCopy } from "./PaperExpiry";
import type { Vehicle } from "@/lib/customer";
import { money, type Quote } from "@/lib/customer-checkout";

export default function PriceBreakdown({ quote, vehicles }: { quote: Quote; vehicles: Vehicle[] }) {
  return <><ul className="customer-price-lines">{quote.selectedDocuments.map((d) => <li key={`${d.carId}/${d.documentId}`}><div><strong>{d.documentId}</strong><span>{d.car}</span><PaperExpiry value={vehicles.find((car) => car.carId === d.carId)?.documents.find((document) => document.id === d.documentId)?.expiration} /></div><strong>{money(d.customerPriceNGN)}</strong></li>)}</ul>
    {quote.selectedDocuments.some((document) => document.documentId === "Road Worthiness") && <p className="customer-small">{roadworthinessInspectionCopy}</p>}
    <div className="customer-price-delivery"><span>Delivery <small>Once for your order</small></span><strong>{money(quote.logisticsFeeNGN)}</strong></div>
    <div className="customer-price-total"><span>Total payable</span><strong>{money(quote.amount)}</strong></div>
  </>;
}
