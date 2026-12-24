import Link from "next/link";
import { Avatar } from "@/components/author";
import { PostTags, PublishedDate, ReadingTime } from "@/components/post-list";
import Prose from "@/components/prose";
import ReadingProgress from "@/components/reading-progress";
import TableOfContents from "@/components/table-of-contents";
import { formatDate } from "@/lib/format";
import { imageProps, PUBLIC_MEDIA } from "@/lib/images";
import { renderMarkdown } from "@/lib/markdown";
import { SITE } from "@/lib/site";

const HEADINGS_FOR_CONTENTS = 3;

/** The reading page. The private preview uses it too, so both always look the same. */
export default async function Article({ post, mediaBase = PUBLIC_MEDIA }) {
  const { html, headings } = await renderMarkdown(post.body_markdown, { media: post.media, mediaBase });
  const sections = headings.filter((heading) => heading.level === 2);
  const published = post.published_at && formatDate(post.published_at);
  const updated = post.updated_at && formatDate(post.updated_at);

  return (
    <article>
      <ReadingProgress />
      <header className="mx-auto max-w-[45rem]">
        <h1 className="text-4xl leading-[1.1] sm:text-[4.0625rem] sm:leading-[1.08]">{post.title}</h1>
        <p className="mt-6 text-lg leading-relaxed text-secondary sm:text-xl">{post.description}</p>
        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-5 text-sm text-secondary">
          <Link href="/about" rel="author" className="flex w-full items-center sm:w-auto gap-2 font-medium text-foreground underline-offset-4 hover:underline">
            <Avatar size={28} /> {SITE.author}
          </Link>
          {published && <PublishedDate date={post.published_at} />}
          {updated && updated !== published && (
            <span>Updated <time dateTime={post.updated_at}>{updated}</time></span>
          )}
          <ReadingTime minutes={post.reading_minutes} />
        </div>
        <div className="mt-2"><PostTags tags={post.tags} /></div>
      </header>

      {post.cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          {...imageProps(mediaBase, post.cover.id, post.cover)}
          alt={post.cover.alt}
          sizes="(min-width: 1024px) 960px, 100vw"
          fetchPriority="high"
          className="mx-auto mt-10 h-auto max-h-[36rem] w-full max-w-[60rem] rounded border border-border bg-surface object-contain"
        />
      )}

      <div className="mt-10 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,45rem)_minmax(0,1fr)] xl:gap-x-10">
        {sections.length >= HEADINGS_FOR_CONTENTS && <TableOfContents headings={headings} />}
        <Prose html={html} className="mx-auto max-w-[45rem] xl:col-start-2 xl:row-start-1 xl:mx-0" />
      </div>
    </article>
  );
}
