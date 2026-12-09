import { lazy, type ComponentType } from "react";

const RELOAD_KEY_PREFIX = "briefready_chunk_reload:";

function isDynamicImportError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Outdated Optimize Dep|Loading chunk/i.test(
    msg
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  chunkName: string
) {
  return lazy(async () => {
    try {
      const mod = await importer();
      try {
        sessionStorage.removeItem(`${RELOAD_KEY_PREFIX}${chunkName}`);
      } catch {
        // ignore storage restrictions
      }
      return mod;
    } catch (err) {
      if (isDynamicImportError(err)) {
        try {
          // Retry once with a brief yield before forcing a page reload
          await new Promise((r) => setTimeout(r, 120));
          return await importer();
        } catch (retryErr) {
          const reloadKey = `${RELOAD_KEY_PREFIX}${chunkName}`;
          let alreadyReloaded = false;
          try {
            alreadyReloaded = sessionStorage.getItem(reloadKey) === "1";
            if (!alreadyReloaded) {
              sessionStorage.setItem(reloadKey, "1");
              window.location.reload();
              return new Promise<{ default: T }>(() => {});
            }
          } catch {
            // ignore storage errors
          }
          throw retryErr;
        }
      }
      throw err;
    }
  });
}
