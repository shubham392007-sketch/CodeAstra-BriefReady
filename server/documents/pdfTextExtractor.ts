export async function extractPdfTextFromBuffer(buffer: Buffer): Promise<{
  text: string;
  warnings: string[];
}> {
  const warnings: string[] = [];
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
    } as Parameters<typeof pdfjs.getDocument>[0]);
    const doc = await loadingTask.promise;
    const pages: string[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      const pageText = tc.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .trim();
      if (pageText) pages.push(pageText);
    }
    const text = pages.join("\n\n").trim();
    if (!text) {
      warnings.push(
        "No embedded text layer found in PDF (scanned or image-only PDF)."
      );
    }
    return { text, warnings };
  } catch (err) {
    warnings.push(
      err instanceof Error ? err.message : "PDF text extraction encountered an error."
    );
    return { text: "", warnings };
  }
}
