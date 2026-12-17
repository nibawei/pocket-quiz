import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const publicDir = path.join(root, "public");

interface ManifestIcon {
  src: string;
  sizes: string;
  type: string;
  purpose: string;
}

interface WebAppManifest {
  name: string;
  short_name: string;
  start_url: string;
  scope: string;
  display: string;
  icons: ManifestIcon[];
}

function pngDimensions(file: string): { width: number; height: number } {
  const buffer = readFileSync(file);
  expect([...buffer.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  };
}

describe("PWA assets", () => {
  const manifest = JSON.parse(
    readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8")
  ) as WebAppManifest;

  it("declares an installable standalone web app", () => {
    expect(manifest).toMatchObject({
      name: "随身小测",
      short_name: "随身小测",
      start_url: "./",
      scope: "./",
      display: "standalone"
    });
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
    expect(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.type === "image/png")).toBe(true);
  });

  it("ships every manifest icon at the declared dimensions", () => {
    manifest.icons.forEach((icon) => {
      const file = path.join(publicDir, icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      if (icon.type !== "image/png") return;
      const [width, height] = icon.sizes.split("x").map(Number);
      expect(pngDimensions(file)).toEqual({ width, height });
    });
  });

  it("registers a service worker that pre-caches the complete app shell", () => {
    const serviceWorker = readFileSync(path.join(publicDir, "sw.js"), "utf8");
    expect(() => new Function(serviceWorker)).not.toThrow();
    manifest.icons.forEach((icon) => {
      expect(serviceWorker).toContain(`"./${icon.src}"`);
    });
    expect(serviceWorker).toContain('request.mode === "navigate"');
    expect(serviceWorker).toContain('"./index.html"');
  });

  it("connects the manifest, icons, Apple metadata, and service worker registration", () => {
    const html = readFileSync(path.join(root, "index.html"), "utf8");
    const entry = readFileSync(path.join(root, "src", "main.tsx"), "utf8");
    expect(html).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('name="apple-mobile-web-app-capable"');
    expect(entry).toContain('navigator.serviceWorker.register("./sw.js")');
  });
});
