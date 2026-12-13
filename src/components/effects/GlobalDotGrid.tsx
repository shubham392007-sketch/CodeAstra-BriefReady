import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import DotGrid from "./DotGrid";
import { ParticleBurstOverlay } from "./ParticleBurstOverlay";
import {
  ParticleBurst,
  createParticleBurst,
} from "./particleBurstUtils";
import { preloadAllCursorAssets } from "@/components/cursor/cursorUtils";

const MAX_ACTIVE_BURSTS = 6;

export const GlobalDotGrid: React.FC = () => {
  const { pathname } = useLocation();
  const suppressGrid = pathname.startsWith("/app/pdf-editor");
  const [hasFinePointer, setHasFinePointer] = useState(true);
  const [isCompactViewport, setIsCompactViewport] = useState(false);
  const [bursts, setBursts] = useState<ParticleBurst[]>([]);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    const idleWin = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | undefined;
    let fallbackTimer: number | undefined;
    if (typeof idleWin.requestIdleCallback === "function") {
      idleId = idleWin.requestIdleCallback(() => preloadAllCursorAssets(), { timeout: 1500 });
    } else {
      fallbackTimer = window.setTimeout(() => preloadAllCursorAssets(), 300);
    }

    const fineQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => {
      setHasFinePointer(fineQuery.matches);
      setIsCompactViewport(window.innerWidth < 768);
    };

    update();
    fineQuery.addEventListener("change", update);
    window.addEventListener("resize", update, { passive: true });

    const timers = timersRef.current;
    return () => {
      if (idleId !== undefined && typeof idleWin.cancelIdleCallback === "function") {
        idleWin.cancelIdleCallback(idleId);
      }
      if (fallbackTimer !== undefined) {
        window.clearTimeout(fallbackTimer);
      }
      fineQuery.removeEventListener("change", update);
      window.removeEventListener("resize", update);
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  // Keep active bursts aligned with page scroll just like DotGrid shockwaves
  useEffect(() => {
    if (bursts.length === 0) return;
    let lastY = window.scrollY;
    const onScroll = () => {
      const currentY = window.scrollY;
      const dy = currentY - lastY;
      lastY = currentY;
      if (dy === 0) return;
      setBursts((prev) =>
        prev.map((b) => ({ ...b, originY: b.originY - dy }))
      );
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [bursts.length > 0]);

  const handleShockwave = useCallback(
    (payload: {
      x: number;
      y: number;
      durationMs: number;
      shockRadius: number;
    }) => {
      if (typeof document !== "undefined") {
        const el = document.elementFromPoint(payload.x, payload.y);
        if (el && el.closest("[data-precision-surface='true']")) {
          return;
        }
      }
      const burst = createParticleBurst({
        x: payload.x,
        y: payload.y,
        durationMs: payload.durationMs,
        shockRadius: payload.shockRadius,
        isCompactViewport,
      });

      setBursts((prev) => [...prev.slice(-(MAX_ACTIVE_BURSTS - 1)), burst]);

      const timerId = window.setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== burst.id));
        timersRef.current = timersRef.current.filter((id) => id !== timerId);
      }, payload.durationMs + 80);

      timersRef.current.push(timerId);
    },
    [isCompactViewport]
  );

  if (suppressGrid) return null;

  return (
    <>
      <div aria-hidden="true" className="briefready-dot-grid">
        <DotGrid
          baseColor="#B89B82"
          activeColor="#8A684D"
          shape="circle"
          dotSize={3.2}
          gap={isCompactViewport ? 24 : 18}
          proximity={140}
          strength={1}
          bounce={0.6}
          tension={0.4}
          returnDuration={0.8}
          shockRadius={320}
          shockStrength={5}
          swell={0.8}
          stretch={0.5}
          glow={0.4}
          fade={0}
          opacity={0.35}
          intro={true}
          mouseInteraction={hasFinePointer}
          clickShock={true}
          onShockwave={handleShockwave}
        />
      </div>

      {/* Rendered as sibling at z-30 (above z-[1] cards/panels, below z-40 header, z-50 modals, z-[9999] 3D cursor) */}
      <ParticleBurstOverlay bursts={bursts} scrollOffsetY={0} />
    </>
  );
};
