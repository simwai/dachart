// en messages for the tools area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  drawing: {
    toolbar: "Drawing tools",
    undo: "Undo (Ctrl+Z)",
    redo: "Redo (Ctrl+Shift+Z)",
    cursor: "Cursor (select and drag drawings)",
    trendline: "Trendline",
    ray: "Ray",
    fib: "Fib retracement",
    longPosition: "Long position",
    shortPosition: "Short position",
    brush: "Brush (freehand stroke)",
    eraser: "Eraser (wipe across drawings to delete them)",
    magnet: "Magnet (snap anchors to candle OHLC)",
    deleteSelected: "Delete selected drawing",
    confirm: "Confirm",
    removeAll: "Remove all drawings",
    removeAllConfirm: "Tap again to remove all drawings",
  },
  replay: {
    aria: "Bar replay",
    barsLeft: "{count} bar left | {count} bars left",
    pickHint: "Click a bar to start the replay",
    pickHintSymbol: "Click a bar on the {symbol} chart to start the replay",
    previousBar: "Previous bar",
    nextBar: "Next bar",
    play: "Play",
    pause: "Pause",
    speed: "Replay speed",
    exit: "Exit replay",
  },
}
