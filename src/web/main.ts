import { createPinia } from "pinia"
import { createApp } from "vue"

import App from "./app.vue"
import { useAuthStore } from "./stores/auth-store"
import "./styles.css"

const pinia = createPinia()
const app = createApp(App).use(pinia)

// The silent refresh decides which screen mounts first: awaiting it here
// keeps a returning user from flashing the login form on every reload.
await useAuthStore(pinia).restoreSession()

app.mount("#app")
