import { createPinia } from "pinia";
import { createApp } from "vue";

import App from "./app.vue";
import "./styles.css";

createApp(App).use(createPinia()).mount("#app");
