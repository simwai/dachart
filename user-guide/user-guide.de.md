# DaChart Benutzerhandbuch

Was DaChart tut, wie es Skripte ausführt und wo seine Grenzen
liegen. Die projekteigenen Begriffe (Pane, Studie, Share Snapshot,
Fold) erklärt das Glossar in `GLOSSARY.md` im Repository-Root.

## Erste Schritte

- Öffnen Sie die App und arbeiten Sie los. Ein Konto ist nicht
  nötig: Der Gast-Arbeitsbereich hält Ihre Layouts, Zeichnungen,
  Skripte und Ihre Watchlist im lokalen Speicher Ihres Browsers, nur
  auf diesem Gerät.
- Wenn Sie sich registrieren und zum ersten Mal anmelden, zieht der
  Gast-Arbeitsbereich in Ihr Konto um. Mit einem Konto liegen
  Layouts, Skripte und die Watchlist auf dem Server und werden auf
  jedem Gerät wiederhergestellt, auf dem Sie sich anmelden.
- Ein Konto brauchen die Teile, die ausserhalb Ihres Browsers leben:
  serverseitige Alerts, Share Links, API-Tokens, Script Grants,
  Paper Trading und die MCP-Verbindung. Alles andere funktioniert
  als Gast.
- Jede Layout-Änderung speichert automatisch. Es gibt keinen
  Speichern-Knopf, den man vergessen könnte.
- Die Oberfläche gibt es auf Englisch und Deutsch.

## Ein Symbol finden

- Jede Pane hat ihr eigenes Symbol, ihre eigene Datenquelle und
  ihren eigenen Zeitrahmen. Die Suche reiht Treffer über alle
  Quellen, also ist derselbe Ticker an zwei Börsen zwei
  verschiedene Reihen.
- Eingebaute Krypto-Quellen: Bybit, Binance, Bitget, Gate.io,
  Bitfinex, Kraken, Kraken Futures und OKX. Darüber hinaus lässt
  sich jede Börse aus dem CCXT-Register pro Pane wählen. Eine Börse
  ohne Streaming-Klasse in CCXT liefert Historie, kann aber nicht
  streamen; der Stream antwortet dann für sie mit "nicht verfügbar".
- Aktien kommen von Yahoo.
- Eine Zeitrahmen-Leiter gilt für beides: 1m, 3m, 5m, 15m, 30m, 1h,
  2h, 3h, 4h, 6h, 12h, 1d, 1w und 1M. Wo eine Quelle für eine Stufe
  kein natives Intervall hat, aggregiert der Server sie aus dem
  nächstniedrigeren nativen Intervall. Bei Yahoo heisst das: 3m wird
  aus 1m-Balken gebaut, und 2h, 3h, 4h, 6h und 12h werden aus
  1h-Balken gebaut.
- Historie hat Grenzen, und sie kommen von den Quellen. Yahoo
  reicht auf 1m etwa 7 Tage zurück, auf 5m, 15m und 30m etwa 60
  Tage, auf 1h etwa 2 Jahre und auf 1d, 1w und 1M 5 Jahre. Eine
  aggregierte Aktienreihe reicht exakt so weit zurück wie die native
  Reihe, aus der sie gebaut ist.
- Scrollen nach links lädt Historie nach; die Reihe endet am
  Listungsbeginn des Symbols.

## Charts

- Ein Layout hält 1 bis 4 Panes.
- Charttypen: Kerzen, Heikin Ashi und Renko. Renko baut seine
  Bricks aus einer Boxgrösse, die Sie setzen. Ein Brick entsteht nur,
  wenn der Preis sich um eine volle Box bewegt, also ist ein
  Renko-Chart eine Preisreihe, keine Zeitreihe.
- Indikatoren sind Pine-Skripte. Legen Sie eines aus dem Pine-Editor
  oder der Skriptbibliothek an; ob es den Preischart überlagert oder
  ein eigenes Panel bekommt, kommt aus der Deklaration des Skripts
  selbst. Die Eingaben einer Studie lassen sich in ihren
  Einstellungen ändern, und dasselbe Skript kann mehrmals auf
  dieselbe Pane gelegt werden.
- Das Fadenkreuz kommt mit einem Datenfenster. Der Chart einer Pane
  lässt sich als PNG-Bild speichern.
- Die Watchlist speichert Symbolreferenzen. Sie zeigt keine
  Live-Preise, mit Absicht: Die Frische-Regeln des Candle Store
  machen Kurse pro Eintrag unzuverlässig, also gibt die Watchlist
  nicht vor zu quotieren.

## Zeichnungen

- Zeichenwerkzeuge: Trendlinie, Strahl, verlängerte Linie,
  horizontale Linie, horizontaler Strahl, vertikale Linie,
  Parallelkanal, Rechteck, Textnotiz, Fibonacci Retracement, lange
  Position, kurze Position und ein Freihand-Pinsel.
- Das Fibonacci Retracement nutzt die Level 0, 0.236, 0.382, 0.5,
  0.618, 0.786 und 1.
- Zeichnungen werden pro Layout gespeichert und sind Teil dessen,
  was ein Share Link zeigt.

## Bar Replay

- Bar Replay blendet jeden Balken nach einem Punkt aus, den Sie
  wählen, und schreitet dann Balken für Balken voran, sodass Sie
  einem Setup beim Entstehen zusehen können, ohne Balken zu sehen,
  die noch nicht geschlossen hatten.
- Replay gilt für das ganze Layout: Ein Cutoff wird von allen Panes
  geteilt.
- Bedienelemente: Schritt zurück, Abspielen oder Pause, Schritt
  vor, eine Einstellung für die Abspielgeschwindigkeit und eine
  Anzeige des aktuellen Balkens und wie viele Balken übrig sind.
  Die Replay-Leiste sitzt unter dem Chart als eigene Fläche und
  verdeckt die Kerzen nie.

## Der Pine-Editor

- Schreiben oder fügen Sie ein Skript ein, führen Sie es auf der
  aktiven Pane aus, speichern Sie es in Ihre Bibliothek. Ein
  gespeichertes Skript kann höchstens 1.000.000 Zeichen Quelltext
  halten.
- Die Bibliothek bringt Beispielskripte mit und ein Free Pack mit
  16 Skripten: Ports publizierter Skripte ihrer namentlich genannten
  Autoren unter offenen Lizenzen, plus für das Pack geschriebene
  Strategie-Lesarten. Kein Pack-Eintrag trägt eine
  Performance-Behauptung.
- Der Editor enthält einen Debugger, der einen Lauf Balken für
  Balken durchgeht und die Variablen des Skripts zeigt, während sie
  sich ändern.
- Skripte laufen in einem Web Worker in Ihrem Browser, nicht auf dem
  Server. Die zwei Ausnahmen sind Script Alerts und Paper Trading,
  die der Server selbst auswertet (siehe Alerts und Paper Trading).

## Strategie-Tester

- Führen Sie eine Strategie aus, und das Tester-Panel zeigt die
  Equity-Kurve, den Metrik-Satz, die vollständige Liste der Trades
  und eine allenfalls offene Position. Die Metriken umfassen
  Nettogewinn, Bruttogewinn und Bruttoverlust, Profit Factor,
  maximalen Drawdown, Trade-Zahlen und Trefferquote,
  Durchschnittstrade, durchschnittliche und grösste Gewinn- und
  Verlusttrades, durchschnittliche Balken im Trade, Sharpe- und
  Sortino-Ratio, Calmar, STERN und die Buy-and-Hold-Rendite
  desselben Fensters.
- Der Zeitbereich-Wähler (Presets oder ein eigener Bereich) begrenzt,
  welche Trades zählen, nach Eintrittszeit. Die Strategie rechnet
  trotzdem über die volle Historie vor dem Bereich, damit
  Indikatoren ihren Warm-up behalten; eine vor dem Bereich eröffnete
  Position zählt nicht.
- Die Eigenschaften des Testers (Zahnrad-Knopf im Tester-Header)
  setzen die Basis eines Laufs: Startkapital, Ordergrösse (Kontrakte,
  ein Geldbetrag oder ein Prozent des Eigenkapitals), Pyramiding,
  Kommission (Prozent des Orderwerts, Geld pro Kontrakt oder Geld pro
  Order), Slippage in Ticks und der risikofreie Zinssatz. Die Werte,
  die ein Lauf verwendet hat, stehen in der Offenlegungszeile des
  Testers und in jedem Export.
- Die Offenlegungszeile nennt Kapital, Grösse, Kommission und
  Slippage, die der Lauf tatsächlich verwendet hat, inklusive einer
  Kommission oder Slippage von null, wo das Skript keine deklariert.
  Ein Ergebnis, das ohne Kosten lief, sagt das.
- Ergebnisse exportieren als CSV oder PDF, mit derselben
  Offenlegung wie im Panel.
- Funding: Für die Quellen, die eine Funding-Historie liefern
  (Bybit, Bitget, Gate.io, Bitfinex, Kraken Futures und OKX),
  berechnet der Tester das Funding aus der tatsächlichen
  Funding-Raten-Historie der Börse, bepreist über Balken-Schlüsse
  (der Tester hat keine Mark-Price-Reihe). Funding erscheint als
  Spalte pro Trade, als Funding-Summe und als separate Zahl
  "Nettogewinn inkl. Funding". Es ist nicht Teil des
  Headline-Nettogewinns oder der Equity-Kurve, also können die zwei
  Zahlen auseinandergehen, und beide sind beschriftet. Wo die
  Historie einen Trade nicht abdeckt, steht die Funding-Zahl als
  nicht verfügbar, nie als null. Für Quellen ohne Funding-Historie
  blendet der Tester die Funding-Zahlen aus, statt die Raten einer
  anderen Börse anzuzeigen.
- Der Tester ist eine Simulation. DaChart hat keine
  Broker-Anbindung und platziert nie eine echte Order.

## Der STERN-Score

STERN ist der Score, nach dem DaChart auswählt. Er wurde im
MuZero-Forschungsprojekt des Autors definiert (dort heisst er
Survival-Adjusted Return Metric) und mit jedem Referenzparameter auf
seinem Default nach DaChart portiert. Weil keine äussere Quelle ihn
definiert, steht hier seine exakte Definition, so wie DaChart ihn
berechnet.

STERN läuft von -100 bis 100, und das Vorzeichen trägt das Urteil.
Ein Lauf, der gewachsen ist, punktet über null. Ein Lauf, der
verloren hat, punktet unter null, im Verhältnis zu seinem
schlimmsten Drawdown. Ruin und korrupte Daten punkten den Boden,
-100. Jeder Lauf, dessen Auswertungsfenster mindestens zwei
Kalendertage berührt, trägt einen echten Score; unter 20 Tagen wird
der Score durch einen Tageszahl-Faktor gegen 0 geschrumpft, damit
eine dünne Stichprobe kein Ende der Skala durch einen
Zufallstreffer erreicht. Kein Score existiert nur, wenn es nichts
zu bewerten gibt, wie unten gelistet.

Definitionsänderung, 31. Dezember 2026: Bis zu diesem Datum galt
eine harte Schwelle, und jeder Lauf mit weniger als 20
geschlossenen Trades punktete 0 und wurde als nicht bewertbar
angezeigt. Die Schwelle ist durch den unten definierten
kontinuierlichen Faktor ersetzt. Jeder Lauf mit 20 oder mehr Trades
ist unter beiden Definitionen numerisch identisch, also bleiben
frühere Ergebnisse vergleichbar; nur die Zone unter 20 Trades hat
sich geändert, von einer Klippe zu einer Rampe. Filings und Exporte,
die vor der Änderung berechnet wurden, nutzten die Schwellenregel.

Definitionsänderung, 2. Januar 2027: Bis zu diesem Datum las STERN
die Trade-Liste des Laufs, die Rendite jedes Trades gegen das
Risikokapital, annualisiert über die Trade-Zahl, jeder Trade eine
von 365 Perioden eines Jahres. STERN liest jetzt stattdessen den
täglichen Equity-Pfad des Laufs über das Auswertungsfenster: Die
Annualisierung läuft über die Kalendertage des Fensters (365.25 pro
Jahr), und die Downside Deviation wird auf den Tagesrenditen
gerechnet. Drei Lesarten wurden vor der Änderung Kopf an Kopf
gemessen; der Sieger der Referenzsuche war unter allen drei
derselbe, und die Fenster-Lesart ist die einzige, die den
Kontopfad liest, der tatsächlich passiert ist, während die
Trade-Strom-Lesarten Trade-Renditen auf fixes Startkapital
aufzinsen und in der Messung ein gewachsenes Konto tief negativ
punkteten. Scores vor dieser Änderung nutzten die Trade-Basis und
sind mit Scores danach nicht direkt vergleichbar; die
trade-basierten Lesarten bleiben als bezeichnete Vergleichsarme im
Code.

Der Score liest die Equity-Kurve des Laufs über das ganze
Auswertungsfenster, von der ersten bis zur letzten Kerze,
verdichtet auf UTC-Kalendertage: Jeder Tag trägt die Rendite seines
Schluss-Equitys gegen den Vortag bei. Tage ohne Position tragen ihr
flaches Equity als 0%-Tag bei, sodass Leerlauf im Fenster das
annualisierte Wachstum verdünnt, statt aus der Lesart zu
verschwinden. D ist die Zahl der Kalendertage, die das Fenster
berührt, und E_d ist das Equity am Ende von Tag d (E_0 ist das
Eröffnungs-Equity des Fensters):

```latex
r_d = \frac{E_d}{E_{d-1}} - 1
\sigma_{\mathrm{down}} = \sqrt{\frac{1}{D}\sum_{d=1}^{D} \min(r_d - \mathrm{MAR},\, 0)^2} \cdot \sqrt{365.25}
\mathrm{CAGR} = \left( \frac{E_D}{E_0} \right)^{365.25/D} - 1
\mathrm{DD}_t = \frac{E_t}{\max_{s \le t} E_s} - 1
\mathrm{MDD} = -\min_{t} \mathrm{DD}_t, \qquad \mathrm{UI} = \sqrt{\frac{1}{D} \sum_{t=1}^{D} \mathrm{DD}_t^{2}}
P = 1 + \frac{\mathrm{MDD}}{0.10} + \lambda \cdot \frac{\mathrm{UI}}{0.04}
C = \frac{1}{1 + e^{-0.1\,(D - 20)}}
\mathrm{raw} = \frac{\mathrm{CAGR}}{\sigma_{\mathrm{down}}} \cdot \frac{1}{P} \cdot C
\mathrm{STERN} = \operatorname{clamp}\left( 20 \cdot \log_{10}(\mathrm{raw} + 1),\; 0,\; 100 \right) \cdot F
\mathrm{STERN} = \operatorname{clamp}\left( -\frac{\mathrm{MDD}}{0.10} \cdot 20 \cdot C,\; -100,\; 0 \right) \quad \text{when } \mathrm{CAGR} \le 0
F = \min\left(1,\; \sqrt{\frac{D}{20}}\right), \qquad \mathrm{STERN}_{\mathrm{final}} = \mathrm{STERN} \cdot F
\mathrm{STERN} = -100 \quad \text{when } 1 + r_d \le 0 \text{ for some day, or an equity value is not finite}
```

In Worten: Die zwei Zweig-Zeilen geben den rohen Score. Solange das
aufgezinste Wachstum positiv ist, ist der rohe Score das
annualisierte Wachstum (CAGR) geteilt durch die Downside Deviation,
nochmals geteilt durch die Survival Penalty P und skaliert mit der
Confidence C, abgebildet mit einem Zehnerlogarithmus auf 0 bis 100.
Wenn das aufgezinste Wachstum null oder negativ ist, gibt es keinen
positiven Score zu skalieren: Der rohe Score platziert den Lauf
stattdessen zwischen -100 und 0, nach seinem maximalen Drawdown
gegen die Referenztiefe von 10%, abgefedert durch dieselbe
Confidence. Eine Skala, die jedes Scheitern bei 0 parkieren würde,
könnte Fehlschläge nicht gegeneinander reihen; die negative Hälfte
existiert, damit sie es kann.

Die letzte Zeile skaliert den rohen Score mit dem
Tageszahl-Faktor F = min(1, sqrt(D/20)). Der Faktor ist 0.50 bei
5 Tagen, 0.71 bei 10, 0.97 bei 19 und 1 ab 20 Tagen. Er schrumpft
beide Vorzeichen symmetrisch: Ein kurzes Verlustfenster bewegt sich
genau wie ein kurzes Gewinnfenster gegen 0, weil seine Grösse
genauso unsicher ist. Die Boden-Fälle unten stehen ausserhalb der
Skalierung: Ruin und nicht-endliche Daten punkten -100 bei jeder
Fensterlänge.

Die Symbole und die Referenzparameter:

- `D`: die Zahl der Kalendertage im Auswertungsfenster, jeder
  UTC-Tag von der ersten bis zur letzten Kerze.
- `E_d`: das Equity am Ende von Tag d, der letzte Equity-Wert des
  Tages. `E_0` ist das Eröffnungs-Equity des Fensters.
- `r_d`: die Rendite von Tag d, das Schluss-Equity des Tages gegen
  den Vortag.
- `MAR = 0`: Minimum Acceptable Return. Jede Rendite unter 0 zählt
  voll, nichts wird vergeben.
- `σ_down`: Downside Deviation, die Wurzel aus dem Mittel der
  Quadrate nur der negativen Tagesrenditen, annualisiert mit der
  Wurzel aus 365.25.
- `CAGR`: Compound Annual Growth Rate des Kapitals über das
  Fenster: sein Gesamtwachstum, ausgedrückt pro Jahr über die Tage
  des Fensters.
- `E_t`: das Equity am Ende von Tag t.
- `DD_t`: der Drawdown an Tag t: wie weit das Equity unter seinem
  bisherigen Höchststand sitzt, als negative Fraktion.
- `MDD`: maximaler Drawdown, der tiefste Drawdown des Laufs, als
  positive Fraktion.
- `UI`: Ulcer Index, die Wurzel aus dem Mittel der Quadrate aller
  Tages-Drawdowns, sodass Tiefe und Dauer zusammen zählen.
- `P`: Survival Penalty. Sie wächst mit MDD und UI und teilt den
  rohen Score.
- `lambda = 1.0`: das Gewicht des Ulcer Index innerhalb der Survival
  Penalty.
- `mdd_ref = 0.10`: Referenz-Drawdown (10%). Ein maximaler Drawdown
  von 10% addiert exakt 1 zur Penalty.
- `ui_ref = 0.04`: Referenz-Ulcer-Index (4%). Ein Ulcer Index von 4%
  addiert exakt lambda zur Penalty.
- `C`: Confidence, eine Sigmoidfunktion der Tageszahl: exakt 0.5
  bei 20 Tagen, gegen 1 wachsend mit der Zahl.
- `raw`: der unskalierte Score, vor der Log-Transformation.
- `365.25`: Tage pro Jahr. Die Annualisierung läuft über die
  Kalendertage des Fensters, nicht über Trades.
- `F`: der Tageszahl-Faktor, min(1, sqrt(D/20)): 0.50 bei 5 Tagen,
  0.71 bei 10, 0.97 bei 19 und 1 ab 20 Tagen.
- `20`: die Referenzzahl des Faktors, in Tagen. Sie ist keine
  Schwelle: Bei 20 schaltet nichts, der Faktor erreicht dort einfach
  1. (Vor dem 31. Dezember 2026 war sie eine harte Schwelle auf der
  Trade-Zahl; siehe die Änderungsnotizen oben.)

Kein Score existiert (der Lauf wird als nicht bewertbar angezeigt)
nur in diesen Fällen:

- Das Fenster berührt weniger als zwei Kalendertage: Es gibt keine
  Tagesrendite zu lesen.
- Das Eröffnungs-Equity des Fensters ist nicht positiv, oder einer
  seiner Zeitstempel ist nicht endlich: Es gibt keine Basis, gegen
  die sich Renditen bilden liessen.

Ein Lauf punktet exakt 0, ohne unbewertet zu sein, wenn seine
Downside Deviation praktisch null ist (unter 0.00000001: Kein Tag
schloss tiefer als der Vortag, also gibt es kein Risiko, auf das
sich das Wachstum beziehen liesse), wenn sein aufgezinstes Wachstum
nicht positiv ist und sein Equity nie einen Drawdown hatte, oder
wenn sein positiver roher Score nicht endlich und positiv
herauskommt.

STERN ist -100, der Boden, in diesen Fällen, bei jeder
Fensterlänge:

- Ein Equity-Wert ist keine endliche Zahl: Korrupte Daten zählen als
  gescheiterter Lauf, nicht als unbewerteter, damit ein defekter
  Datenstrom sich in einer Rangliste nicht als neutrale 0 tarnen
  kann.
- Ruin: Ein einzelner Tag endet mit dem Equity bei null oder
  darunter (1 + r_d ist 0 oder negativ für irgendeinen Tag).

## Ausführungsmodell

Diese Regeln gelten für jeden Skript-Lauf in DaChart: Indikatoren,
Strategien, den Debugger, die Walk-forward-Läufe, die serverseitigen
Script Alerts und Paper Trading.

- **Nur geschlossene Kerzen.** Ein Lauf wird mit vollendeten Balken
  gefüttert; der gerade formende Balken ist ausgeschlossen. Ohne
  das könnte ein Signal erscheinen und verschwinden, während sein
  Balken sich noch bewegt, und ein Ergebnis hinge davon ab, wann
  Sie zufällig hingesehen haben.
- **Ein Signal füllt frühestens zur Eröffnung des nächsten
  Balkens.** Ein Signal, das aus Balken t berechnet ist, kann nur
  auf Information handeln, die existiert, sobald Balken t
  geschlossen hat, also füllt seine Order zur Eröffnung von Balken
  t+1. Auf dem Signalbalken selbst zu füllen würde Information aus
  dessen eigenem Schluss ausgeben, bevor dieser Schluss existierte.
- **Höhere Zeitrahmen kommen nur aus geschlossenen Kerzen.** Ein
  Wert aus einem höheren Zeitrahmen in einem Lauf (zum Beispiel
  über `request.security`) wird aus Balken des höheren Zeitrahmens
  gebaut, die geschlossen haben; der noch formende Balken des
  höheren Zeitrahmens wird nie gelesen. Ihn zu lesen würde die
  Zukunft des aktuellen Balkens in die Vergangenheit lecken.
- **Exit-Level werden an geschlossenen Kerzen geprüft
  (Close-Cross).** Ein Stop, Take-Profit oder Trailing Level zählt
  als getroffen, wenn eine Kerze durch es hindurch schliesst, nicht
  wenn ein Docht es in einem formenden Balken berührt. Ein Docht
  ist kein Preis, zu dem in diesem Modell jemand hätte handeln
  können, und ihn zu zählen würde Strategien für Bewegungen
  bestrafen, die vor dem Schluss umgekehrt sind.
- **Nichts repaintet.** Ein Wert oder Signal, das für einen Balken
  gezeigt wird, ändert sich danach nie, weil der Balken, aus dem es
  berechnet wurde, sich nie ändert.
- **Die Offenlegungszeile ist der Vertrag.** Jedes Tester- und
  Walk-forward-Ergebnis nennt die Ausführungsbasis und die
  Kostenbasis, die der Lauf verwendet hat. Ein Ergebnis, das mit 0%
  Kommission und 0 Slippage lief, sagt das, im Panel und im Export.

## Pine: Unterstützung und Grenzen

DaChart führt Pine über die OpenPineScript-Engine (Version 0.2.2)
in Ihrem Browser aus. Die meisten Indikatoren und Strategien, die
für TradingView geschrieben sind, laufen unverändert, aber das
Ausführungsmodell oben ist strenger als TradingViews Defaults, und
manches TradingView-Verhalten wird nicht reproduziert.

- **Die `strategy()`-Deklaration ist die Default-Basis.**
  Startkapital, Ordergrösse, Pyramiding, Kommission, Slippage und
  der risikofreie Zinssatz kommen aus dem `strategy()`-Aufruf des
  Skripts, ausser Sie überschreiben sie in den Eigenschaften des
  Testers. Überschreibungen gelten nur für diese Layout-Instanz und
  bearbeiten das Skript nie.
- **Undeklarierte Kommission ist 0, und undeklarierte Slippage ist 0.** Deklariert ein Skript keines von beiden, enthält sein
  Ergebnis gar keine Handelskosten. Die Eigenschaften des Testers
  sind der Ort, an dem Sie realistische Werte setzen; die
  Offenlegungszeile zeigt so oder so, was verwendet wurde.
- **Versions-Fallbacks unterscheiden sich.** Ein Skript, das kein
  Startkapital deklariert, startet unter Pine v2, v3, v4 und v6 bei
  100.000 und unter v5 bei 1.000.000, ausser die Eigenschaften des
  Testers setzen ein Kapital.
- **Funding ist nicht Teil der Pine-Engine.** DaChart berechnet es
  nach dem Lauf, aus echter Funding-Historie der Börse (siehe
  Strategie-Tester).
- **Es gibt keine Neuberechnung innerhalb des Balkens.** DaChart
  führt ein Skript nie auf dem formenden Balken aus, also wird ein
  Skript, das Berechnung bei jedem Tick verlangt, trotzdem nur auf
  geschlossenen Balken berechnet.
- **Was unterstützt ist:** Indikatoren und Strategien mit Eingaben,
  Plots, Fills, Labels und Tabellen; `alertcondition`-Deklarationen
  (von Script Alerts genutzt); höhere Zeitrahmen über
  `request.security`, bedient nur aus geschlossenen Kerzen; der
  Debugger; und im Tester der volle Metrik-Satz und der CSV-/
  PDF-Export. Nutzt ein Skript ein Konstrukt, das die Engine nicht
  implementiert, meldet der Lauf einen Fehler, statt zu raten.

## Walk-forward-Optimierung

Das Walk-forward-Panel öffnet aus dem Strategie-Tester: der
Walk-forward-Knopf im Tester-Header, gezeigt, wenn eine Strategie
geladen ist. Es beantwortet eine andere Frage als ein einzelner
Backtest. Nicht "welche Parameter waren auf diesem Fenster die
besten", sondern "was hätte das Verfahren, Parameter im
Zeitverlauf neu zu wählen, ausserhalb der Stichprobe produziert".

- **Folds.** Das Datenfenster (der Tester-Bereich über den Kerzen
  der Pane) wird an Kalendergrenzen in UTC in Folds geteilt. Das
  Trainingsfenster expandiert: Der erste Fold trainiert auf der
  ersten Strecke und wird am nächsten Kadenzschritt gemessen, der
  zweite Fold trainiert auf allem bis zu diesem Schritt, und so
  weiter. Die Neuwahl-Kadenz ist 1 Woche, 1 Monat (der Default) oder
  3 Monate. Das minimale Trainingsfenster ist standardmässig 6
  Monate, und ein Fold, dessen Trainingsfenster weniger als 200
  Balken hält, wird übersprungen.
- **Auswahl.** In jedem Fold läuft jede Kombination des
  Parameterraums nur auf dem Trainingsfenster. Train-Scores werden
  auf der am Fold-Rand geschnittenen Reihe berechnet, nie durch
  Filtern eines vollen Laufs, also kann kein Out-of-Sample-Exit in
  einen Train-Score lecken. Der Gewinner ist die Kombination mit dem
  besten Auswahl-Score auf dem Trainingsfenster: STERN (der
  Default) oder Calmar.
- **Das Fold Gate.** Ein Fold wird nur gehandelt, wenn sein
  gewinnender Train-Score über 0 ist. Mit STERN wird ein
  Trainingsfenster mit wenigen geschlossenen Trades durch den
  Trade-Zahl-Faktor gegen 0 geschrumpft, also räumt der Gewinner
  eines dünnen Fensters das Gate selten durch einen Zufallstreffer;
  das Gate selbst fragt nur, ob der gewinnende Train-Score über 0
  ist.
- **Die Headline ist Out-of-Sample.** Ein gehandelter Fold läuft
  einmal auf seinem Out-of-Sample-Fenster mit den Gewinner-
  Parametern. Das Headline-Ergebnis ist nur der zusammengesetzte
  Out-of-Sample-Record: die Trades aller gehandelten Folds, in
  Reihenfolge. Train-Scores wählen die Parameter; sie sind nicht
  das Ergebnis.
- **Was das Ergebnis zeigt.** Den zusammengesetzten Record mit
  seinen Metriken; einen statischen Vergleich (die Defaults des
  Skripts über das volle Fenster); die Fold-Tabelle (Trainings-
  fenster, Out-of-Sample-Fenster, Gewinner-Parameter, Train-Score,
  Gate-Ergebnis und die Out-of-Sample-Metriken pro Fold, inklusive
  STERN, Calmar und Funding, wo abgedeckt); und eine
  Stabilitätszeile pro Dimension, die den Wert nennt, der die
  meisten Folds gewonnen hat, und seinen Anteil.
- **Der Parameterraum.** Numerische Eingaben bekommen einen Bereich
  mit einer Schrittweite, linear oder Fibonacci; eine Dimension
  hält höchstens 64 Werte. Kategoriale Eingaben laufen entweder mit
  ihrer vollen Optionsliste oder bleiben auf einen Wert fixiert;
  eine fixierte Kategoriale ist eine Lesart, und jedes Ergebnis
  beschriftet sie als solche. Boolesche Eingaben lassen sich vor
  einem Lauf am Defaults-Punkt paar-testen (ein Lauf an, ein Lauf
  aus); das Paar-Ergebnis steht in der Offenlegung des Laufs.
- **Das Budget.** Evaluationen sind Kombinationen mal Folds. Über
  2.500 Evaluationen warnt das Panel, dass der Lauf eine Weile
  dauern wird; über 25.000 weigert es sich zu starten und bietet
  an, zuerst die grösste Dimension zu vergröbern. Passt der
  Default-Raum nicht ins Budget, reduziert das Panel ihn und listet,
  welche Dimensionen es geschrumpft hat.
- **Multiples Testen.** Jede Kombination ist ein weiterer Zug aus
  derselben Lotterie: Mit vielen Kombinationen pro Fold werden
  einige auf dem Trainingsfenster allein durch Zufall gut aussehen.
  Das Walk-forward-Ergebnis ist der Out-of-Sample-Record des
  Verfahrens. Es ist kein Beweis, dass die Gewinner-Parameter
  richtig sind, und ein grösserer Raum macht die Train-Scores
  weniger glaubwürdig, nicht mehr.
- **Läufe leben im Tab.** Ein Lauf läuft auf Ihrem Gerät, im
  offenen Tab. Halten Sie den Tab offen: Schläft das Gerät oder
  schliesst die Ansicht, stoppt der Lauf und behält die Folds, die
  er fertig hat.
- **Speicherung.** Ergebnisse werden nur auf diesem Gerät
  gespeichert (die neuesten 20 Läufe, in der Datenbank des Browsers)
  und nie hochgeladen. Die Zusammenfassung reist mit dem Layout:
  Das Layout auf einem anderen Gerät zu öffnen zeigt die
  Zusammenfassung und bietet einen lokalen Neu-Lauf an.
- **Export.** Ein Lauf exportiert als CSV mit seiner vollen
  Offenlegung: Modus, Kadenz, minimales Training, Score, Gate, der
  Raum wie gelaufen, fixierte Eingaben und kategoriale Lesarten,
  paar-getestete Booleans, die Eigenschaften des Testers und die
  Funding-Basis.
- **Reproduzierbarkeit.** Scheint das Skript Zufall zu nutzen, warnt
  das Panel, dass Ergebnisse sich nicht exakt reproduzieren lassen
  können. Sonst ist ein Lauf deterministisch: Dasselbe Skript,
  dieselben Daten und derselbe Raum geben dasselbe Ergebnis,
  inklusive wie Gleichstände zwischen gleichen Scores gebrochen
  werden.

## Alerts

- Beide Alert-Arten wertet der Server aus, also funktionieren sie,
  während die App geschlossen ist. Beide brauchen ein Konto.
- **Preis-Alerts** sind One-Shot. Der Server prüft sie einmal pro
  Minute gegen die letzten zwei geschlossenen Kerzen und feuert den
  Alert, wenn der Schluss das Level kreuzt; der Alert schaltet sich
  danach selbst aus.
- **Script Alerts** beobachten eine `alertcondition`, die in einem
  gespeicherten Skript deklariert ist. Der Server wertet sie jede
  Minute neu aus, nur auf geschlossenen Balken, unter demselben
  Ausführungsmodell wie jeder andere Lauf. Höchstens 50 Script
  Alerts können pro Konto aktiv sein; Sie können einen Alert
  jederzeit pausieren oder löschen.
- Die Zustellung ist nur in der App: DaChart zeigt Auslösungen in
  der App und hält dort eine Auslöse-Historie. Es gibt keine
  E-Mail- oder Push-Zustellung.

## Paper Trading

- Paper Trading führt eine Ihrer gespeicherten Strategien auf dem
  Server aus, rund um die Uhr, auf Live-Preisen und geschlossenen
  Kerzen. Es braucht ein kostenloses Konto: Eine Instanz lebt auf
  dem Server, nicht in Ihrem Browser.
- Eine Instanz ist eine gespeicherte Strategie auf einem Symbol,
  einer Quelle und einem Zeitrahmen, mit eigenem Startkapital,
  Kommissions-Prozentsatz und Slippage in Ticks. Ihr Record beginnt
  leer in dem Moment, in dem sie startet: Die frühere Historie der
  Strategie wird nicht gebucht.
- Fills geschehen zur Eröffnung des nächsten Balkens nach einem
  Signal, zu echten Marktpreisen, minus der Kommission und Slippage,
  die auf der Instanz gesetzt sind. Funding wird pro Settlement zum
  echten Satz der Datenquelle der Instanz gebucht. Wo der Satz eines
  Settlements sich nicht holen lässt, sagt der Record das, statt
  eine Null zu zeigen.
- Eine Instanz läuft, ist pausiert, wickelt ab, ist gestoppt oder in
  einem Fehlerzustand. Stoppen ist ein Abwickeln, kein Schliessen:
  Die Instanz nimmt keine neuen Eintritte, handelt eine offene
  Position zu ihrem Ende und stoppt dann endgültig.
- Eingaben und Eigenschaften lassen sich ändern, bis die Instanz zum
  ersten Mal startet. Danach bedeutet eine Änderung eine neue
  Instanz.
- Die Instanz-Seite zeigt Eigenkapital, die offene Position, die
  geschlossenen Trades, die Funding-Settlements und ein
  Ereignis-Log (Starts, Pausen, Datenlücken, nach einer
  Unterbrechung nachgespielte Balken) und exportiert ihre Trades als
  CSV.
- Paper Trading ist eine Simulation auf Live-Preisen. Ein
  Paper-Record zeigt, was diese Engine unter diesen Regeln gebucht
  hätte; er ist kein Versprechen irgendeines Live-Ergebnisses. Die
  App zeigt auch ein Live-Modus-Label, aber Live Trading ist eine
  spätere Phase: Nichts in DaChart kann eine echte Order platzieren.

## Layouts, Sharing und gespeicherte Ergebnisse

- **Share Links** veröffentlichen ein Layout als öffentliche,
  nur-lesbare Seite. Besucher sehen die Ergebnisse, die Ihr Client
  berechnet hat (Reihen, Trades, Tabellen, Zeichnungen).
  Skript-Quelltext ist nie Teil eines Shares: Das Share-Format hat
  kein Feld, das ihn halten könnte. Der Server speichert nur den
  SHA-256-Hash des Share-Tokens, nie den Token selbst.
- **Grants.** Ein Grant lässt ein anderes Konto eines Ihrer Skripte
  ausführen, ohne seinen Quelltext zu sehen.
- **Gespeicherte Ergebnisse.** Backtest- und Forward-Ergebnis-
  Pakete und berechnete Reihen-Plots lassen sich über die REST-API
  mit einem API-Token in die Results-Ansicht schieben, zum Beispiel
  durch den MCP-Server. Ein Reihen-Plot wird exakt so gerendert, wie
  er produziert wurde; DaChart berechnet ihn nie neu. Jedes
  Ergebnis-Paket trägt ein Fidelity-Label und sein Fill-Modell, also
  sagt ein Ergebnis immer, was es ist.
- **Die MCP-Verbindung** lässt einen KI-Assistenten in Ihrem
  Arbeitsbereich arbeiten: Charts öffnen, Layouts bauen, Indikatoren
  und Zeichnungen hinzufügen, Skripte speichern, Ergebnisse
  speichern und lesen. Sie braucht ein Konto und einen API-Token,
  erstellt und widerrufen auf der MCP-Zugangsseite in der App; diese
  Seite trägt die Schritt-für-Schritt-Einrichtung. Der Assistent
  handelt nur, wenn Sie ihn in Ihrer KI-App darum bitten. Er kann
  keine Layouts oder Ergebnisse löschen, nicht handeln und keine
  anderen Konten erreichen. Ein Token wird bei der Erstellung einmal
  gezeigt; nur sein Hash wird gespeichert, also behandeln Sie ihn
  wie ein Passwort.

## Aktien-Fundamentaldaten und der Stock Score

- Eine Aktien-Pane trägt ein Fundamentaldaten-Panel mit den
  Kennzahlen des Unternehmens (darunter Marktkapitalisierung,
  Kurs-Gewinn-Verhältnis, Gewinn pro Aktie, Dividendenrendite und
  der nächste Earnings-Termin), seinen Insider-Transaktionen und
  seinen institutionellen Haltern, alles wie von Yahoo berichtet.
- Der Stock Score bewertet eine Aktie auf fünf Dimensionen
  (Bewertung, Wachstum, finanzielle Gesundheit, Profitabilität,
  Dividende) als Satz von Pass/Fail-Checks gegen feste Bänder über
  Yahoos Kennzahlen. Die Bänder sind absolut: Yahoo trägt keine
  Peer-Durchschnitte, also gibt kein Check vor, relativ zu sein.
  Ein Check, dessen Eingabe fehlt, schrumpft die Zahl, statt zu
  scheitern.
- Ein Unternehmen, das keine Dividende zahlt, wird auf der
  Dividenden-Dimension gar nicht bewertet. Eine Ausschüttungspolitik
  ist kein Qualitätsmangel, also bleibt die Dimension aus der Summe.
- Der Analysten-Konsens wird angezeigt, aber nie bewertet, und nur,
  wenn mindestens 5 Meinungen existieren. Eine vereinfachte
  Discounted-Cash-Flow-Schätzung steht neben dem Score mit ihren
  gedruckten Annahmen (10 Jahre, 9% Diskontsatz, 2.5%
  Terminalwachstum); sie wird nie in den Score eingerechnet und ist
  kein fairer Wert.
- Der Score ist nur Orientierung. Er ist keine Anlageberatung und
  keine Empfehlung zu kaufen oder zu verkaufen.

## Ihre Daten und Privatsphäre

- Als Gast bleibt Ihr Arbeitsbereich (Layouts, Zeichnungen, Skripte,
  Watchlist) im lokalen Speicher Ihres Browsers auf diesem Gerät.
  Walk-forward-Ergebnisse bleiben ebenfalls auf dem Gerät, das sie
  berechnet hat, in der Datenbank des Browsers, und werden nie
  hochgeladen.
- Mit einem Konto werden Layouts, Skripte, die Watchlist, Alerts,
  gespeicherte Ergebnisse und Paper-Instanzen auf dem Server unter
  Ihrem Konto gehalten. Ihr Passwort wird als Argon2id-Hash
  gespeichert. Der Zugriffs-Token lebt nur im Speicher der App; ein
  rotierender Refresh-Cookie stellt die Sitzung nach einem Neuladen
  wieder her, und Ausloggen widerruft die Refresh-Sitzung.
- DaChart misst Feature-Nutzung mit einer selbst gehosteten
  Umami-Instanz. Die App sendet anonyme Nutzungs-Events: dass die
  App geöffnet wurde (als Gast oder mit einem Konto), dass ein
  Skript lief (ein Indikator oder eine Strategie), dass ein Backtest
  fertig wurde (mit der Trade-Zahl in einem groben Bucket: 0, 1 bis
  10, 11 bis 50 oder über 50), dass das Walk-forward-Panel geöffnet
  wurde, dass ein Registrieren-Knopf geklickt wurde und dass ein
  Share Link erstellt wurde. Die Events tragen nur Zahlen und
  Kategorien: nie ein Symbol, nie Skript-Quelltext, nie etwas, das
  einen Nutzer identifiziert. Wird der Tracker blockiert, verwirft
  die App die Events und funktioniert unverändert.

## Ein Wort zu Ergebnissen

DaChart ist Charting- und Testing-Software. Ein Backtest beschreibt,
was eine Strategie unter dem Ausführungsmodell und der Kostenbasis
getan hätte, die in seiner Offenlegung stehen; er ist kein
Versprechen über künftige Handelsergebnisse, und nichts in DaChart
ist eine Empfehlung zu handeln.
