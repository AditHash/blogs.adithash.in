import { notFound } from "next/navigation";
import PostList, { Pagination } from "@/components/post-list";
import { decodeParam, getPosts, getTags } from "@/lib/api";

async function findTag(params) {
  const slug = decodeParam((await params).tag);
  return (await getTags()).find((tag) => tag.slug === slug);
}

export async function generateMetadata({ params, searchParams }) {
  const tag = await findTag(params);
  if (!tag) return {};
  const { cursor } = await searchParams;
  const path = `/tags/${tag.slug}`;
  return {
    title: tag.name,
    description: `Articles about ${tag.name} by Aditya Dey.`,
    alternates: { canonical: cursor ? `${path}?cursor=${encodeURIComponent(cursor)}` : path },
  };
}

export default async function TagPage({ params, searchParams }) {
  const tag = await findTag(params);
  const { cursor } = await searchParams;
  const page = tag && (await getPosts({ limit: 20, tag: tag.slug, cursor }));
  if (!page) notFound();
  return (
    <>
      <p className="text-sm text-secondary">Topic</p>
      <h1 className="mt-2 mb-10 text-4xl sm:text-5xl">{tag.name}</h1>
      <PostList posts={page.items} />
      <Pagination path={`/tags/${tag.slug}`} cursor={cursor} next={page.next_cursor} />
    </>
  );
}
