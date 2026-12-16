import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarDays, CheckCircle2, KeyRound, Mail, Save, ShieldCheck, UserRound } from "lucide-react";
import { db } from "../lib/supabase";

interface AccountPageProps {
  page: "profile" | "settings";
  user: any;
  onBack: () => void;
  onUserUpdated: (user: any) => void;
}

const passwordRules = [
  (value: string) => value.length >= 8,
  (value: string) => /[A-Z]/.test(value),
  (value: string) => /[a-z]/.test(value),
  (value: string) => /[0-9]/.test(value),
  (value: string) => /[^A-Za-z0-9]/.test(value),
];

export default function AccountPage({ page, user, onBack, onUserUpdated }: AccountPageProps) {
  const currentName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.fullName || user?.displayName || "";
  const emailName = String(user?.email || "").split("@")[0].replace(/[._-]+/g, " ").replace(/\\b\\w/g, (c) => c.toUpperCase());
  const [name, setName] = useState(currentName);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    setName(currentName);
    setPassword("");
    setConfirmPassword("");
    setError("");
    setSuccess("");
  }, [page, user?.id, currentName]);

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
    <section className="mx-auto w-full max-w-3xl space-y-6">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 shadow-sm transition hover:border-teal-300 hover:text-teal-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
        <ArrowLeft className="h-4 w-4" /> Back to Travel Hub
      </button>

      <header className="rounded-3xl border border-slate-200 bg-gradient-to-br from-white to-teal-50/60 p-6 shadow-sm dark:border-slate-800 dark:from-slate-950 dark:to-teal-950/20 sm:p-8">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300">
            {page === "profile" ? <UserRound className="h-6 w-6" /> : <ShieldCheck className="h-6 w-6" />}
          </span>
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-teal-700 dark:text-teal-400">My Account</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-slate-900 dark:text-white">{page === "profile" ? "Profile" : "Settings"}</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{page === "profile" ? "Manage the personal information shown on your account." : "Manage your password and account security."}</p>
          </div>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">{error}</div>}
      {success && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4 shrink-0" />{success}</div>}

      {page === "profile" ? (
        <>
          <form onSubmit={saveName} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-8">
            <div className="mb-6 flex items-center gap-3">
              <UserRound className="h-5 w-5 text-teal-700 dark:text-teal-400" />
              <div><h2 className="text-base font-bold text-slate-900 dark:text-white">Personal information</h2><p className="mt-1 text-xs text-slate-500">Your name is shown to people you collaborate with on trips.</p></div>
            </div>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Display name
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required className={inputClass} placeholder={emailName || "Enter your name"} />
            </label>
            <div className="mt-5 block text-sm font-semibold text-slate-700 dark:text-slate-200">Registered email
              <div className="mt-2 flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-normal text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <Mail className="h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0 break-all">{user?.email || "Not available"}</span><span className="ml-auto shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Login email</span>
              </div>
            </div>
            <div className="mt-6 flex justify-end">
              <button type="submit" disabled={savingName || !name.trim() || name.trim() === String(currentName).trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 focus:outline-none focus:ring-4 focus:ring-teal-600/20 disabled:cursor-not-allowed disabled:opacity-50"><Save className="h-4 w-4" />{savingName ? "Saving changes…" : "Save changes"}</button>
            </div>
          </form>
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-8">
            <div className="flex items-center gap-3"><CalendarDays className="h-5 w-5 text-teal-700 dark:text-teal-400" /><h2 className="text-base font-bold text-slate-900 dark:text-white">Account details</h2></div>
            <div className="mt-5 flex flex-col gap-1 border-t border-slate-100 pt-4 text-sm dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><span className="text-slate-500">Account created</span><strong className="font-semibold text-slate-800 dark:text-slate-200">{createdLabel}</strong></div>
            <div className="mt-3 flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:justify-between"><span className="text-slate-500">Signed in as</span><strong className="break-all font-medium text-slate-700 dark:text-slate-300">{user?.email || "your account"}</strong></div>
          </section>
        </>
      ) : (
        <form onSubmit={savePassword} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-950 sm:p-8">
          <div className="mb-6 flex items-center gap-3">
            <KeyRound className="h-5 w-5 text-teal-700 dark:text-teal-400" />
            <div><h2 className="text-base font-bold text-slate-900 dark:text-white">Password & security</h2><p className="mt-1 text-xs text-slate-500">Choose a strong password to keep your account secure.</p></div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">New password
              <input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} className={inputClass} placeholder="Enter new password" />
            </label>
            <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">Confirm new password
              <input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={inputClass} placeholder="Re-enter new password" />
            </label>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">Use 8 or more characters, including uppercase and lowercase letters, a number, and a special character.</p>
          <div className="mt-6 flex justify-end">
            <button type="submit" disabled={savingPassword || !password || !confirmPassword} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50">{savingPassword ? "Updating password…" : "Update password"}</button>
          </div>
        </form>
      )}
    </section>
  );
}
