import Link from "next/link";
import { formatDate } from "@/lib/format";
import { imageProps, PUBLIC_MEDIA } from "@/lib/images";

export function Cover({ cover, sizes, ...props }) {
  return (
    // Uploads are already resized by the backend, so next/image would only repeat that work.
    // eslint-disable-next-line @next/next/no-img-element
    <img {...imageProps(PUBLIC_MEDIA, cover.id, cover)} alt={cover.alt} sizes={sizes} {...props} />
  );
}

export function PostMeta({ post }) {
  return (
    <p className="flex flex-wrap content-start gap-x-4 gap-y-1 text-sm text-secondary">
      <time dateTime={post.published_at}>{formatDate(post.published_at)}</time>
      <span>{post.reading_minutes} min read</span>
    </p>
  );
}

export function PostTags({ tags }) {
  if (!tags.length) return null;
  return (
    <ul aria-label="Topics" className="flex flex-wrap gap-x-4 text-sm">
      {tags.map((tag) => (
        <li key={tag.slug}>
          <Link href={`/tags/${tag.slug}`} className="inline-block py-1 text-secondary transition-colors hover:text-foreground">
            {tag.name}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function PostList({ posts, headingLevel: Heading = "h2" }) {
  return (
    <ul className="border-t border-border">
      {posts.map((post) => (
        <li key={post.slug} className="group relative grid gap-x-10 gap-y-3 border-b border-border py-8 md:grid-cols-[9rem_1fr_auto]">
          <PostMeta post={post} />
          <div className="max-w-2xl">
            <Heading className="text-xl leading-snug sm:text-2xl">
              {/* The whole row is clickable, while its topics stay separate links. */}
              <Link href={`/posts/${post.slug}`} className="underline-offset-4 group-hover:underline group-hover:decoration-1 after:absolute after:inset-0">
                {post.title}
              </Link>
            </Heading>
            <p className="mt-2 leading-relaxed text-secondary">{post.description}</p>
            <div className="relative z-10 mt-2 w-fit"><PostTags tags={post.tags} /></div>
          </div>
          {post.cover && (
            <Cover cover={post.cover} alt="" sizes="176px" loading="lazy" className="hidden aspect-[1200/630] h-auto w-44 rounded border border-border object-cover md:block" />
          )}
        </li>
      ))}
    </ul>
  );
}

/** Older posts are ordinary links, so search engines can reach every article. */
export function Pagination({ path, params = {}, cursor, next }) {
  if (!cursor && !next) return null;
  const query = new URLSearchParams(params);
  const newest = query.size ? `${path}?${query}` : path;
  if (next) query.set("cursor", next);
  return (
    <nav aria-label="Pages" className="mt-10 flex justify-between gap-4">
      {cursor ? <Link href={newest} className="button">Back to newest</Link> : <span />}
      {next && <Link href={`${path}?${query}`} className="button">Older articles</Link>}
    </nav>
  );
}
