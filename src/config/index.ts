import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { z } from "zod";

const EnvSchema = z.object({
  MEDIA_ENCODER_ADAPTER: z.enum(["auto", "mock"]).default("auto"),
  MEDIA_ENCODER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(60000),
  /** The Media Encoder program, when it is not in the usual folder. */
  MEDIA_ENCODER_PATH: z.string().optional(),
  ALLOWED_PATHS: z.string().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  LOG_DIR: z.string().default("logs"),
});

export interface AppConfig {
  adapter: "auto" | "mock";
  timeoutMs: number;
  appPath: string | undefined;
  allowedPaths: string[];
  logLevel: string;
  logDir: string;
}

export const PROJECT_ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));

/** Fill variables that are not set yet from <project>/.env. Returns the file that was loaded, if any. */
export function loadDotEnv(env: NodeJS.ProcessEnv = process.env, file = join(PROJECT_ROOT, ".env")): string | undefined {
  if (!existsSync(file)) return undefined;
  for (const [key, value] of Object.entries(parseEnv(readFileSync(file, "utf8")))) env[key] ??= value;
  return file;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = EnvSchema.parse(env);
  const paths = (parsed.ALLOWED_PATHS ?? "").split(";").map((p) => p.trim()).filter(Boolean);
  return {
    adapter: parsed.MEDIA_ENCODER_ADAPTER,
    timeoutMs: parsed.MEDIA_ENCODER_TIMEOUT_MS,
    appPath: parsed.MEDIA_ENCODER_PATH?.trim() || undefined,
    allowedPaths: paths.length ? paths.map((p) => resolve(p)) : [join(homedir(), process.platform === "darwin" ? "Movies" : "Videos")],
    logLevel: parsed.LOG_LEVEL,
    logDir: resolve(PROJECT_ROOT, parsed.LOG_DIR),
  };
}
