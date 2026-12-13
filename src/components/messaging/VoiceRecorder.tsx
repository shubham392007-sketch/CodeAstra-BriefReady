import React, { useEffect, useRef, useState } from "react";
import { Mic, Square, Trash2, Check } from "lucide-react";

interface VoiceRecorderProps {
  onRecorded: (file: File, durationMs: number) => void;
  onError: (message: string) => void;
  disabled?: boolean;
}

function pickSupportedAudioMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return "";
}

function extForMime(mime: string): string {
  const base = mime.split(";")[0].trim().toLowerCase();
  if (base === "audio/ogg") return ".ogg";
  if (base === "audio/mp4") return ".m4a";
  return ".webm";
}

export const VoiceRecorder: React.FC<VoiceRecorderProps> = ({
  onRecorded,
  onError,
  disabled = false,
}) => {
  const [recording, setRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pendingBlob, setPendingBlob] = useState<{ blob: Blob; mime: string; durationMs: number } | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef<boolean>(false);

  const cleanupTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      cleanupTracks();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const start = async () => {
    const mime = pickSupportedAudioMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) {
      onError("Voice recording is not supported in this browser.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        const dur = Date.now() - startedAtRef.current;
        cleanupTracks();
        setRecording(false);
        if (cancelledRef.current) return;
        const resolvedMime = (recorder.mimeType || mime || "audio/webm").split(";")[0];
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        if (blob.size === 0) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setPreviewUrl(URL.createObjectURL(blob));
        setPendingBlob({ blob, mime: resolvedMime, durationMs: dur });
      };

      startedAtRef.current = Date.now();
      setElapsedMs(0);
      setRecording(true);
      recorder.start(250);
      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 250);
    } catch {
      cleanupTracks();
      setRecording(false);
      onError("Microphone permission was denied or unavailable.");
    }
  };

  const stop = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const cancel = () => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    cleanupTracks();
    setRecording(false);
    setPendingBlob(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const confirm = () => {
    if (!pendingBlob) return;
    const ext = extForMime(pendingBlob.mime);
    const file = new File([pendingBlob.blob], `voice-${Date.now()}${ext}`, {
      type: pendingBlob.mime,
    });
    onRecorded(file, pendingBlob.durationMs);
    setPendingBlob(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
  };

  const formatDuration = (ms: number) => {
    const sec = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  if (pendingBlob && previewUrl) {
    return (
      <div className="flex items-center gap-2 rounded-lg border-2 border-ink bg-cream-2 px-2.5 py-1.5">
        <audio src={previewUrl} controls className="h-7 max-w-[180px]" />
        <span className="font-mono text-[10px] font-bold text-ink/70">
          {formatDuration(pendingBlob.durationMs)}
        </span>
        <button
          type="button"
          onClick={confirm}
          aria-label="Attach voice note"
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink bg-neem text-ink"
        >
          <Check size={14} />
        </button>
        <button
          type="button"
          onClick={cancel}
          aria-label="Discard voice note"
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink bg-white text-ink hover:bg-tint-conflicting"
        >
          <Trash2 size={14} />
        </button>
      </div>
    );
  }

  if (recording) {
    return (
      <div className="flex items-center gap-2 rounded-lg border-2 border-ink bg-tint-conflicting px-2.5 py-1.5">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-kesari" />
        <span className="font-mono text-xs font-bold text-ink">
          {formatDuration(elapsedMs)}
        </span>
        <button
          type="button"
          onClick={stop}
          aria-label="Stop recording"
          className="inline-flex h-7 items-center gap-1 rounded border border-ink bg-ink px-2 font-mono text-[10px] font-bold uppercase text-cream"
        >
          <Square size={11} /> Stop
        </button>
        <button
          type="button"
          onClick={cancel}
          aria-label="Cancel recording"
          className="inline-flex h-7 w-7 items-center justify-center rounded border border-ink bg-white text-ink"
        >
          <Trash2 size={13} />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => void start()}
      title="Record voice message"
      aria-label="Record voice message"
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-white text-ink hover:bg-haldi disabled:opacity-50"
    >
      <Mic size={16} />
    </button>
  );
};
