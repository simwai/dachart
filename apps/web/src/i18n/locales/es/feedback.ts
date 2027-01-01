// es messages for the feedback area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires every locale to carry identical keys.
export default {
  dialog: {
    ariaLabel: 'Enviar comentarios',
    title: 'Enviar comentarios',
    closeTooltip: 'Cerrar comentarios',
    thanks:
      'Gracias, tus comentarios ya están con nosotros. Lo leemos todo, aunque no podamos responder a cada nota.',
    close: 'Cerrar',
    kind: 'Tipo',
    categoryBug: 'Error',
    categoryIdea: 'Idea',
    categoryOther: 'Otro',
    message: 'Mensaje',
    messagePlaceholder: '¿Qué pasó, o qué te gustaría ver?',
    emailOptional: 'Correo electrónico (opcional, si quieres una respuesta)',
    send: 'Enviar comentarios',
  },
  inbox: {
    title: 'Bandeja de comentarios',
    newestFirst: 'Más recientes primero',
    closeTooltip: 'Cerrar bandeja de comentarios',
    empty: 'Aún no hay comentarios.',
    noEmail: 'Sin correo indicado',
    loadOlder: 'Cargar comentarios más antiguos',
    signInRequired: 'Inicia sesión para leer la bandeja de comentarios.',
  },
}
