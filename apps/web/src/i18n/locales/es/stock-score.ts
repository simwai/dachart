// es messages for the stock score block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires every locale to carry
// identical keys. The check sentences print the metric next to its
// threshold (the TraderFox pattern); the {value} and {reference}
// placeholders are the engine's numbers, formatted by the view model.
export default {
  title: 'Puntuación de la acción',
  loading: 'Cargando…',
  unavailable: 'Puntuación no disponible.',
  aggregate: 'Puntuación {passed}/{run} · Índice {index}',
  snowflakeLabel: 'Diagrama Snowflake',
  snowflakeNoDividend: 'sin dividendo',
  dimensions: {
    valuation: 'Valoración',
    growth: 'Crecimiento',
    health: 'Salud financiera',
    profitability: 'Rentabilidad',
    dividend: 'Dividendo',
  },
  noDividend:
    'Sin dividendo: la empresa no paga ninguno. Una política de reparto no es un defecto de calidad, así que esta dimensión queda fuera del total.',
  noData: 'Sin datos',
  financialSectorNote:
    'Para las acciones financieras, estas comprobaciones de apalancamiento solo sirven de forma limitada en esta forma.',
  roeDistortedNote: 'ROE distorsionado por recompras de acciones.',
  valuationNote:
    'Umbrales absolutos: sin una comparación con pares favorecen a los sectores que parecen baratos (p. ej., bancos, automóviles) frente a los compounders ligeros en activos.',
  checks: {
    peTrailing: 'PER (TTM) {value} — por debajo de 20',
    peForward: 'PER anticipado {value} — por debajo de 20',
    peg: 'PEG {value} — entre 0 y 1',
    priceToSales: 'Precio/ventas {value} — por debajo de 3',
    evEbitda: 'EV/EBITDA {value} — por debajo de 12',
    priceToBook: 'Precio/valor en libros {value} — por debajo de 3',
    revenueGrowthPositive: 'Crecimiento de ingresos {value} — por encima del 0%',
    revenueGrowthStrong: 'Crecimiento de ingresos {value} — por encima del 10%',
    earningsGrowthPositive: 'Crecimiento de beneficios {value} — por encima del 0%',
    earningsGrowthStrong: 'Crecimiento de beneficios {value} — por encima del 10%',
    forwardEpsGrowth: 'BPA anticipado {value} frente a BPA (TTM) {reference}',
    growthConsistent: 'Ingresos {reference} y beneficios {value} — misma dirección',
    debtToEquityLow: 'Deuda/capital {value} — por debajo de 1,0',
    debtToEquityModerate: 'Deuda/capital {value} — por debajo de 2,0',
    currentRatio: 'Ratio corriente {value} — al menos 1,0',
    quickRatio: 'Ratio rápido {value} — al menos 0,8',
    cashCoverage: 'El efectivo cubre el {value} de la deuda — al menos 25%',
    fcfPositive: 'Flujo de caja libre {value} — positivo',
    roeTen: 'Retorno sobre el capital {value} — por encima del 10%',
    roeTwenty: 'Retorno sobre el capital {value} — por encima del 20%',
    roa: 'Retorno sobre activos {value} — por encima del 5%',
    operatingMargin: 'Margen operativo {value} — por encima del 10%',
    netMargin: 'Margen neto {value} — por encima del 10%',
    fcfMargin: 'Margen de FCF {value} — por encima del 10%',
    yieldOne: 'Rentabilidad por dividendo {value} — al menos 1%',
    yieldThree: 'Rentabilidad por dividendo {value} — al menos 3%',
    payoutSixty: 'Ratio de reparto {value} — como máximo 60%',
    payoutEightyFive: 'Ratio de reparto {value} — como máximo 85%',
    payoutFcfCovered: 'Dividendos {value} frente a flujo de caja libre {reference}',
    sustainableYield: 'Rentabilidad {value} con un ratio de reparto de {reference}',
  },
  analystTitle: 'Analistas',
  analystGated: 'Muy pocas opiniones de analistas ({count})',
  analystOpinions: '{count} opiniones',
  analystLabels: {
    strongBuy: 'Compra fuerte',
    buy: 'Comprar',
    hold: 'Mantener',
    underperform: 'Infraponderar',
    sell: 'Vender',
  },
  analystCounts:
    '{strongBuy} Compra fuerte · {buy} Comprar · {hold} Mantener · {sell} Vender · {strongSell} Venta fuerte',
  analystTarget: 'Objetivo medio {target} ({upside})',
  analystCaveat: 'El consenso normalmente ya está reflejado en el precio.',
  modelTitle: 'Valor del modelo (DCF simplificado)',
  modelLine: 'Valor del modelo {value} {currency} por acción',
  modelAbove: 'El precio está un {pct} por encima del valor del modelo',
  modelBelow: 'El precio está un {pct} por debajo del valor del modelo',
  modelAssumptions:
    'Supuestos: FCF por acción {fcf}, crecimiento {growth} (con tope), {years} años, tasa de descuento {discount}, crecimiento terminal {terminal}.',
  modelNegativeFcf: 'Flujo de caja libre negativo: sin valor del modelo.',
  disclaimer:
    'Solo como orientación, no es asesoramiento de inversión. Esta puntuación resume ratios públicos (fuente: Yahoo Finance, a fecha de abajo) bajo reglas fijas e inspeccionables. No es una recomendación de compra o venta ni una promesa de éxito. Los precios pueden caer, y los ratios pasados no dicen nada sobre el futuro.',
  sourceNote: 'Fuente: Yahoo Finance · {time}',
}
