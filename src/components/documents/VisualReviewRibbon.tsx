import React from "react";
import { CheckSquare, FileText, Replace, Search, SpellCheck } from "lucide-react";
import type { DocumentStatistics } from "@/components/documents/visualStatsAndSearch";
import type { SpellLanguage } from "@/components/documents/spellcheck/spellcheckWorker";
import {
  VisualRibbonBar,
  VisualRibbonButton,
  VisualRibbonGroup,
  VisualRibbonSelect,
} from "./VisualRibbonPrimitives";

interface VisualReviewRibbonProps {
  stats: DocumentStatistics;
  pageCount: number;
  spellcheckEnabled: boolean;
  spellLanguage: SpellLanguage;
  spellIssueCount: number;
  spellPanelOpen: boolean;
  onOpenFind: () => void;
  onOpenReplace: () => void;
  onToggleSpellcheck: () => void;
  onChangeSpellLanguage: (lang: SpellLanguage) => void;
  onToggleSpellPanel: () => void;
}

export const VisualReviewRibbon: React.FC<VisualReviewRibbonProps> = ({
  stats,
  pageCount,
  spellcheckEnabled,
  spellLanguage,
  spellIssueCount,
  spellPanelOpen,
  onOpenFind,
  onOpenReplace,
  onToggleSpellcheck,
  onChangeSpellLanguage,
  onToggleSpellPanel,
}) => {
  return (
    <VisualRibbonBar
      data-testid="visual-review-ribbon"
      aria-label="Review Ribbon"
    >
      <VisualRibbonGroup label="Search">
        <VisualRibbonButton
          data-testid="review-find-btn"
          onClick={onOpenFind}
          title="Find (Ctrl+F)"
        >
          <Search size={16} />
          <span>Find (Ctrl+F)</span>
        </VisualRibbonButton>
        <VisualRibbonButton
          data-testid="review-replace-btn"
          onClick={onOpenReplace}
          title="Replace (Ctrl+H)"
        >
          <Replace size={16} />
          <span>Replace (Ctrl+H)</span>
        </VisualRibbonButton>
      </VisualRibbonGroup>

      <VisualRibbonGroup label="Spelling">
        <VisualRibbonButton
          data-testid="review-spellcheck-btn"
          variant={spellcheckEnabled ? "active" : "default"}
          aria-pressed={spellcheckEnabled}
          onClick={onToggleSpellcheck}
        >
          <CheckSquare size={16} />
          <span>Spell Check: {spellcheckEnabled ? "On" : "Off"}</span>
        </VisualRibbonButton>

        <VisualRibbonSelect
          aria-label="Spell check language"
          data-testid="review-spell-lang-select"
          value={spellLanguage}
          onChange={(e) => onChangeSpellLanguage(e.target.value as SpellLanguage)}
        >
          <option value="en-GB">English (UK)</option>
          <option value="en-US">English (US)</option>
        </VisualRibbonSelect>

        <VisualRibbonButton
          data-testid="review-spell-panel-btn"
          variant={spellPanelOpen ? "inkActive" : "default"}
          aria-pressed={spellPanelOpen}
          disabled={!spellcheckEnabled}
          onClick={onToggleSpellPanel}
        >
          <SpellCheck size={16} />
          <span>Issues ({spellIssueCount})</span>
        </VisualRibbonButton>
      </VisualRibbonGroup>

      <div
        data-testid="review-word-count-summary"
        className="flex shrink-0 items-center gap-2 font-mono text-[11px] font-bold text-ink"
      >
        <FileText size={16} className="text-ink/70" />
        <span>{pageCount} pages</span>
        <span className="text-ink/30">&middot;</span>
        <span data-testid="stats-total-words">{stats.totalWords} words</span>
        <span className="text-ink/30">&middot;</span>
        <span data-testid="stats-chars-with-spaces">
          {stats.charsWithSpaces} chars
        </span>
        <span className="text-ink/30">&middot;</span>
        <span data-testid="stats-chars-no-spaces">
          {stats.charsWithoutSpaces} chars (no spaces)
        </span>
        {stats.selectedWords > 0 && (
          <>
            <span className="text-ink/30">&middot;</span>
            <span
              data-testid="stats-selected-words"
              className="rounded bg-haldi px-1.5 py-0.5 text-ink"
            >
              {stats.selectedWords} selected
            </span>
          </>
        )}
      </div>
    </VisualRibbonBar>
  );
};
