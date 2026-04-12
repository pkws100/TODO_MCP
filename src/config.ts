/**
 * Loads and validates runtime configuration for the Todos MCP server.
 */
import { config as loadDotEnv } from "dotenv";
import { existsSync } from "node:fs";
import { dirname, isAbsolute, parse, resolve as resolvePath } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

loadDotEnv();

const DEFAULT_BASE_URL = "https://kasse.scoobu.org/REST/api.php";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_SERVER_NAME = "firmware-todos-mcp-server";
const DEFAULT_HTTP_HOST = "127.0.0.1";
const DEFAULT_HTTP_PORT = 8787;
const DEFAULT_HTTP_BASE_PATH = "/mcp";
const DEFAULT_HTTP_ALLOWED_HOSTS = ["localhost", "127.0.0.1"];
const DEFAULT_ASSIGNEE_ROUTING_PATH = "config/assignee-routing.json";
const MODULE_DIRECTORY = dirname(fileURLToPath(import.meta.url));

function findProjectRoot(startDirectory: string): string {
  let currentDirectory = startDirectory;
  const filesystemRoot = parse(startDirectory).root;

  while (true) {
    if (existsSync(resolvePath(currentDirectory, "package.json"))) {
      return currentDirectory;
    }

    if (currentDirectory === filesystemRoot) {
      return startDirectory;
    }

    const parentDirectory = resolvePath(currentDirectory, "..");
    if (parentDirectory === currentDirectory) {
      return startDirectory;
    }

    currentDirectory = parentDirectory;
  }
}

const PROJECT_ROOT = findProjectRoot(MODULE_DIRECTORY);

const logLevelSchema = z.enum(["debug", "info", "warn", "error"]);
const booleanEnvSchema = z.preprocess((value) => {
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (["1", "true", "yes", "on"].includes(normalized)) {
      return true;
    }

    if (["0", "false", "no", "off"].includes(normalized)) {
      return false;
    }
  }

  return value;
}, z.boolean());

const csvEnvSchema = z.preprocess((value) => {
  if (typeof value !== "string") {
    return [];
  }

  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}, z.array(z.string().min(1)));

function normalizeHttpBasePath(value: string): string {
  const trimmed = value.trim();
  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const normalized = withLeadingSlash.replace(/\/+$/, "");

  return normalized.length === 0 ? "/" : normalized;
}

const environmentSchema = z.object({
  FIRMWARE_BASE_URL: z.string().url().default(DEFAULT_BASE_URL),
  FIRMWARE_API_KEY: z.string().min(1, "FIRMWARE_API_KEY is required."),
  FIRMWARE_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_TIMEOUT_MS),
  MCP_SERVER_NAME: z.string().min(1).default(DEFAULT_SERVER_NAME),
  LOG_LEVEL: logLevelSchema.default("info"),
  MCP_STDIO_ENABLED: booleanEnvSchema.default(true),
  MCP_HTTP_ENABLED: booleanEnvSchema.default(false),
  MCP_HTTP_HOST: z.string().min(1).default(DEFAULT_HTTP_HOST),
  MCP_HTTP_PORT: z.coerce.number().int().min(1).max(65535).default(DEFAULT_HTTP_PORT),
  MCP_HTTP_BEARER_TOKEN: z.string().min(1).optional(),
  MCP_HTTP_BASE_PATH: z.string().min(1).default(DEFAULT_HTTP_BASE_PATH),
  MCP_HTTP_ALLOWED_HOSTS: csvEnvSchema.default(DEFAULT_HTTP_ALLOWED_HOSTS),
  MCP_HTTP_RELAXED_ACCEPT: booleanEnvSchema.default(true),
  MCP_HTTP_REQUEST_LOGGING: booleanEnvSchema.default(false),
  MCP_ASSIGNEE_ROUTING_PATH: z.string().min(1).default(DEFAULT_ASSIGNEE_ROUTING_PATH),
  MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID: z.preprocess((value) => {
    if (value === undefined || value === null || value === "") {
      return undefined;
    }

    return value;
  }, z.coerce.number().int().positive().optional()),
});

export type LogLevel = z.infer<typeof logLevelSchema>;

export interface HttpTransportConfig {
  readonly enabled: boolean;
  readonly host: string;
  readonly port: number;
  readonly bearerToken: string | null;
  readonly basePath: string;
  readonly allowedHosts: readonly string[];
  readonly relaxedAccept: boolean;
  readonly requestLogging: boolean;
}

export interface AppConfig {
  readonly baseUrl: string;
  readonly apiKey: string;
  readonly timeoutMs: number;
  readonly serverName: string;
  readonly logLevel: LogLevel;
  readonly stdioEnabled: boolean;
  readonly http: HttpTransportConfig;
  readonly assigneeRoutingPath: string;
  readonly unassignedFallbackAssigneeId: number | null;
}

function resolveRuntimePath(value: string): string {
  if (isAbsolute(value)) {
    return value;
  }

  return resolvePath(PROJECT_ROOT, value);
}

function normalizeAllowedHosts(hosts: readonly string[]): string[] {
  const normalized = new Set<string>();
  for (const host of hosts) {
    const lowered = host.trim().toLowerCase();
    if (lowered.length > 0) {
      normalized.add(lowered);
    }
  }
  return [...normalized];
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const envHttpHost = environment.MCP_HTTP_HOST ?? environment.MCP_BIND_HOST ?? DEFAULT_HTTP_HOST;
  const envHttpPort = environment.MCP_HTTP_PORT ?? environment.MCP_PORT ?? DEFAULT_HTTP_PORT;
  const envHttpToken = environment.MCP_HTTP_BEARER_TOKEN ?? environment.MCP_AUTH_TOKEN;
  const envAllowedHosts = environment.MCP_HTTP_ALLOWED_HOSTS ?? environment.MCP_ALLOWED_HOSTS ?? "";

  const parsed = environmentSchema.safeParse({
    FIRMWARE_BASE_URL: environment.FIRMWARE_BASE_URL ?? DEFAULT_BASE_URL,
    FIRMWARE_API_KEY: environment.FIRMWARE_API_KEY,
    FIRMWARE_TIMEOUT_MS: environment.FIRMWARE_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS,
    MCP_SERVER_NAME: environment.MCP_SERVER_NAME ?? DEFAULT_SERVER_NAME,
    LOG_LEVEL: environment.LOG_LEVEL ?? "info",
    MCP_STDIO_ENABLED: environment.MCP_STDIO_ENABLED ?? true,
    MCP_HTTP_ENABLED: environment.MCP_HTTP_ENABLED ?? false,
    MCP_HTTP_HOST: envHttpHost,
    MCP_HTTP_PORT: envHttpPort,
    MCP_HTTP_BEARER_TOKEN: envHttpToken,
    MCP_HTTP_BASE_PATH: environment.MCP_HTTP_BASE_PATH ?? DEFAULT_HTTP_BASE_PATH,
    MCP_HTTP_ALLOWED_HOSTS: envAllowedHosts,
    MCP_HTTP_RELAXED_ACCEPT: environment.MCP_HTTP_RELAXED_ACCEPT ?? true,
    MCP_HTTP_REQUEST_LOGGING: environment.MCP_HTTP_REQUEST_LOGGING ?? false,
    MCP_ASSIGNEE_ROUTING_PATH: environment.MCP_ASSIGNEE_ROUTING_PATH ?? DEFAULT_ASSIGNEE_ROUTING_PATH,
    MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID: environment.MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID,
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  if (!parsed.data.MCP_STDIO_ENABLED && !parsed.data.MCP_HTTP_ENABLED) {
    throw new Error("Invalid environment configuration: enable at least one MCP transport.");
  }

  if (parsed.data.MCP_HTTP_ENABLED && !parsed.data.MCP_HTTP_BEARER_TOKEN) {
    throw new Error("Invalid environment configuration: MCP_HTTP_BEARER_TOKEN is required when MCP_HTTP_ENABLED=true.");
  }

  const allowedHosts = normalizeAllowedHosts([
    ...DEFAULT_HTTP_ALLOWED_HOSTS,
    parsed.data.MCP_HTTP_HOST,
    ...parsed.data.MCP_HTTP_ALLOWED_HOSTS,
  ]);

  return {
    baseUrl: parsed.data.FIRMWARE_BASE_URL.replace(/\/+$/, ""),
    apiKey: parsed.data.FIRMWARE_API_KEY,
    timeoutMs: parsed.data.FIRMWARE_TIMEOUT_MS,
    serverName: parsed.data.MCP_SERVER_NAME,
    logLevel: parsed.data.LOG_LEVEL,
    stdioEnabled: parsed.data.MCP_STDIO_ENABLED,
    http: {
      enabled: parsed.data.MCP_HTTP_ENABLED,
      host: parsed.data.MCP_HTTP_HOST.trim(),
      port: parsed.data.MCP_HTTP_PORT,
      bearerToken: parsed.data.MCP_HTTP_BEARER_TOKEN ?? null,
      basePath: normalizeHttpBasePath(parsed.data.MCP_HTTP_BASE_PATH),
      allowedHosts,
      relaxedAccept: parsed.data.MCP_HTTP_RELAXED_ACCEPT,
      requestLogging: parsed.data.MCP_HTTP_REQUEST_LOGGING,
    },
    assigneeRoutingPath: resolveRuntimePath(parsed.data.MCP_ASSIGNEE_ROUTING_PATH),
    unassignedFallbackAssigneeId: parsed.data.MCP_UNASSIGNED_FALLBACK_ASSIGNEE_ID ?? null,
  };
}
