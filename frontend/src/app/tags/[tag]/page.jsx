import { notFound } from "next/navigation";
import PostList from "@/components/post-list";
import { getPosts, getTags } from "@/lib/posts";

export const dynamicParams = false;

export const generateStaticParams = () => getTags().map(({ slug }) => ({ tag: slug }));

const findTag = async (params) => {
  const { tag: slug } = await params;
  return getTags().find((tag) => tag.slug === slug);
};

export async function generateMetadata({ params }) {
  const tag = await findTag(params);
  if (!tag) return {};
  return {
    title: tag.name,
    description: `Posts about ${tag.name} by Aditya Dey.`,
    alternates: { canonical: `/tags/${tag.slug}` },
  };
}

export default async function TagPage({ params }) {
  const tag = await findTag(params);
  if (!tag) notFound();
  return (
    <>
      <h1 className="mb-10 text-4xl">{tag.name}</h1>
      <PostList posts={getPosts().filter((post) => post.tags.some(({ slug }) => slug === tag.slug))} />
    </>
  );
}
