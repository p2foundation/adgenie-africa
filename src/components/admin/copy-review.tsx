"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { ApiError, api } from "@/lib/api";
import { fieldClass, labelClass } from "@/components/auth/fields";
import { cn } from "@/lib/utils";

/**
 * One-time sign-off on beta-language (Twi/Ga) copy. The decision is written to
 * the admin audit log by the API — there is no undo and nothing is re-reviewed.
 */
export function CopyReviewDecision({
  campaignId,
  pending,
  reviewerEmail,
}: {
  campaignId: string;
  pending: boolean;
  reviewerEmail: string | null;
}) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const approve = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/campaigns/${campaignId}/copy-review`, {
        method: "POST",
        body: { note: note.trim() || undefined },
      });
      setNote("");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "The sign-off did not reach us. Nothing was recorded — try again."
      );
    } finally {
      setBusy(false);
    }
  };

  if (!pending) {
    return (
      <p className="text-[11px] leading-relaxed text-white/35">
        Reviewed{reviewerEmail ? ` by ${reviewerEmail}` : ""}. This sign-off is
        recorded in the audit log and cannot be re-decided.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="copy-review-note" className={labelClass}>
          Note for the audit trail
        </label>
        <textarea
          id="copy-review-note"
          value={note}
          maxLength={200}
          rows={2}
          placeholder="Checked headline, hook and CTA against the brief."
          onChange={(event) => setNote(event.target.value)}
          className={cn(fieldClass, "mt-1 resize-y")}
        />
        <p className="mt-1 text-[10px] text-white/30">
          Optional — it lands in the audit log next to your name.
        </p>
      </div>

      <button
        type="button"
        onClick={() => void approve()}
        disabled={busy}
        className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-40 touch-target"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" strokeWidth={3} />}
        Sign off this copy
      </button>

      {error ? <p className="text-xs text-rose-300">{error}</p> : null}
    </div>
  );
}
