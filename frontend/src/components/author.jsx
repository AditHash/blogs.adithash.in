import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getProfile } from "@/lib/github";

export function Avatar({ size, className = "" }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/author/photo" alt="" width={size} height={size} className={`shrink-0 rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
  );
}

/** Tells a reader who wrote the article they have just finished. */
export async function AuthorCard() {
  const { name, summary } = await getProfile();
  return (
    <section aria-label="About the author" className="group relative mt-10 flex items-start gap-4 rounded-lg border border-border bg-surface p-5">
      <Avatar size={56} />
      <div className="min-w-0">
        <p className="text-sm text-secondary">Written by</p>
        <p className="text-lg font-semibold tracking-tight">{name}</p>
        <p className="mt-1 leading-relaxed text-secondary">{summary}</p>
        <Link href="/about" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium underline-offset-4 group-hover:underline after:absolute after:inset-0">
          View profile <ArrowRight size={15} aria-hidden="true" className="text-blue-600 dark:text-blue-400" />
        </Link>
      </div>
    </section>
  );
}
