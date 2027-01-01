// es messages for the stock fundamentals block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires every locale to carry
// identical keys.
export default {
  title: 'Fundamentales',
  marketCap: 'Capitalización bursátil',
  trailingPe: 'PER (TTM)',
  epsTtm: 'BPA (TTM)',
  dividendYield: 'Rentabilidad por dividendo',
  range52Week: 'Rango de 52 semanas',
  nextEarnings: 'Próximos resultados',
  loading: 'Cargando…',
  unavailable: 'Fundamentales no disponibles.',
  sourceNote: 'Fuente: Yahoo Finance · {time}',
  back: 'Volver a la lista de seguimiento',
  scoreTeaser: 'Puntuación {index}',
  insiderTitle: 'Transacciones de insiders',
  insiderBuy: 'Compra',
  insiderSell: 'Venta',
  insiderOther: 'Otro',
  insiderNet: 'Últimos 6 meses: {buys} compras · {sells} ventas · neto {shares} acciones',
  insiderNone: 'No se han comunicado datos de insiders.',
  holdersTitle: 'Accionistas institucionales',
  holdersNote:
    'Datos de declaraciones trimestrales (13F), a fecha de {date}. Las posiciones se comunican con retraso, no se siguen en directo; los cambios son frente a la declaración anterior de cada titular.',
  holdersSummary: '{pct} en manos de {count} instituciones',
  holdersNone: 'No se han comunicado datos institucionales.',
  sharesUnit: 'acciones',
}
