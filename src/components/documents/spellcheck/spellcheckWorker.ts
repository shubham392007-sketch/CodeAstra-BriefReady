/*
 * BriefReady Local Spellcheck Web Worker
 * Uses `nspell` (MIT, Titus Wormer), `dictionary-en` (MIT/BSD, Titus Wormer / Hunspell en_US),
 * and `dictionary-en-gb` (LGPL-2.1/MPL-1.1/GPL-2.0, Marco Pinto / Titus Wormer).
 * All spellchecking executes 100% locally in the browser; no text is transmitted externally.
 */
import nspell from "nspell";

export type SpellLanguage = "en-GB" | "en-US";

interface CheckBatchRequest {
  type: "checkBatch";
  requestId: number;
  language: SpellLanguage;
  words: string[];
  customWords: string[];
  ignoreAllWords: string[];
}

const checkers = new Map<SpellLanguage, Promise<ReturnType<typeof nspell>>>();

async function getChecker(lang: SpellLanguage) {
  let promise = checkers.get(lang);
  if (!promise) {
    promise = (async () => {
      const base = lang === "en-US" ? "/dictionaries/en-US" : "/dictionaries/en-GB";
      const [affRes, dicRes] = await Promise.all([
        fetch(`${base}/index.aff`),
        fetch(`${base}/index.dic`),
      ]);
      if (!affRes.ok || !dicRes.ok) {
        throw new Error(`Failed to load ${lang} dictionary`);
      }
      const [affBuf, dicBuf] = await Promise.all([affRes.text(), dicRes.text()]);
      return nspell(affBuf, dicBuf);
    })();
    checkers.set(lang, promise);
  }
  return promise;
}

self.onmessage = async (event: MessageEvent<CheckBatchRequest>) => {
  const msg = event.data;
  if (!msg || msg.type !== "checkBatch") return;
  try {
    const checker = await getChecker(msg.language);
    const customSet = new Set(msg.customWords.map((w) => w.toLowerCase()));
    const ignoreSet = new Set(msg.ignoreAllWords.map((w) => w.toLowerCase()));
    const misspelled: Record<string, string[]> = {};

    for (const word of msg.words) {
      const lower = word.toLowerCase();
      if (customSet.has(lower) || ignoreSet.has(lower)) continue;
      if (!checker.correct(word)) {
        const lowerCheck = word !== lower && checker.correct(lower);
        if (!lowerCheck) {
          misspelled[word] = checker.suggest(word).slice(0, 6);
        }
      }
    }

    self.postMessage({
      type: "checkResult",
      requestId: msg.requestId,
      language: msg.language,
      misspelled,
    });
  } catch (err) {
    self.postMessage({
      type: "checkError",
      requestId: msg.requestId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
