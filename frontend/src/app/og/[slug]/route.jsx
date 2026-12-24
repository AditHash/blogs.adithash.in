import { decodeParam, getPost } from "@/lib/api";
import { ogImage } from "@/lib/og";

export const dynamic = "force-static";
export const generateStaticParams = () => [];

export async function GET(_request, { params }) {
  const post = await getPost(decodeParam((await params).slug));
  return post ? ogImage(post.title) : new Response("Not found", { status: 404 });
}
