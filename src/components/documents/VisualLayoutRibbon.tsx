import React from "react";
import { Copy, FilePlus, Plus, Sparkles, Trash2 } from "lucide-react";
import type { SelectedUserElementState } from "@/components/documents/VisualInsertRibbon";
import type { VisualElementGeometryDto } from "@/lib/documentsApi";
import {
  VisualRibbonBar,
  VisualRibbonButton,
  VisualRibbonGroup,
  VisualRibbonSelect,
} from "./VisualRibbonPrimitives";

interface VisualLayoutRibbonProps {
  activePageIndex: number;
  pageCount: number;
  activePageId?: string;
  activePageWidthPx: number;
  activePageHeightPx: number;
  activePageLayoutFixed: boolean;
  activePageHasContent: boolean;
  blankPageBackground?: string;
  onUpdatePageBackground: (color: string) => void;
  selectedElement: SelectedUserElementState | null;
  onAddPage: (
    templateKind: "blank" | "content",
    position: "before" | "after"
  ) => void;
  onDuplicateActivePage: () => void;
  onDeleteActivePage: () => void;
  onUpdatePageDimensions: (widthPx: number, heightPx: number) => void;
  onUpdateSelectedElement: (patch: {
    geometry?: Partial<VisualElementGeometryDto>;
    locked?: boolean;
    flowBehavior?: "flowing" | "fixed";
  }) => void;
  onAlignSelectedElement: (
    alignment: "left" | "center" | "right" | "top" | "middle" | "bottom"
  ) => void;
  onLayerAction: (
    action: "forward" | "backward" | "front" | "back"
  ) => void;
  onReflowFlowingContent: () => void;
}

export const VisualLayoutRibbon: React.FC<VisualLayoutRibbonProps> = ({
  activePageIndex,
  pageCount,
  activePageId,
  activePageWidthPx,
  activePageHeightPx,
  activePageLayoutFixed,
  activePageHasContent,
  blankPageBackground,
  onUpdatePageBackground,
  onAddPage,
  onDuplicateActivePage,
  onDeleteActivePage,
  onUpdatePageDimensions,
  onReflowFlowingContent,
}) => {
  const currentPageSize =
    Math.abs(activePageWidthPx - 612) < 10 ||
    Math.abs(activePageHeightPx - 612) < 10
      ? "Letter"
      : "A4";
  const currentOrientation =
    activePageWidthPx > activePageHeightPx ? "landscape" : "portrait";

  return (
    <VisualRibbonBar
      data-testid="visual-layout-ribbon"
      aria-label="Layout Ribbon"
    >
      <VisualRibbonGroup label={`Page ${activePageIndex + 1}/${pageCount}`}>
        <VisualRibbonSelect
          aria-label="Page Size"
          data-testid="layout-page-size"
          disabled={activePageLayoutFixed}
          value={currentPageSize}
          title={
            activePageLayoutFixed
              ? "Fixed Figma template layout — page size locked to preserve design fidelity"
              : "Change page size"
          }
          onChange={(e) => {
            const size = e.target.value;
            const isLand = currentOrientation === "landscape";
            const w =
              size === "Letter" ? (isLand ? 792 : 612) : isLand ? 842 : 595;
            const h =
              size === "Letter" ? (isLand ? 612 : 792) : isLand ? 595 : 842;
            onUpdatePageDimensions(w, h);
          }}
          className="font-mono"
        >
          <option value="A4">A4 (595×842)</option>
          <option value="Letter">Letter (612×792)</option>
        </VisualRibbonSelect>

        <VisualRibbonSelect
          aria-label="Page Orientation"
          data-testid="layout-page-orientation"
          disabled={activePageLayoutFixed}
          value={currentOrientation}
          title={
            activePageLayoutFixed
              ? "Fixed Figma template layout — orientation locked to preserve design fidelity"
              : "Change page orientation"
          }
          onChange={(e) => {
            const orient = e.target.value;
            const isLand = orient === "landscape";
            const baseW = currentPageSize === "Letter" ? 612 : 595;
            const baseH = currentPageSize === "Letter" ? 792 : 842;
            onUpdatePageDimensions(
              isLand ? baseH : baseW,
              isLand ? baseW : baseH
            );
          }}
        >
          <option value="portrait">Portrait</option>
          <option value="landscape">Landscape</option>
        </VisualRibbonSelect>

        {blankPageBackground && (
          <form
            key={activePageId + blankPageBackground}
            className="flex items-center gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const color = new FormData(event.currentTarget).get("paper");
              if (typeof color === "string" && color !== blankPageBackground) onUpdatePageBackground(color);
            }}
          >
            <label className="inline-flex h-8 items-center gap-2 rounded-md border border-ink/20 bg-cream-2/60 px-2 font-ui text-xs">
              Paper
              <input aria-label="Page background" type="color" name="paper" className="h-5 w-6 bg-transparent"
                defaultValue={blankPageBackground} />
            </label>
            <VisualRibbonButton type="submit">Apply paper color</VisualRibbonButton>
          </form>
        )}
        {activePageLayoutFixed && (
          <span
            data-testid="layout-fixed-badge"
            title="Imported fixed-position Figma pages lock size and orientation to avoid clipping or stretching."
            className="inline-flex h-8 shrink-0 items-center rounded-md border border-ink/20 bg-cream-2/60 px-2 font-mono text-[10px] font-bold text-ink/70"
          >
            Fixed Layout
          </span>
        )}
      </VisualRibbonGroup>

      <VisualRibbonGroup>
        <VisualRibbonButton
          data-testid="layout-add-blank-page-btn"
          onClick={() => onAddPage("blank", "after")}
        >
          <Plus size={16} />
          <span>Blank Page</span>
        </VisualRibbonButton>
        <VisualRibbonButton
          data-testid="layout-add-content-page-btn"
          onClick={() => onAddPage("content", "after")}
        >
          <FilePlus size={16} />
          <span>Content Page</span>
        </VisualRibbonButton>
        <VisualRibbonButton
          data-testid="layout-duplicate-page-btn"
          onClick={onDuplicateActivePage}
        >
          <Copy size={16} />
          <span>Duplicate</span>
        </VisualRibbonButton>
        <VisualRibbonButton
          variant="danger"
          disabled={pageCount <= 1}
          data-testid="layout-delete-page-btn"
          onClick={() => {
            if (
              activePageHasContent &&
              !window.confirm(
                `Delete Page ${activePageIndex + 1}? Its content will be permanently removed from this draft.`
              )
            ) {
              return;
            }
            onDeleteActivePage();
          }}
        >
          <Trash2 size={16} />
          <span>Delete</span>
        </VisualRibbonButton>
      </VisualRibbonGroup>

      <VisualRibbonGroup>
        <VisualRibbonButton
          variant="primary"
          data-testid="layout-reflow-btn"
          onClick={onReflowFlowingContent}
          title="Split overflowing flowing content onto continuation pages and update page numbers"
        >
          <Sparkles size={16} />
          <span>Reflow Pages</span>
        </VisualRibbonButton>
      </VisualRibbonGroup>
    </VisualRibbonBar>
  );
};
