"use client";

import { Moon, Sun } from "lucide-react";

export default function ThemeToggle() {
  const toggle = () => {
    const dark = document.documentElement.classList.toggle("dark");
    try {
      localStorage.setItem("blog-theme", dark ? "dark" : "light");
    } catch {}
  };

  return (
    <button type="button" onClick={toggle} aria-label="Switch between light and dark theme" className="icon-button">
      <Moon size={18} className="text-indigo-600 dark:hidden" aria-hidden="true" />
      <Sun size={18} className="hidden text-amber-400 dark:block" aria-hidden="true" />
    </button>
  );
}
