import type { SpellLanguage } from "./spellcheckWorker";

const LANG_STORAGE_KEY = "briefready.spellcheck.language";
const DICT_STORAGE_KEY = "briefready.spellcheck.dictionary";

export interface WordToken {
  word: string;
  start: number;
  end: number;
}

export interface SpellIssueItem {
  id: string;
  pageIndex: number;
  pageNumber: number;
  instanceId: string;
  word: string;
  suggestions: string[];
  /** Character offset within the region's concatenated text nodes */
  textOffset: number;
  length: number;
}

export function getSavedSpellLanguage(): SpellLanguage {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw === "en-US" ? "en-US" : "en-GB";
  } catch {
    return "en-GB";
  }
}

export function saveSpellLanguage(lang: SpellLanguage): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export function getSavedCustomDictionary(): string[] {
  try {
    const raw = window.localStorage.getItem(DICT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((w) => typeof w === "string") : [];
  } catch {
    return [];
  }
}

export function addWordToCustomDictionary(word: string): string[] {
  const clean = word.trim();
  if (!clean) return getSavedCustomDictionary();
  const current = getSavedCustomDictionary();
  if (!current.some((w) => w.toLowerCase() === clean.toLowerCase())) {
    const next = [...current, clean];
    try {
      window.localStorage.setItem(DICT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    return next;
  }
  return current;
}

const URL_OR_EMAIL_RE = /(?:https?:\/\/\S+|www\.\S+|\S+@\S+\.\S+)/gi;

/**
 * Extract checkable English words from a text string, skipping URLs, emails,
 * numeric identifiers, code-like tokens (digits/underscores), and short all-caps acronyms.
 */
export function extractCheckableWords(text: string): WordToken[] {
  if (!text) return [];
  const excludedRanges: Array<[number, number]> = [];
  let m: RegExpExecArray | null;
  URL_OR_EMAIL_RE.lastIndex = 0;
  while ((m = URL_OR_EMAIL_RE.exec(text)) !== null) {
    excludedRanges.push([m.index, m.index + m[0].length]);
  }

  const tokens: WordToken[] = [];
  const wordRe = /[A-Za-z\u2019']+/g;
  while ((m = wordRe.exec(text)) !== null) {
    const raw = m[0].replace(/\u2019/g, "'").replace(/^'+|'+$/g, "");
    const start = m.index;
    const end = m.index + m[0].length;
    if (raw.length < 2) continue;
    if (excludedRanges.some(([s, e]) => start >= s && end <= e)) continue;
    // Skip words immediately adjacent to digits or underscores (e.g. REQ-01, v2, snake_case, 100px)
    const beforeCh = start > 0 ? text[start - 1] : "";
    const afterCh = end < text.length ? text[end] : "";
    if (/[\d_]/.test(beforeCh) || /[\d_]/.test(afterCh)) continue;
    // Skip short all-caps acronyms (API, PDF, DOCX, UPI, QA)
    if (raw.length <= 5 && /^[A-Z]+$/.test(raw)) continue;
    // Skip camelCase / PascalCase identifiers (e.g. UrbanThread, camelCase)
    if (/[a-z][A-Z]/.test(raw)) continue;
    tokens.push({ word: raw, start, end });
  }
  return tokens;
}

class SpellcheckWorkerClient {
  private worker: Worker | null = null;
  private reqId = 0;
  private pending = new Map<
    number,
    { resolve: (map: Record<string, string[]>) => void; reject: (err: Error) => void }
  >();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL("./spellcheckWorker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = (ev: MessageEvent<any>) => {
        const msg = ev.data;
        if (!msg || typeof msg.requestId !== "number") return;
        const entry = this.pending.get(msg.requestId);
        if (!entry) return;
        this.pending.delete(msg.requestId);
        if (msg.type === "checkResult") {
          entry.resolve(msg.misspelled || {});
        } else {
          entry.reject(new Error(msg.error || "Spellcheck worker error"));
        }
      };
      this.worker.onerror = (err) => {
        for (const [, p] of this.pending) {
          p.reject(new Error(err.message || "Spellcheck worker failed"));
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  checkWords(
    words: string[],
    language: SpellLanguage,
    customWords: string[],
    ignoreAllWords: string[]
  ): Promise<Record<string, string[]>> {
    if (words.length === 0) return Promise.resolve({});
    const w = this.ensureWorker();
    const requestId = ++this.reqId;
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject });
      w.postMessage({
        type: "checkBatch",
        requestId,
        language,
        words: Array.from(new Set(words)),
        customWords,
        ignoreAllWords,
      });
    });
  }
}

export const spellcheckClient = new SpellcheckWorkerClient();
