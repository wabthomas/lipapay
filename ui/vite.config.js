import {defineConfig} from "vite";
// Two separate builds: the customer app and the administrator/merchant/agent portal.
export default defineConfig(({mode}) => {
  const name = mode === "admin" ? "admin" : "app";
  return {
    oxc: {jsx: {runtime: "automatic"}},
    base: "./",
    publicDir: name === "app" ? "public" : false,
    build: {outDir: "../web", emptyOutDir: name !== "admin", assetsInlineLimit: 200000,
      rollupOptions: {input: name === "app" ? "index.html" : `${name}.html`, onwarn: (w, warn) => w.code === "MODULE_LEVEL_DIRECTIVE" || warn(w),
        output: {entryFileNames: `assets/${name}.js`, assetFileNames: `assets/${name}[extname]`}}}
  };
});
