import "dotenv/config";
import {
  DEMO_CATALOG_VERSION,
  DEMO_FREELANCERS,
  DEMO_OPPORTUNITIES,
} from "../server/data/marketplaceDemoCatalog.js";
import { getDb, isPostgresAuthoritative } from "../server/db.js";

async function main() {
  const cleanOnly = process.argv.includes("--clean");
  if (!isPostgresAuthoritative()) {
    console.log(
      `[seedMarketplaceDemo] Non-PostgreSQL mode active. Server-side catalog v${DEMO_CATALOG_VERSION} ready (${DEMO_OPPORTUNITIES.length} opportunities, ${DEMO_FREELANCERS.length} freelancers).`
    );
    return;
  }

  const db = getDb();
  if (cleanOnly) {
    await db.prepare("DELETE FROM marketplace_demo_catalog").run();
    console.log("[seedMarketplaceDemo] Cleaned marketplace_demo_catalog.");
    return;
  }

  const now = new Date().toISOString();
  for (const opp of DEMO_OPPORTUNITIES) {
    await db
      .prepare(
        `INSERT INTO marketplace_demo_catalog
           (demo_catalog_id, entity_type, demo_category, demo_version, is_demo, payload_json, updated_at)
         VALUES (?, 'opportunity', ?, ?, TRUE, ?::jsonb, ?)
         ON CONFLICT (demo_catalog_id) DO UPDATE SET
           demo_category = excluded.demo_category,
           demo_version = excluded.demo_version,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      )
      .run(opp.demoCatalogId, opp.demoCategory, opp.demoVersion, JSON.stringify(opp), now);
  }

  for (const fl of DEMO_FREELANCERS) {
    await db
      .prepare(
        `INSERT INTO marketplace_demo_catalog
           (demo_catalog_id, entity_type, demo_category, demo_version, is_demo, payload_json, updated_at)
         VALUES (?, 'freelancer', ?, ?, TRUE, ?::jsonb, ?)
         ON CONFLICT (demo_catalog_id) DO UPDATE SET
           demo_category = excluded.demo_category,
           demo_version = excluded.demo_version,
           payload_json = excluded.payload_json,
           updated_at = excluded.updated_at`
      )
      .run(fl.demoCatalogId, fl.demoCategory, fl.demoVersion, JSON.stringify(fl), now);
  }

  console.log(
    `[seedMarketplaceDemo] Synced ${DEMO_OPPORTUNITIES.length} opportunities and ${DEMO_FREELANCERS.length} freelancers (version ${DEMO_CATALOG_VERSION}).`
  );
}

main().catch((err) => {
  console.error("[seedMarketplaceDemo] Failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
