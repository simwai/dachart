// Standalone DataSource for the TypeORM CLI
// (typeorm -d src/server/db/data-source.ts migration:run / migration:show).
// The server itself builds its handle in main.ts via createDatabase; this
// module exists so the CLI loads the exact same configuration.

import type { Database } from "./client.js"
import { createDatabase } from "./client.js"

const dataSource: Database = createDatabase(process.env["DACHART_DB_URL"] ?? "file:data/dachart.db")

export default dataSource
