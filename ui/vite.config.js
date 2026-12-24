import {defineConfig} from "vite";
// Three separate builds: the customer app, the administrator page, and the one-file offline demo.
export default defineConfig(({mode}) => {
  const name = mode === "admin" ? "admin" : mode === "demo" ? "demo" : "app";
  return {
    oxc: {jsx: {runtime: "automatic"}},
    base: "./",
    publicDir: name === "app" ? "public" : false,
    build: {outDir: name === "demo" ? "demo-build" : "../web", emptyOutDir: name !== "admin", assetsInlineLimit: 200000,
      rollupOptions: {input: name === "app" ? "index.html" : `${name}.html`, onwarn: (w, warn) => w.code === "MODULE_LEVEL_DIRECTIVE" || warn(w),
        output: {entryFileNames: `assets/${name}.js`, assetFileNames: `assets/${name}[extname]`}}}
  };
});
