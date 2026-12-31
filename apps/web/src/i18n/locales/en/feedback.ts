// en messages for the feedback area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  dialog: {
    ariaLabel: 'Send feedback',
    title: 'Send feedback',
    closeTooltip: 'Close feedback',
    thanks:
      'Thanks, your feedback is with us. We read everything, even when we cannot reply to each note.',
    close: 'Close',
    kind: 'Kind',
    categoryBug: 'Bug',
    categoryIdea: 'Idea',
    categoryOther: 'Other',
    message: 'Message',
    messagePlaceholder: 'What happened, or what would you like to see?',
    emailOptional: 'Email (optional, if you want an answer)',
    send: 'Send feedback',
  },
  inbox: {
    title: 'Feedback inbox',
    newestFirst: 'Newest first',
    closeTooltip: 'Close feedback inbox',
    empty: 'No feedback yet.',
    noEmail: 'No email given',
    loadOlder: 'Load older feedback',
    signInRequired: 'Sign in to read the feedback inbox.',
  },
}
