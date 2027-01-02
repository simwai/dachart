// de messages for the data sources area. Keys are camelCase; the
// parity test (tests/i18n.test.ts) requires both locales to carry
// identical keys.
export default {
  ariaLabel: 'Datenquellen',
  title: 'Datenquellen',
  intro:
    'Manche Quellen sind pro Konto lizenziert, deshalb verbinden Sie Ihren eigenen Zugang statt eines gemeinsamen Feeds. Ihr Token wird verschlüsselt gespeichert, nach dem Speichern nie wieder angezeigt und nur für diese Quelle verwendet.',
  connected: 'Verbunden',
  notConnected: 'Nicht verbunden',
  connectedAs: 'Token {hint}',
  environmentLabel: 'Umgebung',
  tokenLabel: 'Persönliches Zugriffs-Token',
  tokenPlaceholder: 'Token einfügen',
  save: 'Speichern',
  test: 'Verbindung testen',
  disconnect: 'Trennen',
  saved: 'Gespeichert.',
  disconnected: 'Getrennt.',
  oandaNote:
    'OANDA: Erstellen Sie ein kostenloses Practice-Konto bei OANDA und erzeugen Sie dann im OANDA Hub unter „Manage API Access" ein persönliches Zugriffs-Token. Die Chartdaten für OANDA folgen, sobald der Feed aktiviert ist; das Verbinden zeigt schon jetzt, ob Ihr Token funktioniert.',
}
