import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, CheckCircle2, KeyRound, Mail, Save, UserCircle, X } from "lucide-react";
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
      const updatedUser = await db.updateUserDisplayName(name);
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

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/60 p-3 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="my-account-title" className="my-6 w-full max-w-xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-950">
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-500/10 text-teal-600 dark:text-teal-400"><UserCircle className="h-5 w-5" /></span>
            <div><h2 id="my-account-title" className="text-lg font-black text-slate-900 dark:text-white">My Account</h2><p className="text-xs font-medium text-slate-500 dark:text-slate-400">Manage your profile and sign-in details</p></div>
          </div>
          <button type="button" onClick={onClose} aria-label="Close account settings" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-900"><X className="h-5 w-5" /></button>
        </header>

        <div className="space-y-6 p-5 sm:p-7">
          {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
          {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4 shrink-0" />{success}</div>}

          <form onSubmit={saveName} className="space-y-3">
            <h3 className="text-sm font-black text-slate-800 dark:text-slate-100">Profile</h3>
            <label className="block space-y-1.5"><span className="text-xs font-bold text-slate-500">Display name</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-teal-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100" placeholder="Your name" /></label>
            <div className="space-y-1.5"><span className="text-xs font-bold text-slate-500">Registered email</span><div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"><Mail className="h-4 w-4 shrink-0 text-slate-400" /><span className="break-all">{user?.email || "Not available"}</span></div></div>
            <button type="submit" disabled={savingName || !name.trim() || name.trim() === String(currentName).trim()} className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white transition-colors hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-3.5 w-3.5" />{savingName ? "Saving..." : "Save profile"}</button>
          </form>

          <div className="border-t border-slate-100 dark:border-slate-800" />
          <form onSubmit={savePassword} className="space-y-3">
            <div className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-teal-600 dark:text-teal-400" /><h3 className="text-sm font-black text-slate-800 dark:text-slate-100">Change Password</h3></div>
            <label className="block space-y-1.5"><span className="text-xs font-bold text-slate-500">New password</span><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-teal-500 dark:border-slate-800 dark:bg-slate-900" placeholder="Enter a new password" /></label>
            <label className="block space-y-1.5"><span className="text-xs font-bold text-slate-500">Confirm new password</span><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm outline-none focus:border-teal-500 dark:border-slate-800 dark:bg-slate-900" placeholder="Re-enter new password" /></label>
            <p className="text-[11px] leading-relaxed text-slate-500">Use at least 8 characters with uppercase, lowercase, a number and a special character.</p>
            <button type="submit" disabled={savingPassword || !password || !confirmPassword} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-black text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900">{savingPassword ? "Updating..." : "Update password"}</button>
          </form>

          <div className="border-t border-slate-100 dark:border-slate-800" />
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"><CalendarDays className="h-4 w-4" /><span>Account created: <strong className="text-slate-700 dark:text-slate-200">{createdLabel}</strong></span></div>
          <div className="flex flex-col gap-3 border-t border-slate-100 pt-5 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs font-medium text-slate-500">Signed in as <span className="font-bold text-slate-700 dark:text-slate-200">{user?.email || "your account"}</span></p><button type="button" onClick={onSignOut} className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-black text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/30">Sign Out</button></div>
        </div>
      </section>
    </div>
  );
}
