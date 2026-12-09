import { VisualRibbonButton } from "./VisualRibbonPrimitives";
import { FontPicker } from "./FontPicker";
import type { VectorChange, VectorProperties } from "./editableVector";
import React, { useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Group,
  Link2,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  Trash2,
  Ungroup,
  Unlock,
} from "lucide-react";
import type {
  VisualElementGeometryDto,
  VisualElementStylePropsDto,
  VisualShapePropsDto,
} from "@/lib/documentsApi";
import { cn } from "@/lib/utils";

export interface SelectedCanvasObject {
  instanceId: string;
  pageIndex: number;
  elementKind:
    | "textbox"
    | "heading"
    | "table"
    | "image"
    | "shape"
    | "line"
    | "vector"
    | "component"
    | "frame";
  origin: "template" | "user";
  geometry: VisualElementGeometryDto;
  shapeProps?: VisualShapePropsDto;
  styleProps?: VisualElementStylePropsDto;
  vector?: VectorProperties;
  alt?: string;
  aspectRatio?: number;
  locked: boolean;
  flowBehavior: "flowing" | "fixed";
  groupId?: string | null;
}

type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom";

interface CanvaPropertiesPanelProps {
  selected: SelectedCanvasObject | null;
  selectedCount: number;
  activeEditor?: Editor | null;
  activePageName: string;
  activePageWidth: number;
  activePageHeight: number;
  aspectLocked: boolean;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onToggleAspectLocked: () => void;
  onUpdateGeometry: (patch: Partial<VisualElementGeometryDto>) => void;
  onUpdateStyleProps: (patch: Partial<VisualElementStylePropsDto>) => void;
  onVectorChange: (change: VectorChange) => void;
  onUpdateShapeProps: (patch: Partial<VisualShapePropsDto>) => void;
  onUpdateAlt?: (alt: string) => void;
  onLayerAction: (action: "front" | "forward" | "backward" | "back") => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onAlignSelected: (mode: AlignMode) => void;
  onAlignToPage?: (mode: AlignMode) => void;
  onDistributeSelected: (axis: "horizontal" | "vertical") => void;
  onGroupSelected: () => void;
  onUngroupSelected: () => void;
  onReplaceImageFile: (file: File) => void;
  onEnterTextEdit?: () => void;
}

/* ---------- shared primitives (same tokens as the ribbon) ---------- */

const CONTROL =
  "h-8 rounded-md border border-ink/20 bg-cream-2/60 font-ui text-xs text-ink transition-colors hover:border-ink/45 focus-within:border-ink focus-visible:ring-2 focus-visible:ring-jamun disabled:opacity-45";

const PBtn = VisualRibbonButton;

const Section: React.FC<{
  id: string;
  title: string;
  open: boolean;
  onToggle: (id: string) => void;
  children: React.ReactNode;
}> = ({ id, title, open, onToggle, children }) => (
  <section data-testid={`props-section-${id}`} className="border-b border-ink/10">
    <button
      type="button"
      aria-expanded={open}
      onClick={() => onToggle(id)}
      className="flex h-9 w-full items-center gap-1.5 px-3 text-left font-ui text-xs font-semibold text-ink hover:bg-ink/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jamun"
    >
      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      {title}
    </button>
    {open && <div className="space-y-1.5 px-3 pb-2.5">{children}</div>}
  </section>
);

const NumField: React.FC<{
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  testId?: string;
}> = ({ label, value, onChange, min, max, disabled, testId }) => (
  <label className={cn(CONTROL, "flex items-center gap-1.5 px-2")}>
    <span className="w-5 shrink-0 font-mono text-[10px] text-ink/60">{label}</span>
    <input
      type="number"
      data-testid={testId}
      min={min}
      max={max}
      disabled={disabled}
      value={Number.isFinite(value) ? value : 0}
      onChange={(e) => {
        const n = Number(e.target.value);
        if (Number.isFinite(n)) onChange(n);
      }}
      className="w-full min-w-0 bg-transparent font-mono text-xs text-ink outline-none"
    />
  </label>
);

const ColorField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  testId?: string;
}> = ({ label, value, onChange, testId }) => (
  <label className={cn(CONTROL, "flex cursor-pointer items-center justify-between gap-1.5 px-2")}>
    <span className="text-[11px] text-ink/70">{label}</span>
    <input
      type="color"
      data-testid={testId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-5 w-7 cursor-pointer border-0 bg-transparent p-0"
    />
  </label>
);

const SelectField: React.FC<
  React.SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }
> = ({ className, children, ...rest }) => (
  <select className={cn(CONTROL, "w-full px-2", className)} {...rest}>
    {children}
  </select>
);

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Number(alpha.toFixed(2))})`;
}

interface ParsedShadow {
  dx: number;
  dy: number;
  blur: number;
  distance: number;
  angle: number;
  color: string;
  opacity: number;
}

function parseShadowCss(raw: string | undefined): ParsedShadow | null {
  if (!raw || raw === "none") return null;
  const m =
    /(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:\s+[\d.]+px)?\s+(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8})/i.exec(
      raw.trim()
    );
  if (!m) return null;
  const dx = Number.parseFloat(m[1]) || 0;
  const dy = Number.parseFloat(m[2]) || 0;
  const blur = Number.parseFloat(m[3]) || 0;
  const distance = Math.round(Math.hypot(dx, dy));
  const angle = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);
  let color = "#0F172A";
  let opacity = 0.25;
  const colRaw = m[4].trim();
  if (colRaw.startsWith("#")) {
    color = colRaw.slice(0, 7).toUpperCase();
    opacity = 1;
  } else {
    const rgb = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i.exec(colRaw);
    if (rgb) {
      const hex = [rgb[1], rgb[2], rgb[3]]
        .map((n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase();
      color = `#${hex}`;
      opacity = rgb[4] !== undefined ? Math.max(0.05, Math.min(1, Number(rgb[4]))) : 1;
    }
  }
  return { dx, dy, blur, distance, angle, color, opacity };
}

function formatShadowCss(p: { color: string; opacity: number; blur: number; distance: number; angle: number }): string {
  const rad = (p.angle * Math.PI) / 180;
  const dx = Math.round(p.distance * Math.cos(rad));
  const dy = Math.round(p.distance * Math.sin(rad));
  return `${dx}px ${dy}px ${Math.max(0, Math.round(p.blur))}px ${hexToRgba(p.color, p.opacity)}`;
}

const ShadowEditor: React.FC<{
  label: string;
  testIdPrefix: string;
  value: string | undefined;
  presets: Array<{ label: string; value: string }>;
  onChange: (next: string | undefined) => void;
}> = ({ label, testIdPrefix, value, presets, onChange }) => {
  const parsed = parseShadowCss(value);
  const presetMatch = presets.find((p) => p.value === (value || ""))?.value ?? (parsed ? "__custom__" : "");

  const updateParts = (patch: Partial<{ color: string; opacity: number; blur: number; distance: number; angle: number }>) => {
    const base = parsed ?? { color: "#0F172A", opacity: 0.35, blur: 6, distance: 3, angle: 90 };
    onChange(formatShadowCss({ ...base, ...patch }));
  };

  return (
    <div className="space-y-1.5 rounded-md border border-ink/15 bg-cream-2/50 p-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-ui text-[11px] font-semibold text-ink/75">{label}</span>
        <SelectField
          aria-label={label}
          data-testid={testIdPrefix}
          value={presetMatch}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "") onChange(undefined);
            else if (v !== "__custom__") onChange(v);
          }}
          className="w-32"
        >
          <option value="">None</option>
          {presets.map((p) => (
            <option key={p.label} value={p.value}>{p.label}</option>
          ))}
          {presetMatch === "__custom__" && <option value="__custom__">Custom</option>}
        </SelectField>
      </div>
      {parsed && (
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <ColorField
            label="Col"
            testId={`${testIdPrefix}-color`}
            value={parsed.color}
            onChange={(c) => updateParts({ color: c })}
          />
          <NumField
            label="Op%"
            testId={`${testIdPrefix}-opacity`}
            min={5}
            max={100}
            value={Math.round(parsed.opacity * 100)}
            onChange={(n) => updateParts({ opacity: Math.max(0.05, Math.min(1, n / 100)) })}
          />
          <NumField
            label="Blur"
            testId={`${testIdPrefix}-blur`}
            min={0}
            max={48}
            value={Math.round(parsed.blur)}
            onChange={(n) => updateParts({ blur: Math.max(0, n) })}
          />
          <NumField
            label="Dist"
            testId={`${testIdPrefix}-distance`}
            min={0}
            max={48}
            value={Math.round(parsed.distance)}
            onChange={(n) => updateParts({ distance: Math.max(0, n) })}
          />
          <NumField
            label="Ang"
            testId={`${testIdPrefix}-angle`}
            min={0}
            max={359}
            value={Math.round(parsed.angle)}
            onChange={(n) => updateParts({ angle: ((n % 360) + 360) % 360 })}
          />
        </div>
      )}
    </div>
  );
};

export const CanvaPropertiesPanel: React.FC<CanvaPropertiesPanelProps> = ({
  selected,
  selectedCount,
  activeEditor,
  aspectLocked,
  collapsed = false,
  onToggleCollapsed,
  onToggleAspectLocked,
  onUpdateGeometry,
  onUpdateStyleProps,
  onVectorChange,
  onUpdateShapeProps,
  onUpdateAlt,
  onLayerAction,
  onToggleLock,
  onDuplicate,
  onDelete,
  onAlignSelected,
  onAlignToPage,
  onDistributeSelected,
  onGroupSelected,
  onUngroupSelected,
  onReplaceImageFile,
  onEnterTextEdit,
}) => {
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const isOpen = (id: string) => !closed[id];
  const toggle = (id: string) => setClosed((s) => ({ ...s, [id]: !s[id] }));

  if (collapsed) {
    return (
      <aside
        data-testid="canva-properties-panel-collapsed"
        className="flex w-10 shrink-0 flex-col items-center border-l border-ink/20 bg-cream-2 py-2"
      >
        <button
          type="button"
          data-testid="properties-panel-toggle"
          aria-label="Expand properties panel"
          title="Expand properties panel"
          aria-expanded={false}
          onClick={onToggleCollapsed}
          className="flex h-8 w-8 items-center justify-center rounded-md text-ink/70 hover:bg-ink/10 hover:text-ink"
        >
          <PanelRightOpen size={16} />
        </button>
      </aside>
    );
  }

  const shell = (title: string, subtitle: string, actions: React.ReactNode, body: React.ReactNode) => (
    <aside
      data-testid="canva-properties-panel"
      aria-label="Properties"
      className="editor-properties-drawer flex min-h-0 min-w-0 shrink-0 flex-col border-l border-ink/20 bg-cream select-none"
    >
      <header className="editor-panel-header">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-ui text-sm font-semibold capitalize text-ink">{title}</h2>
          <p className="truncate font-ui text-[10px] text-ink/65">{subtitle}</p>
        </div>
        {actions}
        {onToggleCollapsed && (
          <button
            type="button"
            data-testid="properties-panel-toggle"
            aria-label="Collapse properties panel"
            title="Collapse properties panel"
            aria-expanded
            onClick={onToggleCollapsed}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink/70 hover:bg-ink/10 hover:text-ink"
          >
            <PanelRightClose size={14} />
          </button>
        )}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">{body}</div>
    </aside>
  );

  const alignGrid = (onAlign: (m: AlignMode) => void, testPrefix: string) => (
    <div className="grid grid-cols-3 gap-1">
      {(["left", "center", "right", "top", "middle", "bottom"] as const).map((m) => (
        <PBtn key={m} data-testid={`${testPrefix}-${m}`} onClick={() => onAlign(m)} className="capitalize">
          {m}
        </PBtn>
      ))}
    </div>
  );

  if (selectedCount > 1) {
    return shell(
      `${selectedCount} objects`,
      "Multiple selection",
      null,
      <>
        <Section id="arrange" title="Group" open={isOpen("arrange")} onToggle={toggle}>
          <div className="flex gap-1.5">
            <PBtn onClick={onGroupSelected} className="flex-1"><Group size={16} /> Group</PBtn>
            <PBtn onClick={onUngroupSelected} className="flex-1"><Ungroup size={16} /> Ungroup</PBtn>
          </div>
        </Section>
        <Section id="alignment" title="Alignment" open={isOpen("alignment")} onToggle={toggle}>
          {alignGrid(onAlignSelected, "props-align")}
          {selectedCount >= 3 && (
            <div className="flex gap-1.5 pt-1">
              <PBtn onClick={() => onDistributeSelected("horizontal")} className="flex-1">Distribute H</PBtn>
              <PBtn onClick={() => onDistributeSelected("vertical")} className="flex-1">Distribute V</PBtn>
            </div>
          )}
        </Section>
        <div className="flex gap-1.5 p-3">
          <PBtn onClick={onDuplicate} className="flex-1"><Copy size={16} /> Duplicate</PBtn>
          <PBtn variant="danger" onClick={onDelete} className="flex-1"><Trash2 size={16} /> Delete</PBtn>
        </div>
      </>
    );
  }

  if (!selected) return null;

  const g = selected.geometry;
  const sp = selected.styleProps ?? {};
  const kind = selected.elementKind;
  const isText = kind === "textbox" || kind === "heading" || kind === "component" || kind === "table";
  const isShape = kind === "shape" || kind === "line" || kind === "frame";
  const isImage = kind === "image";
  const locked = selected.locked;

  const setSize = (key: "width" | "height", n: number) => {
    if (aspectLocked && selected.aspectRatio) {
      if (key === "width") {
        onUpdateGeometry({ width: Math.max(16, n), height: Math.max(8, Math.round(n / selected.aspectRatio)) });
      } else {
        onUpdateGeometry({ height: Math.max(8, n), width: Math.max(16, Math.round(n * selected.aspectRatio)) });
      }
    } else {
      onUpdateGeometry({ [key]: n });
    }
  };

  const actions = (
    <div className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        data-testid="props-lock-btn"
        onClick={onToggleLock}
        title={locked ? "Unlock object" : "Lock object"}
        aria-label={locked ? "Unlock object" : "Lock object"}
        aria-pressed={locked}
        className="flex h-6 w-6 items-center justify-center rounded text-ink/75 hover:bg-ink/10"
      >
        {locked ? <Lock size={14} className="text-ink" /> : <Unlock size={14} />}
      </button>
      <button
        type="button"
        data-testid="props-duplicate-btn"
        onClick={onDuplicate}
        title="Duplicate (Ctrl+D)"
        aria-label="Duplicate"
        className="flex h-6 w-6 items-center justify-center rounded text-ink/75 hover:bg-ink/10"
      >
        <Copy size={14} />
      </button>
      <button
        type="button"
        data-testid="props-delete-btn"
        onClick={onDelete}
        disabled={locked}
        title={locked ? "Unlock before deleting" : "Delete"}
        aria-label="Delete"
        className="flex h-6 w-6 items-center justify-center rounded text-ink/75 hover:bg-kesari/25 disabled:opacity-40"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );

  return shell(
    kind,
    selected.origin === "template" ? "Template object" : "Inserted object",
    actions,
    <>
      {isText && onEnterTextEdit && !locked && (
        <div className="border-b border-ink/10 p-3">
          <PBtn variant="primary" onClick={onEnterTextEdit} className="w-full">
            Edit text
          </PBtn>
        </div>
      )}

      <Section id="transform" title="Transform" open={isOpen("transform")} onToggle={toggle}>
        <div className="grid grid-cols-2 gap-1.5">
          <NumField label="X" testId="props-x" value={Math.round(g.x)} disabled={locked} onChange={(n) => onUpdateGeometry({ x: n })} />
          <NumField label="Y" testId="props-y" value={Math.round(g.y)} disabled={locked} onChange={(n) => onUpdateGeometry({ y: n })} />
          <NumField label="W" testId="props-w" value={Math.round(g.width)} disabled={locked} onChange={(n) => setSize("width", n)} />
          <NumField label="H" testId="props-h" value={Math.round(g.height)} disabled={locked} onChange={(n) => setSize("height", n)} />
        </div>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <NumField label="Rot°" testId="props-rot" min={-180} max={180} value={Math.round(g.rotation ?? 0)} disabled={locked} onChange={(n) => onUpdateGeometry({ rotation: n })} />
          </div>
          {isImage && (
            <PBtn
              variant={aspectLocked ? "active" : "default"}
              onClick={onToggleAspectLocked}
              aria-pressed={aspectLocked}
              title={aspectLocked ? "Ratio locked" : "Free ratio"}
              data-testid="props-ratio-btn"
            >
              <Link2 size={16} /> Ratio
            </PBtn>
          )}
        </div>
      </Section>

      {kind === "vector" && selected.vector && (
        <Section id="vector" title="Graphic" open={isOpen("vector")} onToggle={toggle}>
          {selected.vector.source && <div className="mb-2 text-[10px] text-ink/65">
            <div>{selected.vector.source.id}</div>
            {/^https:\/\//.test(selected.vector.source.url) &&
              <a className="underline" href={selected.vector.source.url} target="_blank" rel="noreferrer">{selected.vector.source.author} · {selected.vector.source.license}</a>}
          </div>}
          <fieldset disabled={locked} className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              {selected.vector.channels.map((channel, index) => <ColorField key={channel.id}
                label={(channel.paint === "stop-color" ? "Gradient" : channel.paint === "fill" ? "Fill" : "Stroke") + " " + (index + 1)}
                testId={"props-vector-" + channel.id} value={channel.color}
                onChange={(color) => onVectorChange({ type: "paint", id: channel.id, color })} />)}
              <NumField label="Op%" testId="props-vector-opacity" min={0} max={100} value={Math.round(selected.vector.opacity * 100)}
                onChange={(value) => onVectorChange({ type: "opacity", value: value / 100 })} />
              {selected.vector.strokeWidth !== null && <NumField label="Wd" testId="props-vector-stroke-width"
                min={0.1} max={24} value={selected.vector.strokeWidth} onChange={(value) => onVectorChange({ type: "strokeWidth", value })} />}
            </div>
            {selected.vector.strokeWidth !== null && <SelectField aria-label="Line style" value={selected.vector.lineStyle}
              onChange={(event) => onVectorChange({ type: "lineStyle", value: event.target.value })}>
              {selected.vector.lineStyle === "original" && <option value="original">Source line style</option>}
              <option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option>
            </SelectField>}
            <div className="flex gap-1.5">
              <PBtn data-testid="props-flip-x" aria-pressed={selected.vector.flipX} onClick={() => onVectorChange({ type: "flipX" })}>Flip horizontal</PBtn>
              <PBtn data-testid="props-flip-y" aria-pressed={selected.vector.flipY} onClick={() => onVectorChange({ type: "flipY" })}>Flip vertical</PBtn>
            </div>
          </fieldset>
        </Section>
      )}

      {selected.vector?.chart && (() => {
        const chart = selected.vector.chart;
        return <Section id="chart" title="Chart data" open={isOpen("chart")} onToggle={toggle}>
          <fieldset disabled={locked} className="space-y-1.5">
            {chart.values.map((value, index) => <div key={index} className="grid grid-cols-2 gap-1.5">
              <input aria-label={"Series label " + (index + 1)} data-testid={"chart-label-" + index}
                className={cn(CONTROL, "min-w-0 px-2")} maxLength={24} value={chart.labels[index] ?? ""}
                onChange={(event) => onVectorChange({ type: "chart", chart: {
                  ...chart, labels: chart.labels.map((label, i) => i === index ? event.target.value : label),
                } })} />
              <NumField label="#" testId={"chart-value-" + index} min={0} max={1000000} value={value}
                onChange={(next) => onVectorChange({ type: "chart", chart: {
                  ...chart, values: chart.values.map((item, i) => i === index ? Math.max(0, Math.min(1000000, next)) : item),
                } })} />
            </div>)}
          </fieldset>
        </Section>;
      })()}

      {isText && (
        <Section id="typography" title="Typography" open={isOpen("typography")} onToggle={toggle}>
          <FontPicker label="Font family" family={sp.fontFamily || ""} disabled={locked}
            selection={sp.fontFamily?.startsWith("br-gf-") ? { family: sp.fontFamily, weight: Number(sp.fontWeight) || 400, style: sp.fontStyle ?? "normal", axes: sp.fontAxes ?? {} } : undefined}
            local={[{ label: "Template font", value: "" }, ...["Outfit", "Roboto", "Source Serif Pro", "Inter", "Fira Sans", "Georgia", "Consolas"].map((value) => ({ label: value, value }))]}
            onChange={(family, selection) => onUpdateStyleProps({ fontFamily: family,
              fontWeight: selection ? String(selection.weight) : "", fontStyle: selection?.style ?? "normal", fontAxes: selection?.axes ?? {} })} />
          <div className="grid grid-cols-2 gap-1.5">
            <NumField label="Size" testId="props-font-size" min={8} max={96} value={sp.fontSize ?? 12} onChange={(n) => onUpdateStyleProps({ fontSize: n || 12 })} />
            <ColorField label="Ink" testId="props-text-color" value={sp.color || "#161E24"} onChange={(v) => onUpdateStyleProps({ color: v })} />
          </div>
          {!sp.fontFamily?.startsWith("br-gf-") && (          <SelectField aria-label="Font weight" value={sp.fontWeight || ""} disabled={locked}
            onChange={(e) => onUpdateStyleProps({ fontWeight: e.target.value })}>
            <option value="" disabled>Font weight</option>
            <option value="400">Regular</option>
            <option value="500">Medium</option>
            <option value="600">Semibold</option>
            <option value="700">Bold</option>
          </SelectField>) }
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ["left", AlignLeft],
                ["center", AlignCenter],
                ["right", AlignRight],
                ["justify", AlignJustify],
              ] as const
            ).map(([align, Icon]) => (
              <PBtn
                key={align}
                iconOnly
                aria-label={`Text align ${align}`}
                aria-pressed={sp.textAlign === align}
                variant={sp.textAlign === align ? "active" : "default"}
                onClick={() => onUpdateStyleProps({ textAlign: align })}
                className="w-full"
              >
                <Icon size={16} />
              </PBtn>
            ))}
          </div>
        </Section>
      )}

      {isShape && selected.shapeProps && (
        <Section id="shape" title="Shape and stroke" open={isOpen("shape")} onToggle={toggle}>
          <div className="grid grid-cols-2 gap-1.5">
            {kind !== "line" && (
              <ColorField
                label="Fill"
                testId="props-shape-fill"
                value={selected.shapeProps.fillColor && selected.shapeProps.fillColor !== "transparent" ? selected.shapeProps.fillColor : "#ffffff"}
                onChange={(v) => onUpdateShapeProps({ fillColor: v })}
              />
            )}
            <ColorField
              label="Stroke"
              testId="props-shape-stroke"
              value={selected.shapeProps.strokeColor && selected.shapeProps.strokeColor !== "transparent" ? selected.shapeProps.strokeColor : "#161E24"}
              onChange={(v) => onUpdateShapeProps({ strokeColor: v })}
            />
            <NumField label="Wd" testId="props-stroke-width" min={0} max={24} value={selected.shapeProps.strokeWidth ?? 2} onChange={(n) => onUpdateShapeProps({ strokeWidth: Math.max(0, n) })} />
            <NumField label="Op%" testId="props-shape-opacity" min={10} max={100} value={Math.round((selected.shapeProps.opacity ?? 1) * 100)} onChange={(n) => onUpdateShapeProps({ opacity: Math.max(0.1, Math.min(1, (n || 100) / 100)) })} />
          </div>
        </Section>
      )}

      <Section id="appearance" title="Appearance" open={isOpen("appearance")} onToggle={toggle}>
        <div className="grid grid-cols-2 gap-1.5">
          {!isImage && !selected.vector && <ColorField
            label="Fill"
            testId="props-bg"
            value={sp.backgroundColor || "#ffffff"}
            onChange={(v) => onUpdateStyleProps({ backgroundColor: v, backgroundGradient: undefined })}
          />}
          <NumField label="Rad" testId="props-radius" min={0} max={100} value={sp.borderRadius ?? 0} onChange={(n) => onUpdateStyleProps({ borderRadius: n || 0 })} />
          <NumField label="Op%" testId="props-opacity" min={10} max={100} value={Math.round((sp.opacity ?? 1) * 100)} onChange={(n) => onUpdateStyleProps({ opacity: Math.max(0.1, Math.min(1, (n || 100) / 100)) })} />
          <NumField label="Pad" testId="props-padding" min={0} max={48} value={sp.padding ?? 0} onChange={(n) => onUpdateStyleProps({ padding: n || 0 })} />
        </div>
        {(isText || !!activeEditor) && (
          <ShadowEditor
            label="Text Shadow"
            testIdPrefix="props-text-shadow"
            value={
              (activeEditor && !activeEditor.state.selection.empty
                ? (activeEditor.getAttributes("textStyle").textShadow as string | undefined)
                : undefined) || sp.textShadow
            }
            presets={[
              { label: "Subtle", value: "0px 1px 2px rgba(15, 23, 42, 0.28)" },
              { label: "Crisp Lift", value: "1px 2px 4px rgba(15, 23, 42, 0.42)" },
              { label: "Strong", value: "2px 3px 8px rgba(15, 23, 42, 0.6)" },
            ]}
            onChange={(next) => {
              if (activeEditor && !activeEditor.state.selection.empty) {
                activeEditor.chain().focus().setTextShadow(next || null).run();
              } else {
                onUpdateStyleProps({ textShadow: next });
              }
            }}
          />
        )}
        {(!isText || !!sp.backgroundColor || !!sp.borderWidth) && (
          <ShadowEditor
            label="Object Shadow"
            testIdPrefix="props-shadow"
            value={sp.boxShadow}
            presets={[
              { label: "Soft shadow", value: "0px 2px 8px rgba(15, 23, 42, 0.14)" },
              { label: "Elevated shadow", value: "0px 8px 24px rgba(15, 23, 42, 0.24)" },
              { label: "Hard offset", value: "4px 4px 0px rgba(35, 31, 32, 0.35)" },
            ]}
            onChange={(next) => onUpdateStyleProps({ boxShadow: next })}
          />
        )}
      </Section>

      {isImage && (
        <Section id="image" title="Image" open={isOpen("image")} onToggle={toggle}>
          {onUpdateAlt && (
            <input
              type="text"
              aria-label="Image alt text"
              data-testid="props-alt"
              placeholder="Alt text"
              value={selected.alt || ""}
              onChange={(e) => onUpdateAlt(e.target.value)}
              className={cn(CONTROL, "w-full px-2 placeholder:text-ink/45")}
            />
          )}
          <div className="grid grid-cols-3 gap-1">
            {(["contain", "cover", "fill"] as const).map((fit) => (
              <PBtn
                key={fit}
                variant={(sp.imageFit || "contain") === fit ? "active" : "default"}
                aria-pressed={(sp.imageFit || "contain") === fit}
                onClick={() => onUpdateStyleProps({ imageFit: fit })}
                className="w-full capitalize"
              >
                {fit}
              </PBtn>
            ))}
          </div>
          {(
            [
              ["Crop zoom", "cropScale", 100, 250, Math.round((sp.cropScale ?? 1) * 100), (v: number) => v / 100],
              ["Brightness", "brightness", 50, 150, sp.brightness ?? 100, (v: number) => v],
              ["Contrast", "contrast", 50, 150, sp.contrast ?? 100, (v: number) => v],
              ["Saturation", "saturation", 0, 200, sp.saturation ?? 100, (v: number) => v],
            ] as const
          ).map(([lbl, key, min, max, val, mapFn]) => (
            <label key={key} className="block font-ui text-[11px] text-ink/70">
              <div className="flex justify-between">
                <span>{lbl}</span>
                <span className="font-mono">{val}%</span>
              </div>
              <input
                type="range"
                min={min}
                max={max}
                value={val}
                onChange={(e) => onUpdateStyleProps({ [key]: mapFn(Number(e.target.value)) })}
                className="w-full accent-ink"
              />
            </label>
          ))}
          <div className="flex gap-1.5">
            <PBtn
              onClick={() =>
                onUpdateStyleProps({ brightness: 100, contrast: 100, saturation: 100, cropScale: 1, cropX: 50, cropY: 50 })
              }
              className="flex-1"
            >
              <RotateCcw size={16} /> Reset
            </PBtn>
            <label className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-md border border-ink/20 bg-cream-2/60 px-2.5 font-ui text-xs font-medium text-ink hover:border-ink/45 hover:bg-haldi/35">
              Replace
              <input
                type="file"
                data-testid="props-replace-image"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onReplaceImageFile(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </Section>
      )}

      {onAlignToPage && (
        <Section id="alignment" title="Alignment" open={isOpen("alignment")} onToggle={toggle}>
          <p className="font-ui text-[11px] text-ink/60">Align to page</p>
          {alignGrid(onAlignToPage, "props-align-page")}
        </Section>
      )}

      <Section id="layers" title="Layers" open={isOpen("layers")} onToggle={toggle}>
        <p className="font-mono text-[10px] text-ink/60">z-index {g.zIndex}</p>
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              ["To front", "front"],
              ["Forward", "forward"],
              ["−1", "backward"],
              ["To back", "back"],
            ] as const
          ).map(([lbl, act]) => (
            <PBtn key={act} data-testid={`props-layer-${act}`} onClick={() => onLayerAction(act)} disabled={locked} className="w-full px-1">
              {lbl}
            </PBtn>
          ))}
        </div>
      </Section>
    </>
  );
};
