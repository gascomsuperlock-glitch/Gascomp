"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  Home,
  LifeBuoy,
  MapPin,
  MessageCircle,
  Play,
  ShieldCheck,
} from "lucide-react";
import { Brand } from "@/shared/components/brand";
import { LanguageSelector } from "@/shared/components/language-selector";
import { dictionaries } from "@/shared/i18n/dictionaries";
import { useLanguage } from "@/shared/i18n/language-context";
import { useContent } from "@/features/catalog/hooks/use-content";
import { ProductVisual } from "@/features/catalog/components/product-visual";
import { getPrimaryProductImage, getProductImageSource } from "@/features/catalog/model/product-utils";
import { getWhatsappUrl } from "@/shared/lib/whatsapp";
import { getVideoUrl } from "@/features/catalog/model/video-source";
import { TutorialPlayer } from "@/features/catalog/components/tutorial-player";

export function ProductHelpPage({ slug }: { slug: string }) {
  const { content, hydrated } = useContent();
  const { language } = useLanguage();
  const copy = dictionaries[language].product;
  const common = dictionaries[language].common;
  const product = content.products.find(
    (item) => item.slug === slug && (item.published || item.archived),
  );
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [openIssueId, setOpenIssueId] = useState<string | null>(null);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);

  if (!hydrated) {
    return <ProductPageSkeleton />;
  }

  if (!product) {
    return (
      <div className="grid min-h-screen place-items-center bg-white px-5 text-center text-gs-text">
        <div className="flex max-w-md flex-col items-center">
          <LanguageSelector className="mb-6" />
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-gs-brand-soft text-gs-brand"><CircleHelp /></span>
          <h1 className="mt-5 text-2xl font-extrabold">{copy.notFound}</h1>
          <p className="mt-2 text-sm text-gs-muted">{copy.notFoundCopy}</p>
          <Link href="/" className="gs-button gs-button--primary mt-6 h-11"><Home className="size-4" /> {copy.returnHome}</Link>
        </div>
      </div>
    );
  }

  const activeVideo = product.videos.find((video) => video.id === activeVideoId) ?? product.videos[0];
  const activeImage = product.images.find((image) => image.id === activeImageId) ?? getPrimaryProductImage(product);
  const warrantyUrl = `/klaim-garansi?${new URLSearchParams({ sku: product.sku, product: product.name }).toString()}`;

  return (
    <div className="min-h-screen w-full min-w-0 overflow-x-hidden bg-gs-sunken text-gs-text">
      <header className="gs-fx-glass border-x-0 border-t-0 border-b border-gs-line shadow-[var(--gs-shadow-1)]">
        <div className="mx-auto flex min-h-[68px] max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-3 sm:px-8">
          <Brand />
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/gascomp-care" prefetch={false} className="inline-flex min-h-10 items-center rounded-full bg-gs-brand-soft px-3 text-xs font-bold text-gs-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gs-brand">GascompCare</Link>
            <LanguageSelector />
            <Link href="/" className="inline-flex shrink-0 items-center gap-2 text-xs font-extrabold text-gs-muted transition hover:text-gs-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gs-brand"><ArrowLeft className="size-4" /> <span className="hidden sm:inline">{copy.chooseAnother}</span><span className="sm:hidden">{copy.otherProduct}</span></Link>
          </div>
        </div>
      </header>

      <main>
        <section className="border-b border-gs-line bg-white">
          <div className="mx-auto max-w-6xl px-5 pb-12 pt-6 sm:px-8 sm:pb-16">
            <div className="mb-7 flex items-center gap-2 text-[11px] font-semibold text-gs-muted">
              <Link href="/" className="hover:text-gs-brand">{common.home}</Link>
              <ChevronRight className="size-3" />
              <span className="text-gs-text">{product.name}</span>
            </div>
            <div className="grid min-w-0 gap-8 rounded-[var(--gs-radius-xl)] border border-gs-line bg-white p-3 shadow-[var(--gs-shadow-2)] sm:p-5 md:grid-cols-[0.8fr_1.2fr] md:items-center">
              <div className="min-w-0">
                <ProductVisual variant="public" tone={product.tone} image={activeImage} alt={product.name} className="h-64 rounded-[var(--gs-radius-lg)] sm:h-72" />
                {product.images.length > 1 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                    {product.images.map((image) => (
                      <button key={image.id} type="button" onClick={() => setActiveImageId(image.id)} className={`h-14 w-14 shrink-0 overflow-hidden rounded-[var(--gs-radius-md)] border bg-gs-sunken p-1 transition ${activeImage?.id === image.id ? "border-gs-brand ring-2 ring-gs-brand-soft" : "border-gs-line"}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={getProductImageSource(image)} alt={image.alt || product.name} className="size-full object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="min-w-0 px-3 pb-5 md:px-6 md:pb-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eaf4ed] px-3 py-1.5 text-[10px] font-extrabold tracking-wide text-[#417a56]"><ShieldCheck className="size-3" /> {copy.officialGuide}</span>
                <p className="mt-5 text-xs font-extrabold uppercase tracking-[0.14em] text-gs-brand">{[product.sku, product.model].filter(Boolean).join(" · ")}</p>
                <h1 className="mt-2 break-words text-[1.8rem] font-extrabold leading-tight tracking-[-0.045em] text-gs-navy-deep sm:text-4xl">{product.name}</h1>
                <p className="mt-4 max-w-xl text-sm leading-6 text-gs-muted">{product.description}</p>
                <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                  <a href="#tutorial" className="gs-button gs-button--primary h-11 font-extrabold"><Play className="size-4 fill-current" /> {copy.viewTutorials}</a>
                  <a href="#kendala" className="gs-button gs-button--secondary h-11 font-extrabold text-gs-text"><LifeBuoy className="size-4 text-gs-brand" /> {copy.haveIssue}</a>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="tutorial" className="scroll-mt-5 px-5 py-14 sm:px-8 sm:py-18">
          <div className="mx-auto max-w-6xl">
            <SectionHeading index="01" eyebrow={copy.tutorialsEyebrow} title={copy.tutorialsTitle} />
            {activeVideo ? (
              <div className="mt-8 grid gap-5 lg:grid-cols-[1.55fr_0.75fr]">
                <div className="overflow-hidden rounded-[var(--gs-radius-xl)] border border-gs-line bg-gs-navy-deep shadow-[var(--gs-shadow-3)]">
                  <TutorialPlayer url={getVideoUrl(activeVideo)} title={activeVideo.title} language={language} poster={activeVideo.thumbnailUrl} />
                  <div className="border-t border-white/10 p-5 text-white">
                    <div className="flex items-start justify-between gap-4">
                      <div><p className="text-base font-extrabold">{activeVideo.title}</p><p className="mt-1 text-xs leading-5 text-white/55">{activeVideo.description}</p></div>
                      {activeVideo.duration && <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-white/70"><Clock3 className="size-3" /> {activeVideo.duration}</span>}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="mb-3 text-[10px] font-extrabold tracking-[0.15em] text-gs-muted">{copy.videoList}</p>
                  {product.videos.map((video, index) => (
                    <button
                      key={video.id}
                      type="button"
                      onClick={() => setActiveVideoId(video.id)}
                      className={`flex w-full items-center gap-3 rounded-[var(--gs-radius-lg)] border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gs-brand ${video.id === activeVideo.id ? "border-gs-brand/35 bg-gs-tint" : "border-gs-line bg-white hover:border-gs-brand/25"}`}
                    >
                      {video.thumbnailUrl ? <span className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-[var(--gs-radius-md)] bg-gs-navy-deep">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={video.thumbnailUrl} alt="" className="size-full object-cover" />
                        <span className={`absolute inset-0 grid place-items-center ${video.id === activeVideo.id ? "bg-gs-brand/25" : "bg-black/10"}`}><Play className="size-4 fill-white text-white drop-shadow" /></span>
                      </span> : <span className={`grid size-10 shrink-0 place-items-center rounded-[var(--gs-radius-md)] text-xs font-extrabold ${video.id === activeVideo.id ? "bg-gs-brand text-white" : "bg-gs-sunken text-gs-muted"}`}>{String(index + 1).padStart(2, "0")}</span>}
                      <span className="min-w-0"><strong className="line-clamp-2 block text-xs leading-4">{video.title}</strong><small className="mt-1 block text-[10px] text-gs-muted">{video.duration || common.tutorial}</small></span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyBlock text={copy.noVideos} />
            )}
          </div>
        </section>

        <section id="kendala" className="scroll-mt-5 bg-white px-5 py-14 sm:px-8 sm:py-18">
          <div className="mx-auto max-w-6xl">
            <SectionHeading index="02" eyebrow={copy.issuesEyebrow} title={copy.issuesTitle} />
            <p className="mt-4 max-w-xl text-sm leading-6 text-gs-muted">{copy.issuesCopy}</p>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              {product.issues.map((issue) => {
                const isOpen = openIssueId === issue.id;
                return (
                  <article key={issue.id} className={`overflow-hidden rounded-[var(--gs-radius-lg)] border transition ${isOpen ? "border-gs-brand/30 bg-gs-tint" : "border-gs-line bg-white"}`}>
                    <button type="button" onClick={() => setOpenIssueId(isOpen ? null : issue.id)} className="flex w-full items-center gap-4 p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gs-brand">
                      <span className={`grid size-10 shrink-0 place-items-center rounded-full ${isOpen ? "bg-gs-brand text-white" : "bg-gs-brand-soft text-gs-brand"}`}><CircleHelp className="size-4" /></span>
                      <span className="flex-1"><strong className="block text-sm sm:text-base">{issue.title}</strong><small className="mt-1 block text-xs leading-5 text-gs-muted">{issue.summary}</small></span>
                      <ChevronDown className={`size-4 shrink-0 text-gs-muted transition ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isOpen && (
                      <div className="border-t border-gs-brand/15 px-5 pb-5 pt-5">
                        <ol className="space-y-4">
                          {issue.steps.map((step, index) => (
                            <li key={step} className="flex gap-3 text-xs leading-5 text-gs-muted"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-gs-navy-deep text-[10px] font-extrabold text-white">{index + 1}</span>{step}</li>
                          ))}
                        </ol>
                        {issue.warning && (
                          <div className="mt-5 flex gap-3 rounded-[var(--gs-radius-md)] bg-amber-50 p-4 text-xs leading-5 text-[#9d3d1c]"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {issue.warning}</div>
                        )}
                        <a href={getWhatsappUrl(content.whatsappNumber, product.name, issue.title, language)} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 text-xs font-extrabold text-[#2e8250]"><MessageCircle className="size-4" /> {copy.askSupport}</a>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            {product.issues.length === 0 && <EmptyBlock text={copy.noIssues} />}
          </div>
        </section>

        <section className="px-5 py-14 sm:px-8 sm:py-18">
          <div className="mx-auto max-w-6xl">
            <SectionHeading index="03" eyebrow={copy.faqEyebrow} title={copy.faqTitle} />
            <div className="mt-8 divide-y divide-gs-line border-y border-gs-line">
              {product.faqs.map((faq) => (
                <details key={faq.id} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-sm font-extrabold marker:hidden sm:text-base">
                    {faq.question}
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-gs-brand shadow-[var(--gs-shadow-1)]"><ChevronDown className="size-4 transition group-open:rotate-180" /></span>
                  </summary>
                  <p className="max-w-3xl pb-6 pr-10 text-sm leading-7 text-gs-muted">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section id="klaim-garansi" aria-labelledby="warranty-heading" className="px-5 pb-16 sm:px-8 sm:pb-20">
          <div className="mx-auto max-w-6xl rounded-[var(--gs-radius-xl)] border border-gs-brand/15 bg-white p-6 shadow-[var(--gs-shadow-2)] sm:p-9">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gs-brand-soft text-gs-brand"><ShieldCheck className="size-5" /></span>
              <div className="min-w-0">
                <h2 id="warranty-heading" className="text-xl font-extrabold">{copy.warrantyTitle}</h2>
                <p className="mt-2 break-words text-sm font-semibold">{product.name}</p>
                <p className="mt-1 break-all text-xs font-bold text-gs-brand">SKU: {product.sku}</p>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-gs-muted">{copy.warrantyCopy}</p>
                <p className="mt-2 text-xs leading-5 text-gs-muted">{copy.warrantyTerms}</p>
              </div>
            </div>
            <Link href="/lapor-kendala" className="gs-button gs-button--primary mt-6 mr-3 min-h-12 w-full font-extrabold sm:w-auto">{language === "id" ? "Lapor Kendala" : "Report an issue"}</Link>
            <Link href={`/service-center?${new URLSearchParams({ sku: product.sku, product: product.name }).toString()}`} className="gs-button gs-button--secondary mt-6 mr-3 min-h-12 w-full font-extrabold sm:w-auto"><MapPin aria-hidden="true" className="size-4" />Service Center</Link>
            <Link href={warrantyUrl} className="gs-button gs-button--primary mt-6 min-h-12 w-full font-extrabold sm:w-auto">
              <ShieldCheck className="size-4 shrink-0" /> {copy.warrantyAction}
            </Link>
          </div>
        </section>
      </main>

    </div>
  );
}

function SectionHeading({ index, eyebrow, title }: { index: string; eyebrow: string; title: string }) {
  return (
    <div className="flex items-start gap-4">
      <span className="mt-1 text-[11px] font-extrabold text-gs-brand">{index}</span>
      <div><p className="text-[10px] font-extrabold tracking-[0.15em] text-gs-muted">{eyebrow}</p><h2 className="mt-2 text-2xl font-extrabold tracking-[-0.035em] text-gs-navy-deep sm:text-3xl">{title}</h2></div>
    </div>
  );
}

function EmptyBlock({ text }: { text: string }) {
  return <div className="mt-8 rounded-[var(--gs-radius-lg)] border border-dashed border-[var(--gs-line-strong)] bg-white p-12 text-center text-sm text-gs-muted">{text}</div>;
}

function ProductPageSkeleton() {
  return (
    <div className="min-h-screen animate-pulse bg-gs-sunken">
      <div className="h-[68px] border-b border-gs-line bg-white" />
      <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8"><div className="h-[360px] rounded-[var(--gs-radius-xl)] bg-white" /><div className="mt-12 h-64 rounded-[var(--gs-radius-xl)] bg-white" /></div>
    </div>
  );
}
