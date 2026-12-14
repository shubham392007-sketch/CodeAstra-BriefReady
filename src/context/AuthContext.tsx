import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import {
  type AuthErrorState,
  type AuthSnapshot,
  type AuthStatus,
  type FreelancerProfile,
  createAuthSessionController,
} from "@/lib/authSessionManager";
import {
  isSupabaseBrowserConfigured,
  supabase,
} from "@/lib/supabaseClient";
import { invalidateGetCache } from "@/lib/apiClientCore";
import { invalidateUserCache } from "@/lib/swrCache";

export type { AuthErrorState, AuthStatus, FreelancerProfile };

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: FreelancerProfile | null;
  loading: boolean;
  isAuthenticated: boolean;
  isProfileLoading: boolean;
  authStatus: AuthStatus;
  authError: AuthErrorState | null;
  configured: boolean;
  passwordRecoveryActive: boolean;
  lastSignInNonce: number;
  refreshSession: () => Promise<Session | null>;
  refreshProfile: () => Promise<FreelancerProfile | null>;
  signOut: () => Promise<void>;
}

const DEFAULT_SNAPSHOT: AuthSnapshot = {
  user: null,
  session: null,
  profile: null,
  loading: isSupabaseBrowserConfigured,
  isAuthenticated: false,
  isProfileLoading: false,
  authStatus: isSupabaseBrowserConfigured ? "initializing" : "unauthenticated",
  authError: null,
  passwordRecoveryActive: false,
  lastSignInNonce: 0,
};

const AuthContext = createContext<AuthContextValue>({
  ...DEFAULT_SNAPSHOT,
  configured: isSupabaseBrowserConfigured,
  refreshSession: async () => null,
  refreshProfile: async () => null,
  signOut: async () => undefined,
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [snapshot, setSnapshot] = useState<AuthSnapshot>(DEFAULT_SNAPSHOT);
  const controllerRef = useRef<ReturnType<
    typeof createAuthSessionController
  > | null>(null);

  useEffect(() => {
    const controller = createAuthSessionController({
      client: supabase,
      onSnapshot: setSnapshot,
    });
    controllerRef.current = controller;
    setSnapshot(controller.getSnapshot());
    const stop = controller.start();
    return () => {
      stop();
    };
  }, []);

  const refreshSession = useCallback(async () => {
    return controllerRef.current ? controllerRef.current.refreshSession() : null;
  }, []);

  const refreshProfile = useCallback(async () => {
    return controllerRef.current ? controllerRef.current.refreshProfile() : null;
  }, []);

  const signOut = useCallback(async () => {
    invalidateUserCache();
    invalidateGetCache();
    if (controllerRef.current) {
      await controllerRef.current.signOut();
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ...snapshot,
      configured: isSupabaseBrowserConfigured,
      refreshSession,
      refreshProfile,
      signOut,
    }),
    [snapshot, refreshSession, refreshProfile, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
