import React, { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { AlertCircle, MousePointer2, RefreshCw, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GuideAnnotation, GuideStep } from "./guideTypes";

const LOADED_SCREENSHOT_URLS = new Set<string>();
const IN_FLIGHT_PRELOADS = new Set<string>();

export function isScreenshotCached(url: string): boolean {
  return LOADED_SCREENSHOT_URLS.has(url);
}

export function preloadGuideScreenshots(urls: string[]): void {
  if (typeof window === "undefined" || typeof Image === "undefined") return;
  for (const raw of urls) {
    const url = (raw || "").trim();
    if (!url || LOADED_SCREENSHOT_URLS.has(url) || IN_FLIGHT_PRELOADS.has(url)) {
      continue;
    }
    IN_FLIGHT_PRELOADS.add(url);
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      IN_FLIGHT_PRELOADS.delete(url);
      if (img.naturalWidth > 0) {
        LOADED_SCREENSHOT_URLS.add(url);
      }
    };
    img.onerror = () => {
      IN_FLIGHT_PRELOADS.delete(url);
    };
    img.src = url;
  }
}

interface GuideScreenshotStageProps {
  step: GuideStep;
  activeAnnotationIndex: number;
  onSelectAnnotation: (index: number) => void;
  onImageReadyChange?: (ready: boolean) => void;
  accent?: "haldi" | "mor";
}

export const GuideScreenshotStage: React.FC<GuideScreenshotStageProps> = ({
  step,
  activeAnnotationIndex,
  onSelectAnnotation,
  onImageReadyChange,
  accent = "haldi",
}) => {
  const reducedMotion = useReducedMotion();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [imgState, setImgState] = useState<"loading" | "loaded" | "error">(() =>
    LOADED_SCREENSHOT_URLS.has(step.screenshotUrl) ? "loaded" : "loading"
  );
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
    const alreadyReady =
      LOADED_SCREENSHOT_URLS.has(step.screenshotUrl) ||
      Boolean(imgRef.current?.complete && imgRef.current.naturalWidth > 0);
    if (alreadyReady) {
      LOADED_SCREENSHOT_URLS.add(step.screenshotUrl);
      setImgState("loaded");
      onImageReadyChange?.(true);
    } else {
      setImgState("loading");
      onImageReadyChange?.(false);
    }
  }, [step.screenshotUrl, retryKey, onImageReadyChange]);

  const activeAnnotation: GuideAnnotation | undefined =
    step.annotations[activeAnnotationIndex] ?? step.annotations[0];

  const zoomOriginX = activeAnnotation ? `${activeAnnotation.xPct}%` : "50%";
  const zoomOriginY = activeAnnotation ? `${activeAnnotation.yPct}%` : "50%";

  return (
    <div className="space-y-2">
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-lg border-2 border-ink bg-cream-2 shadow-sticker",
          imgState !== "loaded" && "min-h-[200px]"
        )}
      >
        {imgState === "loading" && (
          <div
            data-testid="guide-preview-loading"
            className="absolute inset-0 z-10 flex items-center justify-center bg-cream-2 font-mono text-[11px] font-bold uppercase text-ink/60"
          >
            Loading screen preview...
          </div>
        )}

        {imgState === "error" ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 bg-cream-2 p-4 text-center">
            <AlertCircle size={20} className="text-kesari" />
            <p className="font-ui text-xs font-bold text-ink">
              Screenshot unavailable ({step.routeLabel})
            </p>
            <p className="font-mono text-[10px] text-ink/65">
              Expected asset: {step.screenshotUrl}
            </p>
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="br-btn br-btn-ghost mt-1 px-3 py-1 text-[10px]"
            >
              <RefreshCw size={11} />
              <span>Retry Preview</span>
            </button>
          </div>
        ) : (
          <div
            className="relative w-full transition-transform duration-300 ease-out"
            style={{
              transformOrigin: `${zoomOriginX} ${zoomOriginY}`,
              transform: zoomed ? "scale(1.38)" : "scale(1)",
            }}
          >
            <img
              ref={imgRef}
              key={`${step.screenshotUrl}-${retryKey}`}
              src={step.screenshotUrl}
              alt={step.screenshotAlt}
              loading="eager"
              decoding="async"
              onLoad={() => {
                LOADED_SCREENSHOT_URLS.add(step.screenshotUrl);
                setImgState("loaded");
                onImageReadyChange?.(true);
              }}
              onError={() => {
                setImgState("error");
                onImageReadyChange?.(false);
              }}
              className="block h-auto w-full select-none"
            />

            {/* Spotlight highlight around active control */}
            {imgState === "loaded" && activeAnnotation && (
              <motion.div
                key={`${step.id}-${activeAnnotation.id}-spotlight`}
                aria-hidden="true"
                initial={reducedMotion ? false : { opacity: 0.4, scale: 0.96 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  left: `${Math.max(0, activeAnnotation.xPct - activeAnnotation.wPct / 2)}%`,
                  top: `${Math.max(0, activeAnnotation.yPct - activeAnnotation.hPct / 2)}%`,
                  width: `${Math.min(100, Math.max(4, activeAnnotation.wPct))}%`,
                  height: `${Math.min(100, Math.max(5, activeAnnotation.hPct))}%`,
                }}
                transition={{ duration: reducedMotion ? 0 : 0.28, ease: "easeOut" }}
                className={cn(
                  "pointer-events-none absolute rounded-md border-2 border-ink shadow-[0_0_0_9999px_rgba(35,31,32,0.22)] ring-2",
                  accent === "mor" ? "bg-mor/25 ring-mor" : "bg-haldi/25 ring-haldi"
                )}
              />
            )}

            {/* Numbered interactive markers */}
            {imgState === "loaded" &&
              step.annotations.map((ann, idx) => {
                const isSelected = idx === activeAnnotationIndex;
                return (
                  <button
                    key={ann.id}
                    type="button"
                    onClick={() => onSelectAnnotation(idx)}
                    aria-label={`Highlight ${ann.order}: ${ann.label}`}
                    title={`${ann.order}. ${ann.label}`}
                    style={{
                      left: `${ann.xPct}%`,
                      top: `${ann.yPct}%`,
                    }}
                    className={cn(
                      "absolute z-10 -translate-x-1/2 -translate-y-1/2 inline-flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-ink px-1.5 font-mono text-[10px] font-bold transition-transform",
                      isSelected
                        ? accent === "mor"
                          ? "scale-110 bg-mor text-ink shadow-sticker"
                          : "scale-110 bg-haldi text-ink shadow-sticker"
                        : "bg-cream text-ink hover:scale-105 hover:bg-white"
                    )}
                  >
                    {ann.order}
                  </button>
                );
              })}

            {/* Animated pointer moving along active markers */}
            {imgState === "loaded" && activeAnnotation && (
              <motion.div
                aria-hidden="true"
                initial={false}
                animate={{
                  left: `${Math.min(96, activeAnnotation.xPct + 1.4)}%`,
                  top: `${Math.min(94, activeAnnotation.yPct + 2.2)}%`,
                }}
                transition={{
                  type: reducedMotion ? "tween" : "spring",
                  duration: reducedMotion ? 0 : 0.35,
                  stiffness: 240,
                  damping: 22,
                }}
                className="pointer-events-none absolute z-20 drop-shadow-[1px_2px_0_#231F20]"
              >
                <MousePointer2
                  size={18}
                  className={cn(
                    "text-ink stroke-[2.2]",
                    accent === "mor" ? "fill-mor" : "fill-haldi"
                  )}
                />
              </motion.div>
            )}
          </div>
        )}

        {imgState === "loaded" && (
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            aria-label={zoomed ? "Reset screenshot zoom" : "Zoom in on highlighted area"}
            title={zoomed ? "Reset zoom" : "Zoom onto highlighted element"}
            className="absolute right-2 top-2 z-30 inline-flex h-7 items-center gap-1 rounded border border-ink bg-cream/95 px-2 font-mono text-[10px] font-bold uppercase text-ink shadow-sticker hover:bg-white"
          >
            {zoomed ? <ZoomOut size={11} /> : <ZoomIn size={11} />}
            <span>{zoomed ? "1x" : "Zoom"}</span>
          </button>
        )}
      </div>

      {/* Synchronized active marker callout */}
      {activeAnnotation && (
        <div
          data-testid="guide-annotation-callout"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border-[1.5px] border-ink bg-cream-2 px-3 py-2"
        >
          <div className="flex min-w-0 items-start gap-2">
            <span
              className={cn(
                "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ink font-mono text-[10px] font-bold text-ink",
                accent === "mor" ? "bg-mor" : "bg-haldi"
              )}
            >
              {activeAnnotation.order}
            </span>
            <div className="min-w-0">
              <p className="font-ui text-xs font-bold text-ink">
                {activeAnnotation.label}
              </p>
              <p className="font-ui text-[11px] leading-snug text-ink/80">
                {activeAnnotation.detail}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {step.annotations.map((ann, idx) => (
              <button
                key={ann.id}
                type="button"
                onClick={() => onSelectAnnotation(idx)}
                className={cn(
                  "rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold",
                  idx === activeAnnotationIndex
                    ? accent === "mor"
                      ? "border-ink bg-mor text-ink"
                      : "border-ink bg-haldi text-ink"
                    : "border-ink/25 bg-white text-ink/70 hover:border-ink"
                )}
              >
                #{ann.order}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
