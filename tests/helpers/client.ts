import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadConfig } from "../../src/config/index.js";
import { FORMATS } from "../../src/media-encoder/formats.js";
import { PresetLibrary } from "../../src/media-encoder/presets.js";
import { createServer } from "../../src/server.js";

/** A small preset file with the parts that the server reads and changes. */
export function presetXml({ id, name, type, match = "f2EAAA==", max = true }: { id: string; name: string; type: string; match?: string; max?: boolean }): string {
  const [exporter, fileType] = type.split(":");
  const param = (identifier: string, value: number, range = "") =>
    `<ExporterParam ObjectID="1" ClassID="x" Version="1"><ParamType>2</ParamType>${range}<ParamIdentifier>${identifier}</ParamIdentifier><ParamValue>${value}</ParamValue></ExporterParam>`;
  return `\uFEFF<?xml version="1.0"?>
<StandardFilters><PresetID>${id}</PresetID><PresetName>${name}</PresetName><PresetComments>For &lt;tests&gt;</PresetComments>
<ExporterClassID>${exporter}</ExporterClassID><ExporterFileType>${fileType}</ExporterFileType>
<ExporterParam ObjectID="2" ClassID="y" Version="1"><ParamIdentifier>ADBEVideoMatchSource</ParamIdentifier><ParamArbData Encoding="base64" Checksum="1">${match}</ParamArbData></ExporterParam>
${param("ADBEVideoWidth", 1920, "<ParamMinValue>16</ParamMinValue><ParamMaxValue>8192</ParamMaxValue>")}
${param("ADBEVideoHeight", 1080, "<ParamMinValue>0</ParamMinValue><ParamMaxValue>0</ParamMaxValue>")}
${param("ADBEVideoFPS", 10160640000)}
${param("ADBEVideoTargetBitrate", 10, "<ParamMinValue>0.19</ParamMinValue><ParamMaxValue>300</ParamMaxValue>")}
${max ? param("ADBEVideoMaxBitrate", 12) : ""}</StandardFilters>`;
}

/** Writes the default presets of some formats to `dir`. */
export function writePresets(dir: string): void {
  mkdirSync(dir, { recursive: true });
  for (const format of FORMATS.filter((f) => ["H.264", "QuickTime", "PNG", "MP3"].includes(f.name))) {
    writeFileSync(join(dir, `${format.name}.epr`), presetXml({ id: format.defaultPreset, name: `($$$/AME/x/PresetName=Default ${format.name})`, type: format.type }));
  }
}

/** A client connected to a server in the same process, with its presets in `<dir>/presets`. */
export async function connect(dir: string, env: Record<string, string> = {}): Promise<Client> {
  writePresets(join(dir, "presets"));
  const server = createServer(loadConfig({ MEDIA_ENCODER_ADAPTER: "mock", ...env }), undefined, {
    app: () => ({ version: "2027", path: "ame" }),
    presets: new PresetLibrary(() => join(dir, "presets"), () => []),
    presetFolder: join(dir, "job presets"),
  });
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

export interface Body {
  ok: boolean;
  source?: string;
  data?: any;
  error?: { code: string; message: string };
}

export async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Body> {
  const result = await client.callTool({ name, arguments: args });
  return JSON.parse((result.content as { text: string }[])[0]!.text) as Body;
}
