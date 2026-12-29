"use client";

import Link from "next/link";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { useContent } from "@/features/catalog/hooks/use-content";
import { SiteHeader } from "@/shared/components/site-header";
import type { AppLanguage } from "@/shared/i18n/language";
import { useLanguage } from "@/shared/i18n/language-context";
import { getWhatsappUrl, normalizeWhatsapp } from "@/shared/lib/whatsapp";

const copy: Record<AppLanguage, { title: string; message: string; contact: string; guides: string }> = {
  en: {
    title: "Temporarily via WhatsApp",
    message: "This feature is temporarily unavailable on the website. Please contact our team on WhatsApp and we will help you there.",
    contact: "Chat on WhatsApp",
    guides: "Back to product guides",
  },
  id: {
    title: "Sementara melalui WhatsApp",
    message: "Fitur ini sementara tidak tersedia di situs. Silakan hubungi tim kami melalui WhatsApp dan kami akan membantu Anda di sana.",
    contact: "Chat lewat WhatsApp",
    guides: "Kembali ke panduan produk",
  },
};

export function DataServiceUnavailable({ productName }: { productName?: string }) {
  const { language } = useLanguage();
  const { content } = useContent();
  const text = copy[language];

  return (
    <div className="min-h-screen bg-[#f6f8fb] text-[#021b40] [&_a:focus-visible]:outline-2 [&_a:focus-visible]:outline-offset-4 [&_a:focus-visible]:outline-[#0035b9]">
      <SiteHeader compact />
      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-16">
        <h1 className="text-3xl font-extrabold">{text.title}</h1>
        <p role="status" className="mt-5 max-w-lg text-base leading-7 text-[#566779]">{text.message}</p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          {normalizeWhatsapp(content.whatsappNumber) && (
            <a href={getWhatsappUrl(content.whatsappNumber, productName, undefined, language)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#0035b9] px-6 text-sm font-bold text-white transition hover:bg-[#021b40]">
              <MessageCircle aria-hidden="true" className="size-4" />{text.contact}
            </a>
          )}
          <Link href="/#produk" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-[#0035b9]">
            <ArrowLeft aria-hidden="true" className="size-4" />{text.guides}
          </Link>
        </div>
      </main>
    </div>
  );
}
