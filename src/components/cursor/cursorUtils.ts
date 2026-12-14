import {
  CURSOR_ASSETS,
  CursorAssetConfig,
  CursorAssetKey,
  ROUTE_CURSOR_MAP,
} from "./cursorConfig";

export function getCursorForRoute(pathname: string): CursorAssetConfig {
  const normalized = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  if (
    normalized === "/app" ||
    normalized.startsWith("/app/") ||
    normalized === "/client" ||
    normalized.startsWith("/client/")
  ) {
    return CURSOR_ASSETS.pencil;
  }
  const key: CursorAssetKey | undefined = ROUTE_CURSOR_MAP[normalized];
  return CURSOR_ASSETS[key ?? "pencil"];
}

export function isNativeCursorTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (target.isContentEditable) return true;
  return Boolean(
    target.closest(
      "input, textarea, select, [contenteditable='true'], [data-precision-surface='true']"
    )
  );
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      "a, button, [role='button'], [role='tab'], .br-btn, summary, [data-cursor-hover='true']"
    )
  );
}

let preloaded = false;

export function preloadAllCursorAssets(): void {
  if (preloaded || typeof window === "undefined") return;
  preloaded = true;
  Object.values(CURSOR_ASSETS).forEach((asset) => {
    const img = new Image();
    img.src = asset.src;
  });
}
