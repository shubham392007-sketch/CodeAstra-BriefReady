import { registerDocumentFonts } from "@/lib/runtimeFonts";
import { fontVariation, themeFontProperties } from "@/lib/fontCatalogTypes";
import { prepareEditableVector, readVectorProperties, changeVector, type VectorChange } from "./editableVector";
import { frameClips } from "./frameMasks";
import { applyObjectGeometry, getObjectScale, getObjectSurface, promotePageObjects, readObjectGeometry } from "./pageObjectGeometry";
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  addWordToCustomDictionary,
  extractCheckableWords,
  getSavedCustomDictionary,
  getSavedSpellLanguage,
  saveSpellLanguage,
  spellcheckClient,
  type SpellIssueItem,
} from "@/components/documents/spellcheck/spellcheckService";
import type { SpellLanguage } from "@/components/documents/spellcheck/spellcheckWorker";
import {
  createTiptapSpellcheckExtension,
  SPELLCHECK_REFRESH_META,
} from "@/components/documents/spellcheck/tiptapSpellcheckPlugin";
import "@fontsource-variable/manrope";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource/lato/400.css";
import "@fontsource/merriweather/400.css";
import "@fontsource/playfair-display/400.css";
import "@fontsource/libre-baskerville/400.css";
import "@fontsource-variable/ibm-plex-sans";
import { useLocation, useNavigate } from "react-router-dom";
import { useAppLayoutContext } from "@/components/app/appLayoutContext";
import { setActivePopStateGuard } from "@/lib/navigationGuardBridge";
import { Editor } from "@tiptap/react";
import {
  PDFViewer,
  type DocumentManagerPlugin,
  type PluginRegistry,
  type ZoomPlugin,
} from "@embedpdf/react-pdf-viewer";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  Edit3,
  Eye,
  GitBranch,
  History,
  Loader2,
  Minimize2,
  MoreHorizontal,
  Redo2,
  Save,
  Undo2,
  X,
} from "lucide-react";
import "./visualEditorChrome.css";
import { VisualRibbonPopover, VisualRibbonTabs } from "./VisualRibbonPrimitives";
import { VisualHomeRibbon } from "@/components/documents/VisualHomeRibbon";
import {
  VisualInsertRibbon,
  type SelectedUserElementState,
} from "@/components/documents/VisualInsertRibbon";
import { VisualLayoutRibbon } from "@/components/documents/VisualLayoutRibbon";
import { VisualReviewRibbon } from "@/components/documents/VisualReviewRibbon";
import { VisualViewRibbon } from "@/components/documents/VisualViewRibbon";
import { VisualFindReplaceBar } from "@/components/documents/VisualFindReplaceBar";
import { VisualStatusBar } from "@/components/documents/VisualStatusBar";
import {
  type PageThumbnailItem,
} from "@/components/documents/VisualPageSidebar";
import { splitOverflowingElementHtml } from "@/components/documents/visualPagination";
import { preserveEditorialMarkup } from "@/components/documents/preserveEditorialMarkup";
import {
  clearFindHighlightsInShadow,
  computeDocumentStats,
  findAndHighlightMatches,
  replaceAllMatchesInShadow,
  replaceSingleMatchInShadow,
  stripFindHighlightsFromHtml,
  type DocumentStatistics,
  type FindMatchItem,
} from "@/components/documents/visualStatsAndSearch";
import {
  pushBoundedHistory,
  type VisualHistoryEntry,
  type ElementUpdateHistory,
  type ElementDeleteHistory,
  type ElementInsertHistory,
} from "@/components/documents/visualHistory";
import { createVisualRegionExtensions } from "@/components/documents/tiptap/visualExtensions";
import {
  createDocumentVersionApi,
  fetchSavedVisualDocumentPdf,
  getDocumentApi,
  openNativeAsPdfApi,
  updateVisualDocumentDraftApi,
  uploadVisualAssetApi,
  type DesignCustomizationValuesDto,
  type DocumentDto,
  type VisualDraftTextEditDto,
  type VisualElementGeometryDto,
  type VisualElementOperationDto,
  type VisualElementStylePropsDto,
  type VisualPageOperationDto,
  type VisualShapePropsDto,
} from "@/lib/documentsApi";
import {
  CanvaLeftSidebar,
  type SidebarLayerItem,
  type SidebarTabId,
  type UploadedAssetItem,
} from "@/components/documents/CanvaLeftSidebar";
import {
  CanvaPropertiesPanel,
  type SelectedCanvasObject,
} from "@/components/documents/CanvaPropertiesPanel";
import type {
  DesignElementTemplate,
  GraphicVectorItem,
  TextPresetItem,
} from "@/components/documents/designLibraryCatalog";
import { cn } from "@/lib/utils";

interface VisualEditablePageMeta {
  pageId?: string;
  pageIndex: number;
  pageName: string;
  sourcePageNodeId: string;
  widthPx?: number;
  heightPx?: number;
  layoutFixed?: boolean;
  blank?: boolean;
  backgroundColor?: string;
  elements?: Array<{
    instanceId?: string;
    nodeId: string;
    type: string;
    editable: boolean;
    text?: string;
    assetId?: string;
    shapeProps?: VisualShapePropsDto;
    styleProps?: VisualElementStylePropsDto;
    locked?: boolean;
    flowBehavior?: "flowing" | "fixed";
    origin?: "template" | "user";
  }>;
}

interface VisualSnapshotMeta {
  format?: string;
  schemaVersion?: string;
  contentHash?: string;
  pdfNeedsSync?: boolean;
  visualDesign?: {
    id: string;
    name: string;
    version: string;
    sourceFormat?: string;
  };
  appearance?: DesignCustomizationValuesDto;
  editablePages?: VisualEditablePageMeta[];
  snapshot?: {
    renderedBodyHtml: string;
    themeCss: string;
    assetDataUris: Record<string, string>;
  };
}

type SaveStatus = "saved" | "unsaved" | "saving" | "failed" | "conflict";

interface OverflowAlert {
  pageNumber: number;
  pageName: string;
  instanceId: string;
}

interface VisualDocumentStudioViewProps {
  document: DocumentDto;
  onBack?: () => void;
}

function buildEditSurfaceCss(cfg?: DesignCustomizationValuesDto): string {
  const c = cfg ?? {
    primaryColor: "#FE695A",
    secondaryColor: "#DE6450",
    accentColor: "#FFF0E1",
    headingColor: "#404040",
    bodyTextColor: "#000000",
    backgroundColor: "#FFFFFF",
    tableHeaderColor: "#FE695A",
    tableBorderColor: "#D1D5DB",
    headingFont: "Roboto",
    bodyFont: "Roboto, Inter, sans-serif",
    bodySizePt: 10,
    headingScale: 1,
    lineHeight: 1.4,
    paragraphSpacingPt: 8,
    marginMm: 0,
  };
  return `
    :host {
      display: block;
    }
    :root, .edit-pages-root {
      --document-primary: ${c.primaryColor};
      --document-secondary: ${c.secondaryColor};
      --document-accent: ${c.accentColor};
      --document-text: ${c.bodyTextColor};
      --document-heading: ${c.headingColor};
      --document-background: ${c.backgroundColor};
      --document-table-header: ${c.tableHeaderColor};
      --document-table-border: ${c.tableBorderColor};
      --font-heading: ${c.headingFont};
      --font-body: ${c.bodyFont};
      --font-mono: 'JetBrains Mono', Consolas, 'Courier New', monospace;
      --body-size-pt: ${c.bodySizePt}pt;
      --heading-scale: ${c.headingScale};
      --line-height: ${c.lineHeight};
      --para-spacing-pt: ${c.paragraphSpacingPt}pt;
      --page-margin-mm: ${c.marginMm}mm;
    }
    .edit-pages-root {
      display: flex;
      flex-direction: column;
      align-items: center;
      min-width: max-content;
      box-sizing: border-box;
      gap: 20px;
      padding: 12px;
    }
    .edit-pages-root .fig-page {
      box-shadow: 2px 2px 0 rgba(35, 31, 32, 0.13);
      outline: 1px solid rgba(35, 31, 32, 0.18);
      background: #FFFFFF;
      overflow: hidden !important;
      position: relative;
      transform: none !important;
    }
    .edit-pages-root [data-editable="true"]:not([data-fig-node-id="5:128"]) {
      cursor: text;
      transition: outline-color 0.12s ease;
    }
    .edit-pages-root [data-editable="true"]:not([data-fig-node-id="5:128"]):hover {
      outline: 1.5px dashed rgba(254, 105, 90, 0.55);
      outline-offset: 2px;
      border-radius: 2px;
    }
    .edit-pages-root [data-active-region="true"] {
      outline: 2px solid #FE695A !important;
      outline-offset: 3px;
      border-radius: 2px;
    }
    .edit-pages-root [data-overflow="true"] {
      outline: 2px dashed #D97706 !important;
      outline-offset: 3px;
    }
    .edit-pages-root .ProseMirror {
      outline: none;
      margin: 0;
      font: inherit;
      color: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      line-height: inherit;
      text-align: inherit;
      text-shadow: inherit;
    }
    :where(.edit-pages-root .ProseMirror p) {
      margin: 0 0 4px 0;
    }
    :where(.edit-pages-root .ProseMirror p:last-child) {
      margin-bottom: 0;
    }
    :where(.edit-pages-root .ProseMirror ul) {
      list-style-type: disc;
      padding-left: 18px;
      margin: 0 0 6px 0;
    }
    :where(.edit-pages-root .ProseMirror ol) {
      list-style-type: decimal;
      padding-left: 18px;
      margin: 0 0 6px 0;
    }
    :where(.edit-pages-root .ProseMirror blockquote) {
      border-left: 3px solid #FE695A;
      padding-left: 10px;
      font-style: italic;
      margin: 4px 0;
    }
    :where(.edit-pages-root .ProseMirror a) {
      color: #5B4EF0;
      text-decoration: underline;
      cursor: pointer;
    }
    :where(.edit-pages-root .ProseMirror table) {
      border-collapse: collapse;
      width: 100%;
      margin: 4px 0;
      table-layout: fixed;
    }
    :where(.edit-pages-root .ProseMirror th),
    :where(.edit-pages-root .ProseMirror td) {
      border: 1px solid var(--document-table-border, #D1D5DB);
      padding: 5px 7px;
      text-align: left;
      vertical-align: top;
      min-width: 40px;
    }
    :where(.edit-pages-root .ProseMirror th) {
      background-color: var(--document-table-header, #FE695A);
      color: #FFFFFF;
      font-weight: 700;
    }
    .edit-pages-root .br-spell-error {
      text-decoration: underline wavy #DC2626;
      text-decoration-skip-ink: none;
    }
    .edit-pages-root .br-spell-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 9990;
      overflow: hidden;
    }
    .edit-pages-root .br-spell-underline {
      position: absolute;
      border-bottom: 2px dotted #DC2626;
      pointer-events: none;
    }
    .edit-pages-root [data-compact-text] p { margin: 0; }
    .edit-pages-root [data-user-element="true"] {
      box-sizing: border-box;
      cursor: move;
    }
    .edit-pages-root [data-user-element="true"][data-editable="true"] {
      cursor: text;
    }
    .edit-pages-root [data-selected-element="true"] {
      outline: 2px solid #F2DF3F !important;
      outline-offset: 2px;
    }
    .edit-pages-root [data-representable="true"]:not([data-locked="true"]):not([data-selected-element="true"]):hover {
      outline: 1.5px dashed rgba(35, 31, 32, 0.55);
      outline-offset: 2px;
    }
    .edit-pages-root .br-rotate-handle {
      position: absolute;
      width: 12px;
      height: 12px;
      background: #FFFFFF;
      border: 2px solid #231F20;
      border-radius: 9999px;
      left: calc(50% - 6px);
      top: -24px;
      cursor: grab;
      z-index: 9999;
      box-sizing: border-box;
    }
    .edit-pages-root .br-rotate-handle::after {
      content: "";
      position: absolute;
      left: 3px;
      top: 10px;
      width: 2px;
      height: 12px;
      background: #231F20;
    }
    .edit-pages-root .br-drag-bar {
      position: absolute;
      top: -16px;
      left: 0;
      height: 14px;
      padding: 0 6px;
      background: #F2DF3F;
      color: #231F20;
      font-family: ui-monospace, monospace;
      font-size: 9px;
      line-height: 14px;
      border-radius: 3px 3px 0 0;
      cursor: move;
      z-index: 9999;
      user-select: none;
    }
    .edit-pages-root .br-marquee-box {
      position: absolute;
      border: 1.5px dashed #231F20;
      background: rgba(242, 223, 63, 0.18);
      pointer-events: none;
      z-index: 9998;
    }
    .edit-pages-root .br-resize-handle {
      position: absolute;
      width: 8px;
      height: 8px;
      background: #F2DF3F;
      border: 1px solid #231F20;
      border-radius: 1px;
      z-index: 9999;
      box-sizing: border-box;
    }
    .edit-pages-root .br-align-guide-v {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 1px;
      border-left: 1px dashed #231F20;
      pointer-events: none;
      z-index: 9998;
    }
    .edit-pages-root .br-align-guide-h {
      position: absolute;
      left: 0;
      right: 0;
      height: 1px;
      border-top: 1px dashed #231F20;
      pointer-events: none;
      z-index: 9998;
    }
    .edit-pages-root mark[data-find-match="true"] {
      background: #FEF08A;
      color: inherit;
      border-radius: 2px;
      padding: 0 1px;
    }
    .edit-pages-root mark[data-find-active="true"] {
      background: #EA580C;
      color: #FFFFFF;
    }
  `;
}

function buildClientShapeSvg(
  shape: VisualShapePropsDto,
  width: number,
  height: number
): string {
  const w = Math.max(16, width);
  const h = Math.max(2, height);
  const fill = shape.fillColor || "transparent";
  const stroke = shape.strokeColor || "#FE695A";
  const sw = shape.strokeWidth ?? 2;
  const opacity = shape.opacity ?? 1;

  if (shape.kind === "h-line" || shape.kind === "dashed-line" || shape.kind === "dotted-line") {
    const midY = Math.max(1, h / 2);
    const dash =
      shape.kind === "dashed-line"
        ? ' stroke-dasharray="8 5"'
        : shape.kind === "dotted-line"
        ? ' stroke-dasharray="2 4" stroke-linecap="round"'
        : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${Math.max(4, h)}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="0" y1="${midY}" x2="${w}" y2="${midY}" stroke="${stroke}" stroke-width="${Math.max(1, sw)}"${dash} /></svg>`;
  }
  if (shape.kind === "double-line") {
    const vh = Math.max(8, h);
    const y1 = Math.max(2, vh * 0.3);
    const y2 = Math.min(vh - 2, vh * 0.7);
    const lw = Math.max(1, sw);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${vh}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="0" y1="${y1}" x2="${w}" y2="${y1}" stroke="${stroke}" stroke-width="${lw}" /><line x1="0" y1="${y2}" x2="${w}" y2="${y2}" stroke="${stroke}" stroke-width="${lw}" /></svg>`;
  }
  if (shape.kind === "v-line") {
    const midX = Math.max(1, w / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${Math.max(4, w)} ${h}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="${midX}" y1="0" x2="${midX}" y2="${h}" stroke="${stroke}" stroke-width="${Math.max(1, sw)}" /></svg>`;
  }
  if (shape.kind === "arrow") {
    const midY = Math.max(6, h / 2);
    const vh = Math.max(12, h);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${vh}" preserveAspectRatio="none" style="display:block;overflow:visible;opacity:${opacity}"><line x1="0" y1="${midY}" x2="${Math.max(8, w - 10)}" y2="${midY}" stroke="${stroke}" stroke-width="${Math.max(1.5, sw)}" /><polygon points="${w},${midY} ${Math.max(0, w - 11)},${midY - 5} ${Math.max(0, w - 11)},${midY + 5}" fill="${stroke}" /></svg>`;
  }
  if (shape.kind === "triangle") {
    const pad = sw / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><polygon points="${w / 2},${pad} ${w - pad},${h - pad} ${pad},${h - pad}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "diamond") {
    const pad = sw / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><polygon points="${w / 2},${pad} ${w - pad},${h / 2} ${w / 2},${h - pad} ${pad},${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "hexagon") {
    const pad = sw / 2;
    const x1 = w * 0.25;
    const x2 = w * 0.75;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><polygon points="${x1},${pad} ${x2},${pad} ${w - pad},${h / 2} ${x2},${h - pad} ${x1},${h - pad} ${pad},${h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "semicircle") {
    const pad = sw / 2;
    const rx = Math.max(2, w / 2 - pad);
    const ry = Math.max(2, h - sw);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><path d="M ${pad},${h - pad} A ${rx},${ry} 0 0 1 ${w - pad},${h - pad} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  if (shape.kind === "circle" || shape.kind === "ellipse") {
    const cx = w / 2;
    const cy = h / 2;
    const rx = Math.max(2, cx - sw / 2);
    const ry = Math.max(2, cy - sw / 2);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
  }
  const rx = shape.kind === "rounded-rect" ? 10 : 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="display:block;opacity:${opacity}"><rect x="${sw / 2}" y="${sw / 2}" width="${Math.max(2, w - sw)}" height="${Math.max(2, h - sw)}" rx="${rx}" ry="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" /></svg>`;
}

export const VisualDocumentStudioView: React.FC<
  VisualDocumentStudioViewProps
> = ({ document: initialDocument, onBack }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { registerNavigationGuard } = useAppLayoutContext();
  const registryRef = useRef<PluginRegistry | null>(null);
  const editHostRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<ShadowRoot | null>(null);

  const activeEditorRef = useRef<{
    editor: Editor;
    getPersistedHtml?: () => string;
    hasEdited?: () => boolean;
    restoreOriginalHtml?: () => void;
    element: HTMLElement;
    pageIndex: number;
    nodeId: string;
    instanceId: string;
  } | null>(null);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);

  const [doc, setDoc] = useState<DocumentDto>(initialDocument);
  const [mode, setMode] = useState<"edit" | "pdf">("edit");
  const [ribbonTab, setRibbonTab] = useState<
    "home" | "insert" | "layout" | "review" | "view"
  >("home");
  const [targetPageIndex, setTargetPageIndex] = useState<number>(0);
  const activePageAfterOperationRef = useRef<string | undefined>(undefined);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [focusMode, setFocusMode] = useState<boolean>(false);
  const [spellcheckEnabled, setSpellcheckEnabled] = useState<boolean>(true);
  const [spellLanguage, setSpellLanguage] = useState<SpellLanguage>(() => getSavedSpellLanguage());
  const [customDictionary, setCustomDictionary] = useState<string[]>(() => getSavedCustomDictionary());
  const [ignoreAllWords, setIgnoreAllWords] = useState<string[]>([]);
  const ignoreOnceKeysRef = useRef<Set<string>>(new Set());
  const [spellIssues, setSpellIssues] = useState<SpellIssueItem[]>([]);
  const [spellPanelOpen, setSpellPanelOpen] = useState<boolean>(false);
  const [spellScanNonce, setSpellScanNonce] = useState<number>(0);
  const [spellContextMenu, setSpellContextMenu] = useState<{
    x: number;
    y: number;
    issue: SpellIssueItem;
    fromActiveEditor: boolean;
    pmFrom?: number;
    pmTo?: number;
  } | null>(null);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const zoomAnchorRef = useRef<{ docX: number; docY: number; mouseX: number; mouseY: number } | null>(null);
  const prevZoomRef = useRef<number>(100);
  const [spacePressed, setSpacePressed] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [pageThumbnails, setPageThumbnails] = useState<PageThumbnailItem[]>([]);
  const [thumbCss, setThumbCss] = useState("");
  const [propsCollapsed, setPropsCollapsed] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 1366
  );
  const [shadowRenderKey, setShadowRenderKey] = useState<number>(0);
  const [selectedElement, setSelectedElement] =
    useState<SelectedUserElementState | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabId>("pages");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedCanvasObj, setSelectedCanvasObj] =
    useState<SelectedCanvasObject | null>(null);
  const [layersList, setLayersList] = useState<SidebarLayerItem[]>([]);
  const [aspectLocked, setAspectLocked] = useState<boolean>(true);
  const [uploadingImage, setUploadingImage] = useState(false);
  const clipboardOpsRef = useRef<VisualElementOperationDto[]>([]);

  // Document-wide Undo/Redo History
  const undoStackRef = useRef<VisualHistoryEntry[]>([]);
  const redoStackRef = useRef<VisualHistoryEntry[]>([]);
  const [canUndo, setCanUndo] = useState<boolean>(false);
  const [canRedo, setCanRedo] = useState<boolean>(false);
  const lastRegionSnapshotRef = useRef<Map<string, { html: string; text: string }>>(
    new Map()
  );

  // Statistics
  const [stats, setStats] = useState<DocumentStatistics>({
    totalWords: 0,
    charsWithSpaces: 0,
    charsWithoutSpaces: 0,
    selectedWords: 0,
  });
  const statsTimerRef = useRef<number | null>(null);

  // Find & Replace state
  const [findOpen, setFindOpen] = useState<boolean>(false);
  const [showReplace, setShowReplace] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>("");
  const [replaceText, setReplaceText] = useState<string>("");
  const [matchCase, setMatchCase] = useState<boolean>(false);
  const [wholeWord, setWholeWord] = useState<boolean>(false);
  const [findMatches, setFindMatches] = useState<FindMatchItem[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState<number>(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [pdfNeedsSync, setPdfNeedsSync] = useState<boolean>(
    Boolean(
      (initialDocument.draft?.nativeJson as VisualSnapshotMeta | undefined)
        ?.pdfNeedsSync
    )
  );
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfOpened, setPdfOpened] = useState(false);
  const [syncingPdf, setSyncingPdf] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [surfaceError, setSurfaceError] = useState<string | null>(null);
  const [ribbonNotice, setRibbonNotice] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number>(1);
  const [overflows, setOverflows] = useState<OverflowAlert[]>([]);
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
  const headerMoreRef = useRef<HTMLButtonElement>(null);
  const [fitMode, setFitMode] = useState<"page" | "width" | null>("page");

  const [titleInput, setTitleInput] = useState<string>(initialDocument.title);
  const titleInputRef = useRef<string>(initialDocument.title);

  // Level 8: Save as Version modal state
  const [versionModalOpen, setVersionModalOpen] = useState(false);
  const [versionNameInput, setVersionNameInput] = useState("");
  const [versionDescInput, setVersionDescInput] = useState("");
  const [savingVersion, setSavingVersion] = useState(false);
  const revisionRef = useRef<number>(
    initialDocument.draft?.revisionCounter ?? 1
  );
  const pendingEditsRef = useRef<Map<string, VisualDraftTextEditDto>>(new Map());
  const pendingOpsRef = useRef<Map<string, VisualElementOperationDto>>(new Map());
  const autosaveTimerRef = useRef<number | null>(null);
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const docTitleRef = useRef<string>(doc.title);
  docTitleRef.current = doc.title;
  const saveStatusRef = useRef(saveStatus);
  saveStatusRef.current = saveStatus;
  const currentUrlRef = useRef<string>(
    `${location.pathname}${location.search}${location.hash}`
  );
  currentUrlRef.current = `${location.pathname}${location.search}${location.hash}`;
  const bypassUnsavedGuardRef = useRef<boolean>(false);
  const navInProgressRef = useRef<boolean>(false);
  const pendingNavProceedRef = useRef<(() => void) | null>(null);
  const [navGuardModalOpen, setNavGuardModalOpen] = useState(false);
  const [navRetrying, setNavRetrying] = useState(false);

  const meta = useMemo(
    () => (doc.draft?.nativeJson ?? {}) as VisualSnapshotMeta,
    [doc.draft?.nativeJson]
  );

  useEffect(() => {
    setDoc(initialDocument);
    setTitleInput(initialDocument.title);
    titleInputRef.current = initialDocument.title;
    revisionRef.current = initialDocument.draft?.revisionCounter ?? 1;
    setPageCount(
      (initialDocument.draft?.nativeJson as VisualSnapshotMeta | undefined)
        ?.editablePages?.length ?? 1
    );
    pendingEditsRef.current.clear();
    pendingOpsRef.current.clear();
    saveChainRef.current = Promise.resolve(true);
    setSelectedElement(null);
    setSaveStatus("saved");
    setPdfNeedsSync(
      Boolean(
        (initialDocument.draft?.nativeJson as VisualSnapshotMeta | undefined)
          ?.pdfNeedsSync
      )
    );
  }, [initialDocument]);

  const measureOverflows = useCallback((root: ShadowRoot) => {
    const found: OverflowAlert[] = [];
    const pages = root.querySelectorAll<HTMLElement>("section.fig-page");
    pages.forEach((pageEl, pageIdx) => {
      const pageName =
        pageEl.getAttribute("data-page-name") || `Page ${pageIdx + 1}`;
      const bounds = pageEl.getBoundingClientRect();
      const scale = getObjectScale(pageEl);
      const nodes = pageEl.querySelectorAll<HTMLElement>(
        '[data-representable="true"], [data-editable="true"]:not([data-fig-node-id="5:128"])'
      );
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        const tolerance = 2 * scale;
        const minHeight = Number.parseFloat(el.style.minHeight);
        const textOverflow = el.dataset.editable === "true" && Number.isFinite(minHeight) && el.scrollHeight > minHeight + 8;
        const offPage = rect.left < bounds.left - tolerance || rect.right > bounds.right + tolerance ||
          rect.top < bounds.top - tolerance || rect.bottom > bounds.bottom + tolerance;
        if (rect.width && rect.height && (textOverflow || offPage)) {
          el.dataset.overflow = "true";
          found.push({ pageNumber: pageIdx + 1, pageName,
            instanceId: el.dataset.instanceId || el.dataset.figNodeId || `p${pageIdx}` });
        } else {
          delete el.dataset.overflow;
        }
      }
    });
    setOverflows(found);
  }, []);

  const pushHistory = useCallback((entry: VisualHistoryEntry) => {
    undoStackRef.current = pushBoundedHistory(undoStackRef.current, entry);
    redoStackRef.current = [];
    setCanUndo(true);
    setCanRedo(false);
  }, []);

  const flushActiveEditorToPending = useCallback(() => {
    const active = activeEditorRef.current;
    if (!active) return;
    const { editor: ed, element: el, pageIndex, nodeId, instanceId } = active;
    const nextHtml = active.getPersistedHtml?.() ?? stripFindHighlightsFromHtml(ed.getHTML());
    const nextText = ed.getText();
    const prevSnap = lastRegionSnapshotRef.current.get(instanceId);
    if (prevSnap && prevSnap.html === nextHtml && prevSnap.text === nextText) {
      return;
    }
    lastRegionSnapshotRef.current.set(instanceId, {
      html: nextHtml,
      text: nextText,
    });
    const isUserElem = el.getAttribute("data-user-element") === "true";
    if (isUserElem) {
      const existing = pendingOpsRef.current.get(instanceId);
      if (existing) {
        pendingOpsRef.current.set(instanceId, {
          ...existing,
          html: nextHtml,
          text: nextText,
        });
      } else {
        pendingOpsRef.current.set(instanceId, {
          op: "update",
          pageIndex,
          instanceId,
          html: nextHtml,
          text: nextText,
        });
      }
    } else {
      pendingEditsRef.current.set(`${pageIndex}:${instanceId}`, {
        pageIndex,
        nodeId,
        instanceId,
        text: nextText,
        html: nextHtml,
      });
    }
  }, []);

  const persistDraft = useCallback(
    (opts: {
      skipPdfRender: boolean;
      pageOperations?: VisualPageOperationDto[];
    }): Promise<boolean> => {
      const runSave = async (): Promise<boolean> => {
        clearFindHighlightsInShadow(shadowRef.current);
        flushActiveEditorToPending();

        const sentEditsEntries = Array.from(pendingEditsRef.current.entries());
        const sentOpsEntries = Array.from(pendingOpsRef.current, ([key, value]) => [key, structuredClone(value)] as const);
        const edits = sentEditsEntries.map(([, v]) => v);
        const operations = sentOpsEntries.map(([, v]) => v);
        const pageOperations = opts.pageOperations;
        const requestedTitle = titleInputRef.current.trim() || doc.title;
        const titleChanged =
          titleInputRef.current.trim() !== doc.title.trim() &&
          titleInputRef.current.trim().length > 0;

        if (
          edits.length === 0 &&
          operations.length === 0 &&
          (!pageOperations || pageOperations.length === 0) &&
          !titleChanged &&
          opts.skipPdfRender
        ) {
          if (
            pendingEditsRef.current.size === 0 &&
            pendingOpsRef.current.size === 0
          ) {
            setSaveStatus("saved");
          }
          return true;
        }

        setSaveStatus("saving");
        setError(null);
        if (!opts.skipPdfRender) setSyncingPdf(true);

        try {
          const res = await updateVisualDocumentDraftApi(doc.id, {
            title: requestedTitle,
            edits,
            operations,
            ...(pageOperations && pageOperations.length > 0
              ? { pageOperations }
              : {}),
            baseDraftRevision: revisionRef.current,
            skipPdfRender: opts.skipPdfRender,
          });

          // Only remove entries whose exact object reference was sent; preserve newer edits made while saving.
          for (const [k, sentObj] of sentEditsEntries) {
            if (pendingEditsRef.current.get(k) === sentObj) {
              pendingEditsRef.current.delete(k);
            }
          }
          for (const [k, sentObj] of sentOpsEntries) {
            const newer = pendingOpsRef.current.get(k);
            if (JSON.stringify(newer) === JSON.stringify(sentObj)) {
              pendingOpsRef.current.delete(k);
            } else if (sentObj.op === "insert" && newer?.op === "insert") {
              pendingOpsRef.current.set(k, { ...newer, op: "update" });
            }
          }

          revisionRef.current =
            res.document.draft?.revisionCounter ?? revisionRef.current + 1;
          setDoc(res.document);
          setPageCount(res.pageCount);

          const hasNewerLocalEdits =
            pendingEditsRef.current.size > 0 ||
            pendingOpsRef.current.size > 0 ||
            (titleInputRef.current.trim().length > 0 &&
              titleInputRef.current.trim() !== res.document.title.trim());

          if (hasNewerLocalEdits) {
            setSaveStatus("unsaved");
            setPdfNeedsSync(true);
            if (autosaveTimerRef.current) {
              window.clearTimeout(autosaveTimerRef.current);
            }
            autosaveTimerRef.current = window.setTimeout(() => {
              void persistDraft({ skipPdfRender: true });
            }, 600);
          } else {
            setSaveStatus("saved");
            if (!opts.skipPdfRender) {
              setPdfNeedsSync(false);
            } else if (
              edits.length > 0 ||
              operations.length > 0 ||
              (pageOperations && pageOperations.length > 0) ||
              titleChanged
            ) {
              setPdfNeedsSync(true);
            }
          }

          if (pageOperations && pageOperations.length > 0) {
            setShadowRenderKey((k) => k + 1);
          }
          return true;
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : "Failed to save draft.";
          if (/conflict|revision/i.test(msg)) {
            setSaveStatus("conflict");
          } else {
            setSaveStatus("failed");
          }
          setError(msg);
          return false;
        } finally {
          setSyncingPdf(false);
        }
      };

      const queued = saveChainRef.current.then(runSave, runSave);
      saveChainRef.current = queued;
      return queued;
    },
    [doc.id, doc.title, flushActiveEditorToPending]
  );

  const scheduleAutosave = useCallback(() => {
    setSaveStatus("unsaved");
    setPdfNeedsSync(true);
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      void persistDraft({ skipPdfRender: true });
    }, 1200);
  }, [persistDraft]);

  const handleReloadLatestRevision = useCallback(async () => {
    try {
      setError(null);
      const latest = await getDocumentApi(doc.id);
      revisionRef.current = latest.draft?.revisionCounter ?? 1;
      pendingEditsRef.current.clear();
      pendingOpsRef.current.clear();
      setDoc(latest);
      setTitleInput(latest.title);
      titleInputRef.current = latest.title;
      setSaveStatus("saved");
      setShadowRenderKey((k) => k + 1);
      setRibbonNotice("Reloaded latest saved revision.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to reload latest revision."
      );
    }
  }, [doc.id]);

  const hasUnsavedChanges = useCallback((): boolean => {
    if (bypassUnsavedGuardRef.current) return false;
    if (
      saveStatusRef.current !== "saved" ||
      pendingEditsRef.current.size > 0 ||
      pendingOpsRef.current.size > 0
    ) {
      return true;
    }
    const titleChanged =
      titleInputRef.current.trim().length > 0 &&
      titleInputRef.current.trim() !== docTitleRef.current.trim();
    if (titleChanged) return true;
    const active = activeEditorRef.current;
    if (active) {
      const nextHtml = active.getPersistedHtml?.() ?? stripFindHighlightsFromHtml(active.editor.getHTML());
      const nextText = active.editor.getText();
      const prevSnap = lastRegionSnapshotRef.current.get(active.instanceId);
      if (!prevSnap || prevSnap.html !== nextHtml || prevSnap.text !== nextText) {
        return true;
      }
    }
    return false;
  }, []);

  const attemptGuardedNavigation = useCallback(
    async (proceed: () => void, opts?: { syncPdf?: boolean }) => {
      if (navInProgressRef.current) return;
      const needsSync = Boolean(opts?.syncPdf && pdfNeedsSync);
      if (!hasUnsavedChanges() && !needsSync) {
        proceed();
        return;
      }
      navInProgressRef.current = true;
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      flushActiveEditorToPending();
      const ok = await persistDraft({ skipPdfRender: !opts?.syncPdf });
      navInProgressRef.current = false;
      if (
        ok &&
        pendingEditsRef.current.size === 0 &&
        pendingOpsRef.current.size === 0
      ) {
        bypassUnsavedGuardRef.current = true;
        pendingNavProceedRef.current = null;
        proceed();
        return;
      }
      pendingNavProceedRef.current = proceed;
      setNavGuardModalOpen(true);
    },
    [flushActiveEditorToPending, hasUnsavedChanges, pdfNeedsSync, persistDraft]
  );

  useEffect(() => {
    if (typeof registerNavigationGuard !== "function") return;
    registerNavigationGuard({
      hasUnsavedChanges,
      requestNavigation: (proceed) => {
        void attemptGuardedNavigation(proceed);
      },
    });
  return () => {
      if (typeof registerNavigationGuard === "function") {
        registerNavigationGuard(null);
      }
    };
  }, [attemptGuardedNavigation, hasUnsavedChanges, registerNavigationGuard]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onDocumentClickCapture = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!hasUnsavedChanges()) return;
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.hasAttribute("download") || anchor.target === "_blank") return;
      const rawHref = anchor.getAttribute("href") || "";
      if (!rawHref || rawHref.startsWith("#")) return;
      let resolved: URL;
      try {
        resolved = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (resolved.origin !== window.location.origin) return;
      const nextPath = `${resolved.pathname}${resolved.search}${resolved.hash}`;
      if (nextPath === currentUrlRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      void attemptGuardedNavigation(() => navigate(nextPath));
    };
    const onPopStateCapture = (e: PopStateEvent) => {
      if (!hasUnsavedChanges()) return;
      const targetUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (targetUrl === currentUrlRef.current) return;
      e.stopImmediatePropagation();
      window.history.pushState(null, "", currentUrlRef.current);
      void attemptGuardedNavigation(() => navigate(targetUrl));
    };

    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onDocumentClickCapture, true);
    setActivePopStateGuard(onPopStateCapture);
  return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onDocumentClickCapture, true);
      setActivePopStateGuard(null);
    };
  }, [attemptGuardedNavigation, hasUnsavedChanges, navigate]);

  const spellConfigRef = useRef({
    enabled: spellcheckEnabled,
    language: spellLanguage,
    customWords: customDictionary,
    ignoreAllWords,
    ignoreOnceKeys: ignoreOnceKeysRef.current,
    regionKey: "",
  });
  spellConfigRef.current = {
    enabled: spellcheckEnabled,
    language: spellLanguage,
    customWords: customDictionary,
    ignoreAllWords,
    ignoreOnceKeys: ignoreOnceKeysRef.current,
    regionKey: activeEditorRef.current?.instanceId || "",
  };

  const unmountActiveEditor = useCallback(() => {
    const active = activeEditorRef.current;
    if (!active) return;
    const edited = active.hasEdited ? active.hasEdited() : true;
    const finalHtml = edited
      ? (active.getPersistedHtml?.() ?? active.editor.getHTML())
      : undefined;
    active.editor.destroy();
    active.element.removeAttribute("data-active-region");
    if (!edited && active.restoreOriginalHtml) {
      active.restoreOriginalHtml();
    } else if (finalHtml !== undefined) {
      active.element.innerHTML = finalHtml;
    }
    activeEditorRef.current = null;
    setActiveEditor(null);
    setSpellScanNonce((n) => n + 1);
  }, []);

  const mountEditorOnElement = useCallback(
    (
      el: HTMLElement,
      pageIndex: number,
      nodeId: string,
      instanceId: string,
      shadow: ShadowRoot,
      coords?: { left: number; top: number }
    ) => {
      if (activeEditorRef.current?.element === el) return;
      unmountActiveEditor();
      setTargetPageIndex(pageIndex);

      el.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((handle) => handle.remove());
      const initialHtml = stripFindHighlightsFromHtml(el.innerHTML);
      const initialText = el.innerText ?? el.textContent ?? "";
      const editorialObject = el.hasAttribute("data-editorial-object");
      let authoredHtml = initialHtml;
      let previousEditorHtml = "";
      let hasEdited = false;
      lastRegionSnapshotRef.current.set(instanceId, {
        html: initialHtml,
        text: initialText,
      });
      el.innerHTML = "";
      el.setAttribute("data-active-region", "true");
      el.setAttribute("spellcheck", spellcheckEnabled ? "true" : "false");
      el.setAttribute("lang", spellLanguage);

      const spellExt = createTiptapSpellcheckExtension(() => ({
        enabled: spellConfigRef.current.enabled,
        language: spellConfigRef.current.language,
        customWords: spellConfigRef.current.customWords,
        ignoreAllWords: spellConfigRef.current.ignoreAllWords,
        ignoreOnceKeys: spellConfigRef.current.ignoreOnceKeys,
        regionKey: `${pageIndex}:${instanceId}`,
      }));

      const ed = new Editor({
        element: el,
        extensions: createVisualRegionExtensions([spellExt]),
        content: initialHtml,
        onSelectionUpdate: ({ editor: selEd }) => {
          const { from, to } = selEd.state.selection;
          const selText =
            from !== to ? selEd.state.doc.textBetween(from, to, " ") : "";
          setStats((prev) => ({
            ...prev,
            selectedWords: selText.trim()
              ? selText.trim().split(/\s+/).filter(Boolean).length
              : 0,
          }));
        },
        onUpdate: ({ editor: updatedEd }) => {
          hasEdited = true;
          const isUserElem = el.getAttribute("data-user-element") === "true";
          const rawEditorHtml = stripFindHighlightsFromHtml(updatedEd.getHTML());
          const nextHtml = editorialObject
            ? preserveEditorialMarkup(authoredHtml, previousEditorHtml, rawEditorHtml)
            : rawEditorHtml;
          authoredHtml = nextHtml;
          previousEditorHtml = rawEditorHtml;
          const nextText = updatedEd.getText();
          const prevSnap = lastRegionSnapshotRef.current.get(instanceId) ?? {
            html: initialHtml,
            text: initialText,
          };
          const now = Date.now();
          const top = undoStackRef.current[undoStackRef.current.length - 1];
          if (
            top &&
            top.kind === "text" &&
            top.instanceId === instanceId &&
            now - top.timestamp < 700
          ) {
            top.afterHtml = nextHtml;
            top.afterText = nextText;
            top.timestamp = now;
          } else {
            undoStackRef.current = pushBoundedHistory(undoStackRef.current, {
              kind: "text",
              pageIndex,
              nodeId,
              instanceId,
              isUserElement: isUserElem,
              beforeHtml: prevSnap.html,
              beforeText: prevSnap.text,
              afterHtml: nextHtml,
              afterText: nextText,
              timestamp: now,
            });
            redoStackRef.current = [];
            setCanUndo(true);
            setCanRedo(false);
          }
          lastRegionSnapshotRef.current.set(instanceId, {
            html: nextHtml,
            text: nextText,
          });

          if (isUserElem) {
            const existing = pendingOpsRef.current.get(instanceId);
            if (existing) {
              existing.html = nextHtml;
              existing.text = nextText;
            } else {
              pendingOpsRef.current.set(instanceId, {
                op: "update",
                pageIndex,
                instanceId,
                html: nextHtml,
                text: nextText,
              });
            }
          } else {
            pendingEditsRef.current.set(`${pageIndex}:${instanceId}`, {
              pageIndex,
              nodeId,
              instanceId,
              text: nextText,
              html: nextHtml,
            });
          }
          measureOverflows(shadow);
          if (statsTimerRef.current) window.clearTimeout(statsTimerRef.current);
          statsTimerRef.current = window.setTimeout(() => {
            setStats(computeDocumentStats(shadowRef.current));
          }, 250);
          scheduleAutosave();
        },
      });

      previousEditorHtml = stripFindHighlightsFromHtml(ed.getHTML());
      activeEditorRef.current = {
        editor: ed,
        ...(editorialObject ? { getPersistedHtml: () => authoredHtml } : {}),
        hasEdited: () => hasEdited,
        restoreOriginalHtml: () => {
          el.innerHTML = initialHtml;
        },
        element: el,
        pageIndex,
        nodeId,
        instanceId,
      };
      setActiveEditor(ed);

      window.requestAnimationFrame(() => {
        if (coords) {
          const hit = ed.view.posAtCoords(coords);
          if (hit) {
            ed.commands.focus(hit.pos);
            return;
          }
        }
        ed.commands.focus("end");
      });
    },
    [measureOverflows, scheduleAutosave, unmountActiveEditor]
  );

  useEffect(() => {
  return () => {
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
      }
      unmountActiveEditor();
    };
  }, [unmountActiveEditor]);

  const commitGeometry = useCallback((
    el: HTMLElement, pageIndex: number, before: VisualElementGeometryDto, after: VisualElementGeometryDto
  ): ElementUpdateHistory => {
    const instanceId = el.dataset.instanceId!;
    const round = (value: number) => Math.round(value * 100) / 100;
    after = { ...after, x: round(after.x), y: round(after.y), width: round(after.width), height: round(after.height) };
    applyObjectGeometry(el, after);
    const current = pendingOpsRef.current.get(instanceId);
    pendingOpsRef.current.set(instanceId, {
      ...current, op: current?.op === "insert" ? "insert" : "update",
      pageIndex, instanceId, geometry: after, rotation: after.rotation, flowBehavior: "fixed",
    });
    el.dataset.flow = "fixed";
    setSelectedCanvasObj((selected) => selected?.instanceId === instanceId
      ? { ...selected, geometry: after, flowBehavior: "fixed" } : selected);
    setSelectedElement((selected) => selected?.instanceId === instanceId
      ? { ...selected, geometry: after, flowBehavior: "fixed" } : selected);
    return { kind: "element_update", instanceId, pageIndex, isUserElement: el.dataset.origin === "user", before: { geometry: before }, after: { geometry: after } };
  }, []);

  const recordObjectBatch = useCallback((entries: Array<ElementUpdateHistory | ElementDeleteHistory | ElementInsertHistory>) => {
    if (!entries.length) return;
    pushHistory(entries.length === 1 ? entries[0] : { kind: "object_batch", entries });
    if (shadowRef.current) measureOverflows(shadowRef.current);
    scheduleAutosave();
  }, [measureOverflows, pushHistory, scheduleAutosave]);

  const beginObjectDrag = useCallback((
    el: HTMLElement, pageEl: HTMLElement, pageIdx: number, ev: MouseEvent, compound: boolean, onClick?: () => void
  ) => {
    ev.preventDefault();
    const surface = getObjectSurface(pageEl);
    const pageW = surface.clientWidth;
    const pageH = surface.clientHeight;
    const scale = getObjectScale(pageEl);
    const startX = ev.clientX;
    const startY = ev.clientY;
    const origLeft = Number.parseFloat(el.style.left || "0") || 0;
    const origTop = Number.parseFloat(el.style.top || "0") || 0;
    const w = Number.parseFloat(el.style.width || "0") || el.clientWidth || 200;
    const h = Number.parseFloat(el.style.height || el.style.minHeight || "0") || el.clientHeight || 40;
    const zIndex = Number.parseInt(el.style.zIndex || "10", 10) || 10;
    const rotMatch = /rotate\((-?[\d.]+)deg\)/i.exec(el.style.transform || "");
    const rotation = rotMatch ? Number.parseFloat(rotMatch[1]) : 0;

    // Also capture group peers for group movement
    const groupId = el.getAttribute("data-group-id");
    const peerEls = Array.from(pageEl.querySelectorAll<HTMLElement>('[data-representable="true"]'))
      .filter((node) => node !== el && node.dataset.locked !== "true" &&
        ((groupId && node.dataset.groupId === groupId) || (compound && node.dataset.selectedElement === "true")));
    const peerOrigs = peerEls.map((peer) => ({ el: peer, before: readObjectGeometry(peer) }));
    let moved = false;

    const clearGuides = () => {
      pageEl.querySelectorAll(".br-align-guide-v, .br-align-guide-h").forEach((g) => g.remove());
    };

    const onMove = (mv: MouseEvent) => {
      const dx = (mv.clientX - startX) / scale;
      const dy = (mv.clientY - startY) / scale;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
      if (!moved) return;
      let nextX = Math.round(origLeft + dx);
      let nextY = Math.round(origTop + dy);
      clearGuides();
      for (const tx of [0, Math.round((pageW - w) / 2), pageW - w]) {
        if (!mv.altKey && Math.abs(nextX - tx) <= 5) {
          nextX = tx;
          const g = window.document.createElement("div");
          g.className = "br-align-guide-v";
          g.style.left = `${tx === 0 ? 0 : tx === pageW - w ? pageW - 1 : pageW / 2}px`;
          pageEl.appendChild(g);
          break;
        }
      }
      for (const ty of [0, Math.round((pageH - h) / 2), pageH - h]) {
        if (!mv.altKey && Math.abs(nextY - ty) <= 5) {
          nextY = ty;
          const g = window.document.createElement("div");
          g.className = "br-align-guide-h";
          g.style.top = `${ty === 0 ? 0 : ty === pageH - h ? pageH - 1 : pageH / 2}px`;
          pageEl.appendChild(g);
          break;
        }
      }
      el.style.left = `${nextX}px`;
      el.style.top = `${nextY}px`;
      const appliedDx = nextX - origLeft;
      const appliedDy = nextY - origTop;
      peerOrigs.forEach((p) => {
        p.el.style.left = `${p.before.x + appliedDx}px`;
        p.el.style.top = `${p.before.y + appliedDy}px`;
      });
    };

    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      clearGuides();
      if (!moved) {
        onClick?.();
        return;
      }
      const before = { x: origLeft, y: origTop, width: w, height: h, zIndex, rotation };
      recordObjectBatch([
        commitGeometry(el, pageIdx, before, readObjectGeometry(el)),
        ...peerOrigs.map((peer) => commitGeometry(peer.el, pageIdx, peer.before, readObjectGeometry(peer.el))),
      ]);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, [commitGeometry, recordObjectBatch]);

  const assetsRef = useRef(meta.snapshot?.assetDataUris);
  assetsRef.current = meta.snapshot?.assetDataUris;
  const ensurePageCanvas = useCallback((page: HTMLElement, pageIndex: number) => {
    if (page.dataset.canvasMode === "true") return;
    unmountActiveEditor();
    promotePageObjects(page);
    const clean = page.cloneNode(true) as HTMLElement;
    clean.querySelectorAll(".br-resize-handle, .br-rotate-handle, .br-align-guide-v, .br-align-guide-h, .br-marquee-box, .br-spell-overlay").forEach((node) => node.remove());
    clean.querySelectorAll("[data-selected-element], [data-active-region], [data-overflow]").forEach((node) => {
      ["data-selected-element", "data-active-region", "data-overflow"].forEach((attr) => node.removeAttribute(attr));
    });
    let html = clean.outerHTML;
    for (const [key, uri] of Object.entries(assetsRef.current ?? {})) {
      html = html.split(uri).join(`{{ASSET:${key}}}`);
    }
    const instanceId = `canvas:${pageIndex}`;
    pendingOpsRef.current.set(instanceId, { op: "canvas", pageIndex, instanceId, html });
  }, [unmountActiveEditor]);

  const attachResizeHandles = useCallback(
    (
      el: HTMLElement,
      shadowRoot: ShadowRoot,
      pageIdx: number,
      instanceId: string,
      _kind: SelectedUserElementState["elementKind"]
    ) => {
      shadowRoot
        .querySelectorAll(".br-resize-handle")
        .forEach((hNode) => hNode.remove());
      if (el.getAttribute("data-locked") === "true") return;

      const dirs = [
        { dir: "nw", left: "-4px", top: "-4px", cursor: "nwse-resize" },
        { dir: "n", left: "calc(50% - 4px)", top: "-4px", cursor: "ns-resize" },
        { dir: "ne", left: "calc(100% - 4px)", top: "-4px", cursor: "nesw-resize" },
        { dir: "w", left: "-4px", top: "calc(50% - 4px)", cursor: "ew-resize" },
        { dir: "e", left: "calc(100% - 4px)", top: "calc(50% - 4px)", cursor: "ew-resize" },
        { dir: "sw", left: "-4px", top: "calc(100% - 4px)", cursor: "nesw-resize" },
        { dir: "s", left: "calc(50% - 4px)", top: "calc(100% - 4px)", cursor: "ns-resize" },
        { dir: "se", left: "calc(100% - 4px)", top: "calc(100% - 4px)", cursor: "nwse-resize" },
      ];
      dirs.forEach(({ dir, left, top, cursor }) => {
        const handle = window.document.createElement("div");
        handle.className = "br-resize-handle";
        handle.setAttribute("data-resize-dir", dir);
        handle.style.left = left;
        handle.style.top = top;
        handle.style.cursor = cursor;
        handle.addEventListener("mousedown", (hev) => {
          hev.stopPropagation();
          hev.preventDefault();
          const page = el.closest<HTMLElement>("section.fig-page");
          const scale = page ? getObjectScale(page) : 1;
          const startX = hev.clientX;
          const startY = hev.clientY;
          const before = readObjectGeometry(el);
          const { x: oL, y: oT, width: oW, height: oH, rotation: oRot = 0 } = before;
          const angle = oRot * Math.PI / 180;
          const cos = Math.cos(angle);
          const sin = Math.sin(angle);
          let resized = false;

          const onMove = (mv: MouseEvent) => {
            const screenX = (mv.clientX - startX) / scale;
            const screenY = (mv.clientY - startY) / scale;
            const dx = screenX * cos + screenY * sin;
            const dy = screenY * cos - screenX * sin;
            if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && !resized) return;
            resized = true;
            const width = Math.round(Math.max(1, oW + (dir.includes("e") ? dx : dir.includes("w") ? -dx : 0)));
            const height = Math.round(Math.max(1, oH + (dir.includes("s") ? dy : dir.includes("n") ? -dy : 0)));
            const offsetX = (width - oW) / 2 * (dir.includes("w") ? -1 : 1);
            const offsetY = (height - oH) / 2 * (dir.includes("n") ? -1 : 1);
            applyObjectGeometry(el, {
              ...before, width, height,
              x: oL + offsetX * cos - offsetY * sin - (width - oW) / 2,
              y: oT + offsetX * sin + offsetY * cos - (height - oH) / 2,
            });
          };

          const onUp = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
            if (resized) recordObjectBatch([commitGeometry(el, pageIdx, before, readObjectGeometry(el))]);
          };
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", onUp);
        });
        el.appendChild(handle);
      });

      // Rotation handle above top-center
      const rotHandle = window.document.createElement("div");
      rotHandle.className = "br-rotate-handle";
      rotHandle.setAttribute("title", "Drag to rotate (Shift snaps 15°)");
      rotHandle.addEventListener("mousedown", (rev) => {
        rev.stopPropagation();
        rev.preventDefault();
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const oL = Number.parseFloat(el.style.left || "48") || 48;
        const oT = Number.parseFloat(el.style.top || "120") || 120;
        const oW = Number.parseFloat(el.style.width || "260") || 260;
        const oH = Number.parseFloat(el.style.height || el.style.minHeight || "60") || 60;
        const oZ = Number.parseInt(el.style.zIndex || "30", 10) || 30;
        const oRotMatch = /rotate\((-?[\d.]+)deg\)/i.exec(el.style.transform || "");
        const origRot = oRotMatch ? Number.parseFloat(oRotMatch[1]) : 0;
        let currentRot = origRot;
        let rotated = false;

        const onMove = (mv: MouseEvent) => {
          rotated = true;
          let deg = Math.round((Math.atan2(mv.clientY - cy, mv.clientX - cx) * 180) / Math.PI + 90);
          if (deg > 180) deg -= 360;
          if (deg < -180) deg += 360;
          if (mv.shiftKey) deg = Math.round(deg / 15) * 15;
          currentRot = deg;
          el.style.transform = deg !== 0 ? `rotate(${deg}deg)` : "";
        };

        const onUp = () => {
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
          if (!rotated) return;
          const nextGeom: VisualElementGeometryDto = {
            x: oL,
            y: oT,
            width: oW,
            height: oH,
            zIndex: oZ,
            rotation: currentRot,
          };
          setSelectedElement((cur) =>
            cur && cur.instanceId === instanceId ? { ...cur, geometry: nextGeom } : cur
          );
          setSelectedCanvasObj((cur) =>
            cur && cur.instanceId === instanceId ? { ...cur, geometry: nextGeom } : cur
          );
          const existing = pendingOpsRef.current.get(instanceId);
          if (existing) {
            existing.geometry = nextGeom;
            existing.rotation = currentRot;
          } else {
            pendingOpsRef.current.set(instanceId, {
              op: "update",
              pageIndex: pageIdx,
              instanceId,
              geometry: nextGeom,
              rotation: currentRot,
            });
          }
          pushHistory({
            kind: "element_update",
            pageIndex: pageIdx,
            instanceId,
            isUserElement: el.getAttribute("data-origin") === "user",
            before: { geometry: { x: oL, y: oT, width: oW, height: oH, zIndex: oZ, rotation: origRot } },
            after: { geometry: nextGeom },
          });
          scheduleAutosave();
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
      });
      el.appendChild(rotHandle);
    },
    [commitGeometry, measureOverflows, pushHistory, recordObjectBatch, scheduleAutosave]
  );

  // Mount Shadow DOM editing surface (only re-initialize when switching mode or document ID)
  useEffect(() => {
    if (mode !== "edit") {
      unmountActiveEditor();
      return;
    }
    const host = editHostRef.current;
    if (!host) return;
    const snap = meta.snapshot;
    if (!snap || !snap.renderedBodyHtml || !snap.renderedBodyHtml.trim()) {
      setSurfaceError(
        "This visual document does not have an editable HTML snapshot yet. Switch to PDF Preview to view it."
      );
      return;
    }
    setSurfaceError(null);

    const shadow = host.shadowRoot ?? host.attachShadow({ mode: "open" });
    shadowRef.current = shadow;

    let bodyHtml = snap.renderedBodyHtml;
    let themeCss = snap.themeCss || "";
    for (const [assetName, dataUri] of Object.entries(snap.assetDataUris || {})) {
      bodyHtml = bodyHtml.split(`{{ASSET:${assetName}}}`).join(dataUri);
      themeCss = themeCss.split(`{{ASSET:${assetName}}}`).join(dataUri);
    }

    const baseCss = buildEditSurfaceCss(meta.appearance);
    shadow.innerHTML = `<style>${baseCss}\n${themeCss}\n${themeFontProperties(meta.appearance?.headingFontSelection, meta.appearance?.bodyFontSelection)}</style><div class="edit-pages-root">${bodyHtml}</div>`;

    const pages = shadow.querySelectorAll<HTMLElement>("section.fig-page");
    if (pages.length === 0) {
      setSurfaceError(
        "No rendered document pages were found in this draft snapshot. Switch to PDF Preview to inspect the document."
      );
      return;
    }
    pages.forEach((pageEl, pageIdx) => {
      const pageId = meta.editablePages?.[pageIdx]?.pageId;
      if (pageId && !pageEl.dataset.pageId) pageEl.dataset.pageId = pageId;
      const pageW =
        Number.parseFloat(pageEl.style.width || "0") || pageEl.clientWidth || 595;
      const pageH =
        Number.parseFloat(pageEl.style.height || "0") || pageEl.clientHeight || 842;

      // Mark representable template elements (text, svg, images, non-root shapes)
      const candidates = pageEl.querySelectorAll<HTMLElement>(
        '[data-user-element="true"], [data-editable="true"], .fig-svg, .fig-vector, .fig-image, .fig-node[data-fig-node-id], [data-canvas-object="true"], img, svg'
      );
      let elemSeq = 0;
      candidates.forEach((el) => {
        if (el.closest(".fig-page") !== pageEl || el.closest("[data-canvas-placeholder]")) return;
        if (el.hasAttribute("data-canvas-ancestor")) return;
        if (el.matches("img, svg") && el.parentElement?.closest('[data-editable="true"], [data-user-element="true"], .fig-svg, .fig-image')) return;
        const nodeId = el.getAttribute("data-fig-node-id") || "";
        if (
          el.classList.contains("fig-canvas") ||
          el.classList.contains("fig-page") ||
          nodeId === "5:128"
        ) {
          return;
        }
        // Skip wrapper nodes that have child representable nodes unless they are user elements or have direct visual fill/border
        const isUser = el.getAttribute("data-user-element") === "true";
        const isText = el.getAttribute("data-editable") === "true";
        const isSvgOrImg =
          el.matches("img, svg, .fig-svg, .fig-vector, .fig-image");
        const hasBgOrBorder =
          Boolean(el.style.background && el.style.background !== "transparent") ||
          Boolean(el.style.backgroundColor && el.style.backgroundColor !== "transparent") ||
          Boolean(el.style.backgroundImage) ||
          Boolean(el.style.borderWidth && el.style.borderWidth !== "0px");
        if (!isUser && !isText && !isSvgOrImg && !hasBgOrBorder && !el.hasAttribute("data-canvas-object")) return;

        const wNum = Number.parseFloat(el.style.width || "0") || el.clientWidth;
        const hNum = Number.parseFloat(el.style.height || el.style.minHeight || "0") || el.clientHeight;
        const isFullPageBg = !isUser && !isText && wNum >= pageW - 4 && hNum >= pageH - 4;
        if (!el.hasAttribute("data-locked")) {
          el.setAttribute("data-locked", isFullPageBg ? "true" : "false");
        }
        if (!el.getAttribute("data-origin")) {
          el.setAttribute("data-origin", isUser ? "user" : "template");
        }
        if (!el.getAttribute("data-element-kind")) {
          el.setAttribute(
            "data-element-kind",
            isText ? el.querySelector("table") ? "table" : el.querySelector("h1,h2,h3,h4") ? "heading" : "textbox" : el.matches("img, .fig-image") ? "image" : el.matches("svg, .fig-svg, .fig-vector") ? "vector" : "shape"
          );
        }
        if (!el.getAttribute("data-instance-id")) {
          el.setAttribute("data-instance-id", `p${pageIdx}_${nodeId || "node"}_${elemSeq}`);
        }
        elemSeq += 1;
        el.setAttribute("data-representable", "true");
        if (!nodeId) el.setAttribute("data-fig-node-id", `canvas-${pageIdx}-${elemSeq}`);
      });

      // Wire all representable elements on this page
      const representables = pageEl.querySelectorAll<HTMLElement>('[data-representable="true"]');
      representables.forEach((el) => {
        const instanceId = el.getAttribute("data-instance-id") || "";
        const nodeId = el.getAttribute("data-fig-node-id") || "";
        const origin = (el.getAttribute("data-origin") === "user" ? "user" : "template") as "user" | "template";
        const kind = (el.getAttribute("data-element-kind") || "textbox") as SelectedCanvasObject["elementKind"];

        const selectElement = (additive = false) => {
          ensurePageCanvas(pageEl, pageIdx);
          const groupId = el.getAttribute("data-group-id");
          const groupPeers = groupId
            ? Array.from(pageEl.querySelectorAll<HTMLElement>(`[data-group-id="${groupId}"]`))
                .map((n) => n.getAttribute("data-instance-id") || "")
                .filter(Boolean)
            : [instanceId];

          if (!additive) {
            shadow
              .querySelectorAll('[data-selected-element="true"]')
              .forEach((n) => n.removeAttribute("data-selected-element"));
            groupPeers.forEach((gid) => {
              const peer = pageEl.querySelector<HTMLElement>(`[data-instance-id="${gid}"]`);
              peer?.setAttribute("data-selected-element", "true");
            });
            setSelectedIds(groupPeers);
          } else {
            setSelectedIds((prev) => {
              const exists = prev.includes(instanceId);
              const next = exists
                ? prev.filter((id) => !groupPeers.includes(id))
                : Array.from(new Set([...prev, ...groupPeers]));
              shadow
                .querySelectorAll('[data-selected-element="true"]')
                .forEach((n) => n.removeAttribute("data-selected-element"));
              next.forEach((id) => {
                shadow
                  .querySelector<HTMLElement>(`[data-instance-id="${id}"]`)
                  ?.setAttribute("data-selected-element", "true");
              });
              return next;
            });
          }

          setTargetPageIndex(pageIdx);
          const w = Number.parseFloat(el.style.width || "0") || el.clientWidth || 260;
          const h = Number.parseFloat(el.style.height || el.style.minHeight || "0") || el.clientHeight || 60;
          const x = Number.parseFloat(el.style.left || "0") || 0;
          const y = Number.parseFloat(el.style.top || "0") || 0;
          const zIndex = Number.parseInt(el.style.zIndex || "10", 10) || 10;
          const rotMatch = /rotate\((-?[\d.]+)deg\)/i.exec(el.style.transform || "");
          const rotation = rotMatch ? Number.parseFloat(rotMatch[1]) : 0;
          const locked = el.getAttribute("data-locked") === "true";
          const img = el.querySelector("img");
          const svg = el.querySelector("svg");
          let shapeProps: VisualShapePropsDto | undefined;
          if (svg && (kind === "shape" || kind === "line" || kind === "frame")) {
            const shapeNode = svg.querySelector("rect, ellipse, line, polygon, path");
            shapeProps = {
              kind: (kind === "line" ? "h-line" : "rect") as VisualShapePropsDto["kind"],
              fillColor: shapeNode?.getAttribute("fill") || "transparent",
              strokeColor: shapeNode?.getAttribute("stroke") || "#161E24",
              strokeWidth: Number.parseFloat(shapeNode?.getAttribute("stroke-width") || "2") || 2,
              opacity: Number.parseFloat(svg.style.opacity || "1") || 1,
            };
          }

          const geom = { x, y, width: w, height: h, zIndex, rotation };
          if (kind === "vector" && origin === "user" && !el.querySelector("svg[data-native-vector]")) {
            const original = el.querySelector("svg");
            if (original) el.innerHTML = prepareEditableVector(original.outerHTML, instanceId, el.style.color || "#231f20");
          }
          const savedItem = meta.editablePages?.[pageIdx]?.elements?.find((item) => item.instanceId === instanceId);
          const liveStyleProps = {
            ...(savedItem?.styleProps || {}),
            ...(el.style.textShadow && el.style.textShadow !== "none" ? { textShadow: el.style.textShadow } : {}),
            ...(el.style.boxShadow && el.style.boxShadow !== "none" ? { boxShadow: el.style.boxShadow } : {}),
          };
          const obj: SelectedCanvasObject = {
            instanceId,
            pageIndex: pageIdx,
            elementKind: kind,
            vector: readVectorProperties(el),
            styleProps: Object.keys(liveStyleProps).length ? liveStyleProps : savedItem?.styleProps,
            origin,
            geometry: geom,
            ...(shapeProps ? { shapeProps } : {}),
            ...(img ? { alt: img.getAttribute("alt") || "" } : {}),
            aspectRatio: w / Math.max(1, h),
            locked,
            flowBehavior: el.getAttribute("data-flow") === "flowing" ? "flowing" : "fixed",
            groupId,
          };
          setSelectedCanvasObj(obj);
          if (
            kind === "textbox" ||
            kind === "heading" ||
            kind === "table" ||
            kind === "image" ||
            kind === "shape" ||
            kind === "line"
          ) {
            setSelectedElement({
              instanceId,
              pageIndex: pageIdx,
              elementKind: kind,
              geometry: geom,
              ...(img ? { alt: img.getAttribute("alt") || "" } : {}),
              ...(shapeProps ? { shapeProps } : {}),
              aspectRatio: w / Math.max(1, h),
              origin,
              locked,
              flowBehavior: obj.flowBehavior,
            });
          } else {
            setSelectedElement(null);
          }

          if (!additive) {
            attachResizeHandles(
              el,
              shadow,
              pageIdx,
              instanceId,
              (kind === "shape" || kind === "line" || kind === "image" ? kind : "textbox")
            );
          }
        };

        el.addEventListener("mousedown", (ev) => {
          if (ev.button !== 0) return;
          // If clicking inside an active Tiptap editor on this exact element, let Tiptap handle text cursor
          if (activeEditorRef.current?.element === el) {
            return;
          }
          ev.stopPropagation();
          if (activeEditorRef.current && activeEditorRef.current.element !== el) {
            unmountActiveEditor();
          }
          const compound = !ev.shiftKey && el.dataset.selectedElement === "true";
          if (!compound) selectElement(ev.shiftKey);
          if (el.getAttribute("data-locked") === "true" || ev.shiftKey) return;

          beginObjectDrag(el, pageEl, pageIdx, ev, compound, compound ? () => selectElement() : undefined);
        });

        // Double-click enters text-editing mode for editable text objects
        if (el.getAttribute("data-editable") === "true") {
          el.addEventListener("dblclick", (ev) => {
            ev.stopPropagation();
            if (el.getAttribute("data-locked") === "true") return;
            mountEditorOnElement(el, pageIdx, nodeId, instanceId, shadow, {
              left: ev.clientX,
              top: ev.clientY,
            });
          });
        }
      });

      // Drag-marquee multi-selection on empty page canvas
      pageEl.addEventListener("mousedown", (pev) => {
        if (pev.button !== 0 || (pev.target as HTMLElement)?.closest?.("[data-representable], .br-resize-handle, .br-rotate-handle")) {
          return;
        }
        setTargetPageIndex(pageIdx);
        ensurePageCanvas(pageEl, pageIdx);
        unmountActiveEditor();
        shadow.querySelectorAll('[data-selected-element="true"]').forEach((n) => n.removeAttribute("data-selected-element"));
        shadow.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((n) => n.remove());
        setSelectedIds([]);
        setSelectedCanvasObj(null);
        setSelectedElement(null);

        const scale = getObjectScale(pageEl);
        const surface = getObjectSurface(pageEl);
        const pageRect = surface.getBoundingClientRect();
        const sx = (pev.clientX - pageRect.left) / scale;
        const sy = (pev.clientY - pageRect.top) / scale;
        let box: HTMLDivElement | null = null;

        const onMove = (mv: MouseEvent) => {
          const cx = (mv.clientX - pageRect.left) / scale;
          const cy = (mv.clientY - pageRect.top) / scale;
          if (!box && (Math.abs(cx - sx) > 5 || Math.abs(cy - sy) > 5)) {
            box = window.document.createElement("div");
            box.className = "br-marquee-box";
            surface.appendChild(box);
          }
          if (!box) return;
          const left = Math.min(sx, cx);
          const top = Math.min(sy, cy);
          const width = Math.abs(cx - sx);
          const height = Math.abs(cy - sy);
          box.style.left = `${left}px`;
          box.style.top = `${top}px`;
          box.style.width = `${width}px`;
          box.style.height = `${height}px`;
        };

        const onUp = (uv: MouseEvent) => {
          window.removeEventListener("mousemove", onMove);
          window.removeEventListener("mouseup", onUp);
          if (!box) return;
          const cx = (uv.clientX - pageRect.left) / scale;
          const cy = (uv.clientY - pageRect.top) / scale;
          const mL = Math.min(sx, cx);
          const mT = Math.min(sy, cy);
          const mR = Math.max(sx, cx);
          const mB = Math.max(sy, cy);
          box.remove();

          const hits: string[] = [];
          pageEl.querySelectorAll<HTMLElement>('[data-representable="true"]').forEach((node) => {
            if (node.getAttribute("data-locked") === "true") return;
            const rect = node.getBoundingClientRect();
            const nL = (rect.left - pageRect.left) / scale;
            const nT = (rect.top - pageRect.top) / scale;
            const nW = rect.width / scale;
            const nH = rect.height / scale;
            if (nL < mR && nL + nW > mL && nT < mB && nT + nH > mT) {
              const id = node.getAttribute("data-instance-id");
              if (id) {
                hits.push(id);
                node.setAttribute("data-selected-element", "true");
              }
            }
          });
          setSelectedIds(hits);
        };
        window.addEventListener("mousemove", onMove);
        window.addEventListener("mouseup", onUp);
      });
    });

    // Populate layers for initial active page
    const activePageEl = pages[Math.min(targetPageIndex, pages.length - 1)];
    if (activePageEl) {
      const nextLayers: SidebarLayerItem[] = [];
      activePageEl.querySelectorAll<HTMLElement>('[data-representable="true"]').forEach((node) => {
        const id = node.getAttribute("data-instance-id") || "";
        const kind = node.getAttribute("data-element-kind") || "node";
        const origin = (node.getAttribute("data-origin") === "user" ? "user" : "template") as "user" | "template";
        const locked = node.getAttribute("data-locked") === "true";
        const zIndex = Number.parseInt(node.style.zIndex || "10", 10) || 10;
        const groupId = node.getAttribute("data-group-id");
        const rawTxt = (node.textContent || "").trim().slice(0, 28);
        nextLayers.push({
          instanceId: id,
          label: rawTxt || `${kind} (${id.slice(-6)})`,
          kind,
          origin,
          locked,
          zIndex,
          groupId,
        });
      });
      setLayersList(nextLayers.sort((a, b) => b.zIndex - a.zIndex));
    }

    measureOverflows(shadow);

    // Sync zoom and live thumbnails from Shadow DOM
    const rootDiv = shadow.querySelector<HTMLElement>(".edit-pages-root");
    if (rootDiv) {
      (rootDiv.style as unknown as { zoom?: string }).zoom = `${zoomPercent / 100}`;
    }
    const thumbs: PageThumbnailItem[] = [];
    pages.forEach((pEl, idx) => {
      const pMeta = meta.editablePages?.[idx];
      const pid =
        pEl.getAttribute("data-page-id") || pMeta?.pageId || `pg_${idx}`;
      const pName =
        pEl.getAttribute("data-page-name") ||
        pMeta?.pageName ||
        `Page ${idx + 1}`;
      const canvas = pEl.querySelector<HTMLElement>(":scope > .fig-canvas");
      const wPx = pEl.offsetWidth || canvas?.offsetWidth || pMeta?.widthPx || 595;
      const hPx = pEl.offsetHeight || canvas?.offsetHeight || pMeta?.heightPx || 842;
      const textLen = (pEl.textContent || "").trim().length;
      const userElCount = pEl.querySelectorAll('[data-user-element="true"]').length;
      thumbs.push({
        pageId: pid,
        pageIndex: idx,
        pageName: pName,
        widthPx: wPx,
        heightPx: hPx,
        previewHtml: pEl.outerHTML,
        hasSubstantialContent: textLen > 40 || userElCount > 0,
      });
    });
    setPageThumbnails(thumbs);
    const activePageId = activePageAfterOperationRef.current;
    const activeIndex = activePageId ? thumbs.findIndex((page) => page.pageId === activePageId) : -1;
    if (activeIndex >= 0) {
      activePageAfterOperationRef.current = undefined;
      setTargetPageIndex(activeIndex);
      requestAnimationFrame(() => pages[activeIndex]?.scrollIntoView({ block: "start" }));
    }
    setThumbCss(shadow.querySelector("style")?.textContent || "");
    setStats(computeDocumentStats(shadow));

    // Chromium resolves font faces from the document, including for text
    // displayed in the shadow canvas. Keep the rest of the theme isolated.
    const parsedTheme = new CSSStyleSheet();
    parsedTheme.replaceSync(themeCss);
    const embeddedFaces = Array.from(parsedTheme.cssRules)
      .filter((rule): rule is CSSFontFaceRule => rule.type === CSSRule.FONT_FACE_RULE)
      .filter((rule) => /^url\(["']?data:font\/(?:woff2?|ttf|otf);base64,[\w+/=]+["']?\)$/i.test(rule.style.getPropertyValue("src").trim()));
    const fontStyle = host.ownerDocument.createElement("style");
    fontStyle.textContent = embeddedFaces.map((rule) => rule.cssText).join("\n");
    host.ownerDocument.head.appendChild(fontStyle);
    void registerDocumentFonts(bodyHtml, meta.appearance?.headingFont, meta.appearance?.bodyFont).then(() => host.ownerDocument.fonts.ready).then(() => {
      const unavailable = Array.from(host.ownerDocument.fonts).some((face) => face.family.startsWith("br-gf-") && face.status === "error" && (bodyHtml + baseCss).includes(face.family));
      if (unavailable) setError("A saved font did not load. Reconnect or restore its local asset, then reopen this document.");
      if (fontStyle.isConnected && shadowRef.current === shadow) measureOverflows(shadow);
    }).catch((reason: Error) => { if (fontStyle.isConnected) setError(reason.message); });
    return () => fontStyle.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, doc.id, shadowRenderKey]);

  // Apply zoom dynamically without re-mounting Shadow DOM, preserving cursor-centred anchor
  useLayoutEffect(() => {
    const rootDiv = shadowRef.current?.querySelector<HTMLElement>(
      ".edit-pages-root"
    );
    const viewport = scrollContainerRef.current;
    const prevScale = prevZoomRef.current / 100;
    const nextScale = zoomPercent / 100;
    prevZoomRef.current = zoomPercent;
    if (rootDiv) {
      (rootDiv.style as unknown as { zoom?: string }).zoom = `${nextScale}`;
      const anchor = zoomAnchorRef.current;
      if (anchor && viewport) {
        zoomAnchorRef.current = null;
        viewport.scrollLeft = Math.max(0, anchor.docX * nextScale - anchor.mouseX);
        viewport.scrollTop = Math.max(0, anchor.docY * nextScale - anchor.mouseY);
      } else if (fitMode && viewport && Math.abs(prevScale - nextScale) > 0.0001) {
        const page = rootDiv.querySelectorAll("section.fig-page")[targetPageIndex];
        if (page) {
          viewport.scrollTop += page.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 8;
        }
      }
    }
    setSpellScanNonce((n) => n + 1);
  }, [zoomPercent, fitMode, targetPageIndex]);

  // Scoped Ctrl+wheel / pinch zoom (10%-400%) & Space+drag / middle-mouse canvas panning
  useEffect(() => {
    const viewport = scrollContainerRef.current;
    if (!viewport || mode !== "edit") return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      e.stopPropagation();

      let dy = e.deltaY;
      if (e.deltaMode === 1) dy *= 16;
      else if (e.deltaMode === 2) dy *= 400;
      dy = Math.max(-180, Math.min(180, dy));

      const rect = viewport.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const oldScale = prevZoomRef.current / 100;
      const docX = (viewport.scrollLeft + mouseX) / oldScale;
      const docY = (viewport.scrollTop + mouseY) / oldScale;

      const factor = Math.exp(-dy * 0.0022);
      const nextZoom = Math.min(400, Math.max(10, Math.round(prevZoomRef.current * factor)));
      if (nextZoom === prevZoomRef.current) return;

      zoomAnchorRef.current = { docX, docY, mouseX, mouseY };
      setFitMode(null);
      setZoomPercent(nextZoom);
    };

    const onMouseDown = (e: MouseEvent) => {
      const isMiddle = e.button === 1;
      const isSpaceLeft = e.button === 0 && spacePressed;
      if (!isMiddle && !isSpaceLeft) return;
      e.preventDefault();
      e.stopPropagation();
      setIsPanning(true);
      const startX = e.clientX;
      const startY = e.clientY;
      const startLeft = viewport.scrollLeft;
      const startTop = viewport.scrollTop;

      const onMove = (mv: MouseEvent) => {
        viewport.scrollLeft = startLeft - (mv.clientX - startX);
        viewport.scrollTop = startTop - (mv.clientY - startY);
      };
      const onUp = () => {
        setIsPanning(false);
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    };

    viewport.addEventListener("wheel", onWheel, { passive: false });
    viewport.addEventListener("mousedown", onMouseDown, true);
    return () => {
      viewport.removeEventListener("wheel", onWheel);
      viewport.removeEventListener("mousedown", onMouseDown, true);
    };
  }, [mode, spacePressed]);

  useEffect(() => {
    if (mode !== "edit") return;
    const isEditableFocused = () => {
      if (activeEditorRef.current) return true;
      const ae = window.document.activeElement;
      if (!ae) return false;
      if (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT") return true;
      if ((ae as HTMLElement).isContentEditable) return true;
      return false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && !e.repeat && !isEditableFocused()) {
        e.preventDefault();
        setSpacePressed(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpacePressed(false);
    };
    const onBlur = () => setSpacePressed(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [mode]);

  const queueAndMountUserElement = useCallback(
    (
      op: VisualElementOperationDto & { op: "insert" },
      previewDataUri?: string,
      skipHistory = false
    ) => {
      const shadow = shadowRef.current;
      if (!shadow) return;
      const pages = shadow.querySelectorAll<HTMLElement>("section.fig-page");
      const pageEl = pages[op.pageIndex] ?? pages[0];
      const actualPageIndex = pages[op.pageIndex] ? op.pageIndex : 0;
      if (!pageEl) return;
      ensurePageCanvas(pageEl, actualPageIndex);

      const finalOp: VisualElementOperationDto = {
        ...op,
        pageIndex: actualPageIndex,
        ...(op.elementKind === "vector" && op.html ? { html: prepareEditableVector(op.html, op.instanceId, op.styleProps?.color) } : {}),
      };
      pendingOpsRef.current.set(finalOp.instanceId, finalOp);

      const g = finalOp.geometry ?? {
        x: 48,
        y: 140,
        width: 260,
        height: 60,
        zIndex: 30,
      };
      const kind = finalOp.elementKind || "textbox";
      const isText =
        kind === "textbox" || kind === "heading" || kind === "table" || kind === "component";

      const div = window.document.createElement("div");
      div.className = `fig-node user-inserted-element fig-${kind}`;
      div.setAttribute("data-user-element", "true");
      div.setAttribute("data-origin", "user");
      div.setAttribute("data-element-kind", kind);
      div.setAttribute("data-fig-node-id", `user:${finalOp.instanceId}`);
      div.setAttribute("data-instance-id", finalOp.instanceId);
      div.setAttribute("data-editable", isText ? "true" : "false");

      if (kind === "shape" || kind === "line") {
        div.style.cssText = `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;height:${g.height}px;z-index:${g.zIndex};`;
        if (finalOp.shapeProps) {
          div.innerHTML = buildClientShapeSvg(
            finalOp.shapeProps,
            g.width,
            g.height
          );
        }
      } else if (kind === "vector") {
        div.style.cssText = `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;height:${g.height}px;z-index:${g.zIndex};`;
        div.style.color = finalOp.styleProps?.color || "#161E24";
        div.innerHTML = finalOp.html || "";
      } else if (kind === "image" && previewDataUri) {
        div.style.cssText = `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;height:${g.height}px;z-index:${g.zIndex};`;
        const img = window.document.createElement("img");
        img.src = previewDataUri;
        img.alt = finalOp.alt || "Inserted image";
        img.style.cssText =
          "width:100%;height:100%;object-fit:contain;display:block;";
        div.appendChild(img);
      } else {
        div.style.cssText = `position:absolute;left:${g.x}px;top:${g.y}px;width:${g.width}px;min-height:${g.height}px;z-index:${g.zIndex};font-family:var(--font-body,Roboto,sans-serif);font-size:var(--body-size-pt,10pt);line-height:var(--line-height,1.4);color:var(--document-text,#111827);`;
        div.innerHTML = finalOp.html || "<p>Text</p>";
      }

      if (finalOp.appearanceCss) div.style.cssText += ";" + finalOp.appearanceCss;
      const appearance = finalOp.styleProps;
      if (appearance?.compactText) div.dataset.compactText = "true";
      if (appearance?.fontFamily) div.style.fontFamily = appearance.fontFamily;
      if (appearance?.fontSize) div.style.fontSize = appearance.fontSize + "px";
      if (appearance?.fontWeight) div.style.fontWeight = appearance.fontWeight;
      if (appearance?.lineHeight) div.style.lineHeight = String(appearance.lineHeight);
      if (appearance?.color) div.style.color = appearance.color;
      if (finalOp.html && !finalOp.shapeProps && !previewDataUri) {
        let html = finalOp.html;
        for (const [key, uri] of Object.entries(assetsRef.current ?? {})) html = html.split(`{{ASSET:${key}}}`).join(uri);
        div.innerHTML = html;
      }
      applyObjectGeometry(div, g);
      div.dataset.canvasObject = "true";
      if (finalOp.groupId) div.dataset.groupId = finalOp.groupId;
      div.setAttribute("data-representable", "true");
      div.setAttribute("data-locked", String(Boolean(finalOp.locked)));
      getObjectSurface(pageEl).appendChild(div);

      shadow
        .querySelectorAll('[data-selected-element="true"]')
        .forEach((n) => n.removeAttribute("data-selected-element"));
      div.setAttribute("data-selected-element", "true");
      setSelectedIds([finalOp.instanceId]);
      setSelectedCanvasObj({
        instanceId: finalOp.instanceId,
        pageIndex: actualPageIndex,
        elementKind: (finalOp.elementKind || kind) as SelectedCanvasObject["elementKind"],
        origin: "user",
        geometry: g,
        shapeProps: finalOp.shapeProps,
        styleProps: finalOp.styleProps,
        vector: readVectorProperties(div),
        alt: finalOp.alt,
        aspectRatio: g.width / Math.max(1, g.height),
        locked: false,
        flowBehavior: finalOp.flowBehavior ?? "fixed",
      });
      const legacyKind: SelectedUserElementState["elementKind"] =
        kind === "shape" || kind === "line" || kind === "image" ? kind : "textbox";
      setSelectedElement({
        instanceId: finalOp.instanceId,
        pageIndex: actualPageIndex,
        elementKind: legacyKind,
        geometry: g,
        alt: finalOp.alt,
        shapeProps: finalOp.shapeProps,
        aspectRatio: g.width / Math.max(1, g.height),
        origin: "user",
        locked: false,
        flowBehavior: finalOp.flowBehavior ?? "fixed",
      });
      attachResizeHandles(
        div,
        shadow,
        actualPageIndex,
        finalOp.instanceId,
        legacyKind
      );

      div.addEventListener("mousedown", (ev) => {
        if (ev.button !== 0 || activeEditorRef.current?.element === div) return;
        ev.stopPropagation();
        unmountActiveEditor();
        const compound = div.dataset.selectedElement === "true" && !ev.shiftKey;
        if (!compound && !ev.shiftKey) shadow.querySelectorAll("[data-selected-element]").forEach((node) => node.removeAttribute("data-selected-element"));
        const peers = [...pageEl.querySelectorAll<HTMLElement>('[data-representable="true"]')].filter((node) =>
          node === div || (div.dataset.groupId && node.dataset.groupId === div.dataset.groupId));
        const remove = ev.shiftKey && div.dataset.selectedElement === "true";
        for (const peer of peers) {
          if (remove) delete peer.dataset.selectedElement;
          else peer.dataset.selectedElement = "true";
        }
        setTargetPageIndex(actualPageIndex);
        setSelectedIds([...pageEl.querySelectorAll<HTMLElement>('[data-selected-element="true"]')].map((node) => node.dataset.instanceId!));
        const geometry = readObjectGeometry(div);
        const locked = div.dataset.locked === "true";
        setSelectedCanvasObj({ instanceId: finalOp.instanceId, pageIndex: actualPageIndex, elementKind: kind,
          geometry, locked, origin: "user", shapeProps: finalOp.shapeProps, styleProps: finalOp.styleProps,
          vector: readVectorProperties(div),
          aspectRatio: geometry.width / geometry.height, groupId: div.dataset.groupId,
          flowBehavior: div.dataset.flow === "flowing" ? "flowing" : "fixed" });
        setSelectedElement({ instanceId: finalOp.instanceId, pageIndex: actualPageIndex, elementKind: legacyKind,
          geometry, locked, origin: "user", shapeProps: finalOp.shapeProps, aspectRatio: geometry.width / geometry.height });
        attachResizeHandles(div, shadow, actualPageIndex, finalOp.instanceId, legacyKind);
        if (!ev.shiftKey && !locked) beginObjectDrag(div, pageEl, actualPageIndex, ev, compound, compound ? () => {
          shadow.querySelectorAll("[data-selected-element]").forEach((node) => node.removeAttribute("data-selected-element"));
          peers.forEach((node) => node.dataset.selectedElement = "true");
          setSelectedIds(peers.map((node) => node.dataset.instanceId!));
        } : undefined);
      });
      if (isText) div.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        if (div.dataset.locked !== "true") mountEditorOnElement(div, actualPageIndex,
          div.dataset.figNodeId!, finalOp.instanceId, shadow, { left: ev.clientX, top: ev.clientY });
      });

      if (!skipHistory) pushHistory({
        kind: "element_insert",
        pageIndex: actualPageIndex,
        instanceId: finalOp.instanceId,
        insertOp: finalOp as VisualElementOperationDto & { op: "insert" },
        previewDataUri,
      });
      div.scrollIntoView({ behavior: "smooth", block: "center" });
      measureOverflows(shadow);
      setStats(computeDocumentStats(shadow));
      scheduleAutosave();
    },
    [attachResizeHandles, beginObjectDrag, ensurePageCanvas, measureOverflows, mountEditorOnElement, pushHistory, scheduleAutosave]
  );

  const makeUserInstanceId = () =>
    `usr_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

  const handleInsertTextBox = () => {
    const instanceId = makeUserInstanceId();
    queueAndMountUserElement({
      op: "insert",
      pageIndex: targetPageIndex,
      instanceId,
      elementKind: "textbox",
      geometry: { x: 48, y: 180, width: 280, height: 54, zIndex: 35 },
      html: "<p>New text box</p>",
      text: "New text box",
    });
  };

  const handleInsertHeadingBlock = (
    variant: "heading" | "subheading" | "paragraph" | "quotation"
  ) => {
    const instanceId = makeUserInstanceId();
    const htmlMap = {
      heading: "<h2>Section Heading</h2>",
      subheading: "<h3>Subheading</h3>",
      paragraph: "<p>Insert paragraph content here.</p>",
      quotation: "<blockquote>Key client quotation or callout.</blockquote>",
    };
    const textMap = {
      heading: "Section Heading",
      subheading: "Subheading",
      paragraph: "Insert paragraph content here.",
      quotation: "Key client quotation or callout.",
    };
    queueAndMountUserElement({
      op: "insert",
      pageIndex: targetPageIndex,
      instanceId,
      elementKind: "heading",
      geometry: {
        x: 48,
        y: 160,
        width: 495,
        height: variant === "paragraph" ? 56 : 40,
        zIndex: 35,
      },
      html: htmlMap[variant],
      text: textMap[variant],
    });
  };

  const handleInsertTable = (rows: number, cols: number) => {
    if (activeEditor && activeEditorRef.current) {
      activeEditor
        .chain()
        .focus()
        .insertTable({ rows, cols, withHeaderRow: true })
        .run();
      return;
    }
    const instanceId = makeUserInstanceId();
    const headerCells = Array.from(
      { length: cols },
      (_, c) => `<th><p>Column ${c + 1}</p></th>`
    ).join("");
    const bodyRows = Array.from({ length: Math.max(1, rows - 1) }, () => {
      const cells = Array.from(
        { length: cols },
        () => "<td><p></p></td>"
      ).join("");
      return `<tr>${cells}</tr>`;
    }).join("");
    const tableHtml = `<table><tbody><tr>${headerCells}</tr>${bodyRows}</tbody></table>`;
    queueAndMountUserElement({
      op: "insert",
      pageIndex: targetPageIndex,
      instanceId,
      elementKind: "table",
      geometry: {
        x: 48,
        y: 200,
        width: 495,
        height: Math.max(80, rows * 30),
        zIndex: 35,
      },
      html: tableHtml,
      text: "Table",
    });
  };

  const handleInsertImageFile = async (file: File) => {
    setUploadingImage(true);
    setError(null);
    try {
      const uploaded = await uploadVisualAssetApi(doc.id, file);
      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () =>
          resolve({
            w: img.naturalWidth || 240,
            h: img.naturalHeight || 160,
          });
        img.onerror = () => resolve({ w: 240, h: 160 });
        img.src = uploaded.dataUri;
      });
      const maxW = 300;
      const scale = dims.w > maxW ? maxW / dims.w : 1;
      const w = Math.max(48, Math.round(dims.w * scale));
      const h = Math.max(48, Math.round(dims.h * scale));
      const instanceId = makeUserInstanceId();
      queueAndMountUserElement(
        {
          op: "insert",
          pageIndex: targetPageIndex,
          instanceId,
          elementKind: "image",
          geometry: { x: 64, y: 180, width: w, height: h, zIndex: 35 },
          assetId: uploaded.assetId,
          alt: file.name.replace(/\.[^.]+$/, "") || "Inserted image",
        },
        uploaded.dataUri
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to upload image."
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleReplaceImageFile = async (instanceId: string, file: File) => {
    const el = shadowRef.current?.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(instanceId)}"]`);
    const selected = selectedCanvasObj?.instanceId === instanceId ? selectedCanvasObj : selectedElement;
    if (!el || !selected || el.dataset.locked === "true") return;
    const { pageIndex } = selected;
    const saved = meta.editablePages?.[pageIndex]?.elements?.find((item) => item.instanceId === instanceId);
    const existing = pendingOpsRef.current.get(instanceId);
    const styleProps = existing?.styleProps ?? saved?.styleProps;
    const beforeHtml = el.innerHTML;
    const beforeAssetId = existing?.assetId === undefined ? saved?.assetId ?? null : existing.assetId;
    setUploadingImage(true);
    setError(null);
    try {
      const uploaded = await uploadVisualAssetApi(doc.id, file);
      if (!el.isConnected) return;
      const img = el.querySelector("img") ?? document.createElement("img");
      img.src = uploaded.dataUri;
      if (!img.parentElement) {
        img.alt = file.name;
        img.style.cssText = "width:100%;height:100%;display:block";
        img.style.objectFit = styleProps?.imageFit ?? (styleProps?.frameMask ? "cover" : "contain");
        if (styleProps?.frameMask) img.style.clipPath = frameClips[styleProps.frameMask];
        el.replaceChildren(img);
      }
      const current = pendingOpsRef.current.get(instanceId);
      pendingOpsRef.current.set(instanceId, { ...current, op: current?.op === "insert" ? "insert" : "update",
        pageIndex, instanceId, assetId: uploaded.assetId, alt: img.alt });
      recordObjectBatch([{ kind: "element_update", pageIndex, instanceId, isUserElement: true,
        before: { imageHtml: beforeHtml, imageAssetId: beforeAssetId },
        after: { imageHtml: el.innerHTML, imageAssetId: uploaded.assetId } }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to replace image.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleInsertShape = (kind: VisualShapePropsDto["kind"]) => {
    const instanceId = makeUserInstanceId();
    const isHLine = kind === "h-line" || kind === "arrow";
    const isVLine = kind === "v-line";
    const width = isVLine ? 16 : isHLine ? 240 : 160;
    const height = isHLine ? 18 : isVLine ? 160 : 96;
    const shapeProps: VisualShapePropsDto = {
      kind,
      fillColor: isHLine || isVLine ? "transparent" : "#FFF0E1",
      strokeColor: "#FE695A",
      strokeWidth: 2,
      opacity: 1,
    };
    queueAndMountUserElement({
      op: "insert",
      pageIndex: targetPageIndex,
      instanceId,
      elementKind: isHLine || isVLine ? "line" : "shape",
      geometry: { x: 80, y: 200, width, height, zIndex: 32 },
      shapeProps,
    });
  };

  const handleUpdateSelectedElement = useCallback(
    (patch: {
      geometry?: Partial<VisualElementGeometryDto>;
      alt?: string;
      shapeProps?: Partial<VisualShapePropsDto>;
      locked?: boolean;
      flowBehavior?: "flowing" | "fixed";
    }) => {
      if (!selectedElement) return;
      const { instanceId, pageIndex } = selectedElement;
      const nextGeom: VisualElementGeometryDto = {
        ...selectedElement.geometry,
        ...patch.geometry,
      };
      const nextShapeProps = selectedElement.shapeProps
        ? { ...selectedElement.shapeProps, ...patch.shapeProps }
        : undefined;
      const nextAlt = patch.alt !== undefined ? patch.alt : selectedElement.alt;
      const nextLocked =
        patch.locked !== undefined ? patch.locked : selectedElement.locked;
      const nextFlow =
        patch.flowBehavior !== undefined
          ? patch.flowBehavior
          : selectedElement.flowBehavior;

      const shadow = shadowRef.current;
      const el = shadow?.querySelector<HTMLElement>(
        `[data-instance-id="${instanceId}"]`
      );
      if (el) {
        el.style.left = `${nextGeom.x}px`;
        el.style.top = `${nextGeom.y}px`;
        el.style.width = `${nextGeom.width}px`;
        if (
          selectedElement.elementKind === "shape" ||
          selectedElement.elementKind === "line" ||
          selectedElement.elementKind === "image"
        ) {
          el.style.height = `${nextGeom.height}px`;
        } else {
          el.style.minHeight = `${nextGeom.height}px`;
        }
        el.style.zIndex = `${nextGeom.zIndex}`;
        const rot = nextGeom.rotation ?? 0;
        el.style.transform = rot !== 0 ? `rotate(${rot}deg)` : "";
        if (nextLocked !== undefined) {
          el.setAttribute("data-locked", nextLocked ? "true" : "false");
          if (nextLocked) {
            el
              .querySelectorAll(".br-resize-handle")
              .forEach((h) => h.remove());
          } else if (shadow) {
            attachResizeHandles(
              el,
              shadow,
              pageIndex,
              instanceId,
              selectedElement.elementKind
            );
          }
        }
        if (nextFlow) {
          el.setAttribute("data-flow", nextFlow);
        }
        if (nextAlt !== undefined) {
          const img = el.querySelector("img");
          if (img) img.alt = nextAlt;
        }
        if (nextShapeProps) {
          el.innerHTML = buildClientShapeSvg(
            nextShapeProps,
            nextGeom.width,
            nextGeom.height
          );
          if (!nextLocked && shadow) {
            attachResizeHandles(
              el,
              shadow,
              pageIndex,
              instanceId,
              selectedElement.elementKind
            );
          }
        }
      }

      setSelectedElement({
        ...selectedElement,
        geometry: nextGeom,
        ...(nextAlt !== undefined ? { alt: nextAlt } : {}),
        ...(nextShapeProps ? { shapeProps: nextShapeProps } : {}),
        ...(nextLocked !== undefined ? { locked: nextLocked } : {}),
        ...(nextFlow ? { flowBehavior: nextFlow } : {}),
      });

      const existing = pendingOpsRef.current.get(instanceId);
      if (existing) {
        existing.geometry = nextGeom;
        if (nextAlt !== undefined) existing.alt = nextAlt;
        if (nextShapeProps) existing.shapeProps = nextShapeProps;
        if (nextLocked !== undefined) existing.locked = nextLocked;
        if (nextFlow) existing.flowBehavior = nextFlow;
        if (nextGeom.rotation !== undefined) existing.rotation = nextGeom.rotation;
      } else {
        pendingOpsRef.current.set(instanceId, {
          op: "update",
          pageIndex,
          instanceId,
          geometry: nextGeom,
          ...(nextAlt !== undefined ? { alt: nextAlt } : {}),
          ...(nextShapeProps ? { shapeProps: nextShapeProps } : {}),
          ...(nextLocked !== undefined ? { locked: nextLocked } : {}),
          ...(nextFlow ? { flowBehavior: nextFlow } : {}),
          ...(nextGeom.rotation !== undefined
            ? { rotation: nextGeom.rotation }
            : {}),
        });
      }
      pushHistory({
        kind: "element_update",
        pageIndex,
        instanceId,
        isUserElement: selectedElement.origin !== "template",
        before: {
          geometry: selectedElement.geometry,
          alt: selectedElement.alt,
          shapeProps: selectedElement.shapeProps,
          locked: selectedElement.locked,
          flowBehavior: selectedElement.flowBehavior,
        },
        after: {
          geometry: nextGeom,
          alt: nextAlt,
          shapeProps: nextShapeProps,
          locked: nextLocked,
          flowBehavior: nextFlow,
        },
      });
      if (shadow) measureOverflows(shadow);
      scheduleAutosave();
    },
    [attachResizeHandles, measureOverflows, pushHistory, scheduleAutosave, selectedElement]
  );

  const handleAlignSelectedElement = (
    alignment: "left" | "center" | "right" | "top" | "middle" | "bottom"
  ) => {
    if (!selectedCanvasObj || selectedCanvasObj.locked) return;
    const activePage = pageThumbnails[selectedCanvasObj.pageIndex];
    const pageW = activePage?.widthPx || 595;
    const pageH = activePage?.heightPx || 842;
    const { width, height } = selectedCanvasObj.geometry;
    if (alignment === "left") handleUpdateCanvasGeometry({ x: 0 });
    if (alignment === "center")
      handleUpdateCanvasGeometry({ x: Math.round((pageW - width) / 2) });
    if (alignment === "right")
      handleUpdateCanvasGeometry({ x: Math.max(0, Math.round(pageW - width)) });
    if (alignment === "top") handleUpdateCanvasGeometry({ y: 0 });
    if (alignment === "middle")
      handleUpdateCanvasGeometry({ y: Math.round((pageH - height) / 2) });
    if (alignment === "bottom")
      handleUpdateCanvasGeometry({ y: Math.max(0, Math.round(pageH - height)) });
  };

  const handleLayerAction = (action: "forward" | "backward" | "front" | "back") => {
    if (selectedCanvasObj) reorderLayer(selectedCanvasObj.instanceId, action);
  };

  const handlePageOperation = async (
    pageOp: VisualPageOperationDto,
    skipHistory = false
  ) => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    unmountActiveEditor();
    setSelectedElement(null);

    const prevPages = meta.editablePages;
    const prevBodyHtml = meta.snapshot?.renderedBodyHtml;
    const afterPageId = pageOp.op === "add" || pageOp.op === "duplicate";
    if (pageOp.op !== "update_page_meta") {
      setSelectedCanvasObj(null);
      setSelectedIds([]);
    }
    if (pendingEditsRef.current.size || pendingOpsRef.current.size) {
      if (!await persistDraft({ skipPdfRender: true })) return;
    }
    const opWithId: VisualPageOperationDto =
      (pageOp.op === "add" || pageOp.op === "duplicate") && !pageOp.newPageId
        ? {
            ...pageOp,
            newPageId: `pg_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`,
          }
        : pageOp;

    if (afterPageId) activePageAfterOperationRef.current = opWithId.newPageId;
    const ok = await persistDraft({
      skipPdfRender: true,
      pageOperations: [opWithId],
    });
    if (!ok && afterPageId) activePageAfterOperationRef.current = undefined;
    if (ok && !skipHistory && prevPages && prevBodyHtml) {
      const undoOp: VisualPageOperationDto =
        opWithId.op === "reorder"
          ? {
              op: "reorder",
              orderedPageIds: prevPages
                .map((p) => p.pageId)
                .filter((id): id is string => Boolean(id)),
            }
          : (opWithId.op === "add" || opWithId.op === "duplicate") &&
            opWithId.newPageId
          ? { op: "delete", targetPageId: opWithId.newPageId }
          : {
              op: "restore_state",
              restoredPages: prevPages,
              restoredBodyHtml: prevBodyHtml,
            };
      pushHistory({
        kind: "page_op",
        label: `Page ${opWithId.op}`,
        undoOp,
        redoOp: opWithId,
      });
    }
  };

  const handleSelectPageFromSidebar = (idx: number) => {
    setTargetPageIndex(idx);
    const pageEl = shadowRef.current?.querySelectorAll<HTMLElement>(
      "section.fig-page"
    )[idx];
    pageEl?.scrollIntoView({ block: "start" });
  };

  const handleReflowFlowingContent = async () => {
    const shadow = shadowRef.current;
    if (!shadow) return;
    unmountActiveEditor();
    if (typeof window.document.fonts !== "undefined") {
      await window.document.fonts.ready;
    }
    const pages = Array.from(
      shadow.querySelectorAll<HTMLElement>("section.fig-page")
    );
    const pageOps: VisualPageOperationDto[] = [];
    let reflowedCount = 0;
    let unsupportedMsg: string | null = null;

    for (let pIdx = 0; pIdx < pages.length; pIdx++) {
      const pageEl = pages[pIdx];
      const pageId =
        pageEl.getAttribute("data-page-id") ||
        meta.editablePages?.[pIdx]?.pageId;
      const pageName = pageEl.getAttribute("data-page-name") || "";
      const lower = pageName.toLowerCase();
      if (
        lower.includes("title") ||
        lower.includes("cover") ||
        lower.includes("table of contents") ||
        lower.includes("final")
      ) {
        continue;
      }
      const pageH =
        Number.parseFloat(pageEl.style.height || "0") ||
        pageEl.clientHeight ||
        842;
      const contentBottom = pageH - 50;

      const flowingEls = Array.from(
        pageEl.querySelectorAll<HTMLElement>(
          '[data-editable="true"]:not([data-fig-node-id="5:128"])'
        )
      ).filter((el) => {
        if (el.getAttribute("data-user-element") === "true") {
          return el.getAttribute("data-flow") === "flowing";
        }
        return el.getAttribute("data-flow") !== "fixed";
      });

      for (const el of flowingEls) {
        const topPx = Number.parseFloat(el.style.top || "0") || 0;
        const availableH = Math.max(80, contentBottom - topPx);
        if (el.scrollHeight <= availableH + 4) continue;

        const split = splitOverflowingElementHtml(el, availableH);
        if (split.unsupportedReason) {
          unsupportedMsg = split.unsupportedReason;
          continue;
        }
        if (!split.overflowHtml) continue;

        const nodeId = el.getAttribute("data-fig-node-id") || "";
        const instanceId = el.getAttribute("data-instance-id") || "";
        el.innerHTML = split.fitHtml;
        if (el.getAttribute("data-user-element") === "true") {
          pendingOpsRef.current.set(instanceId, {
            op: "update",
            pageIndex: pIdx,
            instanceId,
            html: split.fitHtml,
            text: el.textContent || "",
          });
        } else {
          pendingEditsRef.current.set(`${pIdx}:${instanceId}`, {
            pageIndex: pIdx,
            nodeId,
            instanceId,
            html: split.fitHtml,
            text: el.textContent || "",
          });
        }

        // Create a source-derived continuation page right after this page
        const newContPageId = `pg_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
        pageOps.push({
          op: "add",
          templateKind: "content",
          position: "after",
          targetPageId: pageId,
          newPageId: newContPageId,
          pageName: `${pageName || `Page ${pIdx + 1}`} (Cont.)`,
        });

        // Queue inserting the overflow content onto the newly created continuation page
        const contInstId = makeUserInstanceId();
        pendingOpsRef.current.set(contInstId, {
          op: "insert",
          pageIndex: pIdx + 1 + reflowedCount,
          instanceId: contInstId,
          elementKind: "textbox",
          geometry: { x: 48, y: 120, width: 499, height: 180, zIndex: 35 },
          html: split.overflowHtml,
          text: split.overflowHtml.replace(/<[^>]+>/g, " ").trim(),
          flowBehavior: "flowing",
        });
        reflowedCount += 1;
      }
    }

    if (unsupportedMsg) {
      setRibbonNotice(unsupportedMsg);
    }
    if (reflowedCount === 0 && !unsupportedMsg) {
      setRibbonNotice("All flowing regions currently fit within their pages.");
      return;
    }
    if (reflowedCount > 0) {
      const prevPages = meta.editablePages;
      const prevBodyHtml = meta.snapshot?.renderedBodyHtml;
      if (autosaveTimerRef.current) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const ok = await persistDraft({
        skipPdfRender: true,
        pageOperations: pageOps,
      });
      if (ok && prevPages && prevBodyHtml) {
        pushHistory({
          kind: "page_op",
          label: "Reflow Pages",
          undoOp: {
            op: "restore_state",
            restoredPages: prevPages,
            restoredBodyHtml: prevBodyHtml,
          },
          redoOp: pageOps[0],
        });
      }
      setRibbonNotice(
        `Reflowed overflowing content across ${reflowedCount} continuation page${reflowedCount > 1 ? "s" : ""}.`
      );
    }
  };

  // Document-wide Undo / Redo execution
  const applyHistoryEntry = useCallback(
    async function apply(entry: VisualHistoryEntry, direction: "undo" | "redo") {
      unmountActiveEditor();
      const shadow = shadowRef.current;

      if (entry.kind === "object_batch") {
        for (const item of direction === "undo" ? [...entry.entries].reverse() : entry.entries) await apply(item, direction);
        return;
      }

      if (entry.kind === "text") {
        const targetHtml =
          direction === "undo" ? entry.beforeHtml : entry.afterHtml;
        const targetText =
          direction === "undo" ? entry.beforeText : entry.afterText;
        const pageEl = shadow?.querySelectorAll<HTMLElement>(
          "section.fig-page"
        )[entry.pageIndex];
        const el = pageEl?.querySelector<HTMLElement>(
          `[data-instance-id="${entry.instanceId}"]`
        );
        if (el) {
          el.innerHTML = targetHtml;
          lastRegionSnapshotRef.current.set(entry.instanceId, {
            html: targetHtml,
            text: targetText,
          });
        }
        if (entry.isUserElement) {
          pendingOpsRef.current.set(entry.instanceId, {
            op: "update",
            pageIndex: entry.pageIndex,
            instanceId: entry.instanceId,
            html: targetHtml,
            text: targetText,
          });
        } else {
          pendingEditsRef.current.set(`${entry.pageIndex}:${entry.instanceId}`, {
            pageIndex: entry.pageIndex,
            nodeId: entry.nodeId,
            instanceId: entry.instanceId,
            html: targetHtml,
            text: targetText,
          });
        }
      } else if (entry.kind === "batch_text") {
        for (const d of entry.deltas) {
          const targetHtml = direction === "undo" ? d.beforeHtml : d.afterHtml;
          const targetText = direction === "undo" ? d.beforeText : d.afterText;
          const pageEl = shadow?.querySelectorAll<HTMLElement>(
            "section.fig-page"
          )[d.pageIndex];
          const el = pageEl?.querySelector<HTMLElement>(
            `[data-instance-id="${d.instanceId}"]`
          );
          if (el) {
            el.innerHTML = targetHtml;
            lastRegionSnapshotRef.current.set(d.instanceId, {
              html: targetHtml,
              text: targetText,
            });
          }
          if (d.isUserElement) {
            pendingOpsRef.current.set(d.instanceId, {
              op: "update",
              pageIndex: d.pageIndex,
              instanceId: d.instanceId,
              html: targetHtml,
              text: targetText,
            });
          } else {
            pendingEditsRef.current.set(`${d.pageIndex}:${d.instanceId}`, {
              pageIndex: d.pageIndex,
              nodeId: d.nodeId,
              instanceId: d.instanceId,
              html: targetHtml,
              text: targetText,
            });
          }
        }
      } else if (
        entry.kind === "element_insert" ||
        entry.kind === "element_delete"
      ) {
        const shouldRemove =
          (entry.kind === "element_insert" && direction === "undo") ||
          (entry.kind === "element_delete" && direction === "redo");
        const insertOp =
          entry.kind === "element_insert" ? entry.insertOp : entry.restoreOp;

        if (shouldRemove) {
          const el = shadow?.querySelector<HTMLElement>(
            `[data-instance-id="${entry.instanceId}"]`
          );
          el?.remove();
          setSelectedElement((cur) => cur?.instanceId === entry.instanceId ? null : cur);
          setSelectedCanvasObj((cur) => cur?.instanceId === entry.instanceId ? null : cur);
          setSelectedIds((ids) => ids.filter((id) => id !== entry.instanceId));
          pendingOpsRef.current.set(entry.instanceId, { op: "delete", pageIndex: entry.pageIndex, instanceId: entry.instanceId });
        } else if (shadow) {
          queueAndMountUserElement(insertOp, entry.previewDataUri, true);
        }
      } else if (entry.kind === "element_update") {
        const snap = direction === "undo" ? entry.before : entry.after;
        const el = shadow?.querySelector<HTMLElement>(
          `[data-instance-id="${entry.instanceId}"]`
        );
        if (el && snap.geometry) {
          commitGeometry(el, entry.pageIndex, readObjectGeometry(el), snap.geometry);
        }
        if (el && snap.groupId !== undefined) {
          if (snap.groupId) el.dataset.groupId = snap.groupId;
          else delete el.dataset.groupId;
        }
        if (el && snap.locked !== undefined) {
          el.setAttribute("data-locked", snap.locked ? "true" : "false");
          setSelectedCanvasObj((cur) => cur?.instanceId === entry.instanceId ? { ...cur, locked: snap.locked! } : cur);
          setSelectedElement((cur) => cur?.instanceId === entry.instanceId ? { ...cur, locked: snap.locked! } : cur);
          if (snap.locked) el.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((node) => node.remove());
        }
        if (el && snap.typeface) {
          const patch = snap.typeface;
          el.style.fontFamily = patch.fontFamily ?? "";
          el.style.fontWeight = patch.fontWeight ?? "";
          el.style.fontStyle = patch.fontStyle ?? "";
          el.style.setProperty("font-variation-settings", fontVariation(patch.fontAxes ?? {}));
          setSelectedCanvasObj((cur) => cur?.instanceId === entry.instanceId
            ? { ...cur, styleProps: { ...cur.styleProps, ...patch } } : cur);
        }
        if (el && snap.vectorHtml !== undefined) {
          el.innerHTML = snap.vectorHtml;
          setSelectedCanvasObj((cur) => cur?.instanceId === entry.instanceId ? { ...cur, vector: readVectorProperties(el) } : cur);
        }
        if (el && snap.imageHtml !== undefined) el.innerHTML = snap.imageHtml;
        if (el && snap.shapeProps && snap.geometry) {
          el.innerHTML = buildClientShapeSvg(
            snap.shapeProps,
            snap.geometry.width,
            snap.geometry.height
          );
        }
        pendingOpsRef.current.set(entry.instanceId, {
          ...pendingOpsRef.current.get(entry.instanceId),
          op: pendingOpsRef.current.get(entry.instanceId)?.op === "insert" ? "insert" : "update",
          pageIndex: entry.pageIndex,
          instanceId: entry.instanceId,
          ...(snap.geometry ? { geometry: snap.geometry } : {}),
          ...(snap.typeface ? { styleProps: { ...pendingOpsRef.current.get(entry.instanceId)?.styleProps, ...snap.typeface } } : {}),
          ...(snap.vectorHtml !== undefined ? { html: snap.vectorHtml } : {}),
          ...(snap.imageAssetId !== undefined ? { assetId: snap.imageAssetId } : {}),
          ...(snap.alt !== undefined ? { alt: snap.alt } : {}),
          ...(snap.shapeProps ? { shapeProps: snap.shapeProps } : {}),
          ...(snap.locked !== undefined ? { locked: snap.locked } : {}),
          ...(snap.groupId !== undefined ? { groupId: snap.groupId } : {}),
          ...(snap.flowBehavior ? { flowBehavior: snap.flowBehavior } : {}),
          ...(snap.geometry?.rotation !== undefined
            ? { rotation: snap.geometry.rotation }
            : {}),
        });
      } else if (entry.kind === "page_op") {
        const opToRun = direction === "undo" ? entry.undoOp : entry.redoOp;
        await persistDraft({ skipPdfRender: true, pageOperations: [opToRun] });
      }

      if (shadow) {
        measureOverflows(shadow);
        setStats(computeDocumentStats(shadow));
      }
      if (entry.kind !== "page_op") {
        scheduleAutosave();
      }
    },
    [
      commitGeometry,
      queueAndMountUserElement,
      measureOverflows,
      mountEditorOnElement,
      persistDraft,
      scheduleAutosave,
      selectedElement?.instanceId,
      unmountActiveEditor,
    ]
  );

  const handleUndo = useCallback(async () => {
    const stack = undoStackRef.current;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1];
    undoStackRef.current = stack.slice(0, -1);
    redoStackRef.current = pushBoundedHistory(redoStackRef.current, entry);
    setCanUndo(undoStackRef.current.length > 0);
    setCanRedo(true);
    await applyHistoryEntry(entry, "undo");
  }, [applyHistoryEntry]);

  const handleRedo = useCallback(async () => {
    const stack = redoStackRef.current;
    if (stack.length === 0) return;
    const entry = stack[stack.length - 1];
    redoStackRef.current = stack.slice(0, -1);
    undoStackRef.current = pushBoundedHistory(undoStackRef.current, entry);
    setCanUndo(true);
    setCanRedo(redoStackRef.current.length > 0);
    await applyHistoryEntry(entry, "redo");
  }, [applyHistoryEntry]);

  // Find & Replace handlers
  const runFindSearch = useCallback(
    (
      q: string,
      opts: { matchCase: boolean; wholeWord: boolean },
      nextIdx = 0
    ) => {
      const shadow = shadowRef.current;
      if (!shadow || !q) {
        clearFindHighlightsInShadow(shadow);
        setFindMatches([]);
        setActiveMatchIdx(0);
        return;
      }
      const initial = findAndHighlightMatches(shadow, q, opts, null);
      const boundedIdx =
        initial.length > 0
          ? ((nextIdx % initial.length) + initial.length) % initial.length
          : 0;
      const activeId = initial[boundedIdx]?.id ?? null;
      const highlighted = findAndHighlightMatches(shadow, q, opts, activeId);
      setFindMatches(highlighted);
      setActiveMatchIdx(boundedIdx);
      if (highlighted[boundedIdx]) {
        setTargetPageIndex(highlighted[boundedIdx].pageIndex);
        const activeMark = shadow.querySelector<HTMLElement>(
          'mark[data-find-active="true"]'
        );
        activeMark?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    },
    []
  );

  useEffect(() => {
    if (!findOpen) return;
    runFindSearch(findQuery, { matchCase, wholeWord }, 0);
  }, [findOpen, findQuery, matchCase, wholeWord, runFindSearch]);

  const handleReplaceCurrent = () => {
    const match = findMatches[activeMatchIdx];
    if (!match) return;
    unmountActiveEditor();
    const delta = replaceSingleMatchInShadow(
      shadowRef.current,
      match,
      replaceText
    );
    if (!delta) return;
    pushHistory({
      kind: "text",
      pageIndex: delta.pageIndex,
      nodeId: delta.nodeId,
      instanceId: delta.instanceId,
      isUserElement: delta.isUserElement,
      beforeHtml: delta.beforeHtml,
      beforeText: delta.beforeText,
      afterHtml: delta.afterHtml,
      afterText: delta.afterText,
      timestamp: Date.now(),
    });
    if (delta.isUserElement) {
      pendingOpsRef.current.set(delta.instanceId, {
        op: "update",
        pageIndex: delta.pageIndex,
        instanceId: delta.instanceId,
        html: delta.afterHtml,
        text: delta.afterText,
      });
    } else {
      pendingEditsRef.current.set(`${delta.pageIndex}:${delta.instanceId}`, {
        pageIndex: delta.pageIndex,
        nodeId: delta.nodeId,
        instanceId: delta.instanceId,
        html: delta.afterHtml,
        text: delta.afterText,
      });
    }
    setStats(computeDocumentStats(shadowRef.current));
    scheduleAutosave();
    runFindSearch(findQuery, { matchCase, wholeWord }, activeMatchIdx);
  };

  const handleReplaceAll = () => {
    if (!findQuery) return;
    unmountActiveEditor();
    const res = replaceAllMatchesInShadow(
      shadowRef.current,
      findQuery,
      replaceText,
      { matchCase, wholeWord }
    );
    if (res.count === 0) return;
    pushHistory({
      kind: "batch_text",
      label: `Replace All "${findQuery}"`,
      deltas: res.deltas,
    });
    for (const d of res.deltas) {
      if (d.isUserElement) {
        pendingOpsRef.current.set(d.instanceId, {
          op: "update",
          pageIndex: d.pageIndex,
          instanceId: d.instanceId,
          html: d.afterHtml,
          text: d.afterText,
        });
      } else {
        pendingEditsRef.current.set(`${d.pageIndex}:${d.instanceId}`, {
          pageIndex: d.pageIndex,
          nodeId: d.nodeId,
          instanceId: d.instanceId,
          html: d.afterHtml,
          text: d.afterText,
        });
      }
    }
    setRibbonNotice(`Replaced ${res.count} occurrence${res.count === 1 ? "" : "s"}.`);
    setStats(computeDocumentStats(shadowRef.current));
    scheduleAutosave();
    runFindSearch(findQuery, { matchCase, wholeWord }, 0);
  };

  const handleFitPage = useCallback(() => {
    const container = scrollContainerRef.current;
    const activePage = shadowRef.current?.querySelectorAll<HTMLElement>("section.fig-page")[targetPageIndex];
    const pageH = activePage?.offsetHeight || pageThumbnails[targetPageIndex]?.heightPx || 842;
    const pageW = activePage?.offsetWidth || pageThumbnails[targetPageIndex]?.widthPx || 595;
    const h = ((container?.clientHeight || 600) - 24) / pageH;
    const w = ((container?.clientWidth || 800) - 24) / pageW;
    setFitMode("page");
    setZoomPercent(Math.floor(Math.min(400, Math.max(10, 100 * Math.min(h, w)))));
  }, [pageThumbnails, targetPageIndex]);

  const handleFitWidth = useCallback(() => {
    const container = scrollContainerRef.current;
    const activePage = shadowRef.current?.querySelectorAll<HTMLElement>("section.fig-page")[targetPageIndex];
    const pageW = activePage?.offsetWidth || pageThumbnails[targetPageIndex]?.widthPx || 595;
    const availW = container?.clientWidth || 800;
    setFitMode("width");
    setZoomPercent(Math.floor(Math.min(400, Math.max(10, ((availW - 24) / pageW) * 100))));
  }, [pageThumbnails, targetPageIndex]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || mode !== "edit" || !fitMode) return;
    const recalc = () => {
      if (fitMode === "page") handleFitPage();
      else if (fitMode === "width") handleFitWidth();
    };
    recalc();
    const ro = new ResizeObserver(() => recalc());
    ro.observe(container);
    return () => ro.disconnect();
  }, [fitMode, handleFitPage, handleFitWidth, mode]);

  const handleToggleSpellcheck = () => {
    const next = !spellcheckEnabled;
    setSpellcheckEnabled(next);
    if (!next) setSpellPanelOpen(false);
    shadowRef.current
      ?.querySelectorAll('[data-editable="true"]')
      .forEach((el) => {
        el.setAttribute("spellcheck", next ? "true" : "false");
        el.setAttribute("lang", spellLanguage);
      });
    if (activeEditorRef.current) {
      const view = activeEditorRef.current.editor.view;
      view.dispatch(view.state.tr.setMeta(SPELLCHECK_REFRESH_META, true));
    }
    setSpellScanNonce((n) => n + 1);
  };

  const handleChangeSpellLanguage = (lang: SpellLanguage) => {
    setSpellLanguage(lang);
    saveSpellLanguage(lang);
    shadowRef.current
      ?.querySelectorAll('[data-editable="true"]')
      .forEach((el) => el.setAttribute("lang", lang));
    if (activeEditorRef.current) {
      const view = activeEditorRef.current.editor.view;
      view.dispatch(view.state.tr.setMeta(SPELLCHECK_REFRESH_META, true));
    }
    setSpellScanNonce((n) => n + 1);
  };

  // Document-wide Shadow DOM spellcheck overlay scanner & context menu
  useEffect(() => {
    const shadow = shadowRef.current;
    if (!shadow || mode !== "edit") return;

    const clearOverlays = () => {
      shadow.querySelectorAll(".br-spell-overlay").forEach((n) => n.remove());
    };

    if (!spellcheckEnabled) {
      clearOverlays();
      setSpellIssues([]);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      const pages = Array.from(shadow.querySelectorAll<HTMLElement>("section.fig-page"));
      const candidates: Array<{
        pageIdx: number;
        pageEl: HTMLElement;
        instanceId: string;
        regionEl: HTMLElement;
        node: Text;
        word: string;
        start: number;
        end: number;
        textOffset: number;
      }> = [];
      const uniqueWords = new Set<string>();

      pages.forEach((pageEl, pageIdx) => {
        const editables = Array.from(pageEl.querySelectorAll<HTMLElement>('[data-editable="true"]'));
        for (const regionEl of editables) {
          if (regionEl.getAttribute("data-fig-node-id") === "5:128") continue;
          const instanceId = regionEl.getAttribute("data-instance-id") || "";
          const walker = window.document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT);
          let runningOffset = 0;
          let tn: Text | null;
          while ((tn = walker.nextNode() as Text | null)) {
            const txt = tn.data || "";
            const tokens = extractCheckableWords(txt);
            for (const tok of tokens) {
              const absOffset = runningOffset + tok.start;
              const occKey = `${pageIdx}:${instanceId}:${tok.word.toLowerCase()}:${absOffset}`;
              if (ignoreOnceKeysRef.current.has(occKey)) continue;
              candidates.push({
                pageIdx,
                pageEl,
                instanceId,
                regionEl,
                node: tn,
                word: tok.word,
                start: tok.start,
                end: tok.end,
                textOffset: absOffset,
              });
              uniqueWords.add(tok.word);
            }
            runningOffset += txt.length;
          }
        }
      });

      if (uniqueWords.size === 0) {
        clearOverlays();
        setSpellIssues([]);
        return;
      }

      try {
        const misspelledMap = await spellcheckClient.checkWords(
          Array.from(uniqueWords),
          spellLanguage,
          customDictionary,
          ignoreAllWords
        );
        if (cancelled) return;

        clearOverlays();
        const scale = Math.max(0.1, prevZoomRef.current / 100);
        const overlaysByPage = new Map<HTMLElement, HTMLElement>();
        const nextIssues: SpellIssueItem[] = [];

        for (const c of candidates) {
          const suggestions = misspelledMap[c.word];
          if (!suggestions) continue;
          const issueId = `${c.pageIdx}:${c.instanceId}:${c.textOffset}:${c.word}`;
          nextIssues.push({
            id: issueId,
            pageIndex: c.pageIdx,
            pageNumber: c.pageIdx + 1,
            instanceId: c.instanceId,
            word: c.word,
            suggestions,
            textOffset: c.textOffset,
            length: c.end - c.start,
          });

          // Skip overlay underline on the currently active Tiptap region (handled by ProseMirror DecorationSet)
          if (c.regionEl.hasAttribute("data-active-region")) continue;

          try {
            const range = window.document.createRange();
            range.setStart(c.node, c.start);
            range.setEnd(c.node, c.end);
            const rects = Array.from(range.getClientRects());
            if (rects.length === 0) continue;
            const pageRect = c.pageEl.getBoundingClientRect();
            let overlay = overlaysByPage.get(c.pageEl);
            if (!overlay) {
              overlay = window.document.createElement("div");
              overlay.className = "br-spell-overlay";
              c.pageEl.appendChild(overlay);
              overlaysByPage.set(c.pageEl, overlay);
            }
            for (const r of rects) {
              if (r.width < 1 || r.height < 1) continue;
              const ul = window.document.createElement("span");
              ul.className = "br-spell-underline";
              ul.style.left = `${(r.left - pageRect.left) / scale}px`;
              ul.style.top = `${(r.bottom - pageRect.top) / scale - 2}px`;
              ul.style.width = `${r.width / scale}px`;
              ul.style.height = "2px";
              overlay.appendChild(ul);
            }
          } catch {
            // ignore detached text nodes
          }
        }
        setSpellIssues(nextIssues);
      } catch {
        // ignore transient worker errors
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    mode,
    shadowRenderKey,
    spellcheckEnabled,
    spellLanguage,
    customDictionary,
    ignoreAllWords,
    spellScanNonce,
  ]);

  // Context menu on misspelled words (both active Tiptap & non-active regions)
  useEffect(() => {
    const shadow = shadowRef.current;
    if (!shadow || mode !== "edit" || !spellcheckEnabled) return;

    const onContextMenu = async (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      // 1. Inside active Tiptap editor
      const spellSpan = target.closest<HTMLElement>(".br-spell-error");
      if (spellSpan && activeEditorRef.current) {
        e.preventDefault();
        e.stopPropagation();
        const word = spellSpan.getAttribute("data-spell-word") || spellSpan.textContent || "";
        const pmFrom = Number(spellSpan.getAttribute("data-spell-from") || "0");
        const pmTo = Number(spellSpan.getAttribute("data-spell-to") || "0");
        const map = await spellcheckClient.checkWords([word], spellLanguage, customDictionary, ignoreAllWords);
        setSpellContextMenu({
          x: e.clientX,
          y: e.clientY,
          fromActiveEditor: true,
          pmFrom,
          pmTo,
          issue: {
            id: `active:${word}:${pmFrom}`,
            pageIndex: activeEditorRef.current.pageIndex,
            pageNumber: activeEditorRef.current.pageIndex + 1,
            instanceId: activeEditorRef.current.instanceId,
            word,
            suggestions: map[word] || [],
            textOffset: pmFrom,
            length: Math.max(0, pmTo - pmFrom),
          },
        });
        return;
      }

      // 2. On non-active editable region: hit-test caret word at pointer
      const regionEl = target.closest<HTMLElement>('[data-editable="true"]');
      if (!regionEl) return;
      const docWithCaret = window.document as Document & {
        caretRangeFromPoint?: (x: number, y: number) => Range | null;
      };
      const caretRange = docWithCaret.caretRangeFromPoint?.(e.clientX, e.clientY);
      if (!caretRange || caretRange.startContainer.nodeType !== Node.TEXT_NODE) return;
      const tn = caretRange.startContainer as Text;
      const tokens = extractCheckableWords(tn.data || "");
      const hit = tokens.find((t) => caretRange.startOffset >= t.start && caretRange.startOffset <= t.end);
      if (!hit) return;
      const map = await spellcheckClient.checkWords([hit.word], spellLanguage, customDictionary, ignoreAllWords);
      if (!map[hit.word]) return;

      e.preventDefault();
      e.stopPropagation();
      const pageEl = regionEl.closest<HTMLElement>("section.fig-page");
      const pageIdx = Number(pageEl?.getAttribute("data-page-index") || "0") || 0;
      const instanceId = regionEl.getAttribute("data-instance-id") || "";
      const matchingIssue = spellIssues.find(
        (iss) => iss.pageIndex === pageIdx && iss.instanceId === instanceId && iss.word === hit.word
      );
      setSpellContextMenu({
        x: e.clientX,
        y: e.clientY,
        fromActiveEditor: false,
        issue: matchingIssue || {
          id: `${pageIdx}:${instanceId}:0:${hit.word}`,
          pageIndex: pageIdx,
          pageNumber: pageIdx + 1,
          instanceId,
          word: hit.word,
          suggestions: map[hit.word] || [],
          textOffset: 0,
          length: hit.word.length,
        },
      });
    };

    shadow.addEventListener("contextmenu", onContextMenu as unknown as EventListener);
    return () => {
      shadow.removeEventListener("contextmenu", onContextMenu as unknown as EventListener);
    };
  }, [mode, spellcheckEnabled, spellLanguage, customDictionary, ignoreAllWords, spellIssues]);

  const replaceTextInRegion = useCallback(
    (pageIndex: number, instanceId: string, textOffset: number, length: number, replacement: string, fromWord?: string) => {
      const shadow = shadowRef.current;
      if (!shadow) return;
      const pageEl = shadow.querySelectorAll<HTMLElement>("section.fig-page")[pageIndex];
      const regionEl = pageEl?.querySelector<HTMLElement>(
        `[data-instance-id="${CSS.escape(instanceId)}"]`
      );
      if (!regionEl) return;

      const beforeHtml = stripFindHighlightsFromHtml(regionEl.innerHTML);
      const beforeText = regionEl.innerText ?? regionEl.textContent ?? "";
      const walker = window.document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT);
      let running = 0;
      let replaced = false;
      let tn: Text | null;
      while ((tn = walker.nextNode() as Text | null)) {
        const len = tn.data.length;
        if (textOffset >= running && textOffset + length <= running + len) {
          const localStart = textOffset - running;
          tn.replaceData(localStart, length, replacement);
          replaced = true;
          break;
        }
        running += len;
      }
      if (!replaced && fromWord) {
        const w2 = window.document.createTreeWalker(regionEl, NodeFilter.SHOW_TEXT);
        let t2: Text | null;
        while ((t2 = w2.nextNode() as Text | null)) {
          const idx = t2.data.indexOf(fromWord);
          if (idx >= 0) {
            t2.replaceData(idx, fromWord.length, replacement);
            replaced = true;
            break;
          }
        }
      }
      if (!replaced) return;

      const afterHtml = stripFindHighlightsFromHtml(regionEl.innerHTML);
      const afterText = regionEl.innerText ?? regionEl.textContent ?? "";
      const isUserElem = regionEl.getAttribute("data-user-element") === "true";
      const nodeId = regionEl.getAttribute("data-fig-node-id") || "";

      undoStackRef.current = pushBoundedHistory(undoStackRef.current, {
        kind: "text",
        pageIndex,
        nodeId,
        instanceId,
        isUserElement: isUserElem,
        beforeHtml,
        beforeText,
        afterHtml,
        afterText,
        timestamp: Date.now(),
      });
      redoStackRef.current = [];
      setCanUndo(true);
      setCanRedo(false);
      lastRegionSnapshotRef.current.set(instanceId, { html: afterHtml, text: afterText });

      if (isUserElem) {
        const existing = pendingOpsRef.current.get(instanceId);
        if (existing) {
          existing.html = afterHtml;
          existing.text = afterText;
        } else {
          pendingOpsRef.current.set(instanceId, { op: "update", pageIndex, instanceId, html: afterHtml, text: afterText });
        }
      } else {
        pendingEditsRef.current.set(`${pageIndex}:${instanceId}`, {
          pageIndex,
          nodeId,
          instanceId,
          text: afterText,
          html: afterHtml,
        });
      }
      measureOverflows(shadow);
      scheduleAutosave();
      setSpellScanNonce((n) => n + 1);
    },
    [measureOverflows, scheduleAutosave]
  );

  const handleApplySpellSuggestion = (
    issue: SpellIssueItem,
    suggestion: string,
    modeReplace: "once" | "all",
    fromActiveEditor = false,
    pmFrom?: number,
    pmTo?: number
  ) => {
    setSpellContextMenu(null);
    if (modeReplace === "once") {
      if (fromActiveEditor && activeEditorRef.current && pmFrom !== undefined && pmTo !== undefined) {
        activeEditorRef.current.editor
          .chain()
          .focus()
          .insertContentAt({ from: pmFrom, to: pmTo }, suggestion)
          .run();
        return;
      }
      replaceTextInRegion(issue.pageIndex, issue.instanceId, issue.textOffset, issue.length, suggestion, issue.word);
      return;
    }

    // Replace All across document
    if (activeEditorRef.current) unmountActiveEditor();
    const matching = [...spellIssues]
      .filter((i) => i.word === issue.word)
      .sort((a, b) => b.textOffset - a.textOffset);
    for (const item of matching) {
      replaceTextInRegion(item.pageIndex, item.instanceId, item.textOffset, item.length, suggestion, item.word);
    }
  };

  const handleIgnoreSpellOnce = (issue: SpellIssueItem) => {
    setSpellContextMenu(null);
    ignoreOnceKeysRef.current.add(`${issue.pageIndex}:${issue.instanceId}:${issue.word.toLowerCase()}:${issue.textOffset}`);
    if (activeEditorRef.current) {
      const view = activeEditorRef.current.editor.view;
      view.dispatch(view.state.tr.setMeta(SPELLCHECK_REFRESH_META, true));
    }
    setSpellScanNonce((n) => n + 1);
  };

  const handleIgnoreSpellAll = (word: string) => {
    setSpellContextMenu(null);
    setIgnoreAllWords((prev) => (prev.some((w) => w.toLowerCase() === word.toLowerCase()) ? prev : [...prev, word]));
    if (activeEditorRef.current) {
      const view = activeEditorRef.current.editor.view;
      view.dispatch(view.state.tr.setMeta(SPELLCHECK_REFRESH_META, true));
    }
  };

  const handleAddSpellToDictionary = (word: string) => {
    setSpellContextMenu(null);
    const next = addWordToCustomDictionary(word);
    setCustomDictionary(next);
    if (activeEditorRef.current) {
      const view = activeEditorRef.current.editor.view;
      view.dispatch(view.state.tr.setMeta(SPELLCHECK_REFRESH_META, true));
    }
  };

  const handleJumpToSpellIssue = (issue: SpellIssueItem) => {
    const shadow = shadowRef.current;
    if (!shadow) return;
    setTargetPageIndex(issue.pageIndex);
    const pageEl = shadow.querySelectorAll<HTMLElement>("section.fig-page")[issue.pageIndex];
    pageEl?.scrollIntoView({ behavior: "smooth", block: "center" });
    const regionEl = pageEl?.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(issue.instanceId)}"]`);
    if (regionEl) {
      mountEditorOnElement(
        regionEl,
        issue.pageIndex,
        regionEl.getAttribute("data-fig-node-id") || "",
        issue.instanceId,
        shadow
      );
    }
  };

  // Global scoped keyboard shortcuts for Advanced PDF Editor (native visual mode)
  useEffect(() => {
    if (mode !== "edit") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      const activeEl = window.document.activeElement;
      const inFormInput =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT");

      if (mod && key === "s") {
        e.preventDefault();
        void handleManualSaveAndSync();
        return;
      }
      if (mod && key === "f") {
        e.preventDefault();
        setFindOpen(true);
        setShowReplace(false);
        return;
      }
      if (mod && key === "h") {
        e.preventDefault();
        setFindOpen(true);
        setShowReplace(true);
        return;
      }
      if (mod && key === "z" && !e.shiftKey) {
        if (inFormInput) return;
        e.preventDefault();
        void handleUndo();
        return;
      }
      if ((mod && key === "z" && e.shiftKey) || (mod && key === "y")) {
        if (inFormInput) return;
        e.preventDefault();
        void handleRedo();
        return;
      }
      if (e.key === "Escape") {
        if (findOpen) {
          setFindOpen(false);
          clearFindHighlightsInShadow(shadowRef.current);
          return;
        }
        if (focusMode) {
          setFocusMode(false);
          return;
        }
        if (activeEditorRef.current) {
          unmountActiveEditor();
          return;
        }
        shadowRef.current
          ?.querySelectorAll('[data-selected-element="true"]')
          .forEach((n) => n.removeAttribute("data-selected-element"));
        shadowRef.current
          ?.querySelectorAll(".br-resize-handle, .br-rotate-handle")
          .forEach((n) => n.remove());
        setSelectedIds([]);
        setSelectedCanvasObj(null);
        setSelectedElement(null);
        return;
      }
      if (
        e.key === "Enter" &&
        !inFormInput &&
        !activeEditorRef.current &&
        selectedCanvasObj &&
        !selectedCanvasObj.locked
      ) {
        const el = shadowRef.current?.querySelector<HTMLElement>(
          `[data-instance-id="${selectedCanvasObj.instanceId}"]`
        );
        if (el && el.getAttribute("data-editable") === "true") {
          e.preventDefault();
          mountEditorOnElement(
            el,
            selectedCanvasObj.pageIndex,
            el.getAttribute("data-fig-node-id") || "",
            selectedCanvasObj.instanceId,
            shadowRef.current!
          );
          return;
        }
      }
      if (
        (e.key === "ArrowUp" ||
          e.key === "ArrowDown" ||
          e.key === "ArrowLeft" ||
          e.key === "ArrowRight") &&
        !inFormInput &&
        !activeEditorRef.current &&
        selectedIds.length > 0
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const shadow = shadowRef.current;
        if (!shadow) return;
        recordObjectBatch(selectedIds.flatMap((id) => {
          const el = shadow.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(id)}"]`);
          const page = el?.closest<HTMLElement>("section.fig-page");
          if (!el || !page || el.dataset.locked === "true") return [];
          const pageIndex = Array.from(shadow.querySelectorAll("section.fig-page")).indexOf(page);
          ensurePageCanvas(page, pageIndex);
          const before = readObjectGeometry(el);
          return [commitGeometry(el, pageIndex, before, { ...before, x: before.x + dx, y: before.y + dy })];
        }));
        return;
      }
      if (mod && !inFormInput && !activeEditorRef.current && ["c", "v", "d"].includes(key)) {
        if (key === "v" && clipboardOpsRef.current.length) {
          e.preventDefault();
          pasteObjects(clipboardOpsRef.current);
        } else if (selectedIds.length && key !== "v") {
          e.preventDefault();
          if (key === "c") clipboardOpsRef.current = selectedPageObjects().map(captureObject);
          else handleDuplicateSelected();
        }
        return;
      }
      if (
        (e.key === "Delete" || e.key === "Backspace") &&
        (selectedElement || selectedIds.length > 0) &&
        !inFormInput &&
        !activeEditorRef.current
      ) {
        e.preventDefault();
        handleDeleteSelectedIds();
      }
    };
    window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleDeleteSelectedElement = useCallback(() => {
    if (!selectedElement) return;
    const { instanceId, pageIndex } = selectedElement;
    if (activeEditorRef.current?.instanceId === instanceId) {
      unmountActiveEditor();
    }
    const shadow = shadowRef.current;
    const el = shadow?.querySelector<HTMLElement>(
      `[data-instance-id="${instanceId}"]`
    );
    const img = el?.querySelector("img");
    const restoreOp: VisualElementOperationDto & { op: "insert" } = {
      op: "insert",
      pageIndex,
      instanceId,
      elementKind: selectedElement.elementKind,
      geometry: selectedElement.geometry,
      html: el ? stripFindHighlightsFromHtml(el.innerHTML) : undefined,
      text: el?.textContent || undefined,
      alt: selectedElement.alt,
      shapeProps: selectedElement.shapeProps,
      locked: selectedElement.locked,
      flowBehavior: selectedElement.flowBehavior,
    };
    const previewUri = img?.src;
    el?.remove();
    setSelectedElement(null);

    pushHistory({
      kind: "element_delete",
      pageIndex,
      instanceId,
      restoreOp,
      previewDataUri: previewUri,
    });

    const existing = pendingOpsRef.current.get(instanceId);
    if (existing?.op === "insert") {
      pendingOpsRef.current.delete(instanceId);
    } else {
      pendingOpsRef.current.set(instanceId, {
        op: "delete",
        pageIndex,
        instanceId,
      });
    }
    if (shadow) {
      measureOverflows(shadow);
      setStats(computeDocumentStats(shadow));
    }
    scheduleAutosave();
  }, [measureOverflows, pushHistory, scheduleAutosave, selectedElement, unmountActiveEditor]);

  const loadPdfInViewer = useCallback(
    async (docId: string, docTitle: string) => {
      setPdfLoading(true);
      setPdfOpened(false);
      setError(null);
      try {
        const { buffer, pageCount: pc } = await fetchSavedVisualDocumentPdf(docId);
        setPageCount(pc);
        const registry = registryRef.current;
        if (!registry) return;
        const docMgr = registry
          .getPlugin<DocumentManagerPlugin>("document-manager")
          ?.provides();
        if (!docMgr) return;
        const openRes = await docMgr
          .openDocumentBuffer({
            buffer,
            name: `${docTitle}.pdf`,
            autoActivate: true,
          })
          .toPromise();
        if (openRes?.documentId) {
          docMgr.setActiveDocument(openRes.documentId);
        }
        setPdfOpened(true);
        const zoom = registry.getPlugin<ZoomPlugin>("zoom")?.provides();
        zoom?.requestZoom("fit-page" as never);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load saved visual document PDF."
        );
      } finally {
        setPdfLoading(false);
      }
    },
    []
  );

  const handleSwitchToPdf = async () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    unmountActiveEditor();
    if (
      pdfNeedsSync ||
      saveStatus !== "saved" ||
      pendingEditsRef.current.size > 0 ||
      pendingOpsRef.current.size > 0
    ) {
      const ok = await persistDraft({ skipPdfRender: false });
      if (!ok) return;
    }
    setMode("pdf");
    if (registryRef.current) {
      await loadPdfInViewer(doc.id, titleInputRef.current || doc.title);
    }
  };

  const handleManualSaveAndSync = async () => {
    if (autosaveTimerRef.current) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    flushActiveEditorToPending();
    const ok = await persistDraft({ skipPdfRender: false });
    if (ok && mode === "pdf" && registryRef.current) {
      await loadPdfInViewer(doc.id, titleInputRef.current || doc.title);
    }
  };

  const uploadedAssetsList = useMemo<UploadedAssetItem[]>(() => {
    const uris = meta.snapshot?.assetDataUris ?? {};
    return Object.entries(uris)
      .filter(([k]) => k.startsWith("visual_"))
      .map(([k, dataUri]) => ({
        assetId: k.replace(/^visual_/, ""),
        name: `Media ${k.slice(-6)}`,
        dataUri,
      }));
  }, [meta.snapshot?.assetDataUris]);

  const refreshLayersForPage = useCallback((pageIdx: number) => {
    const shadow = shadowRef.current;
    if (!shadow) return;
    const pages = shadow.querySelectorAll<HTMLElement>("section.fig-page");
    const pageEl = pages[pageIdx];
    if (!pageEl) return;
    const nextLayers: SidebarLayerItem[] = [];
    pageEl
      .querySelectorAll<HTMLElement>('[data-representable="true"]')
      .forEach((node) => {
        const id = node.getAttribute("data-instance-id") || "";
        const kind = node.getAttribute("data-element-kind") || "node";
        const origin = (
          node.getAttribute("data-origin") === "user" ? "user" : "template"
        ) as "user" | "template";
        const locked = node.getAttribute("data-locked") === "true";
        const zIndex = Number.parseInt(node.style.zIndex || "10", 10) || 10;
        const groupId = node.getAttribute("data-group-id");
        const rawTxt = (node.textContent || "").trim().slice(0, 28);
        nextLayers.push({
          instanceId: id,
          label: rawTxt || `${kind} (${id.slice(-6)})`,
          kind,
          origin,
          locked,
          zIndex,
          groupId,
        });
      });
    setLayersList(nextLayers.sort((a, b) => b.zIndex - a.zIndex));
  }, []);

  useEffect(() => {
    if (mode === "edit") refreshLayersForPage(targetPageIndex);
  }, [mode, targetPageIndex, shadowRenderKey, refreshLayersForPage]);

  const handleInsertTextPreset = (preset: TextPresetItem) => {
    const instanceId = makeUserInstanceId();
    queueAndMountUserElement({
      op: "insert",
      pageIndex: targetPageIndex,
      instanceId,
      elementKind: preset.elementKind,
      geometry: { x: 56, y: 140, width: preset.width, height: preset.height, zIndex: 40 },
      html: preset.html,
      styleProps: preset.styleProps,
    });
    refreshLayersForPage(targetPageIndex);
  };

  const handleInsertElementFromCatalog = (tpl: DesignElementTemplate) => {
    const zIndex = Math.max(0, ...[...shadowRef.current?.querySelectorAll<HTMLElement>("section.fig-page")[targetPageIndex]?.querySelectorAll<HTMLElement>("[data-representable]") ?? []]
      .map((el) => readObjectGeometry(el).zIndex));
    if (tpl.parts) {
      const groupId = `grp_${crypto.randomUUID()}`;
      const entries = tpl.parts.map((part, index): ElementInsertHistory => {
        const instanceId = makeUserInstanceId();
        const insertOp: ElementInsertHistory["insertOp"] = {
          op: "insert", instanceId, pageIndex: targetPageIndex, elementKind: part.kind, groupId,
          geometry: { x: 64 + part.x, y: 160 + part.y, width: part.width, height: part.height, zIndex: zIndex + index + 1 },
          html: part.html, styleProps: part.styleProps,
        };
        queueAndMountUserElement(insertOp, undefined, true);
        return { kind: "element_insert", pageIndex: targetPageIndex, instanceId, insertOp };
      });
      const ids = entries.map((entry) => entry.instanceId);
      shadowRef.current?.querySelectorAll<HTMLElement>(`[data-group-id="${groupId}"]`)
        .forEach((el) => el.dataset.selectedElement = "true");
      shadowRef.current?.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((node) => node.remove());
      setSelectedIds(ids);
      recordObjectBatch(entries);
    } else {
      queueAndMountUserElement({
        op: "insert", pageIndex: targetPageIndex, instanceId: makeUserInstanceId(), elementKind: tpl.elementKind,
        geometry: { x: 64, y: 160, width: tpl.width, height: tpl.height, zIndex: zIndex + 1 },
        shapeProps: tpl.shapeProps, styleProps: tpl.styleProps, html: tpl.html,
      });
    }
    refreshLayersForPage(targetPageIndex);
  };

  const handleInsertGraphicFromCatalog = (gfx: GraphicVectorItem) => {
    const instanceId = makeUserInstanceId();
    const viewBox = gfx.viewBox ?? "0 0 24 24";
    const svgHtml = prepareEditableVector(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${gfx.svgInner}</svg>`,
      instanceId, gfx.defaultColor, gfx.provenance
    );
    queueAndMountUserElement({
      op: "insert", pageIndex: targetPageIndex, instanceId, elementKind: "vector",
      geometry: { x: 80, y: 180, width: 56, height: 56, zIndex: 40 }, html: svgHtml,
    });
    refreshLayersForPage(targetPageIndex);
  };

  const handleInsertUploadedAsset = (assetId: string, name: string) => {
    const instanceId = makeUserInstanceId();
    const dataUri = meta.snapshot?.assetDataUris?.[`visual_${assetId}`];
    queueAndMountUserElement(
      {
        op: "insert",
        pageIndex: targetPageIndex,
        instanceId,
        elementKind: "image",
        geometry: { x: 72, y: 160, width: 220, height: 150, zIndex: 36 },
        assetId,
        alt: name,
      },
      dataUri
    );
    refreshLayersForPage(targetPageIndex);
  };

  const handleSelectLayer = (instanceId: string, additive: boolean) => {
    const shadow = shadowRef.current;
    if (!shadow) return;
    const el = shadow.querySelector<HTMLElement>(
      `[data-instance-id="${instanceId}"]`
    );
    if (!el) return;
    const page = el.closest<HTMLElement>("section.fig-page");
    if (page) ensurePageCanvas(page, targetPageIndex);
    const groupId = el.dataset.groupId;
    const peers = groupId && page
      ? [...page.querySelectorAll<HTMLElement>(`[data-group-id="${CSS.escape(groupId)}"]`)].map((node) => node.dataset.instanceId!)
      : [instanceId];
    const nextIds = additive
      ? selectedIds.includes(instanceId)
        ? selectedIds.filter((id) => !peers.includes(id))
        : [...new Set([...selectedIds, ...peers])]
      : peers;
    shadow
      .querySelectorAll('[data-selected-element="true"]')
      .forEach((n) => n.removeAttribute("data-selected-element"));
    nextIds.forEach((id) =>
      shadow
        .querySelector<HTMLElement>(`[data-instance-id="${id}"]`)
        ?.setAttribute("data-selected-element", "true")
    );
    setSelectedIds(nextIds);
    const w = Number.parseFloat(el.style.width || "0") || el.clientWidth || 200;
    const h =
      Number.parseFloat(el.style.height || el.style.minHeight || "0") ||
      el.clientHeight ||
      40;
    const x = Number.parseFloat(el.style.left || "0") || 0;
    const y = Number.parseFloat(el.style.top || "0") || 0;
    const zIndex = Number.parseInt(el.style.zIndex || "10", 10) || 10;
    const rotMatch = /rotate\((-?[\d.]+)deg\)/i.exec(el.style.transform || "");
    const rotation = rotMatch ? Number.parseFloat(rotMatch[1]) : 0;
    const kind = (el.getAttribute("data-element-kind") ||
      "textbox") as SelectedCanvasObject["elementKind"];
    const origin = (
      el.getAttribute("data-origin") === "user" ? "user" : "template"
    ) as "user" | "template";
    const locked = el.getAttribute("data-locked") === "true";
    setSelectedCanvasObj({
      instanceId,
      pageIndex: targetPageIndex,
      elementKind: kind,
      vector: readVectorProperties(el),
      styleProps: meta.editablePages?.[targetPageIndex]?.elements?.find((item) => item.instanceId === instanceId)?.styleProps,
      origin,
      geometry: { x, y, width: w, height: h, zIndex, rotation },
      locked,
      flowBehavior: el.getAttribute("data-flow") === "flowing" ? "flowing" : "fixed",
      groupId: el.getAttribute("data-group-id"),
    });
    attachResizeHandles(
      el,
      shadow,
      targetPageIndex,
      instanceId,
      kind === "shape" || kind === "line" || kind === "image" ? kind : "textbox"
    );
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const handleToggleLayerLock = (instanceId: string) => {
    const shadow = shadowRef.current;
    const el = shadow?.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(instanceId)}"]`);
    const page = el?.closest<HTMLElement>("section.fig-page");
    if (!shadow || !el || !page) return;
    const pageIndex = Array.from(shadow.querySelectorAll("section.fig-page")).indexOf(page);
    ensurePageCanvas(page, pageIndex);
    const before = el.dataset.locked === "true";
    const locked = !before;
    el.dataset.locked = String(locked);
    setSelectedCanvasObj((cur) => cur?.instanceId === instanceId ? { ...cur, locked } : cur);
    setSelectedElement((cur) => cur?.instanceId === instanceId ? { ...cur, locked } : cur);
    if (locked) el.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((node) => node.remove());
    else if (el.dataset.selectedElement === "true") attachResizeHandles(el, shadow, pageIndex, instanceId, "textbox");
    const current = pendingOpsRef.current.get(instanceId);
    pendingOpsRef.current.set(instanceId, { ...current, op: current?.op === "insert" ? "insert" : "update", pageIndex, instanceId, locked });
    recordObjectBatch([{ kind: "element_update", pageIndex, instanceId, isUserElement: el.dataset.origin === "user", before: { locked: before }, after: { locked } }]);
    refreshLayersForPage(pageIndex);
  };

  function reorderLayer(instanceId: string, action: "forward" | "backward" | "front" | "back") {
    const shadow = shadowRef.current;
    const object = shadow?.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(instanceId)}"]`);
    const page = object?.closest<HTMLElement>("section.fig-page");
    if (!shadow || !object || !page || object.dataset.locked === "true") return;
    const pageIndex = Array.from(shadow.querySelectorAll("section.fig-page")).indexOf(page);
    ensurePageCanvas(page, pageIndex);
    const objects = [...page.querySelectorAll<HTMLElement>('[data-representable="true"]')]
      .sort((a, b) => readObjectGeometry(a).zIndex - readObjectGeometry(b).zIndex);
    const from = objects.indexOf(object);
    const to = action === "front" ? objects.length - 1 : action === "back" ? 0
      : Math.max(0, Math.min(objects.length - 1, from + (action === "forward" ? 1 : -1)));
    if (to === from) return;
    objects.splice(from, 1);
    objects.splice(to, 0, object);
    const entries = objects.flatMap((el, index) => {
      const before = readObjectGeometry(el);
      return before.zIndex === index + 1 ? [] : [commitGeometry(el, pageIndex, before, { ...before, zIndex: index + 1 })];
    });
    recordObjectBatch(entries);
    refreshLayersForPage(pageIndex);
  }

  const handleMoveLayerZ = (instanceId: string, dir: "up" | "down") =>
    reorderLayer(instanceId, dir === "up" ? "forward" : "backward");

  const handleUpdateCanvasGeometry = (patch: Partial<VisualElementGeometryDto>) => {
    if (!selectedCanvasObj || selectedCanvasObj.locked) return;
    const { instanceId, pageIndex } = selectedCanvasObj;
    const el = shadowRef.current?.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(instanceId)}"]`);
    if (!el || el.dataset.locked === "true") return;
    const before = readObjectGeometry(el);
    recordObjectBatch([commitGeometry(el, pageIndex, before, {
      ...before, ...patch,
      width: Math.max(1, patch.width ?? before.width),
      height: Math.max(1, patch.height ?? before.height),
    })]);
  };

  const handleVectorChange = (change: VectorChange) => {
    const selected = selectedCanvasObj;
    if (!selected || selected.locked || selected.origin !== "user") return;
    const { pageIndex, instanceId } = selected;
    const el = shadowRef.current?.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(instanceId)}"]`);
    const svg = el?.querySelector<SVGSVGElement>("svg[data-native-vector]");
    if (!el || !svg) return;
    const before = svg.outerHTML;
    changeVector(svg, change, instanceId);
    const html = el.querySelector("svg")?.outerHTML;
    if (!html || html === before) return;
    const current = pendingOpsRef.current.get(instanceId);
    pendingOpsRef.current.set(instanceId, { ...current, op: current?.op === "insert" ? "insert" : "update", pageIndex, instanceId, html });
    setSelectedCanvasObj((cur) => cur?.instanceId === instanceId ? { ...cur, vector: readVectorProperties(el) } : cur);
    recordObjectBatch([{ kind: "element_update", pageIndex, instanceId, isUserElement: true,
      before: { vectorHtml: before }, after: { vectorHtml: html } }]);
  };

  const handleUpdateCanvasStyleProps = (patch: Partial<VisualElementStylePropsDto>) => {
    if (!selectedCanvasObj || selectedCanvasObj.locked) return;
    const nextStyle = { ...(selectedCanvasObj.styleProps ?? {}), ...patch };
    const shadow = shadowRef.current;
    const pageEl = shadow?.querySelectorAll<HTMLElement>("section.fig-page")[selectedCanvasObj.pageIndex];
    const el =
      pageEl?.querySelector<HTMLElement>(
        `[data-instance-id="${CSS.escape(selectedCanvasObj.instanceId)}"]`
      ) ??
      shadow?.querySelector<HTMLElement>(
        `[data-instance-id="${CSS.escape(selectedCanvasObj.instanceId)}"]`
      );
    const typefaceChanged = patch.fontFamily !== undefined || patch.fontWeight !== undefined ||
      patch.fontStyle !== undefined || patch.fontAxes !== undefined;
    const existingTypeface = selectedCanvasObj.styleProps;
    if (el) {
      if (patch.backgroundColor !== undefined)
        el.style.backgroundColor = patch.backgroundColor;
      if (patch.color !== undefined) {
        el.style.color = patch.color;
        if (el.matches("svg")) {
          for (const attribute of ["fill", "stroke"]) {
            el.querySelectorAll(`[${attribute}]:not([${attribute}="none"])`).forEach((part) => {
              part.setAttribute(attribute, "currentColor");
            });
          }
        }
      }
      if (patch.borderRadius !== undefined)
        el.style.borderRadius = `${patch.borderRadius}px`;
      if (patch.opacity !== undefined) el.style.opacity = `${patch.opacity}`;
      if (patch.padding !== undefined) el.style.padding = `${patch.padding}px`;
      if (patch.boxShadow !== undefined)
        el.style.boxShadow = patch.boxShadow || "none";
      if (patch.textShadow !== undefined)
        el.style.textShadow = patch.textShadow || "none";
      if (patch.textAlign !== undefined) el.style.textAlign = patch.textAlign;
      if (patch.fontFamily !== undefined)
        el.style.fontFamily = patch.fontFamily || "";
      if (patch.fontSize !== undefined)
        el.style.fontSize = `${patch.fontSize}px`;
      if (patch.fontWeight !== undefined) el.style.fontWeight = patch.fontWeight;
      if (patch.fontStyle !== undefined) el.style.fontStyle = patch.fontStyle;
      if (patch.fontAxes !== undefined) el.style.setProperty("font-variation-settings", fontVariation(patch.fontAxes));
      const img = el.querySelector("img");
      if (img) {
        if (nextStyle.imageFit) img.style.objectFit = nextStyle.imageFit;
        const b = nextStyle.brightness ?? 100;
        const c = nextStyle.contrast ?? 100;
        const s = nextStyle.saturation ?? 100;
        img.style.filter =
          b === 100 && c === 100 && s === 100
            ? ""
            : `brightness(${b}%) contrast(${c}%) saturate(${s}%)`;
        const cs = nextStyle.cropScale ?? 1;
        img.style.transform = cs > 1 ? `scale(${cs})` : "";
      }
    }
    setSelectedCanvasObj((cur) => (cur ? { ...cur, styleProps: nextStyle } : cur));
    const ex = pendingOpsRef.current.get(selectedCanvasObj.instanceId);
    if (ex) {
      ex.styleProps = nextStyle;
    } else {
      pendingOpsRef.current.set(selectedCanvasObj.instanceId, {
        op: "update",
        pageIndex: selectedCanvasObj.pageIndex,
        instanceId: selectedCanvasObj.instanceId,
        styleProps: nextStyle,
      });
    }
    if (typefaceChanged) {
      const typeface = (style: typeof nextStyle) => ({
        fontFamily: style.fontFamily ?? "", fontWeight: style.fontWeight ?? "",
        fontStyle: style.fontStyle, fontAxes: style.fontAxes ?? {},
      });
      recordObjectBatch([{ kind: "element_update", instanceId: selectedCanvasObj.instanceId,
        pageIndex: selectedCanvasObj.pageIndex, isUserElement: selectedCanvasObj.origin === "user",
        before: { typeface: typeface(existingTypeface ?? {}) }, after: { typeface: typeface(nextStyle) } }]);
      if (shadow) void window.document.fonts.ready.then(() => measureOverflows(shadow));
    }
    scheduleAutosave();
  };

  const selectedPageObjects = () => {
    const page = shadowRef.current?.querySelectorAll<HTMLElement>("section.fig-page")[targetPageIndex];
    if (!page) return [];
    ensurePageCanvas(page, targetPageIndex);
    return selectedIds
      .map((id) => page.querySelector<HTMLElement>(`[data-instance-id="${CSS.escape(id)}"]`))
      .filter((node): node is HTMLElement => Boolean(node && node.dataset.locked !== "true"));
  };

  const assignGroup = (groupId: string | null) => {
    const objects = selectedPageObjects().filter((object) => groupId || object.dataset.groupId);
    if (objects.length < (groupId ? 2 : 1)) return;
    if (objects.length > 1) shadowRef.current?.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((node) => node.remove());
    const entries = objects.map((object): ElementUpdateHistory => {
      const instanceId = object.dataset.instanceId!;
      const before = object.dataset.groupId ?? null;
      if (groupId) object.dataset.groupId = groupId;
      else delete object.dataset.groupId;
      const current = pendingOpsRef.current.get(instanceId);
      pendingOpsRef.current.set(instanceId, {
        ...current, op: current?.op === "insert" ? "insert" : "update",
        pageIndex: targetPageIndex, instanceId, groupId,
      });
      setSelectedCanvasObj((cur) => cur?.instanceId === instanceId ? { ...cur, groupId } : cur);
      return { kind: "element_update", instanceId, pageIndex: targetPageIndex,
        isUserElement: object.dataset.origin === "user", before: { groupId: before }, after: { groupId } };
    });
    recordObjectBatch(entries);
    refreshLayersForPage(targetPageIndex);
  };

  const handleGroupSelected = () => assignGroup(`grp_${crypto.randomUUID()}`);
  const handleUngroupSelected = () => assignGroup(null);

  const handleAlignMultiple = (alignment: "left" | "center" | "right" | "top" | "middle" | "bottom") => {
    const items = selectedPageObjects().map((el) => ({ el, before: readObjectGeometry(el) }));
    if (items.length < 2) return;
    const left = Math.min(...items.map(({ before }) => before.x));
    const right = Math.max(...items.map(({ before }) => before.x + before.width));
    const top = Math.min(...items.map(({ before }) => before.y));
    const bottom = Math.max(...items.map(({ before }) => before.y + before.height));
    recordObjectBatch(items.map(({ el, before }) => {
      const { width, height } = before;
      return commitGeometry(el, targetPageIndex, before, {
        ...before,
        x: alignment === "left" ? left : alignment === "right" ? right - width
          : alignment === "center" ? (left + right - width) / 2 : before.x,
        y: alignment === "top" ? top : alignment === "bottom" ? bottom - height
          : alignment === "middle" ? (top + bottom - height) / 2 : before.y,
      });
    }));
  };

  const handleDistributeMultiple = (axis: "horizontal" | "vertical") => {
    const coord = axis === "horizontal" ? "x" : "y";
    const extent = axis === "horizontal" ? "width" : "height";
    const items = selectedPageObjects().map((el) => ({ el, before: readObjectGeometry(el) }))
      .sort((a, b) => a.before[coord] - b.before[coord]);
    if (items.length < 3) return;
    const start = items[0].before[coord];
    const last = items[items.length - 1].before;
    const occupied = items.reduce((total, { before }) => total + before[extent], 0);
    const gap = (last[coord] + last[extent] - start - occupied) / (items.length - 1);
    let at = start;
    recordObjectBatch(items.map(({ el, before }) => {
      const entry = commitGeometry(el, targetPageIndex, before, { ...before, [coord]: at });
      at += before[extent] + gap;
      return entry;
    }));
  };

  const captureObject = (el: HTMLElement): VisualElementOperationDto & { op: "insert" } => {
    const instanceId = el.dataset.instanceId!;
    const existing = pendingOpsRef.current.get(instanceId);
    const persisted = meta.editablePages?.[targetPageIndex]?.elements?.find((item) => item.instanceId === instanceId);
    const clean = el.cloneNode(true) as HTMLElement;
    clean.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((node) => node.remove());
    const appearance = clean.style;
    for (const prop of ["position", "left", "top", "right", "bottom", "width", "height", "min-height", "z-index", "transform"]) appearance.removeProperty(prop);
    let html = clean.innerHTML;
    if (el.matches("img")) {
      clean.removeAttribute("style");
      clean.style.cssText = "width:100%;height:100%;object-fit:contain;display:block";
      html = clean.outerHTML;
    } else if (el.matches("svg")) {
      clean.removeAttribute("style");
      clean.setAttribute("width", "100%");
      clean.setAttribute("height", "100%");
      html = clean.outerHTML;
    }
    for (const [key, uri] of Object.entries(assetsRef.current ?? {})) html = html.split(uri).join(`{{ASSET:${key}}}`);
    return {
      op: "insert", pageIndex: targetPageIndex, instanceId,
      elementKind: (el.dataset.elementKind || "textbox") as VisualElementOperationDto["elementKind"],
      geometry: readObjectGeometry(el), html: stripFindHighlightsFromHtml(html),
      appearanceCss: el.matches("img, svg") ? "" : appearance.cssText,
      assetId: existing?.assetId === undefined ? persisted?.assetId : existing.assetId,
      shapeProps: existing?.shapeProps ?? persisted?.shapeProps,
      styleProps: existing?.styleProps ?? persisted?.styleProps,
      groupId: el.dataset.groupId ?? null,
    };
  };

  const pasteObjects = (objects: VisualElementOperationDto[]) => {
    const page = shadowRef.current?.querySelectorAll<HTMLElement>("section.fig-page")[targetPageIndex];
    if (!page) return;
    ensurePageCanvas(page, targetPageIndex);
    let zIndex = Math.max(0, ...[...page.querySelectorAll<HTMLElement>('[data-representable="true"]')].map((el) => readObjectGeometry(el).zIndex));
    for (const object of objects) {
      const geometry = object.geometry;
      if (!geometry) continue;
      queueAndMountUserElement({
        ...object, op: "insert", pageIndex: targetPageIndex, instanceId: makeUserInstanceId(),
        groupId: null, locked: false,
        geometry: { ...geometry, x: geometry.x + 16, y: geometry.y + 16, zIndex: ++zIndex },
      });
    }
    refreshLayersForPage(targetPageIndex);
  };

  const handleDuplicateSelected = () => {
    unmountActiveEditor();
    pasteObjects(selectedPageObjects().map(captureObject));
  };

  const handleDeleteSelectedIds = () => {
    unmountActiveEditor();
    const entries = selectedPageObjects().map((el): ElementDeleteHistory => {
      const restoreOp = captureObject(el);
      const { instanceId, pageIndex } = restoreOp;
      el.remove();
      pendingOpsRef.current.set(instanceId, { op: "delete", pageIndex, instanceId });
      return { kind: "element_delete", pageIndex, instanceId, restoreOp };
    });
    if (!entries.length) return;
    shadowRef.current?.querySelectorAll(".br-resize-handle, .br-rotate-handle").forEach((node) => node.remove());
    setSelectedIds([]);
    setSelectedCanvasObj(null);
    setSelectedElement(null);
    refreshLayersForPage(targetPageIndex);
    recordObjectBatch(entries);
  };

  return (
    <div
      data-testid={focusMode ? "visual-editor-focus-mode" : "visual-editor-workspace"}
      className={cn(
        "flex h-[calc(100dvh-7.25rem)] min-h-[520px] min-w-0 flex-1 flex-col overflow-hidden rounded-lg border-2 border-ink bg-cream shadow-card",
        focusMode && "editor-focus-mode"
      )}
    >
      <header className="editor-document-header" aria-label="Document controls">
      <div className="flex min-h-[46px] items-center justify-between gap-3 px-3 py-1">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {focusMode ? (
            <button
              type="button"
              data-testid="exit-focus-mode-btn"
              onClick={() => setFocusMode(false)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2/70 px-3 font-ui text-xs font-semibold text-ink transition-colors hover:bg-haldi"
            >
              <Minimize2 size={13} aria-hidden /> Exit Focus
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                void attemptGuardedNavigation(() => {
                  if (onBack) onBack();
                  else navigate("/app/pdf-editor");
                });
              }}
              aria-label="Back to Document Library"
              title="Back to Document Library"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-cream-2/70 px-3 font-ui text-xs font-semibold text-ink transition-colors hover:bg-haldi"
            >
              <ArrowLeft size={14} aria-hidden /> <span className="editor-header-library-label">Library</span>
            </button>
          )}

          <input
            type="text"
            aria-label="Document Title"
            autoComplete="off"
            name="document-title"
            title={titleInput}
            value={titleInput}
            onChange={(e) => {
              setTitleInput(e.target.value);
              titleInputRef.current = e.target.value;
              scheduleAutosave();
            }}
            className="h-8 min-w-0 max-w-[300px] flex-1 truncate rounded-md border border-transparent bg-transparent px-2 font-ui text-sm font-semibold text-ink transition-colors hover:border-ink/20 focus-visible:border-ink focus-visible:bg-cream-2/40"
          />

          <span
            data-testid="visual-save-status" role="status"
            className={cn(
              "editor-header-status inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 font-ui text-[11px] font-semibold",
              saveStatus === "saved"
                ? "border-ink/15 bg-cream-2/60 text-ink/75"
                : saveStatus === "conflict" || saveStatus === "failed"
                ? "border-kesari bg-[#FFD9C2] text-ink"
                : "border-ink/30 bg-haldi text-ink"
            )}
          >
            {saveStatus === "saved" && (
              <>
                <Check size={12} aria-hidden /> Saved
              </>
            )}
            {saveStatus === "unsaved" && "Unsaved"}
            {saveStatus === "saving" && "Saving…"}
            {saveStatus === "failed" && "Failed"}
            {saveStatus === "conflict" && "Conflict"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {mode === "edit" && (
            <div className="inline-flex shrink-0 items-center rounded-full border border-ink/25 bg-cream-2/60 p-0.5">
              <button
                type="button"
                title="Undo (Ctrl+Z)"
                aria-label="Undo"
                data-testid="visual-undo-btn"
                disabled={!canUndo}
                onClick={() => void handleUndo()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-haldi/60 disabled:opacity-35"
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                title="Redo (Ctrl+Shift+Z)"
                aria-label="Redo"
                data-testid="visual-redo-btn"
                disabled={!canRedo}
                onClick={() => void handleRedo()}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-haldi/60 disabled:opacity-35"
              >
                <Redo2 size={13} />
              </button>
            </div>
          )}

          <div className="editor-header-mode inline-flex items-center rounded-full border border-ink/25 bg-cream-2/60 p-0.5">
            <button
              type="button"
              aria-pressed={mode === "edit"}
              onClick={() => setMode("edit")}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 font-ui text-xs font-semibold transition-colors",
                mode === "edit"
                  ? "bg-ink text-cream"
                  : "text-ink/70 hover:text-ink"
              )}
            >
              <Edit3 size={11} /> Edit
            </button>
            <button
              type="button"
              aria-pressed={mode === "pdf"}
              onClick={() => void handleSwitchToPdf()}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 font-ui text-xs font-semibold transition-colors",
                mode === "pdf"
                  ? "bg-ink text-cream"
                  : "text-ink/70 hover:text-ink"
              )}
            >
              <Eye size={11} /> Preview
            </button>
          </div>

          <button
            type="button"
            data-testid="visual-save-btn"
            disabled={syncingPdf || saveStatus === "saving"}
            onClick={() => void handleManualSaveAndSync()}
            className="br-btn br-btn-ghost h-8 px-3.5 text-xs disabled:opacity-40"
          >
            {syncingPdf ? (
              <>
                <Loader2 size={12} className="animate-spin" /> Syncing…
              </>
            ) : (
              <>
                <Save size={12} /> Save
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="editor-export-btn"
            onClick={() => {
              void attemptGuardedNavigation(
                () =>
                  navigate(
                    `/app/exports?documentId=${encodeURIComponent(doc.id)}&projectId=${encodeURIComponent(doc.projectId)}`
                  ),
                { syncPdf: true }
              );
            }}
            className="br-btn br-btn-haldi h-8 px-3.5 text-xs"
            title="Save changes and open Export Centre"
          >
            <Download size={12} /> Export
          </button>

          <button
            type="button"
            ref={headerMoreRef}
            aria-label="Document actions and info"
            aria-expanded={headerMoreOpen}
            title="Document actions"
            onClick={() => setHeaderMoreOpen((v) => !v)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-ink bg-cream-2/70 text-ink transition-colors hover:bg-haldi"
          >
            <MoreHorizontal size={14} />
          </button>
        </div>

        {headerMoreOpen && (
          <VisualRibbonPopover anchorRef={headerMoreRef} onClose={() => setHeaderMoreOpen(false)} align="right" className="w-52">
            <div className="editor-header-mode-menu space-y-1 border-b border-ink/15 pb-1">
              <button type="button" aria-pressed={mode === "edit"} className="editor-menu-action" onClick={() => { setMode("edit"); setHeaderMoreOpen(false); }}>
                <Edit3 size={14} aria-hidden /> Edit
              </button>
              <button type="button" aria-pressed={mode === "pdf"} className="editor-menu-action" onClick={() => { setHeaderMoreOpen(false); void handleSwitchToPdf(); }}>
                <Eye size={14} aria-hidden /> Preview
              </button>
            </div>
            <button
              type="button"
              data-testid="open-visual-as-pdf-btn"
              onClick={() => {
                setHeaderMoreOpen(false);
                void attemptGuardedNavigation(
                  async () => {
                    const pdfDoc = await openNativeAsPdfApi(doc.id);
                    navigate(`/app/pdf-editor/${pdfDoc.id}`);
                  },
                  { syncPdf: true }
                );
              }}
              className="editor-menu-action"
            >
              <Download size={12} /> Open in PDF Editor
            </button>
            <button
              type="button"
              data-testid="editor-version-history-btn"
              onClick={() => {
                setHeaderMoreOpen(false);
                void attemptGuardedNavigation(() =>
                  navigate(`/app/documents/${doc.id}/versions`)
                );
              }}
              className="editor-menu-action"
            >
              <History size={12} /> Version History
            </button>
            <button
              type="button"
              data-testid="save-as-version-btn"
              onClick={() => {
                setHeaderMoreOpen(false);
                flushActiveEditorToPending();
                setVersionNameInput(
                  `v${doc.draft?.revisionCounter ?? 1} Snapshot`
                );
                setVersionDescInput("");
                setVersionModalOpen(true);
              }}
              className="editor-menu-action"
            >
              <GitBranch size={12} /> Save as Version
            </button>
          </VisualRibbonPopover>
        )}
      </div>
      </header>

      {mode === "edit" && (
        <div className="shrink-0 bg-cream">
          <VisualRibbonTabs value={ribbonTab} onChange={setRibbonTab} />

          {ribbonTab === "home" ? (
            <VisualHomeRibbon
              editor={activeEditor}
              onNotify={(msg) => setRibbonNotice(msg)}
            />
          ) : ribbonTab === "insert" ? (
            <VisualInsertRibbon
              pageCount={pageCount}
              targetPageIndex={targetPageIndex}
              onChangeTargetPage={setTargetPageIndex}
              activeEditor={activeEditor}
              selectedElement={selectedElement}
              uploadingImage={uploadingImage}
              onInsertTextBox={handleInsertTextBox}
              onInsertHeadingBlock={handleInsertHeadingBlock}
              onInsertTable={handleInsertTable}
              onInsertImageFile={(file) => void handleInsertImageFile(file)}
              onReplaceImageFile={(id, file) =>
                void handleReplaceImageFile(id, file)
              }
              onInsertShape={handleInsertShape}
              onUpdateSelectedElement={handleUpdateSelectedElement}
              onDeleteSelectedElement={handleDeleteSelectedElement}
              onNotify={(msg) => setRibbonNotice(msg)}
            />
          ) : ribbonTab === "layout" ? (
            <VisualLayoutRibbon
              activePageIndex={targetPageIndex}
              pageCount={pageCount}
              activePageId={pageThumbnails[targetPageIndex]?.pageId}
              activePageWidthPx={pageThumbnails[targetPageIndex]?.widthPx || 595}
              activePageHeightPx={pageThumbnails[targetPageIndex]?.heightPx || 842}
              blankPageBackground={meta.editablePages?.[targetPageIndex]?.blank
                ? meta.editablePages[targetPageIndex].backgroundColor || "#ffffff"
                : undefined}
              onUpdatePageBackground={(backgroundColor) => {
                const targetPageId = pageThumbnails[targetPageIndex]?.pageId;
                if (targetPageId) void handlePageOperation({ op: "update_page_meta", targetPageId, backgroundColor });
              }}
              activePageLayoutFixed={
                meta.editablePages?.[targetPageIndex]?.layoutFixed ?? true
              }
              activePageHasContent={
                pageThumbnails[targetPageIndex]?.hasSubstantialContent ?? false
              }
              selectedElement={selectedElement}
              onAddPage={(templateKind, position) => {
                const targetPageId =
                  pageThumbnails[targetPageIndex]?.pageId ||
                  meta.editablePages?.[targetPageIndex]?.pageId;
                void handlePageOperation({
                  op: "add",
                  templateKind,
                  position,
                  targetPageId,
                });
              }}
              onDuplicateActivePage={() => {
                const targetPageId =
                  pageThumbnails[targetPageIndex]?.pageId ||
                  meta.editablePages?.[targetPageIndex]?.pageId;
                if (targetPageId) {
                  void handlePageOperation({ op: "duplicate", targetPageId });
                }
              }}
              onDeleteActivePage={() => {
                const targetPageId =
                  pageThumbnails[targetPageIndex]?.pageId ||
                  meta.editablePages?.[targetPageIndex]?.pageId;
                if (targetPageId) {
                  void handlePageOperation({ op: "delete", targetPageId });
                }
              }}
              onUpdatePageDimensions={(widthPx, heightPx) => {
                const targetPageId =
                  pageThumbnails[targetPageIndex]?.pageId ||
                  meta.editablePages?.[targetPageIndex]?.pageId;
                if (targetPageId) {
                  void handlePageOperation({
                    op: "update_page_meta",
                    targetPageId,
                    widthPx,
                    heightPx,
                  });
                }
              }}
              onUpdateSelectedElement={handleUpdateSelectedElement}
              onAlignSelectedElement={handleAlignSelectedElement}
              onLayerAction={handleLayerAction}
              onReflowFlowingContent={() => void handleReflowFlowingContent()}
            />
          ) : ribbonTab === "review" ? (
            <VisualReviewRibbon
              stats={stats}
              pageCount={pageCount}
              spellcheckEnabled={spellcheckEnabled}
              spellLanguage={spellLanguage}
              spellIssueCount={spellIssues.length}
              spellPanelOpen={spellPanelOpen}
              onOpenFind={() => {
                setFindOpen(true);
                setShowReplace(false);
              }}
              onOpenReplace={() => {
                setFindOpen(true);
                setShowReplace(true);
              }}
              onToggleSpellcheck={handleToggleSpellcheck}
              onChangeSpellLanguage={handleChangeSpellLanguage}
              onToggleSpellPanel={() => setSpellPanelOpen((v) => !v)}
            />
          ) : (
            <VisualViewRibbon
              zoomPercent={zoomPercent}
              sidebarCollapsed={sidebarCollapsed}
              focusMode={focusMode}
              onChangeZoom={(z) => {
          setFitMode(null);
          setZoomPercent(z);
        }}
              onFitPage={handleFitPage}
              onFitWidth={handleFitWidth}
              onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
              onToggleFocusMode={() => setFocusMode((f) => !f)}
            />
          )}

          <VisualFindReplaceBar
            open={findOpen}
            showReplace={showReplace}
            query={findQuery}
            replaceText={replaceText}
            matchCase={matchCase}
            wholeWord={wholeWord}
            matchCount={findMatches.length}
            activeMatchIndex={activeMatchIdx}
            onChangeQuery={setFindQuery}
            onChangeReplaceText={setReplaceText}
            onToggleMatchCase={() => setMatchCase((v) => !v)}
            onToggleWholeWord={() => setWholeWord((v) => !v)}
            onPrevMatch={() =>
              runFindSearch(
                findQuery,
                { matchCase, wholeWord },
                activeMatchIdx - 1
              )
            }
            onNextMatch={() =>
              runFindSearch(
                findQuery,
                { matchCase, wholeWord },
                activeMatchIdx + 1
              )
            }
            onReplaceCurrent={handleReplaceCurrent}
            onReplaceAll={handleReplaceAll}
            onToggleShowReplace={() => setShowReplace((v) => !v)}
            onClose={() => {
              setFindOpen(false);
              clearFindHighlightsInShadow(shadowRef.current);
            }}
          />
        </div>
      )}

      {ribbonNotice && (
        <div className="rounded-lg border border-ink/25 bg-cream px-3 py-1.5 text-xs text-ink">
          {ribbonNotice}
        </div>
      )}

      {/* Overflow warning moved to VisualStatusBar */}

      {error && (
        <div
          data-testid="visual-editor-error-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-[#FFD9C2] px-3.5 py-2 text-xs font-bold text-ink"
        >
          <span>{error}</span>
          <div className="flex items-center gap-2">
            {(saveStatus === "failed" || saveStatus === "conflict") && (
              <button
                type="button"
                data-testid="visual-save-retry-btn"
                onClick={() => void handleManualSaveAndSync()}
                className="rounded-md border border-ink bg-cream px-2.5 py-1 font-ui text-xs font-medium text-ink hover:bg-haldi"
              >
                Retry Save
              </button>
            )}
            {saveStatus === "conflict" && (
              <button
                type="button"
                data-testid="visual-conflict-reload-btn"
                onClick={() => void handleReloadLatestRevision()}
                className="rounded border border-ink bg-haldi px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-ink hover:brightness-95"
              >
                Reload Latest Revision
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Document Workspace */}
      {mode === "edit" ? (
        <div className="flex flex-1 min-h-0 min-w-0 items-stretch overflow-hidden bg-cream">
          <CanvaLeftSidebar
            collapsed={sidebarCollapsed || focusMode}
            onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
            activeTab={sidebarTab}
            onChangeTab={setSidebarTab}
            themeCss={thumbCss}
            pages={pageThumbnails.map((p) => ({
              previewHtml: p.previewHtml,
              pageId: p.pageId,
              pageName: p.pageName,
              widthPx: p.widthPx,
              heightPx: p.heightPx,
              previewText: p.hasSubstantialContent ? "Active content" : "Cover / Empty",
              overflowCount: overflows.filter((o) => o.pageNumber === p.pageIndex + 1).length,
            }))}
            activePageIndex={targetPageIndex}
            onSelectPage={handleSelectPageFromSidebar}
            onAddPage={(templateKind) => {
              const targetPageId = pageThumbnails[targetPageIndex]?.pageId;
              void handlePageOperation({
                op: "add",
                templateKind,
                position: "after",
                targetPageId,
              });
            }}
            onDuplicatePage={(idx) => {
              const targetPageId = pageThumbnails[idx]?.pageId;
              if (targetPageId) {
                void handlePageOperation({ op: "duplicate", targetPageId });
              }
            }}
            onDeletePage={(idx) => {
              const targetPageId = pageThumbnails[idx]?.pageId;
              if (targetPageId) {
                void handlePageOperation({ op: "delete", targetPageId });
              }
            }}
            onMovePage={(idx, dir) => {
              const next = [...pageThumbnails];
              const swapIdx = idx + dir;
              if (swapIdx < 0 || swapIdx >= next.length) return;
              const tmp = next[idx];
              next[idx] = next[swapIdx];
              next[swapIdx] = tmp;
              void handlePageOperation({
                op: "reorder",
                orderedPageIds: next.map((p) => p.pageId),
              });
            }}
            onInsertTextPreset={handleInsertTextPreset}
            onInsertElement={handleInsertElementFromCatalog}
            onInsertGraphic={handleInsertGraphicFromCatalog}
            uploadedAssets={uploadedAssetsList}
            uploadingAsset={uploadingImage}
            onUploadFile={(file) => void handleInsertImageFile(file)}
            onInsertUploadedAsset={handleInsertUploadedAsset}
            layers={layersList}
            selectedIds={selectedIds}
            onSelectLayer={handleSelectLayer}
            onToggleLayerLock={handleToggleLayerLock}
            onMoveLayerZ={handleMoveLayerZ}
          />
          <div
            ref={scrollContainerRef}
            data-precision-surface="true"
            style={{ cursor: isPanning ? "grabbing" : spacePressed ? "grab" : undefined }}
            className="flex-1 min-h-0 min-w-0 overflow-auto bg-cream-2/65"
          >
            {surfaceError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
                <AlertTriangle size={28} className="text-kesari" />
                <p className="max-w-md font-ui text-sm font-semibold text-ink">
                  {surfaceError}
                </p>
                <button
                  type="button"
                  onClick={() => setMode("pdf")}
                  className="br-btn br-btn-haldi px-4 py-2 text-xs font-bold"
                >
                  <Eye size={14} /> Open PDF Preview
                </button>
              </div>
            ) : (
              <div
                ref={editHostRef}
                data-testid="visual-edit-surface"
                aria-label="Editable Document Pages"
              />
            )}
          </div>
          {!focusMode && (selectedCanvasObj || selectedIds.length > 1 || activeEditor) && (
          <CanvaPropertiesPanel
            selected={selectedCanvasObj}
            selectedCount={selectedIds.length}
            activeEditor={activeEditor}
            activePageName={pageThumbnails[targetPageIndex]?.pageName || `Page ${targetPageIndex + 1}`}
            activePageWidth={pageThumbnails[targetPageIndex]?.widthPx || 595}
            activePageHeight={pageThumbnails[targetPageIndex]?.heightPx || 842}
            aspectLocked={aspectLocked}
            collapsed={propsCollapsed}
            onToggleCollapsed={() => setPropsCollapsed((c) => !c)}
            onUpdateAlt={(alt) => handleUpdateSelectedElement({ alt })}
            onAlignToPage={handleAlignSelectedElement}
            onToggleAspectLocked={() => setAspectLocked((v) => !v)}
            onUpdateGeometry={handleUpdateCanvasGeometry}
            onUpdateStyleProps={handleUpdateCanvasStyleProps}
            onVectorChange={handleVectorChange}
            onUpdateShapeProps={(patch) => {
              if (!selectedCanvasObj?.shapeProps) return;
              const nextShape = { ...selectedCanvasObj.shapeProps, ...patch };
              setSelectedCanvasObj((cur) =>
                cur ? { ...cur, shapeProps: nextShape } : cur
              );
              handleUpdateSelectedElement({ shapeProps: nextShape });
            }}
            onLayerAction={handleLayerAction}
            onToggleLock={() => {
              if (selectedCanvasObj) handleToggleLayerLock(selectedCanvasObj.instanceId);
            }}
            onDuplicate={handleDuplicateSelected}
            onDelete={handleDeleteSelectedIds}
            onAlignSelected={handleAlignMultiple}
            onDistributeSelected={handleDistributeMultiple}
            onGroupSelected={handleGroupSelected}
            onUngroupSelected={handleUngroupSelected}
            onReplaceImageFile={(file) => {
              if (selectedCanvasObj) {
                void handleReplaceImageFile(selectedCanvasObj.instanceId, file);
              }
            }}
            onEnterTextEdit={() => {
              if (!selectedCanvasObj || !shadowRef.current) return;
              const el = shadowRef.current.querySelector<HTMLElement>(
                `[data-instance-id="${selectedCanvasObj.instanceId}"]`
              );
              if (el && el.getAttribute("data-editable") === "true") {
                mountEditorOnElement(
                  el,
                  selectedCanvasObj.pageIndex,
                  el.getAttribute("data-fig-node-id") || "",
                  selectedCanvasObj.instanceId,
                  shadowRef.current
                );
              }
            }}
          />
          )}
        </div>
      ) : (
        <div
          data-precision-surface="true"
          className="relative flex-1 min-h-0 min-w-0 overflow-hidden bg-cream-2"
        >
          {(pdfLoading || !pdfOpened) && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-cream/95 p-6 text-center">
              {error && !pdfLoading ? (
                <>
                  <AlertTriangle size={28} className="text-kesari" />
                  <p className="max-w-md font-ui text-xs font-semibold text-ink">
                    {error}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadPdfInViewer(doc.id, titleInputRef.current || doc.title)}
                    className="br-btn br-btn-haldi px-4 py-2 text-xs font-bold"
                  >
                    Retry PDF Preview
                  </button>
                </>
              ) : (
                <>
                  <Loader2 size={28} className="animate-spin text-ink" />
                  <p className="font-display text-xl uppercase text-ink">
                    Rendering Synchronized PDF...
                  </p>
                  <p className="font-ui text-xs text-ink/70">
                    Loading document pages for preview.
                  </p>
                </>
              )}
            </div>
          )}
          <PDFViewer
            config={{
              wasmUrl: "/pdfium.wasm",
              worker: false,
              fontFallback: null,
              fonts: { ui: null, signature: null },
              theme: { preference: "light" },
              tabBar: "never",
            }}
            style={{ width: "100%", height: "100%" }}
            onReady={(registry) => {
              registryRef.current = registry;
              void loadPdfInViewer(doc.id, doc.title);
            }}
          />
        </div>
      )}

      <VisualStatusBar
        currentPage={targetPageIndex + 1}
        totalPages={pageCount}
        stats={stats}
        zoomPercent={zoomPercent}
        overflows={overflows}
        onJumpToPage={(idx) => {
          setTargetPageIndex(idx);
          const pageEl = shadowRef.current?.querySelector(
            `.edit-page[data-page-index="${idx}"]`
          );
          pageEl?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        onChangeZoom={(z) => {
          setFitMode(null);
          setZoomPercent(Math.min(400, Math.max(10, Math.round(z))));
        }}
        onFitPage={handleFitPage}
        onFitWidth={handleFitWidth}
      />

      {spellPanelOpen && spellcheckEnabled && (
        <aside
          data-testid="spellcheck-review-panel"
          aria-label="Spelling Review Panel"
          className="fixed bottom-12 right-4 z-40 flex max-h-[380px] w-80 flex-col rounded-xl border-2 border-ink bg-cream shadow-card"
        >
          <div className="editor-panel-header">
            <span className="font-ui text-xs font-semibold text-ink">
              Spelling Check ({spellLanguage === "en-GB" ? "UK" : "US"}) · {spellIssues.length}
            </span>
            <button
              type="button"
              data-testid="spellcheck-panel-close"
              aria-label="Close spelling review panel"
              onClick={() => setSpellPanelOpen(false)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink/70 transition-colors hover:bg-ink/10 hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {spellIssues.length === 0 ? (
              <p className="py-4 text-center font-ui text-xs text-ink/60">
                No spelling issues found.
              </p>
            ) : (
              spellIssues.map((issue) => (
                <div
                  key={issue.id}
                  data-testid="spellcheck-issue-card"
                  className="space-y-1.5 rounded-md border border-ink/15 bg-cream-2/60 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleJumpToSpellIssue(issue)}
                      className="truncate text-left font-ui text-xs font-bold text-kesari underline"
                    >
                      {issue.word}
                    </button>
                    <span className="shrink-0 font-mono text-[10px] text-ink/65">
                      Pg {issue.pageNumber}
                    </span>
                  </div>
                  {issue.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {issue.suggestions.slice(0, 4).map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => handleApplySpellSuggestion(issue, sug, "once")}
                          className="rounded-md border border-ink/25 bg-cream px-2 py-0.5 font-ui text-[11px] font-semibold text-ink transition-colors hover:bg-haldi"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2 border-t border-ink/10 pt-1.5 font-ui text-[10px] font-semibold text-ink/75">
                    <button
                      type="button"
                      onClick={() => handleIgnoreSpellOnce(issue)}
                      className="hover:text-ink hover:underline"
                    >
                      Ignore once
                    </button>
                    <span className="text-ink/25">·</span>
                    <button
                      type="button"
                      onClick={() => handleIgnoreSpellAll(issue.word)}
                      className="hover:text-ink hover:underline"
                    >
                      Ignore all
                    </button>
                    <span className="text-ink/25">·</span>
                    <button
                      type="button"
                      onClick={() => handleAddSpellToDictionary(issue.word)}
                      className="hover:text-ink hover:underline"
                    >
                      Add to dictionary
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {spellContextMenu && (
        <div
          data-testid="spellcheck-context-menu"
          style={{
            left: Math.min(window.innerWidth - 220, spellContextMenu.x),
            top: Math.min(window.innerHeight - 280, spellContextMenu.y),
          }}
          className="fixed z-50 w-52 rounded-lg border-2 border-ink bg-cream p-1.5 shadow-card"
        >
          <div className="border-b border-ink/15 px-2 py-1 font-ui text-[10px] font-bold uppercase tracking-wide text-ink/60">
            Suggestions for &ldquo;{spellContextMenu.issue.word}&rdquo;
          </div>
          {spellContextMenu.issue.suggestions.length === 0 ? (
            <div className="px-2 py-1.5 text-xs text-ink/60">No suggestions</div>
          ) : (
            spellContextMenu.issue.suggestions.map((sug) => (
              <div key={sug} className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  data-testid={`spell-suggest-${sug}`}
                  onClick={() =>
                    handleApplySpellSuggestion(
                      spellContextMenu.issue,
                      sug,
                      "once",
                      spellContextMenu.fromActiveEditor,
                      spellContextMenu.pmFrom,
                      spellContextMenu.pmTo
                    )
                  }
                  className="flex-1 rounded px-2 py-1 text-left font-ui text-xs font-semibold text-ink hover:bg-haldi"
                >
                  {sug}
                </button>
                <button
                  type="button"
                  title="Replace all occurrences"
                  onClick={() =>
                    handleApplySpellSuggestion(spellContextMenu.issue, sug, "all")
                  }
                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-ink/70 hover:bg-haldi/60 hover:text-ink"
                >
                  All
                </button>
              </div>
            ))
          )}
          <div className="mt-1 border-t border-ink/15 pt-1">
            <button
              type="button"
              data-testid="spell-ignore-once"
              onClick={() => handleIgnoreSpellOnce(spellContextMenu.issue)}
              className="block w-full rounded px-2 py-1 text-left font-ui text-xs text-ink hover:bg-cream-2"
            >
              Ignore Once
            </button>
            <button
              type="button"
              data-testid="spell-ignore-all"
              onClick={() => handleIgnoreSpellAll(spellContextMenu.issue.word)}
              className="block w-full rounded px-2 py-1 text-left font-ui text-xs text-ink hover:bg-cream-2"
            >
              Ignore All
            </button>
            <button
              type="button"
              data-testid="spell-add-dictionary"
              onClick={() => handleAddSpellToDictionary(spellContextMenu.issue.word)}
              className="block w-full rounded px-2 py-1 text-left font-ui text-xs font-semibold text-ink hover:bg-cream-2"
            >
              Add to Dictionary
            </button>
            <button
              type="button"
              onClick={() => setSpellContextMenu(null)}
              className="block w-full rounded px-2 py-1 text-left font-ui text-[11px] text-ink/60 hover:bg-cream-2"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {versionModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          data-testid="save-version-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/70 p-4"
        >
          <div className="w-full max-w-md rounded-xl border-2 border-ink bg-cream p-5 shadow-card space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl uppercase text-ink">
                Save as Permanent Version
              </h3>
              <button
                type="button"
                onClick={() => setVersionModalOpen(false)}
                className="rounded border border-ink bg-white px-2 py-0.5 font-mono text-xs font-bold"
              >
                Close
              </button>
            </div>
            <p className="font-ui text-xs text-ink/75">
              Commits pending edits, synchronizes PDF, and creates an immutable
              snapshot in Version History.
            </p>
            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                VERSION NAME *
              </label>
              <input
                type="text"
                data-testid="save-version-name-input"
                value={versionNameInput}
                onChange={(e) => setVersionNameInput(e.target.value)}
                placeholder="e.g. Client Review Ready"
                className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
              />
            </div>
            <div>
              <label className="block font-mono text-[10px] font-bold uppercase text-ink/70 mb-1">
                DESCRIPTION / CHANGE NOTES (OPTIONAL)
              </label>
              <textarea
                rows={3}
                data-testid="save-version-desc-input"
                value={versionDescInput}
                onChange={(e) => setVersionDescInput(e.target.value)}
                placeholder="Summarize what changed in this version..."
                className="w-full rounded border-[1.5px] border-ink bg-white px-3 py-2 font-ui text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVersionModalOpen(false)}
                className="br-btn bg-white px-3 py-1.5 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="save-version-confirm-btn"
                disabled={savingVersion || !versionNameInput.trim()}
                onClick={async () => {
                  if (savingVersion || !versionNameInput.trim()) return;
                  setSavingVersion(true);
                  setError(null);
                  try {
                    unmountActiveEditor();
                    const savedOk = await persistDraft({ skipPdfRender: false });
                    if (!savedOk) {
                      setSavingVersion(false);
                      return;
                    }
                    const res = await createDocumentVersionApi(doc.id, {
                      versionName: versionNameInput.trim(),
                      versionDescription: versionDescInput.trim() || undefined,
                      expectedDraftRevision: revisionRef.current,
                    });
                    setDoc(res.document);
                    setVersionModalOpen(false);
                    setRibbonNotice(
                      `Saved permanent version v${res.version.versionNumber}: "${res.version.versionName || versionNameInput.trim()}".`
                    );
                  } catch (err) {
                    setError(
                      err instanceof Error ? err.message : "Failed to save version."
                    );
                  } finally {
                    setSavingVersion(false);
                  }
                }}
                className="br-btn br-btn-haldi px-4 py-1.5 text-xs font-bold disabled:opacity-50"
              >
                {savingVersion ? "Saving Version..." : "Create Permanent Version"}
              </button>
            </div>
          </div>
        </div>
      )}
      {navGuardModalOpen && (
        <div
          data-testid="unsaved-nav-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved Document Changes"
        >
          <div className="w-full max-w-md rounded-xl border-2 border-ink bg-cream p-5 shadow-card space-y-3">
            <h3 className="font-display text-2xl uppercase text-ink">
              {saveStatus === "conflict"
                ? "Draft Revision Conflict"
                : "Could Not Save Changes"}
            </h3>
            <p className="font-ui text-xs text-ink/85">
              {error ||
                "Your latest edits could not be persisted yet. Your local changes are still preserved in the editor."}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                data-testid="unsaved-nav-stay-btn"
                onClick={() => {
                  pendingNavProceedRef.current = null;
                  setNavGuardModalOpen(false);
                }}
                className="br-btn bg-white px-3 py-1.5 text-xs"
              >
                Stay in Editor
              </button>
              <button
                type="button"
                data-testid="unsaved-nav-discard-btn"
                onClick={() => {
                  const proceed = pendingNavProceedRef.current;
                  pendingNavProceedRef.current = null;
                  pendingEditsRef.current.clear();
                  pendingOpsRef.current.clear();
                  bypassUnsavedGuardRef.current = true;
                  setNavGuardModalOpen(false);
                  proceed?.();
                }}
                className="br-btn bg-[#FFD9C2] px-3 py-1.5 text-xs font-bold"
              >
                Discard Changes & Leave
              </button>
              <button
                type="button"
                data-testid="unsaved-nav-retry-btn"
                disabled={navRetrying}
                onClick={async () => {
                  const proceed = pendingNavProceedRef.current;
                  if (!proceed || navRetrying) return;
                  setNavRetrying(true);
                  flushActiveEditorToPending();
                  const ok = await persistDraft({ skipPdfRender: true });
                  setNavRetrying(false);
                  if (
                    ok &&
                    pendingEditsRef.current.size === 0 &&
                    pendingOpsRef.current.size === 0
                  ) {
                    pendingNavProceedRef.current = null;
                    bypassUnsavedGuardRef.current = true;
                    setNavGuardModalOpen(false);
                    proceed();
                  }
                }}
                className="br-btn br-btn-haldi px-3 py-1.5 text-xs font-bold disabled:opacity-50"
              >
                {navRetrying ? "Retrying..." : "Retry Save & Leave"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
