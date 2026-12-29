// de messages for the paper trading area. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys.
export default {
  title: "Trading",
  subtitle: "Strategien laufen serverseitig, auf geschlossenen Kerzen",
  closeTooltip: "Trading schließen",
  mode: {
    paper: "Paper",
    live: "Live",
    liveNote: "Live-Trading ist eine spätere Phase. Hier kann keine echte Order platziert werden.",
  },
  guest: {
    ariaLabel: "Paper-Trading braucht ein Konto",
    heading: "Paper-Trading braucht ein kostenloses Konto",
    body: "Eine Paper-Instanz führt deine Strategie rund um die Uhr auf dem Server aus und kann deshalb nicht in diesem Browser leben wie deine Charts und Layouts. Das kostenlose Konto ist der Ort, an dem der Server sie aufbewahrt.",
    createAccount: "Kostenloses Konto erstellen",
    logIn: "Anmelden",
  },
  service: {
    running: "Läuft auf dem Server",
    since: "seit",
    instances: "Instanzen",
    active: "aktiv",
  },
  summary: {
    ariaLabel: "Alle Paper-Instanzen",
    heading: "Alle Instanzen",
    equity: "Equity",
    pnl: "P&L",
  },
  create: {
    ariaLabel: "Paper-Instanz erstellen",
    heading: "Neue Paper-Instanz",
    note: "Die Strategie läuft auf dem Server ab der ersten Kerze, die nach ihrem Start schließt. Ihre frühere Historie wird nicht gebucht: Die Aufzeichnung startet leer, mit dem Kapital unten.",
    script: "Gespeicherte Strategie",
    noScripts:
      "Noch keine gespeicherten Strategien. Speichere zuerst eine Strategie im Pine-Editor.",
    symbol: "Symbol",
    source: "Datenquelle",
    timeframe: "Timeframe",
    capital: "Kapital",
    commission: "Kommission %",
    slippage: "Slippage (Ticks)",
    submit: "Erstellen und starten",
  },
  card: {
    equity: "Equity",
    pnl: "P&L",
    trades: "Trades",
    noPosition: "Keine offene Position",
    long: "Long",
    short: "Short",
    fundingUncovered: "Funding-Daten für einen Teil dieser Aufzeichnung unvollständig",
    start: "Starten",
    pause: "Pausieren",
    resume: "Fortsetzen",
    stop: "Stoppen",
    remove: "Löschen",
    stopConfirm:
      "Diese Instanz endgültig stoppen? Ihre Aufzeichnung bleibt lesbar, bis du sie löschst.",
  },
  state: {
    running: "Läuft",
    paused: "Pausiert",
    stopped: "Gestoppt",
    error: "Fehler",
  },
  empty: {
    heading: "Noch keine Paper-Instanzen",
    body: "Erstelle oben eine, und ihre Fills, ihr Funding und ihre Equity erscheinen hier, sobald Kerzen schließen.",
  },
  disclosure: {
    fills:
      "Fills erfolgen zur Eröffnung der nächsten Kerze nach einem Signal, zu echten Marktpreisen, abzüglich der an der Instanz eingestellten Kommission und Slippage.",
    funding:
      "Funding wird pro Settlement zum echten Satz der Datenquelle der Instanz gebucht. Wo der Satz eines Settlements nicht abrufbar ist, steht das in der Aufzeichnung, statt einer Null.",
    nature:
      "Paper-Trading ist eine Simulation auf Live-Preisen. Eine Paper-Aufzeichnung zeigt, was diese Engine unter diesen Regeln gebucht hätte; sie ist kein Versprechen für ein Live-Ergebnis.",
  },
}
