import { getPosts, getTags } from "@/lib/posts";
import { SITE } from "@/lib/site";

export default function sitemap() {
  return [
    { url: SITE.url },
    ...getPosts().map((post) => ({
      url: `${SITE.url}/posts/${post.slug}`,
      lastModified: post.updated ?? post.date,
    })),
    ...getTags().map((tag) => ({ url: `${SITE.url}/tags/${tag.slug}` })),
  ];
}
