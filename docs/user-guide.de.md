# DaChart Benutzerhandbuch

Was DaChart kann, wie es Skripte ausführt und wo seine
Pine-Unterstützung endet. Die projektinternen Begriffe (Pane, Studie,
Share Snapshot) erklärt das Glossar in `GLOSSARY.md` im
Repository-Wurzelverzeichnis.

## Erste Schritte

- Öffne die App und arbeite los. Ein Konto ist nicht nötig: Der
  Gast-Arbeitsbereich hält deine Layouts, Zeichnungen, Skripte und
  deine Watchlist im lokalen Speicher deines Browsers.
- Wenn du dich registrierst, zieht der Gast-Arbeitsbereich bei der
  ersten Anmeldung in dein Konto um. Mit Konto liegen Layouts, Skripte
  und Watchlist auf dem Server und werden auf jedem Gerät
  wiederhergestellt.
- Alerts, Share-Links und API-Tokens brauchen ein Konto. Alles andere
  funktioniert auch als Gast.
- Jede Layout-Änderung speichert automatisch. Es gibt keinen
  Speichern-Button, den man vergessen könnte.

## Ein Symbol finden

- Jede Pane hat ihr eigenes Symbol, ihre eigene Datenquelle und ihren
  eigenen Zeitrahmen. Die Suche reiht Treffer über alle Quellen, also
  ist derselbe Ticker an zwei Börsen zwei verschiedene Reihen.
- Krypto kommt von Bybit und von den Börsen in der CCXT-Registry, pro
  Pane wählbar. Aktien kommen von Yahoo.
- Krypto-Zeitrahmen: 1m, 15m, 1h, 4h, 1d. Aktien-Zeitrahmen: 1m, 15m,
  1h, 1d (Yahoo liefert keine 4h-Reihe, deshalb wird 4h für Aktien
  nicht angeboten).
- Scrollen nach links lädt die Historie nach; die Reihe endet am
  Listungsbeginn des Symbols.

## Charts

- Ein Layout hält 1 bis 4 Panes. Charttypen sind Kerzen und Heikin
  Ashi.
- Indikatoren sind Pine-Skripte. Wende eines aus dem Pine-Editor oder
  der Skriptbibliothek an; ob es den Preischart überlagert oder ein
  eigenes Panel bekommt, kommt aus der Deklaration des Skripts selbst.
  Die Eingaben einer Studie änderst du in ihren Einstellungen, und
  dasselbe Skript kann mehrmals auf dieselbe Pane angewendet werden.
- Zeichenwerkzeuge: Trendlinie, Strahl, Fibonacci-Retracement, Long-
  und Short-Position und ein Freihand-Pinsel. Zeichnungen werden pro
  Layout gespeichert.
- Die Bar-Wiedergabe schreitet Kerze für Kerze durch die Historie, so
  dass du ein Setup entstehen siehst, ohne Kerzen zu sehen, die noch
  nicht geschlossen hatten.
- Den Chart einer Pane kannst du als PNG-Bild speichern.
- Share-Links veröffentlichen ein Layout als öffentliche,
  schreibgeschützte Seite. Besucher sehen die Ergebnisse, die dein
  Client berechnet hat (Reihen, Trades, Tabellen, Zeichnungen).
  Skript-Quellcode ist nie Teil eines Shares: Das Share-Format hat
  kein Feld, das ihn aufnehmen könnte.
- Die Watchlist speichert Symbolverweise. Sie zeigt bewusst keine
  Live-Preise.

## Der Pine-Editor

- Schreibe oder füge ein Skript ein, führe es auf der aktiven Pane aus
  und speichere es in deiner Bibliothek. Eingebaute Beispielskripte
  zeigen die erwartete Form.
- Der Editor enthält einen Debugger, der einen Lauf Kerze für Kerze
  durchgeht.
- Skripte laufen in einem Web Worker in deinem Browser, nicht auf dem
  Server. Die einzige Ausnahme sind Skript-Alerts, die der Server
  selbst auswertet (siehe Alerts).

## Strategie-Tester

- Führe eine Strategie aus, und das Tester-Panel zeigt die
  Equity-Kurve, den Metrikensatz (unter anderem Nettogewinn,
  Profit-Faktor, maximaler Drawdown, Calmar und STERN), die komplette
  Trade-Liste und eine allfällig offene Position.
- Der Zeitbereich (Presets oder ein eigener Bereich) begrenzt, welche
  Trades zählen, nach Einstiegszeit. Die Strategie rechnet trotzdem
  über die volle Historie vor dem Bereich, damit Indikatoren ihren
  Vorlauf behalten; eine vor dem Bereich eröffnete Position zählt
  nicht.
- Die Eigenschaften des Testers (Zahnrad-Button in der Kopfzeile des
  Testers) setzen die Basis eines Laufs: Startkapital, Ordergröße
  (Kontrakte, ein Geldbetrag oder ein Prozent des Kapitals),
  Pyramiding, Kommission (Prozent des Orderwerts, Betrag pro Kontrakt
  oder Betrag pro Order), Slippage in Ticks und den risikofreien
  Zinssatz. Die Werte, die ein Lauf verwendet hat, stehen in der
  Disclosure-Zeile des Testers und in jedem Export.
- Ergebnisse exportierst du als CSV oder PDF. Der Export trägt
  dieselbe Disclosure wie das Panel, inklusive der Kostenbasis.
- Der Tester ist eine Simulation. DaChart hat keine Broker-Anbindung
  und platziert nie eine echte Order.

### Der STERN-Score

STERN ist DaCharts eigener Score: Er wurde für DaChart entwickelt,
existiert sonst nirgendwo und bewertet einen Lauf von 0 bis 100,
höher ist besser. Weil keine externe Quelle ihn definiert, steht
hier seine exakte Definition. Jeder geschlossene Trade trägt seine
Rendite am Risikokapital bei (in DaChart das Startkapital des Laufs):

```latex
r_i = \frac{\mathrm{PnL}_i}{K}
\sigma_{\mathrm{down}} = \sqrt{\frac{1}{n}\sum_{i=1}^{n} \min(r_i - \mathrm{MAR},\, 0)^2} \cdot \sqrt{365}
\mathrm{CAGR} = \left( \prod_{i=1}^{n} (1 + r_i) \right)^{365/n} - 1
E_t = \prod_{i=1}^{t} (1 + r_i), \qquad \mathrm{DD}_t = \frac{E_t}{\max_{s \le t} E_s} - 1
\mathrm{MDD} = -\min_{t} \mathrm{DD}_t, \qquad \mathrm{UI} = \sqrt{\frac{1}{n} \sum_{t=1}^{n} \mathrm{DD}_t^{2}}
P = 1 + \frac{\mathrm{MDD}}{0.10} + \lambda \cdot \frac{\mathrm{UI}}{0.04}
C = \frac{1}{1 + e^{-0.1\,(n - 20)}}
\mathrm{raw} = \frac{\mathrm{CAGR}}{\sigma_{\mathrm{down}}} \cdot \frac{1}{P} \cdot C
F = \min\left(1,\; \sqrt{\frac{n}{20}}\right)
\mathrm{STERN} = \operatorname{clamp}\left( 20 \cdot \log_{10}(\mathrm{raw} + 1),\; 0,\; 100 \right) \cdot F
```

In Worten: Der Rohscore ist das Wachstum pro Jahr (CAGR) geteilt
durch die Downside Deviation, nochmals geteilt durch die Survival
Penalty P und skaliert mit der Confidence C. STERN bildet raw dann
mit einem Zehnerlogarithmus auf 0 bis 100 ab, und der
Trade-Anzahl-Faktor F skaliert das Ergebnis: voller Wert ab 20
Trades, darunter √(n/20) davon, sodass ein dünner Lauf eine
geschrumpfte Version seines Urteils behält statt einer flachen 0.

Die Symbole und die Referenzparameter:

- `n`: die Anzahl der geschlossenen Trades im Lauf.
- `PnL_i`: der Gewinn oder Verlust von Trade i, in Geld.
- `r_i`: die Rendite von Trade i, gemessen am Risikokapital.
- `K`: das Risikokapital. In DaChart ist das das Startkapital des
  Laufs.
- `MAR = 0`: minimale akzeptable Rendite. Jede Rendite unter 0 zählt
  voll, nichts wird verziehen.
- `σ_down`: Downside Deviation, die Wurzel aus dem Mittel der
  quadrierten negativen Renditen, mit der Wurzel aus 365 auf ein
  Jahr gerechnet.
- `CAGR`: zusammengesetzte jährliche Wachstumsrate der aufgezinsten
  Trade-Renditen.
- `E_t`: das Kapital nach Trade t, beginnend bei 1, aufgezinst mit
  jeder Trade-Rendite.
- `DD_t`: der Drawdown nach Trade t: wie weit das Kapital unter
  seinem bisherigen Höchststand liegt, als negative Bruchzahl.
- `MDD`: maximaler Drawdown, der tiefste Drawdown des Laufs, als
  positive Bruchzahl.
- `UI`: Ulcer Index, die Wurzel aus dem Mittel aller quadrierten
  Drawdowns, Tiefe und Dauer zählen also zusammen.
- `P`: Survival Penalty. Sie wächst mit MDD und UI und teilt den
  Rohscore.
- `lambda = 1.0`: das Gewicht des Ulcer Index in der Survival
  Penalty.
- `mdd_ref = 0.10`: Referenz-Drawdown (10%). Ein maximaler Drawdown
  von 10% addiert genau 1 zur Penalty.
- `ui_ref = 0.04`: Referenz-Ulcer-Index (4%). Ein Ulcer Index von 4%
  addiert genau Lambda zur Penalty.
- `C`: Confidence, eine Sigmoidfunktion der Trade-Anzahl: bei 20
  Trades genau 0.5, mit mehr Trades gegen 1.
- `raw`: der unskalierte Score, vor der Log-Transformation.
- `365`: Perioden pro Jahr. Jeder Trade zählt als eine Periode, die
  Annualisierung läuft also über Trades, nicht über Kalenderzeit in
  Kerzen.
- `F`: Trade-Anzahl-Faktor, min(1, √(n/20)). Ab 20 geschlossenen
  Trades zählt der Score voll; darunter schrumpft er mit der Wurzel
  aus der Anzahl gegen 0 (5 Trades: halb, 10 Trades: etwa 0,71).

STERN ist 0, der Lauf ist also nicht bewertbar, sobald einer dieser
Fälle eintritt:

- Das aufgezinste Wachstum ist nicht positiv (CAGR ist 0 oder
  negativ).
- Die Downside Deviation ist praktisch null (kleiner als
  0.00000001): Kein Verlusttrade hat das Ergebnis bewegt, also gibt
  es kein Risiko, zu dem das Wachstum ins Verhältnis gesetzt werden
  könnte.
- Ein einzelner Trade verliert das ganze Risikokapital oder mehr
  (1 + r_i ist 0 oder negativ): Ruin.
- Eine Trade-Rendite ist keine endliche Zahl, oder der Rohscore
  kommt nicht endlich und positiv heraus.

## Ausführungsmodell

Diese Regeln gelten für jeden Skriptlauf in DaChart: Indikatoren,
Strategien, den Debugger und die serverseitigen Skript-Alerts.

- **Nur geschlossene Kerzen.** Ein Lauf bekommt abgeschlossene Kerzen;
  die gerade entstehende Kerze ist ausgeschlossen. Ohne diese Regel
  könnte ein Signal erscheinen und wieder verschwinden, während seine
  Kerze sich noch bewegt, und ein Ergebnis hinge davon ab, wann man
  gerade hingeschaut hat.
- **Ein Signal füllt frühestens zur Eröffnung der nächsten Kerze.**
  Ein Signal aus Kerze t kann nur auf Information handeln, die
  existiert, sobald Kerze t geschlossen hat, also füllt seine Order
  zur Eröffnung von Kerze t+1. Eine Füllung auf der Signalkerze selbst
  würde Information aus dem Schluss dieser Kerze ausgeben, bevor
  dieser Schluss existierte.
- **Höhere Zeitrahmen kommen nur aus abgeschlossenen Kerzen.** Ein
  Wert eines höheren Zeitrahmens in einem Lauf entsteht aus
  abgeschlossenen Kerzen dieses Zeitrahmens; die noch entstehende
  Kerze des höheren Zeitrahmens wird nie gelesen. Sie zu lesen würde
  die Zukunft der laufenden Kerze in die Vergangenheit lecken.
- **Exit-Level werden an geschlossenen Kerzen geprüft
  (Close-Cross).** Ein Stop, Take-Profit oder Trailing-Level zählt als
  getroffen, wenn eine Kerze durch es hindurch schließt, nicht wenn
  ein Docht es in einer entstehenden Kerze berührt. Ein Docht ist in
  diesem Modell kein Preis, zu dem jemand hätte handeln können, und
  ihn zu zählen würde Strategien für Bewegungen bestrafen, die vor
  dem Schluss umgekehrt sind.
- **Nichts repaintet.** Ein Wert oder Signal, das für eine Kerze
  gezeigt wird, ändert sich danach nie, weil die Kerze, aus der es
  berechnet wurde, sich nie ändert.
- **Funding ist echt und nie still null.** Für Symbole mit einer
  Funding-Historie berechnet der Tester das Funding aus der echten
  Funding-Raten-Historie der Börse. Wo die Historie einen Trade nicht
  abdeckt, steht der Funding-Wert als nicht verfügbar da, nie als
  null.
- **Die Disclosure-Zeile ist der Vertrag.** Jedes Tester-Ergebnis
  nennt das Ausführungsmodell und die Kostenbasis, die der Lauf
  verwendet hat. Ein Ergebnis, das mit 0 % Kommission und 0 Slippage
  gelaufen ist, sagt das, im Panel und im Export.

## Pine-Skript: Unterstützung und Grenzen

DaChart führt Pine über die OpenPineScript-Engine in deinem Browser
aus. Die meisten Indikatoren und Strategien, die für TradingView
geschrieben wurden, laufen unverändert, aber das Ausführungsmodell
oben ist strenger als TradingViews Voreinstellungen, und manches
TradingView-Verhalten wird nicht nachgebildet.

- **Die `strategy()`-Deklaration ist die Standardbasis.**
  Startkapital, Ordergröße, Pyramiding, Kommission, Slippage und der
  risikofreie Zinssatz kommen aus dem `strategy()`-Aufruf des Skripts,
  ausser du überschreibst sie in den Eigenschaften des Testers.
  Überschreibungen gelten nur für diese Layout-Instanz und ändern das
  Skript nie.
- **Nicht deklarierte Kommission ist 0, nicht deklarierte Slippage
  ist 0.** Deklariert ein Skript keines von beiden, enthält sein
  Ergebnis gar keine Handelskosten. Realistische Werte setzt du in den
  Eigenschaften des Testers; die Disclosure-Zeile zeigt so oder so,
  was verwendet wurde.
- **Versions-Fallbacks unterscheiden sich.** Ein Skript, das kein
  Startkapital deklariert, startet unter Pine v6 und v1 bis v4 von
  100.000 und unter v5 von 1.000.000, ausser die Eigenschaften des
  Testers setzen ein Kapital.
- **Funding ist nicht Teil der Pine-Engine.** DaChart berechnet es
  nach dem Lauf, aus der echten Funding-Historie der Börse, bepreist
  über Kerzenschlüsse (der Tester hat keine Mark-Price-Reihe). Funding
  erscheint als Spalte pro Trade, als Funding-Summe und als eigene
  Zahl "Nettogewinn inkl. Funding". Es geht nicht in die Equity-Kurve
  und nicht in den Nettogewinn in der Kopfzeile ein, die beiden Zahlen
  können also auseinanderfallen, und beide sind beschriftet.
- **Margin wird aufgezeichnet, nicht durchgesetzt.** `margin_long`
  und `margin_short` in einem Skript werden gelesen, aber die Engine
  löst nie einen Margin Call aus, deshalb bieten die Eigenschaften
  des Testers sie nicht als Einstellung an.
- **`calc_on_every_tick` hat keine Wirkung.** DaChart führt ein Skript
  nie auf der entstehenden Kerze aus, es gibt also keine
  Intra-Kerzen-Neuberechnungen, für die man sich entscheiden könnte.
- **Unterstützt ist:** Indikatoren und Strategien mit Eingaben, Plots,
  Fills, Labels und Tabellen; `alertcondition`-Deklarationen (von
  Skript-Alerts verwendet); der Debugger; und im Tester der volle
  Metrikensatz und CSV/PDF-Export. Verwendet ein Skript ein Konstrukt,
  das die Engine nicht umsetzt, meldet der Lauf einen Fehler, statt zu
  raten.

## Alerts

- **Preis-Alerts** sind One-Shot: Ein Alert feuert einmal, wenn seine
  Preisbedingung erfüllt ist, und schaltet sich dann selbst aus. Sie
  werden auf dem Server ausgewertet, funktionieren also auch, wenn
  die App geschlossen ist.
- **Skript-Alerts** beobachten eine `alertcondition`, die in einem
  gespeicherten Skript deklariert ist. Der Server wertet sie jede
  Minute neu aus, nur auf geschlossenen Kerzen, unter demselben
  Ausführungsmodell wie jeder andere Lauf. Pro Konto können höchstens
  50 Skript-Alerts gleichzeitig aktiv sein; einen Alert kannst du
  jederzeit pausieren oder löschen.
- Die Zustellung ist nur in der App: DaChart zeigt Auslösungen in der
  App und behält dort eine Auslöse-Historie. Es gibt keine Zustellung
  per E-Mail oder Push.

## Ein Wort zu Ergebnissen

DaChart ist Charting- und Test-Software. Ein Backtest beschreibt, was
eine Strategie unter dem Ausführungsmodell und der Kostenbasis getan
hätte, die in seiner Disclosure stehen; er ist kein Versprechen über
künftige Handelsergebnisse, und nichts in DaChart ist eine Empfehlung
zu handeln.
