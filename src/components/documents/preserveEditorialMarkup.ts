/** Apply a plain-text editor change without replacing the authored layout markup. */
export function preserveEditorialMarkup(authored: string, before: string, after: string): string {
  if (before === after) return authored;
  const read = (html: string) => {
    const root = document.createElement("template");
    root.innerHTML = html;
    const walker = document.createTreeWalker(root.content, NodeFilter.SHOW_TEXT);
    const runs: Array<{ node: Text; start: number; text: string; trimLeft: number }> = [];
    let text = "";
    for (let item = walker.nextNode(); item; item = walker.nextNode()) {
      const node = item as Text;
      const trimLeft = node.data.length - node.data.trimStart().length;
      const value = node.data.trim();
      if (!value) continue;
      runs.push({ node, start: text.length, text: value, trimLeft });
      text += value;
    }
    return { root, runs, text };
  };
  const original = read(authored);
  const previous = read(before);
  const updated = read(after);
  const structure = (html: string) => html.replace(/>([^<]+)</g, "><");
  if (original.text !== previous.text || structure(before) !== structure(after)) return after;

  // Match the changed range inside its own editor text node, so an insertion
  // on a boundary stays with the label/description that was actually edited.
  const changed = updated.runs.findIndex((run, index) => run.text !== previous.runs[index]?.text);
  if (changed < 0 || updated.runs.length !== previous.runs.length ||
      updated.runs.some((run, index) => index !== changed && run.text !== previous.runs[index].text)) return after;
  const oldRun = previous.runs[changed];
  const newRun = updated.runs[changed];
  let prefix = 0;
  while (prefix < oldRun.text.length && oldRun.text[prefix] === newRun.text[prefix]) prefix++;
  let suffix = 0;
  while (suffix < oldRun.text.length - prefix && suffix < newRun.text.length - prefix &&
    oldRun.text[oldRun.text.length - 1 - suffix] === newRun.text[newRun.text.length - 1 - suffix]) suffix++;
  const start = oldRun.start + prefix;
  const end = oldRun.start + oldRun.text.length - suffix;
  const target = original.runs.find((run) =>
    run.start <= start && end <= run.start + run.text.length &&
    run.start < oldRun.start + oldRun.text.length && run.start + run.text.length > oldRun.start);
  if (!target) return after;
  const offset = target.trimLeft + start - target.start;
  target.node.replaceData(offset, end - start, newRun.text.slice(prefix, newRun.text.length - suffix));
  return original.root.innerHTML;
}
