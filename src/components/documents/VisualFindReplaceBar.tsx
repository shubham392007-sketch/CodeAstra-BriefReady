import React from "react";
import { ArrowDown, ArrowUp, Replace, ReplaceAll, X } from "lucide-react";
import {
  VisualRibbonButton,
} from "./VisualRibbonPrimitives";
import { cn } from "@/lib/utils";

interface VisualFindReplaceBarProps {
  open: boolean;
  showReplace: boolean;
  query: string;
  replaceText: string;
  matchCase: boolean;
  wholeWord: boolean;
  matchCount: number;
  activeMatchIndex: number;
  onChangeQuery: (q: string) => void;
  onChangeReplaceText: (r: string) => void;
  onToggleMatchCase: () => void;
  onToggleWholeWord: () => void;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceCurrent: () => void;
  onReplaceAll: () => void;
  onToggleShowReplace: () => void;
  onClose: () => void;
}

const INPUT =
  "h-8 w-48 min-w-0 rounded-md border border-ink/20 bg-cream-2/60 px-2 font-ui text-xs text-ink placeholder:text-ink/45 focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-jamun";

export const VisualFindReplaceBar: React.FC<VisualFindReplaceBarProps> = ({
  open,
  showReplace,
  query,
  replaceText,
  matchCase,
  wholeWord,
  matchCount,
  activeMatchIndex,
  onChangeQuery,
  onChangeReplaceText,
  onToggleMatchCase,
  onToggleWholeWord,
  onPrevMatch,
  onNextMatch,
  onReplaceCurrent,
  onReplaceAll,
  onToggleShowReplace,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div
      data-testid="visual-find-replace-bar"
      role="search"
      className="flex shrink-0 flex-col gap-2 border-b border-ink/15 bg-cream px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          type="text"
          autoFocus
          data-testid="find-query-input"
          aria-label="Find in document"
          name="find"
          autoComplete="off"
          value={query}
          onChange={(e) => onChangeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) onPrevMatch();
              else onNextMatch();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            }
          }}
          placeholder="Find in document"
          className={INPUT}
        />

        <VisualRibbonButton
          title="Match case"
          aria-label="Match case"
          aria-pressed={matchCase}
          data-testid="find-match-case-btn"
          variant={matchCase ? "active" : "default"}
          onClick={onToggleMatchCase}
          className="font-mono"
        >
          Aa
        </VisualRibbonButton>

        <VisualRibbonButton
          title="Whole word"
          aria-label="Whole word"
          aria-pressed={wholeWord}
          data-testid="find-whole-word-btn"
          variant={wholeWord ? "active" : "default"}
          onClick={onToggleWholeWord}
          className="font-mono"
        >
          {"\\b"}
        </VisualRibbonButton>

        <span
          data-testid="find-match-count"
          aria-live="polite"
          className="min-w-[56px] text-center font-mono text-[11px] font-bold text-ink/75"
        >
          {matchCount > 0 ? `${activeMatchIndex + 1} / ${matchCount}` : "0 / 0"}
        </span>

        <VisualRibbonButton
          iconOnly
          title="Previous match"
          aria-label="Previous match"
          data-testid="find-prev-btn"
          disabled={matchCount === 0}
          onClick={onPrevMatch}
        >
          <ArrowUp size={16} />
        </VisualRibbonButton>
        <VisualRibbonButton
          iconOnly
          title="Next match"
          aria-label="Next match"
          data-testid="find-next-btn"
          disabled={matchCount === 0}
          onClick={onNextMatch}
        >
          <ArrowDown size={16} />
        </VisualRibbonButton>

        <VisualRibbonButton
          data-testid="find-toggle-replace-btn"
          aria-pressed={showReplace}
          variant={showReplace ? "active" : "default"}
          onClick={onToggleShowReplace}
        >
          <Replace size={16} /> Replace
        </VisualRibbonButton>

        <VisualRibbonButton
          iconOnly
          title="Close find"
          aria-label="Close find"
          data-testid="find-close-btn"
          onClick={onClose}
          className={cn("ml-auto")}
        >
          <X size={16} />
        </VisualRibbonButton>
      </div>

      {showReplace && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-ink/15 pt-2">
          <input
            type="text"
            data-testid="replace-input"
            aria-label="Replace with"
            name="replace"
            autoComplete="off"
            value={replaceText}
            onChange={(e) => onChangeReplaceText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Replace with"
            className={INPUT}
          />

          <VisualRibbonButton
            data-testid="replace-current-btn"
            disabled={matchCount === 0}
            onClick={onReplaceCurrent}
          >
            <Replace size={16} /> Replace
          </VisualRibbonButton>

          <VisualRibbonButton
            data-testid="replace-all-btn"
            variant="primary"
            disabled={matchCount === 0}
            onClick={onReplaceAll}
          >
            <ReplaceAll size={16} /> Replace all ({matchCount})
          </VisualRibbonButton>
        </div>
      )}
    </div>
  );
};
