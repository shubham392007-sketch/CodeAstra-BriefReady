import React from "react";

interface SettingsSectionProps {
  title: string;
  description: string;
  badge?: string;
  children: React.ReactNode;
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  title,
  description,
  badge,
  children,
}) => (
  <section className="rounded-lg border-2 border-ink bg-white p-5 sm:p-6 shadow-card">
    <div className="border-b-[1.5px] border-ink/15 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl uppercase text-ink">{title}</h2>
        {badge && (
          <span className="rounded-[6px] border-[1.5px] border-ink bg-cream-2 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
            {badge}
          </span>
        )}
      </div>
      <p className="mt-1 font-ui text-xs font-medium text-ink/75">
        {description}
      </p>
    </div>
    <div className="mt-5 space-y-4">{children}</div>
  </section>
);
