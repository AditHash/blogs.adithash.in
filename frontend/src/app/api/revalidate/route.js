import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

const TAG = /^(content|media:[0-9a-f-]{36})$/;
const digest = (value) => createHash("sha256").update(value).digest();

/** The backend calls this after a publication change. */
export async function POST(request) {
  const secret = process.env.REVALIDATE_SECRET;
  const given = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return Response.json({ error: "Not allowed" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const tags = body?.tags;
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === "string" && TAG.test(tag))) {
    return Response.json({ error: "Invalid tags" }, { status: 400 });
  }
  // Expire at once: a withdrawn post must not be served even one more time.
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ refreshed: tags.length });
}
