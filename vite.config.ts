import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// The single-file build inlines every referenced font. Keep only the modern
// woff2 fallback of each KaTeX face so the HTML does not carry redundant
// woff/ttf copies.
function katexWoff2Only(): Plugin {
  return {
    name: "katex-woff2-only",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0].replace(/\\/g, "/");
      if (!file.endsWith("/katex/dist/katex.min.css")) return null;
      const next = code.replace(
        /,url\([^)]*\.woff\) format\("woff"\),url\([^)]*\.ttf\) format\("truetype"\)/g,
        ""
      );
      return next === code ? null : { code: next, map: null };
    }
  };
}

export default defineConfig({
  base: "./",
  plugins: [katexWoff2Only(), react(), viteSingleFile()],
  build: {
    target: "es2020",
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 10_000
  }
});
