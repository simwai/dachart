import { z } from 'zod'

import { type RoadmapFeature } from './roadmap-feature.interface.js'

export const roadmapFeatureStatusSchema = z.enum(['planned', 'in-progress', 'shipped'])

export type RoadmapFeatureStatus = z.infer<typeof roadmapFeatureStatusSchema>

// The curated list behind the public roadmap on the landing page. The
// human-readable master with the internal notes lives in
// ~/workspace/your_files/dachart-roadmap/STARTLISTE.md; the two must
// agree. Order is display order: votable entries first, shipped last.
export const ROADMAP_FEATURES: readonly RoadmapFeature[] = [
  {
    id: 'monte-carlo-simulation',
    status: 'shipped',
    titleEn: 'Monte Carlo Simulation',
    titleDe: 'Monte-Carlo-Simulation',
    titleEs: 'Simulación de Monte Carlo',
    titleHi: 'मोंटे कार्लो सिमुलेशन',
    descriptionEn:
      'Shuffle your trade results thousands of times and see the spread of outcomes — median, bad case, and the risk of ruin, instead of one lucky or unlucky order.',
    descriptionDe:
      'Die eigenen Trade-Ergebnisse tausendfach neu mischen und die Bandbreite der Ausgänge sehen — Median, schlechter Fall und Ruin-Wahrscheinlichkeit, statt einer einzigen glücklichen oder unglücklichen Reihenfolge.',
    descriptionEs:
      'Mezcla los resultados de tus operaciones miles de veces y observa el abanico de resultados: la mediana, el caso desfavorable y el riesgo de ruina, en lugar de un único orden afortunado o desafortunado.',
    descriptionHi:
      'अपने ट्रेड परिणामों को हज़ारों बार फेरबदल करके देखें और परिणामों का फैलाव देखें — माध्यिका, बुरा मामला और बर्बादी का जोखिम, किसी एक भाग्यशाली या दुर्भाग्यपूर्ण क्रम के बजाय।',
  },
  {
    id: 'panel-api',
    status: 'planned',
    titleEn: 'Panel API — your own panels in DaChart',
    titleDe: 'Panel-API — eigene Panels in DaChart',
    titleEs: 'API de paneles: tus propios paneles en DaChart',
    titleHi: 'पैनल API — DaChart में आपके अपने पैनल',
    descriptionEn:
      'Build your own panel or widget for the DaChart layout, and install panels other users built.',
    descriptionDe:
      'Eigene Panels oder Widgets für das DaChart-Layout bauen und Panels installieren, die andere Nutzer gebaut haben.',
    descriptionEs:
      'Crea tu propio panel o widget para el diseño de DaChart e instala paneles que otros usuarios hayan creado.',
    descriptionHi:
      'DaChart लेआउट के लिए अपना खुद का पैनल या विजेट बनाएं और दूसरे उपयोगकर्ताओं के बनाए पैनल इंस्टॉल करें।',
  },
  {
    id: 'agentic-imports',
    status: 'in-progress',
    titleEn: 'Agentic imports — your assistant moves your stuff',
    titleDe: 'Agenten-Importe — dein Assistent zieht dein Zeug um',
    titleEs: 'Importaciones con agentes: tu asistente traslada tus cosas',
    titleHi: 'एजेंटिक इम्पोर्ट — आपका असिस्टेंट आपका सामान ले आता है',
    descriptionEn:
      'Tell your AI assistant to bring your Pine scripts, watchlists and layouts over from the tool you use today — it does the moving through the MCP tools DaChart already provides.',
    descriptionDe:
      'Sag deinem KI-Assistenten, er soll deine Pine-Skripte, Watchlists und Layouts aus deinem heutigen Tool herüberholen — er macht den Umzug über die MCP-Tools von DaChart.',
    descriptionEs:
      'Pide a tu asistente de IA que traiga tus scripts de Pine, tus listas de seguimiento y tus diseños desde la herramienta que usas hoy: hace el traslado con las herramientas MCP que DaChart ya ofrece.',
    descriptionHi:
      'अपने AI असिस्टेंट से कहें कि वह आपके Pine स्क्रिप्ट, वॉचलिस्ट और लेआउट उस टूल से ले आए जिसका आप आज उपयोग करते हैं — वह यह स्थानांतरण उन MCP टूल्स के ज़रिए करता है जो DaChart पहले से उपलब्ध कराता है।',
  },
  {
    id: 'data-source-api',
    status: 'in-progress',
    titleEn: 'Data Source API — contribute a market data source',
    titleDe: 'Data-Source-API — eine Marktdaten-Quelle beisteuern',
    titleEs: 'API de fuentes de datos: aporta una fuente de datos de mercado',
    titleHi: 'डेटा सोर्स API — बाज़ार डेटा स्रोत का योगदान दें',
    descriptionEn:
      'Connect a market data source DaChart does not have yet — new sources are contributed as code adapters and arrive with a DaChart release.',
    descriptionDe:
      'Eine Marktdaten-Quelle anbinden, die DaChart noch nicht hat — neue Quellen werden als Code-Adapter beigesteuert und kommen mit einem DaChart-Release.',
    descriptionEs:
      'Conecta una fuente de datos de mercado que DaChart aún no tenga: las fuentes nuevas se aportan como adaptadores de código y llegan con una versión de DaChart.',
    descriptionHi:
      'ऐसा बाज़ार डेटा स्रोत जोड़ें जो DaChart के पास अभी नहीं है — नए स्रोत कोड एडेप्टर के रूप में योगदान किए जाते हैं और DaChart के किसी रिलीज़ के साथ आते हैं।',
  },
  {
    id: 'chart-events',
    status: 'planned',
    titleEn: 'Events on the chart — earnings, dividends, splits',
    titleDe: 'Events im Chart — Earnings, Dividenden, Splits',
    titleEs: 'Eventos en el gráfico: resultados, dividendos y splits',
    titleHi: 'चार्ट पर इवेंट — आय, डिविडेंड, स्प्लिट',
    descriptionEn:
      'See earnings, dividends and splits as markers on stock charts, and economic events on crypto charts — toggle them on or off per chart.',
    descriptionDe:
      'Earnings, Dividenden und Splits als Marker auf Aktien-Charts sehen und Wirtschafts-Events auf Krypto-Charts — pro Chart ein- oder ausschaltbar.',
    descriptionEs:
      'Consulta resultados, dividendos y splits como marcadores en los gráficos de acciones, y eventos económicos en los gráficos de criptomonedas, activables o desactivables por gráfico.',
    descriptionHi:
      'स्टॉक चार्ट पर आय, डिविडेंड और स्प्लिट को मार्कर के रूप में देखें, और क्रिप्टो चार्ट पर आर्थिक इवेंट — प्रत्येक चार्ट के लिए चालू या बंद किए जा सकते हैं।',
  },
  {
    id: 'paper-trading',
    status: 'in-progress',
    titleEn: 'Paper trading that runs while you sleep',
    titleDe: 'Paper Trading, das läuft, während du schläfst',
    titleEs: 'Paper trading que sigue funcionando mientras duermes',
    titleHi: 'पेपर ट्रेडिंग जो आपके सोते समय भी चलती रहती है',
    descriptionEn:
      'Your strategies keep trading on a virtual account around the clock — server-side, on real prices, with the same costs and funding as the tester.',
    descriptionDe:
      'Deine Strategien handeln rund um die Uhr auf einem virtuellen Konto weiter — serverseitig, auf echten Preisen, mit denselben Kosten und demselben Funding wie im Tester.',
    descriptionEs:
      'Tus estrategias siguen operando en una cuenta virtual las 24 horas, en el servidor, con precios reales y con los mismos costes y financiación que el probador.',
    descriptionHi:
      'आपकी रणनीतियाँ एक वर्चुअल खाते पर चौबीसों घंटे चलती रहती हैं — सर्वर पर, वास्तविक कीमतों के साथ, और टेस्टर जैसी ही लागतों और फ़ंडिंग के साथ।',
  },
  {
    id: 'live-execution',
    status: 'planned',
    titleEn: 'Live execution with your own exchange keys',
    titleDe: 'Live-Ausführung mit deinen eigenen Exchange-Keys',
    titleEs: 'Ejecución en vivo con tus propias claves de exchange',
    titleHi: 'आपकी अपनी एक्सचेंज कुंजियों के साथ लाइव निष्पादन',
    descriptionEn:
      'The same strategies, trading live through your own exchange account — your keys, your limits, a stop button that halts new trades.',
    descriptionDe:
      'Dieselben Strategien, live über dein eigenes Exchange-Konto — deine Keys, deine Limits, ein Stopp-Knopf, der neue Trades anhält.',
    descriptionEs:
      'Las mismas estrategias, operando en vivo a través de tu propia cuenta de exchange: tus claves, tus límites y un botón de parada que detiene las operaciones nuevas.',
    descriptionHi:
      'वही रणनीतियाँ, आपके अपने एक्सचेंज खाते के माध्यम से लाइव ट्रेडिंग — आपकी कुंजियाँ, आपकी सीमाएँ, और एक स्टॉप बटन जो नए ट्रेड रोक देता है।',
  },
  {
    id: 'parameter-sets',
    status: 'in-progress',
    titleEn: 'Parameter sets — re-apply any optimisation',
    titleDe: 'Parameter-Sets — jede Optimierung wieder anwenden',
    titleEs: 'Conjuntos de parámetros: vuelve a aplicar cualquier optimización',
    titleHi: 'पैरामीटर सेट — किसी भी ऑप्टिमाइज़ेशन को फिर से लागू करें',
    descriptionEn:
      'Every finished optimisation and walk-forward run keeps its winning parameters on your account. Load the last one from the script settings, or apply any older run from the optimiser — on any chart of the same script.',
    descriptionDe:
      'Jede abgeschlossene Optimierung und jeder Walk-Forward-Lauf behält seine Gewinner-Parameter in deinem Konto. Lade den letzten Stand aus den Script-Einstellungen oder wende einen älteren Lauf aus dem Optimierer an — auf jedem Chart desselben Scripts.',
    descriptionEs:
      'Cada optimización y cada ejecución de walk-forward terminada guarda sus parámetros ganadores en tu cuenta. Carga la última desde los ajustes del script o aplica cualquier ejecución anterior desde el optimizador, en cualquier gráfico del mismo script.',
    descriptionHi:
      'हर पूरी हुई ऑप्टिमाइज़ेशन और वॉक-फ़ॉरवर्ड रन अपने विजेता पैरामीटर आपके खाते में रखती है। स्क्रिप्ट सेटिंग्स से सबसे हाल की रन लोड करें, या ऑप्टिमाइज़र से कोई भी पुरानी रन लागू करें — उसी स्क्रिप्ट के किसी भी चार्ट पर।',
  },
  {
    id: 'funding-aware-tester',
    status: 'shipped',
    titleEn: 'Strategy tester with real funding',
    titleDe: 'Strategy-Tester mit echtem Funding',
    titleEs: 'Probador de estrategias con financiación real',
    titleHi: 'वास्तविक फ़ंडिंग वाला स्ट्रैटेजी टेस्टर',
    descriptionEn:
      'Funding rates are booked into every tester result — never silently counted as zero where the data has a gap.',
    descriptionDe:
      'Funding-Raten werden in jedes Tester-Ergebnis gebucht — und bei Datenlücken nie still als null gezählt.',
    descriptionEs:
      'Las tasas de financiación se registran en cada resultado del probador, y nunca se cuentan silenciosamente como cero cuando los datos tienen un hueco.',
    descriptionHi:
      'फ़ंडिंग दरें हर टेस्टर परिणाम में दर्ज की जाती हैं — और जहाँ डेटा में अंतर हो, वहाँ उन्हें चुपचाप शून्य कभी नहीं गिना जाता।',
  },
  {
    id: 'stern-calmar-scores',
    status: 'shipped',
    titleEn: 'STERN and Calmar scores',
    titleDe: 'STERN- und Calmar-Scores',
    titleEs: 'Puntuaciones STERN y Calmar',
    titleHi: 'STERN और Calmar स्कोर',
    descriptionEn:
      'Two honest scores on every tester result, with the full formula one click away — no black box.',
    descriptionDe:
      'Zwei ehrliche Scores auf jedem Tester-Ergebnis, mit der vollständigen Formel einen Klick entfernt — keine Blackbox.',
    descriptionEs:
      'Dos puntuaciones honestas en cada resultado del probador, con la fórmula completa a un clic de distancia: sin caja negra.',
    descriptionHi: 'हर टेस्टर परिणाम पर दो ईमानदार स्कोर, पूरी फ़ॉर्मूला एक क्लिक दूर — कोई ब्लैक बॉक्स नहीं।',
  },
  {
    id: 'mcp-server',
    status: 'shipped',
    titleEn: 'MCP server — your AI assistant can drive DaChart',
    titleDe: 'MCP-Server — dein KI-Assistent kann DaChart steuern',
    titleEs: 'Servidor MCP: tu asistente de IA puede manejar DaChart',
    titleHi: 'MCP सर्वर — आपका AI असिस्टेंट DaChart चला सकता है',
    descriptionEn:
      '17 tools let an MCP-capable assistant open charts, build layouts and read your results.',
    descriptionDe:
      '17 Tools, mit denen ein MCP-fähiger Assistent Charts öffnen, Layouts bauen und deine Ergebnisse lesen kann.',
    descriptionEs:
      '17 herramientas permiten que un asistente compatible con MCP abra gráficos, cree diseños y lea tus resultados.',
    descriptionHi: '17 टूल MCP-सक्षम असिस्टेंट को चार्ट खोलने, लेआउट बनाने और आपके परिणाम पढ़ने देते हैं।',
  },
  {
    id: 'share-links',
    status: 'shipped',
    titleEn: 'Share links for layouts and results',
    titleDe: 'Share-Links für Layouts und Ergebnisse',
    titleEs: 'Enlaces para compartir diseños y resultados',
    titleHi: 'लेआउट और परिणामों के लिए शेयर लिंक',
    descriptionEn:
      'Send someone a link to a chart or a result — they see the numbers, never your script source.',
    descriptionDe:
      'Schick jemandem einen Link auf einen Chart oder ein Ergebnis — er sieht die Zahlen, nie deinen Skript-Quelltext.',
    descriptionEs:
      'Envía a alguien un enlace a un gráfico o a un resultado: verá las cifras, nunca el código fuente de tu script.',
    descriptionHi: 'किसी को चार्ट या परिणाम का लिंक भेजें — वे आंकड़े देखेंगे, आपकी स्क्रिप्ट का स्रोत कोड कभी नहीं।',
  },
  {
    id: 'guest-mode',
    status: 'shipped',
    titleEn: 'Guest mode — no account needed',
    titleDe: 'Gast-Modus — kein Konto nötig',
    titleEs: 'Modo invitado: no necesitas cuenta',
    titleHi: 'गेस्ट मोड — खाते की ज़रूरत नहीं',
    descriptionEn:
      'Open the app and chart right away. Your work stays in your browser and moves into your account when you sign up.',
    descriptionDe:
      'App öffnen und sofort loslegen. Deine Arbeit bleibt in deinem Browser und zieht beim Registrieren in dein Konto um.',
    descriptionEs:
      'Abre la app y empieza a graficar de inmediato. Tu trabajo permanece en tu navegador y pasa a tu cuenta cuando te registras.',
    descriptionHi:
      'ऐप खोलें और तुरंत चार्टिंग शुरू करें। आपका काम आपके ब्राउज़र में रहता है और साइन अप करने पर आपके खाते में चला जाता है।',
  },
  {
    id: 'walk-forward-analysis',
    status: 'shipped',
    titleEn: 'Walk-Forward Analysis',
    titleDe: 'Walk-Forward-Analyse',
    titleEs: 'Análisis walk-forward',
    titleHi: 'वॉक-फ़ॉरवर्ड विश्लेषण',
    descriptionEn:
      'Optimise on past data, then test on data the optimiser never saw — repeated window by window, so you see whether the parameters hold up or were just fitted to history.',
    descriptionDe:
      'Auf vergangenen Daten optimieren und dann auf Daten testen, die der Optimierer nie gesehen hat — Fenster für Fenster, damit sichtbar wird, ob die Parameter tragen oder nur an die Historie angepasst waren.',
    descriptionEs:
      'Optimiza con datos pasados y luego prueba con datos que el optimizador nunca vio, ventana a ventana, para ver si los parámetros se sostienen o solo estaban ajustados a la historia.',
    descriptionHi:
      'पिछले डेटा पर ऑप्टिमाइज़ करें, फिर उस डेटा पर परीक्षण करें जिसे ऑप्टिमाइज़र ने कभी नहीं देखा — विंडो दर विंडो दोहराते हुए, ताकि आप देख सकें कि पैरामीटर टिकते हैं या सिर्फ़ इतिहास के अनुसार ढाले गए थे।',
  },
  {
    id: 'tester-completion-pack',
    status: 'shipped',
    titleEn: 'Strategy tester completion pack',
    titleDe: 'Strategy-Tester-Komplettpaket',
    titleEs: 'Paquete de finalización del probador de estrategias',
    titleHi: 'स्ट्रैटेजी टेस्टर पूर्णता पैक',
    descriptionEn:
      'The missing tester basics in one pack: long/short split for every metric, more trade-list columns, CAGR and outperformance versus buy & hold, and an open-profit row.',
    descriptionDe:
      'Die fehlenden Tester-Grundlagen in einem Paket: Long/Short-Aufteilung für jede Kennzahl, mehr Spalten in der Trade-Liste, CAGR und Outperformance gegenüber Buy & Hold und eine Zeile für offenen Gewinn.',
    descriptionEs:
      'Los básicos que le faltaban al probador, en un solo paquete: desglose largo/corto para cada métrica, más columnas en la lista de operaciones, CAGR y rendimiento superior frente a comprar y mantener, y una fila de beneficio abierto.',
    descriptionHi:
      'टेस्टर की कमी वाले बुनियादी फ़ीचर एक ही पैक में: हर मेट्रिक के लिए लॉन्ग/शॉर्ट विभाजन, ट्रेड सूची में अधिक कॉलम, CAGR और बाय एंड होल्ड की तुलना में बेहतर प्रदर्शन, और एक ओपन-प्रॉफ़िट पंक्ति।',
  },
  {
    id: 'tester-excursions',
    status: 'shipped',
    titleEn: 'MAE / MFE for every trade',
    titleDe: 'MAE / MFE für jeden Trade',
    titleEs: 'MAE / MFE para cada operación',
    titleHi: 'हर ट्रेड के लिए MAE / MFE',
    descriptionEn:
      'Two more columns in the trade list: how far each trade went against you (MAE) and how far it ran in your favour (MFE) before it closed.',
    descriptionDe:
      'Zwei Spalten mehr in der Trade-Liste: wie weit jeder Trade gegen dich lief (MAE) und wie weit er zu deinen Gunsten lief (MFE), bevor er geschlossen wurde.',
    descriptionEs:
      'Dos columnas más en la lista de operaciones: cuánto llegó a ir cada operación en tu contra (MAE) y cuánto avanzó a tu favor (MFE) antes de cerrarse.',
    descriptionHi:
      'ट्रेड सूची में दो और कॉलम: हर ट्रेड बंद होने से पहले आपके विरुद्ध कितनी दूर गया (MAE) और आपके पक्ष में कितनी दूर गया (MFE)।',
  },
]

export function roadmapFeatureById(id: string): RoadmapFeature | undefined {
  return ROADMAP_FEATURES.find((feature) => feature.id === id)
}

export const castRoadmapVoteRequestSchema = z.object({
  featureId: z.string().min(1).max(64),
  // A random id the browser keeps in localStorage. It is hashed before
  // storage; it identifies a browser, never a person.
  voterId: z.string().min(8).max(128),
})

export type CastRoadmapVoteRequest = z.infer<typeof castRoadmapVoteRequestSchema>
