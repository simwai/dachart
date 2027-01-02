// es messages for the tester area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires every locale to carry identical keys.
export default {
  title: 'Probador de estrategias',
  togglePanel: 'Mostrar u ocultar el panel del probador de estrategias',
  hide: 'Ocultar',
  show: 'Mostrar',
  views: 'Vistas del probador de estrategias',
  overview: 'Resumen',
  tradesTab: 'Lista de operaciones',
  engineNote:
    'Salida del motor para estas barras y ajustes: solo comprobación visual, no una medición.',
  closedCandlesNote:
    'Solo velas cerradas: las señales se activan después de que su barra cierra, y las entradas y salidas se ejecutan a la apertura de la barra siguiente. Sin repintado.',
  closedCandlesShort: 'Solo velas cerradas · Sin repintado',
  closedCandlesTitle: 'Solo velas cerradas',
  closedCandlesAbout: 'Sobre el modelo de ejecución',
  closedCandlesClose: 'Cerrar',
  openPosition: 'Posición abierta',
  openPnl: 'P&L abierto',
  long: 'Largo',
  short: 'Corto',
  exportLabel: 'Exportar resultado del probador',
  density: {
    label: 'Densidad de la tabla',
    comfortable: 'Cómoda',
    compact: 'Compacta',
  },
  optimiserView: {
    label: 'Vista del optimizador',
    control: 'Centro de control',
    map: 'Mapa de parámetros',
  },
  exportClose: 'Cerrar menú de exportación',
  exportCsvLabel: 'Exportar resultado del probador como CSV',
  exportPdfLabel: 'Exportar resultado del probador como PDF',
  notAvailable: 'no disponible',
  defaultStrategyName: 'Estrategia',
  strategyMenuLabel: 'Estrategias en este gráfico',
  strategyCloseMenu: 'Cerrar menú de estrategias',
  allHidden:
    'Todas las estrategias están ocultas. Muestra una de nuevo con el ojo en la leyenda de su gráfico para verla aquí.',
  ratioBasisAnnualised:
    'Anualizado a partir de los retornos de capital por barra, a 365,25 días de barras por año.',
  ratioBasisPerBar:
    'Por barra, a partir de los retornos de capital. El intervalo del gráfico no se conoce aquí, así que no se aplicó anualización.',
  coverage: {
    line: 'Datos: {from} – {to} · {bars} barras',
    shortfall:
      'La fuente no tiene barras anteriores: esta ejecución empieza el {from}, después de que comience el rango seleccionado.',
  },
  loadingHistory: 'Cargando historial…',
  range: {
    help: 'Las operaciones se cuentan por hora de entrada. La estrategia sigue calculando sobre todo el historial anterior al rango, así que los indicadores mantienen su calentamiento; una posición abierta antes del rango no se cuenta.',
    menuLabel: 'Rango de tiempo',
    closeMenu: 'Cerrar menú de rango de tiempo',
    startLabel: 'Fecha de inicio del rango',
    endLabel: 'Fecha de fin del rango',
    presets: {
      all: 'Todo',
      '1y': '1A',
      '6m': '6M',
      '3m': '3M',
      '1m': '1M',
      custom: 'Personalizado',
    },
    errors: {
      pickBothDates: 'Elige una fecha de inicio y una de fin.',
      unreadableDates: 'Esas fechas no pudieron leerse.',
      startAfterEnd: 'La fecha de inicio es posterior a la de fin.',
    },
  },
  properties: {
    openLabel: 'Propiedades de la estrategia',
    title: 'Propiedades',
    close: 'Cerrar',
    apply: 'Aplicar y volver a ejecutar',
    cancel: 'Cancelar',
    resetAll: 'Restablecer a los valores del script',
    resetRow: 'Restablecer {label} al valor del script',
    resetRowShort: 'Restablecer',
    declaredHint: 'Script: {value}',
    groupTrading: 'Trading',
    groupCosts: 'Costes',
    initialCapital: 'Capital inicial',
    orderSize: 'Tamaño de la orden',
    orderSizeValue: 'Valor del tamaño de la orden',
    qtyFixed: 'Contratos',
    qtyCash: 'Importe en efectivo',
    qtyPercent: '% del capital',
    pyramiding: 'Piramidación',
    commissionType: 'Tipo de comisión',
    commission: 'Comisión',
    commissionPercent: '% del valor de la orden',
    commissionPerContract: 'Dinero por contrato',
    commissionPerOrder: 'Dinero por orden',
    perContract: 'por contrato',
    perOrder: 'por orden',
    slippage: 'Deslizamiento',
    ticks: 'ticks',
    riskFreeRate: 'Tasa libre de riesgo',
    errors: {
      positive: 'Introduce un valor mayor que 0.',
      nonNegative: 'Introduce 0 o más.',
      integer: 'Introduce un número entero.',
      tooLarge: 'Ese valor es demasiado grande.',
    },
    disclosureLine:
      'Capital {capital} · Tamaño {size} · Comisión {commission} · Deslizamiento {slippage}',
    disclosureNote:
      'Esta ejecución se midió con: {line}. Son los valores que la ejecución usó de verdad, incluida una comisión o deslizamiento de cero donde el script no declara ninguno.',
    fundingNote:
      'El funding no forma parte del beneficio neto ni de la curva de capital. Se liquida desde el historial real de funding del exchange, valorado con los cierres de barra, y se muestra por separado; donde el historial no cubre una operación se indica como no disponible, nunca como cero.',
  },
  metrics: {
    netProfit: 'Beneficio neto',
    funding: 'Funding',
    netProfitInclFunding: 'Beneficio neto incl. funding',
    fundingIncludedTitle: 'Incluido en el beneficio neto incl. funding',
    grossProfit: 'Beneficio bruto',
    grossLoss: 'Pérdida bruta',
    profitFactor: 'Factor de beneficio',
    maxDrawdown: 'Drawdown máximo',
    buyAndHoldReturn: 'Retorno de comprar y mantener',
    totalClosedTrades: 'Total de operaciones cerradas',
    percentProfitable: 'Porcentaje rentable',
    winningTrades: 'Operaciones ganadoras',
    losingTrades: 'Operaciones perdedoras',
    avgTrade: 'Operación media',
    avgWinningTrade: 'Operación ganadora media',
    avgLosingTrade: 'Operación perdedora media',
    avgWinLossRatio: 'Ratio medio ganancia/pérdida',
    largestWinningTrade: 'Mayor operación ganadora',
    largestLosingTrade: 'Mayor operación perdedora',
    avgBarsInTrade: 'Barras medias por operación',
    avgBarsInWinningTrades: 'Barras medias en ganadoras',
    avgBarsInLosingTrades: 'Barras medias en perdedoras',
    cagr: 'CAGR',
    outperformance: 'Superación frente a comprar y mantener',
    sharpeRatio: 'Ratio de Sharpe',
    sortinoRatio: 'Ratio de Sortino',
    calmarRatio: 'Ratio de Calmar',
    sternScore: 'Puntuación STERN',
  },
  // One plain explanation per score, opened from the info icon next to
  // its label. Every key under metrics (except fundingIncludedTitle,
  // which is a tooltip, not a score) carries an entry here; a test
  // holds that line.
  metricInfo: {
    openLabel: 'Sobre {label}',
    close: 'Cerrar',
    netProfit:
      'Beneficio o pérdida total de todas las operaciones cerradas. Positivo significa que la ejecución ganó dinero en conjunto.',
    funding:
      'El funding que se liquidó sobre las posiciones de esta ejecución mientras estaban abiertas, sumado sobre todas las operaciones. Ya está contado en la cifra de beneficio neto incl. funding.',
    netProfitInclFunding:
      'Beneficio neto con el funding liquidado sumado. Es el resultado de la ejecución una vez que también se cuenta el funding de las posiciones.',
    grossProfit:
      'La suma de todas las operaciones ganadoras, antes de descontar las pérdidas. Por sí solo no dice nada sobre si la ejecución ganó dinero.',
    grossLoss:
      'La suma de todas las operaciones perdedoras, mostrada como número negativo. Junto con el beneficio bruto da el beneficio neto.',
    profitFactor:
      'Beneficio bruto dividido entre pérdida bruta. Por encima de 1 las ganancias superan a las pérdidas; por debajo de 1, no.',
    maxDrawdown:
      'La mayor caída desde un pico de la curva de capital hasta un mínimo posterior, en dinero y en porcentaje. Muestra el peor tramo que esta ejecución te habría hecho pasar.',
    buyAndHoldReturn:
      'Lo que habría retornado simplemente comprar en la primera barra y mantener hasta la última, en porcentaje. El listón que la estrategia tiene que superar.',
    totalClosedTrades:
      'Cuántas operaciones cerró la ejecución. Los conteos muy pequeños hacen que cualquier otra cifra aquí sea fácil de mover por azar.',
    percentProfitable:
      'La parte de operaciones cerradas que terminó en beneficio. Una parte alta aún puede perder dinero si las pérdidas son mayores que las ganancias.',
    winningTrades: 'Cuántas operaciones cerradas terminaron en beneficio.',
    losingTrades: 'Cuántas operaciones cerradas terminaron en pérdida.',
    avgTrade:
      'Beneficio neto dividido entre el número de operaciones cerradas: el resultado medio de una operación en esta ejecución.',
    avgWinningTrade: 'El beneficio medio de las operaciones ganadoras.',
    avgLosingTrade:
      'La pérdida media de las operaciones perdedoras, mostrada como número negativo.',
    avgWinLossRatio:
      'La operación ganadora media dividida entre la operación perdedora media. Por encima de 1, la ganancia media es mayor que la pérdida media.',
    largestWinningTrade:
      'La mayor operación ganadora individual. Si se acerca a todo el beneficio neto, el resultado descansa en una sola operación.',
    largestLosingTrade: 'La mayor operación perdedora individual.',
    avgBarsInTrade:
      'Cuántas barras permaneció abierta una operación de media, de la barra de entrada a la de salida.',
    avgBarsInWinningTrades: 'Cuántas barras permaneció abierta una operación ganadora de media.',
    avgBarsInLosingTrades: 'Cuántas barras permaneció abierta una operación perdedora de media.',
    cagr: 'La tasa de crecimiento anual compuesta de la curva de capital de la ejecución en el periodo que cubre: el crecimiento anual constante que llegaría al mismo valor final.',
    outperformance:
      'Cuánto terminó la estrategia por delante de simplemente comprar y mantener, en puntos porcentuales y en dinero. Negativo significa que mantener habría ido mejor.',
    sharpeRatio:
      'Retorno por unidad de oscilación total del capital, a partir de los retornos de capital por barra. Más alto significa que la curva subió de forma más regular; las oscilaciones en ambas direcciones cuentan en su contra.',
    sortinoRatio:
      'Como el ratio de Sharpe, pero solo las oscilaciones a la baja de la curva de capital cuentan como riesgo. Más alto significa caídas menos frecuentes y menores para el retorno logrado.',
    calmarRatio:
      'Retorno anualizado dividido entre el drawdown máximo. Más alto significa más retorno por la peor caída que atravesó la ejecución; por debajo de 0, la ejecución perdió dinero en el periodo.',
    sternScore:
      'Una puntuación de -100 a 100 leída de la trayectoria diaria del capital durante la ventana de evaluación: combina el crecimiento anualizado del capital, sus oscilaciones a la baja y la profundidad de su drawdown, y confía más en el resultado cuantos más días abarque la ventana. Más alto es mejor, y una ejecución que perdió dinero puntúa por debajo de cero. Por debajo de una ventana de 20 días, la puntuación se reduce por la raíz cuadrada del número de días, √(D/20): con 5 días cuenta la mitad, con 10 alrededor de 0,71 de su valor completo.',
  },
  // The STERN dialog's extended part: headings, the legend under the
  // formula and the zero rules. The formula itself is language-neutral
  // math and lives in src/web/stern-formula.ts; the legend keys there
  // (STERN_LEGEND_ENTRIES) and the zero keys (STERN_ZERO_RULE_KEYS)
  // name the entries below.
  sternInfo: {
    formulaTitle: 'La fórmula',
    legendTitle: 'Símbolos y parámetros',
    zeroTitle: 'Cuándo la puntuación es 0',
    zeroIntro:
      'STERN es 0, es decir, la ejecución no puede puntuarse, en cuanto se cumple una de estas (la ruina y los datos corruptos de abajo puntúan el suelo, -100, en su lugar):',
    legend: {
      days: 'El número de días de calendario en la ventana de evaluación: cada día UTC desde la primera barra hasta la última, haya operado la estrategia en él o no.',
      equity:
        'El capital al final del día d: el último valor de capital de ese día UTC. E_0 es el capital inicial de la ventana.',
      r: 'El retorno del día d: cuánto se movió el capital durante ese día, como fracción.',
      mar: 'Retorno mínimo aceptable, MAR = 0: todo retorno por debajo de 0 cuenta por completo, nada se perdona.',
      sigmaDown:
        'Desviación a la baja: la raíz cuadrada media de los retornos diarios negativos únicamente, anualizada con la raíz cuadrada de 365,25.',
      cagr: 'Tasa de crecimiento anual compuesta: el crecimiento del capital desde el inicio de la ventana hasta su fin, expresado como crecimiento por año sobre los días de la ventana.',
      dd: 'El drawdown en el día t: cuánto se sitúa el capital por debajo de su punto más alto hasta ahora, como fracción negativa.',
      mdd: 'Drawdown máximo: el drawdown más profundo de la ejecución, como fracción positiva.',
      ui: 'Índice ulcer: la raíz cuadrada media de todos los drawdowns diarios, para que profundidad y duración cuenten juntas.',
      penalty:
        'Penalización de supervivencia: crece con la profundidad del drawdown y el índice ulcer, y divide la puntuación bruta.',
      lambda: 'El peso del índice ulcer dentro de la penalización de supervivencia, lambda = 1,0.',
      mddRef:
        'Drawdown de referencia, mdd_ref = 0,10 (10%): un drawdown máximo del 10% suma exactamente 1 a la penalización.',
      uiRef:
        'Índice ulcer de referencia, ui_ref = 0,04 (4%): un índice ulcer del 4% suma exactamente lambda a la penalización.',
      confidence:
        'Confianza: una sigmoide en el número de días de la ventana. Es exactamente 0,5 con 20 días y se acerca a 1 a medida que la ventana crece.',
      raw: 'La puntuación sin escalar, antes de que la transformación logarítmica la acote de 0 a 100.',
      periods:
        'Días por año: 365,25. La anualización corre sobre los días de calendario de la ventana, no sobre operaciones.',
      factor:
        'Factor de número de días: la puntuación cuenta completa desde una ventana de 20 días; por debajo se reduce hacia 0 con la raíz cuadrada del conteo, así que 5 días la reducen a la mitad y 10 días la escalan por alrededor de 0,71.',
    },
    zero: {
      window:
        'La ventana no puede sostener una puntuación: abarca menos de dos días de calendario, una de sus marcas de tiempo no es finita, o su capital inicial no es positivo.',
      growth:
        'El crecimiento compuesto durante la ventana no es positivo (el CAGR es 0 o negativo) y el capital nunca cayó por debajo de su punto más alto, así que no hay drawdown con el que ordenar la ejecución.',
      downside:
        'La desviación a la baja es prácticamente cero (por debajo de 0,00000001): ningún día cerró por debajo del día anterior, así que no hay riesgo con el que relacionar el crecimiento.',
      ruin: 'Un solo día termina con el capital en cero o por debajo (1 + r_d es 0 o negativo para algún día): ruina, el suelo de -100.',
      finite:
        'Un valor de capital no es un número finito (eso puntúa -100, el suelo: los datos corruptos cuentan como una ejecución fallida, no como una sin puntuar), o la puntuación bruta no sale finita y positiva.',
    },
  },
  trades: {
    number: '#',
    entry: 'Entrada',
    side: 'Lado',
    signal: 'Señal',
    entryPrice: 'Precio de entrada',
    exit: 'Salida',
    exitPrice: 'Precio de salida',
    qty: 'Cant.',
    pnl: 'P&L',
    returnPct: 'Retorno',
    cumulativePnl: 'P&L acum.',
    duration: 'Duración',
    mae: 'MAE',
    mfe: 'MFE',
    excursionNote:
      'MAE y MFE se leen de las velas entre las barras de entrada y salida de una operación: MAE es cuánto corrió en tu contra en su peor momento, MFE cuánto corrió a tu favor en su mejor momento, cada uno en dinero y como porcentaje del dinero comprometido en la entrada. Muestran los extremos de esas barras, no precios tick a tick.',
    funding: 'Funding',
    showingLast: 'Mostrando las últimas {max} de {total} operaciones.',
    noTrades: 'No hay operaciones cerradas en estas barras.',
    showOnChart: 'Mostrar esta operación en el gráfico',
  },
  split: {
    title: 'División largo / corto',
    metric: 'Métrica',
    all: 'Todo',
  },
  monteCarlo: {
    title: 'Simulación Monte Carlo',
    methodLabel: 'Método',
    method: {
      permutation: 'Solo reordenar',
      bootstrap: 'Remuestrear (bootstrap)',
    },
    methodHelp:
      'Solo reordenar conserva exactamente las operaciones que ocurrieron y cambia solo su secuencia: riesgo de orden puro. Remuestrear extrae la secuencia con reemplazo, así que la peor operación puede caer dos veces y la mejor ninguna: el panorama más amplio.',
    pathsLabel: 'Simulaciones',
    ruinLabel: 'Línea de ruina',
    ruinOption: '−{pct}% del capital inicial',
    runButton: 'Ejecutar simulación',
    reshuffleButton: 'Nueva mezcla',
    tooFewTrades:
      'Monte Carlo necesita al menos {min} operaciones cerradas para decir algo; este resultado tiene {count}.',
    blockedNote:
      'No disponible para esta ejecución: su capital registrado llega a cero o por debajo, así que los tamaños de las operaciones relativos a la cuenta no pueden leerse con honestidad.',
    medianFinal: 'Capital final, mediana',
    badCaseFinal: 'Capital final, caso malo (percentil 5)',
    bestCaseFinal: 'Capital final, caso bueno (percentil 95)',
    recordedFinal: 'Capital final, según lo registrado',
    maxDrawdownMedian: 'Drawdown máximo, mediana',
    maxDrawdownP90: 'Drawdown máximo, caso malo (p90)',
    ruinProbability: 'Riesgo de ruina',
    ruinDefinition:
      'Ruina significa que el capital toca −{pct}% del capital inicial en algún punto. La línea es estática sobre el capital inicial, tal como se escriben los límites de pérdida de las prop firms, y se dibuja discontinua en el gráfico.',
    note: 'La simulación solo reordena las operaciones que ocurrieron de verdad. Muestra efectos de orden: sin datos de mercado nuevos y sin pronóstico. Cada operación conserva el tamaño que tenía relativo a la cuenta cuando cerró.',
    fanLabel: 'Gráfico de abanico de las trayectorias de capital simuladas',
    ruinLineLabel: 'Línea de ruina',
    seedLine: '{paths} simulaciones · semilla {seed}',
  },
  chart: {
    entry: 'Entrada',
    entryWithR: 'Entrada {r}R',
    exit: 'Salida',
  },
  wfo: {
    openButton: 'Optimizador',
    backToTester: 'Volver al probador',
    title: 'Optimización walk-forward',
    titleNeutral: 'Optimización',
    historyLoadingNote:
      'El historial aún está cargando: un inicio espera y se ejecuta con el historial completo en cuanto llega.',
    deviceNote:
      'La optimización se ejecuta en tu dispositivo, en esta pestaña. Mantén la pestaña abierta; si el dispositivo se duerme, la ejecución se detiene y conserva los folds que terminó.',
    notAvailable: 'no disponible',
    on: 'activado',
    off: 'desactivado',
    settingsTitle: 'Ajustes de la ejecución',
    helpButtonLabel: 'Mostrar explicación: {label}',
    help: {
      cadence:
        'Con qué frecuencia se vuelven a elegir los parámetros: el historial se divide en secciones, los mejores ajustes se eligen con los datos hasta el momento y luego se prueban con honestidad en la sección siguiente, aún no vista. Una cadencia más corta reelige más a menudo pero necesita más tiempo de cálculo.',
      minTrain:
        'Cuántos meses de historial deben existir antes de que pueda empezar la primera sección de prueba. Con muy pocos datos de entrenamiento, elegir los «mejores» parámetros sería adivinar en lugar de evidenciar.',
      score:
        'La métrica que ordena los parámetros durante el entrenamiento: el ganador de una sección es el ajuste con la mejor puntuación. STERN penaliza las pocas operaciones; Calmar relaciona el beneficio con el mayor drawdown.',
      validation:
        'Walk-forward prueba cada ajuste con datos que aún no se conocían cuando fue seleccionado. Esa es la prueba honesta. Una ventana única optimiza y puntúa sobre los mismos datos; su resultado casi siempre parece mejor de lo que es.',
      search:
        'Cómo explora el optimizador el espacio de parámetros: la búsqueda bayesiana prueba donde es probable que haya buenos valores. La rejilla prueba cada combinación, la aleatoria extrae muestras.',
      budget:
        'Cuántas combinaciones de parámetros puede probar la búsqueda por sección (fold). Más evaluaciones tienen más probabilidad de encontrar mejores valores, pero tardan más.',
      seed: 'Valor inicial para las partes aleatorias de la búsqueda. La misma semilla extrae las mismas muestras, así que una ejecución puede repetirse; una semilla distinta da una muestra distinta.',
      step: 'Los pasos en los que el optimizador prueba los valores entre mínimo y máximo. Los pasos de Fibonacci se hacen más gruesos hacia los valores grandes; eso ahorra evaluaciones en periodos largos.',
    },
    cadenceLabel: 'Cadencia de reelección',
    cadence: { week: '1 semana', month: '1 mes', quarter: '3 meses' },
    minTrainLabel: 'Entrenamiento mínimo (meses)',
    scoreLabel: 'Puntuación de selección',
    gateLabel: 'Puerta por fold: operar un fold solo si su puntuación de entrenamiento es > 0',
    gateHint:
      'Con STERN, la puntuación de una ventana de entrenamiento se escala por √(n/20) por debajo de 20 operaciones cerradas, así que una ventana fina pasa la puerta solo con una puntuación claramente positiva.',
    axesTitle: 'Validación y búsqueda',
    presetQuick: 'Optimización rápida',
    presetWalkForward: 'Validación walk-forward',
    presetCustom: 'Personalizado',
    presetCaption: 'Preajuste',
    presetApplied: 'Preajuste aplicado: {preset} ({validation} · {search})',
    validationLabel: 'Validación',
    validationWalkForward: 'Walk-forward',
    validationSingle: 'Ventana única',
    searchLabel: 'Búsqueda',
    searchBayesian: 'Bayesiana',
    searchGrid: 'Rejilla',
    searchRandom: 'Aleatoria',
    budgetLabel: 'Evaluaciones por fold',
    seedLabel: 'Semilla',
    axesNote:
      'La búsqueda encuentra parámetros; solo walk-forward los valida. Un resultado de ventana única es un candidato, no una validación.',
    budgetLineSearch: '{budget} evaluaciones por fold × {folds} folds = {evaluations} evaluaciones',
    hardStopBudget:
      'Demasiadas evaluaciones: {evaluations} (límite {limit}). Baja el presupuesto por fold antes de empezar.',
    startButtonSingle: 'Iniciar optimización',
    trialOfTotal: 'Prueba {done} de {total}',
    trialOnly: 'Prueba {done}',
    progressBestTrades: 'de {count} operaciones cerradas',
    candidateLabel: 'Candidato: buscado, no validado',
    candidateNote:
      'Una ventana, sin segmento fuera de muestra: esto muestra lo que la búsqueda encontró, no lo que los parámetros ganan con datos sobre los que no fueron seleccionados.',
    candidateResultsTitle: 'Ventana única (candidato)',
    searchRecordTitle: 'Registro de búsqueda',
    validateButton: 'Validar con walk-forward',
    exhaustiveTag: 'rejilla exhaustiva',
    paramSets: {
      historyTitle: 'Historial de ejecuciones',
      namedTitle: 'Mis conjuntos',
      apply: 'Aplicar',
      runTypeOptimisation: 'Optimización',
      runTypeWalkForward: 'Walk-Forward',
      tradesSuffix: '{count} operaciones',
      rename: 'Renombrar',
      delete: 'Eliminar',
      saveNamePlaceholder: 'Nombre del conjunto',
      save: 'Guardar',
      cancel: 'Cancelar',
      saveAsSet: 'Guardar como conjunto',
      saveFailed: 'El conjunto no pudo guardarse. Inténtalo de nuevo.',
      communityChampion: 'Tu ejecución ahora tiene el valor Community Best para este símbolo.',
    },
    convergenceTitle:
      'Convergencia de la búsqueda: mejor puntuación de entrenamiento por evaluación',
    spaceTitle: 'Espacio de parámetros',
    inSpace: 'En el espacio',
    valuesLabel: 'Valores: {values}',
    minLabel: 'Mín.',
    maxLabel: 'Máx.',
    stepLabel: 'Paso',
    stepLinear: 'Lineal',
    stepFibonacci: 'Fibonacci',
    fixedAtLabel: 'Fijo en {value}',
    categoricalNote:
      'Las entradas categóricas se ejecutan con su lista completa de opciones o quedan fijas en un valor; una categórica fija se etiqueta como una sola lectura en cada resultado.',
    notInSpaceTitle: 'Fuera del espacio',
    booleansTitle: 'Entradas booleanas',
    testPairButton: 'Probar on/off',
    pairResult: 'On {on} · Off {off} · Δ {delta}',
    pairUnscoreable: 'El par no pudo puntuarse con la puntuación de la ejecución.',
    budgetLine: '{combinations} combinaciones × {folds} folds = {evaluations} evaluaciones',
    estimateAbout: 'Estimación de una ejecución de prueba en este dispositivo: unos {time}.',
    softWarning:
      'Espacio grande: {evaluations} evaluaciones. Esto tardará un rato en este dispositivo.',
    hardStop:
      'Demasiadas evaluaciones: {evaluations} (límite {limit}). Haz más gruesa la dimensión mayor ({title}) antes de empezar.',
    coarsenButton: 'Engruesar {title}',
    auditDefaultOutside:
      'El valor por defecto de {title} está fuera de su rango; ajusta el rango antes de empezar.',
    auditTooManyValues: '{title} produciría {count} valores (máx. {max}).',
    auditNoDimensions: 'Añade al menos una dimensión al espacio.',
    autoFitNote:
      'Espacio por defecto reducido para caber en el presupuesto de {limit} evaluaciones:',
    autoFitLine: '{title}: de {from} → {to} valores',
    droppedEmptyLine: '{title} no produjo valores y quedó fuera del espacio.',
    presentationTag: 'presentación',
    multipleTesting:
      'Cada combinación es otra extracción de la misma lotería. Con {count} combinaciones probadas por fold, algunas se verán bien en la ventana de entrenamiento solo por azar. El resultado walk-forward es el registro fuera de muestra del procedimiento: no es prueba de que los parámetros ganadores sean los correctos, y un espacio grande hace las puntuaciones de entrenamiento menos creíbles, no más.',
    randomnessWarning:
      'Este script parece usar aleatoriedad; los resultados walk-forward pueden no reproducirse exactamente.',
    tooShort:
      'La ventana de datos es de {span} meses; un WFO expansivo con un entrenamiento mínimo de {min} meses necesita al menos {needed}.',
    probeFailed: 'La estrategia no pudo ejecutarse: {message}',
    startButton: 'Iniciar walk-forward',
    progressLine: 'Fold {done} de {total} · {candidates} evaluaciones hechas',
    elapsed: 'Transcurrido {time}',
    remaining: 'quedan unos {time}',
    cancelButton: 'Cancelar',
    closeKeepsJob:
      'Cerrar esta vista no pierde el trabajo: su progreso se guarda en este dispositivo y se reanuda cuando vuelvas.',
    jobsTitle: 'Trabajos en este dispositivo',
    jobRunning: 'en ejecución',
    jobPaused: 'en pausa',
    jobCancelling: 'cancelado, terminando',
    jobBest: 'mejor {best}',
    jobBestSoFar: 'mejor hasta ahora {best}',
    jobBestFold: 'mejor del fold {best}',
    rateLine: '{rate} evaluaciones/min · quedan {remaining} evaluaciones',
    jobResumeButton: 'Reanudar',
    jobPauseButton: 'Pausar',
    jobInstanceBusy:
      'Ya hay un trabajo activo para esta estrategia. Está en la lista de Ejecuciones.',
    closeCancelsRun: 'Cerrar esta vista cancela la ejecución.',
    applyNote:
      'Durante esta ejecución, cada nueva mejor configuración se aplica a los ajustes de este script en el momento en que se encuentra: los ajustes siempre llevan la mejor encontrada hasta ahora, incluso si la ejecución se cancela.',
    applyOverwriteWarning:
      'Los ajustes de este script difieren de sus valores por defecto. Durante esta ejecución, cada nueva mejor configuración sobrescribe tus valores actuales en el momento en que se encuentra: el «Restablecer valores por defecto» de la hoja de ajustes restaura los valores declarados por el script.',
    jobBlockedNote:
      'Ya hay un trabajo de optimización en curso para este script: {job}. Un trabajo por script: búscalo o cancélalo en la pestaña Ejecuciones.',
    jobLabel: '{title} · {validation} · {search}',
    appliedSearchBest:
      'Aplicado a los ajustes de este script: la mejor configuración de la búsqueda.',
    appliedSearchBestCancelled:
      'Cancelado: aplicado a los ajustes de este script: la mejor configuración encontrada hasta ahora.',
    appliedFinalFold:
      'Aplicado a los ajustes de este script: la configuración ganadora del fold final (fold {fold}), la ganadora del régimen actual.',
    appliedFinalFoldCancelled:
      'Cancelado: aplicado a los ajustes de este script: la configuración ganadora del último fold completado (fold {fold}).',
    appliedEarlierFold:
      'Aplicado a los ajustes de este script: la configuración ganadora del fold {fold}: el fold final no produjo ganador, así que esa configuración se queda.',
    appliedNone:
      'Ninguna configuración aplicada: el fold final no produjo ganador, así que los ajustes quedan como estaban.',
    cancelledNoBest:
      'Cancelado antes de que pudiera puntuarse ninguna configuración: los ajustes quedan como estaban.',
    headlineNote:
      'Titular: solo el registro fuera de muestra cosido. Las puntuaciones de entrenamiento eligen los parámetros; no son el resultado.',
    stitchedTitle: 'Walk-forward (fuera de muestra cosido)',
    staticTitle: 'Estático (valores por defecto), ventana completa',
    foldTableTitle: 'Folds: el registro de reelección',
    stabilityTitle: 'Estabilidad de parámetros',
    stabilityLine: '{title}: {entries} · el valor modal gana {share} de los folds',
    stabilityNoData: '{title}: sin folds medidos',
    disclosureTitle: 'Divulgación',
    exportCsv: 'Exportar CSV',
    newRunButton: 'Editar espacio / nueva ejecución',
    storedTitle: 'Guardado en este dispositivo',
    storedNote:
      'Los resultados se guardan solo en este dispositivo y nunca se suben. Abrir este diseño en otro sitio muestra el resumen y ofrece una reejecución local.',
    storedLine: '{date} · {folds} de {total} folds · neto {pct}',
    runsTab: 'Ejecuciones',
    newTab: 'Nueva',
    runsEmpty:
      'Aún no hay ejecuciones walk-forward guardadas en este dispositivo. Configura una en Nueva.',
    coverageComplete: 'completa',
    coverageCancelled: 'cancelada',
    colFold: 'Fold',
    colTrainWindow: 'Ventana de entrenamiento',
    colOosWindow: 'Fuera de muestra',
    colWinner: 'Parámetros ganadores',
    colTrainScore: 'Puntuación de entrenamiento (selección)',
    colGate: 'Puerta',
    colOosNet: 'Neto OOS',
    colOosNetPct: 'Neto OOS %',
    colOosTrades: 'Operaciones',
    colOosWinRate: 'Tasa de acierto',
    colOosDrawdown: 'Drawdown máximo',
    colOosStern: 'STERN',
    colOosCalmar: 'Calmar',
    colFunding: 'Funding',
    colFlags: 'Marcas',
    colMetric: 'Métrica',
    colValue: 'Valor',
    colDirection: 'Lado',
    colEntryTime: 'Entrada',
    colEntryPrice: 'Precio de entrada',
    colExitTime: 'Salida',
    colExitPrice: 'Precio de salida',
    colQty: 'Cant.',
    colPnl: 'P&L',
    flagPartial: 'parcial',
    flagGateBlocked: 'bloqueado por la puerta',
    flagScoreUndefined: 'puntuación no definida',
    flagFailed: 'fallido',
    flagTrainTooShort: 'entrenamiento demasiado corto',
    gatePassed: 'superada',
    metricNet: 'Beneficio neto',
    metricNetPct: 'Beneficio neto %',
    metricTrades: 'Operaciones cerradas',
    metricWinRate: 'Tasa de acierto',
    metricDrawdown: 'Drawdown máximo',
    metricProfitFactor: 'Factor de beneficio',
    metricStern: 'STERN',
    metricCalmar: 'Calmar',
    metricFunding: 'Funding (total)',
    fundingPartial: 'conocido en {covered} de {total} folds',
    exportTitle: 'Optimización walk-forward — exportación',
    exportClassWf:
      'Clase: walk-forward (fuera de muestra cosido); el resultado estático con valores por defecto sigue como su propio bloque.',
    tradesTitle: 'Operaciones fuera de muestra cosidas',
    disclosure: {
      strategy: 'Estrategia: {title} (hash del script {hash})',
      market: 'Símbolo: {symbol} · Intervalo: {timeframe} · Fuente: {source}',
      dataWindow: 'Ventana de datos: {window} · {bars} barras',
      method:
        'Modo: expansivo · Cadencia: {cadence} · Entrenamiento mínimo: {minTrain} meses · Puntuación: {score} · Puerta por fold: {gate}',
      coverage: 'Folds: {measured} medidos de {total} · Cobertura: {state}',
      dimension: 'En el espacio: {title}: {values}',
      categoricalFixed: 'Categórica fija: {title} = "{value}" (una lectura)',
      inputFixed: 'Fijo: {title} = {value}',
      booleanUntested: 'Booleano fijo en su valor por defecto: {title} (nunca probado en par)',
      booleanTested:
        'Booleano probado en par: {title}: Δ {delta} {score} (fijo en su valor por defecto en esta ejecución)',
      properties: 'Propiedades: {properties}',
      fundingBasis:
        'Funding: historial real de funding del exchange, valorado con cierres de barra, indicado por fold. Las puntuaciones de selección excluyen el funding (métricas del motor).',
      boundaries:
        'Los folds empiezan planos; las operaciones que cruzan un límite de fold se excluyen; el tamaño de cada fold sigue la trayectoria de capital de su propia ejecución; las puntuaciones de entrenamiento usan solo operaciones cerradas, cortadas en el límite del fold (ningún dato fuera de muestra en ninguna puntuación de entrenamiento).',
      droppedTail:
        'Una ventana final fuera de muestra de menos de un día se descartó; el fin de datos de arriba es el fin efectivo.',
      stability:
        'El ganador cambió en {changed} de {measured} folds; el procedimiento está reeligiendo, no asentándose.',
      device:
        'Dispositivo: pool de {pool} workers · sonda {probe} ms · tiempo de reloj {wall} s · motor {engine} · hash de configuración {hash}',
    },
    optimiser: {
      bestTitle: 'Mejor resultado hasta ahora',
      noBestYet: 'Aún no hay configuración puntuada.',
      scoreCurveLabel: 'Progresión de la puntuación',
      equityLabel: 'Capital: mejor conjunto',
      applied: 'Aplicado ✓',
      applyButton: 'Aplicar mejor conjunto',
      newJobButton: 'Iniciar nueva optimización',
      winningParams: 'Parámetros ganadores',
      jobsTitle: 'Trabajos',
      thisInstanceJob: 'Esta estrategia',
      mapTitle: 'Mapa de parámetros',
      axisX: 'Eje X',
      axisY: 'Eje Y',
      swapAxes: 'Intercambiar ejes',
      cellDetail: 'Mejor resultado de {count} combinaciones: los demás parámetros varían.',
      legend: 'Valor de la celda = {metric}, mejor puntuación por celda',
      observedRange: 'Observado {min} – {max}',
      bestTag: 'MEJOR',
      cellLabel: '{x} = {xValue}, {y} = {yValue}: {metric} {score}',
      stripLabel: '{x} = {xValue}: {metric} {score}',
      topSetsTitle: 'Mejores conjuntos',
      allSets: 'Mostrar todas las pruebas',
      hideSets: 'Mostrar menos',
      scatterTitle: 'Puntuación por valor de parámetro',
      showScatter: 'Mostrar dispersión',
      testedLine: '{done} de {total} probadas',
      truncatedNote:
        'Esta ejecución puntuó más de 2.500 pruebas; el mapa guardado conserva las 100 mejores por puntuación.',
      emptyPreTrials:
        'Esta ejecución se registró antes de que existiera el almacenamiento de pruebas, así que no puede construirse un mapa de parámetros a partir de ella.',
      emptyNoTrials:
        'Aún no hay pruebas que mapear. Inicia una búsqueda rápida para llenar el mapa.',
      emptyNoDimensions: 'Esta ejecución no varió parámetros, así que no hay mapa.',
      wfoEmpty:
        'El Mapa de parámetros existe solo para la Búsqueda rápida. Una ejecución walk-forward busca con datos distintos en cada fold, así que no hay un solo mapa. Los ganadores de los folds están en el Centro de control.',
      guideNote:
        'El Mapa de parámetros es una vista de búsqueda rápida: dibuja las pruebas de una búsqueda sobre una ventana de datos. Las ejecuciones walk-forward buscan por fold con datos distintos, así que no existe un solo mapa honesto para ellas.',
      selectedTrial: 'Seleccionado: {params} · {metric} {score}',
      applyTrial: 'Aplicar este conjunto',
      colParams: 'Parámetros',
      colScore: 'Puntuación',
      colTrades: 'Operaciones cerradas',
      colProfitFactor: 'Factor de beneficio',
    },
  },
}
