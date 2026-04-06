# Docker und Docker Compose

Stand dieser Dokumentation: `2026-04-05`

## Kurzfassung

Dieses Repo kann jetzt auch als vollstaendiger Docker-Container betrieben
werden. Der Container ist fuer den HTTP-Transport gedacht und startet daher
standardmaessig mit:

- `MCP_STDIO_ENABLED=false`
- `MCP_HTTP_ENABLED=true`
- `MCP_HTTP_HOST=0.0.0.0`
- `MCP_HTTP_PORT=8787`

Der Port ist im Standard-Compose bewusst ins LAN freigegeben. Fuer
localhost-only oder Reverse-Proxy-Betrieb liegen zusaetzliche Compose-Dateien
im Repo.

## Dateien

- `Dockerfile`
- `docker-compose.yml`
- `docker-compose.localhost.yml`
- `docker-compose.reverse-proxy.example.yml`

## Voraussetzungen

1. Docker Desktop oder eine kompatible Docker-Engine ist installiert.
2. `docker compose` ist verfuegbar.
3. Sie haben einen gueltigen `FIRMWARE_API_KEY`.
4. Sie setzen einen eigenen `MCP_HTTP_BEARER_TOKEN`.

## Vorbereitung

1. Kopieren Sie `.env.example` nach `.env`.
2. Tragen Sie mindestens diese Werte ein:

```dotenv
FIRMWARE_BASE_URL=https://kasse.scoobu.org/REST/api.php
FIRMWARE_API_KEY=CHANGE_ME
MCP_HTTP_BEARER_TOKEN=CHANGE_ME
```

3. Optional koennen Sie weitere Werte wie `MCP_HTTP_PORT`,
   `FIRMWARE_TIMEOUT_MS` oder `LOG_LEVEL` anpassen.

Die Standard-Routing-Datei fuer `assignees_list` und assignee-basierte Tools
ist im Image bereits enthalten unter:

- `/app/config/assignee-routing.json`

Ohne Override nutzt der Container weiterhin den Default
`MCP_ASSIGNEE_ROUTING_PATH=config/assignee-routing.json`.

## Standardstart mit LAN-Freigabe

Der Standard-Compose-Weg startet den HTTP-Transport und published den Port
`8787` nach aussen:

```bash
docker compose up --build -d
```

Danach ist der Server standardmaessig unter diesem Pfad erreichbar:

- MCP: `http://<host>:8787/mcp`
- Health: `http://<host>:8787/mcp/health`

## Localhost-only Variante

Wenn der Server nur lokal auf dem Hostsystem erreichbar sein soll, nutzen Sie
die eigenstaendige localhost-Datei:

```bash
docker compose -f docker-compose.localhost.yml up --build -d
```

Dann wird der Port nur an `127.0.0.1` gebunden.

## Reverse-Proxy Variante

Fuer einen Betrieb hinter Nginx, Caddy oder Traefik liegt eine eigenstaendige
Beispiel-Datei bei:

```bash
docker compose -f docker-compose.reverse-proxy.example.yml up --build -d
```

Diese Variante published keinen Host-Port direkt und exponiert nur den
Container-Port fuer andere Dienste im Compose-Netzwerk.

## Status pruefen

Containerstatus:

```bash
docker compose ps
```

Logs verfolgen:

```bash
docker compose logs -f
```

Healthcheck pruefen:

```bash
docker compose ps
```

Der Service sollte nach dem Start den Status `healthy` erreichen. Der
Healthcheck ruft intern den geschuetzten HTTP-Endpunkt mit
`MCP_HTTP_BEARER_TOKEN` auf.

## Test nach dem Start

1. Testen Sie zuerst den Health-Endpunkt mit Bearer-Token.
2. Testen Sie danach `health` und `assignees_list`.
3. Testen Sie fuer deadline-nahe Aufgaben bevorzugt `tickets_today`, fuer
   offene Tickets einer Person `tickets_backlog` und fuer allgemeine offene
   Tickets `tickets_list`.
4. Fuehren Sie Write-Calls erst aus, wenn `FIRMWARE_BASE_URL`,
   `FIRMWARE_API_KEY` und der Zielkontext bewusst gesetzt wurden.

## Wichtige Hinweise

- Der Containerpfad ist fuer HTTP gedacht, nicht fuer lokale STDIO-Hosts.
- `MCP_HTTP_BEARER_TOKEN` ist Pflicht, sobald HTTP aktiv ist.
- Fuer kundenspezifisches Assignee-Routing koennen Sie entweder
  `config/assignee-routing.json` in den Container mounten oder
  `MCP_ASSIGNEE_ROUTING_PATH` auf einen anderen Containerpfad setzen.
- Fuer echte Internet-Freigabe sollten Sie einen Reverse Proxy mit TLS vor den
  Container setzen.
- Docker erleichtert spaeteres Remote-Hosting, ersetzt aber keine
  Produktionshaertung fuer ChatGPT oder oeffentliche Connector-Nutzung.

## Troubleshooting

- Wenn `assignees_list` oder assignee-basierte Tools im Container mit
  `ENOENT /app/config/assignee-routing.json` fehlschlagen, wurde meist ein
  altes Image ohne `config/`-Verzeichnis gestartet. Bauen Sie das Image mit
  `docker compose up --build` neu.
- Wenn Sie eine eigene Routing-Datei verwenden, pruefen Sie den Containerpfad
  in `MCP_ASSIGNEE_ROUTING_PATH` und den zugehoerigen Mount.
