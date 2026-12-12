import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileText,
  FolderPlus,
  HelpCircle,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  MessageSquare,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Reply,
  RotateCcw,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useRealtimeChat } from "@/hooks/useRealtimeChat";
import {
  analyzeChatMessagesApi,
  createProject,
  getChatAttachmentSignedUrlApi,
  getConversationDetailApi,
  getProject,
  importChatToSourcesApi,
  linkAssignedClientProjectApi,
  linkClarificationReplyFromChatApi,
  listProjects,
  type ChatAttachment,
  type ChatMessage,
  type ConversationSummary,
} from "@/lib/api";
import type { RealProject } from "@/data/appTypes";
import { VoiceRecorder } from "@/components/messaging/VoiceRecorder";

interface MessagingWorkspaceProps {
  role: "client" | "freelancer";
  initialConversationId?: string | null;
  onSelectConversation?: (conversationId: string) => void;
}

const QUICK_EMOJIS = ["👍", "❤️", "🎉", "✅", "👀", "🙏"];
const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".zip",
  ".webm",
  ".ogg",
  ".mp4",
  ".m4a",
  ".mp3",
  ".wav",
]);

function formatTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatInboxTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return formatTime(iso);
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatDateHeading(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isSame = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (isSame(d, now)) return "Today";
  if (isSame(d, yesterday)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function contextLabel(ctx: ConversationSummary["contextType"]): string {
  if (ctx === "application") return "Application";
  if (ctx === "direct_inquiry") return "Direct Inquiry";
  if (ctx === "invitation") return "Invitation";
  return "Project";
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderSafeMessageBody(text: string): React.ReactNode {
  if (!text) return null;
  const urlRegex = /(https?:\/\/[^\s<>"']+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\/[^\s<>"']+$/.test(part)) {
      return (
        <a
          key={`${idx}-${part.slice(0, 16)}`}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className="underline decoration-ink/60 underline-offset-2 hover:text-mor break-all"
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function validateFileClient(file: File): string | null {
  if (file.size <= 0) return `${file.name} is empty.`;
  if (file.size > MAX_CHAT_FILE_BYTES) {
    return `${file.name} exceeds the 25 MB upload limit.`;
  }
  const dotIdx = file.name.lastIndexOf(".");
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `${file.name} has an unsupported file type (${ext || "unknown"}).`;
  }
  return null;
}

const AttachmentCard: React.FC<{
  conversationId: string;
  attachment: ChatAttachment;
  isOwn: boolean;
  onPreviewImage: (url: string, name: string) => void;
}> = ({ conversationId, attachment, isOwn, onPreviewImage }) => {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);

  const fetchUrl = useCallback(async (): Promise<string | null> => {
    setLoadingUrl(true);
    try {
      const res = await getChatAttachmentSignedUrlApi(conversationId, attachment.id);
      setSignedUrl(res.signedUrl);
      return res.signedUrl;
    } catch {
      return null;
    } finally {
      setLoadingUrl(false);
    }
  }, [attachment.id, conversationId]);

  useEffect(() => {
    if (attachment.attachmentKind === "image" || attachment.attachmentKind === "voice") {
      void fetchUrl();
    }
  }, [attachment.attachmentKind, fetchUrl]);

  const handleDownload = async () => {
    const url = await fetchUrl();
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (attachment.attachmentKind === "image") {
    return (
      <div className="mt-2 overflow-hidden rounded-lg border-[1.5px] border-ink bg-cream">
        {signedUrl ? (
          <button
            type="button"
            onClick={() => onPreviewImage(signedUrl, attachment.originalName)}
            className="block w-full text-left"
          >
            <img
              src={signedUrl}
              alt={attachment.originalName}
              className="max-h-56 w-full object-cover"
              loading="lazy"
            />
          </button>
        ) : (
          <div className="flex h-32 items-center justify-center bg-cream-dark text-xs text-ink/60">
            {loadingUrl ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageIcon className="h-5 w-5" />}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-ink/15 px-2.5 py-1.5 text-[11px] text-ink">
          <span className="truncate font-medium">{attachment.originalName}</span>
          <button
            type="button"
            onClick={handleDownload}
            className="shrink-0 rounded border border-ink/30 px-1.5 py-0.5 hover:bg-haldi"
            title="Download image"
          >
            <Download className="h-3 w-3" />
          </button>
        </div>
      </div>
    );
  }

  if (attachment.attachmentKind === "voice") {
    return (
      <div className="mt-2 rounded-lg border-[1.5px] border-ink bg-cream px-2.5 py-2 text-ink">
        <div className="mb-1 flex items-center justify-between text-[11px] font-medium">
          <span>Voice note</span>
          {attachment.durationMs ? (
            <span>{Math.round(attachment.durationMs / 1000)}s</span>
          ) : null}
        </div>
        {signedUrl ? (
          <audio controls preload="metadata" src={signedUrl} className="h-8 w-56 max-w-full" />
        ) : (
          <button
            type="button"
            onClick={() => void fetchUrl()}
            className="text-xs underline"
          >
            {loadingUrl ? "Loading audio..." : "Load voice note"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`mt-2 flex items-center justify-between gap-2.5 rounded-lg border-[1.5px] border-ink px-3 py-2 text-xs text-ink ${
        isOwn ? "bg-cream" : "bg-cream-dark"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        {attachment.attachmentKind === "archive" ? (
          <FileArchive className="h-4 w-4 shrink-0 text-ink" />
        ) : (
          <FileText className="h-4 w-4 shrink-0 text-ink" />
        )}
        <div className="min-w-0">
          <p className="truncate font-semibold">{attachment.originalName}</p>
          <p className="text-[11px] text-ink/60">{formatBytes(attachment.fileSize)}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleDownload}
        disabled={loadingUrl}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border-[1.5px] border-ink bg-white px-2 py-1 text-[11px] font-semibold hover:bg-haldi transition-colors"
      >
        {loadingUrl ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
        <span>Download</span>
      </button>
    </div>
  );
};

export const MessagingWorkspace: React.FC<MessagingWorkspaceProps> = ({
  role,
  initialConversationId = null,
  onSelectConversation,
}) => {
  const { user } = useAuth();
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(
    initialConversationId
  );

  useEffect(() => {
    if (initialConversationId) {
      setSelectedConversationId(initialConversationId);
    }
  }, [initialConversationId]);

  const {
    conversations,
    inboxFilter,
    setInboxFilter,
    inboxSearch,
    setInboxSearch,
    loadingInbox,
    loadInbox,
    messages,
    hasMoreOlder,
    loadingThread,
    loadingOlder,
    loadOlderMessages,
    otherLastDeliveredSeq,
    otherLastReadSeq,
    onlineUserIds,
    typingUserIds,
    realtimeStatus,
    error,
    setError,
    notifyTyping,
    sendMessageOptimistic,
    editMessage,
    deleteMessage,
    togglePin,
    toggleReaction,
    updatePreferences,
    refreshThread,
  } = useRealtimeChat(selectedConversationId);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId]
  );

  const [detailMeta, setDetailMeta] = useState<{
    conversation: ConversationSummary;
    listing: Record<string, unknown> | null;
    application: Record<string, unknown> | null;
    clientProject: Record<string, unknown> | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!selectedConversationId) {
      setDetailMeta(null);
      return;
    }
    getConversationDetailApi(selectedConversationId)
      .then((d) => {
        if (active) setDetailMeta(d);
      })
      .catch(() => {
        if (active) setDetailMeta(null);
      });
    return () => {
      active = false;
    };
  }, [selectedConversationId]);

  // Composer state & per-conversation drafts
  const draftsRef = useRef<Map<string, string>>(new Map());
  const [draft, setDraft] = useState("");
  const [stagedFiles, setStagedFiles] = useState<
    Array<{ file: File; durationMs: number | null }>
  >([]);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<ChatMessage | null>(null);
  const [replyClarificationId, setReplyClarificationId] = useState<string | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactionTargetId, setReactionTargetId] = useState<string | null>(null);
  const [isComposing, setIsComposing] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // Thread search & UI panels
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearchQuery, setThreadSearchQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deleteConfirmMsg, setDeleteConfirmMsg] = useState<ChatMessage | null>(null);
  const [imagePreview, setImagePreview] = useState<{ url: string; name: string } | null>(null);

  // Freelancer intelligence state
  const [selectedIdsForIntel, setSelectedIdsForIntel] = useState<Set<string>>(new Set());
  const [workspaceProjects, setWorkspaceProjects] = useState<RealProject[]>([]);
  const [linkedProject, setLinkedProject] = useState<RealProject | null>(null);
  const [linkProjectIdInput, setLinkProjectIdInput] = useState("");
  const [newProjectTitle, setNewProjectTitle] = useState("");
  const [intelBusy, setIntelBusy] = useState(false);
  const [intelNotice, setIntelNotice] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    action: string;
    provider: string;
    model: string;
    summary: string;
    candidateRequirements: Array<Record<string, unknown>>;
    missingInfo: Array<Record<string, unknown>>;
    conflicts: Array<Record<string, unknown>>;
  } | null>(null);
  const [clarificationToLink, setClarificationToLink] = useState("");

  // Scroll management
  const threadContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const prevScrollHeightRef = useRef<number>(0);
  const isPrependingRef = useRef<boolean>(false);
  const [isNearBottom, setIsNearBottom] = useState(true);
  const [hasUnreadBelow, setHasUnreadBelow] = useState(false);
  const lastSeenLastMsgIdRef = useRef<string | null>(null);

  // Save/restore draft when switching conversations
  const prevConvIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevConvIdRef.current && prevConvIdRef.current !== selectedConversationId) {
      draftsRef.current.set(prevConvIdRef.current, draft);
    }
    prevConvIdRef.current = selectedConversationId;
    setDraft(selectedConversationId ? draftsRef.current.get(selectedConversationId) ?? "" : "");
    setReplyTo(null);
    setEditingMsg(null);
    setReplyClarificationId(null);
    setStagedFiles([]);
    setSelectedIdsForIntel(new Set());
    setAiResult(null);
    setIntelNotice(null);
    setHasUnreadBelow(false);
    lastSeenLastMsgIdRef.current = null;
  }, [selectedConversationId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load freelancer workspace projects if needed
  const currentLinkedProjectId =
    activeConversation?.linkedWorkspaceProjectId ??
    detailMeta?.conversation?.linkedWorkspaceProjectId ??
    null;

  useEffect(() => {
    if (role !== "freelancer") return;
    listProjects()
      .then((list) => setWorkspaceProjects(list))
      .catch(() => setWorkspaceProjects([]));
  }, [role]);

  useEffect(() => {
    if (role !== "freelancer" || !currentLinkedProjectId) {
      setLinkedProject(null);
      return;
    }
    getProject(currentLinkedProjectId)
      .then((proj) => setLinkedProject(proj))
      .catch(() => setLinkedProject(null));
  }, [role, currentLinkedProjectId]);

  // Scroll listeners
  const handleThreadScroll = () => {
    const el = threadContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 120;
    setIsNearBottom(near);
    if (near) setHasUnreadBelow(false);

    if (el.scrollTop < 80 && hasMoreOlder && !loadingOlder && !loadingThread) {
      isPrependingRef.current = true;
      prevScrollHeightRef.current = el.scrollHeight;
      void loadOlderMessages();
    }
  };

  useEffect(() => {
    const el = threadContainerRef.current;
    if (!el) return;
    if (isPrependingRef.current && !loadingOlder) {
      const diff = el.scrollHeight - prevScrollHeightRef.current;
      el.scrollTop = Math.max(0, diff);
      isPrependingRef.current = false;
      return;
    }
    const last = messages[messages.length - 1];
    if (!last) return;
    if (lastSeenLastMsgIdRef.current === null) {
      el.scrollTop = el.scrollHeight;
      lastSeenLastMsgIdRef.current = last.id;
      return;
    }
    if (last.id !== lastSeenLastMsgIdRef.current) {
      lastSeenLastMsgIdRef.current = last.id;
      if (isNearBottom || last.senderId === user?.id) {
        el.scrollTop = el.scrollHeight;
        setHasUnreadBelow(false);
      } else {
        setHasUnreadBelow(true);
      }
    }
  }, [messages, loadingOlder, isNearBottom, user?.id]);

  const scrollToBottom = () => {
    const el = threadContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setHasUnreadBelow(false);
  };

  const handleSelectConv = (id: string) => {
    setSelectedConversationId(id);
    onSelectConversation?.(id);
  };

  const handleAddFiles = (filesList: FileList | File[]) => {
    const arr = Array.from(filesList);
    const valid: Array<{ file: File; durationMs: number | null }> = [];
    for (const f of arr) {
      const err = validateFileClient(f);
      if (err) {
        setError(err);
        continue;
      }
      valid.push({ file: f, durationMs: null });
    }
    if (valid.length > 0) {
      setStagedFiles((prev) => [...prev, ...valid].slice(0, 5));
    }
  };

  const handleVoiceRecorded = (file: File, durationMs: number) => {
    setStagedFiles((prev) => [...prev, { file, durationMs }].slice(0, 5));
  };

  const handleSend = async () => {
    if (!selectedConversationId) return;
    const trimmed = draft.trim();

    if (editingMsg) {
      if (!trimmed) return;
      await editMessage(editingMsg.id, trimmed);
      setEditingMsg(null);
      setDraft("");
      return;
    }

    if (!trimmed && stagedFiles.length === 0) return;

    const files = stagedFiles.map((s) => s.file);
    const durations = stagedFiles.map((s) => s.durationMs);
    const hasVoice = files.length > 0 && durations.some((d) => d !== null);

    const msgType = replyClarificationId
      ? "clarification_reply"
      : hasVoice
      ? "voice"
      : files.length > 0 && !trimmed
      ? "attachment"
      : "text";

    const currentReply = replyTo;
    const currentClarId = replyClarificationId;

    setDraft("");
    draftsRef.current.set(selectedConversationId, "");
    setStagedFiles([]);
    setReplyTo(null);
    setReplyClarificationId(null);
    setShowEmojiPicker(false);

    await sendMessageOptimistic({
      body: trimmed,
      replyToMessageId: currentReply?.id ?? null,
      messageType: msgType,
      clarificationId: currentClarId ?? undefined,
      files,
      durationsMs: durations,
    });
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      if (editingMsg) setEditingMsg(null);
      if (replyTo) setReplyTo(null);
      if (replyClarificationId) setReplyClarificationId(null);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey && !isComposing) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleLinkProject = async (targetProjectId?: string) => {
    const clientProjectId = activeConversation?.clientProjectId;
    if (!clientProjectId) return;
    setIntelBusy(true);
    setIntelNotice(null);
    try {
      let projectIdToLink = targetProjectId ?? linkProjectIdInput;
      if (!projectIdToLink && newProjectTitle.trim()) {
        const created = await createProject({
          name: newProjectTitle.trim(),
          description: `Linked from client engagement: ${activeConversation.title}`,
          processing_mode: "online",
        });
        projectIdToLink = created.id;
        setNewProjectTitle("");
        const refreshed = await listProjects();
        setWorkspaceProjects(refreshed);
      }
      if (!projectIdToLink) {
        setIntelNotice("Select an existing project or enter a new project name.");
        return;
      }
      await linkAssignedClientProjectApi(clientProjectId, projectIdToLink);
      await loadInbox(true);
      const proj = await getProject(projectIdToLink);
      setLinkedProject(proj);
      setIntelNotice(`Linked project "${proj.name}".`);
    } catch (err) {
      setIntelNotice(err instanceof Error ? err.message : "Failed to link project.");
    } finally {
      setIntelBusy(false);
    }
  };

  const handleImportToSources = async () => {
    if (!linkedProject || !selectedConversationId || selectedIdsForIntel.size === 0) return;
    setIntelBusy(true);
    setIntelNotice(null);
    try {
      const selectedMsgs = messages.filter((m) => selectedIdsForIntel.has(m.id));
      const attachmentIds = selectedMsgs.flatMap((m) => m.attachments.map((a) => a.id));
      const res = await importChatToSourcesApi(linkedProject.id, {
        conversationId: selectedConversationId,
        messageIds: selectedMsgs.map((m) => m.id),
        attachmentIds,
      });
      setIntelNotice(`Imported ${res.sources.length} source record(s) into "${linkedProject.name}".`);
      setSelectedIdsForIntel(new Set());
    } catch (err) {
      setIntelNotice(err instanceof Error ? err.message : "Failed to import chat evidence.");
    } finally {
      setIntelBusy(false);
    }
  };

  const handleAnalyzeSelected = async (action: "summarize" | "extract_requirements") => {
    if (!linkedProject || !selectedConversationId || selectedIdsForIntel.size === 0) return;
    setIntelBusy(true);
    setIntelNotice(null);
    setAiResult(null);
    try {
      const res = await analyzeChatMessagesApi(linkedProject.id, {
        conversationId: selectedConversationId,
        messageIds: Array.from(selectedIdsForIntel),
        action,
      });
      setAiResult(res);
    } catch (err) {
      setIntelNotice(err instanceof Error ? err.message : "AI analysis failed.");
    } finally {
      setIntelBusy(false);
    }
  };

  const handleLinkClarificationReply = async (messageId: string) => {
    if (!linkedProject || !selectedConversationId || !clarificationToLink) return;
    setIntelBusy(true);
    setIntelNotice(null);
    try {
      await linkClarificationReplyFromChatApi(linkedProject.id, {
        conversationId: selectedConversationId,
        clarificationId: clarificationToLink,
        messageId,
      });
      setIntelNotice("Linked message as clarification response.");
      setClarificationToLink("");
    } catch (err) {
      setIntelNotice(err instanceof Error ? err.message : "Failed to link clarification reply.");
    } finally {
      setIntelBusy(false);
    }
  };

  const filteredMessages = useMemo(() => {
    const q = threadSearchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        !m.isDeleted &&
        (m.body.toLowerCase().includes(q) ||
          m.attachments.some((a) => a.originalName.toLowerCase().includes(q)))
    );
  }, [messages, threadSearchQuery]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.isDeleted),
    [messages]
  );

  const otherTyping = useMemo(() => {
    if (!activeConversation) return false;
    return typingUserIds.has(activeConversation.otherParticipant.userId);
  }, [activeConversation, typingUserIds]);

  const otherOnline = useMemo(() => {
    if (!activeConversation) return false;
    return onlineUserIds.has(activeConversation.otherParticipant.userId);
  }, [activeConversation, onlineUserIds]);

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[540px] w-full overflow-hidden rounded-xl border-2 border-ink bg-cream shadow-[4px_4px_0_0_#1A1A1A]">
      {/* Left Pane: Inbox */}
      <aside
        className={`${
          selectedConversationId ? "hidden md:flex" : "flex"
        } w-full md:w-80 lg:w-88 shrink-0 flex-col border-r-2 border-ink bg-white`}
      >
        <div className="border-b-2 border-ink bg-cream px-4 py-3">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="font-serif text-lg font-bold text-ink">
              {role === "client" ? "Conversations" : "Messages"}
            </h2>
            <span
              className={`inline-flex items-center gap-1 rounded-full border border-ink px-2 py-0.5 text-[10px] font-bold uppercase ${
                realtimeStatus === "connected"
                  ? "bg-emerald-100 text-emerald-900"
                  : realtimeStatus === "reconnecting"
                  ? "bg-haldi/40 text-ink"
                  : "bg-red-100 text-red-900"
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current" />
              {realtimeStatus}
            </span>
          </div>

          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/50" />
            <input
              type="search"
              value={inboxSearch}
              onChange={(e) => setInboxSearch(e.target.value)}
              placeholder="Search people or threads..."
              className="w-full rounded-lg border-[1.5px] border-ink bg-white py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-ink/45 focus:outline-none focus:ring-2 focus:ring-haldi"
            />
          </div>

          <div className="flex gap-1.5">
            {(["all", "unread", "archived"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setInboxFilter(tab)}
                className={`flex-1 rounded-md border-[1.5px] px-2 py-1 text-[11px] font-bold capitalize transition-colors ${
                  inboxFilter === tab
                    ? "border-ink bg-haldi text-ink"
                    : "border-transparent bg-cream-dark text-ink/70 hover:border-ink/30"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-ink/10">
          {loadingInbox ? (
            <div className="flex items-center justify-center py-12 text-xs text-ink/60">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading conversations...
            </div>
          ) : conversations.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <MessageSquare className="mx-auto mb-2.5 h-8 w-8 text-ink/30" />
              <p className="text-sm font-semibold text-ink">No conversations yet</p>
              <p className="mt-1 text-xs text-ink/60">
                {inboxFilter === "archived"
                  ? "Archived threads will appear here."
                  : role === "client"
                  ? "Start a conversation from a freelancer profile, application, or project."
                  : "Apply to opportunities or reply when clients reach out."}
              </p>
            </div>
          ) : (
            conversations.map((conv) => {
              const selected = conv.id === selectedConversationId;
              const online = onlineUserIds.has(conv.otherParticipant.userId);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => handleSelectConv(conv.id)}
                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                    selected ? "bg-haldi/25" : "hover:bg-cream/80"
                  }`}
                >
                  <div className="relative shrink-0">
                    {conv.otherParticipant.avatarUrl ? (
                      <img
                        src={conv.otherParticipant.avatarUrl}
                        alt={conv.otherParticipant.displayName}
                        className="h-10 w-10 rounded-full border-[1.5px] border-ink object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full border-[1.5px] border-ink bg-mor text-xs font-bold text-white">
                        {getInitials(conv.otherParticipant.displayName)}
                      </div>
                    )}
                    {online && (
                      <span
                        title="Online"
                        className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white bg-emerald-500"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-bold text-ink">
                        {conv.otherParticipant.displayName}
                      </p>
                      <span className="shrink-0 text-[11px] text-ink/55">
                        {formatInboxTime(conv.lastMessageAt ?? conv.updatedAt)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className="rounded border border-ink/25 bg-cream px-1.5 py-0 text-[10px] font-semibold text-ink/80">
                        {contextLabel(conv.contextType)}
                      </span>
                      <span className="truncate text-[11px] font-medium text-ink/70">
                        {conv.title}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-ink/70">
                        {conv.lastMessagePreview || "No messages yet"}
                      </p>
                      <div className="flex shrink-0 items-center gap-1">
                        {conv.isMuted && <BellOff className="h-3 w-3 text-ink/45" />}
                        {conv.unreadCount > 0 && (
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-ink bg-haldi px-1.5 text-[10px] font-extrabold text-ink">
                            {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Center Pane: Thread */}
      <section
        className={`${
          selectedConversationId ? "flex" : "hidden md:flex"
        } relative min-w-0 flex-1 flex-col bg-cream`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            handleAddFiles(e.dataTransfer.files);
          }
        }}
      >
        {!activeConversation && !selectedConversationId ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border-2 border-ink bg-haldi shadow-[3px_3px_0_0_#1A1A1A]">
              <MessageSquare className="h-7 w-7 text-ink" />
            </div>
            <h3 className="font-serif text-xl font-bold text-ink">
              Select a conversation
            </h3>
            <p className="mt-1.5 max-w-sm text-xs text-ink/70">
              Real-time client–freelancer messaging with private attachments, voice notes, and BriefReady intelligence links.
            </p>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="flex items-center justify-between gap-2 border-b-2 border-ink bg-white px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedConversationId(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink bg-cream md:hidden"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-serif text-base font-bold text-ink">
                      {activeConversation?.otherParticipant.displayName ?? "Conversation"}
                    </h3>
                    <span className="rounded border border-ink/30 bg-cream px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink">
                      {activeConversation?.otherParticipant.role ?? ""}
                    </span>
                    {otherOnline && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        Online
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-ink/65">
                    {otherTyping ? (
                      <span className="font-semibold text-mor">Typing...</span>
                    ) : (
                      activeConversation?.title ?? ""
                    )}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {role === "client" && activeConversation?.clientProjectId && (
                  <Link
                    to={`/client/projects/${activeConversation.clientProjectId}`}
                    className="hidden sm:inline-flex items-center gap-1 rounded-lg border-[1.5px] border-ink bg-cream px-2.5 py-1 text-xs font-semibold hover:bg-haldi transition-colors"
                  >
                    <span>Project</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
                {role === "freelancer" && linkedProject && (
                  <Link
                    to={`/app/projects/${linkedProject.id}`}
                    className="hidden sm:inline-flex items-center gap-1 rounded-lg border-[1.5px] border-ink bg-haldi px-2.5 py-1 text-xs font-bold hover:bg-haldi/80 transition-colors"
                  >
                    <span>{linkedProject.name}</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => setThreadSearchOpen((v) => !v)}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-ink transition-colors ${
                    threadSearchOpen ? "bg-haldi" : "bg-cream hover:bg-cream-dark"
                  }`}
                  title="Search messages"
                >
                  <Search className="h-4 w-4" />
                </button>

                {activeConversation && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void updatePreferences(activeConversation.id, {
                          isMuted: !activeConversation.isMuted,
                        })
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-ink bg-cream hover:bg-cream-dark"
                      title={activeConversation.isMuted ? "Unmute" : "Mute"}
                    >
                      {activeConversation.isMuted ? (
                        <BellOff className="h-4 w-4 text-ink/60" />
                      ) : (
                        <BellRing className="h-4 w-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void updatePreferences(activeConversation.id, {
                          archived: !activeConversation.archivedAt,
                        })
                      }
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-[1.5px] border-ink bg-cream hover:bg-cream-dark"
                      title={activeConversation.archivedAt ? "Unarchive" : "Archive"}
                    >
                      {activeConversation.archivedAt ? (
                        <ArchiveRestore className="h-4 w-4" />
                      ) : (
                        <Archive className="h-4 w-4" />
                      )}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setDrawerOpen((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border-[1.5px] border-ink px-2.5 py-1 text-xs font-bold transition-colors ${
                    drawerOpen ? "bg-mor text-white" : "bg-cream text-ink hover:bg-haldi"
                  }`}
                  title="Details & BriefReady Tools"
                >
                  <Info className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">
                    {role === "freelancer" ? "Tools" : "Details"}
                  </span>
                </button>
              </div>
            </header>

            {threadSearchOpen && (
              <div className="flex items-center gap-2 border-b border-ink/20 bg-white px-4 py-2">
                <Search className="h-3.5 w-3.5 text-ink/50" />
                <input
                  type="search"
                  value={threadSearchQuery}
                  onChange={(e) => setThreadSearchQuery(e.target.value)}
                  placeholder="Filter loaded messages..."
                  className="flex-1 bg-transparent text-xs text-ink focus:outline-none"
                />
                {threadSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setThreadSearchQuery("")}
                    className="text-xs text-ink/60 hover:text-ink"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}

            {pinnedMessages.length > 0 && (
              <div className="flex items-center justify-between gap-2 border-b border-ink/20 bg-haldi/25 px-4 py-1.5 text-xs text-ink">
                <div className="flex min-w-0 items-center gap-2">
                  <Pin className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate font-semibold">
                    Pinned: {pinnedMessages[pinnedMessages.length - 1].body || "Attachment"}
                  </span>
                </div>
                <span className="shrink-0 text-[11px] font-bold">
                  {pinnedMessages.length} pinned
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-center justify-between gap-2 border-b border-red-300 bg-red-50 px-4 py-2 text-xs text-red-900">
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="font-bold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Message List */}
            <div
              ref={threadContainerRef}
              onScroll={handleThreadScroll}
              className="relative flex-1 overflow-y-auto px-4 py-4 space-y-2"
            >
              {hasMoreOlder && (
                <div className="flex justify-center pb-2">
                  <button
                    type="button"
                    onClick={() => void loadOlderMessages()}
                    disabled={loadingOlder}
                    className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-3 py-1 text-xs font-semibold hover:bg-haldi"
                  >
                    {loadingOlder && <Loader2 className="h-3 w-3 animate-spin" />}
                    <span>Load older messages</span>
                  </button>
                </div>
              )}

              {loadingThread ? (
                <div className="flex items-center justify-center py-16 text-xs text-ink/60">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading messages...
                </div>
              ) : filteredMessages.length === 0 ? (
                <div className="py-16 text-center text-xs text-ink/60">
                  {threadSearchQuery
                    ? "No messages match your search."
                    : "No messages yet. Say hello to start the conversation!"}
                </div>
              ) : (
                filteredMessages.map((msg, idx) => {
                  const prev = idx > 0 ? filteredMessages[idx - 1] : null;
                  const showDate =
                    !prev ||
                    new Date(prev.createdAt).toDateString() !==
                      new Date(msg.createdAt).toDateString();
                  const isOwn = msg.senderId === user?.id;
                  const grouped =
                    Boolean(prev) &&
                    !showDate &&
                    prev?.senderId === msg.senderId &&
                    msg.messageType !== "system" &&
                    prev?.messageType !== "system" &&
                    new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime() <
                      5 * 60 * 1000;

                  if (msg.messageType === "system") {
                    return (
                      <React.Fragment key={msg.id}>
                        {showDate && (
                          <div className="my-3 flex justify-center">
                            <span className="rounded-full border border-ink/20 bg-white px-3 py-0.5 text-[11px] font-semibold text-ink/70">
                              {formatDateHeading(msg.createdAt)}
                            </span>
                          </div>
                        )}
                        <div className="my-2 flex justify-center">
                          <div className="rounded-lg border border-ink/20 bg-white/80 px-3 py-1 text-center text-xs text-ink/75">
                            {msg.body}
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  }

                  const isRead = isOwn && !msg.localStatus && msg.seq <= otherLastReadSeq;
                  const isDelivered =
                    isOwn && !msg.localStatus && !isRead && msg.seq <= otherLastDeliveredSeq;
                  const intelSelected = selectedIdsForIntel.has(msg.id);

                  return (
                    <React.Fragment key={msg.id}>
                      {showDate && (
                        <div className="my-3 flex justify-center">
                          <span className="rounded-full border border-ink/20 bg-white px-3 py-0.5 text-[11px] font-semibold text-ink/70">
                            {formatDateHeading(msg.createdAt)}
                          </span>
                        </div>
                      )}

                      <div
                        className={`group flex items-end gap-2 ${
                          isOwn ? "justify-end" : "justify-start"
                        } ${grouped ? "mt-0.5" : "mt-2.5"}`}
                      >
                        {role === "freelancer" && linkedProject && drawerOpen && !msg.isDeleted && (
                          <input
                            type="checkbox"
                            checked={intelSelected}
                            onChange={(e) => {
                              setSelectedIdsForIntel((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(msg.id);
                                else next.delete(msg.id);
                                return next;
                              });
                            }}
                            aria-label="Select message for BriefReady intelligence"
                            className="mb-2 h-4 w-4 accent-mor"
                          />
                        )}

                        <div
                          className={`relative max-w-[82%] sm:max-w-[70%] rounded-xl border-[1.5px] border-ink px-3.5 py-2 shadow-[2px_2px_0_0_#1A1A1A] ${
                            msg.isDeleted
                              ? "bg-cream-dark text-ink/60 italic"
                              : msg.messageType === "clarification_request"
                              ? "bg-haldi/35 text-ink"
                              : msg.messageType === "brief_share"
                              ? "bg-mor/10 text-ink"
                              : isOwn
                              ? "bg-haldi text-ink"
                              : "bg-white text-ink"
                          }`}
                        >
                          {!grouped && (
                            <div className="mb-1 flex items-center justify-between gap-3 text-[11px] font-bold text-ink/75">
                              <span>{isOwn ? "You" : msg.senderName}</span>
                              {msg.isPinned && <Pin className="h-3 w-3 text-mor" />}
                            </div>
                          )}

                          {msg.replyTo && (
                            <div className="mb-1.5 rounded border-l-2 border-ink bg-cream/80 px-2 py-1 text-[11px] text-ink/80">
                              <p className="font-bold">{msg.replyTo.senderName}</p>
                              <p className="truncate">
                                {msg.replyTo.isDeleted
                                  ? "Deleted message"
                                  : msg.replyTo.body || "Attachment"}
                              </p>
                            </div>
                          )}

                          {msg.messageType === "clarification_request" && !msg.isDeleted && (
                            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-mor">
                              <HelpCircle className="h-3.5 w-3.5" />
                              <span>Clarification Request</span>
                            </div>
                          )}

                          {msg.messageType === "clarification_reply" && !msg.isDeleted && (
                            <div className="mb-1 inline-flex items-center gap-1 rounded border border-ink/30 bg-white px-1.5 py-0.5 text-[10px] font-bold text-mor">
                              Clarification Reply
                            </div>
                          )}

                          {msg.messageType === "brief_share" && !msg.isDeleted && (
                            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-mor">
                              <FileText className="h-3.5 w-3.5" />
                              <span>Shared Project Brief</span>
                            </div>
                          )}

                          {msg.isDeleted ? (
                            <p className="text-xs">This message was deleted.</p>
                          ) : (
                            <>
                              {msg.body && (
                                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                                  {renderSafeMessageBody(msg.body)}
                                </p>
                              )}

                              {msg.attachments.map((att) => (
                                <AttachmentCard
                                  key={att.id}
                                  conversationId={msg.conversationId}
                                  attachment={att}
                                  isOwn={isOwn}
                                  onPreviewImage={(url, name) => setImagePreview({ url, name })}
                                />
                              ))}

                              {role === "client" &&
                                msg.messageType === "clarification_request" &&
                                typeof msg.metadata?.clarification_id === "string" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplyTo(msg);
                                      setReplyClarificationId(String(msg.metadata.clarification_id));
                                    }}
                                    className="mt-2 inline-flex items-center gap-1 rounded-md border border-ink bg-white px-2.5 py-1 text-xs font-bold hover:bg-haldi"
                                  >
                                    <Reply className="h-3 w-3" />
                                    <span>Answer Clarification</span>
                                  </button>
                                )}
                            </>
                          )}

                          {/* Reactions */}
                          {msg.reactions.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {msg.reactions.map((r) => (
                                <button
                                  key={r.emoji}
                                  type="button"
                                  onClick={() => void toggleReaction(msg.id, r.emoji)}
                                  className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-semibold ${
                                    r.reactedByMe
                                      ? "border-ink bg-mor text-white"
                                      : "border-ink/30 bg-cream text-ink hover:border-ink"
                                  }`}
                                >
                                  <span>{r.emoji}</span>
                                  <span>{r.count}</span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Footer metadata & receipts */}
                          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-ink/60">
                            {msg.editedAt && !msg.isDeleted && <span>edited</span>}
                            <span>{formatTime(msg.createdAt)}</span>
                            {isOwn && (
                              <span title={msg.localStatus ?? (isRead ? "Read" : isDelivered ? "Delivered" : "Sent")}>
                                {msg.localStatus === "sending" ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : msg.localStatus === "failed" ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void sendMessageOptimistic({
                                        body: msg.body,
                                        replyToMessageId: msg.replyToMessageId,
                                        messageType: msg.messageType,
                                        retryClientMessageId: msg.clientMessageId ?? undefined,
                                      })
                                    }
                                    className="inline-flex items-center gap-0.5 font-bold text-red-700 underline"
                                  >
                                    <RotateCcw className="h-3 w-3" /> Retry
                                  </button>
                                ) : isRead ? (
                                  <CheckCheck className="h-3.5 w-3.5 text-mor" />
                                ) : isDelivered ? (
                                  <CheckCheck className="h-3.5 w-3.5 text-ink/65" />
                                ) : (
                                  <Check className="h-3.5 w-3.5 text-ink/65" />
                                )}
                              </span>
                            )}
                          </div>

                          {/* Hover Action Bar */}
                          {!msg.isDeleted && !msg.localStatus && (
                            <div
                              className={`absolute -top-3 ${
                                isOwn ? "left-2" : "right-2"
                              } hidden group-hover:flex items-center gap-0.5 rounded-lg border border-ink bg-white px-1 py-0.5 shadow-sm`}
                            >
                              <button
                                type="button"
                                onClick={() => setReplyTo(msg)}
                                className="rounded p-1 hover:bg-cream"
                                title="Reply"
                              >
                                <Reply className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setReactionTargetId((prevId) => (prevId === msg.id ? null : msg.id))
                                }
                                className="rounded p-1 hover:bg-cream"
                                title="React"
                              >
                                <Smile className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void togglePin(msg.id, !msg.isPinned)}
                                className="rounded p-1 hover:bg-cream"
                                title={msg.isPinned ? "Unpin" : "Pin"}
                              >
                                {msg.isPinned ? (
                                  <PinOff className="h-3 w-3" />
                                ) : (
                                  <Pin className="h-3 w-3" />
                                )}
                              </button>
                              {msg.body && (
                                <button
                                  type="button"
                                  onClick={() => void navigator.clipboard.writeText(msg.body)}
                                  className="rounded p-1 hover:bg-cream"
                                  title="Copy"
                                >
                                  <Copy className="h-3 w-3" />
                                </button>
                              )}
                              {isOwn && msg.messageType === "text" && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(msg);
                                    setDraft(msg.body);
                                  }}
                                  className="rounded p-1 hover:bg-cream"
                                  title="Edit"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                              )}
                              {isOwn && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmMsg(msg)}
                                  className="rounded p-1 text-red-700 hover:bg-red-50"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          )}

                          {reactionTargetId === msg.id && (
                            <div className="mt-1.5 flex items-center gap-1 rounded-lg border border-ink bg-white p-1">
                              {QUICK_EMOJIS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => {
                                    setReactionTargetId(null);
                                    void toggleReaction(msg.id, em);
                                  }}
                                  className="rounded px-1.5 py-0.5 text-sm hover:bg-haldi"
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}

              {hasUnreadBelow && (
                <button
                  type="button"
                  onClick={scrollToBottom}
                  className="sticky bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full border-[1.5px] border-ink bg-haldi px-3 py-1 text-xs font-bold shadow-[2px_2px_0_0_#1A1A1A]"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                  <span>New messages</span>
                </button>
              )}
            </div>

            {dragActive && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-haldi/35 backdrop-blur-[1px]">
                <div className="rounded-xl border-2 border-dashed border-ink bg-white px-6 py-4 text-sm font-bold text-ink">
                  Drop files to attach (max 25 MB)
                </div>
              </div>
            )}

            {/* Composer */}
            <footer className="border-t-2 border-ink bg-white px-3 py-2.5">
              {(replyTo || editingMsg || replyClarificationId) && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-ink/30 bg-cream px-3 py-1.5 text-xs">
                  <div className="min-w-0">
                    <span className="font-bold text-mor">
                      {editingMsg
                        ? "Editing message"
                        : replyClarificationId
                        ? "Answering clarification"
                        : `Replying to ${replyTo?.senderName}`}
                    </span>
                    <p className="truncate text-ink/70">
                      {editingMsg ? editingMsg.body : replyTo?.body || "Attachment"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMsg(null);
                      setReplyTo(null);
                      setReplyClarificationId(null);
                    }}
                    className="rounded p-1 hover:bg-cream-dark"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {stagedFiles.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {stagedFiles.map((sf, idx) => (
                    <div
                      key={`${sf.file.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-ink bg-cream px-2.5 py-1 text-xs"
                    >
                      <span className="max-w-44 truncate font-semibold">{sf.file.name}</span>
                      <span className="text-[10px] text-ink/60">
                        {formatBytes(sf.file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setStagedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded hover:text-red-700"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {showEmojiPicker && (
                <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-ink bg-cream px-2.5 py-1.5">
                  {QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setDraft((prev) => `${prev}${em}`)}
                      className="rounded px-1.5 py-0.5 text-base hover:bg-haldi"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) handleAddFiles(e.target.files);
                    e.target.value = "";
                  }}
                />
                {!editingMsg && (
                  <>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-ink bg-cream hover:bg-haldi"
                      title="Attach file"
                    >
                      <Paperclip className="h-4 w-4" />
                    </button>
                    <VoiceRecorder
                      onRecorded={handleVoiceRecorded}
                      onError={(m) => setError(m)}
                      disabled={!selectedConversationId}
                    />
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowEmojiPicker((v) => !v)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-[1.5px] border-ink bg-cream hover:bg-haldi"
                  title="Emoji"
                >
                  <Smile className="h-4 w-4" />
                </button>

                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    notifyTyping();
                  }}
                  onKeyDown={handleComposerKeyDown}
                  onCompositionStart={() => setIsComposing(true)}
                  onCompositionEnd={() => setIsComposing(false)}
                  placeholder="Write a message... (Enter to send, Shift+Enter for new line)"
                  className="max-h-32 min-h-[38px] flex-1 resize-y rounded-lg border-[1.5px] border-ink bg-cream px-3 py-2 text-sm text-ink placeholder:text-ink/45 focus:bg-white focus:outline-none focus:ring-2 focus:ring-haldi"
                />

                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={!draft.trim() && stagedFiles.length === 0}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-haldi px-3.5 text-xs font-bold text-ink shadow-[2px_2px_0_0_#1A1A1A] hover:translate-y-[-1px] disabled:opacity-45 disabled:shadow-none transition-all"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{editingMsg ? "Save" : "Send"}</span>
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {/* Right Pane: Details & BriefReady Intelligence Drawer */}
      {drawerOpen && activeConversation && (
        <aside className="fixed inset-y-0 right-0 z-30 flex w-80 flex-col border-l-2 border-ink bg-white shadow-xl lg:static lg:z-auto lg:shadow-none">
          <div className="flex items-center justify-between border-b-2 border-ink bg-cream px-4 py-3">
            <h3 className="font-serif text-sm font-bold text-ink">
              {role === "freelancer" ? "BriefReady Intelligence" : "Conversation Details"}
            </h3>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded p-1 hover:bg-cream-dark"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs text-ink">
            <div className="rounded-lg border-[1.5px] border-ink bg-cream p-3 space-y-1">
              <p className="font-bold">{activeConversation.title}</p>
              <p className="text-ink/70">
                Context: <span className="font-semibold">{contextLabel(activeConversation.contextType)}</span>
              </p>
              {activeConversation.applicationStatus && (
                <p className="text-ink/70">
                  Application: <span className="font-semibold capitalize">{activeConversation.applicationStatus}</span>
                </p>
              )}
              {activeConversation.clientProjectStatus && (
                <p className="text-ink/70">
                  Client Project: <span className="font-semibold capitalize">{activeConversation.clientProjectStatus}</span>
                </p>
              )}
              <button
                type="button"
                onClick={() => void refreshThread()}
                className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold underline"
              >
                <RotateCcw className="h-3 w-3" /> Sync thread now
              </button>
            </div>

            {role === "freelancer" && (
              <>
                {!linkedProject ? (
                  <div className="rounded-lg border-[1.5px] border-ink bg-white p-3 space-y-2.5">
                    <p className="font-bold">Link BriefReady Project</p>
                    {!activeConversation.clientProjectId ? (
                      <p className="text-ink/65">
                        A project can be linked once the client accepts an application or creates an assigned project.
                      </p>
                    ) : (
                      <>
                        <select
                          value={linkProjectIdInput}
                          onChange={(e) => setLinkProjectIdInput(e.target.value)}
                          className="w-full rounded border border-ink bg-cream px-2 py-1.5 text-xs"
                        >
                          <option value="">Select existing project...</option>
                          {workspaceProjects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={newProjectTitle}
                            onChange={(e) => setNewProjectTitle(e.target.value)}
                            placeholder="Or new project name..."
                            className="flex-1 rounded border border-ink bg-cream px-2 py-1.5 text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={intelBusy}
                          onClick={() => void handleLinkProject()}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-haldi px-3 py-1.5 font-bold hover:bg-haldi/80 disabled:opacity-50"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>{intelBusy ? "Linking..." : "Link Project"}</span>
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="rounded-lg border-[1.5px] border-ink bg-haldi/20 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{linkedProject.name}</span>
                        <Link
                          to={`/app/projects/${linkedProject.id}`}
                          className="inline-flex items-center gap-0.5 font-bold text-mor underline"
                        >
                          Open <ChevronRight className="h-3 w-3" />
                        </Link>
                      </div>
                      <p className="mt-1 text-[11px] text-ink/70">
                        AI mode:{" "}
                        <span className="font-bold uppercase">
                          {linkedProject.processing_config?.processing_mode ?? "online"}
                        </span>
                      </p>
                      <p className="mt-1 text-[11px] text-ink/70">
                        Select messages using the checkboxes in the thread ({selectedIdsForIntel.size} selected).
                      </p>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={intelBusy || selectedIdsForIntel.size === 0}
                        onClick={() => void handleImportToSources()}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-white px-3 py-2 font-bold hover:bg-haldi disabled:opacity-45"
                      >
                        <FolderPlus className="h-3.5 w-3.5" />
                        <span>Add to Project Sources</span>
                      </button>

                      <button
                        type="button"
                        disabled={intelBusy || selectedIdsForIntel.size === 0}
                        onClick={() => void handleAnalyzeSelected("summarize")}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-white px-3 py-2 font-bold hover:bg-cream disabled:opacity-45"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-mor" />
                        <span>
                          Summarize Selected ({linkedProject.processing_config?.processing_mode ?? "online"})
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={intelBusy || selectedIdsForIntel.size === 0}
                        onClick={() => void handleAnalyzeSelected("extract_requirements")}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border-[1.5px] border-ink bg-white px-3 py-2 font-bold hover:bg-cream disabled:opacity-45"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-mor" />
                        <span>Extract Candidate Requirements</span>
                      </button>
                    </div>

                    {selectedIdsForIntel.size === 1 && (
                      <div className="rounded-lg border border-ink/30 bg-cream p-2.5 space-y-1.5">
                        <p className="font-bold">Link Reply to Clarification</p>
                        <input
                          type="text"
                          value={clarificationToLink}
                          onChange={(e) => setClarificationToLink(e.target.value)}
                          placeholder="Clarification ID..."
                          className="w-full rounded border border-ink bg-white px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={intelBusy || !clarificationToLink.trim()}
                          onClick={() => {
                            const onlyId = Array.from(selectedIdsForIntel)[0];
                            if (onlyId) void handleLinkClarificationReply(onlyId);
                          }}
                          className="w-full rounded border border-ink bg-white py-1 font-bold hover:bg-haldi disabled:opacity-45"
                        >
                          Link Selected Message
                        </button>
                      </div>
                    )}

                    {intelNotice && (
                      <div className="rounded-lg border border-ink bg-cream p-2.5 text-[11px] font-medium">
                        {intelNotice}
                      </div>
                    )}

                    {aiResult && (
                      <div className="rounded-lg border-[1.5px] border-ink bg-cream p-3 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase text-mor">
                          <span>{aiResult.provider} · {aiResult.model}</span>
                          <span>Review Required</span>
                        </div>
                        {aiResult.summary && <p className="leading-relaxed">{aiResult.summary}</p>}
                        {aiResult.candidateRequirements.length > 0 && (
                          <div>
                            <p className="font-bold">Candidate Requirements ({aiResult.candidateRequirements.length})</p>
                            <ul className="mt-1 list-disc pl-4 space-y-0.5">
                              {aiResult.candidateRequirements.slice(0, 6).map((req, i) => (
                                <li key={i}>{String(req.title ?? req.description ?? "Requirement")}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}

      {/* Delete confirmation modal */}
      {deleteConfirmMsg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-sm rounded-xl border-2 border-ink bg-white p-5 shadow-[4px_4px_0_0_#1A1A1A]">
            <h4 className="font-serif text-base font-bold text-ink">Delete message?</h4>
            <p className="mt-1.5 text-xs text-ink/75">
              This removes the message body for both participants. This action cannot be undone.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmMsg(null)}
                className="rounded-lg border-[1.5px] border-ink bg-cream px-3 py-1.5 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = deleteConfirmMsg;
                  setDeleteConfirmMsg(null);
                  void deleteMessage(target.id);
                }}
                className="rounded-lg border-[1.5px] border-ink bg-red-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Image preview modal */}
      {imagePreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setImagePreview(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-xl border-2 border-ink bg-white p-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="truncate text-xs font-bold text-ink">{imagePreview.name}</span>
              <button
                type="button"
                onClick={() => setImagePreview(null)}
                className="rounded p-1 hover:bg-cream"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={imagePreview.url}
              alt={imagePreview.name}
              className="max-h-[80vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
