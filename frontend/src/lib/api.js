// Reads published posts from FastAPI. Server only: the browser never calls these.

export const CONTENT_TAG = "content";
// Publishing refreshes pages straight away. This is the fallback if that request is lost.
const LONGEST_CACHE_SECONDS = 3600;
// A new object each time: Next.js removes these settings from the object it is given, so a
// shared one would leave every later page without a tag, and publishing could not refresh it.
const cached = () => ({ next: { tags: [CONTENT_TAG], revalidate: LONGEST_CACHE_SECONDS } });

export function backendUrl(path) {
  const base = process.env.BACKEND_URL;
  if (!base) throw new Error("BACKEND_URL is not set");
  return new URL(`/api/v1${path}`, base);
}

/** Null means "no such thing". An outage throws, so it is never shown or cached as a 404. */
async function read(path, params = {}, options = cached()) {
  const url = backendUrl(path);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) url.searchParams.set(name, value);
  }
  const response = await fetch(url, options);
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`);
  return response.json();
}

export const getPosts = (params) => read("/posts", params);
export const getPost = (slug) => read(`/posts/${encodeURIComponent(slug)}`);
export const getTags = () => read("/tags");
// Anyone can search for anything, so results are not worth storing.
export const searchPosts = (q, cursor) => read("/posts", { q, cursor }, { cache: "no-store" });

export async function getAllPosts() {
  const posts = [];
  let cursor;
  do {
    const page = await getPosts({ limit: 50, cursor });
    posts.push(...page.items);
    cursor = page.next_cursor ?? undefined;
  } while (cursor);
  return posts;
}

/** Route parameters arrive percent-encoded. Bad encoding becomes a value that matches nothing. */
export function decodeParam(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return "";
  }
}
