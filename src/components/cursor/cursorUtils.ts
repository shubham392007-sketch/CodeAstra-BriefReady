import {
  CURSOR_ASSETS,
  CursorAssetConfig,
  CursorAssetKey,
  ROUTE_CURSOR_MAP,
} from "./cursorConfig";

export function getCursorForRoute(pathname: string): CursorAssetConfig {
  const normalized = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  let key: CursorAssetKey | undefined = ROUTE_CURSOR_MAP[normalized];
  if (!key) {
    if (
      normalized.startsWith("/app/documents/") &&
      normalized.endsWith("/versions")
    ) {
      key = ROUTE_CURSOR_MAP["/app/versions"];
    } else if (normalized.startsWith("/app/documents/")) {
      key = ROUTE_CURSOR_MAP["/app/documents"];
    } else if (normalized.startsWith("/app/pdf-editor/")) {
      key = ROUTE_CURSOR_MAP["/app/pdf-editor"];
    } else if (normalized.startsWith("/app/projects/")) {
      key = ROUTE_CURSOR_MAP["/app/projects"];
    } else if (normalized.startsWith("/app/workspace/")) {
      key = ROUTE_CURSOR_MAP["/app/workspace"];
    } else if (normalized.startsWith("/app/clarifications/")) {
      key = ROUTE_CURSOR_MAP["/app/clarifications"];
    } else if (normalized.startsWith("/app/brief/")) {
      key = ROUTE_CURSOR_MAP["/app/brief"];
    }
  }
  return CURSOR_ASSETS[key ?? "pencil"];
}

export function isNativeCursorTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (target.isContentEditable) return true;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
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
