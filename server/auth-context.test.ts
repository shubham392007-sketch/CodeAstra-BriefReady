import assert from "node:assert/strict";
import test from "node:test";
import type { AuthChangeEvent, Session, SupabaseClient, User } from "@supabase/supabase-js";
import {
  type AuthSnapshot,
  type FreelancerProfile,
  createAuthSessionController,
} from "../src/lib/authSessionManager.ts";

function makeProfile(overrides: Partial<FreelancerProfile> = {}): FreelancerProfile {
  return {
    id: "user-123",
    email: "freelancer@briefready.test",
    full_name: "Test Freelancer",
    avatar_url: null,
    role: "freelancer",
    auth_provider: "email",
    onboarding_completed: true,
    account_status: "active",
    created_at: "2026-12-07T00:00:00Z",
    updated_at: "2026-12-07T00:00:00Z",
    ...overrides,
  };
}

function makeSession(userId = "user-123", token = "tok-1"): Session {
  return {
    access_token: token,
    refresh_token: "ref-1",
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: userId,
      email: "freelancer@briefready.test",
      app_metadata: {},
      user_metadata: { role: "admin" }, // must be ignored; DB profile is authoritative
      aud: "authenticated",
      created_at: "2026-12-07T00:00:00Z",
    } as User,
  } as Session;
}

function makeMockClient(opts?: {
  initialSession?: Session | null;
  verifiedUser?: User | null;
  refreshedSession?: Session | null;
}) {
  let listener: ((event: AuthChangeEvent, session: Session | null) => void) | null =
    null;
  let unsubscribed = false;
  let signOutCalls = 0;

  const client = {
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
      getSession: async () => ({
        data: { session: opts?.initialSession ?? null },
        error: null,
      }),
      getUser: async () => ({
        data: {
          user:
            opts?.verifiedUser !== undefined
              ? opts.verifiedUser
              : opts?.initialSession?.user ?? null,
        },
        error: null,
      }),
      refreshSession: async () => ({
        data: { session: opts?.refreshedSession ?? null },
        error: null,
      }),
      signOut: async () => {
        signOutCalls += 1;
        return { error: null };
      },
    },
  } as unknown as SupabaseClient;

  return {
    client,
    emitAuth: (event: AuthChangeEvent, session: Session | null) => {
      listener?.(event, session);
    },
    isUnsubscribed: () => unsubscribed,
    getSignOutCalls: () => signOutCalls,
  };
}

test("Phase 2.2: Unauthenticated initial state resolves cleanly", async () => {
  const mock = makeMockClient({ initialSession: null });
  let latest: AuthSnapshot | null = null;
  const controller = createAuthSessionController({
    client: mock.client,
    onSnapshot: (s) => {
      latest = s;
    },
    fetchProfile: async () => ({ data: null, error: null }),
  });

  const stop = controller.start();
  await new Promise((r) => setTimeout(r, 15));

  assert.ok(latest);
  assert.equal(latest.loading, false);
  assert.equal(latest.isAuthenticated, false);
  assert.equal(latest.authStatus, "unauthenticated");
  assert.equal(latest.user, null);
  assert.equal(latest.profile, null);

  stop();
  assert.equal(mock.isUnsubscribed(), true);
});

test("Phase 2.2: Authenticated session hydrates active freelancer profile from DB", async () => {
  const session = makeSession("user-abc", "tok-initial");
  const mock = makeMockClient({ initialSession: session });
  let fetchCount = 0;
  let fetchedUserId = "";
  let latest: AuthSnapshot | null = null;

  const controller = createAuthSessionController({
    client: mock.client,
    onSnapshot: (s) => {
      latest = s;
    },
    fetchProfile: async (_c, uid) => {
      fetchCount += 1;
      fetchedUserId = uid;
      return { data: makeProfile({ id: uid }), error: null };
    },
  });

  const stop = controller.start();
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(fetchCount, 1);
  assert.equal(fetchedUserId, "user-abc");
  assert.ok(latest);
  assert.equal(latest.loading, false);
  assert.equal(latest.isAuthenticated, true);
  assert.equal(latest.authStatus, "authenticated");
  assert.equal(latest.profile?.id, "user-abc");
  assert.equal(latest.authError, null);

  // Token refresh updates session without redundant profile DB query
  const refreshed = makeSession("user-abc", "tok-refreshed");
  mock.emitAuth("TOKEN_REFRESHED", refreshed);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(fetchCount, 1);
  assert.equal(latest.session?.access_token, "tok-refreshed");
  assert.equal(latest.isAuthenticated, true);

  // Sign out clears user, session, and profile
  await controller.signOut();
  assert.equal(mock.getSignOutCalls(), 1);
  assert.equal(latest.isAuthenticated, false);
  assert.equal(latest.authStatus, "unauthenticated");
  assert.equal(latest.user, null);
  assert.equal(latest.session, null);
  assert.equal(latest.profile, null);

  stop();
});

test("Phase 2.2: Suspended, deleted, non-freelancer, and missing profiles are rejected", async () => {
  for (const scenario of [
    {
      name: "suspended",
      profile: makeProfile({ account_status: "suspended" }),
      expectedKind: "account_suspended",
    },
    {
      name: "deleted",
      profile: makeProfile({ account_status: "deleted" }),
      expectedKind: "account_deleted",
    },
    {
      name: "non-freelancer",
      profile: makeProfile({ role: "admin" }),
      expectedKind: "invalid_role",
    },
    {
      name: "missing",
      profile: null,
      expectedKind: "profile_missing",
    },
  ]) {
    const session = makeSession("user-123");
    const mock = makeMockClient({ initialSession: session });
    let latest: AuthSnapshot | null = null;
    const controller = createAuthSessionController({
      client: mock.client,
      onSnapshot: (s) => {
        latest = s;
      },
      fetchProfile: async () => ({ data: scenario.profile, error: null }),
    });

    const stop = controller.start();
    await new Promise((r) => setTimeout(r, 20));

    assert.ok(latest, scenario.name);
    assert.equal(latest.isAuthenticated, false, scenario.name);
    assert.equal(latest.authStatus, "account_error", scenario.name);
    assert.equal(latest.authError?.kind, scenario.expectedKind, scenario.name);
    stop();
  }
});

test("Phase 2.2: Temporary network error is distinguishable from invalid account", async () => {
  const session = makeSession("user-net");
  const mock = makeMockClient({ initialSession: session });
  let latest: AuthSnapshot | null = null;

  const controller = createAuthSessionController({
    client: mock.client,
    onSnapshot: (s) => {
      latest = s;
    },
    fetchProfile: async () => ({
      data: null,
      error: { message: "Failed to fetch" },
    }),
  });

  const stop = controller.start();
  await new Promise((r) => setTimeout(r, 20));

  assert.ok(latest);
  assert.equal(latest.isAuthenticated, false);
  assert.equal(latest.authStatus, "service_error");
  assert.equal(latest.authError?.kind, "network_error");
  assert.equal(latest.authError?.retryable, true);
  stop();
});

test("Phase 2.2: Race condition — stale async profile fetch is discarded after SIGNED_OUT", async () => {
  const session = makeSession("user-race");
  const mock = makeMockClient({ initialSession: session });
  let latest: AuthSnapshot | null = null;
  let resolveSlowFetch!: (res: { data: FreelancerProfile | null; error: null }) => void;

  const controller = createAuthSessionController({
    client: mock.client,
    onSnapshot: (s) => {
      latest = s;
    },
    fetchProfile: () =>
      new Promise((resolve) => {
        resolveSlowFetch = resolve;
      }),
  });

  const stop = controller.start();
  await new Promise((r) => setTimeout(r, 10));

  // Sign out fires while profile fetch is still in flight
  mock.emitAuth("SIGNED_OUT", null);
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(latest?.authStatus, "unauthenticated");

  // Slow profile fetch resolves later — must be ignored!
  resolveSlowFetch({ data: makeProfile({ id: "user-race" }), error: null });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(latest?.isAuthenticated, false);
  assert.equal(latest?.authStatus, "unauthenticated");
  assert.equal(latest?.profile, null);

  stop();
});
