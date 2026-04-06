# Claude Desktop anbinden

Stand dieser Dokumentation: `2026-04-05`

## Kurzfassung

Claude Desktop kann lokale MCP-Server direkt starten. Unser Todos MCP Server
passt gut in dieses Modell, weil er weiterhin direkt ueber `STDIO` laeuft. Das
unten gezeigte Beispiel ist deshalb ausdruecklich eine lokale `STDIO`
Konfiguration. Wenn der Server bereits in Docker laeuft, ist das ein
separater `HTTP`-Betrieb und nicht mehr die hier beschriebene lokale
Startvariante.

## Wichtiger Transport-Hinweis

Diese Seite beschreibt Claude Desktop als lokalen `STDIO`-Host.

- Verwenden Sie die JSON-Konfiguration mit `command` und `args`, wenn Claude
  Desktop den Server selbst lokal starten soll.
- Verwenden Sie den Docker-Pfad, wenn der Server bereits als dauerhafter
  `HTTP`-Dienst laeuft.
- Fuer den Container-Betrieb in diesem Repo ist
  [Docker und Docker Compose](/c:/TODO_MCP/docs/docker-compose.md) die
  massgebliche Betriebsdoku.

## Voraussetzungen

1. Node.js `20+` ist installiert.
2. Das Projekt wurde vorbereitet:

```bash
npm install
npm run build
```

3. Sie kennen den absoluten Pfad zu diesem Repo, zum Beispiel `C:\\TODO_MCP`.
4. Sie haben einen gueltigen `FIRMWARE_API_KEY`.

## Wichtiger Hinweis zu Pfaden und Umgebungswerten

Claude Desktop startet MCP-Server nicht zuverlaessig mit einem sinnvollen
Projekt-Arbeitsverzeichnis. Verwenden Sie deshalb in der Konfiguration immer
absolute Pfade und setzen Sie alle benoetigten Umgebungswerte explizit in `env`.

## Konfigurationsdatei

Fuer Claude Desktop wird auf Windows typischerweise
`%APPDATA%\\Claude\\claude_desktop_config.json` verwendet.

## Beispielkonfiguration

Wenn dieses Repo unter `C:\\TODO_MCP` liegt, koennen Sie folgende Konfiguration
direkt als Ausgangspunkt verwenden:

```json
{
  "mcpServers": {
    "firmware-todos": {
      "command": "node",
      "args": [
        "C:\\\\TODO_MCP\\\\dist\\\\src\\\\index.js"
      ],
      "env": {
        "FIRMWARE_BASE_URL": "https://kasse.scoobu.org/REST/api.php",
        "FIRMWARE_API_KEY": "CHANGE_ME",
        "FIRMWARE_TIMEOUT_MS": "30000",
        "MCP_SERVER_NAME": "firmware-todos-mcp-server",
        "LOG_LEVEL": "info",
        "MCP_STDIO_ENABLED": "true",
        "MCP_HTTP_ENABLED": "false",
        "MCP_ASSIGNEE_ROUTING_PATH": "C:\\\\TODO_MCP\\\\config\\\\assignee-routing.json"
      }
    }
  }
}
```

Wenn `node` bei Ihnen nicht im `PATH` liegt, ersetzen Sie `command` durch den
absoluten Pfad aus `where node`.

## Wenn der Server in Docker laeuft

Dann bleibt Claude Desktop als lokaler `STDIO`-Host und der Containerpfad als
separater `HTTP`-Dienst sauber getrennt.

Praktisch bedeutet das:

- Die Konfiguration auf dieser Seite gilt fuer lokal gestartete Prozesse.
- Der Docker-Container ist in diesem Repo fuer `HTTP` gedacht, nicht fuer den
  Claude-Desktop-Standardweg.
- Wenn Sie den Server zentral oder serverseitig betreiben wollen, folgen Sie
  [docs/docker-compose.md](/c:/TODO_MCP/docs/docker-compose.md).

## Einbindung Schritt fuer Schritt

1. Bauen Sie das Projekt mit `npm run build`.
2. Oeffnen oder erstellen Sie `claude_desktop_config.json`.
3. Fuegen Sie den Eintrag fuer `firmware-todos` ein.
4. Ersetzen Sie mindestens `FIRMWARE_API_KEY`.
5. Passen Sie den Pfad zu `dist\\src\\index.js` an, falls das Repo nicht unter
   `C:\\TODO_MCP` liegt.
6. Beenden Sie Claude Desktop vollstaendig und starten Sie die App neu.

## Test nach der Einbindung

- Fragen Sie Claude zuerst nach einem sicheren Read-Call wie `health`.
- Fragen Sie danach zuerst `Was haben wir heute zu tun?`, damit das Modell
  `tickets_today` fuer Deadline-Fragen nutzt.
- Fragen Sie danach auch `Welche offenen Tickets hat Herr Pittroff?`, damit
  das Modell `tickets_backlog` fuer personenspezifische offene Bestandsfragen
  nutzt.
- Fragen Sie danach auch `Was ist das naechste Ticket?`, damit das Modell
  `tickets_next` fuer Next-Task-Fragen nutzt.
- Fragen Sie danach zuerst `Welche Tickets sind offen?`, damit das Modell
  `tickets_list` fuer offene Tickets nutzt.
- Fragen Sie danach auch `Zeig mir alle Tickets.`, damit das Modell
  `tickets_list` mit `scope: "all"` nutzt.
- Nutzen Sie `tickets_search` anschliessend nur fuer echte Stichwortsuche.
- Fuer Schreibaktionen bevorzugen Sie Prompts, die die MCP-Hilfsfelder
  widerspiegeln, zum Beispiel `close_note`, `comment`, `participant_ids` oder
  `content_type`.
- Fuer Deadline-Fragen bevorzugen Sie Prompts wie `Was haben wir heute zu tun?`
  oder `Was liegt heute fuer Bearbeiter X an?`, damit Claude `tickets_today`
  statt Volltextsuche nutzt.
- Fuer offene Ticketlisten pro Bearbeiter bevorzugen Sie Prompts wie
  `Welche offenen Tickets hat Herr Pittroff?`, damit Claude `tickets_backlog`
  statt `tickets_next` nutzt.
- Fuer Nachfolge-Fragen bevorzugen Sie Prompts wie `Was ist das naechste Ticket?`
  oder `Wer hat als naechstes was zu tun?`, damit Claude `tickets_next`
  statt Volltextsuche nutzt.
- Wenn Sie die komplette Aufgabenbeschreibung wollen, formulieren Sie das
  explizit, damit Claude `tickets_get` mit `full_description` nutzt.
- Pruefen Sie, ob die Tools sichtbar sind und aufrufbar werden.
- Fuehren Sie Schreibaktionen erst aus, wenn der Ziel-Key und die Ziel-REST-URL
  bewusst gesetzt wurden.

## Troubleshooting

- Wenn kein Tool auftaucht, pruefen Sie zuerst die JSON-Syntax in
  `claude_desktop_config.json`.
- Wenn der Start fehlschlaegt, pruefen Sie, ob `node` im `PATH` liegt oder ob
  ein absoluter Pfad zum Node-Executable noetig ist.
- Wenn nur `assignees_list` oder Write-Tools abbrechen, pruefen Sie zuerst den
  absoluten Wert von `MCP_ASSIGNEE_ROUTING_PATH`.
- Wenn der Server bereits in Docker laeuft, verwenden Sie diese Seite nicht als
  Container-Startanleitung. Dafuer gilt die Docker-Doku.
- Wenn der Server startet, aber keine Firmware-Verbindung zustande kommt,
  pruefen Sie `FIRMWARE_BASE_URL` und `FIRMWARE_API_KEY`.
- Wenn relative Pfade verwendet wurden, ersetzen Sie sie durch absolute Pfade.
- Claude Desktop schreibt MCP-Logs unter Windows laut MCP-Doku typischerweise
  nach `%APPDATA%\\Claude\\logs`.

## Quellen

- Model Context Protocol Docs, "Connect to local MCP servers":
  https://modelcontextprotocol.io/quickstart/user
- Model Context Protocol Docs, "Debugging":
  https://modelcontextprotocol.io/docs/tools/debugging
- Anthropic Claude Code Docs, "Connect Claude Code to tools via MCP":
  https://docs.anthropic.com/en/docs/claude-code/mcp
