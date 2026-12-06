import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Search, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { TemplateCard } from "@/components/app/phase3/TemplateCard";
import { TemplatePreview } from "@/components/app/phase3/TemplatePreview";
import {
  DOCUMENT_TEMPLATES,
  type DocumentTemplate,
  type TemplateCategory,
} from "@/data/mockPhase3";
import { listProjects } from "@/lib/api";
import type { RealProject } from "@/data/appTypes";
import { cn } from "@/lib/utils";

const CATEGORIES: TemplateCategory[] = [
  "All Templates",
  "Project Proposals",
  "Project Briefs",
  "Requirement Documents",
  "Scope of Work",
  "Design Documents",
  "Business Documents",
  "Reports",
];

export const TemplateGalleryPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = useState<RealProject[]>([]);
  const [category, setCategory] = useState<TemplateCategory>("All Templates");
  const [searchQuery, setSearchQuery] = useState("");
  const [previewTemplate, setPreviewTemplate] =
    useState<DocumentTemplate | null>(null);
  const [useModalTemplate, setUseModalTemplate] =
    useState<DocumentTemplate | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");

  useEffect(() => {
    listProjects()
      .then((list) => {
        setProjects(list);
        if (list[0]) setSelectedProjectId(list[0].id);
      })
      .catch(() => {});
  }, []);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return DOCUMENT_TEMPLATES.filter((tpl) => {
      const matchesCat =
        category === "All Templates" || tpl.category === category;
      const matchesSearch =
        !q ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [category, searchQuery]);

  const handleLaunchTemplate = () => {
    if (!selectedProjectId) {
      setUseModalTemplate(null);
      navigate("/app/projects");
      return;
    }
    const tplName = useModalTemplate?.name ?? "Blank Document";
    setUseModalTemplate(null);
    navigate(
      `/app/documents/${selectedProjectId}?template=${encodeURIComponent(
        tplName
      )}`
    );
  };

  return (
    <AppShell
      activeSection="templates"
      project={projects[0] ?? null}
      pageTitle="TEMPLATE GALLERY"
      pageDescription="Start with a structure that fits your project."
      breadcrumbLabel="Template Gallery"
    >
      <div className="mb-6 space-y-3 rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-sticker">
        <div className="relative w-full sm:max-w-sm">
          <Search
            size={14}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/55"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates..."
            aria-label="Search templates"
            className="w-full rounded-full border-[1.5px] border-ink bg-white py-2 pl-9 pr-4 font-ui text-xs font-medium text-ink placeholder:text-ink/50"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-full border-[1.5px] border-ink px-3 py-1 font-ui text-[11px] font-bold uppercase tracking-wide transition-colors",
                category === cat
                  ? "bg-ink text-cream"
                  : "bg-cream text-ink hover:bg-haldi"
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filteredTemplates.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            No templates found
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setCategory("All Templates");
            }}
            className="br-btn br-btn-haldi mt-4 px-4 py-2"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTemplates.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              template={tpl}
              onPreview={setPreviewTemplate}
              onUse={setUseModalTemplate}
            />
          ))}
        </div>
      )}

      <TemplatePreview
        template={previewTemplate}
        onClose={() => setPreviewTemplate(null)}
        onUseTemplate={(tpl) => {
          setPreviewTemplate(null);
          setUseModalTemplate(tpl);
        }}
      />

      {useModalTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <h2 className="font-display text-2xl uppercase text-ink">
                SELECT PROJECT
              </h2>
              <button
                type="button"
                onClick={() => setUseModalTemplate(null)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            {projects.length === 0 ? (
              <p className="mt-3 font-ui text-xs text-ink/80">
                Create a project first before opening a template in Document Studio.
              </p>
            ) : (
              <select
                aria-label="Select project for template"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="mt-3 w-full rounded-md border-2 border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUseModalTemplate(null)}
                className="br-btn br-btn-ghost px-4 py-2"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleLaunchTemplate}
                className="br-btn br-btn-haldi px-4 py-2"
              >
                <span>
                  {projects.length === 0
                    ? "Go to Projects"
                    : "Open in Document Studio"}
                </span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
