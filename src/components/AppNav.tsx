"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "@/lib/store";
import { openSharedDataFolder } from "@/lib/persist";
import { useSoftwareUpdate } from "@/components/UpdatePopup";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/clients", label: "Clients" },
  { href: "/leads", label: "Leads" },
  { href: "/claims", label: "Claims" },
  { href: "/endorsements", label: "Endorsements" },
  { href: "/insurance", label: "Insurance" },
  { href: "/portal-po", label: "Portal PO" },
  { href: "/reports", label: "Reports" },
  { href: "/masters", label: "Admin" },
];

export function AppNav() {
  const pathname = usePathname();
  const { offlineDesktop } = useStore();
  const { update, openModal, currentVersion } = useSoftwareUpdate();

  return (
    <header className="no-print border-b border-white/10 bg-[#103f40] text-white shadow-[0_8px_24px_rgba(15,61,62,.12)]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#dff5f1] text-xs font-extrabold text-[#0f3d3e] shadow-inner">
            E26
          </span>
          <div>
            <p className="text-[17px] font-semibold tracking-tight">Insurance Desk</p>
            <p className="text-[11px] font-medium tracking-wide text-teal-100/70">
              by E26
              {offlineDesktop ? " · Offline desktop" : ""}
              {currentVersion ? ` · v${currentVersion}` : ""}
            </p>
          </div>
        </div>
        <nav className="flex flex-wrap items-center gap-1 rounded-xl bg-black/10 p-1">
          {links.map((l) => {
            const active =
              l.href === "/"
                ? pathname === "/"
                : pathname.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-md px-3 py-1.5 text-sm transition ${
                  active
                    ? "bg-white text-[#0f3d3e] shadow-sm"
                    : "text-teal-50/90 hover:bg-white/10"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
          {update?.available ? (
            <button
              type="button"
              className="ml-1 rounded-md bg-amber-300 px-3 py-1.5 text-xs font-semibold text-[#0f3d3e] hover:bg-amber-200"
              onClick={openModal}
            >
              Update
            </button>
          ) : null}
          {offlineDesktop ? (
            <button
              type="button"
              className="ml-1 rounded-md px-3 py-1.5 text-xs text-teal-50 hover:bg-white/10"
              onClick={() => void openSharedDataFolder()}
            >
              Data folder
            </button>
          ) : null}
        </nav>
      </div>
    </header>
  );
}

