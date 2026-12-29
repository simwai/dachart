// de messages for the tools area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  drawing: {
    toolbar: "Zeichenwerkzeuge",
    undo: "Rückgängig (Ctrl+Z)",
    redo: "Wiederholen (Ctrl+Shift+Z)",
    cursor: "Cursor (Zeichnungen auswählen und verschieben)",
    trendline: "Trendlinie",
    ray: "Strahl",
    fib: "Fib-Retracement",
    longPosition: "Long-Position",
    shortPosition: "Short-Position",
    brush: "Pinsel (freihändiger Strich)",
    eraser: "Radierer (zum Löschen über Zeichnungen wischen)",
    magnet: "Magnet (Anker rasten an Kerzen-OHLC ein)",
    deleteSelected: "Ausgewählte Zeichnung löschen",
    confirm: "Bestätigen",
    removeAll: "Alle Zeichnungen entfernen",
    removeAllConfirm: "Erneut tippen, um alle Zeichnungen zu entfernen",
  },
  replay: {
    aria: "Bar-Replay",
    barsLeft: "{count} Kerze übrig | {count} Kerzen übrig",
    pickHint: "Klicke auf eine Kerze, um das Replay zu starten",
    pickHintSymbol: "Klicke auf eine Kerze im {symbol}-Chart, um das Replay zu starten",
    previousBar: "Vorherige Kerze",
    nextBar: "Nächste Kerze",
    play: "Abspielen",
    pause: "Pause",
    speed: "Replay-Geschwindigkeit",
    exit: "Replay beenden",
  },
}
