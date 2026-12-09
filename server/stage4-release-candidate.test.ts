import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { buildPgSslConfig, resolveSupabaseCaCert } from "./cloudSync.js";
import { runProductionPreflight } from "./scripts/preflight.js";

const SAMPLE_VALID_PEM = [
  "-----BEGIN CERTIFICATE-----",
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtestbase64validbody==",
  "-----END CERTIFICATE-----",
].join("\n");

test("Stage 4 CA Cert Validation: accepts inline PEM and .crt file paths, rejects missing or malformed certs", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-ca-"));
  const certFile = path.join(tmpDir, "prod-ca-2021.crt");
  fs.writeFileSync(certFile, SAMPLE_VALID_PEM, "utf8");

  try {
    // Inline PEM with escaped newlines
    const escapedInline = SAMPLE_VALID_PEM.replace(/\n/g, "\\n");
    const cfgInline = buildPgSslConfig({
      NODE_ENV: "production",
      SUPABASE_DB_CA_CERT: escapedInline,
    });
    assert.equal(cfgInline.rejectUnauthorized, true);
    assert.equal(cfgInline.ca, SAMPLE_VALID_PEM);

    // Explicit file path
    const cfgPath = buildPgSslConfig({
      NODE_ENV: "production",
      SUPABASE_DB_CA_CERT: certFile,
    });
    assert.equal(cfgPath.rejectUnauthorized, true);
    assert.equal(cfgPath.ca, SAMPLE_VALID_PEM);

    // Missing file path fails closed
    assert.throws(
      () =>
        buildPgSslConfig({
          NODE_ENV: "production",
          SUPABASE_DB_CA_CERT: path.join(tmpDir, "nonexistent.crt"),
        }),
      /does not exist|invalid PEM/i
    );

    // Malformed PEM fails closed
    assert.throws(
      () => resolveSupabaseCaCert("-----BEGIN CERTIFICATE-----\nnot$valid\n-----END CERTIFICATE-----"),
      /Malformed SUPABASE_DB_CA_CERT/i
    );
    assert.throws(
      () => resolveSupabaseCaCert("-----BEGIN CERTIFICATE-----\nABC"),
      /Malformed SUPABASE_DB_CA_CERT/i
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Stage 4 Preflight Validator: validates complete production config without exposing any secret values", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-preflight-"));
  const certFile = path.join(tmpDir, "prod-ca-2021.crt");
  fs.writeFileSync(certFile, SAMPLE_VALID_PEM, "utf8");

  const secretEncKey = "super-secret-production-encryption-key-64chars-0001";
  const secretSarvam = "sk_sarvam_ultra_secret_value_do_not_leak";
  const secretSupa = "sb_secret_ultra_secret_value_do_not_leak";
  const secretResend = "re_ultra_secret_value_do_not_leak";
  const dbPass = "DbSecretPass987654";

  try {
    const validReport = runProductionPreflight({
      NODE_ENV: "production",
      RENDER: "true",
      BRIEFREADY_CLOUD_DEPLOYMENT: "true",
      BRIEFREADY_ENCRYPTION_KEY: secretEncKey,
      BRIEFREADY_ALLOWED_ORIGIN: "https://app.briefready.example",
      BRIEFREADY_TRUST_PROXY_HOPS: "1",
      BRIEFREADY_DATA_DIR: "/var/data",
      BRIEFREADY_DB_PATH: "/var/data/briefready.db",
      BRIEFREADY_CHROMA_DIR: "/var/data/chroma",
      SUPABASE_URL: "https://projref123.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "sb_publishable_public_ok_123",
      SUPABASE_SECRET_KEY: secretSupa,
      DATABASE_URL: `postgresql://postgres:${dbPass}@db.projref123.supabase.co:5432/postgres`,
      SUPABASE_DB_CA_CERT: certFile,
      SARVAM_API_KEY: secretSarvam,
      SARVAM_API_BASE_URL: "https://api.sarvam.ai",
      RESEND_API_KEY: secretResend,
      RESEND_FROM_EMAIL: "BriefReady <noreply@briefready.example>",
      APP_BASE_URL: "https://app.briefready.example",
      VITE_SUPABASE_URL: "https://projref123.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_public_ok_123",
      VITE_APP_ORIGIN: "https://app.briefready.example",
      VITE_API_BASE_URL: "https://api.briefready.example",
    });

    assert.equal(validReport.ok, true, JSON.stringify(validReport.issues));
    assert.equal(validReport.summary.errors, 0);
    assert.equal(validReport.summary.strictTlsEnabled, true);
    assert.equal(validReport.summary.cloudOfflineDisabled, true);

    const serialized = JSON.stringify(validReport);
    for (const secret of [secretEncKey, secretSarvam, secretSupa, secretResend, dbPass]) {
      assert.equal(
        serialized.includes(secret),
        false,
        "Preflight output must never print secret values"
      );
    }

    // Broken config catches insecure/missing settings cleanly
    const brokenReport = runProductionPreflight({
      NODE_ENV: "production",
      BRIEFREADY_ENCRYPTION_KEY: "short",
      BRIEFREADY_ALLOWED_ORIGIN: "http://localhost:5173",
      APP_BASE_URL: "http://localhost:5173",
      DATABASE_URL: "postgresql://postgres:x@db.projref123.supabase.co:5432/postgres",
      VITE_SUPABASE_PUBLISHABLE_KEY: secretSupa,
      SUPABASE_SECRET_KEY: secretSupa,
    });
    assert.equal(brokenReport.ok, false);
    assert.ok(brokenReport.summary.errors >= 5);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
