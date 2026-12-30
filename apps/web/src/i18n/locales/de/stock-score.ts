// de messages for the stock score block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys. The check sentences print the metric next to its
// threshold (the TraderFox pattern); the {value} and {reference}
// placeholders are the engine's numbers, formatted by the view model.
export default {
  title: "Aktien-Score",
  loading: "Lädt…",
  unavailable: "Score nicht verfügbar.",
  aggregate: "Score {passed}/{run} · Index {index}",
  snowflakeLabel: "Snowflake-Diagramm",
  snowflakeNoDividend: "keine Dividende",
  dimensions: {
    valuation: "Bewertung",
    growth: "Wachstum",
    health: "Finanzielle Gesundheit",
    profitability: "Profitabilität",
    dividend: "Dividende",
  },
  noDividend:
    "Keine Dividende — das Unternehmen schüttet keine aus. Eine Ausschüttungspolitik ist kein Qualitätsmangel, daher bleibt diese Dimension aus der Gesamtsumme.",
  noData: "Keine Daten",
  financialSectorNote:
    "Für Finanzwerte sind diese Verschuldungs-Checks in dieser Form nur eingeschränkt aussagekräftig.",
  roeDistortedNote: "ROE durch Aktienrückkäufe verzerrt.",
  valuationNote:
    "Absolute Schwellen: Ohne Branchenvergleich begünstigen sie günstig bewertete Branchen (z. B. Banken, Auto) gegenüber substanzarmen Wachstumsunternehmen.",
  checks: {
    peTrailing: "KGV (TTM) {value} — unter 20",
    peForward: "KGV (erwartet) {value} — unter 20",
    peg: "PEG {value} — zwischen 0 und 1",
    priceToSales: "Kurs/Umsatz {value} — unter 3",
    evEbitda: "EV/EBITDA {value} — unter 12",
    priceToBook: "Kurs/Buchwert {value} — unter 3",
    revenueGrowthPositive: "Umsatzwachstum {value} — über 0 %",
    revenueGrowthStrong: "Umsatzwachstum {value} — über 10 %",
    earningsGrowthPositive: "Gewinnwachstum {value} — über 0 %",
    earningsGrowthStrong: "Gewinnwachstum {value} — über 10 %",
    forwardEpsGrowth: "Erwartetes EPS {value} gegenüber EPS (TTM) {reference}",
    growthConsistent: "Umsatz {reference} und Gewinn {value} — gleiche Richtung",
    debtToEquityLow: "Schulden/Eigenkapital {value} — unter 1,0",
    debtToEquityModerate: "Schulden/Eigenkapital {value} — unter 2,0",
    currentRatio: "Current Ratio {value} — mindestens 1,0",
    quickRatio: "Quick Ratio {value} — mindestens 0,8",
    cashCoverage: "Barmittel decken {value} der Schulden — mindestens 25 %",
    fcfPositive: "Freier Cashflow {value} — positiv",
    roeTen: "Eigenkapitalrendite {value} — über 10 %",
    roeTwenty: "Eigenkapitalrendite {value} — über 20 %",
    roa: "Gesamtkapitalrendite {value} — über 5 %",
    operatingMargin: "Operative Marge {value} — über 10 %",
    netMargin: "Nettomarge {value} — über 10 %",
    fcfMargin: "FCF-Marge {value} — über 10 %",
    yieldOne: "Dividendenrendite {value} — mindestens 1 %",
    yieldThree: "Dividendenrendite {value} — mindestens 3 %",
    payoutSixty: "Ausschüttungsquote {value} — höchstens 60 %",
    payoutEightyFive: "Ausschüttungsquote {value} — höchstens 85 %",
    payoutFcfCovered: "Dividenden {value} gegenüber freiem Cashflow {reference}",
    sustainableYield: "Rendite {value} bei Ausschüttungsquote {reference}",
  },
  analystTitle: "Analysten",
  analystGated: "Zu wenige Analystenmeinungen ({count})",
  analystOpinions: "{count} Meinungen",
  analystLabels: {
    strongBuy: "Starker Kauf",
    buy: "Kauf",
    hold: "Halten",
    underperform: "Schwächer",
    sell: "Verkauf",
  },
  analystCounts:
    "{strongBuy} Starker Kauf · {buy} Kauf · {hold} Halten · {sell} Verkauf · {strongSell} Starker Verkauf",
  analystTarget: "Mittleres Kursziel {target} ({upside})",
  analystCaveat: "Konsens ist meist schon im Kurs enthalten.",
  modelTitle: "Modellwert (DCF, vereinfacht)",
  modelLine: "Modellwert {value} {currency} je Aktie",
  modelAbove: "Kurs liegt {pct} über dem Modellwert",
  modelBelow: "Kurs liegt {pct} unter dem Modellwert",
  modelAssumptions:
    "Annahmen: FCF je Aktie {fcf}, Wachstum {growth} (gedeckelt), {years} Jahre, Abzinsung {discount}, Endwachstum {terminal}.",
  modelNegativeFcf: "Negativer freier Cashflow — kein Modellwert.",
  disclaimer:
    "Orientierung, keine Anlageberatung. Dieser Score fasst öffentlich verfügbare Kennzahlen (Quelle: Yahoo Finance, Stand siehe unten) nach festen, einsehbaren Regeln zusammen. Er ist keine Kauf- oder Verkaufsempfehlung und kein Erfolgsversprechen. Kurse können fallen, und Kennzahlen der Vergangenheit sagen nichts über die Zukunft.",
  sourceNote: "Quelle: Yahoo Finance · {time}",
}
