/** Source regions used by the native HTML pack adapter. */
export const sourceLayoutProfiles: Record<string, {
  columns: 1 | 2 | 3;
  cover: string;
  heading?: string;
}> = {
  pack_corp_docraptor_book: { columns: 1, cover: ".cover-page", heading: "h2.sec-h" },
  pack_corp_docraptor_proposal: { columns: 1, cover: ".cover-page", heading: ".interior-sec h2" },
  pack_corp_folio_casestudy: { columns: 2, cover: "h1, body > div:first-child", heading: "h2.section" },
  pack_corp_printcss_activity: { columns: 2, cover: ".dash-top", heading: ".panel-head" },
  pack_corp_printcss_brochure: { columns: 2, cover: ".cover-page" },
  pack_crea_docraptor_brochure: { columns: 2, cover: ".cover-page" },
  pack_crea_folio_lookbook: { columns: 2, cover: "h1, body > div:first-child", heading: "h2.section" },
  pack_crea_printcss_magazine: { columns: 2, cover: ".cover-page" },
  pack_crea_typst_news: { columns: 2, cover: ".cover-page" },
  pack_edit_folio_architecture: { columns: 2, cover: ".arch-head, .arch-meta", heading: "h2.section" },
  pack_edit_paged_future: { columns: 1, cover: ".cover-page", heading: "h2.sec-h" },
  pack_edit_paged_timeline: { columns: 2, cover: ".cover-page" },
  pack_edit_typst_craken: { columns: 1, cover: ".cover-page", heading: "h2.sec-h" },
  pack_exec_folio_conservation: { columns: 1, cover: ".cover-page", heading: "h2.section" },
  pack_exec_folio_essay: { columns: 1, cover: ".cover-page", heading: "h2.section" },
  pack_exec_folio_exhibition: { columns: 1, cover: ".cover-page", heading: "h2.section" },
  pack_exec_folio_proposal: { columns: 1, cover: ".cover-page", heading: "h2.section" },
  pack_exec_typst_bookly: { columns: 1, cover: ".cover-page", heading: "h2.chap-head" },
  pack_geom_folio_programme: { columns: 2, cover: ".plate-banner, body > div:nth-child(2), h1", heading: "h2.section" },
  pack_geom_folio_quarterly: { columns: 2, cover: ".cover-page", heading: "h2.section" },
  pack_geom_typst_bubble: { columns: 1, cover: ".cover-page", heading: "h2.sec-h" },
  pack_geom_typst_orange: { columns: 1, cover: ".cover-page", heading: "h2.sec-h" },
  pack_tech_folio_runbook: { columns: 1, cover: ".doc-head, .meta-grid", heading: "h2.section" },
  pack_tech_folio_survey: { columns: 2, cover: ".cover-page", heading: "h2.section" },
  pack_tech_printcss_datasheet: { columns: 2, cover: ".ds-title, .kv-cols" },
  pack_tech_typst_ineris: { columns: 1, cover: ".cover-page" },
  pack_tech_typst_manual: { columns: 1, cover: ".man-cover", heading: "section h2" },
  pack_tech_briefready_report: { columns: 1, cover: ".br-report-page", heading: ".br-sec-banner" },
};

export const legacyLayoutColumns: Record<string, 1 | 2 | 3> = {
  vdesign_01_executive_premium: 1,
  vdesign_02_biz_report: 1,
  vdesign_03_creative_editorial: 2,
  vdesign_04_corporate_proposal: 1,
  vdesign_05_creative_brochure: 2,
  vdesign_06_technical_pro: 1,
  vdesign_07_modern_whitepaper: 1,
  vdesign_08_modern_minimalist: 1,
};
