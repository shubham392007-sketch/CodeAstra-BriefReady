import "dotenv/config";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "./supabase.js";

export interface TestAuthSession {
  token: string;
  user: {
    id: string;
    email: string;
    displayName: string;
  };
  cleanup: () => Promise<void>;
}

export async function createSupabaseTestUser(
  displayName = "Test Freelancer",
  emailPrefix = "test-user"
): Promise<TestAuthSession> {
  const supabaseUrl = (process.env.SUPABASE_URL || "").trim();
  const publishableKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ""
  ).trim();

  if (!supabaseUrl || !publishableKey) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured for backend tests."
    );
  }

  const admin = getSupabaseAdminClient();
  const unique = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
  const cleanPrefix = emailPrefix.replace(/[^a-z0-9._-]/gi, "-").toLowerCase();
  const email = `${cleanPrefix}-${unique}@briefready-test.local`;
  const password = `TestPass!${crypto.randomBytes(6).toString("hex")}`;

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: displayName },
  });
  if (createErr || !created.user) {
    throw new Error(
      `Failed to create Supabase test user: ${createErr?.message || "unknown error"}`
    );
  }

  const userId = created.user.id;
  const client = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: signedIn, error: signInErr } =
    await client.auth.signInWithPassword({ email, password });
  if (signInErr || !signedIn.session?.access_token) {
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    throw new Error(
      `Failed to sign in Supabase test user: ${signInErr?.message || "no access_token"}`
    );
  }

  return {
    token: signedIn.session.access_token,
    user: {
      id: userId,
      email,
      displayName,
    },
    cleanup: async () => {
      await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    },
  };
}
