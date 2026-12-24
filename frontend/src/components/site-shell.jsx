import Link from "next/link";
import { Search } from "lucide-react";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import ThemeToggle from "@/components/theme-toggle";
import { SITE } from "@/lib/site";

const linkClass = "text-secondary transition-colors hover:text-foreground";

export default function SiteShell({ children }) {
  return (
    <div id="top" className="flex min-h-dvh flex-col">
      <a
        href="#content"
        className="sr-only z-50 bg-background px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link href="/" className="font-semibold tracking-tight whitespace-nowrap">
            {SITE.title}
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 text-sm sm:gap-2">
            <Link href="/posts" className={`${linkClass} px-2 py-2`}>Articles</Link>
            <a href={SITE.portfolio} className={`${linkClass} hidden px-2 py-2 sm:block`}>Portfolio</a>
            <Link href="/search" aria-label="Search" className="icon-button">
              <Search size={18} aria-hidden="true" />
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <main id="content" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-5 py-12 outline-none sm:px-8 sm:py-20">
        {children}
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-8 text-sm text-secondary sm:px-8">
          <span>© {SITE.author}</span>
          <nav aria-label="Elsewhere" className="-mx-2 flex flex-wrap">
            <a href={SITE.portfolio} className={`${linkClass} px-2 py-2 sm:hidden`}>Portfolio</a>
            <a href={SITE.github} className={`${linkClass} px-2 py-2`}>GitHub</a>
            <a href={SITE.linkedin} className={`${linkClass} px-2 py-2`}>LinkedIn</a>
            <a href="/feed.xml" className={`${linkClass} px-2 py-2`}>RSS</a>
          </nav>
        </div>
      </footer>
      <Analytics />
      <SpeedInsights />
    </div>
  );
}
