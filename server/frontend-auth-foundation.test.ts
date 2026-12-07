import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { AuthChangeEvent, Session, SupabaseClient } from "@supabase/supabase-js";
import {
  APPROVED_AUTH_REDIRECT_PATHS,
  getAuthCallbackRedirectUrl,
  getEmailVerifyRedirectUrl,
  getFrontendOrigin,
  getPasswordResetRedirectUrl,
  isApprovedRedirectPath,
} from "../src/lib/authRedirect.ts";
import {
  SUPABASE_AUTH_OPTIONS,
  createSupabaseBrowserClient,
  validateSupabaseBrowserEnv,
} from "../src/lib/supabaseClient.ts";
import {
  signInWithGitHubOAuth,
  signInWithGoogleOAuth,
  subscribeToAuthState,
} from "../src/lib/supabaseAuth.ts";

test("Phase 2.1: Missing or placeholder Vite Supabase env variables are detected", () => {
  const missingBoth = validateSupabaseBrowserEnv({});
  assert.equal(missingBoth.ok, false);
  assert.deepEqual(missingBoth.missing, [
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
  ]);
  assert.equal(createSupabaseBrowserClient({}), null);

  const placeholder = validateSupabaseBrowserEnv({
    VITE_SUPABASE_URL: "https://your-project-ref.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_your_publishable_key",
  });
  assert.equal(placeholder.ok, false);
  assert.deepEqual(placeholder.missing, [
    "VITE_SUPABASE_URL",
    "VITE_SUPABASE_PUBLISHABLE_KEY",
  ]);
});

test("Phase 2.1: PKCE flow and publishable Supabase browser client initialization", () => {
  assert.equal(SUPABASE_AUTH_OPTIONS.flowType, "pkce");
  assert.equal(SUPABASE_AUTH_OPTIONS.persistSession, true);
  assert.equal(SUPABASE_AUTH_OPTIONS.autoRefreshToken, true);
  assert.equal(SUPABASE_AUTH_OPTIONS.detectSessionInUrl, true);

  const client = createSupabaseBrowserClient({
    VITE_SUPABASE_URL: "https://example-ref.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example_key",
  });
  assert.ok(client !== null);
});

test("Phase 2.1: Redirect configuration supports dev, production origin, and blocks unapproved paths", () => {
  assert.equal(
    getFrontendOrigin({ isDev: true }),
    "http://localhost:5173"
  );
  assert.equal(
    getFrontendOrigin({
      configuredOrigin: "https://app.briefready.io/",
      isDev: false,
    }),
    "https://app.briefready.io"
  );
  assert.throws(() => getFrontendOrigin({ isDev: false }));

  assert.equal(
    getAuthCallbackRedirectUrl("/auth/callback", {
      configuredOrigin: "https://app.briefready.io",
    }),
    "https://app.briefready.io/auth/callback"
  );
  assert.equal(
    getPasswordResetRedirectUrl({ isDev: true }),
    "http://localhost:5173/reset-password"
  );
  assert.equal(
    getEmailVerifyRedirectUrl({ isDev: true }),
    "http://localhost:5173/verify-email"
  );

  assert.equal(isApprovedRedirectPath("/auth/callback"), true);
  assert.equal(isApprovedRedirectPath("//evil.example.com"), false);
  assert.equal(isApprovedRedirectPath("/unknown"), false);
  assert.ok(APPROVED_AUTH_REDIRECT_PATHS.includes("/auth/callback"));
  assert.throws(() =>
    getAuthCallbackRedirectUrl("//evil.example.com" as "/auth/callback", {
      isDev: true,
    })
  );
});

test("Phase 2.1: OAuth utilities pass provider and validated redirectTo without calling legacy endpoints", async () => {
  const calls: Array<{ provider: string; redirectTo?: string }> = [];
  const stubClient = {
    auth: {
      signInWithOAuth: async (args: {
        provider: string;
        options?: { redirectTo?: string };
      }) => {
        calls.push({
          provider: args.provider,
          redirectTo: args.options?.redirectTo,
        });
        return {
          data: { url: `https://auth.example/${args.provider}` },
          error: null,
        };
      },
    },
  } as unknown as SupabaseClient;

  const gRes = await signInWithGoogleOAuth({
    client: stubClient,
    redirectOptions: { configuredOrigin: "https://app.briefready.io" },
  });
  assert.equal(gRes.url, "https://auth.example/google");

  const ghRes = await signInWithGitHubOAuth({
    client: stubClient,
    redirectOptions: { isDev: true },
  });
  assert.equal(ghRes.url, "https://auth.example/github");

  assert.deepEqual(calls, [
    {
      provider: "google",
      redirectTo: "https://app.briefready.io/auth/callback",
    },
    {
      provider: "github",
      redirectTo: "http://localhost:5173/auth/callback",
    },
  ]);

  // Verify newly created auth foundation files never reference legacy auth endpoints or server-only keys
  for (const rel of [
    "src/lib/supabaseClient.ts",
    "src/lib/authRedirect.ts",
    "src/lib/supabaseAuth.ts",
  ]) {
    const srcText = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.ok(!srcText.includes("/api/auth/register"));
    assert.ok(!srcText.includes("/api/auth/login"));
    assert.ok(!srcText.includes("/api/auth/logout"));
    assert.ok(!srcText.includes("SUPABASE_SERVICE_ROLE"));
    assert.ok(!srcText.includes("SUPABASE_SECRET_KEY"));
  }
});

test("Phase 2.1: subscribeToAuthState cleans up listeners and ignores stale events after unsubscribe", async () => {
  let listener: ((event: AuthChangeEvent, session: Session | null) => void) | null =
    null;
  let unsubscribed = false;

  const stubClient = {
    auth: {
      onAuthStateChange: (
        cb: (event: AuthChangeEvent, session: Session | null) => void
      ) => {
        listener = cb;
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                unsubscribed = true;
              },
            },
          },
        };
      },
      getSession: async () => ({ data: { session: null }, error: null }),
    },
  } as unknown as SupabaseClient;

  const events: string[] = [];
  const unsubscribe = subscribeToAuthState(
    {
      onInitialSession: () => events.push("initial"),
      onAuthChange: (ev) => events.push(ev),
    },
    stubClient
  );

  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(events, ["initial"]);

  listener!("SIGNED_IN", { access_token: "tok_1" } as Session);
  assert.deepEqual(events, ["initial", "SIGNED_IN"]);

  // Duplicate TOKEN_REFRESHED with identical token should not loop/emit redundantly
  listener!("TOKEN_REFRESHED", { access_token: "tok_1" } as Session);
  assert.deepEqual(events, ["initial", "SIGNED_IN"]);

  unsubscribe();
  assert.equal(unsubscribed, true);

  // Stale event after unsubscribe must be ignored
  listener!("SIGNED_OUT", null);
  assert.deepEqual(events, ["initial", "SIGNED_IN"]);
});
