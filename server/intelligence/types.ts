export interface NormalizedBlock {
  content: string;
  content_type:
    | "paragraph"
    | "heading"
    | "table"
    | "list_item"
    | "ocr_text"
    | "message";
  page_number: number | null;
  paragraph_number: number | null;
  line_start: number | null;
  line_end: number | null;
  bounding_box: number[] | null;
  extraction_method: string;
  extraction_confidence: number | null;
  sequence_number: number;
}

export interface ExtractionOutput {
  status: "Completed" | "Partially Completed" | "Failed";
  blocks: NormalizedBlock[];
  warnings: string[];
  error: string | null;
  external_job_id?: string | null;
}

export interface LocationMetadata {
  source_id: string;
  source_label: string;
  source_type: string;
  page_number: number | null;
  paragraph_number: number | null;
  line_start: number | null;
  line_end: number | null;
  bounding_box: number[] | null;
}
