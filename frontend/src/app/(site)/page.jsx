import Link from "next/link";
import { ArrowRight, Star, Zap } from "lucide-react";
import { Avatar } from "@/components/author";
import PostList, { Cover, PostMeta, PostTags } from "@/components/post-list";
import { getPosts } from "@/lib/api";
import { SITE } from "@/lib/site";

// The homepage introduces the blog. The full list, search and topics are on /posts.
const MORE_ON_HOME = 3;

export const metadata = {
  alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } },
};

export default async function Home() {
  const [latest, featuredPage] = await Promise.all([
    getPosts({ limit: MORE_ON_HOME + 1 }),
    getPosts({ featured: true, limit: 1 }),
  ]);
  const featured = featuredPage.items[0];
  const lead = featured ?? latest.items[0];
  const more = latest.items.filter((post) => post.slug !== lead?.slug).slice(0, MORE_ON_HOME);

  return (
    <>
      <section className="max-w-4xl">
        <h1 className="rise text-4xl leading-[1.05] sm:text-6xl lg:text-7xl">{SITE.tagline}</h1>
        <div className="rise rise-2 mt-6 flex max-w-2xl items-start gap-4">
          <Avatar size={48} className="mt-1" />
          <p className="text-lg leading-relaxed text-secondary sm:text-xl">
            I'm <Link href="/about" className="link text-foreground">Aditya</Link>, a backend developer in Kolkata.
            This is where I write about what I build and learn.
          </p>
        </div>
      </section>

      {lead ? (
        <LeadArticle post={lead} featured={Boolean(featured)} />
      ) : (
        <p className="mt-14 border-y border-border py-8 text-secondary">The first article is on its way.</p>
      )}

      {more.length > 0 && (
        <section aria-labelledby="more" className="rise rise-4 mt-16 sm:mt-24">
          <h2 id="more" className="mb-6 text-2xl">{featured ? "Latest articles" : "More articles"}</h2>
          <PostList posts={more} headingLevel="h3" />
          <Link href="/posts" className="button mt-8">
            All articles <ArrowRight size={16} aria-hidden="true" className="text-blue-600 dark:text-blue-400" />
          </Link>
        </section>
      )}
    </>
  );
}

function LeadArticle({ post, featured }) {
  return (
    <section aria-label={featured ? "Featured article" : "Latest article"} className="rise rise-3 group relative mt-14 border-t border-foreground pt-8 sm:mt-20">
      <div className={post.cover ? "grid items-start gap-8 lg:grid-cols-2 lg:gap-14" : "max-w-3xl"}>
        {post.cover && (
          <div className="overflow-hidden rounded border border-border">
            <Cover cover={post.cover} alt="" sizes="(min-width: 1024px) 540px, 100vw" className="aspect-[1200/630] w-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.02]" />
          </div>
        )}
        <div>
          <p className="mb-4 flex items-center gap-1.5 text-sm font-medium">
            {featured ? (
              <Star size={16} aria-hidden="true" className="text-amber-500 dark:text-amber-400" />
            ) : (
              <Zap size={16} aria-hidden="true" className="text-amber-500 dark:text-amber-400" />
            )}
            {featured ? "Featured" : "Latest article"}
          </p>
          <h2 className="text-3xl leading-tight sm:text-4xl">
            <Link href={`/posts/${post.slug}`} className="underline-offset-4 group-hover:underline group-hover:decoration-1 after:absolute after:inset-0">
              {post.title}
            </Link>
          </h2>
          <p className="mt-4 mb-5 text-lg leading-relaxed text-secondary">{post.description}</p>
          <PostMeta post={post} />
          <div className="relative z-10 mt-2 w-fit"><PostTags tags={post.tags} /></div>
        </div>
      </div>
    </section>
  );
}
