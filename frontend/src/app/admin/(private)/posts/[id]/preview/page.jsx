import Link from "next/link";
import Article from "@/components/article";
import ThemeToggle from "@/components/theme-toggle";
import { countWords, readingMinutes } from "@/lib/format";
import { PRIVATE_MEDIA } from "@/lib/images";
import { readPrivate } from "@/lib/session";

export const metadata = { title: "Preview" };

export default async function Preview({ params }) {
  const post = await readPrivate(`/admin/posts/${encodeURIComponent((await params).id)}`);
  const cover = post.media.find((image) => image.id === post.cover_media_id);
  const article = {
    title: post.title || "Untitled",
    description: post.description,
    body_markdown: post.body_markdown,
    media: post.media,
    cover: cover && { ...cover, alt: post.cover_alt },
    tags: post.tags.map((name) => ({ name, slug: encodeURIComponent(name) })),
    published_at: post.first_published_at,
    updated_at: null,
    reading_minutes: readingMinutes(countWords(post.body_markdown)),
  };
  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-border bg-surface px-5 py-1.5 text-sm sm:px-8">
        <p><strong className="font-semibold">Private preview.</strong> Readers cannot see this page.</p>
        <div className="flex shrink-0 items-center gap-3">
          <Link href={`/admin/posts/${post.id}/edit`} className="link">Edit</Link>
          <ThemeToggle />
        </div>
      </div>
      <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-20">
        <Article post={article} mediaBase={PRIVATE_MEDIA} />
      </main>
    </>
  );
}
