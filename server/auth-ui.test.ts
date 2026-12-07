import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  evaluatePasswordStrength,
  isValidEmail,
  toSafeAuthErrorMessage,
  validateAuthForm,
} from "../src/lib/authFormValidation.ts";
import {
  sendPasswordRecoveryEmail,
  signInWithEmailPassword,
  signInWithGitHubOAuth,
  signInWithGoogleOAuth,
  signUpWithEmailPassword,
} from "../src/lib/supabaseAuth.ts";

test("Phase 2.3: Login, signup, forgot, and reset form validation", () => {
  assert.equal(isValidEmail("freelancer@studio.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);

  // Login validation
  assert.equal(
    validateAuthForm("login", { email: "", password: "Password123!", confirmPassword: "" }),
    "Email address is required."
  );
  assert.equal(
    validateAuthForm("login", { email: "bad", password: "Password123!", confirmPassword: "" }),
    "Please enter a valid email address."
  );
  assert.equal(
    validateAuthForm("login", { email: "a@b.com", password: "", confirmPassword: "" }),
    "Password is required."
  );
  assert.equal(
    validateAuthForm("login", { email: "a@b.com", password: "Password123!", confirmPassword: "" }),
    null
  );

  // Signup validation
  assert.equal(
    validateAuthForm("signup", {
      fullName: "   ",
      email: "a@b.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }),
    "Full name is required."
  );
  assert.equal(
    validateAuthForm("signup", {
      fullName: "Aarav",
      email: "a@b.com",
      password: "short",
      confirmPassword: "short",
    }),
    "Password must be at least 8 characters."
  );
  assert.equal(
    validateAuthForm("signup", {
      fullName: "Aarav",
      email: "a@b.com",
      password: "Password123!",
      confirmPassword: "DifferentPassword123!",
    }),
    "Passwords do not match."
  );
  assert.equal(
    validateAuthForm("signup", {
      fullName: "Aarav",
      email: "a@b.com",
      password: "Password123!",
      confirmPassword: "Password123!",
    }),
    null
  );

  // Password strength
  assert.equal(evaluatePasswordStrength("").score, 0);
  assert.equal(evaluatePasswordStrength("abc").score, 1);
  assert.equal(evaluatePasswordStrength("abcdefgh").score, 2);
  assert.equal(evaluatePasswordStrength("Abcdefg1").score, 3);
  assert.equal(evaluatePasswordStrength("Abcdefg1!").score, 4);

  // Forgot & Reset
  assert.equal(
    validateAuthForm("forgot", { email: "bad", password: "", confirmPassword: "" }),
    "Please enter a valid email address."
  );
  assert.equal(
    validateAuthForm("reset", {
      email: "",
      password: "Password123!",
      confirmPassword: "Mismatch",
    }),
    "Passwords do not match."
  );
});

test("Phase 2.3: Error mapping sanitizes internal details and keeps recovery messages neutral", () => {
  assert.match(
    toSafeAuthErrorMessage(new Error("Invalid login credentials"), "login"),
    /Incorrect email or password/
  );
  assert.match(
    toSafeAuthErrorMessage(new Error("Email not confirmed"), "login"),
    /verify your email/
  );
  assert.match(
    toSafeAuthErrorMessage(new Error("User already registered"), "signup"),
    /already exists/
  );
  assert.match(
    toSafeAuthErrorMessage(new Error("PGRST301 internal sql detail"), "login"),
    /Authentication failed/
  );
  assert.ok(
    !toSafeAuthErrorMessage(new Error("PGRST301 internal sql detail"), "login").includes(
      "PGRST301"
    )
  );
  assert.match(
    toSafeAuthErrorMessage(new Error("internal error"), "forgot"),
    /Unable to process password recovery/
  );
});

test("Phase 2.3: Auth utilities handle OAuth initiation failures, email/password, and recovery explicitly", async () => {
  const failingOAuthClient = {
    auth: {
      signInWithOAuth: async () => ({
        data: { url: null },
        error: { message: "Popup blocked" },
      }),
    },
  } as unknown as SupabaseClient;

  await assert.rejects(
    () =>
      signInWithGoogleOAuth({
        client: failingOAuthClient,
        redirectOptions: { isDev: true },
      }),
    /Popup blocked/
  );
  await assert.rejects(
    () =>
      signInWithGitHubOAuth({
        client: failingOAuthClient,
        redirectOptions: { isDev: true },
      }),
    /Popup blocked/
  );

  const calls: string[] = [];
  const workingClient = {
    auth: {
      signInWithPassword: async ({ email }: { email: string }) => {
        calls.push(`login:${email}`);
        return { data: { session: null, user: null }, error: null };
      },
      signUp: async ({ email }: { email: string }) => {
        calls.push(`signup:${email}`);
        return { data: { session: null, user: null }, error: null };
      },
      resetPasswordForEmail: async (email: string) => {
        calls.push(`recover:${email}`);
        return { error: null };
      },
    },
  } as unknown as SupabaseClient;

  await signInWithEmailPassword(
    { email: " user@studio.com ", password: "Password123!" },
    workingClient
  );
  await signUpWithEmailPassword(
    {
      email: "new@studio.com",
      password: "Password123!",
      fullName: "New Freelancer",
      redirectOptions: { isDev: true },
    },
    workingClient
  );
  await sendPasswordRecoveryEmail("recover@studio.com", {
    client: workingClient,
    redirectOptions: { isDev: true },
  });

  assert.deepEqual(calls, [
    "login:user@studio.com",
    "signup:new@studio.com",
    "recover:recover@studio.com",
  ]);
});

test("Phase 2.3: AuthPage uses supabaseAuth utilities, OAuth buttons, freelancer-only signup, and no legacy auth", () => {
  const authPageSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/pages/auth/AuthPage.tsx"),
    "utf8"
  );
  assert.ok(authPageSrc.includes("signInWithGoogleOAuth"));
  assert.ok(authPageSrc.includes("signInWithGitHubOAuth"));
  assert.ok(authPageSrc.includes("signInWithEmailPassword"));
  assert.ok(authPageSrc.includes("signUpWithEmailPassword"));
  assert.ok(authPageSrc.includes("sendPasswordRecoveryEmail"));
  assert.ok(authPageSrc.includes("Create Freelancer Account"));
  assert.ok(authPageSrc.includes("activeAction !== null"));
  assert.ok(!authPageSrc.includes("/api/auth/register"));
  assert.ok(!authPageSrc.includes("/api/auth/login"));
  assert.ok(!authPageSrc.includes("role_select"));
});
