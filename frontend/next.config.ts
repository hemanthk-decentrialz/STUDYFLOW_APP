import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    localPatterns: [
      // The hero URL includes a file version so replacements bypass the image cache.
      { pathname: "/images/studyflow-hero.jpg" },
      { pathname: "/**", search: "" },
    ],
  },
  experimental: { agentUpgrade: "security" },
  async headers() {
    return [{
      source: "/:path*", headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ...(process.env.NODE_ENV === "production" ? [
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ] : []),
      ]
    }];
  },
};
export default nextConfig;
