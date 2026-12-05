import React from "react";
import {
  Eraser,
  Hand,
  Highlighter,
  Image,
  MessageSquare,
  MousePointer,
  PenTool,
  Search,
  Shapes,
  Signature,
  StickyNote,
  Strikethrough,
  Type,
  Underline,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type PdfToolId =
  | "select"
  | "hand"
  | "text"
  | "highlight"
  | "underline"
  | "strikethrough"
  | "comment"
  | "sticky-note"
  | "draw"
  | "image"
  | "shape"
  | "signature"
  | "eraser"
  | "search";

const PDF_TOOLS: {
  id: PdfToolId;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { id: "select", label: "Select", icon: MousePointer },
  { id: "hand", label: "Hand / Pan", icon: Hand },
  { id: "text", label: "Text", icon: Type },
  { id: "highlight", label: "Highlight", icon: Highlighter },
  { id: "underline", label: "Underline", icon: Underline },
  { id: "strikethrough", label: "Strikethrough", icon: Strikethrough },
  { id: "comment", label: "Comment", icon: MessageSquare },
  { id: "sticky-note", label: "Sticky Note", icon: StickyNote },
  { id: "draw", label: "Draw", icon: PenTool },
  { id: "image", label: "Add Image", icon: Image },
  { id: "shape", label: "Add Shape", icon: Shapes },
  { id: "signature", label: "Signature", icon: Signature },
  { id: "eraser", label: "Eraser", icon: Eraser },
  { id: "search", label: "Search", icon: Search },
];

interface PDFToolbarProps {
  activeTool: PdfToolId;
  onSelectTool: (tool: PdfToolId) => void;
}

export const PDFToolbar: React.FC<PDFToolbarProps> = ({
  activeTool,
  onSelectTool,
}) => (
  <div
    role="toolbar"
    aria-label="PDF editing tools"
    className="mb-4 flex flex-wrap items-center gap-1.5 rounded-lg border-2 border-ink bg-cream-2 p-2.5 shadow-sticker"
  >
    {PDF_TOOLS.map((tool) => {
      const Icon = tool.icon;
      const isActive = activeTool === tool.id;
      return (
        <button
          key={tool.id}
          type="button"
          onClick={() => onSelectTool(tool.id)}
          aria-pressed={isActive}
          title={`${tool.label} (prototype tool)`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 font-ui text-[11px] font-bold transition-colors",
            isActive
              ? "border-ink bg-haldi text-ink shadow-sticker"
              : "border-ink/20 bg-cream text-ink/80 hover:border-ink hover:bg-white"
          )}
        >
          <Icon size={13} aria-hidden="true" />
          <span className="hidden sm:inline">{tool.label}</span>
        </button>
      );
    })}
  </div>
);
