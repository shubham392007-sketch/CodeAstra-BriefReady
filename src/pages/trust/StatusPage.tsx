import React from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { PageHero } from "@/components/layout/PageHero";
import { Sticker } from "@/components/brand/Sticker";
import {
  ChecklistClipboard,
  ClientSmartphone,
  WebcamObj,
} from "@/components/brand/FreelancerObjects";

const COMPONENTS = [
  { name: "Public Website", state: "Available", desc: "Marketing pages, documentation, and legal routes." },
  { name: "Authentication", state: "Pre-Release", desc: "User sign-in and workspace sessions (not yet live publicly)." },
  { name: "Application API", state: "Pre-Release", desc: "Backend requirement extraction endpoints." },
  { name: "Document Processing", state: "Pre-Release", desc: "PDF, text, and OCR parsing pipeline." },
  { name: "AI Processing", state: "Pre-Release", desc: "Requirement classification and question generation." },
  { name: "File Storage", state: "Pre-Release", desc: "Project source file storage." },
  { name: "Document Generation", state: "Pre-Release", desc: "Brief Studio export services." },
];

export const StatusPage: React.FC = () => {
  return (
    <PageShell>
      <PageHero
        sticker="SYSTEM STATUS"
        stickerColor="neem"
        badge="MANUALLY MAINTAINED — LIVE TELEMETRY NOT CONNECTED"
        titleLines={["PUBLIC WEBSITE", "IS ONLINE.", "APP IN PRE-RELEASE."]}
        subtitle="An honest overview of BriefReady service components. We do not display fabricated uptime percentages or simulated live health checks."
        visual={
          <div className="rounded-xl border-2 border-ink bg-cream-2 p-6 shadow-card">
            <div className="flex flex-wrap items-center justify-center gap-5">
              <ChecklistClipboard className="h-22 w-18" />
              <ClientSmartphone badgeCount="OK" title="Status" preview="Public site live" className="h-28 w-18" />
              <WebcamObj className="h-16 w-16" />
            </div>
          </div>
        }
      />

      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10 space-y-10">
          {/* Overall Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border-2 border-ink bg-neem p-6 shadow-card">
            <div className="flex items-center gap-3">
              <CheckCircle2 size={28} strokeWidth={2.5} />
              <div>
                <h2 className="font-display text-2xl sm:text-3xl uppercase text-ink">
                  PUBLIC MARKETING SITE: OPERATIONAL
                </h2>
                <p className="font-ui text-xs font-semibold text-ink/85">
                  Authenticated application services are currently in pre-release development.
                </p>
              </div>
            </div>
            <span className="rounded-md border border-ink bg-[#FBF8F2] px-3 py-1 font-mono text-xs font-bold text-ink">
              Last updated: 04 Dec 2026 (Manual)
            </span>
          </div>

          {/* Service Component Cards */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {COMPONENTS.map((comp) => {
              const isLive = comp.state === "Available";
              return (
                <div
                  key={comp.name}
                  className="rounded-lg border-2 border-ink bg-[#FBF8F2] p-5 shadow-sticker"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-2xl uppercase text-ink">{comp.name}</h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border border-ink px-2.5 py-0.5 font-ui text-[10px] font-bold uppercase ${
                        isLive ? "bg-neem" : "bg-haldi"
                      }`}
                    >
                      {isLive ? <CheckCircle2 size={11} /> : <Clock size={11} />}
                      {comp.state}
                    </span>
                  </div>
                  <p className="mt-2 font-ui text-xs text-ink/80">{comp.desc}</p>
                </div>
              );
            })}
          </div>

          {/* Incident History & Maintenance */}
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-lg border-2 border-ink bg-cream-2 p-6 shadow-sticker">
              <Sticker color="mor" rotate={-2} className="mb-3">
                INCIDENT HISTORY
              </Sticker>
              <p className="font-ui text-sm font-semibold text-ink">
                No public production incidents recorded. Automated incident
                history will be connected once application telemetry goes live.
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink bg-cream-2 p-6 shadow-sticker">
              <Sticker color="haldi" rotate={2} className="mb-3">
                SCHEDULED MAINTENANCE
              </Sticker>
              <p className="font-ui text-sm font-semibold text-ink">
                No scheduled maintenance windows announced at this time.
              </p>
            </div>
          </div>
        </div>
      </section>
    </PageShell>
  );
};
