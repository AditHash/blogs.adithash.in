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
      <Moon size={18} className="dark:hidden" aria-hidden="true" />
      <Sun size={18} className="hidden dark:block" aria-hidden="true" />
    </button>
  );
}
