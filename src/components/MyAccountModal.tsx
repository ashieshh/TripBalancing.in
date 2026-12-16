import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, CheckCircle2, KeyRound, Mail, Save, ShieldCheck, UserRound, X, LogOut } from "lucide-react";
import { db } from "../lib/supabase";

interface MyAccountModalProps {
  isOpen: boolean;
  user: any;
  onClose: () => void;
  onUserUpdated: (user: any) => void;
  onSignOut: () => void;
}

const passwordRules = [
  (value: string) => value.length >= 8,
  (value: string) => /[A-Z]/.test(value),
  (value: string) => /[a-z]/.test(value),
  (value: string) => /[0-9]/.test(value),
  (value: string) => /[^A-Za-z0-9]/.test(value),
];

export default function MyAccountModal({ isOpen, user, onClose, onUserUpdated, onSignOut }: MyAccountModalProps) {
  const emailName = String(user?.email || "").split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const currentName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.fullName || user?.displayName || "";
  const [name, setName] = useState(currentName);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setName(currentName);
    setPassword("");
    setConfirmPassword("");
    setError("");
    setSuccess("");
  }, [isOpen, user?.id, currentName]);

  if (!isOpen) return null;

  const createdAt = user?.created_at || user?.createdAt;
  const createdLabel = createdAt && !Number.isNaN(new Date(createdAt).getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(createdAt))
    : "Not available";

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSavingName(true);
    try {
      const updatedUser = await db.updateUserDisplayName(name.trim());
      if (updatedUser) onUserUpdated(updatedUser);
      setSuccess("Your profile name has been updated.");
    } catch (err: any) {
      setError(err?.message || "Could not update your profile name.");
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!passwordRules.every((rule) => rule(password))) {
      setError("Password must include 8+ characters, uppercase, lowercase, a number and a special character.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      const { error: updateError } = await db.updateUserPassword(password);
      if (updateError) throw updateError;
      setPassword("");
      setConfirmPassword("");
      setSuccess("Your password has been changed successfully.");
    } catch (err: any) {
      setError(err?.message || "Could not change your password. Please try again.");
    } finally {
      setSavingPassword(false);
    }
  };

  const inputClass = "mt-2 block w-full min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-4 focus:ring-teal-500/10 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="my-account-title" className="my-6 w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-5 dark:border-slate-800 dark:bg-slate-950 sm:px-8">
          <div className="flex items-center gap-3.5">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300"><UserRound className="h-5 w-5" /></span>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-teal-700 dark:text-teal-400">Account settings</p>
              <h2 id="my-account-title" className="mt-0.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white">My account</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Manage your personal details and account security.</p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close account settings" className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-900 dark:hover:text-white"><X className="h-5 w-5" /></button>
        </header>

        <div className="max-h-[min(78vh,760px)] space-y-5 overflow-y-auto p-5 sm:p-8">
          {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
          {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4 shrink-0" />{success}</div>}

          <form onSubmit={saveName} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><UserRound className="h-4 w-4" /></span>
              <div><h3 className="text-base font-semibold text-slate-900 dark:text-white">Profile information</h3><p className="mt-1 text-xs leading-relaxed text-slate-500">Your name is shown to people you collaborate with on trips.</p></div>
            </div>
            <div className="space-y-4">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Display name
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className={inputClass} placeholder={emailName || "Enter your name"} />
              </label>
              <div className="block text-sm font-medium text-slate-700 dark:text-slate-200">Registered email
                <div className="mt-2 flex min-h-11 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                  <Mail className="h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0 break-all">{user?.email || "Not available"}</span><span className="ml-auto shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Verified account</span>
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button type="submit" disabled={savingName || !name.trim() || name.trim() === String(currentName).trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-600/20 disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-4 w-4" />{savingName ? "Saving changes…" : "Save changes"}</button>
            </div>
          </form>

          <form onSubmit={savePassword} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 sm:p-6">
            <div className="mb-5 flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><KeyRound className="h-4 w-4" /></span>
              <div><h3 className="text-base font-semibold text-slate-900 dark:text-white">Password & security</h3><p className="mt-1 text-xs leading-relaxed text-slate-500">Choose a strong password to keep your account secure.</p></div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">New password
                <input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} placeholder="Enter new password" />
              </label>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Confirm new password
                <input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={inputClass} placeholder="Re-enter new password" />
              </label>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">Use 8 or more characters, including uppercase and lowercase letters, a number, and a special character.</p>
            <div className="mt-5 flex justify-end">
              <button type="submit" disabled={savingPassword || !password || !confirmPassword} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-4 focus:ring-slate-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800">{savingPassword ? "Updating password…" : "Update password"}</button>
            </div>
          </form>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/50 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"><ShieldCheck className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">Account details</h3>
                <p className="mt-1 text-xs text-slate-500">Your TripBalancing account information.</p>
                <div className="mt-4 flex flex-col gap-1 border-t border-slate-100 pt-3 text-sm dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><span className="text-slate-500">Account created</span><strong className="font-semibold text-slate-800 dark:text-slate-200">{createdLabel}</strong></div>
                <div className="mt-2 flex flex-col gap-1 text-sm dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><span className="text-slate-500">Signed in as</span><strong className="break-all font-medium text-slate-700 dark:text-slate-300">{user?.email || "your account"}</strong></div>
              </div>
            </div>
          </section>

          <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-sm font-semibold text-slate-800 dark:text-slate-200">Sign out of TripBalancing</p><p className="mt-1 text-xs text-slate-500">You can sign back in at any time.</p></div>
            <button type="button" onClick={onSignOut} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-5 py-3 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 focus:outline-none focus:ring-4 focus:ring-rose-500/10 dark:border-rose-900/50 dark:bg-slate-950 dark:text-rose-300 dark:hover:bg-rose-950/30"><LogOut className="h-4 w-4" />Sign out</button>
          </div>
        </div>
      </section>
    </div>
  );
}
