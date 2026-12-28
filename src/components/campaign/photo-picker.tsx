"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  GripVertical,
  Loader2,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  PHOTO_ID_PATTERN,
  PHOTO_KIND_HINTS,
  PHOTO_KIND_LABELS,
  PHOTO_KINDS,
  PHOTO_LIMIT,
  PHOTO_MAX_BYTES,
  type PhotoKind,
} from "@adgenie/core";
import { ApiError, api, apiUpload, type AssetList, type AssetSummary } from "@/lib/api";
import { fieldClass } from "@/components/auth/fields";
import { AssetImage } from "@/components/media/asset-image";
import { cn } from "@/lib/utils";

/** Largest edge a reference photo is scaled to before upload. Keeps detail for
 *  the model while cutting bytes on the wire and in storage. */
const COMPRESS_MAX_EDGE = 1600;
/** JPEG quality for the compressed upload. */
const COMPRESS_QUALITY = 0.85;
/** Below this size we skip compression entirely and upload as-is. */
const COMPRESS_SKIP_BYTES = 300 * 1024;

/** Compress an image file client-side before upload. Falls back to the original
 *  file if the browser cannot decode it or compression produces a larger file. */
async function compressImage(file: File): Promise<File> {
  if (file.size <= COMPRESS_SKIP_BYTES) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, COMPRESS_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: COMPRESS_QUALITY });
    return new File([blob], file.name, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return file;
  }
}

/**
 * Optional reference photos for one campaign. A photo is a reference, not a
 * template: the model keeps the product, logo, person or room recognisable, and
 * the renderer still draws every word. A person photo cannot be uploaded without
 * the consent tick (the API and the table's check constraint refuse it anyway).
 */
export function PhotoPicker({
  selected,
  onChange,
  max = PHOTO_LIMIT,
  revision = 0,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  revision?: number;
}) {
  const [items, setItems] = useState<AssetSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<PhotoKind>("product");
  const [consent, setConsent] = useState(false);
  const [personLabel, setPersonLabel] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [dropActive, setDropActive] = useState(false);
  const [draggingPhoto, setDraggingPhoto] = useState<string | null>(null);
  const [dragOverPhoto, setDragOverPhoto] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropDepth = useRef(0);

  useEffect(() => {
    let alive = true;
    api<AssetList>("/assets")
      .then((list) => {
        if (alive) setItems(list.items);
      })
      .catch(() => {
        if (alive) setError("Could not load your photos. You can still upload a new one.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [revision]);

  function toggle(id: string) {
    if (selected.includes(id)) {
      setError(null);
      onChange(selected.filter((value) => value !== id));
      return;
    }
    if (selected.length >= max) {
      setError(`The agent can look at ${max} photos. Remove one first.`);
      return;
    }
    setError(null);
    onChange([...selected, id]);
  }

  function startUpload() {
    if (uploading) return;
    if (kind === "person" && !consent) {
      setError("Tick the consent box before uploading a photo of a person.");
      return;
    }
    setError(null);
    inputRef.current?.click();
  }

  async function upload(files: File[]) {
    if (files.length === 0 || uploading) return;
    if (kind === "person" && !consent) {
      setError("Tick the consent box before uploading a photo of a person.");
      return;
    }

    const params = new URLSearchParams({ kind });
    if (kind === "person") {
      params.set("consent", "1");
      const label = personLabel.trim();
      if (label) params.set("person_label", label);
    }

    setUploading(true);
    setError(null);
    const nextSelected = [...selected];
    const errors: string[] = [];
    let uploaded = 0;
    try {
      for (const file of files) {
        try {
          const supported =
            ["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
            (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
          if (!supported) {
            errors.push(`${file.name}: choose a JPG, PNG or WEBP image.`);
            continue;
          }

          const compressed = await compressImage(file);
          if (compressed.size > PHOTO_MAX_BYTES) {
            errors.push(`${file.name}: the compressed photo is still over 5 MB.`);
            continue;
          }

          const asset = await apiUpload<AssetSummary>(
            `/assets?${params.toString()}`,
            compressed
          );
          uploaded += 1;
          setItems((current) => [asset, ...current]);
          if (!nextSelected.includes(asset.id) && nextSelected.length < max) {
            nextSelected.push(asset.id);
          }
        } catch (err) {
          errors.push(
            err instanceof ApiError
              ? `${file.name}: ${err.message}`
              : `${file.name}: upload failed. Check your connection and try again.`
          );
        }
      }

      if (nextSelected.length !== selected.length) onChange(nextSelected);
      if (uploaded > 0 && kind === "person") {
        setConsent(false);
        setPersonLabel("");
      }
      if (errors.length > 0) setError(errors.join(" "));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  function handleFileDrag(event: DragEvent<HTMLDivElement>, entering: boolean) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.dataTransfer.types.includes("Files")) return;
    event.dataTransfer.dropEffect = "copy";
    dropDepth.current = Math.max(0, dropDepth.current + (entering ? 1 : -1));
    setDropActive(entering || dropDepth.current > 0);
  }

  function handleFileDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dropDepth.current = 0;
    setDropActive(false);
    void upload(Array.from(event.dataTransfer.files));
  }

  function reorderPhoto(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const next = [...selected];
    const from = next.indexOf(sourceId);
    const to = next.indexOf(targetId);
    if (from < 0 || to < 0) return;
    next.splice(from, 1);
    next.splice(to, 0, sourceId);
    onChange(next);
  }

  function movePhoto(id: string, to: number) {
    const next = [...selected];
    const from = next.indexOf(id);
    if (from < 0 || to < 0 || to >= next.length) return;
    next.splice(from, 1);
    next.splice(to, 0, id);
    onChange(next);
  }

  async function remove(id: string) {
    setDeleting(id);
    setError(null);
    try {
      await api(`/assets/${id}`, { method: "DELETE" });
      setItems((current) => current.filter((item) => item.id !== id));
      if (selected.includes(id)) onChange(selected.filter((value) => value !== id));
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not delete that photo. Try again."
      );
    } finally {
      setDeleting(null);
    }
  }

  const usable = selected.filter((id) => PHOTO_ID_PATTERN.test(id));
  const orderedItems = usable
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is AssetSummary => Boolean(item));

  return (
    <section className="rounded-2xl border border-white/8 bg-[linear-gradient(150deg,rgba(255,255,255,0.045),rgba(255,255,255,0.01))] p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-white/35">
            <Camera className="h-3.5 w-3.5 text-amber-300/80" />
            Photos for the agent
            <span className="rounded-full border border-white/10 px-1.5 py-0.5 text-[9px] font-medium normal-case tracking-normal text-white/30">
              optional
            </span>
          </p>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-white/45">
            Show the model what to keep: your product, logo, a person with
            permission, or the venue. Every price, phone and CTA is still drawn
            by code.
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold tabular-nums",
            usable.length > 0
              ? "border-amber-400/30 bg-amber-500/10 text-amber-200"
              : "border-white/10 text-white/35"
          )}
        >
          {usable.length}/{max} in this campaign
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {PHOTO_KINDS.map((option) => {
          const active = kind === option;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setKind(option);
                setError(null);
              }}
              className={cn(
                "inline-flex min-h-[44px] items-center justify-center rounded-full border px-4 py-1.5 text-xs font-medium transition-all",
                active
                  ? "border-amber-400/50 bg-amber-500/10 text-amber-200"
                  : "border-white/10 text-white/45 hover:border-white/20 hover:text-white/75"
              )}
            >
              {PHOTO_KIND_LABELS[option]}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-white/30">
        {PHOTO_KIND_HINTS[kind]}
      </p>

      {kind === "person" && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] p-3">
          <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-amber-100/80">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-amber-400"
            />
            <span>
              This is me, or someone who agreed to appear in my ads. I can show
              that consent if asked.
            </span>
          </label>
          <input
            value={personLabel}
            onChange={(event) => setPersonLabel(event.target.value)}
            placeholder="Who is it? (optional)"
            maxLength={60}
            className={cn(fieldClass, "py-2 text-xs")}
          />
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length > 0) void upload(files);
          else if (inputRef.current) inputRef.current.value = "";
        }}
      />

      <div
        onDragEnter={(event) => handleFileDrag(event, true)}
        onDragOver={(event) => {
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(event) => handleFileDrag(event, false)}
        onDrop={handleFileDrop}
        className={cn(
          "mt-4 rounded-xl border border-dashed transition-colors",
          dropActive
            ? "border-amber-300 bg-amber-400/10"
            : "border-white/15 bg-white/[0.02] hover:border-amber-400/40"
        )}
      >
        <button
          type="button"
          onClick={startUpload}
          disabled={uploading}
          className="flex min-h-[112px] w-full flex-col items-center justify-center gap-1.5 rounded-xl px-4 py-4 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 disabled:cursor-wait"
        >
          {uploading ? (
            <Loader2 className="mb-1 h-6 w-6 animate-spin text-amber-300" />
          ) : (
            <UploadCloud
              className={cn(
                "mb-1 h-6 w-6",
                dropActive ? "text-amber-200" : "text-amber-300/80"
              )}
            />
          )}
          <span className="text-xs font-semibold text-white/75">
            {uploading
              ? "Uploading photos…"
              : dropActive
                ? `Drop to add ${PHOTO_KIND_LABELS[kind].toLowerCase()} photos`
                : `Drag & drop ${PHOTO_KIND_LABELS[kind].toLowerCase()} photos here`}
          </span>
          <span className="text-[10px] leading-relaxed text-white/35">
            or browse your device · select more than one at a time
          </span>
        </button>
      </div>

      {orderedItems.length > 0 && (
        <div className="mt-4 rounded-xl border border-white/8 bg-black/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
              Reference order
            </p>
            <p className="text-[10px] text-white/30">
              Drag to reorder, or use the arrows
            </p>
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-2.5">
            {orderedItems.map((item, index) => {
              const label = PHOTO_KIND_LABELS[item.kind];
              return (
                <div
                  key={item.id}
                  draggable
                  role="group"
                  aria-label={`Reference ${index + 1}: ${label.toLowerCase()} photo`}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", item.id);
                    setDraggingPhoto(item.id);
                  }}
                  onDragOver={(event) => {
                    if (!draggingPhoto) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    setDragOverPhoto(item.id);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const source = draggingPhoto ?? event.dataTransfer.getData("text/plain");
                    reorderPhoto(source, item.id);
                    setDraggingPhoto(null);
                    setDragOverPhoto(null);
                  }}
                  onDragEnd={() => {
                    setDraggingPhoto(null);
                    setDragOverPhoto(null);
                  }}
                  className={cn(
                    "min-w-0 cursor-grab rounded-lg transition-all active:cursor-grabbing",
                    draggingPhoto === item.id && "opacity-45",
                    dragOverPhoto === item.id &&
                      draggingPhoto !== item.id &&
                      "ring-2 ring-amber-300/70"
                  )}
                >
                  <div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-white/10 bg-white/5">
                    <AssetImage
                      assetId={item.id}
                      alt={item.personLabel ?? `${label} photo`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded-md bg-black/70 px-1.5 py-1 text-[10px] font-semibold text-amber-200 backdrop-blur">
                      <GripVertical className="h-3 w-3" />
                      {index + 1}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-center">
                    <button
                      type="button"
                      aria-label={`Move reference ${index + 1} left`}
                      disabled={index === 0}
                      onClick={() => movePhoto(item.id, index - 1)}
                      className="flex h-11 w-11 items-center justify-center text-white/50 hover:text-amber-200 disabled:opacity-20"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move reference ${index + 1} right`}
                      disabled={index === orderedItems.length - 1}
                      onClick={() => movePhoto(item.id, index + 1)}
                      className="flex h-11 w-11 items-center justify-center text-white/50 hover:text-amber-200 disabled:opacity-20"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-white/30">
            The first photo is the lead reference for the agent.
          </p>
        </div>
      )}

      {loading ? (
        <div className="mt-4 flex items-center gap-2 text-xs text-white/30">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading your photos…
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          {items.map((item) => {
            const active = selected.includes(item.id);
            const label = PHOTO_KIND_LABELS[item.kind];
            return (
              <div
                key={item.id}
                className={cn(
                  "group relative aspect-square overflow-hidden rounded-xl border transition-all",
                  active
                    ? "border-amber-400/60 shadow-[0_0_0_3px_rgba(251,191,36,0.15)]"
                    : "border-white/8 hover:border-white/20"
                )}
              >
                <button
                  type="button"
                  aria-pressed={active}
                  aria-label={`${active ? "Stop using" : "Use"} this ${label.toLowerCase()} photo`}
                  onClick={() => toggle(item.id)}
                  className="absolute inset-0 block h-full w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <AssetImage
                    assetId={item.id}
                    alt={item.personLabel ?? `${label} photo`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-2 pb-1.5 pt-4 text-[9px] font-semibold uppercase tracking-wider text-white/80">
                    {label}
                  </span>
                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-black">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Delete this ${label.toLowerCase()} photo`}
                  disabled={deleting === item.id}
                  onClick={() => void remove(item.id)}
                  className="absolute left-1 top-1 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/60 text-white/60 backdrop-blur transition-all before:absolute before:-inset-1 before:content-[''] hover:border-rose-400/40 hover:text-rose-300 focus-visible:opacity-100 disabled:opacity-40 sm:pointer-events-none sm:opacity-0 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100"
                >
                  {deleting === item.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-4 w-4" />
                  )}
                </button>
              </div>
            );
          })}

        </div>
      )}

      <p className="mt-3 flex items-start gap-2 text-[10px] leading-relaxed text-white/25">
        <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-teal-300/60" />
        Photos stay private to your account and are never used to clone a face or
        train a public model. JPG, PNG or WEBP up to 5 MB — uploads are compressed
        to JPEG before they leave your device.
      </p>

      {error && <p className="mt-2 text-xs leading-relaxed text-rose-300">{error}</p>}
    </section>
  );
}
