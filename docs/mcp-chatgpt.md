# ChatGPT anbinden

Stand dieser Dokumentation: `2026-04-05`

## Kurzfassung

Unser MCP-Server unterstuetzt jetzt zwar zusaetzlich einen optionalen
`Streamable HTTP`-Transport, ChatGPT unterstuetzt aber weiterhin keine direkte
Verbindung zu rein lokalen MCP-Servern. Fuer ChatGPT brauchen Sie deshalb einen
oeffentlich erreichbaren Remote-MCP-Endpunkt ueber HTTPS.

## Was heute moeglich ist

- ChatGPT unterstuetzt aktuell nur Remote-MCP, nicht lokale
  `STDIO`-Verbindungen.
- Full MCP mit Schreib-/Aenderungsaktionen ist laut OpenAI derzeit fuer
  `ChatGPT Business` und `ChatGPT Enterprise/Edu` im Web relevant.
- Pro Nutzer koennen laut OpenAI aktuell nur MCPs mit `read/fetch`
  Berechtigungen in Developer Mode verbinden.

Fuer unseren Todos-Server bedeutet das:

- Die neue HTTP-Option in diesem Repo ist eine technische Grundlage fuer
  spaetere Remote-MCP-Nutzung.
- Der neue Docker-/Compose-Pfad erleichtert einen stabilen `HTTP`-Betrieb,
  ersetzt aber weiterhin nicht oeffentliche HTTPS-Erreichbarkeit und passende
  Remote-Authentifizierung.
- Wenn der Server bereits im Docker-Container laeuft, ist das ein guter
  Betriebsweg fuer einen dauerhaften `HTTP`-Dienst, aber noch kein fertiger
  ChatGPT-Connector.
- Fuer eine echte ChatGPT-Nutzung reicht ein nur lokal gebundener oder nur im
  LAN erreichbarer Endpunkt weiterhin nicht aus.
- Zusaetzlich brauchen Sie oeffentliche Erreichbarkeit, HTTPS und eine fuer
  ChatGPT passende Authentifizierung.

## Voraussetzungen

1. Ein ChatGPT-Workspace mit passendem Plan.
2. Developer Mode ist durch Admins oder Owners aktiviert.
3. Ein oeffentlich erreichbarer Remote-MCP-Endpunkt ueber HTTPS.
4. Eine passende Authentifizierungsstrategie fuer diesen Remote-Endpunkt.

## Einbindung in ChatGPT

1. Oeffnen Sie ChatGPT im Web.
2. Lassen Sie Developer Mode fuer den Workspace aktivieren.
3. Aktivieren Sie Developer Mode auch fuer Ihren Benutzer, falls Ihr Plan dies
   getrennt steuert.
4. Wechseln Sie als berechtigter Nutzer zu
   `Settings -> Apps & Connectors -> Create` oder als Admin oder Owner zu den
   Workspace-Einstellungen fuer Connectors.
5. Tragen Sie den `Endpoint` und die noetigen Metadaten fuer Ihren Remote-MCP
   Server ein.
6. Waehlen Sie die passende Authentifizierung.
7. Speichern Sie die App zunaechst als Draft und testen Sie sie in einem neuen
   Chat.
8. Pruefen Sie insbesondere Schreibaktionen, da ChatGPT dafuer eine explizite
   Bestaetigung anzeigt.
9. Erst danach sollte die App fuer den Workspace veroeffentlicht werden.

## Was fuer dieses Repo zusaetzlich noetig waere

Damit dieser Server in ChatGPT nutzbar wird, reicht die lokale oder nur interne
`HTTP`-Variante nicht aus. Zusaetzlich noetig waeren mindestens:

- Hosting auf einer oeffentlich erreichbaren HTTPS-Adresse
- ein ChatGPT-kompatibler Authentifizierungsweg
- ein Betriebs- und Sicherheitskonzept fuer Schreibaktionen

Der neue `HTTP`-Transport in diesem Repo loest also den lokalen
Transport-Unterschied, aber noch nicht die vollstaendige Produktreife fuer
ChatGPT.

## Test nach der Einbindung

- Oeffnen Sie einen neuen Chat in ChatGPT Web.
- Waehlen Sie Ihre Draft-App aus.
- Testen Sie zuerst einen Read-Call wie `health`.
- Fuer offene Tickets einer konkreten Person oder Abteilung sollte der Host
  spaeter `tickets_backlog` statt `tickets_next` verwenden.
- Fuer offene Tickets sollte der Host spaeter `tickets_list` statt
  `tickets_search` verwenden.
- Testen Sie erst danach kontrolliert Schreibaktionen.
- Pruefen Sie, ob ChatGPT fuer schreibende Tools eine Bestaetigung verlangt.

## Beispiel-Prompts fuer Routing-Tests

- `Welche offenen Tickets hat Herr Pittroff?`
- `Welche offenen Tickets liegen fuer die IT Abteilung an?`
- `Was ist das naechste Ticket fuer Herr Pittroff?`
- `Was haben wir heute fuer Herr Pittroff zu tun?`

## Troubleshooting

- Wenn der Server lokal auf Ihrem Rechner laeuft, ist das fuer ChatGPT nicht
  ausreichend. Sie brauchen einen oeffentlichen Remote-Endpunkt.
- Wenn Schreibaktionen benoetigt werden, reicht ein Pro-Setup in der Regel
  nicht aus. Pruefen Sie den aktuellen Planstatus und die OpenAI-Beschraenkungen.
- Wenn Tool-Aenderungen nach einer Veroeffentlichung nicht erscheinen, muss der
  App-Stand in ChatGPT laut OpenAI erneut geprueft und aktualisiert werden.
- Wenn OAuth verwendet wird, pruefen Sie, ob Refresh-Tokens beziehungsweise
  `offline_access` korrekt unterstuetzt werden.

## Quellen

- OpenAI Help Center, "Developer mode, and MCP apps in ChatGPT [beta]":
  https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta
- OpenAI Platform Docs, "Connectors and MCP servers":
  https://platform.openai.com/docs/guides/tools-remote-mcp
