import type { NextConfig } from "next";

// PREVIEW_EXPORT=1 builds a static copy of the prototype (used for the shareable preview).
const preview = process.env.PREVIEW_EXPORT === "1";

const nextConfig: NextConfig = {
  ...(preview ? { output: "export" as const } : { cacheComponents: true, partialPrefetching: true }),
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
