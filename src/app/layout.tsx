import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const plex = IBM_Plex_Sans({ variable: "--font-plex", subsets: ["latin"], weight: ["400", "500", "600"] });
const jet = JetBrains_Mono({ variable: "--font-jet", subsets: ["latin"], weight: ["400", "600"] });

export const metadata: Metadata = {
  title: "AFTERNET — First Contact",
  description: "A persistent, asynchronous strategy universe.",
  // Relative paths: the game is hosted under a sub-path (GitHub Pages), so absolute "/..." links would break.
  icons: {
    icon: [{ url: "./icon.svg", type: "image/svg+xml" }, { url: "./favicon.ico", sizes: "48x48" }],
    apple: [{ url: "./apple-touch-icon.png", sizes: "180x180" }],
  },
  manifest: "./manifest.webmanifest",
  appleWebApp: { title: "Afternet" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#080D14",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plex.variable} ${jet.variable}`}>
      <body>
        <div className="backdrop" />
        {children}
      </body>
    </html>
  );
}
