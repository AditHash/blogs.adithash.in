import fs from "node:fs";
import path from "node:path";
import { cache } from "react";
import matter from "gray-matter";
import GithubSlugger from "github-slugger";

const POSTS_DIR = path.join(process.cwd(), "content/posts");

// Drafts show up in local dev and Vercel preview deployments, never in production.
const showDrafts =
  process.env.NODE_ENV === "development" ||
  process.env.VERCEL_ENV === "preview" ||
  process.env.SHOW_DRAFTS === "1";

const slugify = (value) => new GithubSlugger().slug(value);

function readPost(file) {
  const { data, content } = matter(fs.readFileSync(path.join(POSTS_DIR, file), "utf8"));
  for (const field of ["title", "description", "date"]) {
    if (!data[field]) throw new Error(`content/posts/${file}: missing "${field}" in frontmatter`);
  }
  const date = new Date(data.date);
  if (Number.isNaN(date.getTime())) throw new Error(`content/posts/${file}: invalid date`);

  return {
    slug: file.replace(/\.md$/, ""),
    title: data.title,
    description: data.description,
    date: date.toISOString(),
    updated: data.updated ? new Date(data.updated).toISOString() : null,
    tags: (data.tags ?? []).map((name) => ({ name, slug: slugify(name) })),
    draft: Boolean(data.draft),
    minutes: Math.max(1, Math.round(content.split(/\s+/).length / 220)),
    content,
  };
}

export const getPosts = cache(() =>
  fs
    .readdirSync(POSTS_DIR)
    .filter((file) => file.endsWith(".md"))
    .map(readPost)
    .filter((post) => showDrafts || !post.draft)
    .sort((a, b) => b.date.localeCompare(a.date)),
);

export const getPost = (slug) => getPosts().find((post) => post.slug === slug);

export const getTags = cache(() => {
  const tags = new Map();
  for (const { name, slug } of getPosts().flatMap((post) => post.tags)) {
    const tag = tags.get(slug) ?? { name, slug, count: 0 };
    tag.count += 1;
    tags.set(slug, tag);
  }
  return [...tags.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
});

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
