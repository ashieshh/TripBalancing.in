import { useState, useEffect } from "react";
import { Sun, Moon } from "lucide-react";

export default function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("tripbalancing_theme");
    return saved === "dark" ? "dark" : "light";
  });

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    localStorage.setItem("tripbalancing_theme", theme);
  }, [theme]);

  const isDark = theme === "dark";
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg py-1">
      <span className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        {isDark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        {isDark ? "Dark Theme" : "Light Theme"}
      </span>
      <button
        id="account-theme-toggle"
        type="button"
        role="switch"
        aria-checked={isDark}
        onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-4 focus:ring-teal-500/20 ${isDark ? "bg-teal-600" : "bg-slate-300"}`}
        aria-label="Toggle light and dark theme"
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isDark ? "translate-x-6" : "translate-x-1"}`} />
      </button>
    </div>
  );
}
