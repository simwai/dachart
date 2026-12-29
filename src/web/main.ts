import { createPinia } from "pinia"
import { createApp } from "vue"

import App from "./app.vue"
import { i18n } from "./i18n"
import { registerServiceWorker } from "./register-service-worker"
import { useAuthStore } from "./stores/auth-store"
import "./styles.css"

const pinia = createPinia()
const app = createApp(App).use(pinia).use(i18n)

// The silent refresh decides which screen mounts first: awaiting it here
// keeps a returning user from flashing the login form on every reload.
await useAuthStore(pinia).restoreSession()

app.mount("#app")

void registerServiceWorker()
