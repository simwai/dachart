// de messages for the feedback area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  dialog: {
    ariaLabel: 'Feedback senden',
    title: 'Feedback senden',
    closeTooltip: 'Feedback schließen',
    thanks:
      'Danke, dein Feedback ist da. Wir lesen alles, auch wenn wir nicht auf jede Nachricht antworten können.',
    close: 'Schließen',
    kind: 'Art',
    categoryBug: 'Fehler',
    categoryIdea: 'Idee',
    categoryOther: 'Sonstiges',
    message: 'Nachricht',
    messagePlaceholder: 'Was ist passiert, oder was wünschst du dir?',
    emailOptional: 'E-Mail (optional, wenn du eine Antwort willst)',
    send: 'Feedback senden',
  },
  inbox: {
    title: 'Feedback',
    newestFirst: 'Neueste zuerst',
    closeTooltip: 'Feedback schließen',
    empty: 'Noch kein Feedback.',
    noEmail: 'Keine E-Mail angegeben',
    loadOlder: 'Älteres Feedback laden',
    signInRequired: 'Melde dich an, um das Feedback zu lesen.',
  },
}
