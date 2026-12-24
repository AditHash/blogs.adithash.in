import { SITE } from "@/lib/site";

const ONE_DAY_SECONDS = 86_400;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * The author's current GitHub photo. Serving it from here keeps readers' browsers from
 * contacting GitHub, and a new photo there shows up within about a day.
 */
export async function GET() {
  try {
    const photo = await fetch(`https://avatars.githubusercontent.com/u/${SITE.githubId}?v=4&s=400`, {
      next: { revalidate: ONE_DAY_SECONDS },
      signal: AbortSignal.timeout(5000),
    });
    const type = photo.headers.get("content-type");
    if (photo.ok && IMAGE_TYPES.includes(type)) {
      return new Response(await photo.arrayBuffer(), {
        headers: { "Content-Type": type, "Cache-Control": `public, max-age=3600, s-maxage=${ONE_DAY_SECONDS}` },
      });
    }
  } catch {
    // GitHub is unreachable. The stored picture below stands in until the next visit.
  }
  return new Response(null, { status: 307, headers: { Location: "/logo.jpg", "Cache-Control": "no-store" } });
}
