import { defineConfig } from "drizzle-kit";

// Migrations are forward-only and never edited after being applied
// (STACK-database). The database file itself is local state, not source.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env["DACHART_DB_URL"] ?? "file:data/dachart.db",
  },
});
