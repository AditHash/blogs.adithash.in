import { ogImage } from "@/lib/og";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

export const GET = () => ogImage(SITE.tagline);
