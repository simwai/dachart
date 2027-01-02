import 'reflect-metadata'

import { DataSource } from 'typeorm'

import { PaperEquityEntity } from './paper-equity-entity.js'
import { PaperEventEntity } from './paper-event-entity.js'
import { PaperFundingEntity } from './paper-funding-entity.js'
import { PaperInstanceEntity } from './paper-instance-entity.js'
import { PaperOrderEntity } from './paper-order-entity.js'
import { PaperTradeEntity } from './paper-trade-entity.js'
import { PaperInitial1798848000000 } from './migrations/1798848000000-PaperInitial.js'
import { PaperOrders1798934400000 } from './migrations/1798934400000-PaperOrders.js'
import { type PaperDatabase } from './paper-database.type.js'

const ENTITIES = [
  PaperInstanceEntity,
  PaperTradeEntity,
  PaperFundingEntity,
  PaperEquityEntity,
  PaperEventEntity,
  PaperOrderEntity,
]

const MIGRATIONS = [PaperInitial1798848000000, PaperOrders1798934400000]

export function createPaperDatabase(dbUrl: string): PaperDatabase {
  return new DataSource({
    type: 'better-sqlite3',
    database: dbUrl.startsWith('file:') ? dbUrl.slice('file:'.length) : dbUrl,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsRun: true,
    synchronize: false,
  })
}

export async function migratePaperDatabase(db: PaperDatabase): Promise<void> {
  if (!db.isInitialized) {
    await db.initialize()
  }
}
