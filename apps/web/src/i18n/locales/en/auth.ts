// en messages for the auth area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  login: {
    signInSubtitle: 'Sign in to your workspace.',
    registerSubtitle: 'Create your account.',
    forgotSubtitle: 'Reset your password.',
    guestWorkNote:
      'Your work so far is saved in this browser and stays there either way. An account also stores it on the server, so your workspace is on your other devices too -- and the work you have already done here moves into your account when you register.',
    resetRequested:
      'If an account exists for this email, a reset link is on its way. The link works for one hour and can be used once.',
    backToSignIn: 'Back to sign in',
    email: 'Email',
    password: 'Password',
    signIn: 'Sign in',
    register: 'Register',
    sendResetLink: 'Send reset link',
    forgotPassword: 'Forgot your password?',
    noAccountRegister: 'No account yet? Register',
    alreadyRegisteredSignIn: 'Already registered? Sign in',
    continueWithoutAccount: 'Continue without an account',
  },
  reset: {
    title: 'Choose a new password.',
    doneMessage:
      'Your password is set. Every earlier session was signed out; sign in with the new password.',
    newPassword: 'New password',
    repeatPassword: 'Repeat the new password',
    mismatch: 'The two passwords do not match.',
    setPassword: 'Set new password',
  },
}
