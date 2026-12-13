import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchAuthorizedBinary } from "@/lib/documentsApi";

const pendingThumbnails = new Map<string, ReturnType<typeof fetchAuthorizedBinary>>();
const sampleThumbnails = new Map<string, {
  result: Awaited<ReturnType<typeof fetchAuthorizedBinary>>;
  expiresAt: number;
}>();
const thumbnailQueue: Array<() => void> = [];
let activeThumbnails = 0;

function loadQueuedThumbnails() {
  // Leave HTTP connections available for preview changes and document requests.
  while (activeThumbnails < 3 && thumbnailQueue.length) {
    activeThumbnails++;
    thumbnailQueue.shift()!();
  }
}

function fetchThumbnail(url: string) {
  const sampleAsset = /^\/api\/visual-designs\/[^/]+\/pages\/\d+\.png$/.test(url);
  const cached = sampleThumbnails.get(url);
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.result);
  if (cached) sampleThumbnails.delete(url);
  const pending = pendingThumbnails.get(url);
  if (pending) return pending;
  const request = new Promise<Awaited<ReturnType<typeof fetchAuthorizedBinary>>>((resolve, reject) => {
    thumbnailQueue.push(() => {
      void fetchAuthorizedBinary(url).then((result) => {
        if (sampleAsset && result.buffer.byteLength <= 512 * 1024) {
          if (sampleThumbnails.size >= 128) {
            const oldest = sampleThumbnails.keys().next().value;
            if (oldest) sampleThumbnails.delete(oldest);
          }
          sampleThumbnails.set(url, { result, expiresAt: Date.now() + 5 * 60_000 });
        }
        resolve(result);
      }, reject).finally(() => {
        activeThumbnails--;
        pendingThumbnails.delete(url);
        loadQueuedThumbnails();
      });
    });
  });
  pendingThumbnails.set(url, request);
  loadQueuedThumbnails();
  return request;
}

export const DesignThumbnail: React.FC<{
  url: string;
  alt: string;
  className?: string;
}> = ({ url, alt, className }) => {
  const isStaticPreview = url.startsWith("/visual-design-previews/");
  const [src, setSrc] = useState<string | null>(isStaticPreview ? url : null);

  const thumbnailRef = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(isStaticPreview);
  useEffect(() => {
    if (isStaticPreview) return;
    const target = thumbnailRef.current;
    if (!target || nearViewport) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNearViewport(true);
    }, { rootMargin: "200px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [nearViewport, isStaticPreview]);

  useEffect(() => {
    if (isStaticPreview) {
      setSrc(url);
      return;
    }
    if (!nearViewport) return;
    let active = true;
    setSrc(null);
    let objUrl: string | null = null;
    fetchThumbnail(url)
      .then(({ buffer, contentType }) => {
        if (!active) return;
        objUrl = URL.createObjectURL(
          new Blob([buffer], { type: contentType || "image/png" })
        );
        setSrc(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [url, nearViewport, isStaticPreview]);

  if (!src) {
    return (
      <div
        ref={thumbnailRef}
        className={cn(
          "w-full animate-pulse rounded border border-ink/20 bg-cream-2",
          className || "h-44"
        )}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className={cn(
        "w-full rounded border border-ink/25 bg-white object-cover object-top",
        className || "h-44"
      )}
    />
  );
};

