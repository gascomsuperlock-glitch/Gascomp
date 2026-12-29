"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ArrowRight, BookOpenCheck, CircleHelp, Clock3, MessageCircle, Play, ScanLine, Search, ShieldCheck, X } from "lucide-react";
import { HomeHero } from "@/features/catalog/components/home-hero";
import { useContent } from "@/features/catalog/hooks/use-content";
import { ProductVisual } from "@/features/catalog/components/product-visual";
import { SiteHeader } from "@/shared/components/site-header";
import { Brand } from "@/shared/components/brand";
import { getPrimaryProductImage } from "@/features/catalog/model/product-utils";
import { getWhatsappUrl } from "@/shared/lib/whatsapp";
import { dictionaries } from "@/shared/i18n/dictionaries";
import { useLanguage } from "@/shared/i18n/language-context";
import styles from "./home-page.module.css";

const PRODUCTS_PER_PAGE = 6;

export function HomePage() {
  const { content, hydrated } = useContent();
  const { language } = useLanguage();
  const copy = dictionaries[language].home;
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const catalogHeading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const publishedProducts = useMemo(() => content.products.filter((product) => product.published && !product.archived), [content.products]);
  const filteredProducts = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return publishedProducts.filter((product) => `${product.name} ${product.model} ${product.sku}`.toLowerCase().includes(normalized));
  }, [publishedProducts, query]);
  const pageCount = Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const startIndex = (currentPage - 1) * PRODUCTS_PER_PAGE;
  const visibleProducts = filteredProducts.slice(startIndex, startIndex + PRODUCTS_PER_PAGE);
  const formatNumber = (value: number) => new Intl.NumberFormat(language).format(value);

  function changePage(nextPage: number) {
    setPage(nextPage);
    catalogHeading.current?.focus({ preventScroll: true });
    catalogHeading.current?.scrollIntoView({ block: "start" });
  }

  const supportUrl = getWhatsappUrl(content.whatsappNumber, undefined, undefined, language);
  const helpSteps = [
    { icon: Play, title: copy.helpStepOneTitle, copy: copy.helpStepOneCopy },
    { icon: BookOpenCheck, title: copy.helpStepTwoTitle, copy: copy.helpStepTwoCopy },
    { icon: MessageCircle, title: copy.helpStepThreeTitle, copy: copy.helpStepThreeCopy },
  ];

  function clearSearch() {
    setQuery("");
    setPage(1);
    searchInput.current?.focus();
  }

  return (
    <div className={styles.page}>
      <a href="#main-content" className={styles.skipLink}>{copy.skipToContent}</a>
      <SiteHeader />
      <main id="main-content" tabIndex={-1}>
        <HomeHero whatsappNumber={content.whatsappNumber} />
        <div className={styles.quickLinks}>
          <a href="#produk"><BookOpenCheck aria-hidden="true" /> {copy.productGuides} <ArrowRight aria-hidden="true" /></a>
          <Link href="/klaim-garansi"><ShieldCheck aria-hidden="true" /> {copy.warrantySupport} <ArrowRight aria-hidden="true" /></Link>
          <Link href="/lapor-kendala"><CircleHelp aria-hidden="true" /> {language === "id" ? "Lapor Kendala" : "Report an issue"} <ArrowRight aria-hidden="true" /></Link>
          <a href="#hubungi"><MessageCircle aria-hidden="true" /> {copy.helpingHand} <ArrowRight aria-hidden="true" /></a>
        </div>

        <section id="produk" className={styles.catalog} aria-labelledby="catalog-title">
          <div className={styles.container}>
            <div className={styles.sectionHeading}>
              <div><p className={styles.eyebrow}>{copy.catalogEyebrow}</p><h2 ref={catalogHeading} id="catalog-title" tabIndex={-1}>{copy.catalogTitleStart}<br /><span>{copy.catalogTitleEnd}</span></h2></div>
              <p>{copy.catalogDescription}</p>
            </div>
            <div className={styles.searchRow}>
              <label className={styles.search}>
                <Search aria-hidden="true" size={21} />
                <span className="sr-only">{copy.searchLabel}</span>
                <input ref={searchInput} name="product-search" type="search" autoComplete="off" spellCheck={false} value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder={copy.searchPlaceholder} />
              </label>
              {query && <button type="button" onClick={clearSearch} className={styles.clearSearch}><X aria-hidden="true" size={16} /> {copy.clear}</button>}
              <p role="status" className={styles.resultCount}>{hydrated ? `${filteredProducts.length ? `${formatNumber(startIndex + 1)}–${formatNumber(startIndex + visibleProducts.length)} ${copy.of} ` : ""}${formatNumber(filteredProducts.length)} ${filteredProducts.length === 1 ? copy.product : copy.products}` : copy.loadingProducts}</p>
            </div>
            <div className={styles.products} aria-busy={!hydrated}>
              {hydrated && visibleProducts.map((product) => (
                <Link key={product.id} href={`/produk/${product.slug}`} className={`${styles.productCard} gs-fx-lift gs-fx-rise`}>
                  <div className={styles.productImage}><ProductVisual variant="public" tone={product.tone} image={getPrimaryProductImage(product)} alt={product.name} className="h-60 rounded-[var(--gs-radius-md)]" /><span className={styles.productBadge}>{copy.productGuide}</span></div>
                  <div className={styles.productCopy}>
                    <p translate="no">{[product.sku, product.model].filter(Boolean).join(" · ")}</p>
                    <h3 translate="no">{product.name}</h3>
                    <p className={styles.productDescription}>{product.description || copy.productFallback}</p>
                    <span className={styles.productAction}>{copy.productAction} <span><ArrowRight aria-hidden="true" size={19} /></span></span>
                  </div>
                </Link>
              ))}
            </div>
            {hydrated && pageCount > 1 && <nav className={styles.pagination} aria-label={copy.paginationLabel}>
              <button type="button" disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)}>{copy.previousPage}</button>
              <p role="status">{copy.page} {formatNumber(currentPage)} {copy.of} {formatNumber(pageCount)}</p>
              <button type="button" disabled={currentPage === pageCount} onClick={() => changePage(currentPage + 1)}>{copy.nextPage}</button>
            </nav>}
            {hydrated && filteredProducts.length === 0 && <div className={styles.empty}>
              <CircleHelp aria-hidden="true" size={36} />
              <h3>{publishedProducts.length === 0 ? copy.guidesComing : copy.noMatch}</h3>
              <p>{publishedProducts.length === 0 ? copy.guidesComingCopy : copy.noMatchCopy}</p>
              <div>{query && <button type="button" onClick={clearSearch}>{copy.clearSearch} <X aria-hidden="true" size={16} /></button>}<a href={supportUrl} target="_blank" rel="noreferrer">{copy.askSupport} <ArrowRight aria-hidden="true" size={16} /></a></div>
            </div>}
            <div className={styles.qrNote}><ScanLine aria-hidden="true" size={25} /><p>{copy.qrLead} <strong>{copy.qrStrong}</strong></p></div>
          </div>
        </section>

        <section id="bantuan" className={styles.help} aria-labelledby="help-title">
          <div className={styles.container}>
            <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>{copy.helpEyebrow}</p><h2 id="help-title">{copy.helpTitleStart}<br />{copy.helpTitleEnd}</h2></div><p>{copy.helpDescription}</p></div>
            <div className={styles.helpCards}>{helpSteps.map(({ icon: Icon, title, copy }, index) => <div key={title} className={`${styles.helpCard} gs-fx-rise`}>
              <div><span className={styles.helpIcon}><Icon aria-hidden="true" size={25} /></span><span className={styles.stepNumber}>0{index + 1}</span></div>
              <h3>{title}</h3><p>{copy}</p>
            </div>)}</div>
          </div>
        </section>

        <section id="hubungi" className={`${styles.contact} gs-fx-grid gs-fx-glow gs-on-dark`} aria-labelledby="contact-title">
          <div className={`${styles.contactInner} gs-fx-glass gs-fx-glass--dark`}>
            <div><p className={styles.eyebrow}>{copy.contactEyebrow}</p><h2 id="contact-title">{copy.contactTitleStart}<br /><span>{copy.contactTitleEnd}</span></h2><p className={styles.hours}><Clock3 aria-hidden="true" size={17} /> {content.supportHours}</p></div>
            <a href={supportUrl} target="_blank" rel="noreferrer" className={`${styles.contactAction} gs-button gs-button--lime`}><MessageCircle aria-hidden="true" size={21} /> {copy.chatWhatsapp} <ArrowRight aria-hidden="true" size={20} /></a>
          </div>
        </section>
      </main>
      <footer className={styles.footer}><div className={styles.container}><Brand compact /><p>{copy.footerMessage}</p><span>{copy.footerName}</span></div></footer>
    </div>
  );
}
