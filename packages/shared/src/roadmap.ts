import { z } from 'zod'

import { type RoadmapFeature } from './roadmap-feature.js'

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
    descriptionEn:
      'Shuffle your trade results thousands of times and see the spread of outcomes — median, bad case, and the risk of ruin, instead of one lucky or unlucky order.',
    descriptionDe:
      'Die eigenen Trade-Ergebnisse tausendfach neu mischen und die Bandbreite der Ausgänge sehen — Median, schlechter Fall und Ruin-Wahrscheinlichkeit, statt einer einzigen glücklichen oder unglücklichen Reihenfolge.',
  },
  {
    id: 'panel-api',
    status: 'planned',
    titleEn: 'Panel API — your own panels in DaChart',
    titleDe: 'Panel-API — eigene Panels in DaChart',
    descriptionEn:
      'Build your own panel or widget for the DaChart layout, and install panels other users built.',
    descriptionDe:
      'Eigene Panels oder Widgets für das DaChart-Layout bauen und Panels installieren, die andere Nutzer gebaut haben.',
  },
  {
    id: 'agentic-imports',
    status: 'in-progress',
    titleEn: 'Agentic imports — your assistant moves your stuff',
    titleDe: 'Agenten-Importe — dein Assistent zieht dein Zeug um',
    descriptionEn:
      'Tell your AI assistant to bring your Pine scripts, watchlists and layouts over from the tool you use today — it does the moving through the MCP tools DaChart already provides.',
    descriptionDe:
      'Sag deinem KI-Assistenten, er soll deine Pine-Skripte, Watchlists und Layouts aus deinem heutigen Tool herüberholen — er macht den Umzug über die MCP-Tools von DaChart.',
  },
  {
    id: 'data-source-api',
    status: 'in-progress',
    titleEn: 'Data Source API — contribute a market data source',
    titleDe: 'Data-Source-API — eine Marktdaten-Quelle beisteuern',
    descriptionEn:
      'Connect a market data source DaChart does not have yet — new sources are contributed as code adapters and arrive with a DaChart release.',
    descriptionDe:
      'Eine Marktdaten-Quelle anbinden, die DaChart noch nicht hat — neue Quellen werden als Code-Adapter beigesteuert und kommen mit einem DaChart-Release.',
  },
  {
    id: 'chart-events',
    status: 'planned',
    titleEn: 'Events on the chart — earnings, dividends, splits',
    titleDe: 'Events im Chart — Earnings, Dividenden, Splits',
    descriptionEn:
      'See earnings, dividends and splits as markers on stock charts, and economic events on crypto charts — toggle them on or off per chart.',
    descriptionDe:
      'Earnings, Dividenden und Splits als Marker auf Aktien-Charts sehen und Wirtschafts-Events auf Krypto-Charts — pro Chart ein- oder ausschaltbar.',
  },
  {
    id: 'paper-trading',
    status: 'in-progress',
    titleEn: 'Paper trading that runs while you sleep',
    titleDe: 'Paper Trading, das läuft, während du schläfst',
    descriptionEn:
      'Your strategies keep trading on a virtual account around the clock — server-side, on real prices, with the same costs and funding as the tester.',
    descriptionDe:
      'Deine Strategien handeln rund um die Uhr auf einem virtuellen Konto weiter — serverseitig, auf echten Preisen, mit denselben Kosten und demselben Funding wie im Tester.',
  },
  {
    id: 'live-execution',
    status: 'planned',
    titleEn: 'Live execution with your own exchange keys',
    titleDe: 'Live-Ausführung mit deinen eigenen Exchange-Keys',
    descriptionEn:
      'The same strategies, trading live through your own exchange account — your keys, your limits, a stop button that halts new trades.',
    descriptionDe:
      'Dieselben Strategien, live über dein eigenes Exchange-Konto — deine Keys, deine Limits, ein Stopp-Knopf, der neue Trades anhält.',
  },
  {
    id: 'parameter-sets',
    status: 'in-progress',
    titleEn: 'Parameter sets — re-apply any optimisation',
    titleDe: 'Parameter-Sets — jede Optimierung wieder anwenden',
    descriptionEn:
      'Every finished optimisation and walk-forward run keeps its winning parameters on your account. Load the last one from the script settings, or apply any older run from the optimiser — on any chart of the same script.',
    descriptionDe:
      'Jede abgeschlossene Optimierung und jeder Walk-Forward-Lauf behält seine Gewinner-Parameter in deinem Konto. Lade den letzten Stand aus den Script-Einstellungen oder wende einen älteren Lauf aus dem Optimierer an — auf jedem Chart desselben Scripts.',
  },
  {
    id: 'funding-aware-tester',
    status: 'shipped',
    titleEn: 'Strategy tester with real funding',
    titleDe: 'Strategy-Tester mit echtem Funding',
    descriptionEn:
      'Funding rates are booked into every tester result — never silently counted as zero where the data has a gap.',
    descriptionDe:
      'Funding-Raten werden in jedes Tester-Ergebnis gebucht — und bei Datenlücken nie still als null gezählt.',
  },
  {
    id: 'stern-calmar-scores',
    status: 'shipped',
    titleEn: 'STERN and Calmar scores',
    titleDe: 'STERN- und Calmar-Scores',
    descriptionEn:
      'Two honest scores on every tester result, with the full formula one click away — no black box.',
    descriptionDe:
      'Zwei ehrliche Scores auf jedem Tester-Ergebnis, mit der vollständigen Formel einen Klick entfernt — keine Blackbox.',
  },
  {
    id: 'mcp-server',
    status: 'shipped',
    titleEn: 'MCP server — your AI assistant can drive DaChart',
    titleDe: 'MCP-Server — dein KI-Assistent kann DaChart steuern',
    descriptionEn:
      '17 tools let an MCP-capable assistant open charts, build layouts and read your results.',
    descriptionDe:
      '17 Tools, mit denen ein MCP-fähiger Assistent Charts öffnen, Layouts bauen und deine Ergebnisse lesen kann.',
  },
  {
    id: 'share-links',
    status: 'shipped',
    titleEn: 'Share links for layouts and results',
    titleDe: 'Share-Links für Layouts und Ergebnisse',
    descriptionEn:
      'Send someone a link to a chart or a result — they see the numbers, never your script source.',
    descriptionDe:
      'Schick jemandem einen Link auf einen Chart oder ein Ergebnis — er sieht die Zahlen, nie deinen Skript-Quelltext.',
  },
  {
    id: 'guest-mode',
    status: 'shipped',
    titleEn: 'Guest mode — no account needed',
    titleDe: 'Gast-Modus — kein Konto nötig',
    descriptionEn:
      'Open the app and chart right away. Your work stays in your browser and moves into your account when you sign up.',
    descriptionDe:
      'App öffnen und sofort loslegen. Deine Arbeit bleibt in deinem Browser und zieht beim Registrieren in dein Konto um.',
  },
  {
    id: 'walk-forward-analysis',
    status: 'shipped',
    titleEn: 'Walk-Forward Analysis',
    titleDe: 'Walk-Forward-Analyse',
    descriptionEn:
      'Optimise on past data, then test on data the optimiser never saw — repeated window by window, so you see whether the parameters hold up or were just fitted to history.',
    descriptionDe:
      'Auf vergangenen Daten optimieren und dann auf Daten testen, die der Optimierer nie gesehen hat — Fenster für Fenster, damit sichtbar wird, ob die Parameter tragen oder nur an die Historie angepasst waren.',
  },
  {
    id: 'tester-completion-pack',
    status: 'shipped',
    titleEn: 'Strategy tester completion pack',
    titleDe: 'Strategy-Tester-Komplettpaket',
    descriptionEn:
      'The missing tester basics in one pack: long/short split for every metric, more trade-list columns, CAGR and outperformance versus buy & hold, and an open-profit row.',
    descriptionDe:
      'Die fehlenden Tester-Grundlagen in einem Paket: Long/Short-Aufteilung für jede Kennzahl, mehr Spalten in der Trade-Liste, CAGR und Outperformance gegenüber Buy & Hold und eine Zeile für offenen Gewinn.',
  },
  {
    id: 'tester-excursions',
    status: 'shipped',
    titleEn: 'MAE / MFE for every trade',
    titleDe: 'MAE / MFE für jeden Trade',
    descriptionEn:
      'Two more columns in the trade list: how far each trade went against you (MAE) and how far it ran in your favour (MFE) before it closed.',
    descriptionDe:
      'Zwei Spalten mehr in der Trade-Liste: wie weit jeder Trade gegen dich lief (MAE) und wie weit er zu deinen Gunsten lief (MFE), bevor er geschlossen wurde.',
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
