type PopStateGuard = (e: PopStateEvent) => void;

let activePopStateGuard: PopStateGuard | null = null;
let popStateListenerInstalled = false;

/**
 * Installs a single root-level popstate listener before BrowserRouter mounts
 * so active editors can intercept browser back/forward transitions before
 * React Router unmounts the view.
 */
export function installEarlyPopStateGuard(): void {
  if (popStateListenerInstalled || typeof window === "undefined") return;
  popStateListenerInstalled = true;
  window.addEventListener(
    "popstate",
    (e: PopStateEvent) => {
      activePopStateGuard?.(e);
    },
    true
  );
}

export function setActivePopStateGuard(guard: PopStateGuard | null): void {
  installEarlyPopStateGuard();
  activePopStateGuard = guard;
}
