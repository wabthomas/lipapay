import {defineConfig} from "vite";
export default defineConfig({
  oxc: {jsx: {runtime: "automatic"}},
  base: "./",
  build: {outDir: "../web", emptyOutDir: true, assetsInlineLimit: 200000,
    rollupOptions: {onwarn: (w, warn) => w.code === "MODULE_LEVEL_DIRECTIVE" || warn(w), output: {entryFileNames: "assets/app.js", assetFileNames: "assets/app[extname]"}}}
});
