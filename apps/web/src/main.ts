import { createPinia } from 'pinia'
import { createApp } from 'vue'

import { ANALYTICS_EVENT, initAnalytics, trackAnalyticsEvent } from './analytics'
import App from './app.vue'
import { i18n } from './i18n'
import { registerServiceWorker } from './register-service-worker'
import { useAuthStore } from './stores/auth-store'
import './styles.css'

const pinia = createPinia()
const app = createApp(App).use(pinia).use(i18n)

// The silent refresh decides which screen mounts first: awaiting it here
// keeps a returning user from flashing the login form on every reload.
const auth = useAuthStore(pinia)
await auth.restoreSession()

// The recorder loads only after the session is known: a restored
// operator session raises the analytics exclusion in restoreSession,
// and initAnalytics then leaves the recorder unloaded for him.
initAnalytics()

// One event per app load, split only by whether the load lands in a
// guest workspace or a signed-in account: the split is what tells a
// launch wave's guests apart from returning users.
trackAnalyticsEvent(ANALYTICS_EVENT.appOpened, {
  mode: auth.isAuthenticated ? 'account' : 'guest',
})

app.mount('#app')

void registerServiceWorker()
