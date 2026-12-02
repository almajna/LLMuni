import { resolve } from "node:path";
import { defineConfig } from "vite";
import { renderPaper } from "./paper/paper.mjs";
import { writeFigureOne } from "./scripts/figure-one";

export default defineConfig(({ command }) => ({
  base: "/",
  plugins: [
    {
      name: "prerender-benchmark-paper",
      buildStart() {
        writeFigureOne(resolve("public"));
      },
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html.includes("@@METADATA@@")
            ? renderPaper(html, command === "serve")
            : html;
        },
      },
    },
  ],
  build: {
    target: "es2022",
    rollupOptions: {
      input: { paper: resolve("index.html"), missing: resolve("404.html") },
      output: {
        manualChunks(id) {
          if (id.endsWith("/three.core.js")) return "three-core";
        },
      },
    },
  },
}));
