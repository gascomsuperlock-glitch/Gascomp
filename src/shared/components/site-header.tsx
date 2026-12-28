"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, MessageCircle, X } from "lucide-react";
import { Brand } from "@/shared/components/brand";
import { LanguageSelector } from "@/shared/components/language-selector";
import { dictionaries } from "@/shared/i18n/dictionaries";
import { useLanguage } from "@/shared/i18n/language-context";
import { cn } from "@/shared/lib/utils";

export function SiteHeader({ compact = false }: { compact?: boolean }) {
  const { language } = useLanguage();
  const pathname = usePathname();
  const copy = dictionaries[language].header;
  const [open, setOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const navigationId = useId();

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1280px)");
    const closeOnResize = () => setOpen(false);
    desktop.addEventListener("change", closeOnResize);
    return () => desktop.removeEventListener("change", closeOnResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const baseLink = "relative flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold whitespace-nowrap transition-colors min-[1280px]:px-2";
  // Plain links get a gradient underline on hover and for the current page; pill links keep their own fill.
  const plainLink = cn(baseLink, "text-[var(--gs-text)] hover:text-[var(--gs-brand)] after:pointer-events-none after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-[image:var(--gs-grad-brand)] after:transition-transform after:duration-300 hover:after:scale-x-100 focus-visible:after:scale-x-100 aria-[current=page]:text-[var(--gs-brand)] aria-[current=page]:after:scale-x-100 min-[1280px]:after:inset-x-2 motion-reduce:after:transition-none");
  const current = (href: string) => (pathname === href ? ("page" as const) : undefined);

  return (
    <header ref={headerRef} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }} className="gs-fx-glass sticky top-0 z-40 border-x-0 border-t-0 border-b border-b-[var(--gs-line)] text-[var(--gs-navy-deep)] [&_a]:touch-manipulation [&_button]:touch-manipulation [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-2 [&_a:focus-visible]:outline-[var(--gs-focus)] [&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-offset-2 [&_button:focus-visible]:outline-[var(--gs-focus)]">
      <div className={cn("relative mx-auto flex min-h-[72px] items-center justify-between gap-3 px-5 py-3 sm:px-8", compact ? "max-w-6xl" : "max-w-7xl")}>
        <Brand />
        <button ref={toggleRef} type="button" aria-expanded={open} aria-controls={navigationId} onClick={() => setOpen(!open)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--gs-line-strong)] bg-white px-4 text-sm font-bold shadow-[var(--gs-shadow-1)] transition-colors hover:border-[var(--gs-brand)] hover:text-[var(--gs-brand)] min-[1280px]:hidden">
          {open ? copy.closeMenu : copy.menu}
          {open ? <X aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
        </button>
        <nav id={navigationId} aria-label={copy.navigation} onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
        }} className={cn("absolute inset-x-0 top-full max-h-[calc(100dvh-72px)] overflow-y-auto border-b border-[var(--gs-line)] bg-white/95 p-5 shadow-[var(--gs-shadow-2)] backdrop-blur-md sm:px-8 min-[1280px]:static min-[1280px]:flex min-[1280px]:max-h-none min-[1280px]:items-center min-[1280px]:gap-1 min-[1280px]:overflow-visible min-[1280px]:border-0 min-[1280px]:bg-transparent min-[1280px]:p-0 min-[1280px]:shadow-none min-[1280px]:backdrop-blur-none", open ? "grid gap-2" : "hidden")}>
          <Link href="/#produk" className={plainLink}>{copy.productGuides}</Link>
          <Link href="/#bantuan" className={plainLink}>{copy.howItWorks}</Link>
          <Link href="/lapor-kendala" aria-current={current("/lapor-kendala")} className={plainLink}>{language === "id" ? "Lapor Kendala" : "Report an issue"}</Link>
          <Link href="/service-center" aria-current={current("/service-center")} className={cn(baseLink, "bg-[var(--gs-lime)] font-bold transition hover:shadow-[var(--gs-shadow-2)] aria-[current=page]:ring-2 aria-[current=page]:ring-[var(--gs-navy-deep)] min-[1280px]:rounded-full")}>Service Center</Link>
          <Link href="/gascomp-care" prefetch={false} aria-current={current("/gascomp-care")} className={cn(baseLink, "bg-[var(--gs-brand-soft)] font-bold text-[var(--gs-brand)] transition hover:bg-[color-mix(in_srgb,var(--gs-brand-soft),var(--gs-brand)_12%)] aria-[current=page]:ring-2 aria-[current=page]:ring-[var(--gs-brand)] min-[1280px]:rounded-full")}>GascompCare</Link>
          <div className="flex min-h-11 items-center justify-between gap-3 py-1 min-[1280px]:px-2 min-[1280px]:py-0">
            <span className="pl-3 text-sm font-semibold min-[1280px]:hidden">{dictionaries[language].common.language}</span>
            <LanguageSelector />
          </div>
          <Link href="/admin/login" prefetch={false} className={cn(baseLink, "border border-[var(--gs-line-strong)] font-bold text-[var(--gs-brand)] transition hover:border-[var(--gs-brand)] hover:bg-[var(--gs-brand-soft)] min-[1280px]:rounded-full")}>{copy.adminLogin}</Link>
          <Link href="/#hubungi" className={cn(baseLink, "gap-2 bg-[var(--gs-lime)] transition hover:shadow-[var(--gs-shadow-2)] min-[1280px]:size-11 min-[1280px]:justify-center min-[1280px]:rounded-full")} aria-label={copy.contactSupport}>
            <MessageCircle aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-[1280px]:hidden">{copy.contactSupport}</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
