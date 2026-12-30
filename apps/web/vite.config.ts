import { fileURLToPath } from "node:url"

import tailwindcss from "@tailwindcss/vite"
import vue from "@vitejs/plugin-vue"
import { defineConfig } from "vite"

// The web app is served by Vite in development; /api is proxied to the
// DaChart API server (HTTP + WebSocket) so the browser sees one origin.
//
// The workspace root keeps the environment files and the built web
// bundle (dist/), so both are anchored there instead of in this package.
// @dachart/shared resolves to the package sources: the bundle always
// builds from the current shared code, while Node resolves the same
// specifier through the package's built dist/ at runtime.
export default defineConfig({
  envDir: "../../",
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
  },
  resolve: {
    alias: [
      {
        find: /^@dachart\/shared\/(.+)\.js$/,
        replacement: fileURLToPath(new URL("../../packages/shared/src/$1.ts", import.meta.url)),
      },
    ],
  },
  plugins: [vue(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        ws: true,
      },
    },
  },
})
