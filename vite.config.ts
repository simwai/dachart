import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// The web app is served by Vite in development; /api is proxied to the
// DaChart API server (HTTP + WebSocket) so the browser sees one origin.
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:8787",
        ws: true,
      },
    },
  },
});
