import type { NextConfig } from "next";

const firebaseProject = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

const nextConfig: NextConfig = {
  serverExternalPackages: ["@electric-sql/pglite"],
  // The build checks the types itself. Only CI sets this, where `pnpm typecheck` has just done so.
  typescript: { ignoreBuildErrors: process.env.TYPES_CHECKED === "1" },
  // Sign-in with Google, Apple or Microsoft runs through Firebase's helper pages (/__/auth/handler). Served
  // from our own address, the provider's dialog says "continue to <our domain>" instead of naming
  // <project>.firebaseapp.com. Takes effect once NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN is our own domain.
  rewrites: async () => (firebaseProject ? [{ source: "/__/:path*", destination: `https://${firebaseProject}.firebaseapp.com/__/:path*` }] : []),
  // The consent page must never be shown inside another site's frame, where a click could be steered.
  headers: async () => [{ source: "/oauth/:path*", headers: [{ key: "content-security-policy", value: "frame-ancestors 'none'" }, { key: "x-frame-options", value: "DENY" }] }],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
