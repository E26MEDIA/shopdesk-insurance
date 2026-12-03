"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Button,
  Field,
  Input,
  PageHeader,
  Panel,
  Select,
  Stat,
  Textarea,
} from "@/components/ui";
import { DateRangeBar, type DateRangePreset } from "@/components/DateRangeBar";
import { DownloadMenu } from "@/components/DownloadMenu";
import { DecimalInput } from "@/components/DecimalInput";
import { useStore } from "@/lib/store";
import { downloadMonthlyPdf } from "@/lib/monthlyPdf";
import { downloadMonthlyExcel } from "@/lib/excelDownload";
import { cashPosition, isFullMonth, portalPoRows, REPORT_HEADERS, sheetCells, sheetRows, sheetTotals, tdsByPortal } from "@/lib/ledger";
import { customerCredit, expenseCategory, isCreditPayment, roundMoney, type ExpenseCategory } from "@/lib/types";
import { advanceTypeLabel, dateKey, formatDDMMYY, formatINR, inDateRange, monthRange, todayISO } from "@/lib/utils";
import { printPage } from "@/lib/persist";
import { requireOfficeAdminPin } from "@/lib/persist";
import { appConfirm } from "@/lib/appDialog";
import { composeReportEmail, REPORT_EMAIL, reportMailBody, reportMailSubject } from "@/lib/reportEmail";
import { ReportPrintLayout } from "@/components/PrintLayouts";

function spanFromDates(dates: string[], today: string): { from: string; to: string } {
  if (!dates.length) {
    return { from: `${today.slice(0, 8)}01`, to: today };
  }
  const latest = dates[dates.length - 1];
  return { from: dates[0], to: latest > today ? latest : today };
}

export default function ReportsPage() {
  const { data, ready, addExpense, deleteExpense, deleteAdvance, deletePuc, setCashOpening, addOpeningEntry, deleteOpeningEntry, seedSampleData, resetDemo } = useStore();
  const [openingKind, setOpeningKind] = useState<string>("investment");
  const [openingBalanceAmount, setOpeningBalanceAmount] = useState("");
  const [openingArrearsAmount, setOpeningArrearsAmount] = useState("");
  const [arrearsSign, setArrearsSign] = useState<"+" | "-">("+");
  const [showOpeningDetails, setShowOpeningDetails] = useState(true);
  const [showInvestmentDetails, setShowInvestmentDetails] = useState(true);
  const [openingAmount, setOpeningAmount] = useState("");
  const [openingNote, setOpeningNote] = useState("");
  const [deductionAmount, setDeductionAmount] = useState("");
  const [deductionNote, setDeductionNote] = useState("");
  const [showDeductionDetails, setShowDeductionDetails] = useState(false);
  const today = todayISO();
  const [preset, setPreset] = useState<DateRangePreset>("all");
  const [customFrom, setCustomFrom] = useState<string | null>(null);
  const [customTo, setCustomTo] = useState<string | null>(null);
  const [openingDay, setOpeningDay] = useState(today);
  const [showExpenses, setShowExpenses] = useState(false);
  const [showCreditDetails, setShowCreditDetails] = useState(false);
  const [expandedCreditId, setExpandedCreditId] = useState<string | null>(null);
  const [showPucDetails, setShowPucDetails] = useState(false);
  const [showArrearsDetails, setShowArrearsDetails] = useState(false);
  const [showAdvanceDetails, setShowAdvanceDetails] = useState(false);
  const [showAllCashHistory, setShowAllCashHistory] = useState(false);
  const [selectedExpenseCategory, setSelectedExpenseCategory] = useState<"house" | "office" | "partner">("office");
  const detailsRef = useRef<HTMLDivElement>(null);
  const expenseDetailsRef = useRef<HTMLDivElement>(null);

  const allDates = useMemo(
    () =>
      [
        ...data.policies.filter((p) => p.confirmed).map((p) => p.date),
        ...data.pucEntries.map((p) => p.date),
        ...(data.expenses || []).map((e) => e.date),
      ]
        .filter(Boolean)
        .sort(),
    [data.policies, data.pucEntries, data.expenses],
  );
  const dataRange = useMemo(() => spanFromDates(allDates, today), [allDates, today]);
  const from = preset === "all" ? dataRange.from : customFrom || dataRange.from;
  const to = preset === "all" ? dataRange.to : customTo || dataRange.to;
  const savedOpening = (data.cashOpenings || []).find((entry) => dateKey(entry.date) === openingDay);
  const outstandingCredits = useMemo(
    () => data.policies
      .filter((policy) => policy.confirmed && (!to || dateKey(policy.date) <= dateKey(to)) && customerCredit(policy) > 0)
      .map((policy) => ({ policy, amount: customerCredit(policy) }))
      .sort((a, b) => b.amount - a.amount),
    [data.policies, to],
  );
  const cashHistory = useMemo(() => {
    const days = new Set<string>();
    (data.cashOpenings || []).forEach((entry) => days.add(dateKey(entry.date)));
    (data.openingEntries || []).forEach((entry) => days.add(dateKey(entry.date)));
    return [...days].filter(Boolean).sort().reverse().map((day) => ({
      day,
      opening: (data.cashOpenings || []).find((entry) => dateKey(entry.date) === day),
      entries: (data.openingEntries || []).filter((entry) => dateKey(entry.date) === day && !(/customer\s*advance/i.test(entry.kind) || /advance/i.test(entry.description || "") || /^puc$/i.test(entry.kind))),
    }));
  }, [data.cashOpenings, data.openingEntries]);
  const arrearsHistory = useMemo(
    () => (data.cashOpenings || [])
      .filter((entry) => inDateRange(entry.date, from, to) && Number(entry.arrears || 0) !== 0)
      .sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date))),
    [data.cashOpenings, from, to],
  );

  const pucProfitEntries = useMemo(() => {
    const pucRows = (data.pucEntries || [])
      .filter((entry) => inDateRange(entry.date, from, to))
      .map((entry) => ({
        id: `puc-${entry.id}`, rawId: entry.id, entryType: "puc" as const,
        day: dateKey(entry.date),
        source: "PUC Entry",
        detail: entry.clientName || entry.regNo || entry.notes || "PUC income",
        amount: entry.amount || 0,
      }));
    const openingRows = (data.openingEntries || [])
      .filter((entry) => entry.kind.trim().toLowerCase() === "puc" && inDateRange(entry.date, from, to))
      .map((entry) => ({
        id: `opening-puc-${entry.id}`, rawId: entry.id, entryType: "opening" as const,
        day: dateKey(entry.date),
        source: "Opening PUC",
        detail: entry.description || "PUC income",
        amount: entry.amount || 0,
      }));
    return [...pucRows, ...openingRows].sort((a, b) => b.day.localeCompare(a.day) || a.source.localeCompare(b.source));
  }, [data.pucEntries, data.openingEntries, from, to]);

  const customerAdvanceEntries = useMemo(() => {
    const advances = (data.advances || [])
      .filter((entry) => (!to || dateKey(entry.date) <= dateKey(to)) && /customer|advance/i.test(entry.kind))
      .map((entry) => {
        const used = data.policies.reduce(
          (sum, policy) => sum + (policy.customerPayments || [])
            .filter((payment) => payment.advanceId === entry.id)
            .reduce((total, payment) => total + (payment.amount || 0), 0),
          0,
        );
        return {
          id: `advance-${entry.id}`,
          rawId: entry.id,
          entryType: "advance" as const,
          day: dateKey(entry.date),
          person: entry.customerName || entry.description || entry.regNo || entry.phone || "Customer",
          source: entry.kind,
          amount: entry.amount || 0,
          available: Math.max(0, (entry.amount || 0) - used),
        };
      });
    const opening = (data.openingEntries || [])
      .filter((entry) => (!to || dateKey(entry.date) <= dateKey(to)) && (/customer\s*advance/i.test(entry.kind) || /advance/i.test(entry.description || "")))
      .map((entry) => {
        const used = data.policies.reduce(
          (sum, policy) => sum + (policy.customerPayments || [])
            .filter((payment) => payment.openingAdvanceId === entry.id)
            .reduce((total, payment) => total + (payment.amount || 0), 0),
          0,
        );
        return { id: `opening-advance-${entry.id}`, rawId: entry.id, entryType: "opening" as const, day: dateKey(entry.date), person: entry.description || "Customer", source: "Customer Advance received", amount: entry.amount || 0, available: Math.max(0, (entry.amount || 0) - used) };
      });
    return [...advances, ...opening].sort((a, b) => b.day.localeCompare(a.day));
  }, [data.advances, data.openingEntries, data.policies, to]);
  const customerAdvanceTotal = useMemo(
    () => roundMoney(customerAdvanceEntries.reduce((sum, entry) => sum + entry.amount, 0)),
    [customerAdvanceEntries],
  );
  const doubleEntryTotal = useMemo(
    () => roundMoney((data.openingEntries || [])
      .filter((entry) => inDateRange(entry.date, from, to) && /^deduction$/i.test(entry.kind))
      .reduce((sum, entry) => sum + Math.abs(entry.amount || 0), 0)),
    [data.openingEntries, from, to],
  );

  function applyPreset(next: DateRangePreset) {
    setPreset(next);
    if (next === "all") {
      setCustomFrom(null);
      setCustomTo(null);
      return;
    }
    if (next === "today") {
      setCustomFrom(today);
      setCustomTo(today);
      return;
    }
    if (next === "this_month") {
      const range = monthRange(0);
      setCustomFrom(range.from);
      setCustomTo(range.to);
      return;
    }
    if (next === "last_month") {
      const range = monthRange(-1);
      setCustomFrom(range.from);
      setCustomTo(range.to);
    }
  }

  function changeFrom(value: string) {
    if (!value) return;
    setPreset("custom");
    setCustomFrom(value);
    setCustomTo((prev) => {
      const currentTo = prev || dataRange.to;
      return value > currentTo ? value : currentTo;
    });
  }

  function changeTo(value: string) {
    if (!value) return;
    setPreset("custom");
    setCustomTo(value);
    setCustomFrom((prev) => {
      const currentFrom = prev || dataRange.from;
      return value < currentFrom ? value : currentFrom;
    });
  }

  function changeOpeningDay(value: string) {
    if (!value) return;
    setOpeningDay(value);
    setOpeningBalanceAmount("");
    setOpeningArrearsAmount("");
  }

  function showOpeningDay() {
    setPreset("custom");
    setCustomFrom(openingDay);
    setCustomTo(openingDay);
  }

  function openExpenseDetails(category: "house" | "office" | "partner") {
    setSelectedExpenseCategory(category);
    setShowExpenses(true);
    requestAnimationFrame(() => expenseDetailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  const policies = useMemo(
    () => data.policies.filter((p) => p.confirmed && inDateRange(p.date, from, to)),
    [data.policies, from, to],
  );
  const puc = useMemo(
    () => data.pucEntries.filter((p) => inDateRange(p.date, from, to)),
    [data.pucEntries, from, to],
  );
  const expenses = useMemo(
    () => (data.expenses || []).filter((e) => inDateRange(e.date, from, to)),
    [data.expenses, from, to],
  );
  const houseExpenses = useMemo(
    () => expenses.filter((e) => expenseCategory(e) === "house"),
    [expenses],
  );
  const officeExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        const category = expenseCategory(e);
        return category === "office" || category === "puc";
      }),
    [expenses],
  );
  const partnerExpenses = useMemo(
    () => expenses.filter((e) => expenseCategory(e) === "partner"),
    [expenses],
  );
  const outsideRange = useMemo(() => {
    return data.policies.filter((p) => p.confirmed && !inDateRange(p.date, from, to)).length;
  }, [data.policies, from, to]);

  const summary = useMemo(() => {
    const cash = cashPosition(data, from, to);
    const portals = portalPoRows(data, to);
    const portalPending = roundMoney(portals.reduce((sum, portal) => sum + portal.pending, 0));
    const rows = sheetRows({
      policies,
      expenses,
      receipts: (data.portalReceipts || []).filter((receipt) => inDateRange(receipt.date, from, to)),
      pucEntries: puc,
      advances: (data.advances || []).filter((entry) => inDateRange(entry.date, from, to)),
      opening: cash.opening,
      closing: cash.closing,
    });
    const credit = roundMoney(outstandingCredits.reduce((sum, item) => sum + item.amount, 0));
    const oldBalanceReceived = (data.openingEntries || [])
      .filter((entry) => inDateRange(entry.date, from, to) && entry.kind.trim().toLowerCase() === "old portal po")
      .reduce((sum, entry) => sum + (entry.amount || 0), 0);
    const paymentByMode = new Map<string, number>();
    for (const policy of policies) {
      const parts = (policy.customerPayments || []).filter(
        (part) => part.mode && part.amount > 0 && !isCreditPayment(part.mode),
      );
      const payments = parts.length
        ? parts
        : policy.paymentMode && policy.received
          ? [{ mode: policy.paymentMode, amount: policy.received }]
          : [];
      for (const part of payments) {
        paymentByMode.set(part.mode, (paymentByMode.get(part.mode) || 0) + part.amount);
      }
      const creditAmount = customerCredit(policy);
      if (creditAmount > 0) {
        paymentByMode.set("Credit", (paymentByMode.get("Credit") || 0) + creditAmount);
      }
    }

    return {
      count: policies.length,
      cash,
      rows,
      portals,
      portalPending,
      companyTds: tdsByPortal(policies),
      totals: sheetTotals(rows),
      credit,
      oldBalanceReceived: roundMoney(oldBalanceReceived),
      received: policies.reduce((sum, policy) => sum + (policy.received || 0), 0),
      paymentByMode: [...paymentByMode.entries()]
        .map(([mode, amount]) => ({ mode, amount }))
        .sort((a, b) => {
          if (isCreditPayment(a.mode) !== isCreditPayment(b.mode)) {
            return isCreditPayment(a.mode) ? 1 : -1;
          }
          return b.amount - a.amount;
        }),
    };
  }, [data, policies, expenses, puc, from, to]);

  useEffect(() => {
    if (openingArrearsAmount === "") {
      setArrearsSign((savedOpening?.arrears ?? summary.cash.arrears) < 0 ? "-" : "+");
    }
  }, [openingArrearsAmount, savedOpening, summary.cash.arrears]);

  if (!ready) return <p className="text-sm text-slate-600">Loading…</p>;

  function monthLabel() {
    return from.slice(0, 7) === to.slice(0, 7)
      ? new Date(`${from.slice(0, 7)}-01`).toLocaleString("en-IN", {
          month: "long",
          year: "numeric",
        })
      : `${from} to ${to}`;
  }

  function downloadPdf() {
    void downloadMonthlyPdf({
      monthLabel: monthLabel(),
      from,
      to,
      data,
    });
  }

  function downloadExcel() {
    void downloadMonthlyExcel({
      monthLabel: monthLabel(),
      from,
      to,
      data,
    });
  }

  async function sendEmail() {
    try {
      const pdf = await downloadMonthlyPdf({
        monthLabel: monthLabel(),
        from,
        to,
        data,
        date: to || from,
        silent: true,
      });
      const excel = await downloadMonthlyExcel({
        monthLabel: monthLabel(),
        from,
        to,
        data,
        date: to || from,
        silent: true,
      });
      const files = [pdf?.path, excel?.path].filter(Boolean) as string[];
      await composeReportEmail({
        subject: reportMailSubject("report", from, to),
        text: reportMailBody({
          kind: "report",
          from,
          to,
          files,
        }),
        files,
      });
      alert(`Report email opened for ${REPORT_EMAIL}. Send it from your mail app.`);
    } catch (err) {
      console.error(err);
      alert(
        `Could not open the report email.\n${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  function showAllDates() {
    applyPreset("all");
  }

  return (
    <div className="print-page">
      <PageHeader
        title="Reports"
        subtitle="Opening includes investments, payouts and advances received. PUC expenses are deducted from the closing balance. Estimated profit is company profit minus TDS and discount."
        action={
          <div className="flex flex-wrap gap-2">
            <DownloadMenu
              items={[
                { label: "Download PDF", onClick: downloadPdf },
                { label: "Download Excel", onClick: downloadExcel },
              ]}
            />
            <Button type="button" variant="secondary" onClick={() => void printPage()}>
              Print report
            </Button>
            <Button type="button" variant="secondary" onClick={() => void sendEmail()}>
              Send to email
            </Button>
            <Button type="button" variant="secondary" onClick={() => seedSampleData()}>
              Add demo test data
            </Button>
            <Button type="button" className="!bg-red-700 hover:!bg-red-800" onClick={async () => {
              if (await appConfirm("Clear insurance, cash, expenses, clients and advances? Leads, claims, endorsements, admin lists and form settings will be kept.", { title: "Reset operational data" })) {
                await resetDemo();
              }
            }}>
              Reset operational data
            </Button>
          </div>
        }
      />

      <DateRangeBar
        from={from}
        to={to}
        preset={preset}
        onPreset={applyPreset}
        onFrom={changeFrom}
        onTo={changeTo}
        extra={
          outsideRange > 0 ? (
            <p className="text-sm text-amber-800">
              {outsideRange} insurance entr
              {outsideRange === 1 ? "y is" : "ies are"} outside this date range
              (profit not included).{" "}
              <button type="button" className="underline" onClick={showAllDates}>
                Show all dates
              </button>
            </p>
          ) : null
        }
      />

      <Panel className="mb-6 border-emerald-200 bg-gradient-to-br from-white to-emerald-50/60">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div><h2 className="text-lg font-bold text-[#0f3d3e]">Cash flow</h2><p className="text-sm text-slate-600">Closing = opening + arrears adjustment + actual customer cash + PUC income + portal receipts − company payments − partner share − expenses. Arrears is kept separate from opening balance.</p></div>
          <Button type="button" variant="secondary" className="!py-1.5 text-xs" onClick={() => { setShowExpenses(true); detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>View detailed</Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-3">
          <Stat label="Opening balance" value={formatINR(summary.cash.opening)} valueClassName="text-emerald-800" className="border-emerald-200 bg-emerald-50" />
          <Stat onClick={() => setShowArrearsDetails((value) => !value)} label="Arrears adjustment" value={formatINR(summary.cash.arrears)} valueClassName={summary.cash.arrears < 0 ? "text-red-800" : "text-amber-800"} className="border-amber-200 bg-amber-50" />
          <Stat label="Closing balance" value={formatINR(summary.cash.closing)} valueClassName="text-blue-800" className="border-blue-200 bg-blue-50" />
          <Stat label="Total profit" value={formatINR(summary.cash.totalProfit)} valueClassName="text-emerald-900" className="border-emerald-300" />
          <Stat label="Ins Extra PO" value={formatINR(summary.cash.insExtra)} valueClassName="text-emerald-800" className="border-emerald-200 bg-emerald-50" />
          <Stat onClick={() => setShowPucDetails((value) => !value)} label="PUC profit" value={formatINR(summary.cash.pucIncome)} valueClassName="text-emerald-800" className="border-emerald-200 bg-emerald-50" />
          <Stat label="Total Discount" value={formatINR(summary.totals.discount)} valueClassName="text-amber-800" className="border-amber-200 bg-amber-50" />
          <Stat label="Portal PO" value={formatINR(summary.cash.poReceived)} valueClassName="text-blue-800" className="border-blue-200 bg-blue-50" />
          <Stat label="Portal PO pending" value={formatINR(summary.portalPending)} valueClassName="text-amber-800" className="border-amber-200 bg-amber-50" />
          <Stat onClick={() => setShowAdvanceDetails((value) => !value)} label="Customer advance" value={formatINR(customerAdvanceTotal)} valueClassName="text-emerald-800" className="border-emerald-200 bg-emerald-50" />
          <button type="button" onClick={() => setShowCreditDetails((value) => !value)} className="text-left">
            <Stat label="Total outstanding credit" value={formatINR(summary.credit)} valueClassName="text-amber-800" className="border-amber-200 bg-amber-50" />
          </button>
          <Stat onClick={() => setShowDeductionDetails((value) => !value)} label="Total double entry" value={formatINR(doubleEntryTotal)} valueClassName="text-red-800" className="border-red-200 bg-red-50" hint="Tap to view deduction entries" />
          <Stat onClick={() => openExpenseDetails("office")} label="Shop expense" value={formatINR(summary.cash.office)} valueClassName="text-red-800" className="border-red-200" hint="Tap to view or delete shop entries" />
          <Stat onClick={() => openExpenseDetails("house")} label="House expense" value={formatINR(summary.cash.house)} valueClassName="text-red-800" className="border-red-200" hint="Tap to view or delete house entries" />
          <Stat onClick={() => openExpenseDetails("partner")} label="Partner share" value={formatINR(-Math.abs(summary.cash.partner))} valueClassName="text-red-800" className="border-red-200" hint="Tap to view or delete partner entries" />
        </div>
        {showCreditDetails ? (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold text-amber-950">Outstanding credit by customer</h3>
              <span className="text-xs text-amber-900">{outstandingCredits.length} customer{outstandingCredits.length === 1 ? "" : "s"}</span>
            </div>
            {outstandingCredits.length ? (
              <div className="divide-y divide-amber-200 rounded border border-amber-200 bg-white">
                {outstandingCredits.map(({ policy, amount }) => (
                    <div key={policy.id} className="px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button type="button" className="font-semibold text-[#0f3d3e] underline" onClick={() => setExpandedCreditId((current) => current === policy.id ? null : policy.id)}>{policy.clientName || "Unnamed customer"}</button>
                      <span className="ml-2 text-slate-600">{policy.regNo || "No vehicle"}</span>
                      <span className="font-semibold text-red-800">{formatINR(amount)} pending</span>
                    </div>
                    {expandedCreditId === policy.id ? (
                      <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Payment history</p>
                        {(policy.customerPayments || []).length ? (
                          <div className="space-y-1 text-xs text-slate-700">
                            {policy.customerPayments.map((payment) => (
                              <div key={payment.id} className="flex items-center justify-between gap-3">
                                <span>{payment.mode} · {formatDDMMYY(payment.receivedOn || policy.date)}</span>
                                <span className={isCreditPayment(payment.mode) ? "font-semibold text-red-700" : "font-semibold text-emerald-700"}>{formatINR(payment.amount)}</span>
                              </div>
                            ))}
                          </div>
                        ) : <p className="text-xs text-slate-500">No installment payments recorded.</p>}
                        <Link href={`/insurance/${policy.id}`} className="mt-2 inline-block text-xs font-medium text-[#0f3d3e] underline">Open policy to add credit installment</Link>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-amber-900">No outstanding customer credit in this date range.</p>}
          </div>
        ) : null}
        {showPucDetails ? (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold text-emerald-950">PUC profit entries</h3>
              <span className="text-xs text-emerald-900">{pucProfitEntries.length} entr{pucProfitEntries.length === 1 ? "y" : "ies"}</span>
            </div>
            {pucProfitEntries.length ? (
              <div className="divide-y divide-emerald-100 rounded-lg border border-emerald-200 bg-white">
                {pucProfitEntries.map(({ id, rawId, entryType, day, source, detail, amount }) => (
                  <div key={id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="text-slate-700"><span className="font-medium">{formatDDMMYY(day)}</span><span className="ml-2 text-xs text-slate-500">{source} · {detail}</span></span>
                    <span className="flex items-center gap-3"><span className="font-semibold text-emerald-800">{formatINR(amount)}</span><button type="button" className="text-xs text-red-700 underline" onClick={() => void (async () => { if (await requireOfficeAdminPin("delete a PUC entry")) { if (entryType === "puc") deletePuc(rawId); else deleteOpeningEntry(rawId); } })()}>Delete</button></span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-emerald-900">No PUC profit in this date range.</p>}
          </div>
        ) : null}
        {showAdvanceDetails ? (
          <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold text-sky-950">Customer advance details</h3>
              <span className="text-xs text-sky-900">{customerAdvanceEntries.length} entr{customerAdvanceEntries.length === 1 ? "y" : "ies"}</span>
            </div>
            {customerAdvanceEntries.length ? (
              <div className="divide-y divide-sky-100 rounded-lg border border-sky-200 bg-white">
                {customerAdvanceEntries.map(({ id, rawId, entryType, day, person, source, amount, available }) => (
                  <div key={id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="text-slate-700"><span className="font-medium">{person}</span><span className="ml-2 text-xs text-slate-500">{formatDDMMYY(day)} · {source}</span></span>
                    <span className="flex items-center gap-3"><span className="font-semibold text-sky-800">{formatINR(amount)}</span>{available > 0 ? <Link href={`/insurance/new?${entryType === "advance" ? "advanceId" : "openingAdvanceId"}=${encodeURIComponent(rawId)}&advanceAmount=${encodeURIComponent(String(available))}&advancePerson=${encodeURIComponent(person)}`} className="text-xs font-semibold text-[#0f3d3e] underline">Make insurance policy</Link> : null}<button type="button" className="text-xs text-red-700 underline" onClick={() => void (async () => { if (await requireOfficeAdminPin("delete a customer advance")) { if (entryType === "advance") deleteAdvance(rawId); else deleteOpeningEntry(rawId); } })()}>Delete</button></span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-sky-900">No customer advances in this date range.</p>}
          </div>
        ) : null}
        {showArrearsDetails ? (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="font-semibold text-amber-950">Arrears adjustment details</h3>
              <span className="text-xs text-amber-900">Opening balance adjustment</span>
            </div>
            <div className="space-y-2 rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm">
              {arrearsHistory.length ? arrearsHistory.map((entry) => (
                <div key={entry.id} className="flex items-center justify-between gap-3 border-b border-amber-100 pb-2 last:border-0 last:pb-0">
                  <span className="text-slate-700">{formatDDMMYY(entry.date) || entry.date} · Opening balance {formatINR(entry.amount)}</span>
                  <span className="font-semibold text-amber-800">{formatINR(entry.arrears || 0)}</span>
                </div>
              )) : <p className="text-slate-600">No arrears for these dates.</p>}
              <p className="mt-1 text-xs text-slate-500">Each arrears adjustment applies only to its own date. Opening balance stays separate.</p>
            </div>
          </div>
        ) : null}
        <p className="mt-4 rounded-lg border border-slate-200 bg-white/70 px-3 py-2 text-xs text-slate-600">
          Cash movement: {formatINR(summary.cash.customerReceived)} customer cash + {formatINR(summary.cash.pucIncome)} PUC + {formatINR(summary.cash.poReceived)} portal receipts − {formatINR(summary.cash.companyPay)} paid to company − {formatINR(Math.abs(summary.cash.partner))} partner share − {formatINR(Math.abs(summary.cash.house + summary.cash.office + summary.cash.pucExpense))} expenses.
        </p>
      </Panel>

      <div ref={detailsRef}><Panel className="mb-6">
        <h2 className="mb-1 text-base font-semibold">Opening balance and investments</h2>
        <p className="mb-3 text-sm text-slate-600">
          Opening balance is saved for the selected date and can be corrected anytime. The selected date’s effective closing automatically becomes the next day’s opening; arrears applies only to the date where it is entered.
        </p>
        <button type="button" className="mb-3 flex w-full items-center justify-between border-b border-slate-200 pb-2 text-left font-semibold" onClick={() => setShowOpeningDetails((value) => !value)}><span>Opening balance · {formatDDMMYY(openingDay) || openingDay}</span><span>{showOpeningDetails ? "−" : "+"}</span></button>
        {showOpeningDetails ? <div className="mb-4 grid grid-cols-1 items-end gap-3 border-b border-slate-200 pb-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Opening date">
              <Input type="date" value={openingDay} onChange={(e) => changeOpeningDay(e.target.value)} />
            </Field>
          </div>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1"><Field label="Amount">
              <Input className="w-full" inputMode="decimal" value={openingBalanceAmount !== "" ? openingBalanceAmount : String(savedOpening?.amount || summary.cash.opening)} onChange={(e) => setOpeningBalanceAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" />
            </Field></div>
              <Button type="button" onClick={() => { const raw = openingBalanceAmount !== "" ? openingBalanceAmount : String(savedOpening?.amount ?? ""); const amount = Number(raw); if (!Number.isFinite(amount) || amount < 0) return; setCashOpening(openingDay, amount); setOpeningBalanceAmount(String(amount)); showOpeningDay(); }}> {savedOpening ? "Update opening balance" : "Save opening balance"}</Button>
          </div>
          <div className="flex items-end gap-2">
            <Field label="Arrears sign">
              <Select className="w-20" value={arrearsSign} onChange={(e) => setArrearsSign(e.target.value as "+" | "-")}>
                <option value="+">+</option>
                <option value="-">−</option>
              </Select>
            </Field>
            <div className="min-w-0 flex-1"><Field label="Arrears amount">
            <Input className="w-full" inputMode="decimal" value={openingArrearsAmount !== "" ? openingArrearsAmount : String(Math.abs(savedOpening?.arrears ?? summary.cash.arrears))} onChange={(e) => setOpeningArrearsAmount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="500" />
            </Field></div>
            <Button type="button" onClick={() => { const arrearsRaw = openingArrearsAmount !== "" ? openingArrearsAmount : String(Math.abs(savedOpening?.arrears ?? summary.cash.arrears)); const amount = Number(arrearsRaw); const arrears = (arrearsSign === "-" ? -1 : 1) * amount; if (!Number.isFinite(amount)) return; setCashOpening(openingDay, summary.cash.opening, arrears); setOpeningArrearsAmount(String(amount)); showOpeningDay(); }}> {savedOpening ? "Update arrears" : "Save arrears"}</Button>
          </div>
        </div> : null}
        <div className="grid gap-4 md:grid-cols-2">
        <div>
          <button type="button" className="mb-2 flex w-full items-center justify-between text-left text-sm font-medium text-slate-800" onClick={() => setShowInvestmentDetails((value) => !value)}><span>Investments and regular payouts</span><span>{showInvestmentDetails ? "−" : "+"}</span></button>
          {showInvestmentDetails ? <>
          <p className="mb-3 text-xs text-slate-600">
            Investments and receipts are added; Deduction (−) entries are subtracted from that day’s closing balance for {formatDDMMYY(openingDay) || openingDay}.
          </p>
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <Field label="Type">
              <Select value={openingKind} onChange={(e) => setOpeningKind(e.target.value)}>
                <option value="investment">Investment</option>
                <option value="payout">Payout received</option>
                <option value="Customer Advance">Customer Advance received</option>
                <option value="PUC">PUC</option>
                <option value="Old credit received">Old credit received</option>
                <option value="Arrears">Arrears</option>
              </Select>
            </Field>
            <Field label="Amount">
              <Input
                inputMode="decimal"
                value={openingAmount}
                onChange={(e) => setOpeningAmount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0"
              />
            </Field>
            <Field label="Description">
              <Input
                value={openingNote}
                onChange={(e) => setOpeningNote(e.target.value.toUpperCase())}
                placeholder="MONTHLY INVESTMENT"
              />
            </Field>
            <Button
              type="button"
              onClick={() => {
                const amount = Number(openingAmount) || 0;
                if (amount <= 0) return;
                addOpeningEntry({
                  date: openingDay,
                  kind: openingKind,
                  amount,
                  description: openingNote,
                });
                setOpeningAmount("");
                setOpeningNote("");
              }}
            >
              Save entry
            </Button>
          </div>
          {(data.openingEntries || []).filter((entry) => dateKey(entry.date) === openingDay).length ||
          (data.advances || []).filter((entry) => dateKey(entry.date) === openingDay).length ? (
            <ul className="space-y-1 text-sm">
              {(data.advances || [])
                .filter((entry) => dateKey(entry.date) === openingDay)
                .map((entry) => (
                  <li key={entry.id}>
                    Advance · {advanceTypeLabel(entry.kind)} · {formatINR(entry.amount)}
                    {entry.regNo ? ` · ${entry.regNo}` : ""}
                  </li>
                ))}
              {(data.openingEntries || [])
                .filter((entry) => dateKey(entry.date) === openingDay && !(/customer\s*advance/i.test(entry.kind) || /advance/i.test(entry.description || "") || /^puc$/i.test(entry.kind) || /^deduction$/i.test(entry.kind)))
                .map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2">
                    <span>
                      {(["customer advance", "customer advance received"].includes(entry.kind.trim().toLowerCase()) || /\badvance\b|\badv\b/i.test(entry.description || "") ? "Customer Advance received" : entry.kind === "investment" ? "Investment" : entry.kind === "payout" ? "Payout received" : /^deduction$/i.test(entry.kind) ? "Deduction (−)" : entry.kind)} · {/^deduction$/i.test(entry.kind) ? "−" : ""}{formatINR(entry.amount)}
                      {entry.description ? ` · ${entry.description}` : ""}
                    </span>
                    <button type="button" className="text-xs text-red-700 underline" onClick={() => deleteOpeningEntry(entry.id)}>
                      Delete
                    </button>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">No extra investments or payouts on this date.</p>
          )}
          </> : null}
        </div>
        <div className="rounded-lg border border-red-200 bg-red-50/40 p-3">
          <div className="mb-2 flex items-center justify-between text-sm font-medium text-red-900">
            <span>Double entry</span>
            <button type="button" className="underline" onClick={() => setShowDeductionDetails((value) => !value)}>
              {showDeductionDetails ? "Hide details" : "Show details"}
            </button>
          </div>
          <p className="mb-3 text-xs text-red-800">
            Every saved amount is deducted from the closing balance. You can add multiple entries.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Amount">
              <Input
                inputMode="decimal"
                value={deductionAmount}
                onChange={(e) => setDeductionAmount(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0"
              />
            </Field>
            <Field label="Description">
              <Input
                value={deductionNote}
                onChange={(e) => setDeductionNote(e.target.value.toUpperCase())}
                placeholder="CASH DEDUCTION"
              />
            </Field>
            <Button
              type="button"
              onClick={() => {
                const amount = Number(deductionAmount) || 0;
                if (amount <= 0) return;
                addOpeningEntry({ date: openingDay, kind: "Deduction", amount, description: deductionNote });
                setDeductionAmount("");
                setDeductionNote("");
              }}
            >
              Save deduction
            </Button>
          </div>
          {showDeductionDetails && (data.openingEntries || []).filter((entry) => dateKey(entry.date) === openingDay && /^deduction$/i.test(entry.kind)).length ? (
            <ul className="mt-3 space-y-1 text-sm text-red-900">
              {(data.openingEntries || [])
                .filter((entry) => dateKey(entry.date) === openingDay && /^deduction$/i.test(entry.kind))
                .map((entry) => (
                  <li key={entry.id} className="flex items-center justify-between gap-2">
                    <span>−{formatINR(entry.amount)}{entry.description ? ` · ${entry.description}` : ""}</span>
                    <button type="button" className="text-xs text-red-700 underline" onClick={() => deleteOpeningEntry(entry.id)}>Delete</button>
                  </li>
                ))}
            </ul>
          ) : showDeductionDetails ? <p className="mt-3 text-xs text-red-800">No deductions on this date.</p> : null}
        </div>
        </div>
        {cashHistory.length > 1 ? (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <button type="button" className="flex w-full items-center justify-between text-left font-semibold text-[#0f3d3e]" onClick={() => setShowAllCashHistory((value) => !value)}>
              <span>All days · opening balances and investments</span>
              <span>{showAllCashHistory ? "−" : "+"}</span>
            </button>
            {showAllCashHistory ? (
              <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {cashHistory.map(({ day, opening, entries }) => (
                  <div key={day} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                    <p className="font-semibold text-[#0f3d3e]">{formatDDMMYY(day) || day}</p>
                    {opening ? <><p className="mt-1 text-sm text-emerald-800">Opening balance · {formatINR(opening.amount)}</p><p className="text-sm text-amber-800">Arrears · {formatINR(opening.arrears ?? 0)}</p></> : null}
                    {entries.length ? entries.map((entry) => <p key={entry.id} className="text-sm text-slate-700">{/^deduction$/i.test(entry.kind) ? "Deduction (−)" : entry.kind} · {/^deduction$/i.test(entry.kind) ? "−" : ""}{formatINR(entry.amount)}{entry.description ? ` · ${entry.description}` : ""}</p>) : <p className="text-xs text-slate-500">No investment entries</p>}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Panel></div>

      {summary.count === 0 ? (
        <Panel className="mb-6 text-sm text-slate-600">
          No insurance in this date range. Adjust From / To, or click “Show all
          dates”.
        </Panel>
      ) : null}

      {summary.paymentByMode.length ? (
        <Panel className="mb-6">
          <h2 className="mb-1 text-base font-semibold">Customer payment collection</h2>
          <p className="mb-3 text-sm text-slate-600">Received from customers, split by payment method for this date range.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {summary.paymentByMode.map((payment) => (
              <div
                key={payment.mode}
                className={`rounded-md border px-3 py-2 ${
                  isCreditPayment(payment.mode)
                    ? "border-red-200"
                    : "border-slate-200 bg-slate-50"
                }`}
              >
                <p className={`text-xs font-medium uppercase tracking-wide ${
                  isCreditPayment(payment.mode) ? "text-red-700" : "text-slate-500"
                }`}>{payment.mode}</p>
                <p className={`mt-1 text-lg font-semibold ${
                  isCreditPayment(payment.mode) ? "text-red-700" : "text-slate-900"
                }`}>{formatINR(payment.amount)}</p>
              </div>
            ))}
          </div>
        </Panel>
      ) : null}

      {showExpenses ? (
        <div ref={expenseDetailsRef}>
        <Panel className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{selectedExpenseCategory === "office" ? "Shop expense details" : selectedExpenseCategory === "house" ? "House expense details" : "Partner share details"}</h2>
            <Button
              type="button"
              variant="secondary"
              className="!py-1 text-xs"
              onClick={() => setShowExpenses(false)}
            >
              Close
            </Button>
          </div>
          <div className="grid gap-6">
            <ExpenseList
              title={selectedExpenseCategory === "office" ? "Shop expenses" : selectedExpenseCategory === "house" ? "House expenses" : "Partner share"}
              items={selectedExpenseCategory === "office" ? officeExpenses : selectedExpenseCategory === "house" ? houseExpenses : partnerExpenses}
              onDelete={deleteExpense}
            />
          </div>
        </Panel>
        </div>
      ) : null}

      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <ExpenseForm
          category="house"
          title="House expense"
          hint="Home / personal costs (rent at house, groceries, family, etc.)."
          placeholder="House rent, groceries…"
          onViewDetails={() => setShowExpenses(true)}
          onSave={(input) => {
            addExpense(input);
            setShowExpenses(true);
          }}
        />
        <ExpenseForm
          category="partner"
          title="Partner share"
          hint="Partner payment deducted from cash flow."
          placeholder="Partner share…"
          onViewDetails={() => setShowExpenses(true)}
          onSave={(input) => {
            addExpense(input);
            setShowExpenses(true);
          }}
        />
        <ExpenseForm
          category="office"
          title="Office expense"
          hint="Shop costs (salary, petrol, tea, office rent, etc.)."
          placeholder="Salary expense, rent, petrol…"
          onViewDetails={() => setShowExpenses(true)}
          onSave={(input) => {
            addExpense(input);
            setShowExpenses(true);
          }}
        />
      </div>

      {false && <>
      <h2 className="mb-2 text-base font-semibold text-slate-900">Daily report</h2>
      <div className="mb-6 overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <tr>
              {REPORT_HEADERS.map((header) => (
                <th key={header} className="whitespace-nowrap px-2 py-2 font-medium">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {summary.rows.length === 0 ? (
              <tr>
                <td className="px-2 py-3 text-sm text-slate-600" colSpan={REPORT_HEADERS.length}>
                  No rows in this date range.
                </td>
              </tr>
            ) : (
              summary.rows.map((row, index) => (
                <tr key={`${row.issuedDate}-${row.party}-${index}`} className="border-b border-slate-100">
                  {sheetCells(row).map((cell, cellIndex) => {
                    const header = REPORT_HEADERS[cellIndex];
                    const text = typeof cell === "number" ? formatINR(cell) : cell || "—";
                    return (
                      <td key={`${header}-${index}`} className="whitespace-nowrap px-2 py-2">
                        {text}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
            {summary.rows.length ? (
              <tr className="bg-slate-50 font-semibold">
                <td className="px-2 py-2" />
                <td className="px-2 py-2">TOTAL</td>
                {sheetCells({
                  ...summary.rows[0],
                  issuedDate: "",
                  party: "",
                  received: summary.totals.received,
                  paidToCompany: summary.totals.paid,
                  payout: summary.totals.payout,
                  tds: summary.totals.tds,
                  discount: summary.totals.discount,
                  house: summary.totals.house,
                  shop: summary.totals.shop,
                  totalProfit: summary.totals.totalProfit,
                  balance: summary.totals.balance,
                  balanceReceived: summary.totals.balanceReceived,
                  poReceived: summary.totals.poReceived,
                  openClose: summary.cash.closing,
                  regNo: "",
                  model: "",
                  variant: "",
                  rcOwner: "",
                  contact: "",
                  portal: "",
                  company: "",
                  expiry: "",
                })
                  .slice(2)
                  .map((cell, cellIndex) => (
                    <td key={`total-${cellIndex}`} className="whitespace-nowrap px-2 py-2">
                      {typeof cell === "number" ? formatINR(cell) : cell || ""}
                    </td>
                  ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      </>}

      <p className="mb-6 text-sm text-slate-600">
        The Excel file has three sheets: Summary, then Report, then Portal PO. Portal PO lists earning, TDS, received, and pending. Company names stay on the Report sheet.
      </p>
      <ReportPrintLayout
        from={from}
        to={to}
        cash={summary.cash}
        rows={summary.rows}
        portals={summary.portals}
        pucEntries={puc}
        closingLabel={isFullMonth(from, to) ? `Closing balance for ${monthLabel()}` : "Closing balance"}
      />
    </div>
  );
}

function ExpenseList({
  title,
  items,
  onDelete,
}: {
  title: string;
  items: { id: string; date: string; amount: number; sign?: "+" | "-"; description: string }[];
  onDelete: (id: string) => void;
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold text-slate-800">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-slate-600">No expenses in this date range.</p>
      ) : (
        <ul className="space-y-2">
          {items.map((e) => (
            <li
              key={e.id}
              className="flex items-start justify-between gap-3 rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
            >
              <div>
                <p className="font-medium text-slate-900">
                  {e.description || "Expense"}
                </p>
                <p className="text-slate-600">
                  {e.date} · {e.sign || "-"}
                  {formatINR(e.amount)}
                </p>
              </div>
              <button
                type="button"
                className="text-xs text-red-600"
                onClick={() =>
                  void (async () => {
                    if (await requireOfficeAdminPin("delete an expense")) onDelete(e.id);
                  })()
                }
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ExpenseForm({
  category,
  title,
  hint,
  placeholder,
  onViewDetails,
  onSave,
}: {
  category: ExpenseCategory;
  title: string;
  hint: string;
  placeholder: string;
  onViewDetails: () => void;
  onSave: (input: {
    date: string;
    amount: number;
    sign: "+" | "-";
    description: string;
    category: ExpenseCategory;
  }) => void;
}) {
  const today = todayISO();
  const [expAmount, setExpAmount] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expDate, setExpDate] = useState(today);

  function saveExpense(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(expAmount) || 0;
    if (!amount || !expDesc.trim()) return;
    onSave({
      date: expDate,
      amount,
      sign: "-",
      description: expDesc.trim().toUpperCase(),
      category,
    });
    setExpAmount("");
    setExpDesc("");
  }

  return (
    <Panel>
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      <p className="mb-3 text-sm text-slate-600">{hint}</p>
      <form onSubmit={saveExpense} className="grid gap-3 sm:grid-cols-2">
        <Field label="Date">
          <Input
            type="date"
            value={expDate}
            onChange={(e) => {
              if (e.target.value) setExpDate(e.target.value);
            }}
          />
        </Field>
        <Field label="Amount">
          <Input
            inputMode="decimal"
            className="no-spin"
            required
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0"
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Description">
            <Textarea
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value.toUpperCase())}
              placeholder={placeholder}
            />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Save {title.toLowerCase()}</Button>
            <Button type="button" variant="secondary" onClick={onViewDetails}>View details</Button>
          </div>
        </div>
      </form>
    </Panel>
  );
}

