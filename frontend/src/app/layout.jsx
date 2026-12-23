import Link from "next/link";
import Image from "next/image";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import ThemeToggle from "@/components/theme-toggle";
import { SITE } from "@/lib/site";

export const metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: SITE.title, template: `%s | ${SITE.author}` },
  description: SITE.description,
  authors: [{ name: SITE.author, url: SITE.portfolio }],
  icons: { icon: "/logo.jpg" },
  openGraph: { siteName: SITE.title, type: "website", locale: "en_GB" },
  twitter: { card: "summary_large_image" },
};

// Runs before paint so the saved theme never flashes. Dark is the default, as on adithash.in.
const themeScript = `try{if(localStorage.getItem("blog-theme")==="light")document.documentElement.classList.remove("dark")}catch{}`;

const linkClass = "py-2 text-muted-foreground hover:text-foreground";

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 sm:px-8">
          <header className="flex items-center justify-between gap-4 py-6">
            <Link href="/" className="flex items-center gap-3 font-display font-semibold">
              <Image src="/logo.jpg" alt="" width={32} height={32} className="rounded-full" />
              Aditya Dey
            </Link>
            <nav aria-label="Main" className="flex items-center gap-5 text-sm">
              <a href={SITE.portfolio} className={linkClass}>Portfolio</a>
              <a href="/feed.xml" className={linkClass}>RSS</a>
              <ThemeToggle />
            </nav>
          </header>
          <main className="flex-1 py-10 sm:py-16">{children}</main>
          <footer className="flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-border py-8 text-sm text-muted-foreground">
            <span>© {new Date().getFullYear()} {SITE.author}</span>
            <span className="flex gap-5">
              <a href={SITE.github} className="hover:text-foreground">GitHub</a>
              <a href={SITE.linkedin} className="hover:text-foreground">LinkedIn</a>
            </span>
          </footer>
        </div>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
