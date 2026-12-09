import React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { Eye, House, LayoutTemplate, ListChecks, Plus } from "lucide-react";

/**
 * Shared BriefReady Ribbon Primitives
 *
 * Ensures all five editor ribbon tabs (Home, Insert, Layout, Review, View)
 * share an identical 44px single-row bar, 32px control height, 16px icon scale,
 * BriefReady cream/ink/haldi palette, and zero height shifts on tab switch.
 */

export type RibbonButtonVariant =
  | "default"
  | "active"
  | "inkActive"
  | "primary"
  | "danger";

const RIBBON_TABS = [
  { id: "home", label: "Home", Icon: House },
  { id: "insert", label: "Insert", Icon: Plus },
  { id: "layout", label: "Layout", Icon: LayoutTemplate },
  { id: "review", label: "Review", Icon: ListChecks },
  { id: "view", label: "View", Icon: Eye },
] as const;

type RibbonTab = (typeof RIBBON_TABS)[number]["id"];

export function VisualRibbonTabs({ value, onChange }: { value: RibbonTab; onChange: (value: RibbonTab) => void }) {
  return (
    <div role="group" aria-label="Editing tools" className="flex h-9 items-center gap-1.5 border-b border-ink/15 bg-cream px-3">
      {RIBBON_TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          data-testid={`ribbon-tab-${id}`}
          aria-pressed={value === id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onChange(id)}
          className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 font-ui text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jamun",
            value === id ? "border-ink bg-haldi text-ink shadow-[1.5px_1.5px_0_0_#231F20]" : "border-transparent text-ink/75 hover:border-ink/20 hover:bg-cream-2 hover:text-ink")}
        >
          <Icon size={14} aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

const VARIANT_CLASSES: Record<RibbonButtonVariant, string> = {
  default:
    "border-ink/20 bg-cream-2/60 text-ink hover:border-ink/45 hover:bg-haldi/35",
  active: "border-ink bg-haldi text-ink font-semibold",
  inkActive: "border-ink bg-ink text-cream font-semibold",
  primary:
    "border-ink bg-haldi text-ink font-semibold shadow-[2px_2px_0_0_#231F20] hover:bg-haldi/90",
  danger:
    "border-kesari/45 bg-[#FFD9C2]/55 text-ink hover:bg-[#FFD9C2] hover:border-kesari",
};

interface VisualRibbonBarProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export const VisualRibbonBar: React.FC<VisualRibbonBarProps> = ({
  children,
  className,
  ...rest
}) => (
  <div
    role="toolbar"
    className={cn(
      "flex h-11 shrink-0 items-center gap-2 overflow-x-auto overflow-y-hidden border-b border-ink/15 bg-cream px-3 select-none whitespace-nowrap",
      className
    )}
    {...rest}
  >
    {children}
  </div>
);

interface VisualRibbonGroupProps {
  label?: string;
  children: React.ReactNode;
  className?: string;
}

export const VisualRibbonGroup: React.FC<VisualRibbonGroupProps> = ({
  label,
  children,
  className,
}) => (
  <div
    className={cn(
      "flex shrink-0 items-center gap-1 pr-2 border-r border-ink/15 last:border-r-0 last:pr-0",
      className
    )}
  >
    {label && (
      <span className="mr-1 shrink-0 font-ui text-[10px] font-semibold uppercase tracking-wider text-ink/55">
        {label}
      </span>
    )}
    {children}
  </div>
);

interface VisualRibbonButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: RibbonButtonVariant;
  iconOnly?: boolean;
}

export const VisualRibbonButton = React.forwardRef<
  HTMLButtonElement,
  VisualRibbonButtonProps
>(
  (
    { variant = "default", iconOnly = false, className, type = "button", ...rest },
    ref
  ) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border font-ui text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-jamun disabled:pointer-events-none disabled:opacity-40",
        iconOnly ? "w-8 px-0" : "px-2.5",
        VARIANT_CLASSES[variant],
        className
      )}
      {...rest}
    />
  )
);
VisualRibbonButton.displayName = "VisualRibbonButton";

export const VisualRibbonSelect = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...rest }, ref) => (
  <select
    ref={ref}
    className={cn(
      "h-8 shrink-0 rounded-md border border-ink/20 bg-cream-2/60 px-2 font-ui text-xs font-medium text-ink transition-colors hover:border-ink/45 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-jamun disabled:pointer-events-none disabled:opacity-45",
      className
    )}
    {...rest}
  />
));
VisualRibbonSelect.displayName = "VisualRibbonSelect";

/**
 * Portal-rendered popover anchored under a trigger. Lives on document.body so
 * the ribbon's overflow-x-auto never clips it. Handles outside click, Escape
 * (restoring focus to the trigger) and viewport clamping.
 */
export const VisualRibbonPopover: React.FC<{
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  align?: "left" | "right";
  children: React.ReactNode;
  className?: string;
}> = ({ anchorRef, onClose, align = "left", children, className }) => {
  const popRef = React.useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number } | null>(null);

  React.useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect();
      const p = popRef.current?.getBoundingClientRect();
      if (!a) return;
      const w = p?.width ?? 200;
      let left = align === "right" ? a.right - w : a.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      const height = p?.height ?? 0;
      const top = a.bottom + height + 12 > window.innerHeight && a.top > height + 12
        ? a.top - height - 4
        : Math.max(8, Math.min(a.bottom + 4, window.innerHeight - height - 8));
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef, align]);

  React.useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || anchorRef.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        anchorRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [anchorRef, onClose]);

  return createPortal(
    <div
      ref={popRef}
      role="menu"
      data-ribbon-popover="true"
      style={{
        position: "fixed",
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        visibility: pos ? "visible" : "hidden",
      }}
      className={cn(
        "z-[100] max-h-[calc(100dvh-16px)] max-w-[calc(100vw-16px)] overflow-auto overscroll-contain rounded-lg border border-ink bg-cream p-2 shadow-sticker",
        className
      )}
    >
      {children}
    </div>,
    document.body
  );
};
