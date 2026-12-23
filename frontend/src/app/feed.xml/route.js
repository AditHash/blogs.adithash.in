import { renderMarkdown } from "@/lib/markdown";
import { getPosts } from "@/lib/posts";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

const escape = (value) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export async function GET() {
  const items = await Promise.all(
    getPosts().map(async (post) => {
      const url = `${SITE.url}/posts/${post.slug}`;
      const { html } = await renderMarkdown(post.content);
      return `<item>
<title>${escape(post.title)}</title>
<link>${url}</link>
<guid>${url}</guid>
<pubDate>${new Date(post.date).toUTCString()}</pubDate>
<description>${escape(post.description)}</description>
<content:encoded>${escape(html)}</content:encoded>
</item>`;
    }),
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escape(SITE.title)}</title>
<link>${SITE.url}</link>
<description>${escape(SITE.description)}</description>
<language>en</language>
<atom:link href="${SITE.url}/feed.xml" rel="self" type="application/rss+xml"/>
${items.join("\n")}
</channel>
</rss>`;

  return new Response(xml, { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } });
}
