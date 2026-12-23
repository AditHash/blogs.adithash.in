import { notFound } from "next/navigation";
import PostList, { Pagination } from "@/components/post-list";
import { getPosts } from "@/lib/api";

export async function generateMetadata({ searchParams }) {
  const { cursor } = await searchParams;
  const canonical = cursor ? `/posts?cursor=${encodeURIComponent(cursor)}` : "/posts";
  return { title: "Articles", description: "Every article by Aditya Dey.", alternates: { canonical } };
}

export default async function Archive({ searchParams }) {
  const { cursor } = await searchParams;
  const page = await getPosts({ limit: 20, cursor });
  if (!page) notFound();
  return (
    <>
      <h1 className="mb-10 text-4xl sm:text-5xl">Articles</h1>
      {page.items.length > 0 ? (
        <PostList posts={page.items} />
      ) : (
        <p className="border-y border-border py-8 text-secondary">The first article is on its way.</p>
      )}
      <Pagination path="/posts" cursor={cursor} next={page.next_cursor} />
    </>
  );
}
