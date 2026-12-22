import { ogImage, ogSize } from "@/lib/og";
import { getPost, getPosts } from "@/lib/posts";
import { SITE } from "@/lib/site";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Post title";

export const generateStaticParams = () => getPosts().map(({ slug }) => ({ slug }));

export default async function Image({ params }) {
  return ogImage(getPost((await params).slug)?.title ?? SITE.title);
}
