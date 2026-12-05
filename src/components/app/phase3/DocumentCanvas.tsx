import React from "react";
import { CheckCircle2, HelpCircle } from "lucide-react";
import type { NativeDocSection } from "@/data/mockPhase3";
import type { DocFormatState } from "./DocumentToolbar";
import { cn } from "@/lib/utils";

interface DocumentCanvasProps {
  title: string;
  sections: NativeDocSection[];
  activeSectionId: string;
  onSelectSection: (id: string) => void;
  onUpdateSectionBody: (id: string, body: string) => void;
  format: DocFormatState;
  marginLabel: string;
  lineSpacing: string;
  insertedBlocks: string[];
  previewMode?: boolean;
}

export const DocumentCanvas: React.FC<DocumentCanvasProps> = ({
  title,
  sections,
  activeSectionId,
  onSelectSection,
  onUpdateSectionBody,
  format,
  marginLabel,
  lineSpacing,
  insertedBlocks,
  previewMode = false,
}) => {
  const paddingCls =
    marginLabel === "Narrow"
      ? "p-5 sm:p-7"
      : marginLabel === "Wide"
        ? "p-8 sm:p-12"
        : "p-6 sm:p-10";

  return (
    <div
      className={cn(
        "mx-auto rounded-lg border-2 border-ink bg-white shadow-card transition-all",
        format.pageLayout === "Wide" ? "max-w-4xl" : "max-w-3xl",
        paddingCls
      )}
    >
      {/* Page Header */}
      <div className="border-b-2 border-ink pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <span className="rounded-[6px] border border-ink bg-cream px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            NATIVE BRIEFREADY DOCUMENT · SRC-001
          </span>
          <span className="font-mono text-[10px] font-semibold text-ink/60">
            Page 1 of 2 · {marginLabel} Margins
          </span>
        </div>
        <h2 className="font-display text-3xl sm:text-4xl uppercase leading-none text-ink">
          {title}
        </h2>
      </div>

      {/* Sections */}
      <div className="mt-6 space-y-6">
        {sections.map((sec, idx) => {
          const isSelected = sec.id === activeSectionId && !previewMode;
          return (
            <React.Fragment key={sec.id}>
              {idx === 4 && (
                <div className="flex items-center gap-3 py-2">
                  <div className="h-[1px] flex-1 border-t border-dashed border-ink/35" />
                  <span className="font-mono text-[10px] font-bold uppercase text-ink/55">
                    Page Break · Page 2 of 2
                  </span>
                  <div className="h-[1px] flex-1 border-t border-dashed border-ink/35" />
                </div>
              )}

              <div
                onClick={() => !previewMode && onSelectSection(sec.id)}
                className={cn(
                  "rounded-md border p-3.5 transition-all",
                  isSelected
                    ? "border-2 border-jamun bg-cream/40"
                    : "border-transparent hover:border-ink/20"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h3 className="font-display text-xl uppercase text-ink">
                    {sec.heading}
                  </h3>
                  {sec.evidenceRef && (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-[6px] border px-2 py-0.5 font-mono text-[10px] font-bold uppercase",
                        sec.evidenceRef.state === "confirmed"
                          ? "border-ink bg-[#D7F7E3] text-ink"
                          : "border-ink bg-[#FBF3B5] text-ink"
                      )}
                    >
                      {sec.evidenceRef.state === "confirmed" ? (
                        <CheckCircle2 size={11} />
                      ) : (
                        <HelpCircle size={11} />
                      )}
                      <span>{sec.evidenceRef.label}</span>
                    </span>
                  )}
                </div>

                {previewMode ? (
                  <p
                    style={{
                      fontSize: format.fontSize,
                      color: format.textColor,
                      lineHeight: lineSpacing === "Relaxed" ? 1.8 : 1.55,
                    }}
                    className={cn(
                      "font-ui",
                      format.bold && "font-bold",
                      format.italic && "italic",
                      format.underline && "underline",
                      format.align === "center" && "text-center",
                      format.align === "right" && "text-right",
                      format.highlight && "bg-[#FBF3B5] px-1"
                    )}
                  >
                    {sec.body}
                  </p>
                ) : (
                  <textarea
                    rows={3}
                    aria-label={`${sec.label} content`}
                    value={sec.body}
                    onChange={(e) => onUpdateSectionBody(sec.id, e.target.value)}
                    style={{
                      fontSize: format.fontSize,
                      color: format.textColor,
                      lineHeight: lineSpacing === "Relaxed" ? 1.8 : 1.55,
                    }}
                    className={cn(
                      "w-full rounded border border-ink/20 bg-white p-2.5 font-ui focus:border-ink",
                      format.bold && "font-bold",
                      format.italic && "italic",
                      format.underline && "underline",
                      format.align === "center" && "text-center",
                      format.align === "right" && "text-right",
                      format.highlight && "bg-[#FBF3B5]"
                    )}
                  />
                )}

                {sec.bullets && (
                  <ul
                    className={cn(
                      "mt-2.5 space-y-1 pl-5 font-ui text-xs sm:text-[13px] text-ink/90",
                      format.numberedList ? "list-decimal" : "list-disc"
                    )}
                  >
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            </React.Fragment>
          );
        })}

        {insertedBlocks.map((block, idx) => (
          <div
            key={idx}
            className="rounded-md border-2 border-dashed border-ink/40 bg-cream p-3 text-center font-mono text-xs font-semibold text-ink/75"
          >
            {block}
          </div>
        ))}
      </div>

      {/* Footer Page Number */}
      <div className="mt-8 flex items-center justify-between border-t border-ink/15 pt-3 font-mono text-[10px] text-ink/60">
        <span>BriefReady Document Studio · Evidence-Backed Proposal</span>
        <span>Page 2 of 2</span>
      </div>
    </div>
  );
};
