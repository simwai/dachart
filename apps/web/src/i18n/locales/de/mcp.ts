// de messages for the mcp area. Keys are camelCase; the parity test
// (tests/i18n.test.ts) requires both locales to carry identical keys.
export default {
  ariaLabel: "MCP-Zugang",
  title: "MCP-Zugang",
  subtitle: "Anleitung und API-Tokens für den DaChart MCP-Server",
  closeTooltip: "MCP-Zugang schließen",
  guide: {
    intro: {
      ariaLabel: "Was die MCP-Verbindung ist",
      title: "Einen KI-Assistenten mit DaChart verbinden",
      body: "MCP ist ein offener Standard, mit dem du einen KI-Assistenten wie Claude mit Apps wie DaChart verbindest. Ist alles eingerichtet, sagst du dem Assistenten in deiner KI-App in normalen Worten, was er in DaChart tun soll: einen Chart öffnen, ein Layout bauen, einen deiner Indikatoren hinzufügen oder deine gespeicherten Ergebnisse nachsehen. Er macht nur etwas, wenn du ihn darum bittest.",
    },
    needs: {
      ariaLabel: "Was du für die Verbindung brauchst",
      title: "Was du brauchst",
      account:
        "Ein kostenloses DaChart-Konto und ein Token. Das Token erstellst du auf dieser Seite, es ist wie ein Schlüssel zu deinem Workspace.",
      program:
        "Das MCP-Programm von DaChart auf deinem Computer. Es ist ein eigenes kleines Programm, getrennt von der DaChart-App, und läuft mit Node.js, das es kostenlos gibt.",
      client: "Eine KI-App, die MCP kann, zum Beispiel Claude Desktop, Claude Code oder Cursor.",
    },
    setup: {
      ariaLabel: "Einrichtung in Schritten",
      title: "So richtest du es ein",
      step1Title: "1. Token erstellen",
      step1Body:
        "Gib unten im Token-Bereich einen Namen ein (zum Beispiel „Mein Laptop“) und erstelle das Token. Kopiere es gleich: Es wird nur einmal angezeigt.",
      step2Title: "2. Node.js installieren",
      step2Body:
        "Wenn Node.js 18 oder neuer noch nicht auf deinem Computer ist, lade es kostenlos von nodejs.org herunter. Das MCP-Programm braucht es, um zu laufen.",
      step3Title: "3. Das MCP-Programm holen",
      step3Body:
        "Das Programm ist ein eigener Teil des DaChart-Projekts, getrennt von der App: Sein Quellcode ist der Ordner mcp im Projekt-Repository, neben dem App-Code. Lade das Projekt von github.com/simwai/dachart herunter (oder nimm die Kopie, die du schon hast), öffne ein Terminal in seinem Ordner mcp und führe diese Befehle einmal aus:",
      step3After:
        "Danach ist das Programm die Datei dist/index.js in diesem Ordner. Im nächsten Schritt trägst du genau diesen Pfad ein.",
      step4Title: "4. Block in deine KI-App einfügen",
      step4Body:
        "Kopiere den Block unten. Ersetze PASTE-YOUR-TOKEN-HERE durch dein Token aus Schritt 1 und /path/to/dachart durch den Projektordner aus Schritt 3.",
      claudeDesktop:
        "Claude Desktop: Öffne die Einstellungen, dann Developer, dann Edit Config. Füge den Block in die Datei ein, die sich öffnet, speichere sie und starte Claude Desktop neu.",
      claudeCode:
        "Claude Code: Speichere den Block in einer Datei namens .mcp.json in deinem Projektordner.",
      cursor:
        "Cursor: Öffne Settings, dann MCP, dann „Add new global MCP server“, und füge den Block ein.",
      other:
        "Andere KI-Apps: Suche in den Einstellungen nach „MCP servers“, die meisten nehmen denselben Block.",
      webBaseNote:
        "Für die beiden Screenshot-Tools brauchst du bei den env-Werten einen Eintrag mehr: DACHART_WEB_BASE, mit der Adresse, unter der du DaChart im Browser öffnest (lokale Installation: http://localhost:5173).",
      copyFailed:
        "Kopieren hat nicht geklappt. Markiere den Text im Block und kopiere ihn von Hand.",
      step5Title: "5. KI-App neu starten und ausprobieren",
      step5Body:
        "Starte die KI-App neu, damit sie die Verbindung lädt, und probiere dann eine der Fragen unten. Sagt der Assistent, er habe keine DaChart-Tools, sitzt der Block meist in der falschen Datei, oder das Token fehlt.",
    },
    examples: {
      ariaLabel: "Beispiele, was du den Assistenten fragen kannst",
      title: "Was du fragen kannst",
      intro: "Tippe Anfragen wie diese in deiner KI-App ein:",
      openChart: "„Öffne den BTCUSDT-Chart im 4-Stunden-Timeframe.“",
      createLayout: "„Erstelle ein Layout mit BTCUSDT und ETHUSDT nebeneinander.“",
      watchlist: "„Füge SOLUSDT zu meiner Watchlist hinzu.“",
      results: "„Zeig mir die Backtest-Ergebnisse, die ich in DaChart gespeichert habe.“",
    },
    scope: {
      ariaLabel: "Was die Verbindung kann und was nicht",
      title: "Was die Verbindung kann und was nicht",
      canTitle: "In deinem Workspace kann sie:",
      canLayouts: "Charts öffnen und Layouts anlegen oder ändern, auch ihre Indikatoren",
      canScripts: "Skripte in deiner Bibliothek speichern und wieder löschen",
      canDrawings: "Zeichnungen und Watchlist-Einträge hinzufügen",
      canResults:
        "Backtest- und Forward-Ergebnisse speichern und lesen, Chart-Screenshots speichern",
      cannotTitle: "Sie kann nicht:",
      cannotDelete: "Layouts oder Ergebnisse löschen. Löschen geht nur in der App, bei dir",
      cannotTrade: "Handeln oder Orders aufgeben. DaChart hat keine Trading-Funktion",
      cannotAccounts:
        "Auf andere Konten zugreifen oder Tokens erstellen und widerrufen. Tokens verwaltest du nur auf dieser Seite",
      tokenNote:
        "Behandle dein Token wie ein Passwort: Wer es hat, kann in deinem Workspace arbeiten. Wenn dir das nicht geheuer ist, widerrufe es unten im Token-Bereich und erstelle ein neues. DaChart speichert von jedem Token nur den Hash, nie das Token selbst.",
    },
  },
  guest: {
    ariaLabel: "MCP-Zugang braucht ein Konto",
    title: "Für API-Tokens brauchst du ein kostenloses Konto",
    body: "Ein Token arbeitet von außerhalb des Browsers mit dem Workspace eines Kontos, also muss es ein Konto geben, zu dem es gehört. Deine Charts, Layouts und Skripte funktionieren hier auch ohne eins.",
    createAccount: "Kostenloses Konto erstellen",
    logIn: "Login",
  },
  tokens: {
    ariaLabel: "MCP-Tokens",
    title: "API-Tokens",
    description:
      "Ein Token gibt einem MCP-Programm über den MCP-Server vollen Zugriff auf dein DaChart: Ergebnisse und Plots schicken, Skripte speichern, Layouts und Indikatoren verwalten, Zeichnungen und Watchlist-Einträge hinzufügen, Charts öffnen. Das Token siehst du nur einmal, beim Erstellen. Gespeichert wird nur sein Hash.",
    copyNow: "Kopiere dieses Token jetzt, es wird nicht gespeichert:",
    copy: "Kopieren",
    copied: "Kopiert",
    dismiss: "Schließen",
    copyFailed:
      "Kopieren hat nicht geklappt. Markiere den Token-Text oben und kopiere ihn von Hand.",
    nameLabel: "Token-Name",
    namePlaceholder: "z. B. Research VM",
    create: "Token erstellen",
    created: "erstellt am {date}",
    lastUsed: "zuletzt benutzt am {date}",
    revoked: "widerrufen",
    revokeTooltip: "Token widerrufen",
  },
}
