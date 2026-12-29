import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { ToolError } from "../utils/errors.js";
import { FORMATS, type Format } from "./formats.js";

export interface Preset {
  id: string;
  name: string;
  /** Name of the format, as in FORMATS. */
  format: string;
  origin: "system" | "user";
  comment: string;
  path: string;
}

export interface VideoChanges {
  width?: number;
  height?: number;
  /** Frames per second. */
  frameRate?: number;
  /** Megabits per second. */
  bitrate?: number;
}

const TICKS_PER_SECOND = 254016000000;

/** Folders with the user's own presets: Documents/Adobe/Adobe Media Encoder/<version>/Presets. */
export function userPresetFolders(homes = [homedir(), process.env.OneDrive].filter((h): h is string => !!h)): string[] {
  return homes.flatMap((home) => {
    const base = join(home, "Documents", "Adobe", "Adobe Media Encoder");
    return existsSync(base) ? readdirSync(base).map((version) => join(base, version, "Presets")).filter((dir) => existsSync(dir)) : [];
  });
}

const unescape = (text: string) => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" })[name]!);
const escape = (text: string) => text.replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]!);

function tag(xml: string, name: string): string {
  const text = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? "";
  // Adobe's own presets hold a key for translation in front of the text: ($$$/AME/.../PresetName=Match Source)
  return unescape(/^\(\$\$\$[^=]*=([^]*)\)$/.exec(text)?.[1] ?? text);
}

/** Reads what a preset file says about itself. Undefined for formats that the server does not offer. */
export function readPreset(path: string, origin: Preset["origin"]): Preset | undefined {
  const xml = readFileSync(path, "utf8");
  const type = `${tag(xml, "ExporterClassID")}:${tag(xml, "ExporterFileType")}`;
  const format = FORMATS.find((f) => f.type === type);
  const id = tag(xml, "PresetID");
  if (!format || !id) return undefined;
  return { id, name: tag(xml, "PresetName") || basename(path, ".epr"), format: format.name, origin, comment: tag(xml, "PresetComments"), path };
}

function presetFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((name) => name.toLowerCase().endsWith(".epr")).map((name) => join(dir, name));
}

/** All presets for the formats that the server offers. The user's own come first. */
export class PresetLibrary {
  private system?: Preset[];

  constructor(
    private readonly systemFolder: () => string,
    private readonly userFolders: () => string[] = userPresetFolders,
  ) {}

  list(): Preset[] {
    this.system ??= this.read(this.systemFolder(), "system");
    // Read again each time, because the user can add presets while the server runs.
    return [...this.userFolders().flatMap((dir) => this.read(dir, "user")), ...this.system];
  }

  private read(dir: string, origin: Preset["origin"]): Preset[] {
    return presetFiles(dir).flatMap((path) => readPreset(path, origin) ?? []);
  }

  /** The preset with this ID or name, or the one Media Encoder itself picks for the format. */
  find(formatName: string | undefined, wanted: string | undefined): { preset: Preset; format: Format } {
    const format = formatName === undefined ? undefined : findFormat(formatName);
    if (!format && wanted === undefined) throw new ToolError("VALIDATION_ERROR", "Give a format, a preset or both. See list_formats and list_presets.");
    const presets = this.list().filter((p) => !format || p.format === format.name);
    const key = wanted?.trim().toLowerCase();
    const found =
      key === undefined
        ? [presets.find((p) => p.id === format!.defaultPreset) ?? presets[0]].filter((p) => !!p)
        : presets.filter((p) => p.id.toLowerCase() === key || p.name.toLowerCase() === key);
    const formats = [...new Set(found.map((p) => p.format))];
    if (formats.length > 1) throw new ToolError("VALIDATION_ERROR", `Several formats have a preset named "${wanted}": ${formats.join(", ")}. Give the format too.`);
    const [preset] = found;
    if (!preset) throw new ToolError("NOT_FOUND", `No preset ${wanted ? `"${wanted}"` : ""}${format ? ` for ${format.name}` : ""}. See list_presets.`.replace("  ", " "));
    return { preset, format: FORMATS.find((f) => f.name === preset.format)! };
  }
}

export function findFormat(name: string): Format {
  const wanted = name.trim().toLowerCase();
  if (/^(?:hevc|h\.?265)/.test(wanted)) {
    throw new ToolError("NOT_SUPPORTED", "Media Encoder does not let scripts encode HEVC (H.265). Use H.264, or ask the user to add the file with an HEVC preset in Media Encoder.");
  }
  const format = FORMATS.find((f) => f.name.toLowerCase() === wanted) ?? FORMATS.find((f) => f.extension === wanted.replace(/^\./, "") && f.common);
  if (!format) throw new ToolError("NOT_FOUND", `Unknown format "${name}". Known: ${FORMATS.map((f) => f.name).join(", ")}.`);
  return format;
}

// ---------------------------------------------------------------- changing a preset

/**
 * What "Match Source" covers is stored as four bytes with a checksum, and Media Encoder refuses a preset with a wrong
 * one. Each checksum byte depends on one data byte only: the start value, changed by one mask for each bit that is set.
 * The masks come from Adobe's own presets (tests/unit/presets.test.ts).
 */
const CHECKSUM_START = 0x8d;
const CHECKSUM_MASKS = [0x96, 0x2c, 0x19, 0x32, 0x64, 0xc8, 0x90, 0x20];
const MATCH_SIZE = 1;
const MATCH_FRAME_RATE = 4;

export function matchChecksum(data: Uint8Array): number {
  return data.reduce((sum, byte) => sum * 256 + CHECKSUM_MASKS.reduce((c, mask, bit) => ((byte >> bit) & 1 ? c ^ mask : c), CHECKSUM_START), 0);
}

const PARAM = /<ExporterParam [^>]*>[^]*?<\/ExporterParam>/g;

function changeParam(xml: string, id: string, change: (block: string) => string): string | undefined {
  let found = false;
  const out = xml.replace(PARAM, (block) => {
    if (!block.includes(`<ParamIdentifier>${id}</ParamIdentifier>`)) return block;
    found = true;
    return change(block);
  });
  return found ? out : undefined;
}

function setNumber(xml: string, id: string, value: number, what: string): string {
  const changed = changeParam(xml, id, (block) => {
    const limit = (name: string) => Number(new RegExp(`<${name}>([^<]+)<`).exec(block)?.[1] ?? NaN);
    const [min, max] = [limit("ParamMinValue"), limit("ParamMaxValue")];
    // Some presets store 0 for both, which means no limit.
    if (max > min && (value < min || value > max)) throw new ToolError("VALIDATION_ERROR", what === "frame rate" ? "This preset does not allow this frame rate" : `This preset allows a ${what} from ${+min.toFixed(3)} to ${+max.toFixed(3)}`);
    return block.replace(/<ParamValue>[^<]*/, `<ParamValue>${value}`);
  });
  if (changed === undefined) throw new ToolError("NOT_SUPPORTED", `This preset has no setting for the ${what}. Choose another preset or format.`);
  return changed;
}

/** 23.976, 29.97 and 59.94 stand for 24000/1001 and so on. */
export function frameTicks(rate: number): number {
  const whole = Math.round(rate);
  const exact = Math.abs(rate - (whole * 1000) / 1001) < 0.005 ? (whole * 1000) / 1001 : rate;
  return Math.round(TICKS_PER_SECOND / exact);
}

/**
 * A copy of a preset with its own ID and the wanted changes. Every job gets one: Media Encoder shares a loaded preset
 * between jobs, and its scripting calls for size and frame rate change all of them.
 */
export function customPreset(source: string, changes: VideoChanges, id: string = randomUUID()): string {
  let xml = source.replace(/^\uFEFF/, "");
  const name = tag(xml, "PresetName");
  xml = xml.replace(/<PresetID>[^<]*/, `<PresetID>${id}`).replace(/<PresetName>[^<]*/, () => `<PresetName>${escape(name)}`);
  const { width, height, frameRate, bitrate } = changes;
  const clear = (width || height ? MATCH_SIZE : 0) | (frameRate ? MATCH_FRAME_RATE : 0);
  if (clear) {
    // Presets without this setting never match the source.
    xml =
      changeParam(xml, "ADBEVideoMatchSource", (block) =>
        block.replace(/<ParamArbData Encoding="base64" Checksum="\d+">([^<]*)/, (all, text: string) => {
          const data = Buffer.from(text, "base64");
          if (data.length !== 4) return all;
          data[0] = data[0]! & ~clear;
          return `<ParamArbData Encoding="base64" Checksum="${matchChecksum(data)}">${data.toString("base64")}`;
        }),
      ) ?? xml;
  }
  if (width) xml = setNumber(xml, "ADBEVideoWidth", width, "width");
  if (height) xml = setNumber(xml, "ADBEVideoHeight", height, "height");
  if (frameRate) xml = setNumber(xml, "ADBEVideoFPS", frameTicks(frameRate), "frame rate");
  if (bitrate) {
    xml = setNumber(xml, "ADBEVideoTargetBitrate", bitrate, "bitrate");
    // Only presets with a variable bitrate have a highest one.
    if (xml.includes(">ADBEVideoMaxBitrate<")) xml = setNumber(xml, "ADBEVideoMaxBitrate", bitrate, "bitrate");
  }
  return xml;
}

const LEFTOVER_MS = 7 * 24 * 60 * 60 * 1000;

/** Writes the preset of one job, and deletes those of old jobs. */
export function writeJobPreset(dir: string, id: string, preset: Preset, changes: VideoChanges): string {
  const xml = customPreset(readFileSync(preset.path, "utf8"), changes);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (Date.now() - statSync(file).mtimeMs > LEFTOVER_MS) rmSync(file, { force: true });
  }
  const path = join(dir, `${id}.epr`);
  writeFileSync(path, xml);
  return path;
}
