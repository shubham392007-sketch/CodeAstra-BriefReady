import React, { useEffect, useState } from "react";
import { ArrowUp, Check, ChevronDown, Link2, Printer } from "lucide-react";
import { Sticker } from "@/components/brand/Sticker";
import { MaskedLineReveal } from "@/components/brand/MotionPrimitives";

export interface LegalSectionItem {
  id: string;
  number: string;
  title: string;
  content: React.ReactNode;
}

interface LegalPageLayoutProps {
  sticker: string;
  title: string;
  lastUpdated: string;
  summary: string;
  sections: LegalSectionItem[];
  sideGraphic?: React.ReactNode;
}

export const LegalPageLayout: React.FC<LegalPageLayoutProps> = ({
  sticker,
  title,
  lastUpdated,
  summary,
  sections,
  sideGraphic,
}) => {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? "");
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        }
      },
      { rootMargin: "-20% 0px -65% 0px", threshold: 0 }
    );

    sections.forEach((sec) => {
      const el = document.getElementById(sec.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [sections]);

  const copySectionLink = (id: string) => {
    const url = `${window.location.origin}${window.location.pathname}#${id}`;
    navigator.clipboard?.writeText(url);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <article className="py-10 sm:py-16 print:py-4">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        {/* Header */}
        <header className="mb-10 border-b-2 border-ink pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <Sticker color="mor" rotate={-2} className="mb-4">
                {sticker}
              </Sticker>
              <h1 className="font-display-tight text-[clamp(40px,5.5vw,76px)] leading-[0.96] text-ink">
                <MaskedLineReveal>{title}</MaskedLineReveal>
              </h1>
              <p className="mt-3 max-w-[680px] font-body text-base font-semibold text-ink/85">
                {summary}
              </p>
            </div>
            {sideGraphic && (
              <div className="hidden lg:block shrink-0 print:hidden">
                {sideGraphic}
              </div>
            )}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-md border-[1.5px] border-ink bg-cream-2 px-3 py-1 font-mono text-xs font-semibold text-ink">
                Last updated: {lastUpdated}
              </span>
              <span className="rounded-md border-[1.5px] border-ink bg-haldi px-3 py-1 font-mono text-[11px] font-bold uppercase text-ink">
                DRAFT — PENDING LEGAL REVIEW
              </span>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="print:hidden inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-[#FBF8F2] px-3.5 py-1.5 font-ui text-xs font-semibold uppercase text-ink hover:bg-haldi"
            >
              <Printer size={14} aria-hidden="true" />
              <span>Print Policy</span>
            </button>
          </div>
        </header>

        {/* Mobile Collapsible Table of Contents */}
        <div className="mb-6 lg:hidden print:hidden">
          <button
            type="button"
            onClick={() => setMobileTocOpen((v) => !v)}
            aria-expanded={mobileTocOpen}
            className="flex w-full items-center justify-between rounded-lg border-[1.5px] border-ink bg-cream-2 px-4 py-3 font-ui text-xs font-bold uppercase tracking-wider text-ink"
          >
            <span>Table of Contents ({sections.length} Sections)</span>
            <ChevronDown
              size={16}
              className={`transition-transform ${mobileTocOpen ? "rotate-180" : ""}`}
            />
          </button>
          {mobileTocOpen && (
            <nav
              aria-label="Legal table of contents"
              className="mt-2 rounded-lg border-[1.5px] border-ink bg-[#FBF8F2] p-3"
            >
              <ul className="space-y-1.5 font-ui text-xs">
                {sections.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      onClick={() => setMobileTocOpen(false)}
                      className="block rounded px-2 py-1.5 font-semibold text-ink hover:bg-haldi"
                    >
                      {sec.number}. {sec.title}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </div>

        {/* Main Grid: Sticky Left ToC + Readable Legal Document Column */}
        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <aside className="hidden lg:sticky lg:top-24 lg:block lg:col-span-4 print:hidden">
            <nav
              aria-label="Table of contents"
              className="rounded-xl border-2 border-ink bg-cream-2 p-5 shadow-sticker"
            >
              <p className="mb-3 font-ui text-xs font-bold uppercase tracking-wider text-ink/70">
                ON THIS PAGE
              </p>
              <ul className="space-y-1">
                {sections.map((sec) => {
                  const isActive = activeId === sec.id;
                  return (
                    <li key={sec.id}>
                      <a
                        href={`#${sec.id}`}
                        className={`block rounded-md px-2.5 py-1.5 font-ui text-[13px] transition-colors ${
                          isActive
                            ? "bg-haldi font-bold text-ink border border-ink"
                            : "font-medium text-ink/80 hover:bg-cream hover:text-ink"
                        }`}
                      >
                        <span className="font-mono text-[11px] mr-1.5 opacity-70">
                          {sec.number}.
                        </span>
                        {sec.title}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>

          {/* Readable Document Column */}
          <div className="lg:col-span-8">
            <div className="rounded-xl border-2 border-ink bg-[#FFFFFF] p-6 sm:p-10 shadow-card space-y-10">
              {sections.map((sec) => (
                <section
                  key={sec.id}
                  id={sec.id}
                  className="scroll-mt-24 border-b border-ink/15 pb-8 last:border-none last:pb-0"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-display text-2xl sm:text-3xl uppercase text-ink">
                      {sec.number}. {sec.title}
                    </h2>
                    <button
                      type="button"
                      onClick={() => copySectionLink(sec.id)}
                      aria-label={`Copy link to ${sec.title}`}
                      className="print:hidden inline-flex items-center gap-1 rounded-full border border-ink/25 bg-cream px-2.5 py-1 font-mono text-[10px] font-semibold text-ink/70 hover:border-ink hover:bg-haldi hover:text-ink"
                    >
                      {copiedId === sec.id ? (
                        <>
                          <Check size={11} /> Copied
                        </>
                      ) : (
                        <>
                          <Link2 size={11} /> Link
                        </>
                      )}
                    </button>
                  </div>
                  <div className="space-y-3 font-ui text-[15px] leading-[1.75] text-ink/90">
                    {sec.content}
                  </div>
                </section>
              ))}

              <div className="print:hidden flex justify-end pt-4">
                <a
                  href="#top"
                  onClick={(e) => {
                    e.preventDefault();
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="br-btn br-btn-ghost h-10 px-4 text-xs"
                >
                  <ArrowUp size={14} aria-hidden="true" />
                  <span>BACK TO TOP</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
};

export const PlaceholderTag: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <span className="inline-block rounded border border-kesari bg-[#FFD9C2] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-ink">
    [REQUIRES BUSINESS CONFIRMATION: {children}]
  </span>
);
