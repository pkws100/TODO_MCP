# LM Studio anbinden

Stand dieser Dokumentation: `2026-04-05`

## Kurzfassung

LM Studio kann lokale und entfernte MCP-Server anbinden. Das unten gezeigte
`mcp.json`-Beispiel ist der lokale `STDIO`-Weg, bei dem LM Studio den Server
selbst per `node .../dist/src/index.js` startet. Wenn unser Todos MCP Server
stattdessen bereits in Docker laeuft, ist das bei uns in erster Linie ein
separater `HTTP`-Betrieb und nicht mehr dieses lokale Startmodell.

## Wichtiger Transport-Hinweis

Diese Seite dokumentiert den lokalen `STDIO`-Start aus LM Studio heraus.

- Verwenden Sie die JSON-Konfiguration mit `command` und `args`, wenn LM Studio
  den MCP-Server direkt auf demselben Rechner starten soll.
- Verwenden Sie den Docker-Pfad, wenn der MCP-Server bereits als laufender
  HTTP-Dienst bereitgestellt wird.
- Fuer den Container-Betrieb in diesem Repo ist
  [Docker und Docker Compose](/c:/TODO_MCP/docs/docker-compose.md) die
  massgebliche Betriebsdoku.

## Voraussetzungen

1. LM Studio in einer Version mit MCP-Host-Unterstuetzung.
2. Node.js `20+` ist installiert.
3. Das Projekt wurde vorbereitet:

```bash
npm install
npm run build
```

4. Sie kennen den absoluten Pfad zum Repo, zum Beispiel `C:\\TODO_MCP`.
5. Sie haben einen gueltigen `FIRMWARE_API_KEY`.

## Konfiguration in LM Studio

LM Studio laedt MCP-Server ueber `mcp.json`. Laut LM-Studio-Doku oeffnen Sie
die Datei am einfachsten direkt in der App ueber:

`Program -> Install -> Edit mcp.json`

Unter Windows liegt diese Datei laut LM-Studio-Blog typischerweise unter:

`%USERPROFILE%\\.lmstudio\\mcp.json`

## Beispielkonfiguration

Wenn dieses Repo unter `C:\\TODO_MCP` liegt, koennen Sie diesen Eintrag in
`mcp.json` verwenden:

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

Wenn `node` nicht im `PATH` liegt, ersetzen Sie `command` durch den absoluten
Pfad aus `where node`.

## Wenn der Server in Docker laeuft

Dann gilt das obige `mcp.json`-Beispiel nicht als Startanleitung fuer den
Server selbst, weil der Prozess bereits getrennt als Container laeuft.

Wichtig ist die Trennung:

- Diese Seite beschreibt den lokalen `STDIO`-Start.
- Der Containerpfad in diesem Repo beschreibt den dauerhaften `HTTP`-Betrieb.
- Wenn Sie den Server zentral im LAN oder hinter einem Proxy bereitstellen
  wollen, folgen Sie [docs/docker-compose.md](/c:/TODO_MCP/docs/docker-compose.md).

Ob LM Studio in Ihrem konkreten Setup direkt auf den laufenden HTTP-Endpunkt
zeigen oder den Server weiterhin lokal per `STDIO` starten soll, haengt dann
von Ihrem gewaehlten Host-Betriebsmodell ab. Diese Seite bleibt bewusst bei der
lokalen `STDIO`-Variante.

## Wenn der Server im LAN per HTTP erreichbar ist

LM Studio unterstuetzt laut offizieller Doku auch entfernte MCP-Server in
`mcp.json`. Fuer unseren MCP-Server im LAN tragen Sie dann keine lokale
`command`-/`args`-Konfiguration mehr ein, sondern eine `url` plus die noetigen
`headers`.

Beispiel fuer einen Docker- oder Server-Betrieb im LAN:

```json
{
  "mcpServers": {
    "firmware-todos-lan": {
      "url": "http://192.168.178.50:8787/mcp",
      "headers": {
        "Authorization": "Bearer CHANGE_ME"
      }
    }
  }
}
```

Dabei gilt:

- `url` ist der erreichbare MCP-Endpunkt Ihres Servers, zum Beispiel
  `http://<server-ip>:8787/mcp`.
- Im Header muss der in Ihrem Server gesetzte
  `MCP_HTTP_BEARER_TOKEN` uebergeben werden:
  `Authorization: Bearer <token>`.
- Wenn Sie `MCP_HTTP_BASE_PATH` geaendert haben, muss die `url` in
  `mcp.json` denselben Pfad verwenden.
- Fuer reinen LAN-Betrieb ist `http://` technisch moeglich. Fuer Zugriffe ueber
  Proxy oder Internet sollte davor `https://` stehen.

Wenn Ihr Docker-Server also auf `192.168.178.50` laeuft und im Container
`MCP_HTTP_PORT=8787` sowie `MCP_HTTP_BASE_PATH=/mcp` nutzt, ist dies die
passende LM-Studio-Konfiguration:

```json
{
  "mcpServers": {
    "firmware-todos-lan": {
      "url": "http://192.168.178.50:8787/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_MCP_HTTP_BEARER_TOKEN"
      }
    }
  }
}
```

Das ersetzt in diesem Fall die lokale `node dist/src/index.js`-Variante
vollstaendig.

## Einbindung Schritt fuer Schritt

1. Bauen Sie das Projekt mit `npm run build`.
2. Oeffnen Sie in LM Studio `Program -> Install -> Edit mcp.json`.
3. Fuegen Sie den passenden Eintrag in `mcpServers` ein:
   `command`/`args` fuer lokalen `STDIO`-Start oder `url`/`headers` fuer den
   laufenden LAN-/Docker-Server.
4. Setzen Sie mindestens `FIRMWARE_API_KEY`.
5. Passen Sie den Pfad zu `dist\\src\\index.js` an, falls das Repo an einem
   anderen Ort liegt.
6. Speichern Sie die Datei, damit LM Studio den Server neu laedt.

## Test nach der Einbindung

- Starten Sie einen Chat mit einem Modell, das Toolnutzung gut unterstuetzt.
- Testen Sie zuerst `health`.
- Fragen Sie danach bewusst: `Was haben wir heute zu tun?`
- Fuer diesen Fall soll das Modell `tickets_today` verwenden, nicht
  `tickets_search`.
- Fragen Sie danach bewusst: `Welche offenen Tickets hat Herr Pittroff?`
- Fuer diesen Fall soll das Modell `tickets_backlog` mit `assignee_hint`
  verwenden, nicht `tickets_next`.
- Fragen Sie danach bewusst: `Was ist das naechste Ticket?`
- Fuer diesen Fall soll das Modell `tickets_next` verwenden, nicht
  `tickets_search`.
- Fragen Sie danach bewusst: `Welche Tickets sind offen?`
- Fuer diesen Fall soll das Modell `tickets_list` verwenden, nicht
  `tickets_search` mit dem Wort `offen`.
- Fragen Sie danach bewusst: `Zeig mir alle Tickets.`
- Fuer diesen Fall soll das Modell `tickets_list` mit `scope: "all"` verwenden.
- Nutzen Sie `tickets_search` nur fuer echte Stichwortsuche wie
  `Suche Tickets mit rollout`.
- Beobachten Sie die Tool-Bestaetigungen von LM Studio und pruefen Sie die
  uebergebenen Argumente vor der Ausfuehrung.

## Empfohlene Prompt-Nutzung

Fuer gute Ergebnisse mit lokalen Modellen hilft es, die Toolabsicht kurz
mitzugeben:

- `Zeig mir die verfuegbaren Verantwortlichen. Nutze assignees_list.`
- `Was haben wir heute zu tun? Nutze tickets_today.`
- `Was liegt heute fuer die IT Abteilung an? Nutze tickets_today mit assignee_hint.`
- `Welche offenen Tickets hat Herr Pittroff? Nutze tickets_backlog mit assignee_hint.`
- `Welche offenen Tickets liegen fuer die IT Abteilung an? Nutze tickets_backlog mit assignee_hint.`
- `Was ist das naechste Ticket? Nutze tickets_next.`
- `Wer hat als naechstes was zu tun? Nutze tickets_next ohne Filter.`
- `Was ist das naechste Ticket fuer Herr Pittroff? Nutze tickets_next mit assignee_hint.`
- `Welche Tickets sind offen? Nutze tickets_list fuer offene Tickets.`
- `Zeig mir alle Tickets. Nutze tickets_list mit scope all.`
- `Zeig mir die komplette Aufgabe von Ticket 58. Nutze tickets_get mit full_description.`
- `Zeig mir Tickets mit Status wartet. Nutze tickets_list.`
- `Suche Tickets mit rollout. Nutze tickets_search nur fuer Stichwortsuche.`
- `Erstelle ein Ticket fuer die IT Abteilung, dass meine Kasse einen schwarzen Bildschirm zeigt. Nutze tickets_create mit assignee_hint.`
- `Markiere Ticket 99 als erledigt. Nutze tickets_set_status mit status plus close_note.`
- `Add a comment to ticket 99. Use tickets_add_comment with comment.`
- `Upload a PDF attachment. Use attachments_upload with filename, content_type and content.`
- `Create a ticket for IT: the cash register shows a black screen. Use tickets_create with assignee_hint plus title/description helpers.`
- `Mark ticket 99 as done. Use tickets_set_status with status plus close_note.`
- `Lade danach bei Bedarf ein einzelnes Ticket mit tickets_get.`

## Troubleshooting

- Wenn die Tools fehlen, pruefen Sie zuerst die Syntax von `mcp.json`.
- Wenn der Prozess nicht startet, pruefen Sie `command`, `args` und den
  absoluten Pfad zu `dist\\src\\index.js`.
- Wenn nur `assignees_list` oder Write-Tools abbrechen, pruefen Sie zuerst
  `MCP_ASSIGNEE_ROUTING_PATH` und verwenden Sie einen absoluten Pfad.
- Wenn der Server bereits in Docker laeuft, mischen Sie nicht unbewusst beide
  Betriebsarten. Entscheiden Sie bewusst zwischen lokalem `STDIO`-Start und
  separatem `HTTP`-Dienst.
- Wenn der LAN-Server nicht verbunden wird, pruefen Sie `url`,
  `MCP_HTTP_BASE_PATH`, Firewall, Portfreigabe und den Bearer-Token im
  `Authorization`-Header.
- Wenn Deadline-Fragen falsch als Suche behandelt werden, weisen Sie das Modell
  explizit auf `tickets_today` hin.
- Wenn personenbezogene offene Ticketlisten falsch als Next-Task-Frage
  behandelt werden, weisen Sie das Modell explizit auf `tickets_backlog` hin.
- Wenn Nachfolge- oder Kapazitaetsfragen falsch als Suche behandelt werden,
  weisen Sie das Modell explizit auf `tickets_next` hin.
- Wenn Anfragen die lokale Modell-Session ueberladen, reduzieren Sie die
  Parallelitaet und nutzen Sie zunaechst kurze, klare Tool-Prompts.
- Wenn die REST-Verbindung scheitert, pruefen Sie `FIRMWARE_BASE_URL` und
  `FIRMWARE_API_KEY`.

## Quellen

- LM Studio Docs, "Use MCP Servers":
  https://lmstudio.ai/docs/app/mcp
- LM Studio Blog, "LM Studio 0.3.17":
  https://lmstudio.ai/blog/lmstudio-v0.3.17
