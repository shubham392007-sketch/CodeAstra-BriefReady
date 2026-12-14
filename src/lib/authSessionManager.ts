import type { AuthChangeEvent, Session, SupabaseClient, User } from "@supabase/supabase-js";
import {
  clearLocalSupabaseSession,
  getCurrentUser,
  isInvalidSessionError,
  refreshCurrentSession,
  signOutSession,
  subscribeToAuthState,
} from "./supabaseAuth";
import { perfMark, perfMeasure } from "./perfInstrumentation";

export type UserRole = "freelancer" | "client";

export interface FreelancerProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  auth_provider: string;
  onboarding_completed: boolean;
  account_status: "active" | "suspended" | "deleted" | string;
  created_at: string;
  updated_at: string;
}

export type UserProfile = FreelancerProfile;

export type AuthErrorKind =
  | "account_suspended"
  | "account_deleted"
  | "invalid_role"
  | "profile_missing"
  | "network_error"
  | "session_error"
  | "config_error";

export interface AuthErrorState {
  kind: AuthErrorKind;
  message: string;
  retryable: boolean;
}

export type AuthStatus =
  | "initializing"
  | "hydrating_profile"
  | "authenticated"
  | "unauthenticated"
  | "account_error"
  | "service_error";

export interface AuthSnapshot {
  user: User | null;
  session: Session | null;
  profile: FreelancerProfile | null;
  loading: boolean;
  isAuthenticated: boolean;
  isProfileLoading: boolean;
  authStatus: AuthStatus;
  authError: AuthErrorState | null;
  passwordRecoveryActive: boolean;
  lastSignInNonce: number;
}

export interface ProfileQueryResult {
  data: FreelancerProfile | null;
  error: { message: string; code?: string } | null;
}

export type ProfileFetcher = (
  client: SupabaseClient,
  userId: string
) => Promise<ProfileQueryResult>;

const PROFILE_COLUMNS =
  "id, email, full_name, avatar_url, role, auth_provider, onboarding_completed, account_status, created_at, updated_at";

export const defaultProfileFetcher: ProfileFetcher = async (
  client,
  userId
): Promise<ProfileQueryResult> => {
  const { data, error } = await client
    .from("profiles")
    .select(PROFILE_COLUMNS)
    .eq("id", userId)
    .maybeSingle();

  return {
    data: (data as FreelancerProfile | null) ?? null,
    error: error ? { message: error.message, code: error.code } : null,
  };
};

export function validateUserProfile(
  profile: FreelancerProfile | null
): { valid: true; profile: FreelancerProfile } | { valid: false; error: AuthErrorState } {
  if (!profile) {
    return {
      valid: false,
      error: {
        kind: "profile_missing",
        message:
          "Your BriefReady profile is missing or not yet provisioned. Please contact support or sign out.",
        retryable: false,
      },
    };
  }
  if (profile.account_status === "suspended") {
    return {
      valid: false,
      error: {
        kind: "account_suspended",
        message:
          "This BriefReady account has been suspended and cannot access the workspace.",
        retryable: false,
      },
    };
  }
  if (profile.account_status === "deleted") {
    return {
      valid: false,
      error: {
        kind: "account_deleted",
        message: "This BriefReady account has been deleted.",
        retryable: false,
      },
    };
  }
  if (profile.role !== "freelancer" && profile.role !== "client") {
    return {
      valid: false,
      error: {
        kind: "invalid_role",
        message: "Access is restricted to active BriefReady accounts.",
        retryable: false,
      },
    };
  }
  if (profile.account_status !== "active") {
    return {
      valid: false,
      error: {
        kind: "account_suspended",
        message: "This account is not currently active.",
        retryable: false,
      },
    };
  }
  return { valid: true, profile };
}

export const validateFreelancerProfile = validateUserProfile;

export function createAuthSessionController(options: {
  client: SupabaseClient | null;
  onSnapshot: (snapshot: AuthSnapshot) => void;
  fetchProfile?: ProfileFetcher;
}) {
  const { client, onSnapshot } = options;
  const fetchProfile = options.fetchProfile ?? defaultProfileFetcher;

  let disposed = false;
  let hydrationSeq = 0;
  let signInNonceCounter = 0;
  let inflightProfileForUser: { userId: string; promise: Promise<FreelancerProfile | null> } | null =
    null;

  let state: AuthSnapshot = {
    user: null,
    session: null,
    profile: null,
    loading: Boolean(client),
    isAuthenticated: false,
    isProfileLoading: false,
    authStatus: client ? "initializing" : "unauthenticated",
    authError: null,
    passwordRecoveryActive: false,
    lastSignInNonce: 0,
  };

  const emit = (patch: Partial<AuthSnapshot>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    onSnapshot(state);
  };

  const clearToUnauthenticated = () => {
    hydrationSeq += 1;
    inflightProfileForUser = null;
    emit({
      user: null,
      session: null,
      profile: null,
      loading: false,
      isAuthenticated: false,
      isProfileLoading: false,
      authStatus: "unauthenticated",
      authError: null,
      passwordRecoveryActive: false,
      lastSignInNonce: 0,
    });
  };

  const hydrateForSession = async (
    nextSession: Session | null,
    opts?: {
      forceProfile?: boolean;
      verifyUser?: boolean;
      passwordRecovery?: boolean;
      isFreshSignIn?: boolean;
    }
  ): Promise<FreelancerProfile | null> => {
    if (disposed) return null;
    if (!client || !nextSession?.user?.id) {
      clearToUnauthenticated();
      return null;
    }

    const userId = nextSession.user.id;
    const seq = ++hydrationSeq;

    // Avoid duplicate profile fetch if already hydrated for this exact user
    if (
      !opts?.forceProfile &&
      state.profile?.id === userId &&
      state.isAuthenticated
    ) {
      emit({
        session: nextSession,
        user: nextSession.user,
        loading: false,
        passwordRecoveryActive:
          opts?.passwordRecovery ?? state.passwordRecoveryActive,
        lastSignInNonce: opts?.isFreshSignIn
          ? ++signInNonceCounter
          : state.lastSignInNonce,
      });
      return state.profile;
    }

    if (!opts?.forceProfile && inflightProfileForUser?.userId === userId) {
      return inflightProfileForUser.promise;
    }

    emit({
      session: nextSession,
      user: nextSession.user,
      isProfileLoading: true,
      authStatus: "hydrating_profile",
      authError: null,
      passwordRecoveryActive:
        opts?.passwordRecovery ?? state.passwordRecoveryActive,
    });

    perfMark("auth:profile_start");

    const task = (async (): Promise<FreelancerProfile | null> => {
      try {
        // Run getCurrentUser (when requested) and authoritative public.profiles query in parallel
        // rather than sequentially, while still failing closed if getCurrentUser mismatches.
        const [verifiedUser, profileRes] = await Promise.all([
          opts?.verifyUser ? getCurrentUser(client) : Promise.resolve(nextSession.user),
          fetchProfile(client, userId),
        ]);
        if (disposed || seq !== hydrationSeq) return null;

        if (opts?.verifyUser && (!verifiedUser || verifiedUser.id !== userId)) {
          clearToUnauthenticated();
          return null;
        }

        const { data: rawProfile, error } = profileRes;

        if (error) {
          emit({
            profile: null,
            loading: false,
            isAuthenticated: false,
            isProfileLoading: false,
            authStatus: "service_error",
            authError: {
              kind: "network_error",
              message:
                error.message ||
                "Unable to verify your profile right now due to a network or service error.",
              retryable: true,
            },
          });
          return null;
        }

        const validation = validateFreelancerProfile(rawProfile);
        if (!validation.valid) {
          emit({
            profile: rawProfile,
            loading: false,
            isAuthenticated: false,
            isProfileLoading: false,
            authStatus: "account_error",
            authError: validation.error,
          });
          return null;
        }

        perfMark("auth:profile_ready");
        perfMeasure("profile_hydration", "auth:profile_start", "auth:profile_ready");

        emit({
          profile: validation.profile,
          loading: false,
          isAuthenticated: true,
          isProfileLoading: false,
          authStatus: "authenticated",
          authError: null,
          lastSignInNonce: opts?.isFreshSignIn
            ? ++signInNonceCounter
            : Math.max(1, state.lastSignInNonce || ++signInNonceCounter),
        });
        return validation.profile;
      } catch (err) {
        if (disposed || seq !== hydrationSeq) return null;
        emit({
          profile: null,
          loading: false,
          isAuthenticated: false,
          isProfileLoading: false,
          authStatus: "service_error",
          authError: {
            kind: "network_error",
            message:
              err instanceof Error
                ? err.message
                : "Temporary error while loading your profile.",
            retryable: true,
          },
        });
        return null;
      } finally {
        if (inflightProfileForUser?.userId === userId) {
          inflightProfileForUser = null;
        }
      }
    })();

    inflightProfileForUser = { userId, promise: task };
    return task;
  };

  let unsubscribeAuth: () => void = () => undefined;

  const start = () => {
    if (!client) {
      emit({
        loading: false,
        authStatus: "unauthenticated",
        isAuthenticated: false,
      });
      return () => undefined;
    }

    unsubscribeAuth = subscribeToAuthState(
      {
        onInitialSession: (initialSession) => {
          void hydrateForSession(initialSession, { verifyUser: Boolean(initialSession) });
        },
        onAuthChange: (event: AuthChangeEvent, nextSession: Session | null) => {
          if (event === "SIGNED_OUT" || !nextSession) {
            clearToUnauthenticated();
            return;
          }
          if (event === "TOKEN_REFRESHED") {
            void hydrateForSession(nextSession, { forceProfile: false });
            return;
          }
          if (event === "USER_UPDATED") {
            void hydrateForSession(nextSession, { forceProfile: true });
            return;
          }
          if (event === "PASSWORD_RECOVERY") {
            void hydrateForSession(nextSession, {
              forceProfile: false,
              passwordRecovery: true,
            });
            return;
          }
          // SIGNED_IN / INITIAL_SESSION
          void hydrateForSession(nextSession, {
            forceProfile: false,
            isFreshSignIn: event === "SIGNED_IN",
          });
        },
        onError: (err) => {
          if (isInvalidSessionError(err)) {
            void clearLocalSupabaseSession(client);
            clearToUnauthenticated();
            return;
          }
          emit({
            loading: false,
            isProfileLoading: false,
            isAuthenticated: false,
            authStatus: "service_error",
            authError: {
              kind: "session_error",
              message: err.message || "Failed to initialize session.",
              retryable: true,
            },
          });
        },
      },
      client
    );

    return () => {
      disposed = true;
      hydrationSeq += 1;
      unsubscribeAuth();
    };
  };

  const refreshSession = async (): Promise<Session | null> => {
    if (!client) return null;
    try {
      const nextSession = await refreshCurrentSession(client);
      if (disposed) return null;
      if (!nextSession) {
        clearToUnauthenticated();
        return null;
      }
      await hydrateForSession(nextSession, { forceProfile: false });
      return nextSession;
    } catch (err) {
      if (isInvalidSessionError(err)) {
        await clearLocalSupabaseSession(client);
        if (!disposed) clearToUnauthenticated();
        return null;
      }
      if (!disposed) {
        emit({
          authStatus: "service_error",
          authError: {
            kind: "network_error",
            message:
              err instanceof Error ? err.message : "Session refresh failed.",
            retryable: true,
          },
        });
      }
      return null;
    }
  };

  const refreshProfile = async (): Promise<FreelancerProfile | null> => {
    if (!client || !state.session) return null;
    return hydrateForSession(state.session, { forceProfile: true });
  };

  const signOut = async (): Promise<void> => {
    try {
      if (client) {
        await signOutSession(client);
      }
    } finally {
      clearToUnauthenticated();
    }
  };

  return {
    getSnapshot: () => state,
    start,
    refreshSession,
    refreshProfile,
    signOut,
  };
}
