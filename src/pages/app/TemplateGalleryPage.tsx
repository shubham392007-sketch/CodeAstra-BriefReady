import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Plus, Search, X } from "lucide-react";
import { AppShell } from "@/components/app/AppShell";
import { TemplateCard } from "@/components/app/phase3/TemplateCard";
import { TemplatePreview } from "@/components/app/phase3/TemplatePreview";
import { SampleDataBadge } from "@/components/brand/Sticker";
import {
  DOCUMENT_TEMPLATES,
  type DocumentTemplate,
  type TemplateCategory,
} from "@/data/mockPhase3";
import { ALL_PROJECTS, BAKERY_PROJECT } from "@/data/mockProjects";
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

type SortMode = "recent" | "name";
type ScopeTab = "library" | "custom";

export const TemplateGalleryPage: React.FC = () => {
  const navigate = useNavigate();
  const [scopeTab, setScopeTab] = useState<ScopeTab>("library");
  const [category, setCategory] = useState<TemplateCategory>("All Templates");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [previewTemplate, setPreviewTemplate] =
    useState<DocumentTemplate | null>(null);
  const [useModalTemplate, setUseModalTemplate] =
    useState<DocumentTemplate | null>(null);
  const [selectedProjectId, setSelectedProjectId] =
    useState<string>("bakery-website");

  const filteredTemplates = useMemo(() => {
    if (scopeTab === "custom") return [];
    const q = searchQuery.trim().toLowerCase();
    const list = DOCUMENT_TEMPLATES.filter((tpl) => {
      const matchesCat =
        category === "All Templates" || tpl.category === category;
      const matchesSearch =
        !q ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });

    return [...list].sort((a, b) =>
      sortMode === "name"
        ? a.name.localeCompare(b.name)
        : a.recentRank - b.recentRank
    );
  }, [scopeTab, category, searchQuery, sortMode]);

  const handleLaunchTemplate = () => {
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
      project={BAKERY_PROJECT}
      pageTitle="TEMPLATE GALLERY"
      pageDescription="Start with a structure that fits your project."
      breadcrumbLabel="Template Gallery"
      primaryAction={
        <button
          type="button"
          onClick={() =>
            navigate("/app/documents/bakery-website?template=Blank%20Document")
          }
          className="br-btn br-btn-haldi px-4 py-2.5"
        >
          <Plus size={15} />
          <span>Create Blank Document</span>
        </button>
      }
    >
      {/* Library vs Custom Templates Switch */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-full border-2 border-ink bg-cream-2 p-1">
          <button
            type="button"
            onClick={() => setScopeTab("library")}
            className={cn(
              "rounded-full px-3.5 py-1.5 font-ui text-xs font-bold uppercase transition-colors",
              scopeTab === "library" ? "bg-haldi text-ink" : "text-ink/75"
            )}
          >
            BriefReady Templates ({DOCUMENT_TEMPLATES.length})
          </button>
          <button
            type="button"
            onClick={() => setScopeTab("custom")}
            className={cn(
              "rounded-full px-3.5 py-1.5 font-ui text-xs font-bold uppercase transition-colors",
              scopeTab === "custom" ? "bg-haldi text-ink" : "text-ink/75"
            )}
          >
            Custom Templates (0)
          </button>
        </div>
        <SampleDataBadge />
      </div>

      {/* Search, Sort & Categories */}
      <div className="mb-6 space-y-3 rounded-lg border-2 border-ink bg-cream-2 p-4 shadow-sticker">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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

          <select
            aria-label="Sort templates"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="rounded-full border-[1.5px] border-ink bg-white px-3.5 py-2 font-ui text-xs font-bold text-ink"
          >
            <option value="recent">Sort: Recently Used (Sample)</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>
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

      {/* Empty States or Template Grid */}
      {scopeTab === "custom" ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            NO CUSTOM TEMPLATES YET
          </p>
          <p className="mt-1 font-ui text-xs text-ink/75">
            Custom saved templates are not persisted in this frontend prototype. Switch back to BriefReady Templates to start a document.
          </p>
          <button
            type="button"
            onClick={() => setScopeTab("library")}
            className="br-btn br-btn-haldi mt-4 px-4 py-2"
          >
            Browse BriefReady Templates
          </button>
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-ink/40 bg-cream-2 p-10 text-center">
          <p className="font-display text-2xl uppercase text-ink">
            {searchQuery ? "NO SEARCH RESULTS" : "NO TEMPLATES FOUND"}
          </p>
          <p className="mt-1 font-ui text-xs text-ink/75">
            Reset your search or category filter to view all 8 illustrative templates.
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

      {/* Template Preview Modal */}
      <TemplatePreview
        template={previewTemplate}
        onClose={() => setPreviewTemplate(null)}
        onUseTemplate={(tpl) => {
          setPreviewTemplate(null);
          setUseModalTemplate(tpl);
        }}
      />

      {/* Project Selection Modal -> Document Studio */}
      {useModalTemplate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="use-tpl-title"
        >
          <div className="w-full max-w-md rounded-lg border-2 border-ink bg-cream p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-[6px] border border-ink bg-mor px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-ink">
                  FRONTEND SIMULATION
                </span>
                <h2
                  id="use-tpl-title"
                  className="mt-2 font-display text-2xl uppercase text-ink"
                >
                  SELECT PROJECT
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setUseModalTemplate(null)}
                aria-label="Close modal"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border-[1.5px] border-ink bg-cream-2 hover:bg-haldi"
              >
                <X size={16} />
              </button>
            </div>
            <p className="mt-2 font-ui text-xs text-ink/80">
              Open <strong>{useModalTemplate.name}</strong> in Document Studio
              for:
            </p>
            <select
              aria-label="Select project for template"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="mt-3 w-full rounded-md border-2 border-ink bg-white px-3 py-2 font-ui text-xs font-bold text-ink"
            >
              {ALL_PROJECTS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.category})
                </option>
              ))}
            </select>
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
                <span>Open in Document Studio</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};
