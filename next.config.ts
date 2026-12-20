import type { NextConfig } from "next";

// Singleplayer: a fully static site. `npm run build` writes it to ./out.
const nextConfig: NextConfig = {
  output: "export",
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
