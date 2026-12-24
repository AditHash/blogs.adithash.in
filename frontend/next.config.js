const isDev = process.env.NODE_ENV === "development";

// Pages are prerendered, so per-request nonces aren't possible and Next's inline
// bootstrap scripts need 'unsafe-inline'. Everything else is limited to this origin.
const contentSecurityPolicy = (connections = "") =>
  [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${connections}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // The browser only ever talks to this site. FastAPI checks every request itself.
  async rewrites() {
    if (!process.env.BACKEND_URL) throw new Error("BACKEND_URL is not set");
    return [
      { source: "/api/v1/:path*", destination: `${process.env.BACKEND_URL}/api/v1/:path*` },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy() },
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
      {
        // The editor uploads images straight to Vercel Blob, which answers at this address.
        source: "/admin/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy(" https://vercel.com") },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
    ];
  },
};

export default nextConfig;
