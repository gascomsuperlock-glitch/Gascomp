"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowLeft, CheckCircle2, Clock3, FileText, ShieldCheck } from "lucide-react";
import { WarrantyClaimForm } from "@/features/warranty/components/warranty-claim-form";
import { Brand } from "@/shared/components/brand";
import { LanguageSelector } from "@/shared/components/language-selector";
import { dictionaries } from "@/shared/i18n/dictionaries";
import { useLanguage } from "@/shared/i18n/language-context";
import { ClaimHomeLink } from "./claim-home-link";
import { installClaimHomeNavigation } from "@/features/warranty/model/claim-home-navigation";

export function WarrantyClaimPage({ defaultProduct, defaultSku, uploadInParts }: { defaultProduct: string; defaultSku: string; uploadInParts?: boolean }) {
  useEffect(() => installClaimHomeNavigation(window), []);
  const { language } = useLanguage();
  const copy = dictionaries[language].warranty;
  const steps = [
    [FileText, copy.prepareTitle, copy.prepareCopy],
    [CheckCircle2, copy.describeTitle, copy.describeCopy],
    [Clock3, copy.saveTicketTitle, copy.saveTicketCopy],
  ] as const;

  return (
    // The page ships its own Indonesian and English copy. Browser translation
    // rewrites text nodes under React and can break the form mid-submission.
    <div translate="no" className="min-h-screen bg-gs-sunken text-gs-text">
      <header className="gs-fx-glass border-x-0 border-t-0 border-b border-gs-line shadow-[var(--gs-shadow-1)]">
        <div className="mx-auto flex min-h-[68px] max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-8">
          <Brand />
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/gascomp-care" prefetch={false} className="inline-flex min-h-10 items-center rounded-full bg-gs-brand-soft px-3 text-xs font-bold text-gs-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gs-brand">GascompCare</Link>
            <LanguageSelector />
            <ClaimHomeLink className="inline-flex min-h-11 items-center gap-2 text-xs font-extrabold text-gs-muted hover:text-gs-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gs-brand"><ArrowLeft className="size-4" /> {copy.backToHelp}</ClaimHomeLink>
          </div>
        </div>
      </header>

      <main className="px-5 py-10 sm:px-8 sm:py-14">
        <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[0.72fr_1.28fr] lg:items-start">
          <aside className="lg:sticky lg:top-24">
            <span className="inline-flex items-center gap-2 rounded-full bg-gs-brand-soft px-3 py-1.5 text-[10px] font-extrabold tracking-[0.12em] text-gs-brand"><ShieldCheck className="size-3.5" /> {copy.serviceLabel}</span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-[-0.04em] text-gs-navy-deep sm:text-5xl">{copy.title}</h1>
            <p className="mt-4 max-w-md text-sm leading-7 text-gs-muted">{copy.introduction}</p>
            <div className="mt-8 space-y-3">
              {steps.map(([Icon, title, description]) => (
                <div key={title} className="flex gap-3 rounded-[var(--gs-radius-lg)] border border-gs-line bg-white p-4 shadow-[var(--gs-shadow-1)]">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[var(--gs-radius-md)] bg-gs-brand-soft text-gs-brand"><Icon className="size-4" /></span>
                  <div><strong className="block text-xs">{title}</strong><p className="mt-1 text-[10px] leading-4 text-gs-muted">{description}</p></div>
                </div>
              ))}
            </div>
          </aside>

          <WarrantyClaimForm defaultProduct={defaultProduct} defaultSku={defaultSku} uploadInParts={uploadInParts} />
        </div>
      </main>
    </div>
  );
}
