// de messages for the stock fundamentals block. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys.
export default {
  title: "Fundamentaldaten",
  marketCap: "Marktkapitalisierung",
  trailingPe: "KGV (TTM)",
  epsTtm: "Gewinn je Aktie (TTM)",
  dividendYield: "Dividendenrendite",
  range52Week: "52-Wochen-Spanne",
  nextEarnings: "Nächste Quartalszahlen",
  loading: "Lädt…",
  unavailable: "Fundamentaldaten nicht verfügbar.",
  sourceNote: "Quelle: Yahoo Finance · {time}",
  back: "Zurück zur Watchlist",
  scoreTeaser: "Score {index}",
  insiderTitle: "Insider-Transaktionen",
  insiderBuy: "Kauf",
  insiderSell: "Verkauf",
  insiderOther: "Sonstige",
  insiderNet: "Letzte 6 Monate: {buys} Käufe · {sells} Verkäufe · netto {shares} Aktien",
  insiderNone: "Keine Insider-Daten gemeldet.",
  holdersTitle: "Institutionelle Halter",
  holdersNote:
    "Quartalsweise Meldedaten (13F), Stand {date}. Positionen werden mit Verzögerung gemeldet, nicht live verfolgt; Änderungen jeweils gegenüber der Vormeldung des Halters.",
  holdersSummary: "{pct} von {count} Institutionen gehalten",
  holdersNone: "Keine Daten zu institutionellen Haltern gemeldet.",
  sharesUnit: "Aktien",
}
