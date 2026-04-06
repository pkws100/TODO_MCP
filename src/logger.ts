/**
 * Shares lightweight runtime logging helpers across MCP transports.
 */
import type { LogLevel } from "./config.js";

const LOG_LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

export function writeLog(configuredLevel: LogLevel, level: LogLevel, message: string): void {
  if (LOG_LEVEL_ORDER[level] < LOG_LEVEL_ORDER[configuredLevel]) {
    return;
  }

  process.stderr.write(`[${level}] ${message}\n`);
}
