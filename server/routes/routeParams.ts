/**
 * Extracts a single route parameter string under Express 5 typings (`string | string[]`).
 */
export function paramStr(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? "";
  }
  return typeof value === "string" ? value : "";
}
