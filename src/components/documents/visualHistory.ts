import type {
  VisualElementGeometryDto,
  VisualElementOperationDto,
  VisualPageOperationDto,
  VisualShapePropsDto,
  VisualElementStylePropsDto,
} from "@/lib/documentsApi";
import type { ReplacedRegionDelta } from "@/components/documents/visualStatsAndSearch";

export const MAX_DOCUMENT_HISTORY = 60;

export interface ElementStateSnapshot {
  geometry?: VisualElementGeometryDto;
  typeface?: Pick<VisualElementStylePropsDto, "fontFamily" | "fontWeight" | "fontStyle" | "fontAxes">;
  alt?: string;
  shapeProps?: VisualShapePropsDto;
  locked?: boolean;
  groupId?: string | null;
  flowBehavior?: "flowing" | "fixed";
  html?: string;
  vectorHtml?: string;
  imageHtml?: string;
  imageAssetId?: string | null;
  text?: string;
}

export type ElementUpdateHistory = {
      kind: "element_update";
      pageIndex: number;
      instanceId: string;
      isUserElement: boolean;
      before: ElementStateSnapshot;
      after: ElementStateSnapshot;
    };
export type ElementDeleteHistory = {
      kind: "element_delete";
      pageIndex: number;
      instanceId: string;
      restoreOp: VisualElementOperationDto & { op: "insert" };
      previewDataUri?: string;
    };

export type ElementInsertHistory = {
      kind: "element_insert";
      pageIndex: number;
      instanceId: string;
      insertOp: VisualElementOperationDto & { op: "insert" };
      previewDataUri?: string;
    };

export type VisualHistoryEntry =
  | {
      kind: "text";
      pageIndex: number;
      nodeId: string;
      instanceId: string;
      isUserElement: boolean;
      beforeHtml: string;
      beforeText: string;
      afterHtml: string;
      afterText: string;
      timestamp: number;
    }
  | ElementInsertHistory
  | ElementDeleteHistory
  | ElementUpdateHistory
  | { kind: "object_batch"; entries: Array<ElementUpdateHistory | ElementDeleteHistory | ElementInsertHistory> }
  | {
      kind: "batch_text";
      label: string;
      deltas: ReplacedRegionDelta[];
    }
  | {
      kind: "page_op";
      label: string;
      undoOp: VisualPageOperationDto;
      redoOp: VisualPageOperationDto;
    };

export function pushBoundedHistory(
  stack: VisualHistoryEntry[],
  entry: VisualHistoryEntry
): VisualHistoryEntry[] {
  const next = [...stack, entry];
  if (next.length > MAX_DOCUMENT_HISTORY) {
    return next.slice(next.length - MAX_DOCUMENT_HISTORY);
  }
  return next;
}
