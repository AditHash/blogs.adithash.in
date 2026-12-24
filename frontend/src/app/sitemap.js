import { getAllPosts, getTags } from "@/lib/api";
import { SITE } from "@/lib/site";

export default async function sitemap() {
  const [posts, tags] = await Promise.all([getAllPosts(), getTags()]);
  return [
    { url: SITE.url },
    { url: `${SITE.url}/about` },
    ...posts.map((post) => ({
      url: `${SITE.url}/posts/${post.slug}`,
      lastModified: post.updated_at ?? post.published_at,
    })),
    ...tags.map((tag) => ({ url: `${SITE.url}/tags/${encodeURIComponent(tag.slug)}` })),
  ];
}
