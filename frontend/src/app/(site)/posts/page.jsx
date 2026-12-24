import Link from "next/link";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import { TopicIcon } from "@/components/icons";
import PostList, { Cover, Pagination, PostMeta, PostTags } from "@/components/post-list";
import SearchForm from "@/components/search-form";
import { getPosts, getTags } from "@/lib/api";

export async function generateMetadata({ searchParams }) {
  const { cursor } = await searchParams;
  const canonical = cursor ? `/posts?cursor=${encodeURIComponent(cursor)}` : "/posts";
  return { title: "Articles", description: "Every article by Aditya Dey.", alternates: { canonical } };
}

export default async function Archive({ searchParams }) {
  const { cursor } = await searchParams;
  const [page, tags, featuredPage] = await Promise.all([
    getPosts({ limit: 20, cursor }),
    getTags(),
    getPosts({ featured: true, limit: 1 }),
  ]);
  if (!page) notFound();
  const featured = cursor ? undefined : featuredPage.items[0];
  const posts = page.items.filter((post) => post.slug !== featured?.slug);
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
        <h1 className="text-4xl sm:text-5xl">Articles</h1>
        {page.items.length > 0 && <SearchForm />}
      </div>
      {tags.length > 0 && (
        <nav aria-label="Topics" className="mb-8 flex flex-wrap gap-2 text-sm">
          {tags.map((tag) => (
            <Link key={tag.slug} href={`/tags/${tag.slug}`} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-secondary transition-colors hover:border-foreground hover:text-foreground">
              <TopicIcon slug={tag.slug} /> {tag.name} <span className="tabular-nums">({tag.post_count})</span>
            </Link>
          ))}
        </nav>
      )}
      {featured && <Featured post={featured} />}
      {posts.length > 0 && <PostList posts={posts} />}
      {page.items.length === 0 && (
        <p className="border-y border-border py-8 text-secondary">The first article is on its way.</p>
      )}
      <Pagination path="/posts" cursor={cursor} next={page.next_cursor} />
    </>
  );
}

function Featured({ post }) {
  return (
    <section aria-label="Featured article" className="group relative mb-16 border-t border-foreground pt-8">
      <div className={post.cover ? "grid items-start gap-8 lg:grid-cols-2 lg:gap-14" : "max-w-3xl"}>
        {post.cover && (
          <div className="overflow-hidden rounded border border-border">
            <Cover cover={post.cover} alt="" sizes="(min-width: 1024px) 540px, 100vw" className="aspect-[1200/630] w-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.02]" />
          </div>
        )}
        <div>
          <p className="mb-4 flex items-center gap-1.5 text-sm font-medium">
            <Star size={16} aria-hidden="true" className="text-amber-500 dark:text-amber-400" /> Featured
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
