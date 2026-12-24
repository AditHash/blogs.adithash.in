import { backendUrl } from "@/lib/api";

// Each image is stored by the CDN after its first view. Withdrawing the post that uses it
// makes the backend refresh its tag, which removes the stored copy.
export const dynamic = "force-static";
export const generateStaticParams = () => [];

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SIZES = new Set(["small", "medium", "wide", "social", "feed"]);

export async function GET(_request, { params }) {
  const { id, size } = await params;
  if (!ID.test(id) || !SIZES.has(size)) return new Response("Not found", { status: 404 });

  const image = await fetch(backendUrl(`/media/${id}/${size}`), {
    next: { tags: [`media:${id}`], revalidate: 3600 },
  });
  if (image.status === 404) return new Response("Not found", { status: 404 });
  if (!image.ok) throw new Error(`The API answered ${image.status} for an image`);
  return new Response(await image.arrayBuffer(), {
    headers: { "Content-Type": image.headers.get("content-type") },
  });
}
