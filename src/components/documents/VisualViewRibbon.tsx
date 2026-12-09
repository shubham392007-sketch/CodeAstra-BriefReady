import React from "react";
import { Maximize2, Minimize2, PanelLeft } from "lucide-react";
import {
  VisualRibbonBar,
  VisualRibbonButton,
  VisualRibbonGroup,
} from "./VisualRibbonPrimitives";

interface VisualViewRibbonProps {
  zoomPercent: number;
  sidebarCollapsed: boolean;
  focusMode: boolean;
  onChangeZoom: (nextZoom: number) => void;
  onFitPage: () => void;
  onFitWidth: () => void;
  onToggleSidebar: () => void;
  onToggleFocusMode: () => void;
}

export const VisualViewRibbon: React.FC<VisualViewRibbonProps> = ({
  sidebarCollapsed,
  focusMode,
  onToggleSidebar,
  onToggleFocusMode,
}) => {
  return (
    <VisualRibbonBar
      data-testid="visual-view-ribbon"
      aria-label="View Ribbon"
    >
      <VisualRibbonGroup label="Workspace">
        <VisualRibbonButton
          data-testid="view-toggle-thumbnails-btn"
          variant={!sidebarCollapsed ? "active" : "default"}
          aria-pressed={!sidebarCollapsed}
          onClick={onToggleSidebar}
        >
          <PanelLeft size={16} />
          <span>{sidebarCollapsed ? "Show Panel" : "Hide Panel"}</span>
        </VisualRibbonButton>

        <VisualRibbonButton
          data-testid="view-focus-mode-btn"
          variant={focusMode ? "inkActive" : "default"}
          aria-pressed={focusMode}
          onClick={onToggleFocusMode}
        >
          {focusMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          <span>{focusMode ? "Exit Focus" : "Focus Mode"}</span>
        </VisualRibbonButton>
      </VisualRibbonGroup>
    </VisualRibbonBar>
  );
};
