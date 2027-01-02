// es messages for the auth area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires every locale to carry identical keys.
export default {
  login: {
    signInSubtitle: 'Inicia sesión en tu espacio de trabajo.',
    registerSubtitle: 'Crea tu cuenta.',
    forgotSubtitle: 'Restablece tu contraseña.',
    guestWorkNote:
      'Tu trabajo hasta ahora está guardado en este navegador y se queda ahí en cualquier caso. Una cuenta también lo guarda en el servidor, así que tu espacio de trabajo está en tus demás dispositivos, y el trabajo que ya hiciste aquí pasa a tu cuenta cuando te registras.',
    resetRequested:
      'Si existe una cuenta para este correo, un enlace de restablecimiento va en camino. El enlace funciona durante una hora y solo se puede usar una vez.',
    backToSignIn: 'Volver a iniciar sesión',
    email: 'Correo electrónico',
    password: 'Contraseña',
    signIn: 'Iniciar sesión',
    register: 'Registrarse',
    sendResetLink: 'Enviar enlace de restablecimiento',
    forgotPassword: '¿Olvidaste tu contraseña?',
    noAccountRegister: '¿Aún no tienes cuenta? Regístrate',
    alreadyRegisteredSignIn: '¿Ya estás registrado? Inicia sesión',
    continueWithoutAccount: 'Continuar sin cuenta',
  },
  reset: {
    title: 'Elige una contraseña nueva.',
    doneMessage:
      'Tu contraseña está fijada. Todas las sesiones anteriores se cerraron; inicia sesión con la contraseña nueva.',
    newPassword: 'Contraseña nueva',
    repeatPassword: 'Repite la contraseña nueva',
    mismatch: 'Las dos contraseñas no coinciden.',
    setPassword: 'Fijar contraseña nueva',
  },
}
