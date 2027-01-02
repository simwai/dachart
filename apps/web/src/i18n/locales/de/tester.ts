// de messages for the tester area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  title: 'Strategietester',
  togglePanel: 'Strategietester-Panel ein-/ausblenden',
  hide: 'Ausblenden',
  show: 'Einblenden',
  views: 'Ansichten des Strategietesters',
  overview: 'Übersicht',
  tradesTab: 'Liste der Trades',
  engineNote:
    'Was die Engine für diese Kerzen und Einstellungen ausgibt: nur zum Anschauen, keine Messung.',
  closedCandlesNote:
    'Nur geschlossene Kerzen: Signale zählen erst, wenn ihre Kerze geschlossen ist. Ein- und Ausstiege passieren zur Eröffnung der nächsten Kerze. Kein Repainting.',
  closedCandlesShort: 'Nur geschlossene Kerzen · Kein Repainting',
  closedCandlesTitle: 'Nur geschlossene Kerzen',
  closedCandlesAbout: 'Über das Ausführungsmodell',
  closedCandlesClose: 'Schließen',
  openPosition: 'Offene Position',
  openPnl: 'Offener P&L',
  long: 'Long',
  short: 'Short',
  exportLabel: 'Tester-Ergebnis exportieren',
  density: {
    label: 'Tabellendichte',
    comfortable: 'Bequem',
    compact: 'Kompakt',
  },
  optimiserView: {
    label: 'Optimierer-Ansicht',
    control: 'Control Center',
    map: 'Parameter-Map',
  },
  exportClose: 'Exportmenü schließen',
  exportCsvLabel: 'Tester-Ergebnis als CSV exportieren',
  exportPdfLabel: 'Tester-Ergebnis als PDF exportieren',
  notAvailable: 'nicht verfügbar',
  defaultStrategyName: 'Strategie',
  strategyMenuLabel: 'Strategien in diesem Chart',
  strategyCloseMenu: 'Strategienmenü schließen',
  allHidden:
    'Alle Strategien sind ausgeblendet. Blende eine über das Auge in ihrer Chart-Legende wieder ein, um sie hier zu sehen.',
  ratioBasisAnnualised:
    'Auf ein Jahr hochgerechnet, aus den Renditen der Equity-Kurve pro Kerze, mit 365,25 Tagen pro Jahr.',
  ratioBasisPerBar:
    'Pro Kerze, aus den Renditen der Equity-Kurve. Welcher Timeframe im Chart läuft, ist hier nicht bekannt, also wurde nichts auf ein Jahr hochgerechnet.',
  coverage: {
    line: 'Daten: {from} – {to} · {bars} Bars',
    shortfall:
      'Die Quelle hat keine früheren Bars: Dieser Lauf startet am {from}, nach dem Beginn des gewählten Zeitraums.',
  },
  loadingHistory: 'Historie wird geladen…',
  range: {
    help: 'Gezählt werden Trades nach ihrer Einstiegszeit. Die Strategie rechnet vorher trotzdem über die ganze Historie, damit die Indikatoren ihren Anlauf haben. Eine Position, die vor dem Zeitraum eröffnet wurde, zählt nicht mit.',
    menuLabel: 'Zeitraum',
    closeMenu: 'Zeitraum-Menü schließen',
    startLabel: 'Startdatum des Bereichs',
    endLabel: 'Enddatum des Bereichs',
    presets: {
      all: 'Alle',
      '1y': '1J',
      '6m': '6M',
      '3m': '3M',
      '1m': '1M',
      custom: 'Benutzerdefiniert',
    },
    errors: {
      pickBothDates: 'Wähle ein Start- und ein Enddatum.',
      unreadableDates: 'Die angegebenen Daten sind nicht lesbar.',
      startAfterEnd: 'Das Startdatum liegt nach dem Enddatum.',
    },
  },
  properties: {
    openLabel: 'Strategie-Eigenschaften',
    title: 'Eigenschaften',
    close: 'Schließen',
    apply: 'Anwenden & neu berechnen',
    cancel: 'Abbrechen',
    resetAll: 'Auf Skriptwerte zurücksetzen',
    resetRow: '{label} auf den Skriptwert zurücksetzen',
    resetRowShort: 'Zurücksetzen',
    declaredHint: 'Skript: {value}',
    groupTrading: 'Trading',
    groupCosts: 'Kosten',
    initialCapital: 'Startkapital',
    orderSize: 'Ordergröße',
    orderSizeValue: 'Ordergröße (Wert)',
    qtyFixed: 'Kontrakte',
    qtyCash: 'Geldbetrag',
    qtyPercent: '% des Kapitals',
    pyramiding: 'Pyramiding',
    commissionType: 'Kommission (Art)',
    commission: 'Kommission',
    commissionPercent: '% des Orderwerts',
    commissionPerContract: 'Betrag pro Kontrakt',
    commissionPerOrder: 'Betrag pro Order',
    perContract: 'pro Kontrakt',
    perOrder: 'pro Order',
    slippage: 'Slippage',
    ticks: 'Ticks',
    riskFreeRate: 'Risikofreier Zinssatz',
    errors: {
      positive: 'Gib einen Wert über 0 ein.',
      nonNegative: 'Gib 0 oder mehr ein.',
      integer: 'Gib eine ganze Zahl ein.',
      tooLarge: 'Dieser Wert ist zu groß.',
    },
    disclosureLine:
      'Kapital {capital} · Größe {size} · Kommission {commission} · Slippage {slippage}',
    disclosureNote:
      'Dieser Lauf wurde gemessen mit: {line}. Das sind die Werte, die der Lauf tatsächlich verwendet hat, inklusive einer Kommission oder Slippage von null, wo das Skript keine deklariert.',
    fundingNote:
      'Funding ist nicht Teil des Nettogewinns oder der Equity-Kurve. Es wird aus echter Funding-Historie der Börse abgerechnet, bewertet an Kerzenschlüssen, und separat ausgewiesen; wo die Historie einen Trade nicht abdeckt, steht dort nicht verfügbar, nie null.',
  },
  metrics: {
    netProfit: 'Nettogewinn',
    funding: 'Funding',
    netProfitInclFunding: 'Nettogewinn inkl. Funding',
    fundingIncludedTitle: 'Im Nettogewinn inkl. Funding enthalten',
    grossProfit: 'Bruttogewinn',
    grossLoss: 'Bruttoverlust',
    profitFactor: 'Profitfaktor',
    maxDrawdown: 'Max. Drawdown',
    buyAndHoldReturn: 'Buy-&-Hold-Rendite',
    totalClosedTrades: 'Trades gesamt',
    percentProfitable: 'Prozent profitabel',
    winningTrades: 'Gewinntrades',
    losingTrades: 'Verlusttrades',
    avgTrade: 'Ø Trade',
    avgWinningTrade: 'Ø Gewinntrade',
    avgLosingTrade: 'Ø Verlusttrade',
    avgWinLossRatio: 'Ø Gewinn/Verlust-Verhältnis',
    largestWinningTrade: 'Größter Gewinntrade',
    largestLosingTrade: 'Größter Verlusttrade',
    avgBarsInTrade: 'Ø Bars im Trade',
    avgBarsInWinningTrades: 'Ø Bars in Gewinnern',
    avgBarsInLosingTrades: 'Ø Bars in Verlierern',
    cagr: 'CAGR',
    outperformance: 'Outperformance vs. Buy & Hold',
    sharpeRatio: 'Sharpe Ratio',
    sortinoRatio: 'Sortino Ratio',
    calmarRatio: 'Calmar Ratio',
    sternScore: 'STERN Score',
  },
  // One plain explanation per score, opened from the info icon next to
  // its label. Every key under metrics (except fundingIncludedTitle,
  // which is a tooltip, not a score) carries an entry here; a test
  // holds that line.
  metricInfo: {
    openLabel: 'Über {label}',
    close: 'Schließen',
    netProfit:
      'Gewinn oder Verlust aller geschlossenen Trades zusammen. Positiv heißt: Der Lauf hat insgesamt Geld verdient.',
    funding:
      'Das Funding, das auf den Positionen dieses Laufs während ihrer Laufzeit abgerechnet wurde, über alle Trades summiert. Es steckt schon im Nettogewinn inkl. Funding.',
    netProfitInclFunding:
      'Nettogewinn plus das abgerechnete Funding. Das ist das Ergebnis des Laufs, wenn man das Funding der Positionen mitzählt.',
    grossProfit:
      'Die Summe aller Gewinntrades, bevor die Verluste abgezogen werden. Allein sagt die Zahl nichts darüber, ob der Lauf Geld verdient hat.',
    grossLoss:
      'Die Summe aller Verlusttrades, als negative Zahl. Zusammen mit dem Bruttogewinn ergibt sie den Nettogewinn.',
    profitFactor:
      'Bruttogewinn geteilt durch Bruttoverlust. Über 1 überwiegen die Gewinne, unter 1 die Verluste.',
    maxDrawdown:
      'Der größte Rückgang der Equity-Kurve von einem Hoch zu einem späteren Tief, in Geld und in Prozent. Er zeigt die schlimmste Strecke, die man in diesem Lauf hätte aushalten müssen.',
    buyAndHoldReturn:
      'Was einfaches Kaufen an der ersten Kerze und Halten bis zur letzten gebracht hätte, in Prozent. Die Messlatte, die die Strategie schlagen muss.',
    totalClosedTrades:
      'Wie viele Trades der Lauf geschlossen hat. Bei sehr kleinen Zahlen kann der Zufall jede andere Kennzahl hier stark bewegen.',
    percentProfitable:
      'Der Anteil der geschlossenen Trades, die mit Gewinn endeten. Ein hoher Anteil kann trotzdem Geld verlieren, wenn die Verluste größer sind als die Gewinne.',
    winningTrades: 'Wie viele geschlossene Trades mit Gewinn endeten.',
    losingTrades: 'Wie viele geschlossene Trades mit Verlust endeten.',
    avgTrade:
      'Nettogewinn geteilt durch die Zahl der geschlossenen Trades: das durchschnittliche Ergebnis eines Trades in diesem Lauf.',
    avgWinningTrade: 'Der durchschnittliche Gewinn der Gewinntrades.',
    avgLosingTrade: 'Der durchschnittliche Verlust der Verlusttrades, als negative Zahl.',
    avgWinLossRatio:
      'Der durchschnittliche Gewinntrade geteilt durch den durchschnittlichen Verlusttrade. Über 1 ist der durchschnittliche Gewinn größer als der durchschnittliche Verlust.',
    largestWinningTrade:
      'Der einzelne größte Gewinntrade. Liegt er nahe am ganzen Nettogewinn, hängt das Ergebnis an einem Trade.',
    largestLosingTrade: 'Der einzelne größte Verlusttrade.',
    avgBarsInTrade:
      'Wie viele Kerzen ein Trade im Schnitt offen war, von der Einstiegs- bis zur Ausstiegskerze.',
    avgBarsInWinningTrades: 'Wie viele Kerzen ein Gewinntrade im Schnitt offen war.',
    avgBarsInLosingTrades: 'Wie viele Kerzen ein Verlusttrade im Schnitt offen war.',
    cagr: 'Die zusammengesetzte jährliche Wachstumsrate der Equity-Kurve über ihren Zeitraum: das stetige Wachstum pro Jahr, das auf denselben Endwert führt.',
    outperformance:
      'Wie weit die Strategie vor einfachem Kaufen und Halten lag, in Prozentpunkten und in Geld. Negativ heißt: Halten wäre besser gewesen.',
    sharpeRatio:
      'Rendite pro Einheit Schwankung der Equity-Kurve, aus den Renditen pro Kerze. Höher heißt: Die Kurve stieg gleichmäßiger. Schwankungen in beide Richtungen zählen dagegen.',
    sortinoRatio:
      'Wie die Sharpe Ratio, aber nur Schwankungen nach unten zählen als Risiko. Höher heißt: weniger und kleinere Rückgänge für die erreichte Rendite.',
    calmarRatio:
      'Auf ein Jahr gerechnete Rendite geteilt durch den größten Drawdown. Höher heißt mehr Rendite für den schlimmsten Rückgang des Laufs; unter 0 hat der Lauf im Zeitraum Geld verloren.',
    sternScore:
      'Eine Punktzahl von -100 bis 100, gelesen aus dem täglichen Equity-Pfad über das Auswertungsfenster: Sie verbindet das annualisierte Wachstum des Kapitals, seine Schwankungen nach unten und die Tiefe des Drawdowns und traut dem Ergebnis mehr, je mehr Tage das Fenster umfasst. Höher ist besser, ein Lauf mit Verlust punktet unter null. Unter einem Fenster von 20 Tagen wird der Score mit der Wurzel aus der Tageszahl skaliert, √(D/20): Bei 5 Tagen zählt er halb, bei 10 etwa 0,71 seines vollen Werts.',
  },
  // Der erweiterte Teil des STERN-Dialogs: Überschriften, die Legende
  // unter der Formel und die Null-Regeln. Die Formel selbst ist
  // sprachneutrale Mathematik und liegt in src/web/stern-formula.ts;
  // die Legenden-Schlüssel dort (STERN_LEGEND_ENTRIES) und die
  // Null-Schlüssel (STERN_ZERO_RULE_KEYS) benennen die Einträge hier.
  sternInfo: {
    formulaTitle: 'Die Formel',
    legendTitle: 'Symbole und Parameter',
    zeroTitle: 'Wann der Score 0 ist',
    zeroIntro:
      'STERN ist 0, der Lauf ist also nicht bewertbar, sobald einer dieser Fälle eintritt (der Ruin- und der Korrupt-Fall unten punkten stattdessen den Boden, -100):',
    legend: {
      days: 'Die Anzahl der Kalendertage im Auswertungsfenster: jeder UTC-Tag von der ersten bis zur letzten Kerze, ob die Strategie an ihm gehandelt hat oder nicht.',
      equity:
        'Das Kapital am Ende von Tag d: der letzte Equity-Wert dieses UTC-Tages. E_0 ist das Eröffnungskapital des Fensters.',
      r: 'Die Rendite von Tag d: wie weit sich das Kapital über diesen Tag bewegt hat, als Bruchzahl.',
      mar: 'Minimale akzeptable Rendite, MAR = 0: Jede Rendite unter 0 zählt voll, nichts wird verziehen.',
      sigmaDown:
        'Downside Deviation: die Wurzel aus dem Mittel der quadrierten negativen Tagesrenditen, mit der Wurzel aus 365.25 auf ein Jahr gerechnet.',
      cagr: 'Zusammengesetzte jährliche Wachstumsrate: das Wachstum des Kapitals vom Anfang bis zum Ende des Fensters, ausgedrückt als Wachstum pro Jahr über die Tage des Fensters.',
      dd: 'Der Drawdown an Tag t: wie weit das Kapital unter seinem bisherigen Höchststand liegt, als negative Bruchzahl.',
      mdd: 'Maximaler Drawdown: der tiefste Drawdown des Laufs, als positive Bruchzahl.',
      ui: 'Ulcer Index: die Wurzel aus dem Mittel aller quadrierten Tages-Drawdowns, Tiefe und Dauer zählen also zusammen.',
      penalty:
        'Survival Penalty: wächst mit der Drawdown-Tiefe und dem Ulcer Index und teilt den Rohscore.',
      lambda: 'Das Gewicht des Ulcer Index in der Survival Penalty, Lambda = 1.0.',
      mddRef:
        'Referenz-Drawdown, mdd_ref = 0.10 (10%): Ein maximaler Drawdown von 10% addiert genau 1 zur Penalty.',
      uiRef:
        'Referenz-Ulcer-Index, ui_ref = 0.04 (4%): Ein Ulcer Index von 4% addiert genau Lambda zur Penalty.',
      confidence:
        'Confidence: eine Sigmoidfunktion der Tageszahl des Fensters. Bei 20 Tagen ist sie genau 0.5 und nähert sich mit mehr Tagen der 1.',
      raw: 'Der unskalierte Score, bevor die Log-Transformation ihn auf 0 bis 100 begrenzt.',
      periods:
        'Tage pro Jahr: 365.25. Die Annualisierung läuft über die Kalendertage des Fensters, nicht über Trades.',
      factor:
        'Tageszahl-Faktor: Ab einem Fenster von 20 Tagen zählt der Score voll; darunter schrumpft er mit der Wurzel aus der Anzahl gegen 0, bei 5 Tagen auf die Hälfte, bei 10 auf etwa 0,71.',
    },
    zero: {
      window:
        'Das Fenster kann keinen Score tragen: Es berührt weniger als zwei Kalendertage, einer seiner Zeitstempel ist nicht endlich, oder sein Eröffnungskapital ist nicht positiv.',
      growth:
        'Das aufgezinste Wachstum über das Fenster ist nicht positiv (CAGR ist 0 oder negativ), und das Kapital ist nie unter seinen Höchststand gefallen, also gibt es keinen Drawdown, nach dem sich der Lauf reihen liesse.',
      downside:
        'Die Downside Deviation ist praktisch null (kleiner als 0.00000001): Kein Tag schloss tiefer als der Vortag, also gibt es kein Risiko, zu dem das Wachstum ins Verhältnis gesetzt werden könnte.',
      ruin: 'Ein einzelner Tag endet mit dem Kapital bei null oder darunter (1 + r_d ist 0 oder negativ für irgendeinen Tag): Ruin, der Boden von -100.',
      finite:
        'Ein Equity-Wert ist keine endliche Zahl (das punktet -100, den Boden: Korrupte Daten zählen als gescheiterter Lauf, nicht als unbewerteter), oder der Rohscore kommt nicht endlich und positiv heraus.',
    },
  },
  trades: {
    number: '#',
    entry: 'Einstieg',
    side: 'Seite',
    signal: 'Signal',
    entryPrice: 'Einstiegspreis',
    exit: 'Ausstieg',
    exitPrice: 'Ausstiegspreis',
    qty: 'Menge',
    pnl: 'P&L',
    returnPct: 'Rendite',
    cumulativePnl: 'Kum. P&L',
    duration: 'Dauer',
    mae: 'MAE',
    mfe: 'MFE',
    excursionNote:
      'MAE und MFE werden aus den Kerzen zwischen Einstiegs- und Ausstiegs-Bar eines Trades gelesen: MAE ist, wie weit er im schlechtesten Moment gegen dich lief, MFE, wie weit er im besten Moment für dich lief, jeweils in Geld und als Prozent des beim Einstieg gebundenen Kapitals. Sie zeigen die Extreme dieser Bars, keine Tick-Preise.',
    funding: 'Funding',
    showingLast: 'Anzeige der letzten {max} von {total} Trades.',
    noTrades: 'Keine geschlossenen Trades auf diesen Kerzen.',
    showOnChart: 'Diesen Trade im Chart anzeigen',
  },
  split: {
    title: 'Long/Short-Aufteilung',
    metric: 'Kennzahl',
    all: 'Alle',
  },
  monteCarlo: {
    title: 'Monte-Carlo-Simulation',
    methodLabel: 'Methode',
    method: {
      permutation: 'Nur neu ordnen',
      bootstrap: 'Neu ziehen (Bootstrap)',
    },
    methodHelp:
      'Nur neu ordnen behält exakt die Trades, die passiert sind, und ändert nur ihre Reihenfolge: das reine Reihenfolge-Risiko. Neu ziehen zieht die Reihenfolge mit Zurücklegen: Dabei kann der schlimmste Trade doppelt kommen und der beste ganz fehlen, das breitere Bild.',
    pathsLabel: 'Simulationen',
    ruinLabel: 'Ruin-Linie',
    ruinOption: '−{pct} % des Startkapitals',
    runButton: 'Simulation starten',
    reshuffleButton: 'Neu mischen',
    tooFewTrades:
      'Monte Carlo braucht mindestens {min} geschlossene Trades, um etwas auszusagen; dieses Ergebnis hat {count}.',
    blockedNote:
      'Für diesen Lauf nicht verfügbar: Sein aufgezeichnetes Kapital erreicht null oder weniger, damit lassen sich die Trade-Grössen im Verhältnis zum Konto nicht ehrlich lesen.',
    medianFinal: 'Endkapital, Median',
    badCaseFinal: 'Endkapital, schlechter Fall (5. Perzentil)',
    bestCaseFinal: 'Endkapital, guter Fall (95. Perzentil)',
    recordedFinal: 'Endkapital, tatsächlich erreicht',
    maxDrawdownMedian: 'Max. Drawdown, Median',
    maxDrawdownP90: 'Max. Drawdown, schlechter Fall (p90)',
    ruinProbability: 'Ruin-Wahrscheinlichkeit',
    ruinDefinition:
      'Ruin heisst: Das Kapital berührt an irgendeinem Punkt −{pct} % des Startkapitals. Die Linie ist statisch auf das Startkapital bezogen, so wie Prop-Verlustlimits geschrieben sind, und im Chart gestrichelt eingezeichnet.',
    note: 'Die Simulation mischt nur die Trades neu, die tatsächlich passiert sind. Sie zeigt Reihenfolge-Effekte: keine neuen Marktdaten und keine Vorhersage. Jeder Trade behält die Grösse, die er im Verhältnis zum Konto hatte, als er geschlossen wurde.',
    fanLabel: 'Fächer-Chart der simulierten Kapitalverläufe',
    ruinLineLabel: 'Ruin-Linie',
    seedLine: '{paths} Simulationen · Seed {seed}',
  },
  chart: {
    entry: 'Einstieg',
    entryWithR: 'Einstieg {r}R',
    exit: 'Ausstieg',
  },
  wfo: {
    openButton: 'Optimierer',
    backToTester: 'Zurück zum Tester',
    title: 'Walk-Forward-Optimierung',
    titleNeutral: 'Optimierung',
    historyLoadingNote:
      'Die Historie lädt noch — ein Start wartet und läuft auf der vollständigen Historie, sobald sie da ist.',
    deviceNote:
      'Die Optimierung läuft auf Ihrem Gerät, in diesem Tab. Lassen Sie den Tab offen; schläft das Gerät ein, stoppt der Lauf und behält die fertigen Folds.',
    notAvailable: 'nicht verfügbar',
    on: 'an',
    off: 'aus',
    settingsTitle: 'Lauf-Einstellungen',
    helpButtonLabel: 'Erklärung anzeigen: {label}',
    help: {
      cadence:
        'So oft werden die Parameter neu gewählt: Die Historie wird in Abschnitte geteilt, die besten Einstellungen werden auf den bisherigen Daten gesucht und dann im nächsten, noch ungesehenen Abschnitt ehrlich getestet. Ein kürzerer Takt wählt öfter neu, braucht aber mehr Rechenzeit.',
      minTrain:
        'So viele Monate Historie müssen mindestens vorliegen, bevor der erste Testabschnitt starten darf. Mit zu wenig Trainingsdaten wäre die Auswahl der besten Parameter eher Zufall als Erkenntnis.',
      score:
        'Nach dieser Kennzahl werden die Parameter im Training gerankt: Gewinner eines Abschnitts ist die Einstellung mit dem besten Score. STERN bestraft wenige Trades, Calmar setzt den Gewinn ins Verhältnis zum grössten Rücksetzer.',
      validation:
        'Walk-Forward testet jede Einstellung auf Daten, die bei ihrer Auswahl noch nicht bekannt waren. Das ist der ehrliche Test. Ein Einzelfenster optimiert und bewertet auf denselben Daten; sein Ergebnis sieht fast immer besser aus, als es ist.',
      search:
        'So sucht der Optimierer im Parameterraum: Bayes probiert gezielt dort, wo gute Werte wahrscheinlich sind. Raster testet jede Kombination durch, Zufall zieht Stichproben.',
      budget:
        'So viele Parameter-Kombinationen darf die Suche pro Abschnitt (Fold) ausprobieren. Mehr Auswertungen finden eher bessere Werte, dauern aber länger.',
      seed: 'Startwert für die Zufallsteile der Suche. Mit demselben Seed zieht die Suche dieselben Stichproben, der Lauf ist also wiederholbar; ein anderer Seed ergibt eine andere Stichprobe.',
      step: 'In diesen Schritten probiert der Optimierer die Werte zwischen Min und Max. Fibonacci-Schritte werden zu den grossen Werten hin gröber; das spart Auswertungen bei langen Zeiträumen.',
    },
    cadenceLabel: 'Neuwahl-Takt',
    cadence: { week: '1 Woche', month: '1 Monat', quarter: '3 Monate' },
    minTrainLabel: 'Mindest-Training (Monate)',
    scoreLabel: 'Auswahl-Score',
    gateLabel: 'Fold-Gate: ein Fold handelt nur, wenn sein Trainings-Score > 0 ist',
    gateHint:
      'Mit STERN wird der Score eines Trainingsfensters unter 20 geschlossenen Trades mit √(n/20) skaliert; ein dünnes Fenster passiert das Gate also nur mit einem klar positiven Score.',
    axesTitle: 'Validierung und Suche',
    presetQuick: 'Schnelle Optimierung',
    presetWalkForward: 'Walk-Forward-Validierung',
    presetCustom: 'Benutzerdefiniert',
    presetCaption: 'Voreinstellung',
    presetApplied: 'Voreinstellung übernommen: {preset} ({validation} · {search})',
    validationLabel: 'Validierung',
    validationWalkForward: 'Walk-Forward',
    validationSingle: 'Einzelfenster',
    searchLabel: 'Suche',
    searchBayesian: 'Bayes',
    searchGrid: 'Raster',
    searchRandom: 'Zufall',
    budgetLabel: 'Auswertungen pro Fold',
    seedLabel: 'Seed',
    axesNote:
      'Die Suche findet Parameter; nur Walk-Forward validiert sie. Ein Einzelfenster-Ergebnis ist ein Kandidat, keine Validierung.',
    budgetLineSearch: '{budget} Auswertungen pro Fold × {folds} Folds = {evaluations} Auswertungen',
    hardStopBudget:
      'Zu viele Auswertungen: {evaluations} (Limit {limit}). Senken Sie vor dem Start das Budget pro Fold.',
    startButtonSingle: 'Optimierung starten',
    trialOfTotal: 'Trial {done} von {total}',
    trialOnly: 'Trial {done}',
    progressBestTrades: 'aus {count} geschlossenen Trades',
    candidateLabel: 'Kandidat — gesucht, nicht validiert',
    candidateNote:
      'Ein Fenster, kein Out-of-Sample-Abschnitt: Das zeigt, was die Suche gefunden hat, nicht, was die Parameter auf Daten verdienen, auf denen sie nicht ausgewählt wurden.',
    candidateResultsTitle: 'Einzelfenster (Kandidat)',
    searchRecordTitle: 'Such-Protokoll',
    validateButton: 'Mit Walk-Forward validieren',
    exhaustiveTag: 'vollständiges Raster',
    paramSets: {
      historyTitle: 'Lauf-Historie',
      namedTitle: 'Meine Sets',
      apply: 'Anwenden',
      runTypeOptimisation: 'Optimierung',
      runTypeWalkForward: 'Walk-Forward',
      tradesSuffix: '{count} Trades',
      rename: 'Umbenennen',
      delete: 'Löschen',
      saveNamePlaceholder: 'Name des Sets',
      save: 'Speichern',
      cancel: 'Abbrechen',
      saveAsSet: 'Als Set speichern',
      saveFailed: 'Das Set konnte nicht gespeichert werden. Bitte erneut versuchen.',
      communityChampion: 'Dein Lauf hält jetzt den Community-Best-Wert für dieses Symbol.',
    },
    convergenceTitle: 'Such-Konvergenz — bester Trainings-Score nach Auswertung',
    spaceTitle: 'Parameterraum',
    inSpace: 'Im Raum',
    valuesLabel: 'Werte: {values}',
    minLabel: 'Min',
    maxLabel: 'Max',
    stepLabel: 'Schritt',
    stepLinear: 'Linear',
    stepFibonacci: 'Fibonacci',
    fixedAtLabel: 'Fixiert auf {value}',
    categoricalNote:
      'Kategorische Inputs laufen mit ihrer vollen Optionsliste oder bleiben auf einen Wert fixiert; ein fixierter kategorischer Input ist in jedem Ergebnis als eine Lesart gekennzeichnet.',
    notInSpaceTitle: 'Nicht im Raum',
    booleansTitle: 'Boolesche Inputs',
    testPairButton: 'An/Aus testen',
    pairResult: 'An {on} · Aus {off} · Δ {delta}',
    pairUnscoreable: 'Das Paar konnte mit dem Score des Laufs nicht bewertet werden.',
    budgetLine: '{combinations} Kombinationen × {folds} Folds = {evaluations} Auswertungen',
    estimateAbout: 'Schätzung aus einem Probe-Lauf auf diesem Gerät: etwa {time}.',
    softWarning:
      'Grosser Raum: {evaluations} Auswertungen. Das dauert auf diesem Gerät eine Weile.',
    hardStop:
      'Zu viele Auswertungen: {evaluations} (Limit {limit}). Vergröbern Sie vor dem Start die grösste Dimension ({title}).',
    coarsenButton: '{title} vergröbern',
    auditDefaultOutside:
      'Der Standardwert von {title} liegt ausserhalb seines Bereichs; passen Sie den Bereich vor dem Start an.',
    auditTooManyValues: '{title} würde {count} Werte erzeugen (max. {max}).',
    auditNoDimensions: 'Fügen Sie mindestens eine Dimension zum Raum hinzu.',
    autoFitNote: 'Standard-Raum auf das Auswertungsbudget von {limit} verkleinert:',
    autoFitLine: '{title}: {from} → {to} Werte',
    droppedEmptyLine: '{title} erzeugte keine Werte und wurde aus dem Raum gelassen.',
    presentationTag: 'Darstellung',
    multipleTesting:
      'Jede Kombination ist ein weiteres Los in derselben Lotterie. Bei {count} Kombinationen pro Fold sehen einige im Trainingsfenster allein durch Zufall gut aus. Das Walk-Forward-Ergebnis ist die Out-of-Sample-Bilanz des Verfahrens — kein Beweis, dass die gewinnenden Parameter die richtigen sind, und ein grosser Raum macht die Trainingswerte weniger glaubwürdig, nicht mehr.',
    randomnessWarning:
      'Dieses Skript scheint Zufall zu verwenden; Walk-Forward-Ergebnisse lassen sich möglicherweise nicht exakt reproduzieren.',
    tooShort:
      'Das Datenfenster umfasst {span} Monate; ein expandierendes WFO mit {min} Monaten Mindest-Training braucht mindestens {needed}.',
    probeFailed: 'Die Strategie konnte nicht ausgeführt werden: {message}',
    startButton: 'Walk-Forward starten',
    progressLine: 'Fold {done} von {total} · {candidates} Auswertungen fertig',
    elapsed: 'Verstrichen {time}',
    remaining: 'noch etwa {time}',
    cancelButton: 'Abbrechen',
    closeKeepsJob:
      'Diese Ansicht zu schließen verliert den Lauf nicht: Sein Fortschritt bleibt auf diesem Gerät gespeichert und er wird beim Zurückkehren fortgesetzt.',
    jobsTitle: 'Läufe auf diesem Gerät',
    jobRunning: 'läuft',
    jobPaused: 'pausiert',
    jobCancelling: 'abgebrochen, wird abgeschlossen',
    jobBest: 'bester {best}',
    jobBestSoFar: 'bisher bester {best}',
    jobBestFold: 'bester im Fold {best}',
    rateLine: '{rate} Auswertungen/Min. · noch {remaining} Auswertungen',
    jobResumeButton: 'Fortsetzen',
    jobPauseButton: 'Pausieren',
    jobInstanceBusy: 'Für diese Strategie ist bereits ein Lauf aktiv. Er steht unter „Läufe".',
    closeCancelsRun: 'Diese Ansicht zu schließen bricht den Lauf ab.',
    applyNote:
      'Während dieses Laufs wird jede neue beste Konfiguration in dem Moment in die Einstellungen dieses Skripts übernommen, in dem sie gefunden wird — die Einstellungen tragen immer die beste bis dahin gefundene Konfiguration, auch bei einem Abbruch.',
    applyOverwriteWarning:
      'Die Einstellungen dieses Skripts weichen von seinen Standardwerten ab. Während dieses Laufs überschreibt jede neue beste Konfiguration deine aktuellen Werte in dem Moment, in dem sie gefunden wird — „Auf Standardwerte zurücksetzen“ in den Einstellungen stellt die deklarierten Werte des Skripts wieder her.',
    jobBlockedNote:
      'Für dieses Skript läuft bereits ein Optimierungs-Job: {job}. Ein Job pro Skript — du findest ihn unter dem Tab „Läufe“ und kannst ihn dort abbrechen.',
    jobLabel: '{title} · {validation} · {search}',
    appliedSearchBest:
      'In die Einstellungen dieses Skripts übernommen: die beste Konfiguration der Suche.',
    appliedSearchBestCancelled:
      'Abgebrochen — in die Einstellungen dieses Skripts übernommen: die beste bis dahin gefundene Konfiguration.',
    appliedFinalFold:
      'In die Einstellungen dieses Skripts übernommen: die Gewinn-Konfiguration des letzten Folds (Fold {fold}), der Gewinner des aktuellen Regimes.',
    appliedFinalFoldCancelled:
      'Abgebrochen — in die Einstellungen dieses Skripts übernommen: die Gewinn-Konfiguration des letzten abgeschlossenen Folds (Fold {fold}).',
    appliedEarlierFold:
      'In die Einstellungen dieses Skripts übernommen: die Gewinn-Konfiguration von Fold {fold} — der letzte Fold hat keinen Gewinner ergeben, also bleibt diese Konfiguration bestehen.',
    appliedNone:
      'Keine Konfiguration übernommen: Der letzte Fold hat keinen Gewinner ergeben, die Einstellungen bleiben unverändert.',
    cancelledNoBest:
      'Abgebrochen, bevor eine Konfiguration bewertet werden konnte — die Einstellungen bleiben unverändert.',
    headlineNote:
      'Schlagzeile: nur die zusammengesetzte Out-of-Sample-Bilanz. Trainings-Scores wählen die Parameter; sie sind nicht das Ergebnis.',
    stitchedTitle: 'Walk-Forward (zusammengesetzt, Out-of-Sample)',
    staticTitle: 'Statisch (Standardwerte), volles Fenster',
    foldTableTitle: 'Folds — das Neuwahl-Protokoll',
    stabilityTitle: 'Parameter-Stabilität',
    stabilityLine: '{title}: {entries} · häufigster Wert gewinnt {share} der Folds',
    stabilityNoData: '{title}: keine gemessenen Folds',
    disclosureTitle: 'Offenlegung',
    exportCsv: 'CSV exportieren',
    newRunButton: 'Raum bearbeiten / neuer Lauf',
    storedTitle: 'Auf diesem Gerät gespeichert',
    storedNote:
      'Ergebnisse werden nur auf diesem Gerät gespeichert und nie hochgeladen. Auf einem anderen Gerät zeigt das Layout die Zusammenfassung und bietet einen lokalen Neu-Lauf an.',
    storedLine: '{date} · {folds} von {total} Folds · Netto {pct}',
    runsTab: 'Läufe',
    newTab: 'Neu',
    runsEmpty: 'Noch keine Walk-Forward-Läufe auf diesem Gerät. Lege einen unter „Neu“ an.',
    coverageComplete: 'vollständig',
    coverageCancelled: 'abgebrochen',
    colFold: 'Fold',
    colTrainWindow: 'Trainingsfenster',
    colOosWindow: 'Out-of-Sample',
    colWinner: 'Gewinnende Parameter',
    colTrainScore: 'Trainings-Score (Auswahl)',
    colGate: 'Gate',
    colOosNet: 'OOS-Netto',
    colOosNetPct: 'OOS-Netto %',
    colOosTrades: 'Trades',
    colOosWinRate: 'Trefferquote',
    colOosDrawdown: 'Max. Drawdown',
    colOosStern: 'STERN',
    colOosCalmar: 'Calmar',
    colFunding: 'Funding',
    colFlags: 'Markierungen',
    colMetric: 'Kennzahl',
    colValue: 'Wert',
    colDirection: 'Seite',
    colEntryTime: 'Einstieg',
    colEntryPrice: 'Einstiegspreis',
    colExitTime: 'Ausstieg',
    colExitPrice: 'Ausstiegspreis',
    colQty: 'Menge',
    colPnl: 'P&L',
    flagPartial: 'teilweise',
    flagGateBlocked: 'gate-blockiert',
    flagScoreUndefined: 'score-undefiniert',
    flagFailed: 'fehlgeschlagen',
    flagTrainTooShort: 'training-zu-kurz',
    gatePassed: 'bestanden',
    metricNet: 'Nettogewinn',
    metricNetPct: 'Nettogewinn %',
    metricTrades: 'Geschlossene Trades',
    metricWinRate: 'Trefferquote',
    metricDrawdown: 'Max. Drawdown',
    metricProfitFactor: 'Profitfaktor',
    metricStern: 'STERN',
    metricCalmar: 'Calmar',
    metricFunding: 'Funding (gesamt)',
    fundingPartial: 'bekannt für {covered} von {total} Folds',
    exportTitle: 'Walk-Forward-Optimierung — Export',
    exportClassWf:
      'Klasse: Walk-Forward (zusammengesetzt, Out-of-Sample); das statische Standard-Ergebnis folgt als eigener Block.',
    tradesTitle: 'Zusammengesetzte Out-of-Sample-Trades',
    disclosure: {
      strategy: 'Strategie: {title} (Skript-Hash {hash})',
      market: 'Symbol: {symbol} · Zeitrahmen: {timeframe} · Quelle: {source}',
      dataWindow: 'Datenfenster: {window} · {bars} Kerzen',
      method:
        'Modus: expandierend · Takt: {cadence} · Mindest-Training: {minTrain} Monate · Score: {score} · Fold-Gate: {gate}',
      coverage: 'Folds: {measured} gemessen von {total} · Abdeckung: {state}',
      dimension: 'Im Raum: {title}: {values}',
      categoricalFixed: 'Kategorisch fixiert: {title} = "{value}" (eine Lesart)',
      inputFixed: 'Fixiert: {title} = {value}',
      booleanUntested: 'Boolean auf Standard fixiert: {title} (nie paar-getestet)',
      booleanTested:
        'Boolean paar-getestet: {title}: Δ {delta} {score} (in diesem Lauf auf Standard fixiert)',
      properties: 'Eigenschaften: {properties}',
      fundingBasis:
        'Funding: echte Funding-Historie der Börse, an Kerzenschlüssen bewertet, pro Fold ausgewiesen. Die Auswahl-Scores enthalten kein Funding (Engine-Kennzahlen).',
      boundaries:
        'Folds starten flach; Trades über eine Fold-Grenze hinweg sind ausgeschlossen; die Fold-Grössung folgt dem eigenen Equity-Pfad des Fold-Laufs; Trainings-Scores nutzen nur geschlossene Trades, an der Fold-Grenze geschnitten (keine Out-of-Sample-Daten in irgendeinem Trainings-Score).',
      droppedTail:
        'Ein letztes Out-of-Sample-Fenster unter einem Tag wurde verworfen; das Datenende oben ist das wirksame Ende.',
      stability:
        'Der Gewinner wechselte in {changed} von {measured} Folds; das Verfahren wählt neu, statt sich zu setzen.',
      device:
        'Gerät: Pool mit {pool} Workern · Probe {probe} ms · Laufzeit {wall} s · Engine {engine} · Config-Hash {hash}',
    },
    optimiser: {
      bestTitle: 'Bestes Ergebnis bisher',
      noBestYet: 'Noch keine bewertete Konfiguration.',
      scoreCurveLabel: 'Score-Verlauf',
      equityLabel: 'Equity — bestes Set',
      applied: 'Angewendet ✓',
      applyButton: 'Bestes Set übernehmen',
      newJobButton: 'Neue Optimierung starten',
      winningParams: 'Gewinnende Parameter',
      jobsTitle: 'Jobs',
      thisInstanceJob: 'Diese Strategie',
      mapTitle: 'Parameter-Map',
      axisX: 'X-Achse',
      axisY: 'Y-Achse',
      swapAxes: 'Achsen tauschen',
      cellDetail: 'Bestes Ergebnis aus {count} Kombinationen — die übrigen Parameter variieren.',
      legend: 'Zellwert = {metric}, bester Score je Zelle',
      observedRange: 'Beobachtet {min} – {max}',
      bestTag: 'BEST',
      cellLabel: '{x} = {xValue}, {y} = {yValue}: {metric} {score}',
      stripLabel: '{x} = {xValue}: {metric} {score}',
      topSetsTitle: 'Top-Sets',
      allSets: 'Alle Trials ansehen',
      hideSets: 'Weniger anzeigen',
      scatterTitle: 'Score nach Parameterwert',
      showScatter: 'Scatter anzeigen',
      testedLine: '{done} von {total} getestet',
      truncatedNote:
        'Dieser Lauf hat mehr als 2.500 Trials bewertet; die gespeicherte Map behält die Top 100 nach Score.',
      emptyPreTrials:
        'Dieser Lauf wurde vor der Trial-Speicherung aufgezeichnet, daher kann aus ihm keine Parameter-Map gebaut werden.',
      emptyNoTrials:
        'Noch keine Trials für die Map. Starte eine Schnelle Suche, um die Map zu füllen.',
      emptyNoDimensions: 'Dieser Lauf hat keine Parameter variiert, daher gibt es keine Map.',
      wfoEmpty:
        'Die Parameter-Map gibt es nur für die Schnelle Suche. Ein Walk-Forward-Lauf sucht pro Fold auf anderen Daten — es gibt keine einzige Karte. Die Fold-Gewinner stehen im Control Center.',
      guideNote:
        'Die Parameter-Map ist eine Ansicht der Schnellen Suche: Sie zeichnet die Trials einer Suche über ein Datenfenster. Walk-Forward-Läufe suchen pro Fold auf anderen Daten, daher gibt es für sie keine einzige ehrliche Karte.',
      selectedTrial: 'Ausgewählt: {params} · {metric} {score}',
      applyTrial: 'Dieses Set übernehmen',
      colParams: 'Parameter',
      colScore: 'Score',
      colTrades: 'Geschlossene Trades',
      colProfitFactor: 'Profitfaktor',
    },
  },
}
