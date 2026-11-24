"use client";

import { useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { ApiError, deleteMyAccount, exportAccountData } from "@/lib/api";
import { fieldClass, formErrorClass, labelClass } from "@/components/auth/fields";
import { signOutAndReset } from "@/lib/sign-out";
import { cn } from "@/lib/utils";

export function DataAndPrivacy() {
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [exported, setExported] = useState(false);
  const [deleted, setDeleted] = useState(false);

  async function handleExport() {
    setExporting(true);
    setError(null);
    setExported(false);
    try {
      const data = await exportAccountData();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `adgenie-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExported(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not export your data. Try again."
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleDelete(event: React.FormEvent) {
    event.preventDefault();
    if (!password) return;

    setDeleting(true);
    setError(null);
    setDeleted(false);
    try {
      await deleteMyAccount(password);
      setDeleted(true);
      await signOutAndReset();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not delete your account. Try again."
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section
      id="data"
      className="glass-card scroll-mt-[calc(208px_+_env(safe-area-inset-top))] overflow-hidden rounded-2xl lg:scroll-mt-24"
      aria-labelledby="data-title"
    >
      <div className="flex items-center gap-3 border-b border-white/6 px-5 py-4 md:px-6">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-300">
          <Download className="h-4 w-4" />
        </span>
        <div>
          <h2 id="data-title" className="font-display text-sm font-semibold text-white">
            Data & privacy
          </h2>
          <p className="mt-0.5 text-[11px] text-white/50">
            Export everything we hold on you, or delete your account.
          </p>
        </div>
      </div>

      <div className="space-y-4 p-5 md:p-6">
        {error && <p className={formErrorClass}>{error}</p>}

        {exported && (
          <p className="flex items-start gap-2 rounded-xl border border-violet-400/20 bg-violet-500/[0.07] px-4 py-3 text-xs leading-relaxed text-violet-100/80">
            <span className="mt-0.5 shrink-0" aria-hidden="true">✓</span>
            Your data has been downloaded as a JSON file.
          </p>
        )}

        {deleted && (
          <p className="flex items-start gap-2 rounded-xl border border-teal-400/20 bg-teal-500/[0.07] px-4 py-3 text-xs leading-relaxed text-teal-100/80">
            <span className="mt-0.5 shrink-0" aria-hidden="true">✓</span>
            Your account has been deleted. You have been signed out.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/35">
              Export your data
            </p>
            <p className="mt-1 text-xs leading-relaxed text-white/50">
              Download a JSON copy of your profile, brand kit, campaigns,
              generations, photos, payments and consent log.
            </p>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white/75 transition-colors hover:border-violet-400/30 hover:text-violet-100 disabled:cursor-not-allowed disabled:opacity-40 touch-target"
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Export JSON
            </button>
          </div>
        </div>

        <form onSubmit={handleDelete} className="min-w-0">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/35">
              Delete your account
            </p>
            <p className="mt-1 text-xs leading-relaxed text-white/50">
              Permanently removes your profile, brand kit, campaigns, photos and
              payments. This cannot be undone.
            </p>
          </div>

          <div className="mt-3">
            <label htmlFor="delete-password" className={labelClass}>
              Confirm with your password
            </label>
            <input
              id="delete-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Type your current password"
              maxLength={200}
              required
              className={cn(fieldClass, "pr-11")}
            />
          </div>

          <p className="mt-2 text-[10px] leading-relaxed text-white/40">
            Deleting clears your identity, uploads and outputs. We keep only what
            Ghanaian financial rules require us to retain.
          </p>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={deleting || !password}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-400/30 bg-rose-500/[0.06] px-4 py-2.5 text-sm font-semibold text-rose-200 transition-colors hover:border-rose-400/20 hover:text-rose-100 disabled:cursor-not-allowed disabled:opacity-40 touch-target"
            >
              {deleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Delete account
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}