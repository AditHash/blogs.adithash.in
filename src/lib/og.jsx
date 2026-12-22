import { ImageResponse } from "next/og";

export const ogSize = { width: 1200, height: 630 };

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
          background: "#0a1019",
          color: "#e7eaf0",
          borderBottom: "14px solid #69a5fb",
        }}
      >
        <div style={{ display: "flex", fontSize: title.length > 60 ? 60 : 76, lineHeight: 1.15 }}>{title}</div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 30, color: "#9aa3b5" }}>
          <span>Aditya Dey</span>
          <span>blogs.adithash.in</span>
        </div>
      </div>
    ),
    ogSize,
  );
}
