import { mergeConfig } from "vite"
import baseConfig from "./vite.config.ts"

// Tunnel hosts are random pinggy subdomains, so the dev server must not
// reject unknown Host headers while Simon tests from his phone.
export default mergeConfig(baseConfig, {
  server: { allowedHosts: true },
})
