import { ogImage, ogSize } from "@/lib/og";

export const size = ogSize;
export const contentType = "image/png";
export const alt = "Aditya Dey's blog";

export default function Image() {
  return ogImage("Backend engineering and applied AI");
}
