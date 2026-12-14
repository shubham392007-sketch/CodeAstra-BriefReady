import type { GuideProgressState, GuideRole } from "./guideTypes";

const PROGRESS_KEY_PREFIX = "briefready_guide_progress_v1";
const AUTH_ACK_KEY_PREFIX = "briefready_guide_auth_ack_v1";

function safeStorageGet(
  kind: "local" | "session",
  key: string
): string | null {
  try {
    if (typeof window === "undefined") return null;
    const store =
      kind === "local" ? window.localStorage : window.sessionStorage;
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(
  kind: "local" | "session",
  key: string,
  value: string
): void {
  try {
    if (typeof window === "undefined") return;
    const store =
      kind === "local" ? window.localStorage : window.sessionStorage;
    store.setItem(key, value);
  } catch {
    // Ignore quota / privacy mode storage errors
  }
}

function safeStorageRemove(kind: "local" | "session", key: string): void {
  try {
    if (typeof window === "undefined") return;
    const store =
      kind === "local" ? window.localStorage : window.sessionStorage;
    store.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

export function buildGuideProgressKey(role: GuideRole, userId: string): string {
  return `${PROGRESS_KEY_PREFIX}:${role}:${userId}`;
}

export function buildGuideAuthAckKey(role: GuideRole, userId: string): string {
  return `${AUTH_ACK_KEY_PREFIX}:${role}:${userId}`;
}

export function createDefaultGuideProgress(
  role: GuideRole,
  userId: string
): GuideProgressState {
  return {
    role,
    userId,
    currentStepIndex: 0,
    completedStepIds: [],
    isCompleted: false,
    updatedAt: new Date().toISOString(),
  };
}

export function loadGuideProgress(
  role: GuideRole,
  userId: string | null | undefined,
  totalSteps: number
): GuideProgressState {
  const uid = (userId || "").trim();
  if (!uid) return createDefaultGuideProgress(role, "anonymous");

  const raw = safeStorageGet("local", buildGuideProgressKey(role, uid));
  if (!raw) return createDefaultGuideProgress(role, uid);

  try {
    const parsed = JSON.parse(raw) as Partial<GuideProgressState>;
    const maxIdx = Math.max(0, totalSteps - 1);
    const stepIndex =
      typeof parsed.currentStepIndex === "number" &&
      Number.isFinite(parsed.currentStepIndex)
        ? Math.max(0, Math.min(maxIdx, Math.floor(parsed.currentStepIndex)))
        : 0;
    const completedStepIds = Array.isArray(parsed.completedStepIds)
      ? Array.from(
          new Set(
            parsed.completedStepIds.filter(
              (item): item is string =>
                typeof item === "string" && item.trim().length > 0
            )
          )
        )
      : [];

    return {
      role,
      userId: uid,
      currentStepIndex: stepIndex,
      completedStepIds,
      isCompleted: Boolean(parsed.isCompleted),
      updatedAt:
        typeof parsed.updatedAt === "string"
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return createDefaultGuideProgress(role, uid);
  }
}

export function saveGuideProgress(progress: GuideProgressState): void {
  const uid = (progress.userId || "").trim();
  if (!uid || uid === "anonymous") return;
  safeStorageSet(
    "local",
    buildGuideProgressKey(progress.role, uid),
    JSON.stringify({
      ...progress,
      updatedAt: new Date().toISOString(),
    })
  );
}

export interface AuthAckRecord {
  sessionKey: string;
  signInNonce: number;
  dismissed: boolean;
}

export function loadAuthAttentionAck(
  role: GuideRole,
  userId: string | null | undefined
): AuthAckRecord | null {
  const uid = (userId || "").trim();
  if (!uid) return null;
  const raw = safeStorageGet("session", buildGuideAuthAckKey(role, uid));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthAckRecord>;
    if (typeof parsed.sessionKey !== "string") return null;
    return {
      sessionKey: parsed.sessionKey,
      signInNonce:
        typeof parsed.signInNonce === "number" ? parsed.signInNonce : 0,
      dismissed: Boolean(parsed.dismissed),
    };
  } catch {
    return null;
  }
}

export function saveAuthAttentionAck(
  role: GuideRole,
  userId: string | null | undefined,
  record: AuthAckRecord
): void {
  const uid = (userId || "").trim();
  if (!uid) return;
  safeStorageSet(
    "session",
    buildGuideAuthAckKey(role, uid),
    JSON.stringify(record)
  );
}

export function clearAuthAttentionAck(
  role: GuideRole,
  userId: string | null | undefined
): void {
  const uid = (userId || "").trim();
  if (!uid) return;
  safeStorageRemove("session", buildGuideAuthAckKey(role, uid));
}
