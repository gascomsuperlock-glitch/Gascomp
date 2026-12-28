"use client";

import { Languages } from "lucide-react";
import { dictionaries } from "@/shared/i18n/dictionaries";
import { useLanguage } from "@/shared/i18n/language-context";
import { cn } from "@/shared/lib/utils";

export function LanguageSelector({ className }: { className?: string }) {
  const { language, setLanguage } = useLanguage();
  const copy = dictionaries[language].common;

  return (
    <div role="group" aria-label={copy.language} className={cn("inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-[var(--gs-line-strong)] bg-white p-1 text-[var(--gs-navy-deep)]", className)}>
      <Languages aria-hidden="true" className="size-4 text-[var(--gs-brand)]" />
      <button type="button" onClick={() => setLanguage("id")} aria-pressed={language === "id"} aria-label={copy.indonesian} title={copy.indonesian} className={cn("relative grid h-7 min-w-11 place-items-center rounded-full px-2 text-[10px] font-extrabold transition after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']", language === "id" ? "bg-[var(--gs-brand)] text-white" : "hover:bg-[var(--gs-brand-soft)]")}>ID</button>
      <button type="button" onClick={() => setLanguage("en")} aria-pressed={language === "en"} aria-label={copy.english} title={copy.english} className={cn("relative grid h-7 min-w-11 place-items-center rounded-full px-2 text-[10px] font-extrabold transition after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']", language === "en" ? "bg-[var(--gs-brand)] text-white" : "hover:bg-[var(--gs-brand-soft)]")}>EN</button>
    </div>
  );
}
