export type AuthFormMode = "login" | "signup" | "forgot" | "reset";

export interface PasswordStrengthResult {
  score: number;
  label: string;
  barColor: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function evaluatePasswordStrength(pw: string): PasswordStrengthResult {
  if (!pw) {
    return { score: 0, label: "Minimum 8 characters", barColor: "bg-ink/20" };
  }
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;

  if (pw.length < 8) {
    return {
      score: 1,
      label: "Too short (minimum 8 characters)",
      barColor: "bg-kesari",
    };
  }
  if (score <= 2) {
    return {
      score: 2,
      label: "Fair — add numbers or symbols",
      barColor: "bg-haldi",
    };
  }
  if (score === 3) {
    return { score: 3, label: "Good password", barColor: "bg-mor" };
  }
  return { score: 4, label: "Strong password", barColor: "bg-neem" };
}

export function validateAuthForm(
  mode: AuthFormMode,
  values: {
    fullName?: string;
    email: string;
    password: string;
    confirmPassword: string;
  }
): string | null {
  if (mode === "signup" && !values.fullName?.trim()) {
    return "Full name is required.";
  }

  if (mode === "login" || mode === "signup" || mode === "forgot") {
    if (!values.email.trim()) {
      return "Email address is required.";
    }
    if (!isValidEmail(values.email)) {
      return "Please enter a valid email address.";
    }
  }

  if (mode === "login" && !values.password) {
    return "Password is required.";
  }

  if (mode === "signup" || mode === "reset") {
    if (values.password.length < 8) {
      return mode === "reset"
        ? "New password must be at least 8 characters."
        : "Password must be at least 8 characters.";
    }
    if (values.password !== values.confirmPassword) {
      return "Passwords do not match.";
    }
  }

  return null;
}

export function toSafeAuthErrorMessage(
  err: unknown,
  context: AuthFormMode | "oauth"
): string {
  const raw = err instanceof Error ? err.message : String(err || "");
  const lower = raw.toLowerCase();

  if (
    lower.includes("invalid login credentials") ||
    lower.includes("invalid_credentials")
  ) {
    return "Incorrect email or password. Please check your credentials and try again.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please verify your email address before signing in. Check your inbox for the confirmation link.";
  }
  if (
    lower.includes("already registered") ||
    lower.includes("user already exists")
  ) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (
    lower.includes("failed to fetch") ||
    lower.includes("network") ||
    lower.includes("fetch failed")
  ) {
    return "Unable to reach authentication service right now. Check your connection and try again.";
  }
  if (context === "oauth") {
    return "Unable to start provider sign-in. Please allow redirects and try again.";
  }
  if (context === "forgot") {
    return "Unable to process password recovery right now. Please try again shortly.";
  }
  if (context === "reset") {
    return "Unable to update your password. Your recovery link may have expired — request a new one.";
  }
  return "Authentication failed. Please verify your details and try again.";
}
