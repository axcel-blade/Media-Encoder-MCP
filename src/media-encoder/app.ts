import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

/** The first version with the events and the queue state that the script needs is 23.3. */
const OLDEST = 2023;
const NAME = "Adobe Media Encoder";

export const NOT_INSTALLED = `Adobe Media Encoder ${OLDEST} or later was not found on this computer. If it is in another folder, set MEDIA_ENCODER_PATH (docs/CONFIGURATION.md).`;

export interface InstalledApp {
  /** Such as "2027". Unknown for an application set with MEDIA_ENCODER_PATH. */
  version: string | null;
  /** The program file. */
  path: string;
}

const list = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

/** Installed versions of Media Encoder, newest first. */
export function installedApps(override?: string, platform = process.platform, folder = platform === "darwin" ? "/Applications" : join(process.env.ProgramFiles ?? "C:\\Program Files", "Adobe")): InstalledApp[] {
  if (override) return existsSync(override) ? [{ version: null, path: override }] : [];
  return list(folder)
    .flatMap((name) => {
      const version = /^Adobe Media Encoder (20\d\d)$/.exec(name)?.[1];
      if (!version || Number(version) < OLDEST) return [];
      const path = platform === "darwin" ? join(folder, name, `${name}.app`, "Contents", "MacOS", name) : join(folder, name, `${NAME}.exe`);
      return existsSync(path) ? [{ version, path }] : [];
    })
    .sort((a, b) => b.version.localeCompare(a.version));
}

/** Folder with the presets that come with Media Encoder. */
export function systemPresets(app: InstalledApp, platform = process.platform): string {
  // On macOS: <name>.app/Contents/MacOS/<name> and <name>.app/Contents/MediaIO.
  const base = platform === "darwin" ? dirname(dirname(app.path)) : dirname(app.path);
  return join(base, "MediaIO", "systempresets");
}

/** Whether any copy of Media Encoder is open. */
export async function isAppRunning(platform = process.platform): Promise<boolean> {
  const run = promisify(execFile);
  if (platform === "darwin") {
    return run("/usr/bin/pgrep", ["-f", `/Contents/MacOS/${NAME}`]).then(() => true, () => false);
  }
  const { stdout } = await run("tasklist", ["/FI", `IMAGENAME eq ${NAME}.exe`, "/FO", "CSV", "/NH"], { windowsHide: true });
  return stdout.includes(NAME);
}
