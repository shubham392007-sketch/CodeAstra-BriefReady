import React, { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  FilePlus,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface PageThumbnailItem {
  pageId: string;
  pageIndex: number;
  pageName: string;
  widthPx: number;
  heightPx: number;
  previewHtml: string;
  hasSubstantialContent: boolean;
}

interface VisualPageSidebarProps {
  pages: PageThumbnailItem[];
  activePageIndex: number;
  collapsed: boolean;
  themeCss?: string;
  onToggleCollapse: () => void;
  onSelectPage: (pageIndex: number) => void;
  onAddPage: (
    templateKind: "blank" | "content",
    position: "before" | "after",
    targetPageId: string
  ) => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onReorderPages: (orderedPageIds: string[]) => void;
}

export const VisualPageSidebar: React.FC<VisualPageSidebarProps> = ({
  pages,
  activePageIndex,
  collapsed,
  themeCss,
  onToggleCollapse,
  onSelectPage,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onReorderPages,
}) => {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  if (collapsed) {
    return (
      <div
        data-testid="page-sidebar-collapsed"
        className="flex flex-col items-center rounded-xl border-2 border-ink bg-cream-2 py-2 px-1.5"
      >
        <button
          type="button"
          data-testid="page-sidebar-expand-btn"
          onClick={onToggleCollapse}
          title="Expand Pages Panel"
          className="inline-flex h-8 w-8 items-center justify-center rounded border border-ink bg-cream hover:bg-haldi"
        >
          <ChevronRight size={14} />
        </button>
        <span className="mt-2 font-mono text-[10px] font-bold uppercase text-ink/70 [writing-mode:vertical-rl]">
          Pages ({pages.length})
        </span>
      </div>
    );
  }

  const activePage = pages[activePageIndex] ?? pages[0];

  const handleDropOn = (targetPageId: string) => {
    if (!draggedId || draggedId === targetPageId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const ids = pages.map((p) => p.pageId);
    const fromIdx = ids.indexOf(draggedId);
    const toIdx = ids.indexOf(targetPageId);
    if (fromIdx !== -1 && toIdx !== -1) {
      const next = [...ids];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      onReorderPages(next);
    }
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <aside
      data-testid="page-thumbnail-sidebar"
      aria-label="Page Thumbnails"
      className="flex h-[calc(100vh-220px)] min-h-[580px] w-48 shrink-0 flex-col rounded-xl border-2 border-ink bg-cream-2"
    >
      <div className="flex items-center justify-between border-b-2 border-ink/15 px-2.5 py-2">
        <span className="font-mono text-[10px] font-bold uppercase text-ink">
          Pages ({pages.length})
        </span>
        <div className="flex items-center gap-1">
          {activePage && (
            <button
              type="button"
              data-testid="sidebar-add-blank-page-btn"
              title="Add blank page after current"
              onClick={() => onAddPage("blank", "after", activePage.pageId)}
              className="inline-flex h-6 w-6 items-center justify-center rounded border border-ink/30 bg-cream hover:bg-haldi"
            >
              <Plus size={12} />
            </button>
          )}
          <button
            type="button"
            data-testid="page-sidebar-collapse-btn"
            onClick={onToggleCollapse}
            title="Collapse Pages Panel"
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-ink/30 bg-cream hover:bg-haldi"
          >
            <ChevronLeft size={12} />
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
        {pages.map((p) => {
          const isActive = p.pageIndex === activePageIndex;
          const isDragOver = dragOverId === p.pageId;
          const scale = 136 / Math.max(300, p.widthPx || 595);
          const thumbH = Math.round((p.heightPx || 842) * scale);

          return (
            <div
              key={p.pageId}
              draggable
              data-testid={`page-thumb-${p.pageIndex}`}
              data-page-id={p.pageId}
              onDragStart={() => setDraggedId(p.pageId)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverId(p.pageId);
              }}
              onDragLeave={() => setDragOverId(null)}
              onDrop={(e) => {
                e.preventDefault();
                handleDropOn(p.pageId);
              }}
              onClick={() => onSelectPage(p.pageIndex)}
              className={cn(
                "group relative cursor-pointer rounded-lg border-2 p-1.5 transition-all",
                isActive
                  ? "border-ink bg-haldi/35 shadow-sm"
                  : "border-ink/20 bg-cream hover:border-ink/60",
                isDragOver && "ring-2 ring-blue-600"
              )}
            >
              <div className="mb-1 flex items-center justify-between gap-1">
                <div className="flex items-center gap-1 min-w-0">
                  <GripVertical
                    size={11}
                    className="shrink-0 text-ink/40 cursor-grab"
                  />
                  <span className="font-mono text-[10px] font-bold text-ink">
                    {p.pageIndex + 1}
                  </span>
                  <span
                    title={p.pageName}
                    className="truncate font-ui text-[10px] text-ink/70"
                  >
                    {p.pageName}
                  </span>
                </div>
              </div>

              {/* Scaled live HTML thumbnail */}
              <div
                className="relative mx-auto overflow-hidden rounded border border-ink/20 bg-white pointer-events-none"
                style={{ width: 136, height: thumbH }}
              >
                <div
                  style={{
                    width: p.widthPx || 595,
                    height: p.heightPx || 842,
                    transform: `scale(${scale})`,
                    transformOrigin: "top left",
                  }}
                  dangerouslySetInnerHTML={{
                    __html: `${themeCss ? `<style>${themeCss}</style>` : ""}${p.previewHtml}`,
                  }}
                />
              </div>

              {/* Contextual Page Actions */}
              <div
                className="mt-1.5 flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  title="Add content page after"
                  data-testid={`thumb-add-after-${p.pageIndex}`}
                  onClick={() => onAddPage("content", "after", p.pageId)}
                  className="inline-flex h-5 w-5 items-center justify-center rounded border border-ink/25 bg-cream hover:bg-haldi"
                >
                  <FilePlus size={10} />
                </button>
                <button
                  type="button"
                  title="Duplicate page"
                  data-testid={`thumb-duplicate-${p.pageIndex}`}
                  onClick={() => onDuplicatePage(p.pageId)}
                  className="inline-flex h-5 w-5 items-center justify-center rounded border border-ink/25 bg-cream hover:bg-haldi"
                >
                  <Copy size={10} />
                </button>
                <button
                  type="button"
                  title="Delete page"
                  disabled={pages.length <= 1}
                  data-testid={`thumb-delete-${p.pageIndex}`}
                  onClick={() => {
                    if (
                      p.hasSubstantialContent &&
                      !window.confirm(
                        `Delete Page ${p.pageIndex + 1} ("${p.pageName}")? Its content will be permanently removed from this draft.`
                      )
                    ) {
                      return;
                    }
                    onDeletePage(p.pageId);
                  }}
                  className="inline-flex h-5 w-5 items-center justify-center rounded border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 disabled:opacity-35"
                >
                  <Trash2 size={10} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
