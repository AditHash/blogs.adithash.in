import { ImageResponse } from "next/og";
import { SITE } from "./site";

export const ogSize = { width: 1200, height: 630 };

/** The picture shown when a link is shared and the post has no cover. */
export function ogImage(title) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 80,
          background: "#ffffff",
          color: "#0a0a0a",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: title.length > 60 ? 60 : 80,
            lineHeight: 1.1,
            letterSpacing: "-0.03em",
          }}
        >
          {title.length > 140 ? `${title.slice(0, 139)}…` : title}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            paddingTop: 32,
            borderTop: "2px solid #0a0a0a",
            fontSize: 30,
          }}
        >
          <span>{SITE.author}</span>
          <span>{new URL(SITE.url).host}</span>
        </div>
      </div>
    ),
    ogSize,
  );
}
