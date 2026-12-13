import React, { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  useVelocity,
} from "framer-motion";
import { CURSOR_SIZES } from "./cursorConfig";
import {
  getCursorForRoute,
  isInteractiveTarget,
  isNativeCursorTarget,
  preloadAllCursorAssets,
} from "./cursorUtils";
import { CustomCursor } from "./CustomCursor";

export const CustomCursorProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { pathname } = useLocation();
  const shouldReduce = useReducedMotion();

  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [isHovering, setIsHovering] = useState(false);
  const [isPressed, setIsPressed] = useState(false);
  const [nativeOverride, setNativeOverride] = useState(false);
  const [cursorSize, setCursorSize] = useState<number>(
    CURSOR_SIZES.defaultDesktop
  );

  const visibleRef = useRef(false);

  const rawX = useMotionValue(-200);
  const rawY = useMotionValue(-200);

  const smoothX = useSpring(rawX, {
    stiffness: shouldReduce ? 1000 : 520,
    damping: shouldReduce ? 80 : 38,
    mass: 0.35,
  });
  const smoothY = useSpring(rawY, {
    stiffness: shouldReduce ? 1000 : 520,
    damping: shouldReduce ? 80 : 38,
    mass: 0.35,
  });

  const xVel = useVelocity(smoothX);
  const velocityRotate = useTransform(xVel, [-900, 0, 900], [-6, 0, 6]);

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

    const finePointerQuery = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    );
    const updateCapability = () => {
      const hasFinePointer = finePointerQuery.matches;
      setEnabled(hasFinePointer);
      setCursorSize(
        window.innerWidth < 1280
          ? CURSOR_SIZES.smallDesktop
          : CURSOR_SIZES.defaultDesktop
      );
    };

    updateCapability();
    finePointerQuery.addEventListener("change", updateCapability);
    window.addEventListener("resize", updateCapability, { passive: true });

    return () => {
      if (idleId !== undefined && typeof idleWin.cancelIdleCallback === "function") {
        idleWin.cancelIdleCallback(idleId);
      }
      if (fallbackTimer !== undefined) {
        window.clearTimeout(fallbackTimer);
      }
      finePointerQuery.removeEventListener("change", updateCapability);
      window.removeEventListener("resize", updateCapability);
    };
  }, []);

  const isEditorRoute = pathname.startsWith("/app/pdf-editor");

  useEffect(() => {
    if (!enabled || isEditorRoute) {
      document.documentElement.removeAttribute("data-custom-cursor");
      return;
    }

    if (visible && !nativeOverride) {
      document.documentElement.setAttribute("data-custom-cursor", "active");
    } else {
      document.documentElement.removeAttribute("data-custom-cursor");
    }
  }, [enabled, isEditorRoute, visible, nativeOverride]);

  useEffect(() => {
    if (!enabled || isEditorRoute) return;

    const onMouseMove = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);

      if (!visibleRef.current) {
        visibleRef.current = true;
        setVisible(true);
      }

      const useNative = isNativeCursorTarget(e.target);
      setNativeOverride(useNative);
      setIsHovering(!useNative && isInteractiveTarget(e.target));
    };

    const onMouseDown = () => setIsPressed(true);
    const onMouseUp = () => setIsPressed(false);
    const onMouseLeave = () => {
      visibleRef.current = false;
      setVisible(false);
      setIsPressed(false);
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("mouseup", onMouseUp, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("mouseleave", onMouseLeave);
      document.documentElement.removeAttribute("data-custom-cursor");
    };
  }, [enabled, rawX, rawY]);

  const activeAsset = getCursorForRoute(pathname);

  return (
    <>
      {children}
      {enabled && !isEditorRoute && (
        <CustomCursor
          x={smoothX}
          y={smoothY}
          velocityRotate={velocityRotate}
          asset={activeAsset}
          size={cursorSize}
          visible={visible && !nativeOverride}
          isHovering={isHovering}
          isPressed={isPressed}
        />
      )}
    </>
  );
};
