import Link from "next/link";
import PostList, { Cover, Pagination, PostMeta, PostTags } from "@/components/post-list";
import SearchForm from "@/components/search-form";
import { getPosts, getTags } from "@/lib/api";
import { SITE } from "@/lib/site";

const POSTS_ON_HOME = 10;

export const metadata = {
  alternates: { canonical: "/", types: { "application/rss+xml": "/feed.xml" } },
};

export default async function Home() {
  const [latest, featuredPage, tags] = await Promise.all([
    getPosts({ limit: POSTS_ON_HOME }),
    getPosts({ featured: true, limit: 1 }),
    getTags(),
  ]);
  const featured = featuredPage.items[0];
  const posts = latest.items.filter((post) => post.slug !== featured?.slug);

  return (
    <>
      <section className="max-w-4xl">
        <h1 className="rise text-4xl leading-[1.05] sm:text-6xl lg:text-7xl">{SITE.tagline}</h1>
        <p className="rise rise-2 mt-6 max-w-2xl text-lg leading-relaxed text-secondary sm:text-xl">
          I'm Aditya, a backend developer in Kolkata. This is where I write about what I build and learn.
        </p>
      </section>

      {featured && <Featured post={featured} />}

      <section aria-labelledby="latest" className="rise rise-4 mt-16 sm:mt-24">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
          <h2 id="latest" className="text-2xl">Latest articles</h2>
          {latest.items.length > 0 && <SearchForm />}
        </div>
        {tags.length > 0 && (
          <nav aria-label="Topics" className="-mx-2 mb-6 flex flex-wrap text-sm">
            {tags.map((tag) => (
              <Link key={tag.slug} href={`/tags/${tag.slug}`} className="px-2 py-1.5 text-secondary transition-colors hover:text-foreground">
                {tag.name} <span className="tabular-nums">({tag.post_count})</span>
              </Link>
            ))}
          </nav>
        )}
        {posts.length > 0 ? (
          <PostList posts={posts} headingLevel="h3" />
        ) : (
          <p className="border-y border-border py-8 text-secondary">
            {featured ? "More articles are on the way." : "The first article is on its way."}
          </p>
        )}
        <Pagination path="/posts" next={latest.next_cursor} />
      </section>
    </>
  );
}

function Featured({ post }) {
  return (
    <section aria-label="Featured article" className="rise rise-3 group relative mt-14 border-t border-foreground pt-8 sm:mt-20">
      <div className={post.cover ? "grid items-start gap-8 lg:grid-cols-2 lg:gap-14" : "max-w-3xl"}>
        {post.cover && (
          <div className="overflow-hidden rounded border border-border">
            <Cover cover={post.cover} alt="" sizes="(min-width: 1024px) 540px, 100vw" className="aspect-[1200/630] w-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.02]" />
          </div>
        )}
        <div>
          <p className="mb-4 text-sm font-medium">Featured</p>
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
