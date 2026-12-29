// de messages for the alerts area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  title: "Alerts",
  subtitle: "Laufen auf dem Server, geprüft nur auf geschlossenen Kerzen",
  closeTooltip: "Alerts schließen",
  guest: {
    ariaLabel: "Alerts brauchen ein Konto",
    heading: "Alerts brauchen ein kostenloses Konto",
    body: "Der Server prüft deinen Alert jede Minute, auch wenn DaChart zu ist. Darum kann er nicht wie deine Charts und Layouts nur in diesem Browser liegen: Er gehört auf den Server, und dafür brauchst du ein kostenloses Konto.",
    scriptNote:
      "Das gilt auch für Skript-Alerts: Der Server führt deine gespeicherten Pine-Skripte aus. Auch das geht nur mit Konto, nicht als Gast.",
    createAccount: "Kostenloses Konto erstellen",
    logIn: "Anmelden",
  },
  create: {
    ariaLabel: "Preis-Alert erstellen",
    heading: "Neuer Alert",
    note: "Der Server prüft jede Minute, und zwar nur gegen geschlossene Kerzen. Jeder Alert löst genau einmal aus: Danach schaltet er sich ab, und die Auslösung steht unten im Verlauf.",
    symbol: "Symbol",
    timeframe: "Timeframe",
    condition: "Bedingung",
    level: "Preislevel",
    levelAriaLabel: "Preislevel",
    submit: "Alert erstellen",
  },
  condition: {
    crossesAbove: "Kreuzt über",
    crossesBelow: "Kreuzt unter",
    crossesAboveInline: "kreuzt über",
    crossesBelowInline: "kreuzt unter",
  },
  state: {
    active: "Aktiv",
    triggered: "Ausgelöst",
    paused: "Pausiert",
  },
  list: {
    ariaLabel: "Deine Preis-Alerts",
    heading: "Deine Alerts",
    refreshTooltip: "Alerts aktualisieren",
    empty:
      "Noch keine Alerts. Leg oben einen an, dann passt der Server für dich auf, auch wenn DaChart geschlossen ist.",
    created: "erstellt {date}",
    triggered: "ausgelöst {date}",
    noTriggers: "Noch nie ausgelöst.",
    triggeredAtPrefix: "Ausgelöst {date} bei",
  },
  actions: {
    pause: "Pausieren",
    resume: "Fortsetzen",
    deleteTooltip: "Alert löschen",
    historyTooltip: "Auslösungen anzeigen",
  },
  script: {
    createAriaLabel: "Skript-Alert erstellen",
    heading: "Skript-Alert",
    note: "Der Server führt dein gespeichertes Skript jede Minute aus, nur über geschlossene Kerzen. Immer wenn die gewählte alertcondition() auf der letzten geschlossenen Kerze feuert, steht eine Auslösung im Verlauf. Skript-Alerts laufen nach dem Auslösen weiter, und höchstens {max} dürfen gleichzeitig aktiv sein.",
    script: "Skript",
    noScripts:
      "Du hast noch keine gespeicherten Skripte. Speichere zuerst eins im Pine-Editor; es braucht eine alertcondition(), sonst gibt es kein Signal für den Alert.",
    symbol: "Symbol",
    timeframe: "Timeframe",
    condition: "Alert-Bedingung",
    loadConditions: "Alert-Bedingungen laden",
    noConditions:
      "Dieses Skript hat keine alertcondition(), also kein Signal, auf das ein Alert reagieren könnte.",
    submit: "Skript-Alert erstellen",
    listAriaLabel: "Deine Skript-Alerts",
    listHeading: "Deine Skript-Alerts",
    empty: "Noch keine Skript-Alerts.",
    activeCount: "{active} von {max} aktiv",
    lastTriggered: "zuletzt ausgelöst {date}",
    triggerMeta: "Kerze {date} · Schluss {price}",
  },
}
