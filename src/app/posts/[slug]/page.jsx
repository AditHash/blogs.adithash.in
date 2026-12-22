import Link from "next/link";
import { notFound } from "next/navigation";
import { DraftLabel } from "@/components/post-list";
import { renderMarkdown } from "@/lib/markdown";
import { formatDate, getPost, getPosts } from "@/lib/posts";
import { SITE } from "@/lib/site";

export const dynamicParams = false;

export const generateStaticParams = () => getPosts().map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }) {
  const post = getPost((await params).slug);
  if (!post) return {};
  const url = `/posts/${post.slug}`;
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: url },
    robots: post.draft ? { index: false } : undefined,
    openGraph: {
      type: "article",
      siteName: SITE.title,
      url,
      title: post.title,
      description: post.description,
      publishedTime: post.date,
      modifiedTime: post.updated ?? post.date,
      authors: [SITE.portfolio],
      tags: post.tags.map((tag) => tag.name),
    },
  };
}

export default async function PostPage({ params }) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  const { html, headings } = await renderMarkdown(post.content);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    datePublished: post.date,
    dateModified: post.updated ?? post.date,
    mainEntityOfPage: `${SITE.url}/posts/${post.slug}`,
    author: { "@type": "Person", name: SITE.author, url: SITE.portfolio },
  };

  return (
    <article>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <header>
        <h1 className="text-3xl leading-[1.15] sm:text-[2.75rem]">
          {post.title}
          {post.draft && <DraftLabel />}
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-muted-foreground">{post.description}</p>
        <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 font-mono text-xs text-muted-foreground">
          <time dateTime={post.date}>{formatDate(post.date)}</time>
          {post.updated && <span>Updated {formatDate(post.updated)}</span>}
          <span>{post.minutes} min read</span>
        </p>
      </header>

      {headings.length > 2 && (
        <nav aria-label="In this post" className="mt-10 border-y border-border py-5 text-sm">
          <p className="font-semibold">In this post</p>
          <ol className="mt-2">
            {headings.map((heading) => (
              <li key={heading.id}>
                <a href={`#${heading.id}`} className="block py-1 text-muted-foreground hover:text-primary">
                  {heading.text}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="prose mt-10" dangerouslySetInnerHTML={{ __html: html }} />

      <footer className="mt-16 flex flex-wrap justify-between gap-x-6 gap-y-3 border-t border-border pt-6 text-sm">
        <Link href="/" className="text-primary hover:underline">All posts</Link>
        <span className="flex flex-wrap gap-x-5 gap-y-2">
          {post.tags.map((tag) => (
            <Link key={tag.slug} href={`/tags/${tag.slug}`} className="text-muted-foreground hover:text-primary">
              {tag.name}
            </Link>
          ))}
        </span>
      </footer>
    </article>
  );
}
