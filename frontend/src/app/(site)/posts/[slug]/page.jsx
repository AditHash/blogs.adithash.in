import Link from "next/link";
import { notFound } from "next/navigation";
import Article from "@/components/article";
import { AuthorCard } from "@/components/author";
import SharePost from "@/components/share-post";
import { decodeParam, getPost } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { PUBLIC_MEDIA } from "@/lib/images";
import { SITE } from "@/lib/site";

// Built on the first visit and then stored until the next publication change.
export const generateStaticParams = () => [];

const findPost = async (params) => getPost(decodeParam((await params).slug));
const shareImage = (post) => (post.cover ? `${PUBLIC_MEDIA}/${post.cover.id}/social` : `/og/${post.slug}`);

export async function generateMetadata({ params }) {
  const post = await findPost(params);
  if (!post) return {};
  const url = `/posts/${post.slug}`;
  return {
    title: post.title,
    description: post.description,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      siteName: SITE.title,
      url,
      title: post.title,
      description: post.description,
      publishedTime: post.published_at,
      modifiedTime: post.updated_at ?? post.published_at,
      authors: [`${SITE.url}/about`],
      tags: post.tags.map((tag) => tag.name),
      images: [{ url: shareImage(post), width: 1200, height: 630, alt: post.cover?.alt || post.title }],
    },
  };
}

export default async function PostPage({ params }) {
  const post = await findPost(params);
  if (!post) notFound();
  const url = `${SITE.url}/posts/${post.slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    image: SITE.url + shareImage(post),
    datePublished: post.published_at,
    dateModified: post.updated_at ?? post.published_at,
    mainEntityOfPage: url,
    keywords: post.tags.map((tag) => tag.name),
    author: { "@type": "Person", name: SITE.author, url: `${SITE.url}/about`, sameAs: [SITE.portfolio, SITE.github, SITE.linkedin] },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <Article post={post} />
      <footer className="no-print mx-auto mt-16 max-w-[45rem]">
        <SharePost url={url} />
        <AuthorCard />
        <Neighbours previous={post.previous} next={post.next} />
        {post.related.length > 0 && <Related posts={post.related} />}
      </footer>
    </>
  );
}

function Neighbours({ previous, next }) {
  if (!previous && !next) return null;
  return (
    <nav aria-label="More articles" className="mt-10 grid gap-x-8 gap-y-6 sm:grid-cols-2">
      {previous && <Neighbour label="Previous" post={previous} />}
      {next && <Neighbour label="Next" post={next} className="sm:col-start-2 sm:text-right" />}
    </nav>
  );
}

function Neighbour({ label, post, className = "" }) {
  return (
    <Link href={`/posts/${post.slug}`} className={`group ${className}`}>
      <span className="block text-sm text-secondary">{label}</span>
      <span className="mt-1 block font-medium underline-offset-4 group-hover:underline">{post.title}</span>
    </Link>
  );
}

function Related({ posts }) {
  return (
    <section aria-labelledby="related" className="mt-16">
      <h2 id="related" className="mb-4 text-xl">Related articles</h2>
      <ul className="border-t border-border">
        {posts.map((post) => (
          <li key={post.slug} className="border-b border-border">
            <Link href={`/posts/${post.slug}`} className="group block py-5">
              <span className="block font-medium underline-offset-4 group-hover:underline">{post.title}</span>
              <span className="mt-1 block text-sm text-secondary">{formatDate(post.published_at)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
