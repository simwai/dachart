// The TypeORM CLI loads this module; it exists so the CLI runs against the
// exact same configuration the server builds in client.ts.
import { type Database } from './database.type.js'
import { createDatabase } from './client.js'

const dataSource: Database = createDatabase(process.env['DACHART_DB_URL'] ?? 'file:data/dachart.db')

export default dataSource
