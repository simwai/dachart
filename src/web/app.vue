<script setup lang="ts">
import { useAuthStore } from "./stores/auth-store";
import ChartView from "./views/chart-view.vue";
import LoginView from "./views/login-view.vue";

const auth = useAuthStore();
</script>

<template>
  <ChartView v-if="auth.isAuthenticated" />
  <LoginView v-else />
</template>
