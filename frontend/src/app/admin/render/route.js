import { countWords } from "@/lib/format";
import { PRIVATE_MEDIA } from "@/lib/images";
import { renderMarkdown } from "@/lib/markdown";
import { fetchAsVisitor } from "@/lib/session";

/** Live preview for the editor, made by the same code as public pages. */
export async function POST(request) {
  const session = await fetchAsVisitor("/auth/me").catch(() => null);
  if (!session?.ok) {
    const status = session?.status === 401 ? 401 : 503;
    return Response.json({ error: { code: "preview_unavailable", message: "The preview is not available" } }, { status });
  }
  const { markdown, media } = await request.json().catch(() => ({}));
  if (typeof markdown !== "string" || markdown.length > 500_000 || !Array.isArray(media)) {
    return Response.json({ error: { code: "invalid", message: "Invalid request" } }, { status: 400 });
  }
  const { html } = await renderMarkdown(markdown, { media, mediaBase: PRIVATE_MEDIA });
  return Response.json({ html, words: countWords(markdown) }, { headers: { "Cache-Control": "no-store" } });
}
