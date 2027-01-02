import { type Result } from 'super-result'
import { type CcxtCatalogue } from './ccxt-catalogue.interface.js'

export type CatalogueLoader = (exchangeId: string) => Promise<Result<CcxtCatalogue, Error>>
