<script setup lang="ts">
import { shareTokenFromPath } from './api/share-client'
import { useAuthStore } from './stores/auth-store'
import ChartView from './views/chart-view.vue'
import LoginView from './views/login-view.vue'
import ResetPasswordView from './views/reset-password-view.vue'
import ShareView from './views/share-view.vue'

const auth = useAuthStore()

// A share path is a public surface, not a screen of the app: it wins
// over the session check so a logged-out visitor (and a logged-in one
// opening someone else's link) lands on the shared chart directly.
const shareToken = shareTokenFromPath(window.location.pathname)

// The reset link lands here from the mail: like a share path it is a
// standalone surface, reached with a token instead of a session.
const isResetPath = window.location.pathname === '/reset-password'
</script>

<template>
  <ResetPasswordView v-if="isResetPath" />
  <ShareView v-else-if="shareToken" :token="shareToken" />
  <!-- The workspace is the default surface, signed in or not: a
       guest works locally in the browser, and the auth screen only
       replaces it when the guest asks for an account. -->
  <ChartView v-else-if="auth.isAuthenticated || !auth.authScreenRequested" />
  <LoginView v-else />
</template>
