import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import pg from "pg";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getAllVisualDesignTemplates } from "../documents/visualTemplatesRegistry.js";
import { getTemplatePackById } from "../documents/templatePackLoader.js";
import { DESIGN_ELEMENTS } from "../../src/components/documents/designLibraryCatalog.js";

const BUCKET_CATALOG = "briefready-catalog";
const DEFAULT_POOLER_HOST = "aws-1-ap-northeast-2.pooler.supabase.com";

function sha256Hex(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function guessContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".webp") return "image/webp";
  if (ext === ".css") return "text/css";
  if (ext === ".html") return "text/html";
  if (ext === ".json") return "application/json";
  if (ext === ".woff2") return "font/woff2";
  if (ext === ".woff") return "font/woff";
  if (ext === ".ttf") return "font/ttf";
  if (ext === ".txt") return "text/plain";
  return "application/octet-stream";
}

async function connectPg(): Promise<pg.Client> {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is missing.");
  const parsed = new URL(dbUrl);
  const ref = parsed.hostname.replace(/^db\./, "").replace(/\.supabase\.co$/, "");
  const client = new pg.Client({
    host: process.env.SUPABASE_DB_POOLER_HOST || DEFAULT_POOLER_HOST,
    port: Number(process.env.SUPABASE_DB_POOLER_PORT || 5432),
    database: parsed.pathname.replace(/^\//, "") || "postgres",
    user: `postgres.${ref}`,
    password: decodeURIComponent(parsed.password),
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  return client;
}

async function ensureCatalogBucket(sb: SupabaseClient): Promise<void> {
  const { data: buckets } = await sb.storage.listBuckets();
  const exists = buckets?.some((b) => b.name === BUCKET_CATALOG);
  if (!exists) {
    const { error } = await sb.storage.createBucket(BUCKET_CATALOG, {
      public: true,
      fileSizeLimit: 25 * 1024 * 1024,
    });
    if (error && !/already exists/i.test(error.message)) {
      throw new Error(`Failed to create ${BUCKET_CATALOG}: ${error.message}`);
    }
  }
}

async function uploadCatalogAssetDedup(
  pgClient: pg.Client,
  sb: SupabaseClient,
  seenShas: Set<string>,
  buf: Buffer,
  storagePath: string,
  contentType: string,
  licenseInfo = ""
): Promise<string> {
  const sha = sha256Hex(buf);
  if (seenShas.has(sha)) return sha;

  const existing = await pgClient.query<{ sha256: string }>(
    "SELECT sha256 FROM public.catalog_assets WHERE sha256 = $1",
    [sha]
  );
  if (existing.rowCount && existing.rowCount > 0) {
    seenShas.add(sha);
    return sha;
  }

  const { error } = await sb.storage.from(BUCKET_CATALOG).upload(storagePath, buf, {
    contentType,
    upsert: true,
    cacheControl: "31536000",
  });
  if (error) {
    throw new Error(`Upload failed (${storagePath}): ${error.message}`);
  }

  await pgClient.query(
    `INSERT INTO public.catalog_assets (sha256, storage_bucket, storage_path, content_type, byte_size, license_info)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (sha256) DO NOTHING`,
    [sha, BUCKET_CATALOG, storagePath, contentType, buf.length, licenseInfo]
  );
  seenShas.add(sha);
  return sha;
}

async function migrateTemplates(
  pgClient: pg.Client,
  sb: SupabaseClient,
  seenShas: Set<string>
): Promise<number> {
  const designs = getAllVisualDesignTemplates();
  const packsDir = path.resolve(process.cwd(), "server", "documents", "template-packs");

  for (const d of designs) {
    const pack = getTemplatePackById(d.id);
    const packDir = path.join(packsDir, d.id);
    let previewSha: string | null = null;
    let layoutSha: string | null = null;
    let themeCss = "";
    let licenseInfo = d.provenance?.license || "";

    if (fs.existsSync(packDir)) {
      const licPath = path.join(packDir, "license.txt");
      if (fs.existsSync(licPath)) {
        licenseInfo = fs.readFileSync(licPath, "utf8").slice(0, 2000);
      }
      const cssPath = path.join(packDir, "styles", "theme.css");
      if (fs.existsSync(cssPath)) {
        themeCss = fs.readFileSync(cssPath, "utf8");
      }
      const layoutPath = path.join(packDir, "layouts", "template.html");
      if (fs.existsSync(layoutPath)) {
        const buf = fs.readFileSync(layoutPath);
        layoutSha = await uploadCatalogAssetDedup(
          pgClient,
          sb,
          seenShas,
          buf,
          `templates/sha256/${sha256Hex(buf)}.html`,
          "text/html",
          licenseInfo
        );
      }
      const prevDir = path.join(packDir, "previews");
      if (fs.existsSync(prevDir)) {
        const prevFiles = fs.readdirSync(prevDir).filter((f) => /\.(png|jpe?g|webp)$/i.test(f));
        if (prevFiles[0]) {
          const buf = fs.readFileSync(path.join(prevDir, prevFiles[0]));
          const ext = path.extname(prevFiles[0]).toLowerCase();
          previewSha = await uploadCatalogAssetDedup(
            pgClient,
            sb,
            seenShas,
            buf,
            `templates/sha256/${sha256Hex(buf)}${ext}`,
            guessContentType(prevFiles[0]),
            licenseInfo
          );
        }
      }
      const assetsDir = path.join(packDir, "assets");
      if (fs.existsSync(assetsDir)) {
        for (const af of fs.readdirSync(assetsDir)) {
          const full = path.join(assetsDir, af);
          if (!fs.statSync(full).isFile()) continue;
          const buf = fs.readFileSync(full);
          const ext = path.extname(af).toLowerCase() || ".bin";
          await uploadCatalogAssetDedup(
            pgClient,
            sb,
            seenShas,
            buf,
            `templates/sha256/${sha256Hex(buf)}${ext}`,
            guessContentType(af),
            licenseInfo
          );
        }
      }
    }

    await pgClient.query(
      `INSERT INTO public.visual_designs
         (id, name, category, source_type, creation_supported, manifest_json, composition_config_json, provenance_json, license_info, preview_asset_sha256, layout_asset_sha256, theme_css, version, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         source_type = EXCLUDED.source_type,
         creation_supported = EXCLUDED.creation_supported,
         manifest_json = EXCLUDED.manifest_json,
         composition_config_json = EXCLUDED.composition_config_json,
         provenance_json = EXCLUDED.provenance_json,
         license_info = EXCLUDED.license_info,
         preview_asset_sha256 = COALESCE(EXCLUDED.preview_asset_sha256, public.visual_designs.preview_asset_sha256),
         layout_asset_sha256 = COALESCE(EXCLUDED.layout_asset_sha256, public.visual_designs.layout_asset_sha256),
         theme_css = CASE WHEN EXCLUDED.theme_css <> '' THEN EXCLUDED.theme_css ELSE public.visual_designs.theme_css END,
         version = EXCLUDED.version,
         updated_at = NOW()`,
      [
        d.id,
        d.name,
        d.category || "general",
        d.sourceKind || "pack",
        Boolean((d as { creationSupported?: boolean }).creationSupported ?? true),
        JSON.stringify(pack?.manifest ?? d),
        JSON.stringify({
          customization: d.customization,
          pageDimensions: d.pageDimensions,
          orientation: d.orientation,
        }),
        JSON.stringify(d.provenance ?? {}),
        licenseInfo,
        previewSha,
        layoutSha,
        themeCss,
        d.version || "1.0",
      ]
    );
  }
  return designs.length;
}

async function migrateGraphics(
  pgClient: pg.Client,
  sb: SupabaseClient,
  seenShas: Set<string>
): Promise<number> {
  const dir = path.resolve(process.cwd(), "public", "design-library");
  const idxRaw = fs.readFileSync(path.join(dir, "index.json"));
  const idxGz = zlib.gzipSync(idxRaw);
  await uploadCatalogAssetDedup(
    pgClient,
    sb,
    seenShas,
    idxGz,
    "design-library/index.json.gz",
    "application/gzip",
    "Mixed OSI-approved icon licenses (ISC, MIT, Apache-2.0)"
  );

  const payload = JSON.parse(idxRaw.toString("utf8")) as {
    sources: Record<string, { name: string; author: string; license: string; url: string }>;
    index: Array<[string, string, string, string, Array<[string, string]>]>;
  };

  // Upload compressed shard files
  const shardFiles = [...new Set(payload.index.map((e) => e[1]))];
  const shardShaMap = new Map<string, string>();
  for (const shard of shardFiles) {
    const raw = fs.readFileSync(path.join(dir, shard));
    const gz = zlib.gzipSync(raw);
    const col = shard.replace(/-\d+\.json$/, "");
    const lic = payload.sources[col]?.license || "OSI";
    const sha = await uploadCatalogAssetDedup(
      pgClient,
      sb,
      seenShas,
      gz,
      `design-library/${shard}.gz`,
      "application/gzip",
      lic
    );
    shardShaMap.set(shard, sha);
  }

  // Batch upsert all 40,306 graphics rows
  const batchSize = 1000;
  for (let i = 0; i < payload.index.length; i += batchSize) {
    const slice = payload.index.slice(i, i + batchSize);
    const ids: string[] = [];
    const cols: string[] = [];
    const names: string[] = [];
    const cats: string[] = [];
    const tags: string[] = [];
    const lics: string[] = [];
    const shards: string[] = [];
    const paths: string[] = [];
    const shas: string[] = [];

    for (const [id, shard, name, keywords, aliases] of slice) {
      const col = aliases?.[0]?.[0] || id.split(":")[0] || "lucide";
      const search = `${name} ${keywords}`.toLowerCase();
      const category = /\b(arrow|chevron|direction|caret)\b/.test(search)
        ? "arrows"
        : /\b(mail|chat|message|phone|comment)\b/.test(search)
        ? "communication"
        : /\b(code|computer|device|server|cloud|network)\b/.test(search)
        ? "technology"
        : /\b(chart|office|business|finance|document|briefcase)\b/.test(search)
        ? "business"
        : "decorative";
      const lic = payload.sources[col]?.license || "ISC";
      ids.push(id);
      cols.push(col);
      names.push(name);
      cats.push(category);
      tags.push(JSON.stringify(search.split(/[\s-]+/).filter(Boolean)));
      lics.push(lic);
      shards.push(shard);
      paths.push(`design-library/${shard}.gz`);
      shas.push(shardShaMap.get(shard) || "");
    }

    await pgClient.query(
      `INSERT INTO public.design_graphics (id, collection, name, category, tags_json, license_info, shard_key, storage_path, sha256)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::jsonb[], $6::text[], $7::text[], $8::text[], $9::text[])
       ON CONFLICT (id) DO UPDATE SET
         collection = EXCLUDED.collection,
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         tags_json = EXCLUDED.tags_json,
         license_info = EXCLUDED.license_info,
         shard_key = EXCLUDED.shard_key,
         storage_path = EXCLUDED.storage_path,
         sha256 = EXCLUDED.sha256`,
      [ids, cols, names, cats, tags, lics, shards, paths, shas]
    );
  }
  return payload.index.length;
}

async function migrateElements(pgClient: pg.Client): Promise<number> {
  const ids: string[] = [];
  const cats: string[] = [];
  const labels: string[] = [];
  const kws: string[] = [];
  const defs: string[] = [];
  const svgs: string[] = [];

  for (const el of DESIGN_ELEMENTS) {
    ids.push(el.id);
    cats.push(el.category);
    labels.push(el.label);
    kws.push(JSON.stringify(el.keywords ?? []));
    defs.push(JSON.stringify(el));
    svgs.push(el.previewSvg || "");
  }

  await pgClient.query(
    `INSERT INTO public.design_elements (id, category, label, keywords_json, definition_json, preview_svg)
     SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::jsonb[], $5::jsonb[], $6::text[])
     ON CONFLICT (id) DO UPDATE SET
       category = EXCLUDED.category,
       label = EXCLUDED.label,
       keywords_json = EXCLUDED.keywords_json,
       definition_json = EXCLUDED.definition_json,
       preview_svg = EXCLUDED.preview_svg`,
    [ids, cats, labels, kws, defs, svgs]
  );
  return DESIGN_ELEMENTS.length;
}

async function migrateGoogleFonts(
  pgClient: pg.Client,
  sb: SupabaseClient,
  seenShas: Set<string>
): Promise<{ families: number; faces: number }> {
  const catalogPath = path.resolve(process.cwd(), "public", "font-catalog", "index.json");
  const raw = fs.readFileSync(catalogPath);
  const gz = zlib.gzipSync(raw);
  await uploadCatalogAssetDedup(
    pgClient,
    sb,
    seenShas,
    gz,
    "font-catalog/index.json.gz",
    "application/gzip",
    "OFL / Apache-2.0 / UFL (per-family metadata)"
  );

  const parsed = JSON.parse(raw.toString("utf8")) as {
    revision: string;
    families: Array<{
      id: string;
      name: string;
      designer?: string;
      categories: string[];
      scripts: string[];
      axes: unknown[];
      faces: Array<{ style: string; weight: number; sha: string; tags: string[] }>;
      notices: unknown[];
      license: string;
    }>;
  };

  const batchSize = 500;
  let totalFaces = 0;

  for (let i = 0; i < parsed.families.length; i += batchSize) {
    const slice = parsed.families.slice(i, i + batchSize);
    const ids: string[] = [];
    const names: string[] = [];
    const designers: string[] = [];
    const cats: string[] = [];
    const scripts: string[] = [];
    const axes: string[] = [];
    const fCounts: number[] = [];
    const facesJson: string[] = [];
    const notices: string[] = [];
    const lics: string[] = [];
    const revs: string[] = [];

    const faceIds: string[] = [];
    const faceFamIds: string[] = [];
    const faceStyles: string[] = [];
    const faceWeights: number[] = [];
    const faceShas: string[] = [];
    const faceTags: string[] = [];

    for (const fam of slice) {
      ids.push(fam.id);
      names.push(fam.name);
      designers.push(fam.designer || "");
      cats.push(JSON.stringify(fam.categories || []));
      scripts.push(JSON.stringify(fam.scripts || []));
      axes.push(JSON.stringify(fam.axes || []));
      fCounts.push(fam.faces?.length || 0);
      facesJson.push(JSON.stringify(fam.faces || []));
      notices.push(JSON.stringify(fam.notices || []));
      lics.push(fam.license || "OFL");
      revs.push(parsed.revision || "");

      for (let fi = 0; fi < (fam.faces || []).length; fi++) {
        const f = fam.faces[fi];
        faceIds.push(`${fam.id}:${f.style}:${f.weight}:${f.sha.slice(0, 12)}:${fi}`);
        faceFamIds.push(fam.id);
        faceStyles.push(f.style);
        faceWeights.push(f.weight);
        faceShas.push(f.sha);
        faceTags.push(JSON.stringify(f.tags || []));
        totalFaces++;
      }
    }

    await pgClient.query(
      `INSERT INTO public.google_fonts_catalog (id, name, designer, categories_json, scripts_json, axes_json, faces_count, faces_json, notices_json, license, revision)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::jsonb[], $5::jsonb[], $6::jsonb[], $7::int[], $8::jsonb[], $9::jsonb[], $10::text[], $11::text[])
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         designer = EXCLUDED.designer,
         categories_json = EXCLUDED.categories_json,
         scripts_json = EXCLUDED.scripts_json,
         axes_json = EXCLUDED.axes_json,
         faces_count = EXCLUDED.faces_count,
         faces_json = EXCLUDED.faces_json,
         notices_json = EXCLUDED.notices_json,
         license = EXCLUDED.license,
         revision = EXCLUDED.revision`,
      [ids, names, designers, cats, scripts, axes, fCounts, facesJson, notices, lics, revs]
    );

    if (faceIds.length > 0) {
      await pgClient.query(
        `INSERT INTO public.google_font_faces (id, family_id, style, weight, sha256, tags_json)
         SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::int[], $5::text[], $6::jsonb[])
         ON CONFLICT (id) DO UPDATE SET
           style = EXCLUDED.style,
           weight = EXCLUDED.weight,
           sha256 = EXCLUDED.sha256,
           tags_json = EXCLUDED.tags_json`,
        [faceIds, faceFamIds, faceStyles, faceWeights, faceShas, faceTags]
      );
    }
  }

  return { families: parsed.families.length, faces: totalFaces };
}

async function main() {
  const pgClient = await connectPg();
  const sb = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const seenShas = new Set<string>();

  try {
    await ensureCatalogBucket(sb);
    console.log("Bucket ready:", BUCKET_CATALOG);

    const tCount = await migrateTemplates(pgClient, sb, seenShas);
    console.log("Migrated visual_designs:", tCount);

    const gCount = await migrateGraphics(pgClient, sb, seenShas);
    console.log("Migrated design_graphics:", gCount);

    const eCount = await migrateElements(pgClient);
    console.log("Migrated design_elements:", eCount);

    const fCounts = await migrateGoogleFonts(pgClient, sb, seenShas);
    console.log("Migrated google_fonts_catalog:", fCounts);

    const verify = await pgClient.query(`
      SELECT
        (SELECT count(*)::int FROM public.visual_designs) AS templates,
        (SELECT count(*)::int FROM public.design_graphics) AS graphics,
        (SELECT count(*)::int FROM public.design_elements) AS elements,
        (SELECT count(*)::int FROM public.google_fonts_catalog) AS font_families,
        (SELECT count(*)::int FROM public.google_font_faces) AS font_faces,
        (SELECT count(*)::int FROM public.catalog_assets) AS catalog_assets,
        pg_database_size(current_database())::bigint AS db_bytes,
        (SELECT coalesce(sum((metadata->>'size')::bigint),0)::bigint FROM storage.objects) AS storage_bytes
    `);
    const row = verify.rows[0];
    console.log("VERIFIED SUPABASE COUNTS:", JSON.stringify({
      ...row,
      dbMb: Number((Number(row.db_bytes) / (1024 * 1024)).toFixed(2)),
      storageMb: Number((Number(row.storage_bytes) / (1024 * 1024)).toFixed(2)),
      dbRemainingPct: Number((100 - (Number(row.db_bytes) / (500 * 1024 * 1024)) * 100).toFixed(2)),
      storageRemainingPct: Number((100 - (Number(row.storage_bytes) / (1024 * 1024 * 1024)) * 100).toFixed(2)),
    }, null, 2));
  } finally {
    await pgClient.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
