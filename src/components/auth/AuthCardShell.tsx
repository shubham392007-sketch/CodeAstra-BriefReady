import React from "react";
import { AlertCircle, CheckCircle2, ShieldCheck } from "lucide-react";

interface AuthCardShellProps {
  badgeLabel: string;
  stampText: string;
  heading: string;
  subtitle: string;
  error: string | null;
  notice: string | null;
  children: React.ReactNode;
  footer: React.ReactNode;
}

export const AuthCardShell: React.FC<AuthCardShellProps> = ({
  badgeLabel,
  stampText,
  heading,
  subtitle,
  error,
  notice,
  children,
  footer,
}) => {
  return (
    <div className="relative pt-3">
      {/* Layered Document Tab */}
      <div className="ml-4 inline-flex items-center gap-1.5 rounded-t-lg border-2 border-b-0 border-ink bg-haldi px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink">
        <ShieldCheck size={12} />
        <span>{badgeLabel}</span>
      </div>

      {/* Main Card Surface */}
      <div className="relative rounded-xl rounded-tl-none border-2 border-ink bg-white p-6 sm:p-7 shadow-card">
        {/* Editorial Corner Stamp */}
        <div
          aria-hidden="true"
          className="hidden sm:inline-flex absolute right-5 top-5 rotate-2 items-center rounded border-[1.5px] border-dashed border-ink bg-cream-2 px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-ink/75"
        >
          {stampText}
        </div>

        <h1 className="pr-24 font-display text-3xl sm:text-4xl uppercase leading-[0.98] text-ink">
          {heading}
        </h1>
        <p className="mt-2 font-ui text-xs sm:text-sm font-medium leading-relaxed text-ink/75">
          {subtitle}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border-2 border-ink bg-tint-conflicting p-3 font-ui text-xs font-bold text-ink"
          >
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2 rounded-lg border-2 border-ink bg-tint-confirmed p-3 font-ui text-xs font-bold text-ink"
          >
            <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {children}

        <div className="mt-6 border-t-2 border-ink/15 pt-4">{footer}</div>
      </div>
    </div>
  );
};
