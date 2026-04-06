# MCP-Host-Integrationen

Stand dieser Dokumentation: `2026-04-05`

Diese Seite zeigt, wie der Firmware Todos MCP Server in verschiedene MCP-Hosts
eingebunden werden kann. Der Server unterstuetzt lokalen `STDIO`-Betrieb und
optional einen authentifizierten `Streamable HTTP`-Endpunkt. Je nach Host
unterscheiden sich die Integrationswege deshalb weiterhin deutlich.

Wichtig fuer die Praxis:

- Die Host-Seiten fuer Claude Desktop und LM Studio dokumentieren primaer den
  lokalen `STDIO`-Start.
- Der Docker-Pfad in diesem Repo steht fuer einen separat laufenden
  `HTTP`-Dienst.
- Diese beiden Betriebsarten sollten in der Doku und im Betrieb nicht
  miteinander verwechselt werden.

## Kurzvergleich

| Host | Lokaler STDIO-Server direkt nutzbar | Geeignet fuer | Konfiguration | Wichtige Grenze |
| --- | --- | --- | --- | --- |
| ChatGPT | Nein | Remote-MCP in ChatGPT Developer Mode | App-/MCP-Konfiguration in ChatGPT Web | Lokale MCP-Server werden derzeit nicht direkt unterstuetzt |
| Claude Desktop | Ja | Lokale Desktop-Nutzung mit Tool-Bestaetigung | `claude_desktop_config.json` | Absolute Pfade und eigene `env`-Werte verwenden |
| LM Studio | Ja | Lokale Modelle mit MCP-Tools | `mcp.json` in LM Studio | Gute Tool-Prompts wichtig, damit lokale Modelle stabil bleiben |

## Welche Anleitung Sie wann brauchen

- Wenn Sie den Server lokal auf Ihrem Rechner mit einer Desktop-App verwenden
  wollen, nutzen Sie [Claude Desktop](/c:/TODO_MCP/docs/mcp-claude-desktop.md)
  oder [LM Studio](/c:/TODO_MCP/docs/mcp-lm-studio.md).
- Wenn Sie den Server als dauerhaften `HTTP`-Dienst im LAN oder hinter einem
  Reverse Proxy betreiben wollen, nutzen Sie
  [Docker und Docker Compose](/c:/TODO_MCP/docs/docker-compose.md).
- Wenn Sie den Server in ChatGPT nutzen moechten, lesen Sie
  [ChatGPT](/c:/TODO_MCP/docs/mcp-chatgpt.md). Dort ist wichtig: unser
  aktueller `STDIO`-Server reicht nicht direkt aus, weil ChatGPT nur Remote-MCP
  akzeptiert.

## Gemeinsame Voraussetzungen

1. Node.js `20+` ist installiert.
2. Abhaengigkeiten sind installiert:

```bash
npm install
```

3. Das Projekt ist gebaut:

```bash
npm run build
```

4. Die benoetigten Umgebungswerte sind bekannt:

```dotenv
FIRMWARE_BASE_URL=https://kasse.scoobu.org/REST/api.php
FIRMWARE_API_KEY=CHANGE_ME
FIRMWARE_TIMEOUT_MS=30000
MCP_SERVER_NAME=firmware-todos-mcp-server
LOG_LEVEL=info
MCP_STDIO_ENABLED=true
MCP_HTTP_ENABLED=false
MCP_HTTP_HOST=127.0.0.1
MCP_HTTP_PORT=8787
MCP_HTTP_BASE_PATH=/mcp
MCP_HTTP_BEARER_TOKEN=CHANGE_ME
```

5. Fuer lokale Hosts wird der stabile Runtime-Einstieg verwendet:

```bash
node dist/src/index.js
```

6. Fuer dedizierten `HTTP`-Betrieb kann `STDIO` bewusst deaktiviert werden:

```dotenv
MCP_STDIO_ENABLED=false
MCP_HTTP_ENABLED=true
```

## Quellen

- OpenAI Help Center, "Developer mode, and MCP apps in ChatGPT [beta]":
  https://help.openai.com/en/articles/12584461-developer-mode-apps-and-full-mcp-connectors-in-chatgpt-beta
- Anthropic Claude Code Docs, "Connect Claude Code to tools via MCP":
  https://docs.anthropic.com/en/docs/claude-code/mcp
- Model Context Protocol Docs, "Connect to local MCP servers":
  https://modelcontextprotocol.io/quickstart/user
- Model Context Protocol Docs, "Debugging":
  https://modelcontextprotocol.io/docs/tools/debugging
- LM Studio Docs, "Use MCP Servers":
  https://lmstudio.ai/docs/app/mcp
- LM Studio Blog, "LM Studio 0.3.17":
  https://lmstudio.ai/blog/lmstudio-v0.3.17
