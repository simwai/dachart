// es messages for the mcp area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires every locale to carry identical keys.
export default {
  ariaLabel: 'Acceso MCP',
  title: 'Acceso MCP',
  subtitle: 'Guía de configuración y tokens API para el servidor MCP de DaChart',
  closeTooltip: 'Cerrar acceso MCP',
  guide: {
    intro: {
      ariaLabel: 'Qué es la conexión MCP',
      title: 'Conecta un asistente de IA a DaChart',
      body: 'MCP es una forma estándar de conectar un asistente de IA, por ejemplo Claude, a aplicaciones como DaChart. Una vez configurado, puedes pedirle al asistente con palabras normales que trabaje en tu espacio de DaChart: abrir un gráfico, crear un diseño, añadir uno de tus indicadores o consultar resultados que guardaste. El asistente solo actúa cuando se lo pides, en tu aplicación de IA.',
    },
    needs: {
      ariaLabel: 'Qué necesitas para la conexión',
      title: 'Qué necesitas',
      account:
        'Una cuenta gratuita de DaChart y un token. El token se crea en esta página y funciona como una llave para tu espacio de trabajo.',
      program:
        'El programa MCP de DaChart en tu ordenador. Es un programa pequeño por sí mismo, separado de la aplicación DaChart, y funciona con Node.js, una herramienta gratuita.',
      client:
        'Una aplicación de IA que admita MCP, por ejemplo Claude Desktop, Claude Code o Cursor.',
    },
    setup: {
      ariaLabel: 'Pasos de configuración',
      title: 'Configúralo, paso a paso',
      step1Title: '1. Crea tu token',
      step1Body:
        'En el cuadro de tokens de abajo, escribe un nombre (por ejemplo «Mi portátil») y crea el token. Cópialo enseguida: solo se muestra una vez.',
      step2Title: '2. Instala Node.js',
      step2Body:
        'Si Node.js 18 o posterior aún no está en tu ordenador, instálalo gratis desde nodejs.org. El programa MCP lo necesita para funcionar.',
      step3Title: '3. Consigue el programa MCP',
      step3Body:
        'El programa es una parte propia del proyecto DaChart, separada de la aplicación: su fuente es la carpeta llamada mcp en el repositorio del proyecto, junto al código de la aplicación. Descarga el proyecto desde github.com/simwai/dachart (o usa la copia que ya tienes), abre un terminal en su carpeta mcp y ejecuta estos comandos una vez:',
      step3After:
        'Tras la compilación, el programa es el archivo dist/index.js dentro de esa carpeta: el paso siguiente apunta a él.',
      step4Title: '4. Pega el bloque de conexión en tu aplicación de IA',
      step4Body:
        'Copia el bloque de abajo. Sustituye PASTE-YOUR-TOKEN-HERE por tu token del paso 1, y /path/to/dachart por la carpeta del proyecto del paso 3.',
      claudeDesktop:
        'Claude Desktop: abre Ajustes, luego Desarrollador, luego Editar configuración. Pega el bloque en el archivo que se abre, guárdalo y reinicia Claude Desktop.',
      claudeCode:
        'Claude Code: guarda el bloque en un archivo llamado .mcp.json en la carpeta de tu proyecto.',
      cursor:
        'Cursor: abre Ajustes, luego MCP, luego «Añadir nuevo servidor MCP global», y pega el bloque.',
      other:
        'Otras aplicaciones de IA: busca «Servidores MCP» en los ajustes; la mayoría usa este mismo bloque.',
      webBaseNote:
        'Las dos herramientas de captura necesitan una entrada más entre los valores env: DACHART_WEB_BASE, con la dirección donde abres DaChart en el navegador (instalación local: http://localhost:5173).',
      copyFailed: 'La copia falló: selecciona el texto del bloque y cópialo manualmente.',
      step5Title: '5. Reinicia la aplicación de IA y pruébalo',
      step5Body:
        'Reinicia la aplicación de IA para que cargue la conexión y luego pide uno de los ejemplos de abajo. Si el asistente dice que no tiene herramientas de DaChart, el bloque suele estar en el archivo equivocado, o falta el token.',
    },
    examples: {
      ariaLabel: 'Peticiones de ejemplo para el asistente',
      title: 'Cosas que puedes pedir',
      intro: 'Escribe peticiones como estas en tu aplicación de IA:',
      openChart: '«Abre el gráfico de BTCUSDT en el intervalo de 4 horas.»',
      createLayout: '«Crea un diseño con BTCUSDT y ETHUSDT uno al lado del otro.»',
      watchlist: '«Añade SOLUSDT a mi lista de seguimiento.»',
      results: '«Muéstrame los resultados de backtest que tengo guardados en DaChart.»',
    },
    scope: {
      ariaLabel: 'Qué puede y qué no puede hacer la conexión',
      title: 'Qué puede y qué no puede hacer la conexión',
      canTitle: 'En tu espacio de trabajo, puede:',
      canLayouts: 'Abrir gráficos y crear o cambiar diseños, incluidos sus indicadores',
      canScripts: 'Guardar scripts en tu biblioteca, y eliminarlos de nuevo',
      canDrawings: 'Añadir dibujos y entradas a la lista de seguimiento',
      canResults: 'Guardar y leer resultados de backtest y forward, y guardar capturas del gráfico',
      cannotTitle: 'No puede:',
      cannotDelete: 'Eliminar diseños o resultados: eliminar se queda en la aplicación, contigo',
      cannotTrade: 'Operar o colocar órdenes: DaChart no tiene herramientas de trading',
      cannotAccounts:
        'Llegar a otras cuentas, ni crear y revocar tokens: los tokens se gestionan solo en esta página',
      tokenNote:
        'Trata tu token como una contraseña: cualquiera que lo tenga puede trabajar en tu espacio. Si eso te preocupa alguna vez, revócalo en el cuadro de tokens y crea uno nuevo. DaChart guarda solo un hash de cada token, nunca el token en sí.',
    },
  },
  guest: {
    ariaLabel: 'El acceso MCP necesita una cuenta',
    title: 'Los tokens API necesitan una cuenta gratuita',
    body: 'Un token actúa sobre el espacio de una cuenta desde fuera del navegador, así que tiene que existir una cuenta a la que pertenezca. Tus gráficos, diseños y scripts siguen funcionando aquí sin una.',
    createAccount: 'Crear cuenta gratuita',
    logIn: 'Iniciar sesión',
  },
  tokens: {
    ariaLabel: 'Tokens de acceso MCP',
    title: 'Tokens API',
    description:
      'Un token da a un cliente MCP acceso completo a DaChart a través del servidor MCP: enviar resultados y gráficos, guardar scripts, gestionar diseños e indicadores, añadir dibujos y entradas a la lista de seguimiento, y abrir gráficos. El token se muestra una vez, al crearlo; solo se guarda su hash.',
    copyNow: 'Copia este token ahora: no se guarda:',
    copy: 'Copiar',
    copied: 'Copiado',
    dismiss: 'Descartar',
    copyFailed: 'La copia falló: selecciona el texto del token de arriba y cópialo manualmente.',
    nameLabel: 'Nombre del token',
    namePlaceholder: 'p. ej., VM de investigación',
    create: 'Crear token',
    created: 'creado el {date}',
    lastUsed: 'último uso el {date}',
    revoked: 'revocado',
    revokeTooltip: 'Revocar token',
  },
}
