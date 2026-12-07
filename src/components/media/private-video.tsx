"use client";

import { useEffect, useState } from "react";
import { apiBlob } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Video files are private like images, but they are deliberately NOT fetched
 * through the preview cache: a 10-second 1080p mp4 is megabytes, and caching it
 * in memory per session would grow without bound. The blob URL lives and dies
 * with this component. No `w` parameter — the shrinker is images-only.
 */
export function PrivateVideo({
  generationId,
  index = 0,
  label,
  className,
}: {
  generationId: string;
  index?: number;
  label: string;
  className?: string;
}) {
  const requestKey = `${generationId}:${index}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    let objectUrl: string | null = null;

    apiBlob(`/outputs/${generationId}?index=${index}`)
      .then((blob) => {
        if (!alive) return;
        if (!blob) {
          setFailedKey(requestKey);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setLoaded({ key: requestKey, url: objectUrl });
      })
      .catch(() => {
        if (alive) setFailedKey(requestKey);
      });

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [generationId, index, requestKey]);

  const url = loaded?.key === requestKey ? loaded.url : null;
  const failed = failedKey === requestKey;

  if (url) {
    return (
      <video
        src={url}
        controls
        playsInline
        preload="metadata"
        aria-label={label}
        className={className}
      />
    );
  }

  return (
    <span
      aria-label={label}
      role="img"
      className={cn(
        "flex items-center justify-center bg-[radial-gradient(circle_at_35%_25%,rgba(251,191,36,0.1),transparent_60%),linear-gradient(160deg,#15102a,#070a14)]",
        failed && "text-[10px] text-white/30",
        className
      )}
    >
      {failed ? "Unavailable" : <span className="h-4 w-4 animate-pulse rounded-full bg-white/10" />}
    </span>
  );
}
