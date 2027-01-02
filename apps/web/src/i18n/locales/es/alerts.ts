// es messages for the alerts area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires every locale to carry identical keys.
export default {
  title: 'Alertas',
  subtitle: 'En el servidor, comprobadas con velas cerradas',
  closeTooltip: 'Cerrar alertas',
  guest: {
    ariaLabel: 'Las alertas necesitan una cuenta',
    heading: 'Las alertas necesitan una cuenta gratuita',
    body: 'Una alerta se vigila en el servidor una vez por minuto y tiene que llegar a ti con DaChart cerrado, así que no puede vivir en este navegador como tus gráficos y diseños. Una cuenta gratuita es donde el servidor la guarda.',
    scriptNote:
      'Eso incluye las alertas de script, que ejecutan tus propios scripts Pine guardados en el servidor: también son solo para cuentas, nunca una función de invitado.',
    createAccount: 'Crear cuenta gratuita',
    logIn: 'Iniciar sesión',
  },
  create: {
    ariaLabel: 'Crear una alerta de precio',
    heading: 'Nueva alerta',
    note: 'Las alertas se comprueban una vez por minuto solo con velas cerradas, y cada alerta se dispara una vez: después de activarse, se apaga sola y la activación queda registrada abajo.',
    symbol: 'Símbolo',
    timeframe: 'Intervalo',
    condition: 'Condición',
    level: 'Nivel',
    levelAriaLabel: 'Nivel de precio',
    submit: 'Crear alerta',
  },
  condition: {
    crossesAbove: 'Cruza por encima de',
    crossesBelow: 'Cruza por debajo de',
    crossesAboveInline: 'cruza por encima de',
    crossesBelowInline: 'cruza por debajo de',
  },
  state: {
    active: 'Activa',
    triggered: 'Activada',
    paused: 'En pausa',
  },
  list: {
    ariaLabel: 'Tus alertas de precio',
    heading: 'Tus alertas',
    refreshTooltip: 'Actualizar alertas',
    empty:
      'Aún no hay alertas. Crea una arriba y se vigilará en el servidor, incluso con DaChart cerrado.',
    created: 'creada el {date}',
    triggered: 'activada el {date}',
    noTriggers: 'Aún no hay activaciones registradas.',
    triggeredAtPrefix: 'Activada el {date} a las',
  },
  actions: {
    pause: 'Pausar',
    resume: 'Reanudar',
    deleteTooltip: 'Eliminar alerta',
    historyTooltip: 'Historial de activaciones',
  },
  script: {
    createAriaLabel: 'Crear una alerta de script',
    heading: 'Alerta de script',
    note: 'El servidor ejecuta tu script guardado una vez por minuto solo sobre velas cerradas, y registra una activación cada vez que el alertcondition() elegido se dispara en la última barra cerrada. Las alertas de script siguen activas después de dispararse, y como máximo puede haber {max} activas a la vez.',
    script: 'Script',
    noScripts:
      'Aún no hay scripts guardados. Guarda primero un script en el editor Pine; necesita un alertcondition() sobre el que alertar.',
    symbol: 'Símbolo',
    timeframe: 'Intervalo',
    condition: 'Condición de alerta',
    loadConditions: 'Cargar condiciones de alerta',
    noConditions:
      'Este script no declara ningún alertcondition(), así que no hay señal sobre la que alertar.',
    submit: 'Crear alerta de script',
    listAriaLabel: 'Tus alertas de script',
    listHeading: 'Tus alertas de script',
    empty: 'Aún no hay alertas de script.',
    activeCount: '{active} de {max} activas',
    lastTriggered: 'última activación el {date}',
    triggerMeta: 'Barra {date} · cierre {price}',
  },
}
