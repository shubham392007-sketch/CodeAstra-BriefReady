<#
.SYNOPSIS
    Stages, commits, and pushes BriefReady workspace changes in 55+ logical commits
    paced evenly over a target duration (default: 28 minutes) without burning AI tokens.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File scripts/paced-git-push.ps1 -DryRun
    powershell -ExecutionPolicy Bypass -File scripts/paced-git-push.ps1 -DurationMinutes 28
#>
param(
    [double]$DurationMinutes = 28,
    [string]$Remote = "origin",
    [string]$Branch = "",
    [int]$PushEvery = 1,
    [switch]$DryRun
)

$ErrorActionPreference = "Continue"
$RepoRoot = (git rev-parse --show-toplevel).Trim()
Set-Location $RepoRoot

if ([string]::IsNullOrWhiteSpace($Branch)) {
    $Branch = (git branch --show-current).Trim()
}
if ([string]::IsNullOrWhiteSpace($Branch)) {
    throw "Could not determine current branch. Pass -Branch <name>."
}
if ($Branch -eq "main" -and -not $DryRun) {
    throw "Refusing to push directly to 'main' (behind origin/main). Create your own branch first: git checkout -b <your-branch-name>"
}

# Safety guard: paths that must NEVER be committed or pushed
$ForbiddenPatterns = @(
    '(^|/)\\.env(\\.|$)',
    '^server/data/',
    '^server/storage/',
    '^output/',
    '^template-sources/',
    '^graphify-out/cache/',
    '\\.fig$'
)

function Test-ForbiddenPath([string]$Path) {
    $norm = $Path -replace '\\', '/'
    foreach ($pat in $ForbiddenPatterns) {
        if ($norm -match $pat) { return $true }
    }
    if (Test-Path -LiteralPath $Path -PathType Leaf) {
        $len = (Get-Item -LiteralPath $Path).Length
        if ($len -gt 50MB) { return $true }
    }
    return $false
}

# 56 logical commit batches across backend, templates, fonts, frontend, editor, and tests
$Batches = @(
    @{ msg = "Update dependencies and Vite config"; paths = @("package.json", "package-lock.json", "vite.config.ts") },
    @{ msg = "Add document ecosystem and preset migrations"; paths = @("server/migrations/008_document_ecosystem.sql", "server/migrations/009_visual_design_presets.sql") },
    @{ msg = "Add custom template and version history migrations"; paths = @("server/migrations/010_custom_visual_templates.sql", "server/migrations/011_version_history_metadata.sql") },
    @{ msg = "Update auth, server entry, and project routes"; paths = @("server/auth.ts", "server/index.ts", "server/routes/projects.ts", "server/routes/sources.ts") },
    @{ msg = "Update extraction pipeline and Ollama adapter"; paths = @("server/intelligence/pipeline.ts", "server/reasoning/ollamaAdapter.ts", "server/python/intelligence_worker.py") },
    @{ msg = "Add semantic content blocks and update brief generator"; paths = @("server/briefs/contentBlocks.ts", "server/briefs/generator.ts") },
    @{ msg = "Add project document data service and core types"; paths = @("server/services/projectDocumentDataService.ts", "server/documents/types.ts", "server/documents/themes.ts", "server/documents/storage.ts") },
    @{ msg = "Add template pack loader and registry"; paths = @("server/documents/templatePackLoader.ts", "server/documents/templateResolver.ts", "server/documents/templateService.ts", "server/documents/templatesRegistry.ts") },
    @{ msg = "Add Figma archive importer and layout profiles"; paths = @("server/documents/figImporter.ts", "server/documents/sourceLayoutProfiles.ts", "server/documents/templateImportService.ts") },
    @{ msg = "Add Figma template mapper and data adapter"; paths = @("server/documents/figTemplateMapper.ts", "server/documents/visualTemplateDataAdapter.ts", "server/documents/visualTemplatesRegistry.ts") },
    @{ msg = "Add editorial composition and presentation mapper"; paths = @("server/documents/editorialComposition.ts", "server/documents/measureEditorialBlocks.ts", "server/documents/presentationMapper.ts", "server/documents/normalizeGeneratedDocument.ts") },
    @{ msg = "Add visual template renderer and preview queue"; paths = @("server/documents/visualTemplateRenderer.ts", "server/documents/previewFixtures.ts", "server/documents/previewRenderQueue.ts", "server/documents/htmlRenderer.ts") },
    @{ msg = "Add runtime font catalog service"; paths = @("server/documents/runtimeFontCatalog.ts") },
    @{ msg = "Add document generation and revision services"; paths = @("server/documents/documentService.ts", "server/documents/generationService.ts", "server/documents/revisionService.ts", "server/documents/pdfCapabilities.ts", "server/documents/pdfTextExtractor.ts") },
    @{ msg = "Add visual document and version history services"; paths = @("server/documents/visualDocumentService.ts", "server/documents/visualVersionService.ts", "server/documents/customTemplateService.ts") },
    @{ msg = "Add geometry-aware DOCX renderer"; paths = @("server/documents/visualDocxRenderer.ts") },
    @{ msg = "Wire up export centre with new DOCX renderer"; paths = @("server/documents/exportCentreService.ts", "server/documents/exportService.ts") },
    @{ msg = "Add document ecosystem API routes"; paths = @("server/routes/documents.ts") },
    @{ msg = "Add White Paper Figma template pack"; paths = @("server/documents/template-packs/fig_white_paper_template") },
    @{ msg = "Add Project Proposal Figma template pack"; paths = @("server/documents/template-packs/fig_project_proposal_template") },
    @{ msg = "Add corporate book and proposal template packs"; paths = @("server/documents/template-packs/pack_corp_docraptor_book", "server/documents/template-packs/pack_corp_docraptor_proposal") },
    @{ msg = "Add corporate Folio and PrintCSS template packs"; paths = @("server/documents/template-packs/pack_corp_folio_casestudy", "server/documents/template-packs/pack_corp_printcss_activity", "server/documents/template-packs/pack_corp_printcss_brochure") },
    @{ msg = "Add creative brochure, lookbook, and magazine packs"; paths = @("server/documents/template-packs/pack_crea_docraptor_brochure", "server/documents/template-packs/pack_crea_folio_lookbook", "server/documents/template-packs/pack_crea_printcss_magazine") },
    @{ msg = "Add Typst news and Canary & Charcoal report packs"; paths = @("server/documents/template-packs/pack_crea_typst_news", "server/documents/template-packs/pack_crea_weasy_report") },
    @{ msg = "Add editorial architecture and timeline packs"; paths = @("server/documents/template-packs/pack_edit_folio_architecture", "server/documents/template-packs/pack_edit_paged_future", "server/documents/template-packs/pack_edit_paged_timeline", "server/documents/template-packs/pack_edit_typst_craken") },
    @{ msg = "Add executive essay, proposal, and Bookly packs"; paths = @("server/documents/template-packs/pack_exec_folio_conservation", "server/documents/template-packs/pack_exec_folio_essay", "server/documents/template-packs/pack_exec_folio_exhibition", "server/documents/template-packs/pack_exec_folio_proposal", "server/documents/template-packs/pack_exec_typst_bookly") },
    @{ msg = "Add geometric programme and quarterly report packs"; paths = @("server/documents/template-packs/pack_geom_folio_programme", "server/documents/template-packs/pack_geom_folio_quarterly", "server/documents/template-packs/pack_geom_typst_bubble", "server/documents/template-packs/pack_geom_typst_orange") },
    @{ msg = "Add technical runbook, survey, and datasheet packs"; paths = @("server/documents/template-packs/pack_tech_folio_runbook", "server/documents/template-packs/pack_tech_folio_survey", "server/documents/template-packs/pack_tech_printcss_datasheet", "server/documents/template-packs/pack_tech_typst_ineris", "server/documents/template-packs/pack_tech_typst_manual") },
    @{ msg = "Add local UK and US English spellcheck dictionaries"; paths = @("public/dictionaries") },
    @{ msg = "Add PDFium and PDF.js worker assets"; paths = @("public/pdfium.wasm", "public/pdf.worker.min.mjs") },
    @{ msg = "Add local Google Fonts catalog metadata"; paths = @("public/font-catalog") },
    @{ msg = "Add Bootstrap and Heroicons graphic packs"; paths = @("public/design-library/index.json", "public/design-library/bi-*", "public/design-library/heroicons-*") },
    @{ msg = "Add Lucide, Phosphor, and Remix graphic packs"; paths = @("public/design-library/lucide-*", "public/design-library/ph-*", "public/design-library/ri-*") },
    @{ msg = "Add Material Symbols and Tabler graphic packs"; paths = @("public/design-library/material-symbols-*", "public/design-library/tabler-*") },
    @{ msg = "Add document schema and runtime tests"; paths = @("server/documents.test.ts", "server/documentsSchemaRegression.test.ts", "server/documentRuntime.test.ts", "server/projectDocumentData.test.ts") },
    @{ msg = "Add editorial, design library, and hardening tests"; paths = @("server/editorialComposition.test.ts", "server/designLibrary.test.ts", "server/runtimeFonts.test.ts", "server/level9Hardening.test.ts", "server/phase2.test.ts", "server/phase6.test.ts") },
    @{ msg = "Add document API client and font helpers"; paths = @("src/lib/documentsApi.ts", "src/lib/exportCapabilities.ts", "src/lib/fontCatalogTypes.ts", "src/lib/runtimeFonts.ts", "src/lib/lazyWithRetry.ts", "src/lib/navigationGuardBridge.ts") },
    @{ msg = "Update app layout, routing, and cursor utils"; paths = @("src/App.tsx", "src/components/app/AppLayout.tsx", "src/components/app/appLayoutContext.ts", "src/components/app/AppShell.tsx", "src/context/ProjectContext.tsx", "src/components/cursor/CustomCursorProvider.tsx", "src/components/cursor/cursorUtils.ts", "src/components/effects/GlobalDotGrid.tsx", "src/components/app/phase2/ExportFormatCard.tsx") },
    @{ msg = "Update Brief Studio, Overview, and Workspace pages"; paths = @("src/pages/app/BriefStudioPage.tsx", "src/pages/app/ProjectOverviewPage.tsx", "src/pages/app/WorkspacePage.tsx") },
    @{ msg = "Update Template Gallery and add Template Designer"; paths = @("src/pages/app/TemplateGalleryPage.tsx", "src/pages/app/TemplateDesignerPage.tsx", "src/components/documents/CustomTemplateDesignerModal.tsx", "src/components/documents/DesignThumbnail.tsx") },
    @{ msg = "Update Document Studio, Version History, and Export Centre"; paths = @("src/pages/app/DocumentStudioPage.tsx", "src/pages/app/DocumentVersionHistoryPage.tsx", "src/pages/app/ExportCentrePage.tsx", "src/components/documents/DocumentGenerationWizard.tsx", "src/components/documents/DocumentArrangementPanel.tsx", "src/components/documents/ExportDialog.tsx") },
    @{ msg = "Update PdfEditorPage and editor chrome styles"; paths = @("src/pages/app/PdfEditorPage.tsx", "src/components/documents/visualEditorChrome.css", "src/components/documents/VisualDocumentPreviewView.tsx") },
    @{ msg = "Add Tiptap extensions and markup preservation"; paths = @("src/components/documents/tiptap", "src/components/documents/preserveEditorialMarkup.ts") },
    @{ msg = "Add Web Worker spellcheck engine"; paths = @("src/components/documents/spellcheck") },
    @{ msg = "Add object geometry, vector, and mask helpers"; paths = @("src/components/documents/pageObjectGeometry.ts", "src/components/documents/editableVector.ts", "src/components/documents/frameMasks.ts", "src/components/documents/nativeElements.ts") },
    @{ msg = "Add design library catalog and Iconify grid"; paths = @("src/components/documents/designLibraryCatalog.ts", "src/components/documents/iconifyLibrary.ts", "src/components/documents/DesignCatalogGrid.tsx") },
    @{ msg = "Add FontPicker modal with live font previews"; paths = @("src/components/documents/FontPicker.tsx") },
    @{ msg = "Add shared ribbon primitives and tab bar"; paths = @("src/components/documents/VisualRibbonPrimitives.tsx", "src/components/documents/EditorRibbon.tsx") },
    @{ msg = "Add Home, Insert, and Layout ribbons"; paths = @("src/components/documents/VisualHomeRibbon.tsx", "src/components/documents/VisualInsertRibbon.tsx", "src/components/documents/VisualLayoutRibbon.tsx") },
    @{ msg = "Add Review and View ribbons and Find bar"; paths = @("src/components/documents/VisualReviewRibbon.tsx", "src/components/documents/VisualViewRibbon.tsx", "src/components/documents/VisualFindReplaceBar.tsx") },
    @{ msg = "Add left library sidebar and page thumbnails"; paths = @("src/components/documents/CanvaLeftSidebar.tsx", "src/components/documents/VisualPageSidebar.tsx") },
    @{ msg = "Add properties panel with text and object shadows"; paths = @("src/components/documents/CanvaPropertiesPanel.tsx") },
    @{ msg = "Add pagination, history, stats, and status bar"; paths = @("src/components/documents/visualPagination.ts", "src/components/documents/visualHistory.ts", "src/components/documents/visualStatsAndSearch.ts", "src/components/documents/VisualStatusBar.tsx") },
    @{ msg = "Update VisualDocumentStudioView editor workspace"; paths = @("src/components/documents/VisualDocumentStudioView.tsx") },
    @{ msg = "Add font, iconify, and PDFium asset scripts"; paths = @("scripts/import-google-fonts.mjs", "scripts/import-iconify.mjs", "scripts/prepare-pdfium.mjs") },
    @{ msg = "Add document and editor verification scripts"; paths = @("scripts/verify-design-library.ts", "scripts/verify-editor-refinement.ts", "scripts/verify-editorial-editor.ts", "scripts/verify-font-editor.ts", "scripts/verify-font-rendering.ts", "scripts/verify-level9-integration.mjs", "scripts/verify-level9-nav-and-ollama.mjs", "scripts/verify-native-template-matrix.ts", "scripts/verify-object-export.py", "scripts/verify-object-manipulation.ts") },
    @{ msg = "Update ecosystem checklist and paced push script"; paths = @("Document-ecosystem-checklist.md", "scripts/paced-git-push.ps1") }
)

$PendingCommits = @()
foreach ($b in $Batches) {
    $matched = @()
    foreach ($p in $b.paths) {
        if (Test-ForbiddenPath $p) { continue }
        $statusLines = git status --porcelain -- $p 2>$null
        if ($statusLines) {
            foreach ($line in $statusLines) {
                $rel = $line.Substring(3).Trim('"')
                if ($rel -match ' -> ') { $rel = ($rel -split ' -> ')[-1] }
                if (-not (Test-ForbiddenPath $rel)) {
                    $matched += $p
                    break
                }
            }
        }
    }
    if ($matched.Count -gt 0) {
        $PendingCommits += @{ msg = $b.msg; paths = $matched }
    }
}

$Total = $PendingCommits.Count
if ($Total -eq 0) {
    Write-Host "No eligible changes to commit." -ForegroundColor Yellow
    exit 0
}

$IntervalSeconds = [math]::Max(0, [int][math]::Floor(($DurationMinutes * 60) / [math]::Max(1, $Total - 1)))
Write-Host ("Prepared {0} commits across {1} minutes (~{2}s interval). Remote: {3}/{4}" -f $Total, $DurationMinutes, $IntervalSeconds, $Remote, $Branch) -ForegroundColor Cyan

for ($i = 0; $i -lt $Total; $i++) {
    $c = $PendingCommits[$i]
    $idx = $i + 1
    $stamp = Get-Date -Format "HH:mm:ss"

    if ($DryRun) {
        Write-Host ("[{0}/{1}] {2} | DRY-RUN: {3} ({4})" -f $idx, $Total, $stamp, $c.msg, ($c.paths -join ", "))
        continue
    }

    git reset | Out-Null
    foreach ($p in $c.paths) {
        git add -- $p
    }

    # Verify nothing forbidden got staged
    $staged = git diff --cached --name-only
    $safeStaged = @()
    foreach ($s in $staged) {
        if (Test-ForbiddenPath $s) {
            git reset HEAD -- $s | Out-Null
            Write-Warning "Unstaged forbidden/oversized file: $s"
        } else {
            $safeStaged += $s
        }
    }

    if ($safeStaged.Count -eq 0) {
        Write-Host ("[{0}/{1}] {2} | Skipped (nothing staged): {3}" -f $idx, $Total, $stamp, $c.msg) -ForegroundColor DarkGray
        continue
    }

    git commit -m $c.msg | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "git commit failed at batch $idx ($($c.msg))"
    }
    Write-Host ("[{0}/{1}] {2} | Committed ({3} files): {4}" -f $idx, $Total, $stamp, $safeStaged.Count, $c.msg) -ForegroundColor Green

    $isLast = ($i -eq $Total - 1)
    if (($idx % $PushEvery -eq 0) -or $isLast) {
        git push -u $Remote $Branch
        if ($LASTEXITCODE -ne 0) {
            throw "git push failed at batch $idx"
        }
        Write-Host ("[{0}/{1}] Pushed to {2}/{3}" -f $idx, $Total, $Remote, $Branch) -ForegroundColor Cyan
    }

    if (-not $isLast -and $IntervalSeconds -gt 0) {
        Start-Sleep -Seconds $IntervalSeconds
    }
}

Write-Host "All $Total commits processed." -ForegroundColor Green
