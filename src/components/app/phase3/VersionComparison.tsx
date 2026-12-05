import React, { useState } from "react";
import type { DocumentVersionRecord } from "@/data/mockPhase3";

interface VersionComparisonProps {
  versions: DocumentVersionRecord[];
}

export const VersionComparison: React.FC<VersionComparisonProps> = ({
  versions,
}) => {
  const [olderVer, setOlderVer] = useState(
    versions[versions.length - 1]?.version ?? "1.0"
  );
  const [newerVer, setNewerVer] = useState(versions[0]?.version ?? "1.3");

  return (
    <div className="rounded-lg border-2 border-ink bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] border-ink/15 pb-4">
        <div>
          <span className="rounded-[6px] border border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            SAMPLE COMPARISON · PROTOTYPE ONLY
          </span>
          <h2 className="mt-2 font-display text-2xl uppercase text-ink">
            COMPARE VERSIONS
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="font-mono text-[10px] font-bold uppercase text-ink/70">
            Older:
            <select
              aria-label="Older version"
              value={olderVer}
              onChange={(e) => setOlderVer(e.target.value)}
              className="ml-1.5 rounded border border-ink bg-cream px-2 py-1 font-mono text-xs font-bold text-ink"
            >
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}
                </option>
              ))}
            </select>
          </label>
          <label className="font-mono text-[10px] font-bold uppercase text-ink/70">
            Newer:
            <select
              aria-label="Newer version"
              value={newerVer}
              onChange={(e) => setNewerVer(e.target.value)}
              className="ml-1.5 rounded border border-ink bg-cream px-2 py-1 font-mono text-xs font-bold text-ink"
            >
              {versions.map((v) => (
                <option key={v.version} value={v.version}>
                  v{v.version}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-md border-[1.5px] border-ink bg-cream p-4">
          <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-2">
            OLDER VERSION (v{olderVer})
          </p>
          <div className="space-y-2 font-ui text-xs leading-relaxed text-ink">
            <p>
              <span className="rounded bg-[#FFD9C2] px-1 line-through">
                Removed: Website will have 3 to 5 pages.
              </span>
            </p>
            <p>
              <span className="rounded bg-[#FBF3B5] px-1">
                Modified: Launch before the upcoming festival.
              </span>
            </p>
            <p>Customer login page and online ordering page included.</p>
          </div>
        </div>

        <div className="rounded-md border-[1.5px] border-ink bg-white p-4">
          <p className="font-mono text-[10px] font-bold uppercase text-ink/65 mb-2">
            NEWER VERSION (v{newerVer})
          </p>
          <div className="space-y-2 font-ui text-xs leading-relaxed text-ink">
            <p>
              <span className="rounded bg-[#D7F7E3] px-1 font-semibold">
                Added: Page count (3 vs. 5 pages, REQ-08) marked To be confirmed.
              </span>
            </p>
            <p>
              <span className="rounded bg-[#FBF3B5] px-1 font-semibold">
                Modified: Festival name and target launch date marked To be confirmed (REQ-04).
              </span>
            </p>
            <p>Customer login page (REQ-01) and online ordering page (REQ-02) confirmed via SRC-001.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
