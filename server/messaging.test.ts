import "dotenv/config";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import zlib from "node:zlib";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "briefready-messaging-test-"));
process.env.BRIEFREADY_DB_PATH = path.join(tmpDir, "messaging.db");
process.env.BRIEFREADY_USE_SQLITE = "false";
process.env.BRIEFREADY_DB_DIALECT = "postgres";
process.env.BRIEFREADY_ENCRYPTION_KEY = "briefready-messaging-test-key-32b";

const { setPgPoolOverrideForTest } = await import("./pgPool.js");
setPgPoolOverrideForTest({
  async query() {
    return { rows: [], rowCount: 0 };
  },
  async connect() {
    return {
      async query() {
        return { rows: [], rowCount: 0 };
      },
      release() {},
    };
  },
  async end() {},
});

const { createApp } = await import("./index.js");
const { closeDbForTest } = await import("./db.js");
const {
  BUCKET_CHAT,
  buildChatObjectPath,
  setTokenVerifierOverrideForTest,
} = await import("./supabase.js");
const {
  MessagingError,
  validateChatAttachmentFile,
  sendMessage,
  editMessage,
  deleteMessage,
  markRead,
} = await import("./services/messagingService.js");
const { sendChatNotificationEmail } = await import("./services/emailService.js");

const app = createApp();
let server: import("node:http").Server;
let baseUrl = "";

await new Promise<void>((resolve) => {
  server = app.listen(0, () => {
    const addr = server.address();
    if (addr && typeof addr === "object") {
      baseUrl = `http://127.0.0.1:${addr.port}`;
    }
    resolve();
  });
});

after(async () => {
  setTokenVerifierOverrideForTest(null);
  setPgPoolOverrideForTest(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDbForTest();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeZipBuffer(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const crc = zlib.crc32(entry.content) >>> 0;
    const size = entry.content.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, entry.content);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + size;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

test("Attachment validation accepts supported formats and rejects dangerous/spoofed files", () => {
  const pdf = validateChatAttachmentFile({
    originalName: "scope.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"),
  });
  assert.equal(pdf.kind, "document");

  const png = validateChatAttachmentFile({
    originalName: "mockup.png",
    mimeType: "image/png",
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  });
  assert.equal(png.kind, "image");

  const docx = validateChatAttachmentFile({
    originalName: "brief.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: makeZipBuffer([{ name: "[Content_Types].xml", content: Buffer.from("<Types/>") }]),
  });
  assert.equal(docx.kind, "document");

  const validZip = validateChatAttachmentFile({
    originalName: "assets.zip",
    mimeType: "application/zip",
    buffer: makeZipBuffer([{ name: "notes/readme.txt", content: Buffer.from("hello") }]),
  });
  assert.equal(validZip.kind, "archive");

  const webm = validateChatAttachmentFile({
    originalName: "voice.webm",
    mimeType: "audio/webm",
    buffer: Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]),
  });
  assert.equal(webm.kind, "voice");

  // Reject HTML / SVG / executables
  assert.throws(
    () =>
      validateChatAttachmentFile({
        originalName: "xss.svg",
        mimeType: "image/svg+xml",
        buffer: Buffer.from("<svg onload='alert(1)'/>"),
      }),
    MessagingError
  );
  assert.throws(
    () =>
      validateChatAttachmentFile({
        originalName: "payload.html",
        mimeType: "text/html",
        buffer: Buffer.from("<html><script>alert(1)</script></html>"),
      }),
    MessagingError
  );
  assert.throws(
    () =>
      validateChatAttachmentFile({
        originalName: "run.exe",
        mimeType: "application/octet-stream",
        buffer: Buffer.from("MZ\x90\x00"),
      }),
    MessagingError
  );

  // Reject spoofed PNG magic bytes
  assert.throws(
    () =>
      validateChatAttachmentFile({
        originalName: "fake.png",
        mimeType: "image/png",
        buffer: Buffer.from("<html>not a png</html>"),
      }),
    MessagingError
  );

  // Reject ZIP with directory traversal entry
  assert.throws(
    () =>
      validateChatAttachmentFile({
        originalName: "evil.zip",
        mimeType: "application/zip",
        buffer: makeZipBuffer([{ name: "../../etc/passwd", content: Buffer.from("root") }]),
      }),
    MessagingError
  );

  // Reject > 25 MB
  assert.throws(
    () =>
      validateChatAttachmentFile({
        originalName: "huge.txt",
        mimeType: "text/plain",
        buffer: Buffer.alloc(25 * 1024 * 1024 + 1, 65),
      }),
    MessagingError
  );
});

test("buildChatObjectPath creates safe traversal-free Storage paths", () => {
  assert.equal(BUCKET_CHAT, "briefready-chat");
  const p = buildChatObjectPath("conv_1", "msg_2", "att_3", "../../My <Brief>?.pdf");
  assert.ok(p.startsWith("conv_1/msg_2/att_3/"));
  assert.ok(!p.includes(".."));
  assert.ok(!p.includes("<"));
});

test("sendChatNotificationEmail blocks localhost URLs in production and handles missing Resend config", async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevKey = process.env.RESEND_API_KEY;
  const prevBase = process.env.APP_BASE_URL;
  const prevFrom = process.env.RESEND_FROM_EMAIL;
  try {
    process.env.NODE_ENV = "production";
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "BriefReady <notifications@briefready.app>";
    process.env.APP_BASE_URL = "http://localhost:5173";
    const blocked = await sendChatNotificationEmail({
      toEmail: "user@example.com",
      recipientName: "Alice",
      senderName: "Bob",
      conversationTitle: "Website Redesign",
      relativePath: "/app/messages/conv_1",
      idempotencyKey: "notif_test_1",
    });
    assert.equal(blocked.ok, false);
    assert.match(blocked.userMessage ?? "", /localhost/i);

    process.env.RESEND_API_KEY = "";
    process.env.APP_BASE_URL = "https://briefready.app";
    const noKey = await sendChatNotificationEmail({
      toEmail: "user@example.com",
      recipientName: "Alice",
      senderName: "Bob",
      conversationTitle: "Website Redesign",
      relativePath: "/app/messages/conv_1",
      idempotencyKey: "notif_test_2",
    });
    assert.equal(noKey.ok, false);
    assert.equal(noKey.errorCode, "EMAIL_NOT_CONFIGURED");
  } finally {
    process.env.NODE_ENV = prevEnv;
    process.env.RESEND_API_KEY = prevKey;
    process.env.APP_BASE_URL = prevBase;
    process.env.RESEND_FROM_EMAIL = prevFrom;
  }
});

test("API routes enforce authentication and role authorization", async () => {
  const unauthRes = await fetch(`${baseUrl}/api/conversations`);
  assert.equal(unauthRes.status, 401);

  const unauthNotif = await fetch(`${baseUrl}/api/notifications`);
  assert.equal(unauthNotif.status, 401);

  const unauthBridge = await fetch(`${baseUrl}/api/projects/proj_1/chat-bridge/import-sources`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ conversationId: "conv_1", messageIds: ["msg_1"] }),
  });
  assert.equal(unauthBridge.status, 401);

  // Set mock token verifier for role checks
  setTokenVerifierOverrideForTest(async (token) => {
    if (token === "freelancer-token") {
      return {
        userId: "user_fl_1",
        email: "fl@example.com",
        role: "freelancer",
        authProvider: "email",
        accountStatus: "active",
      };
    }
    if (token === "client-token") {
      return {
        userId: "user_cl_1",
        email: "cl@example.com",
        role: "client",
        authProvider: "email",
        accountStatus: "active",
      };
    }
    return null;
  });

  // Client cannot access freelancer-only chat-bridge endpoint
  const clientBridgeRes = await fetch(`${baseUrl}/api/projects/proj_1/chat-bridge/import-sources`, {
    method: "POST",
    headers: {
      Authorization: "Bearer client-token",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ conversationId: "conv_1", messageIds: ["msg_1"] }),
  });
  assert.equal(clientBridgeRes.status, 403);

  // Freelancer cannot access client-only /api/client/conversations
  const flClientConvRes = await fetch(`${baseUrl}/api/client/conversations`, {
    headers: { Authorization: "Bearer freelancer-token" },
  });
  assert.equal(flClientConvRes.status, 403);
});

test("messagingService enforces message length, forged system types, sender-only edit/delete, and idempotency via PG pool override", async () => {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const fakeConversationRow = {
    id: "conv_test_1",
    context_type: "application",
    listing_id: "lst_1",
    application_id: "app_1",
    invitation_id: null,
    client_project_id: null,
    linked_workspace_project_id: null,
    client_id: "user_cl_1",
    freelancer_id: "user_fl_1",
    title: "Mobile App",
    last_message_id: null,
    last_message_preview: null,
    last_message_at: null,
    last_sender_id: null,
    last_seq: 1,
    revision: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const fakeParticipantRow = {
    conversation_id: "conv_test_1",
    user_id: "user_fl_1",
    role: "freelancer",
    status: "active",
    account_status: "active",
    joined_at: new Date().toISOString(),
    last_delivered_seq: 1,
    last_read_seq: 1,
    last_delivered_at: new Date().toISOString(),
    last_read_at: new Date().toISOString(),
    unread_count: 0,
    archived_at: null,
    is_muted: false,
    muted_until: null,
    email_notifications_enabled: true,
    updated_at: new Date().toISOString(),
  };

  const existingMessageRow = {
    id: "msg_existing_1",
    conversation_id: "conv_test_1",
    sender_id: "user_cl_1",
    client_message_id: "cid_dup_1",
    seq: 1,
    conversation_revision: 1,
    message_type: "text",
    body: "Hello from client",
    is_deleted: false,
    is_pinned: false,
    pinned_at: null,
    pinned_by: null,
    edited_at: null,
    deleted_at: null,
    deleted_by: null,
    reply_to_message_id: null,
    metadata_json: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const makeExecutor = () => ({
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params });
      if (sql.includes("FROM public.profiles")) {
        return {
          rows: [{ id: params[0], display_name: "Test User", role: "freelancer", account_status: "active" }],
          rowCount: 1,
        };
      }
      if (sql.includes("FROM conversation_participants")) {
        return { rows: [fakeParticipantRow], rowCount: 1 };
      }
      if (sql.includes("FROM conversations")) {
        return { rows: [fakeConversationRow], rowCount: 1 };
      }
      if (sql.includes("FROM messages") && sql.includes("client_message_id")) {
        if (params.includes("cid_dup_1")) {
          return { rows: [existingMessageRow], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes("FROM messages WHERE id = $1 AND conversation_id = $2")) {
        return { rows: [existingMessageRow], rowCount: 1 };
      }
      if (sql.includes("FROM profiles")) {
        return {
          rows: [{ id: "user_cl_1", display_name: "Client A", avatar_url: null }],
          rowCount: 1,
        };
      }
      if (sql.includes("UPDATE conversation_participants") && sql.includes("last_read_seq")) {
        return { rows: [{ ...fakeParticipantRow, last_read_seq: 1 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  });

  setPgPoolOverrideForTest({
    ...makeExecutor(),
    async connect() {
      const exec = makeExecutor();
      return {
        ...exec,
        release() {},
      };
    },
    async end() {},
  });

  // 1. Rejects > 5000 chars
  await assert.rejects(
    () =>
      sendMessage({
        conversationId: "conv_test_1",
        senderId: "user_fl_1",
        clientMessageId: "cid_long",
        body: "x".repeat(5001),
      }),
    (err: unknown) => err instanceof MessagingError && err.status === 400
  );

  // 2. Rejects forged system message type
  await assert.rejects(
    () =>
      sendMessage({
        conversationId: "conv_test_1",
        senderId: "user_fl_1",
        clientMessageId: "cid_sys",
        messageType: "system",
        body: "Fake system notice",
      }),
    (err: unknown) => err instanceof MessagingError && err.status === 403
  );

  // 3. Idempotent replay returns existing message with deduplicated=true
  const dupResult = await sendMessage({
    conversationId: "conv_test_1",
    senderId: "user_fl_1",
    clientMessageId: "cid_dup_1",
    body: "Hello from client",
  });
  assert.equal(dupResult.deduplicated, true);
  assert.equal(dupResult.message.id, "msg_existing_1");

  // 4. Rejects editing another user's message
  await assert.rejects(
    () =>
      editMessage({
        conversationId: "conv_test_1",
        userId: "user_fl_1",
        messageId: "msg_existing_1",
        body: "Hijacked edit",
      }),
    (err: unknown) => err instanceof MessagingError && err.status === 403
  );

  // 5. Rejects deleting another user's message
  await assert.rejects(
    () =>
      deleteMessage({
        conversationId: "conv_test_1",
        userId: "user_fl_1",
        messageId: "msg_existing_1",
      }),
    (err: unknown) => err instanceof MessagingError && err.status === 403
  );

  // 6. markRead clamps to conversation last_seq and executes monotonically
  const readRes = await markRead({
    conversationId: "conv_test_1",
    userId: "user_fl_1",
    seq: 99,
  });
  assert.equal(readRes.lastReadSeq, 1);

  setPgPoolOverrideForTest(null);
});
