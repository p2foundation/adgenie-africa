"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Loader2,
  X,
} from "lucide-react";
import { PrivateImage } from "@/components/media/private-image";
import { PrivateVideo } from "@/components/media/private-video";
import { apiBlob, type CreativeSet, type CreativeSetAsset } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface CaptionCopy {
  headline?: string;
  hook?: string;
  caption?: string;
  hashtags?: string[];
  cta?: string;
  strategy?: string;
}

/** Copy generations store the full copy object as JSON; parse it for display
 * and copy. Raw text that is not JSON shows exactly as written. */
function parseCaption(raw: string): { structured: CaptionCopy | null; text: string } {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return { structured: null, text: trimmed };
  try {
    const decoded = JSON.parse(trimmed) as Record<string, unknown>;
    const structured: CaptionCopy = {};
    for (const key of ["headline", "hook", "caption", "cta", "strategy"] as const) {
      const value = decoded[key];
      if (typeof value === "string" && value.trim()) structured[key] = value.trim();
    }
    if (Array.isArray(decoded.hashtags)) {
      structured.hashtags = decoded.hashtags
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.replace(/^#/, ""));
    }
    const text = [structured.caption, structured.hook, structured.cta]
      .filter(Boolean)
      .join("\n\n");
    const tags = structured.hashtags?.length
      ? structured.hashtags.map((tag) => `#${tag}`).join(" ")
      : "";
    return { structured, text: [text, tags].filter(Boolean).join("\n\n") || trimmed };
  } catch {
    return { structured: null, text: trimmed };
  }
}

function assetLabel(asset: CreativeSetAsset): string {
  if (asset.outputText !== null) return "Caption";
  if (asset.kind === "video") return "Motion cut";
  if (asset.format) return `${asset.format} · ${asset.width ?? "?"}×${asset.height ?? "?"}`;
  return asset.label ?? "Creative";
}

function downloadName(set: CreativeSet, asset: CreativeSetAsset): string {
  const base = (set.goal || "creative")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "creative";
  if (asset.kind === "video") return `${base}-motion.mp4`;
  if (asset.format) return `${base}-${asset.format.replace(":", "x")}.png`;
  return `${base}.png`;
}

/**
 * The delivery moment: one campaign's finished assets full-screen — every size,
 * the motion cut playing in place, the caption ready to copy, and a download
 * button on everything. Files stay private: bytes are fetched with the session
 * and handed to the browser as object URLs, never as storage links.
 */
export function CreativeLightbox({
  set,
  onClose,
}: {
  set: CreativeSet;
  onClose: () => void;
}) {
  const assets = useMemo(
    () =>
      [...set.assets].sort((a, b) => {
        // Finals first (largest format last), then video, then the caption.
        const rank = (asset: CreativeSetAsset) =>
          asset.outputText !== null ? 2 : asset.kind === "video" ? 1 : 0;
        return rank(a) - rank(b);
      }),
    [set.assets]
  );
  const [position, setPosition] = useState(0);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const asset = assets[position] ?? null;

  const step = useCallback(
    (delta: number) => {
      setPosition((current) =>
        assets.length === 0 ? 0 : (current + delta + assets.length) % assets.length
      );
      setCopied(false);
      setDownloadError(null);
    },
    [assets.length]
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight") step(1);
      if (event.key === "ArrowLeft") step(-1);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose, step]);

  async function downloadAsset() {
    if (!asset || asset.outputText !== null || downloading) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const blob = await apiBlob(
        `/outputs/${asset.generationId}?index=${asset.index}&download=1`
      );
      if (!blob) {
        setDownloadError("The file would not download. Try again.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = downloadName(set, asset);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
    } finally {
      setDownloading(false);
    }
  }

  const captionParsed = useMemo(
    () => (asset?.outputText ? parseCaption(asset.outputText) : null),
    [asset]
  );

  async function copyCaption() {
    if (!captionParsed) return;
    try {
      await navigator.clipboard.writeText(captionParsed.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${set.goal} — creative preview`}
      className="fixed inset-0 z-50 flex flex-col bg-[#04060d]/90 backdrop-blur-md"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3 md:px-6">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-semibold text-white">
            {set.goal}
          </p>
          <p className="text-[11px] text-white/40">
            {formatDate(set.latestAt)} · {assets.length} asset{assets.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {asset && asset.outputText !== null ? (
            <button
              type="button"
              onClick={() => void copyCaption()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 px-3.5 text-xs font-semibold text-white/70 transition-colors hover:border-amber-400/30 hover:text-amber-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-teal-300" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy caption"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void downloadAsset()}
              disabled={downloading || !asset}
              className="btn-primary inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-40"
            >
              {downloading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 text-white/60 transition-colors hover:border-white/30 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* The stage owns the height — 100dvh minus header (~64px), the asset
          strip (~56px) and padding. The media only has to fit inside it. */}
      <div className="flex h-[calc(100dvh-152px)] items-center justify-center gap-3 px-4 md:px-6">
        {assets.length > 1 && (
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous asset"
            className="hidden min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-white/15 text-white/60 transition-colors hover:border-white/30 hover:text-white sm:inline-flex"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <div className="flex h-full min-w-0 flex-1 items-center justify-center">
          {asset ? (
            asset.outputText !== null && captionParsed ? (
              <div className="relative max-h-full w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-gradient-to-b from-[#141a33]/95 to-[#0a0d1a]/95 p-7 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.8)]">
                <span className="pointer-events-none absolute -top-16 left-1/2 h-40 w-72 -translate-x-1/2 rounded-full bg-violet-500/15 blur-3xl" aria-hidden />
                <p className="relative flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-violet-300">
                  <FileText className="h-3.5 w-3.5" />
                  Caption · ready to post
                </p>
                {captionParsed.structured ? (
                  <div className="relative mt-5 space-y-5">
                    {captionParsed.structured.headline && (
                      <p className="font-display text-[22px] font-bold leading-tight text-white">
                        {captionParsed.structured.headline}
                      </p>
                    )}
                    {captionParsed.structured.caption && (
                      <p className="whitespace-pre-line text-[15px] leading-relaxed text-white/85">
                        {captionParsed.structured.caption}
                      </p>
                    )}
                    {captionParsed.structured.hook && (
                      <p className="rounded-r-xl border-l-2 border-amber-400/60 bg-amber-500/[0.06] py-2 pl-3.5 pr-3 text-sm italic leading-relaxed text-amber-100">
                        {captionParsed.structured.hook}
                      </p>
                    )}
                    {captionParsed.structured.hashtags?.length ? (
                      <p className="flex flex-wrap gap-1.5">
                        {captionParsed.structured.hashtags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300"
                          >
                            #{tag}
                          </span>
                        ))}
                      </p>
                    ) : null}
                    {captionParsed.structured.cta && (
                      <p className="pt-1">
                        <span className="inline-flex rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 px-4 py-2 text-[13px] font-bold text-black shadow-lg shadow-amber-500/25">
                          {captionParsed.structured.cta}
                        </span>
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="relative mt-4 whitespace-pre-line text-sm leading-relaxed text-white/85">
                    {captionParsed.text}
                  </p>
                )}
              </div>
            ) : asset.kind === "video" ? (
              <PrivateVideo
                key={`${asset.generationId}:${asset.index}`}
                generationId={asset.generationId}
                index={asset.index}
                label="Motion cut"
                className="h-full w-auto max-w-full rounded-xl border border-white/10"
              />
            ) : (
              <PrivateImage
                key={`${asset.generationId}:${asset.index}`}
                generationId={asset.generationId}
                index={asset.index}
                width={1080}
                alt={assetLabel(asset)}
                className="h-full w-auto max-w-full rounded-xl border border-white/10 object-contain"
              />
            )
          ) : (
            <p className="text-sm text-white/40">This set has no files yet.</p>
          )}
        </div>

        {assets.length > 1 && (
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next asset"
            className="hidden min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-white/15 text-white/60 transition-colors hover:border-white/30 hover:text-white sm:inline-flex"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {downloadError && (
        <p className="px-6 pb-1 text-center text-xs text-rose-300">{downloadError}</p>
      )}

      {assets.length > 1 && (
        <div className="no-scrollbar flex items-center justify-center gap-1.5 overflow-x-auto px-4 pb-4">
          {assets.map((entry, index) => (
            <button
              key={`${entry.generationId}:${entry.index}`}
              type="button"
              onClick={() => {
                setPosition(index);
                setCopied(false);
                setDownloadError(null);
              }}
              aria-current={index === position ? "true" : undefined}
              className={cn(
                "shrink-0 rounded-lg border px-2.5 py-1.5 text-[10px] font-medium transition-colors",
                index === position
                  ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
                  : "border-white/10 text-white/40 hover:border-white/25 hover:text-white/70"
              )}
            >
              {assetLabel(entry)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
