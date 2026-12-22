import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const pitotTarget = process.env.PITOT_DEV_TARGET ?? "http://127.0.0.1:7520";
const apiProxy = {
  "/api": { target: pitotTarget, changeOrigin: false },
  "/mcp": { target: pitotTarget, changeOrigin: false },
  "/oauth": { target: pitotTarget, changeOrigin: false },
  "/.well-known": { target: pitotTarget, changeOrigin: false },
};

export default defineConfig({
  base: "/console/",
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    proxy: apiProxy,
  },
  build: {
    outDir: "dist",
    target: "es2022",
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 50,
            },
            {
              name: "tanstack",
              test: /node_modules[\\/]@tanstack[\\/]/,
              priority: 40,
            },
            {
              name: "i18n",
              test: /node_modules[\\/](i18next|react-i18next)[\\/]/,
              priority: 30,
            },
            {
              name: "ag-ui",
              test: /node_modules[\\/]@ag-ui[\\/]/,
              priority: 20,
            },
            {
              name: "markdown",
              test: /node_modules[\\/](react-markdown|remark-.*|unified|micromark.*|mdast-.*|hast-.*|vfile.*|unist-.*|property-information|comma-separated-tokens|space-separated-tokens|decode-named-character-reference|character-entities.*|devlop|ccount|escape-string-regexp|markdown-table|longest-streak|zwitch|trim-lines|bail|trough|is-plain-obj|html-url-attributes|estree-util-.*|style-to-js|style-to-object|inline-style-parser)[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
