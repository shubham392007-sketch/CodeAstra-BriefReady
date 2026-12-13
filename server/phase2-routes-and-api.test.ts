import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildLoginRedirectTarget,
  evaluateRouteAccess,
  parseAuthCallbackUrl,
  sanitizeReturnToPath,
} from "../src/lib/routeGuardHelpers.ts";
import {
  ApiError,
  createAuthenticatedExecutor,
  mapHttpError,
} from "../src/lib/apiClientCore.ts";

test("Phase 2.4: Route guard access evaluation handles all auth and profile states", () => {
  assert.equal(
    evaluateRouteAccess({
      loading: true,
      isAuthenticated: false,
      authStatus: "initializing",
      authError: null,
      configured: true,
    }),
    "loading"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: false,
      authStatus: "hydrating_profile",
      authError: null,
      configured: true,
    }),
    "loading"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: false,
      authStatus: "unauthenticated",
      authError: null,
      configured: true,
    }),
    "redirect_login"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: false,
      authStatus: "account_error",
      authError: {
        kind: "account_suspended",
        message: "Suspended",
        retryable: false,
      },
      configured: true,
    }),
    "account_error"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: false,
      authStatus: "account_error",
      authError: {
        kind: "profile_missing",
        message: "Missing",
        retryable: false,
      },
      configured: true,
    }),
    "account_error"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: false,
      authStatus: "account_error",
      authError: {
        kind: "invalid_role",
        message: "Not freelancer",
        retryable: false,
      },
      configured: true,
    }),
    "account_error"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: false,
      authStatus: "service_error",
      authError: {
        kind: "network_error",
        message: "Offline",
        retryable: true,
      },
      configured: true,
    }),
    "service_error"
  );

  assert.equal(
    evaluateRouteAccess({
      loading: false,
      isAuthenticated: true,
      authStatus: "authenticated",
      authError: null,
      configured: true,
    }),
    "allow"
  );
});

test("Phase 2.4: Open redirect prevention, return-to preservation, and callback URL parsing", () => {
  assert.equal(
    sanitizeReturnToPath("/app/workspace/prj_123?tab=sources"),
    "/app/workspace/prj_123?tab=sources"
  );
  assert.equal(sanitizeReturnToPath("//evil.example.com"), "/app/dashboard");
  assert.equal(sanitizeReturnToPath("https://evil.example.com"), "/app/dashboard");
  assert.equal(sanitizeReturnToPath("javascript:alert(1)"), "/app/dashboard");
  assert.equal(sanitizeReturnToPath("/login"), "/app/dashboard");
  assert.equal(sanitizeReturnToPath("/auth/callback?code=123"), "/app/dashboard");

  assert.equal(
    buildLoginRedirectTarget("/app/brief/prj_1", "?view=edit"),
    "/login?next=%2Fapp%2Fbrief%2Fprj_1%3Fview%3Dedit"
  );
  assert.equal(buildLoginRedirectTarget("/app/dashboard"), "/login");

  const parsedOAuth = parseAuthCallbackUrl(
    "?code=pkce_code_123&next=%2Fapp%2Fprojects"
  );
  assert.equal(parsedOAuth.code, "pkce_code_123");
  assert.equal(parsedOAuth.next, "/app/projects");
  assert.equal(parsedOAuth.error, null);

  const parsedDenied = parseAuthCallbackUrl(
    "?error=access_denied&error_description=User%20denied"
  );
  assert.equal(parsedDenied.error, "access_denied");
  assert.equal(parsedDenied.errorDescription, "User denied");

  const parsedRecovery = parseAuthCallbackUrl("?code=rec_1&type=recovery");
  assert.equal(parsedRecovery.type, "recovery");
  assert.equal(parsedRecovery.code, "rec_1");
});

test("Phase 2.5: API executor performs single-retry refresh on 401 and does not sign out on 403", async () => {
  let refreshCalls = 0;
  let authFailures = 0;
  let currentToken = "expired-tok";

  const exec = createAuthenticatedExecutor({
    getAccessToken: async () => currentToken,
    refreshAccessToken: async () => {
      refreshCalls += 1;
      currentToken = "fresh-tok";
      return currentToken;
    },
    onAuthFailure: async () => {
      authFailures += 1;
    },
  });

  // 1. 401 triggers exactly one refresh and succeeds on retry
  let attempts = 0;
  const resOk = await exec(async (tok) => {
    attempts += 1;
    return { status: tok === "fresh-tok" ? 200 : 401 };
  });
  assert.equal(resOk.status, 200);
  assert.equal(attempts, 2);
  assert.equal(refreshCalls, 1);
  assert.equal(authFailures, 0);

  // 2. 403 never refreshes or signs out
  const resForbidden = await exec(async () => ({ status: 403 }));
  assert.equal(resForbidden.status, 403);
  assert.equal(refreshCalls, 1);
  assert.equal(authFailures, 0);

  // 3. Persistent 401 triggers onAuthFailure once and stops (no infinite loop)
  let persistAttempts = 0;
  const resAlways401 = await exec(async () => {
    persistAttempts += 1;
    return { status: 401 };
  });
  assert.equal(resAlways401.status, 401);
  assert.equal(persistAttempts, 2);
  assert.equal(refreshCalls, 2);
  assert.equal(authFailures, 1);

  // Error mapping checks
  const e403 = mapHttpError(403, { error: "Ownership required" });
  assert.ok(e403 instanceof ApiError);
  assert.equal(e403.status, 403);
  assert.equal(e403.retryable, false);

  const e413 = mapHttpError(413, {});
  assert.equal(e413.status, 413);
  assert.match(e413.message, /too large/i);

  const e429 = mapHttpError(429, {});
  assert.equal(e429.status, 429);
  assert.equal(e429.retryable, true);

  const e500 = mapHttpError(500, { error: "Sensitive SQL stack trace" });
  assert.equal(e500.status, 500);
  assert.ok(!e500.message.includes("Sensitive SQL"));

  const e502 = mapHttpError(502, {
    error: "The configured sender email domain is not verified with Resend.",
  });
  assert.equal(e502.status, 502);
  assert.equal(e502.retryable, true);
  assert.equal(
    e502.message,
    "The configured sender email domain is not verified with Resend."
  );
});

test("Phase 2.6: UI file views and exports use authenticated helpers instead of bare unauthenticated links", () => {
  for (const rel of [
    "src/components/app/real/SourceListPanel.tsx",
    "src/pages/app/WorkspacePage.tsx",
    "src/pages/app/BriefStudioPage.tsx",
    "src/pages/app/ExportCentrePage.tsx",
  ]) {
    const text = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    assert.ok(
      !text.includes('href={`/api/'),
      `${rel} must not use bare unauthenticated /api/ href links`
    );
    assert.ok(
      !text.includes("window.open(\n        getBriefExportDownloadUrl"),
      `${rel} must not use bare window.open(getBriefExportDownloadUrl)`
    );
  }
});
