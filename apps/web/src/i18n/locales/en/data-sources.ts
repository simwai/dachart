// en messages for the data sources area. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys.
export default {
  ariaLabel: 'Data sources',
  title: 'Data sources',
  intro:
    'Some sources are licensed per account, so you connect your own access instead of a shared feed. Your token is stored encrypted, is never shown again after saving, and is only used for that source.',
  connected: 'Connected',
  notConnected: 'Not connected',
  connectedAs: 'Token {hint}',
  environmentLabel: 'Environment',
  tokenLabel: 'Personal access token',
  tokenPlaceholder: 'Paste your token',
  save: 'Save',
  test: 'Test connection',
  disconnect: 'Disconnect',
  saved: 'Saved.',
  disconnected: 'Disconnected.',
  oandaNote:
    'OANDA: create a free practice account at OANDA, then generate a personal access token in the OANDA Hub under Manage API Access. Chart data for OANDA follows once the feed is enabled; connecting now already proves your token works.',
}
