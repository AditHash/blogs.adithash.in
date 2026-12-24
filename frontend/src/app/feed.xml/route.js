import { getPost, getPosts } from "@/lib/api";
import { renderForFeed } from "@/lib/markdown";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

const POSTS_IN_FEED = 20;

const escape = (value) =>
  value
    // XML does not allow most control characters, even when escaped.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export async function GET() {
  const { items: summaries } = await getPosts({ limit: POSTS_IN_FEED });
  const posts = (await Promise.all(summaries.map(({ slug }) => getPost(slug)))).filter(Boolean);
  const items = await Promise.all(
    posts.map(async (post) => {
      const url = `${SITE.url}/posts/${post.slug}`;
      return `<item>
<title>${escape(post.title)}</title>
<link>${url}</link>
<guid isPermaLink="true">${url}</guid>
<pubDate>${new Date(post.published_at).toUTCString()}</pubDate>
<dc:creator>${escape(SITE.author)}</dc:creator>
<description>${escape(post.description)}</description>
${post.tags.map((tag) => `<category>${escape(tag.name)}</category>`).join("\n")}
<content:encoded>${escape(await renderForFeed(post.body_markdown))}</content:encoded>
</item>`;
    }),
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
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
