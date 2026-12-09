import { Extension } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";
import { extractCheckableWords, spellcheckClient } from "./spellcheckService";
import type { SpellLanguage } from "./spellcheckWorker";

export const SPELLCHECK_PLUGIN_KEY = new PluginKey<DecorationSet>("brSpellcheck");
export const SPELLCHECK_REFRESH_META = "brSpellcheckRefresh";
export const SPELLCHECK_DECORATIONS_META = "brSpellcheckDecorations";

export interface ActiveSpellcheckConfig {
  enabled: boolean;
  language: SpellLanguage;
  customWords: string[];
  ignoreAllWords: string[];
  ignoreOnceKeys: Set<string>;
  regionKey: string;
}

export function createTiptapSpellcheckExtension(
  getConfig: () => ActiveSpellcheckConfig,
  onSuggestionsUpdate?: (misspelledMap: Record<string, string[]>) => void
) {
  return Extension.create({
    name: "brSpellcheck",

    addProseMirrorPlugins() {
      let timer: number | null = null;
      let latestReq = 0;

      const scheduleCheck = (view: EditorView) => {
        if (timer !== null) window.clearTimeout(timer);
        const cfg = getConfig();
        if (!cfg.enabled) {
          if (!view.isDestroyed) {
            view.dispatch(view.state.tr.setMeta(SPELLCHECK_DECORATIONS_META, DecorationSet.empty));
          }
          return;
        }
        timer = window.setTimeout(async () => {
          timer = null;
          if (view.isDestroyed) return;
          const liveCfg = getConfig();
          if (!liveCfg.enabled) return;

          const reqId = ++latestReq;
          const hits: Array<{ word: string; from: number; to: number }> = [];
          const words: string[] = [];

          view.state.doc.descendants((node, pos) => {
            if (!node.isText || !node.text) return;
            const tokens = extractCheckableWords(node.text);
            for (const tok of tokens) {
              const occKey = `${liveCfg.regionKey}:${tok.word.toLowerCase()}:${pos + tok.start}`;
              if (liveCfg.ignoreOnceKeys.has(occKey)) continue;
              hits.push({ word: tok.word, from: pos + tok.start, to: pos + tok.end });
              words.push(tok.word);
            }
          });

          if (words.length === 0) {
            if (!view.isDestroyed) {
              view.dispatch(view.state.tr.setMeta(SPELLCHECK_DECORATIONS_META, DecorationSet.empty));
            }
            return;
          }

          try {
            const misspelled = await spellcheckClient.checkWords(
              words,
              liveCfg.language,
              liveCfg.customWords,
              liveCfg.ignoreAllWords
            );
            if (reqId !== latestReq || view.isDestroyed) return;
            onSuggestionsUpdate?.(misspelled);

            const decos: Decoration[] = [];
            for (const h of hits) {
              if (!misspelled[h.word]) continue;
              if (h.to <= view.state.doc.content.size) {
                decos.push(
                  Decoration.inline(h.from, h.to, {
                    class: "br-spell-error",
                    "data-spell-word": h.word,
                    "data-spell-from": String(h.from),
                    "data-spell-to": String(h.to),
                  })
                );
              }
            }
            view.dispatch(
              view.state.tr.setMeta(
                SPELLCHECK_DECORATIONS_META,
                DecorationSet.create(view.state.doc, decos)
              )
            );
          } catch {
            // ignore transient worker errors
          }
        }, 180);
      };

      return [
        new Plugin<DecorationSet>({
          key: SPELLCHECK_PLUGIN_KEY,
          state: {
            init: () => DecorationSet.empty,
            apply(tr, oldSet) {
              const incoming = tr.getMeta(SPELLCHECK_DECORATIONS_META) as DecorationSet | undefined;
              if (incoming) return incoming;
              return tr.docChanged ? oldSet.map(tr.mapping, tr.doc) : oldSet;
            },
          },
          props: {
            decorations(state) {
              return SPELLCHECK_PLUGIN_KEY.getState(state);
            },
          },
          view(editorView) {
            scheduleCheck(editorView);
            return {
              update(view, prevState) {
                if (!view.state.doc.eq(prevState.doc) || view.state.tr?.getMeta?.(SPELLCHECK_REFRESH_META)) {
                  scheduleCheck(view);
                }
              },
              destroy() {
                if (timer !== null) window.clearTimeout(timer);
              },
            };
          },
        }),
      ];
    },
  });
}
