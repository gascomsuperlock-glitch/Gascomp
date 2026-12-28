"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, RefreshCw, ShieldCheck } from "lucide-react";
import { useLanguage } from "@/shared/i18n/language-context";
import type { CareCustomerCoverageResult } from "../model/customer-coverage";
import { careCoverageCopy } from "../model/coverage-copy";

export function CareCoverageSummary({ result }: { result: CareCustomerCoverageResult }) {
  const { language } = useLanguage();
  const copy = careCoverageCopy[language];
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const refresh = () => startTransition(() => router.refresh());
  useEffect(() => {
    const refreshVisible = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = setInterval(refreshVisible, 60_000);
    window.addEventListener("focus", refreshVisible);
    return () => { clearInterval(timer); window.removeEventListener("focus", refreshVisible); };
  }, [router]);
  const date = (value: string) => new Intl.DateTimeFormat(language === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }).format(new Date(`${value}T00:00:00+07:00`));

  return <section aria-label={copy.title} className="mt-8 min-w-0 space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="text-2xl font-extrabold text-gs-navy-deep">{copy.title}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-gs-muted">{copy.intro}</p></div>
      <button type="button" onClick={refresh} disabled={pending} className="gs-button gs-button--secondary disabled:opacity-60"><RefreshCw aria-hidden="true" className={`size-4 ${pending ? "animate-spin" : ""}`} />{pending ? copy.refreshing : copy.refresh}</button>
    </div>
    {result.error ? <p role="alert" className="rounded-[var(--gs-radius-lg)] border border-red-200 bg-red-50 p-5 text-sm leading-6 text-red-800">{copy.unavailable}</p> : result.coverages.length === 0 ? <div className="rounded-[var(--gs-radius-xl)] border border-gs-line bg-white p-6 shadow-[var(--gs-shadow-1)] sm:p-8"><ShieldCheck aria-hidden="true" className="size-8 text-gs-brand" /><h3 className="mt-4 text-lg font-bold">{copy.emptyTitle}</h3><p className="mt-2 max-w-2xl text-sm leading-6 text-gs-muted">{copy.empty}</p></div> : result.coverages.map(coverage => <article key={coverage.id} aria-label={`${copy.item}: ${coverage.itemLabel}`} className="min-w-0 overflow-hidden rounded-[var(--gs-radius-xl)] border border-gs-line bg-white p-6 shadow-[var(--gs-shadow-2)] sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><p className="text-xs font-bold text-gs-muted">{copy.item}</p><h3 className="mt-1 break-words text-xl font-extrabold text-gs-navy-deep">{coverage.itemLabel}</h3></div><span className={`rounded-full px-3 py-1.5 text-xs font-bold ${coverage.status === "active" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{copy[coverage.status]}</span></div>
      <dl className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-[var(--gs-radius-md)] bg-gs-sunken p-4"><dt className="flex items-center gap-2 text-xs font-bold text-gs-muted"><CalendarDays aria-hidden="true" className="size-4" />{copy.starts}</dt><dd className="mt-2 text-base font-bold">{date(coverage.purchaseDate)}</dd></div>
        <div className="rounded-[var(--gs-radius-md)] bg-gs-brand-soft p-4"><dt className="flex items-center gap-2 text-xs font-bold text-gs-brand"><CalendarDays aria-hidden="true" className="size-4" />{copy.ends}</dt><dd className="mt-2 text-lg font-extrabold text-gs-brand">{date(coverage.expiresOn)}</dd></div>
        <div className="sm:col-span-2"><dt className="text-sm font-bold text-gs-muted">{copy.remaining}</dt><dd className="mt-2 text-4xl font-extrabold text-gs-brand">{coverage.status === "expired" ? 0 : coverage.claimsRemaining} <span className="text-sm font-medium text-gs-muted">{copy.claims}</span></dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-gs-muted">{coverage.status === "expired" ? copy.expiredHelp : coverage.status === "exhausted" ? copy.exhaustedHelp : copy.approvedHelp}</p>
    </article>)}
  </section>;
}
