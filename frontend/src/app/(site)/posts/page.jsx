import Link from "next/link";
import { notFound } from "next/navigation";
import { TopicIcon } from "@/components/icons";
import PostList, { Pagination } from "@/components/post-list";
import SearchForm from "@/components/search-form";
import { getPosts, getTags } from "@/lib/api";

export async function generateMetadata({ searchParams }) {
  const { cursor } = await searchParams;
  const canonical = cursor ? `/posts?cursor=${encodeURIComponent(cursor)}` : "/posts";
  return { title: "Articles", description: "Every article by Aditya Dey.", alternates: { canonical } };
}

export default async function Archive({ searchParams }) {
  const { cursor } = await searchParams;
  const [page, tags] = await Promise.all([getPosts({ limit: 20, cursor }), getTags()]);
  if (!page) notFound();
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
      {page.items.length > 0 ? (
        <PostList posts={page.items} />
      ) : (
        <p className="border-y border-border py-8 text-secondary">The first article is on its way.</p>
      )}
      <Pagination path="/posts" cursor={cursor} next={page.next_cursor} />
    </>
  );
}
