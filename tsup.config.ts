import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "tsup";

const REACT_OUTPUTS = [
  "dist/react/use-network-status.js",
  "dist/react/use-network-status.cjs",
];

export default defineConfig({
  entry: {
    index: "src/index.ts",
    "react/use-network-status": "src/react/use-network-status.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  external: ["react"],
  treeshake: true,
  sourcemap: true,
  splitting: false,
  async onSuccess() {
    for (const relPath of REACT_OUTPUTS) {
      const fullPath = resolve(process.cwd(), relPath);
      const content = readFileSync(fullPath, "utf8");
      if (!content.startsWith('"use client";')) {
        writeFileSync(fullPath, `"use client";\n${content}`, "utf8");
      }
    }
  },
});
