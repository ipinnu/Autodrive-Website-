"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import Link from "next/link";
import { getFirebaseClient } from "@/lib/firebase";
import { customerApi, downloadCustomerFile } from "@/lib/customer-checkout";
import { errorMessage } from "@/lib/customer-errors";

type Item = { id: string; label: string; reason: string };
type Task = { orderId: string; agentId: string; items: Item[] };
type Reservation = { orderId: string; item: Item; whatsappUrl: string; message: string; hasFile: boolean };

export default function WhatsAppFollowUps() {
  const [user, setUser] = useState<User | null>();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reserved, setReserved] = useState<Reservation>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const firebase = getFirebaseClient();
    if (!firebase) { setUser(null); return; }
    return onAuthStateChanged(firebase.auth, setUser);
  }, []);

  async function refresh() {
    try { setTasks((await customerApi<{ tasks: Task[] }>("pilot/follow-ups", {})).tasks); }
    catch (failure) { setError(errorMessage(failure, "Couldn’t load WhatsApp follow-ups.")); }
  }

  useEffect(() => { if (user) void refresh(); }, [user]);

  async function reserve(orderId: string, item: Item) {
    setBusy(true);
    setError("");
    try {
      const result = await customerApi<Omit<Reservation, "orderId" | "item">>("pilot/follow-ups", { orderId, itemId: item.id, action: "claim" });
      setReserved({ orderId, item, ...result });
    } catch (failure) { setError(errorMessage(failure, "Couldn’t reserve the follow-up.")); }
    finally { setBusy(false); }
  }

  async function finish(action: "sent" | "release") {
    if (!reserved) return;
    setBusy(true);
    setError("");
    try {
      await customerApi("pilot/follow-ups", { orderId: reserved.orderId, itemId: reserved.item.id, action });
      setReserved(undefined);
      await refresh();
    } catch (failure) { setError(errorMessage(failure, "Couldn’t save the follow-up.")); }
    finally { setBusy(false); }
  }

  return <main className="container-wide section-padding">
    <Link href="/dashboard" className="text-sm font-semibold text-navy underline">Back to dashboard</Link>
    <h1 className="mt-3 font-lora text-3xl font-bold text-navy">WhatsApp follow-ups</h1>
    {user === undefined ? <p role="status">Loading your session…</p> : !user ? <p><Link href="/dashboard" className="text-navy underline">Sign in to your agent dashboard</Link></p> : <>
      <button onClick={() => { setError(""); void refresh(); }} className="mt-4 rounded border px-4 py-2">Refresh</button>
      {reserved && <section className="mt-5 rounded-lg border bg-white p-4" aria-label="Reserved follow-up">
        <h2 className="font-semibold">{reserved.item.label}</h2>
        <p className="my-2 whitespace-pre-wrap break-words">{reserved.message}</p>
        {reserved.item.reason === "check_whatsapp_delivery" && <p className="my-2">Check the chat for an earlier copy before sending.</p>}
        <div className="flex flex-wrap gap-3">
          <a className="rounded bg-navy px-3 py-2 text-white" href={reserved.whatsappUrl} target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
          {reserved.hasFile && <button className="rounded border px-3 py-2" onClick={() => void downloadCustomerFile("pilot/follow-ups", {
            orderId: reserved.orderId, itemId: reserved.item.id, action: "file",
          }, `AutoDrive-${reserved.orderId}`).catch((failure) => setError(errorMessage(failure, "Couldn’t download the file.")))}>Download file</button>}
          <button disabled={busy} onClick={() => void finish("sent")} className="rounded border px-3 py-2">Mark sent</button>
          <button disabled={busy} onClick={() => void finish("release")} className="rounded border px-3 py-2">Release</button>
        </div>
      </section>}
      {error && <p role="alert" className="mt-4 text-red-800">{error}</p>}
      <div className="mt-5 space-y-4">
        {tasks.map((task) => <section key={task.orderId} className="rounded-lg border bg-white p-4">
          <h2 className="break-all font-semibold">{task.orderId}</h2>
          <p className="text-sm">Assigned to {task.agentId}</p>
          <ul className="mt-3 space-y-2">
            {task.items.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3">
              {item.label}<button disabled={busy || Boolean(reserved)} onClick={() => void reserve(task.orderId, item)}
                className="rounded border px-3 py-2">Reserve follow-up</button>
            </li>)}
          </ul>
        </section>)}
        {!tasks.length && !error && <p>No open follow-ups.</p>}
      </div>
    </>}
  </main>;
}
