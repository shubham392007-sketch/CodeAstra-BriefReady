import { Resend } from "resend";

export interface EmailConfigStatus {
  ok: boolean;
  missing: string[];
  issues: string[];
  fromEmail: string;
  appBaseUrl: string;
}

export interface TeamInvitationEmailParams {
  invitationId: string;
  workspaceId: string;
  recipientEmail: string;
  inviterName: string;
  workspaceName: string;
  role: "admin" | "editor" | "viewer";
  projectAccessSummary: string;
  customMessage?: string;
  rawToken: string;
  expiresAtIso: string;
}

export interface EmailDeliveryResult {
  ok: boolean;
  messageId: string | null;
  errorCode:
    | "EMAIL_NOT_CONFIGURED"
    | "INVALID_CONFIG"
    | "INVALID_RECIPIENT"
    | "UNVERIFIED_DOMAIN"
    | "RATE_LIMITED"
    | "PROVIDER_REJECTED"
    | "NETWORK_ERROR"
    | null;
  userMessage: string | null;
}

export type ResendSendFn = (payload: {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}) => Promise<{ data: { id?: string } | null; error: { message?: string; name?: string; statusCode?: number } | null }>;

let testSendOverride: ResendSendFn | null = null;

/**
 * Allows automated tests to substitute the Resend transport without touching real external email delivery.
 */
export function setEmailSendOverrideForTest(fn: ResendSendFn | null): void {
  testSendOverride = fn;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function redactEmailForLog(email: string): string {
  const parts = email.split("@");
  if (parts.length !== 2) return "***";
  const [local, domain] = parts;
  const prefix = local.slice(0, 2);
  return `${prefix}***@${domain}`;
}

function isValidSenderHeader(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  // Accepts either "user@domain.com" or "Display Name <user@domain.com>"
  const angleMatch = /^[^<>]+<\s*([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)\s*>$/.exec(trimmed);
  if (angleMatch) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function normalizeAppBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin + (parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, ""));
  } catch {
    return null;
  }
}

export function validateEmailServiceConfig(): EmailConfigStatus {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const fromEmail = (process.env.RESEND_FROM_EMAIL || "").trim();
  const rawBaseUrl = (process.env.APP_BASE_URL || "").trim();

  const missing: string[] = [];
  const issues: string[] = [];

  if (!apiKey) {
    missing.push("RESEND_API_KEY");
  } else if (
    /^re_your_/i.test(apiKey) ||
    /^your_/i.test(apiKey) ||
    apiKey.includes("<") ||
    apiKey.includes("placeholder")
  ) {
    issues.push("RESEND_API_KEY contains a placeholder value; set a real Resend API key.");
  }
  if (!fromEmail) missing.push("RESEND_FROM_EMAIL");
  if (!rawBaseUrl) missing.push("APP_BASE_URL");

  if (fromEmail && !isValidSenderHeader(fromEmail)) {
    issues.push("RESEND_FROM_EMAIL must be a valid sender email or 'Name <email@domain>' format.");
  }

  const normalizedBaseUrl = rawBaseUrl ? normalizeAppBaseUrl(rawBaseUrl) : null;
  if (rawBaseUrl && !normalizedBaseUrl) {
    issues.push("APP_BASE_URL must be a valid http:// or https:// base URL.");
  }

  return {
    ok: missing.length === 0 && issues.length === 0,
    missing,
    issues,
    fromEmail,
    appBaseUrl: normalizedBaseUrl || "",
  };
}

const ROLE_LABELS: Record<"admin" | "editor" | "viewer", string> = {
  admin: "Admin — Manage members, invitations & permitted projects",
  editor: "Editor — Edit permitted project briefs, sources & documents",
  viewer: "Viewer — Read-only access to permitted projects & exports",
};

export function buildInvitationAcceptUrl(appBaseUrl: string, rawToken: string): string {
  const cleanBase = appBaseUrl.replace(/\/+$/, "");
  return `${cleanBase}/invite/${encodeURIComponent(rawToken)}`;
}

export function buildInvitationEmailHtml(
  params: TeamInvitationEmailParams,
  acceptUrl: string
): string {
  const inviter = escapeHtml(params.inviterName || "A workspace owner");
  const workspace = escapeHtml(params.workspaceName || "BriefReady Workspace");
  const roleLabel = escapeHtml(ROLE_LABELS[params.role]);
  const roleTag = escapeHtml(params.role.toUpperCase());
  const projectSummary = escapeHtml(params.projectAccessSummary);
  const recipient = escapeHtml(params.recipientEmail);
  const safeUrl = escapeHtml(acceptUrl);
  const expiresLabel = escapeHtml(
    new Date(params.expiresAtIso).toUTCString()
  );
  const safeMessage = params.customMessage?.trim()
    ? `<div style="margin:16px 0;padding:12px 14px;border:2px solid #141414;border-radius:8px;background:#FFFDF9;font-size:14px;line-height:1.5;color:#141414;">
         <div style="font-family:monospace;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#555;margin-bottom:4px;">Personal Note</div>
         <div>${escapeHtml(params.customMessage.trim())}</div>
       </div>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BriefReady Workspace Invitation</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#FAF5EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141414;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border:2px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;">
    <tr>
      <td style="padding:24px 28px;border-bottom:2px solid #141414;background:#F5C542;border-radius:10px 10px 0 0;">
        <div style="font-family:monospace;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#141414;">BRIEFREADY DOCUMENT STUDIO</div>
        <h1 style="margin:6px 0 0;font-size:24px;line-height:1.2;font-weight:800;color:#141414;text-transform:uppercase;">You&rsquo;re invited to collaborate</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 28px;">
        <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#141414;">
          <strong>${inviter}</strong> has invited you to join the <strong>${workspace}</strong> workspace on BriefReady.
        </p>

        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:2px solid #141414;border-radius:8px;background:#FAF5EE;margin-bottom:18px;">
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #D9D0C3;">
              <div style="font-family:monospace;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#555;">Workspace</div>
              <div style="margin-top:2px;font-size:14px;font-weight:700;color:#141414;">${workspace}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 16px;border-bottom:1px solid #D9D0C3;">
              <div style="font-family:monospace;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#555;">Assigned Role</div>
              <div style="margin-top:4px;">
                <span style="display:inline-block;padding:2px 8px;border:1.5px solid #141414;border-radius:5px;background:#D7F7E3;font-family:monospace;font-size:11px;font-weight:700;color:#141414;">${roleTag}</span>
                <span style="margin-left:8px;font-size:13px;color:#333;">${roleLabel}</span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 16px;">
              <div style="font-family:monospace;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#555;">Project Access</div>
              <div style="margin-top:2px;font-size:13px;font-weight:600;color:#141414;">${projectSummary}</div>
            </td>
          </tr>
        </table>

        ${safeMessage}

        <div style="margin:24px 0;text-align:center;">
          <a href="${safeUrl}" style="display:inline-block;padding:13px 26px;background:#F5C542;border:2px solid #141414;border-radius:8px;box-shadow:3px 3px 0 #141414;font-size:14px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#141414;text-decoration:none;">
            Review &amp; Accept Invitation
          </a>
        </div>

        <p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#444;">
          If the button does not work, copy and paste this link into your browser:<br />
          <a href="${safeUrl}" style="color:#141414;word-break:break-all;">${safeUrl}</a>
        </p>

        <div style="margin-top:20px;padding:12px 14px;border:1.5px solid #141414;border-radius:8px;background:#F4EDE2;font-size:12px;line-height:1.5;color:#222;">
          <strong>Security Notice:</strong> This single-use invitation is intended strictly for <strong>${recipient}</strong> and expires on <strong>${expiresLabel}</strong>. You will be asked to sign in or create a BriefReady account using this email address before access is granted.
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function buildInvitationEmailText(
  params: TeamInvitationEmailParams,
  acceptUrl: string
): string {
  const lines = [
    "BRIEFREADY DOCUMENT STUDIO — WORKSPACE INVITATION",
    "",
    `${params.inviterName} has invited you to join the "${params.workspaceName}" workspace on BriefReady.`,
    "",
    `Assigned Role: ${params.role.toUpperCase()} (${ROLE_LABELS[params.role]})`,
    `Project Access: ${params.projectAccessSummary}`,
  ];
  if (params.customMessage?.trim()) {
    lines.push("", `Message: ${params.customMessage.trim()}`);
  }
  lines.push(
    "",
    `Accept invitation: ${acceptUrl}`,
    "",
    `Security Notice: This single-use invitation is intended strictly for ${params.recipientEmail} and expires on ${new Date(params.expiresAtIso).toUTCString()}.`
  );
  return lines.join("\n");
}

function classifyResendError(err: {
  message?: string;
  name?: string;
  statusCode?: number;
}): {
  errorCode: EmailDeliveryResult["errorCode"];
  userMessage: string;
} {
  const msg = (err.message || "").toLowerCase();
  const status = err.statusCode ?? 0;

  if (status === 429 || msg.includes("rate limit") || msg.includes("too many")) {
    return {
      errorCode: "RATE_LIMITED",
      userMessage: "Email delivery was rate-limited by the mail provider. Please wait a moment and retry.",
    };
  }
  if (
    msg.includes("domain") ||
    msg.includes("verify") ||
    msg.includes("sender") ||
    msg.includes("from address")
  ) {
    return {
      errorCode: "UNVERIFIED_DOMAIN",
      userMessage: "The configured sender email domain is not verified with Resend. Update RESEND_FROM_EMAIL to a verified domain.",
    };
  }
  if (
    status === 401 ||
    status === 403 ||
    msg.includes("api key") ||
    msg.includes("unauthorized")
  ) {
    return {
      errorCode: "INVALID_CONFIG",
      userMessage: "Email provider authentication failed. Verify the server's Resend configuration.",
    };
  }
  if (msg.includes("recipient") || msg.includes("invalid email") || msg.includes("to field")) {
    return {
      errorCode: "INVALID_RECIPIENT",
      userMessage: "The recipient email address was rejected by the email provider.",
    };
  }
  return {
    errorCode: "PROVIDER_REJECTED",
    userMessage: "The email provider could not deliver this invitation right now. Please try again later.",
  };
}

export async function sendTeamInvitationEmail(
  params: TeamInvitationEmailParams
): Promise<EmailDeliveryResult> {
  const cfg = validateEmailServiceConfig();

  // In test mode with an explicit override, allow sending when test env provides dummy or real config
  if (!cfg.ok && !testSendOverride) {
    const code = cfg.missing.length > 0 ? "EMAIL_NOT_CONFIGURED" : "INVALID_CONFIG";
    const detail =
      cfg.missing.length > 0
        ? `Transactional email is not configured on the server (missing: ${cfg.missing.join(", ")}).`
        : cfg.issues.join(" ");
    console.warn(
      `[BriefReady:Email] Invitation email skipped (${code}) for ws=${params.workspaceId} inv=${params.invitationId}`
    );
    return {
      ok: false,
      messageId: null,
      errorCode: code,
      userMessage: detail,
    };
  }

  const effectiveBaseUrl = cfg.appBaseUrl || "http://localhost:5173";
  const effectiveFrom = cfg.fromEmail || "BriefReady <noreply@example.com>";
  const acceptUrl = buildInvitationAcceptUrl(effectiveBaseUrl, params.rawToken);
  const html = buildInvitationEmailHtml(params, acceptUrl);
  const text = buildInvitationEmailText(params, acceptUrl);
  const subject = `${params.inviterName} invited you to ${params.workspaceName} on BriefReady`;

  const sender: ResendSendFn =
    testSendOverride ??
    (async (payload) => {
      const apiKey = (process.env.RESEND_API_KEY || "").trim();
      const resend = new Resend(apiKey);
      const result = await resend.emails.send(payload);
      return result as {
        data: { id?: string } | null;
        error: { message?: string; name?: string; statusCode?: number } | null;
      };
    });

  try {
    const { data, error } = await sender({
      from: effectiveFrom,
      to: [params.recipientEmail],
      subject,
      html,
      text,
    });

    if (error) {
      const classified = classifyResendError(error);
      console.warn(
        `[BriefReady:Email] Resend rejected invitation email ws=${params.workspaceId} inv=${params.invitationId} to=${redactEmailForLog(params.recipientEmail)} code=${classified.errorCode}`
      );
      return {
        ok: false,
        messageId: null,
        errorCode: classified.errorCode,
        userMessage: classified.userMessage,
      };
    }

    const messageId = data?.id ?? null;
    if (!messageId) {
      console.warn(
        `[BriefReady:Email] Resend returned empty message id ws=${params.workspaceId} inv=${params.invitationId}`
      );
      return {
        ok: false,
        messageId: null,
        errorCode: "PROVIDER_REJECTED",
        userMessage: "Email provider did not confirm delivery.",
      };
    }

    console.info(
      `[BriefReady:Email] Sent invitation email ws=${params.workspaceId} inv=${params.invitationId} to=${redactEmailForLog(params.recipientEmail)} messageId=${messageId}`
    );
    return {
      ok: true,
      messageId,
      errorCode: null,
      userMessage: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    console.warn(
      `[BriefReady:Email] Network failure sending invitation ws=${params.workspaceId} inv=${params.invitationId} error=${msg}`
    );
    return {
      ok: false,
      messageId: null,
      errorCode: "NETWORK_ERROR",
      userMessage: "Network error while contacting the email provider. Please retry.",
    };
  }
}

export interface ChatNotificationEmailParams {
  notificationId: string;
  conversationId: string;
  recipientEmail: string;
  recipientName: string;
  senderName: string;
  conversationTitle: string;
  relativePath: string;
}

export async function sendChatNotificationEmail(
  params: ChatNotificationEmailParams
): Promise<EmailDeliveryResult> {
  const cfg = validateEmailServiceConfig();
  if (!cfg.ok && !testSendOverride) {
    const code = cfg.missing.length > 0 ? "EMAIL_NOT_CONFIGURED" : "INVALID_CONFIG";
    return {
      ok: false,
      messageId: null,
      errorCode: code,
      userMessage: "Transactional email is not configured on the server.",
    };
  }

  const effectiveBaseUrl = cfg.appBaseUrl || "http://localhost:5173";
  if (
    process.env.NODE_ENV === "production" &&
    /localhost|127\.0\.0\.1/i.test(effectiveBaseUrl)
  ) {
    return {
      ok: false,
      messageId: null,
      errorCode: "INVALID_CONFIG",
      userMessage: "APP_BASE_URL must not point to localhost in production.",
    };
  }

  const cleanBase = effectiveBaseUrl.replace(/\/+$/, "");
  const cleanPath = params.relativePath.startsWith("/")
    ? params.relativePath
    : `/${params.relativePath}`;
  const targetUrl = `${cleanBase}${cleanPath}`;
  const effectiveFrom = cfg.fromEmail || "BriefReady <noreply@example.com>";

  const safeRecipient = escapeHtml(params.recipientName || "there");
  const safeSender = escapeHtml(params.senderName || "A BriefReady member");
  const safeTitle = escapeHtml(params.conversationTitle || "Project Conversation");
  const safeUrl = escapeHtml(targetUrl);

  const subject = `New message from ${params.senderName || "BriefReady"} — ${params.conversationTitle || "Project Conversation"}`;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>New BriefReady Message</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#FAF5EE;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#141414;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#FFFFFF;border:2px solid #141414;border-radius:12px;box-shadow:4px 4px 0 #141414;">
    <tr>
      <td style="padding:22px 26px;border-bottom:2px solid #141414;background:#F5C542;border-radius:10px 10px 0 0;">
        <div style="font-family:monospace;font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#141414;">BRIEFREADY MESSAGES</div>
        <h1 style="margin:6px 0 0;font-size:22px;line-height:1.2;font-weight:800;color:#141414;text-transform:uppercase;">You have an unread message</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:24px 26px;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#141414;">
          Hi ${safeRecipient}, <strong>${safeSender}</strong> sent you a new message in <strong>${safeTitle}</strong>.
        </p>
        <p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:#444;">
          For your privacy, message contents are only visible inside your authenticated BriefReady workspace.
        </p>
        <div style="margin:22px 0;text-align:center;">
          <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#F5C542;border:2px solid #141414;border-radius:8px;box-shadow:3px 3px 0 #141414;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#141414;text-decoration:none;">
            Open Conversation
          </a>
        </div>
        <p style="margin:0;font-size:11px;color:#666;">
          You can mute this conversation anytime in BriefReady to pause email alerts.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "BRIEFREADY MESSAGES",
    "",
    `Hi ${params.recipientName || "there"},`,
    `${params.senderName || "A BriefReady member"} sent you a new message in "${params.conversationTitle || "Project Conversation"}".`,
    "",
    `Open conversation: ${targetUrl}`,
  ].join("\n");

  const sender: ResendSendFn =
    testSendOverride ??
    (async (payload) => {
      const apiKey = (process.env.RESEND_API_KEY || "").trim();
      const resend = new Resend(apiKey);
      const result = await resend.emails.send(payload);
      return result as {
        data: { id?: string } | null;
        error: { message?: string; name?: string; statusCode?: number } | null;
      };
    });

  try {
    const { data, error } = await sender({
      from: effectiveFrom,
      to: [params.recipientEmail],
      subject,
      html,
      text,
    });
    if (error) {
      const classified = classifyResendError(error);
      return {
        ok: false,
        messageId: null,
        errorCode: classified.errorCode,
        userMessage: classified.userMessage,
      };
    }
    const messageId = data?.id ?? null;
    if (!messageId) {
      return {
        ok: false,
        messageId: null,
        errorCode: "PROVIDER_REJECTED",
        userMessage: "Email provider did not confirm delivery.",
      };
    }
    return { ok: true, messageId, errorCode: null, userMessage: null };
  } catch {
    return {
      ok: false,
      messageId: null,
      errorCode: "NETWORK_ERROR",
      userMessage: "Network error while contacting email provider.",
    };
  }
}
