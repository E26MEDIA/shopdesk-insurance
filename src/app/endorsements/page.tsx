"use client";

import { useMemo, useState } from "react";
import { Button, Field, Input, PageHeader, Panel, Select } from "@/components/ui";
import { useStore } from "@/lib/store";
import type { Endorsement } from "@/lib/types";
import { formatDDMMYY, phoneDigits, todayISO } from "@/lib/utils";

type EndorsementForm = Omit<Endorsement, "id" | "createdAt">;
const blankEndorsement = (): EndorsementForm => ({
  date: todayISO(), regNo: "", variant: "", oldOwner: "", newOwner: "",
  newOwnerNumber: "", portal: "", company: "", charges: 0, status: "Pending",
});

export default function EndorsementsPage() {
  const { data, ready, addEndorsement, updateEndorsement, deleteEndorsement } = useStore();
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<EndorsementForm>(blankEndorsement);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data.endorsements || []).filter((entry) => !q || [entry.regNo, entry.variant, entry.oldOwner, entry.newOwner, entry.newOwnerNumber, entry.portal, entry.company, entry.status].join(" ").toLowerCase().includes(q));
  }, [data.endorsements, search]);
  function update<K extends keyof EndorsementForm>(key: K, value: EndorsementForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!form.regNo.trim() || !form.newOwner.trim()) return;
    addEndorsement(form);
    setForm(blankEndorsement());
    setShowForm(false);
  }
  if (!ready) return <p className="text-sm text-slate-600">Loading…</p>;
  return <div>
    <PageHeader title="Endorsements" subtitle="Track ownership-transfer endorsements using the office Excel format." action={<Button onClick={() => { setForm(blankEndorsement()); setShowForm(true); }}>New endorsement</Button>} />
    <Panel className="mb-6"><Field label="Search endorsements"><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Reg no, owner, portal, company…" /></Field></Panel>
    <Panel>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Endorsement list</h2><span className="text-sm text-slate-500">{filtered.length} record{filtered.length === 1 ? "" : "s"}</span></div>
      {filtered.length === 0 ? <p className="text-sm text-slate-600">No endorsements found.</p> : <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="border-b border-slate-200 bg-slate-50"><tr>{["DATE", "REG NO", "VARIENT", "OLD OWNER", "NEW OWNER", "NEW OWNER NUMBER", "PORTAL", "COMPANY", "CHARGES", "STATUS", ""].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium text-slate-600">{h}</th>)}</tr></thead><tbody>{filtered.map((entry) => <tr key={entry.id} className="border-b border-slate-100"><td className="whitespace-nowrap px-3 py-2">{formatDDMMYY(entry.date)}</td><td className="whitespace-nowrap px-3 py-2 font-medium">{entry.regNo}</td><td className="px-3 py-2">{entry.variant}</td><td className="px-3 py-2">{entry.oldOwner}</td><td className="px-3 py-2">{entry.newOwner}</td><td className="px-3 py-2">{entry.newOwnerNumber}</td><td className="px-3 py-2">{entry.portal}</td><td className="px-3 py-2">{entry.company}</td><td className="whitespace-nowrap px-3 py-2">₹{entry.charges.toLocaleString("en-IN")}</td><td className="px-3 py-2"><Select className="min-w-28 !py-1" value={entry.status} onChange={(e) => updateEndorsement(entry.id, { status: e.target.value })}><option>Pending</option><option>In progress</option><option>Completed</option><option>Cancelled</option></Select></td><td className="px-3 py-2"><button type="button" className="text-xs text-red-700 underline" onClick={() => deleteEndorsement(entry.id)}>Delete</button></td></tr>)}</tbody></table></div>}
    </Panel>
    {showForm ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog" aria-modal="true"><Panel className="max-h-[90vh] w-full max-w-4xl overflow-y-auto"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">New endorsement</h2><button type="button" className="text-xl text-slate-500" onClick={() => setShowForm(false)}>×</button></div><form className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={submit}><Field label="Date"><Input type="date" value={form.date} onChange={(e) => update("date", e.target.value)} /></Field><Field label="Reg no *"><Input value={form.regNo} onChange={(e) => update("regNo", e.target.value.toUpperCase())} placeholder="KA01AB1234" /></Field><Field label="Varient"><Input value={form.variant} onChange={(e) => update("variant", e.target.value.toUpperCase())} /></Field><Field label="Old owner"><Input value={form.oldOwner} onChange={(e) => update("oldOwner", e.target.value.toUpperCase())} /></Field><Field label="New owner *"><Input value={form.newOwner} onChange={(e) => update("newOwner", e.target.value.toUpperCase())} /></Field><Field label="New owner number"><Input inputMode="numeric" maxLength={10} value={form.newOwnerNumber} onChange={(e) => update("newOwnerNumber", phoneDigits(e.target.value))} /></Field><Field label="Portal"><Input value={form.portal} onChange={(e) => update("portal", e.target.value)} /></Field><Field label="Company"><Input value={form.company} onChange={(e) => update("company", e.target.value)} /></Field><Field label="Charges"><Input inputMode="decimal" value={form.charges || ""} onChange={(e) => update("charges", Number(e.target.value.replace(/[^\d.]/g, "")) || 0)} /></Field><Field label="Status"><Select value={form.status} onChange={(e) => update("status", e.target.value)}><option>Pending</option><option>In progress</option><option>Completed</option><option>Cancelled</option></Select></Field><div className="flex items-end gap-2"><Button type="submit">Save endorsement</Button><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button></div></form></Panel></div> : null}
  </div>;
}

