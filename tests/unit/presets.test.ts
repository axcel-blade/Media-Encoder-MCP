import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FORMATS } from "../../src/media-encoder/formats.js";
import { customPreset, findFormat, frameTicks, matchChecksum, PresetLibrary, readPreset, userPresetFolders, writeJobPreset } from "../../src/media-encoder/presets.js";
import { presetXml } from "../helpers/client.js";

const H264 = FORMATS.find((f) => f.name === "H.264")!;
const value = (xml: string, id: string) => new RegExp(`${id}</ParamIdentifier><ParamValue>([^<]*)`).exec(xml)?.[1];
const match = (xml: string) => /Checksum="(\d+)">([^<]*)/.exec(xml)!.slice(1);

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "presets-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

// Pairs from presets that Media Encoder 2027 comes with, or that it saved.
it.each([
  ["/2AAAA==", 13995405], ["/wAAAA==", 9276813], ["BgAAAA==", 3096284557], ["DAAAAA==", 2794294669], ["HQAAAA==", 1418562957],
  ["X3AAAA==", 3903950221], ["XXAAAA==", 3299970445], ["bgAAAA==", 3532492173], ["f2EAAA==", 541298061], ["f3AAAA==", 548507021],
  ["fxAAAA==", 552177037], ["AAAAAA==", 2374864269], ["BAAAAA==", 2492304781], ["fwAAAA==", 546147725], ["f2AAAA==", 550866317],
])("calculates the checksum of %s like Media Encoder", (data, sum) => expect(matchChecksum(Buffer.from(data, "base64"))).toBe(sum));

it.each([[25, 10160640000], [24, 10584000000], [23.976, 10594584000], [29.97, 8475667200], [59.94, 4237833600], [12.5, 20321280000]])("writes %d frames per second as ticks", (rate, ticks) => expect(frameTicks(rate)).toBe(ticks));

describe("customPreset", () => {
  const source = presetXml({ id: "old", name: "($$$/a/PresetName=A &amp; B)", type: H264.type });

  it("changes the ID and keeps the rest", () => {
    const xml = customPreset(source, {}, "new");
    expect(xml).toContain("<PresetID>new</PresetID><PresetName>A &amp; B</PresetName>");
    expect(match(xml)).toEqual(["1", "f2EAAA=="]);
    expect(value(xml, "ADBEVideoWidth")).toBe("1920");
    expect(xml.startsWith("<?xml")).toBe(true);
  });

  it("changes size, frame rate and bitrate, and no longer matches the source in them", () => {
    const xml = customPreset(source, { width: 640, height: 360, frameRate: 25, bitrate: 2 });
    expect(["Width", "Height", "FPS", "TargetBitrate", "MaxBitrate"].map((id) => value(xml, `ADBEVideo${id}`))).toEqual(["640", "360", "10160640000", "2", "2"]);
    const [sum, data] = match(xml);
    expect([...Buffer.from(data!, "base64")]).toEqual([0x7f & ~5, 0x61, 0, 0]);
    expect(Number(sum)).toBe(matchChecksum(Buffer.from(data!, "base64")));
  });

  it("goes on matching what is not changed", () => {
    expect(Buffer.from(match(customPreset(source, { frameRate: 25 }))[1]!, "base64")[0]).toBe(0x7f & ~4);
    expect(Buffer.from(match(customPreset(source, { width: 640, height: 360 }))[1]!, "base64")[0]).toBe(0x7f & ~1);
  });

  it("refuses values and settings that the preset does not have", () => {
    expect(() => customPreset(source, { width: 9000, height: 100 })).toThrow("from 16 to 8192");
    expect(() => customPreset("<PresetID>a</PresetID>", { bitrate: 1 })).toThrow(expect.objectContaining({ code: "NOT_SUPPORTED" }));
    expect(value(customPreset(presetXml({ id: "a", name: "b", type: H264.type, max: false }), { bitrate: 1 }), "ADBEVideoTargetBitrate")).toBe("1");
  });
});

it("writes one preset per job and deletes those of old jobs", () => {
  const path = join(dir, "source.epr");
  writeFileSync(path, presetXml({ id: "a", name: "b", type: H264.type }));
  const folder = join(dir, "jobs");
  const old = writeJobPreset(folder, "old", readPreset(path, "user")!, {});
  utimesSync(old, 1000, 1000);
  const file = writeJobPreset(folder, "new", readPreset(path, "user")!, { frameRate: 25 });
  expect(existsSync(old)).toBe(false);
  expect(readFileSync(file, "utf8")).not.toContain("<PresetID>a<");
});

describe("PresetLibrary", () => {
  let library: PresetLibrary;
  beforeEach(() => {
    for (const name of ["system/4E49434B_48323634", "user"]) mkdirSync(join(dir, name), { recursive: true });
    const add = (file: string, id: string, name: string, format = "H.264") => writeFileSync(join(dir, file), presetXml({ id, name, type: FORMATS.find((f) => f.name === format)?.type ?? format }));
    add("system/4E49434B_48323634/a.epr", H264.defaultPreset, "($$$/AME/a/PresetName=Default)");
    add("system/4E49434B_48323634/b.epr", "b", "Same");
    add("system/c.EPR", "c", "Same", "QuickTime");
    add("system/hevc.epr", "d", "HEVC", "1313424203:1212503619");
    add("user/mine.epr", "e", "Mine");
    library = new PresetLibrary(() => join(dir, "system"), () => [join(dir, "user")]);
  });

  it("lists the user's presets first, and none for formats that are not offered", () => {
    const [first, ...rest] = library.list().map((p) => p.name);
    expect(first).toBe("Mine");
    expect(rest.sort()).toEqual(["Default", "Same", "Same"]);
    expect(library.list()[0]).toMatchObject({ origin: "user", format: "H.264", comment: "For <tests>" });
  });

  it("finds a preset by format, name or ID", () => {
    expect(library.find("mp4", undefined).preset.name).toBe("Default");
    expect(library.find(undefined, " mine ").preset.id).toBe("e");
    expect(library.find(undefined, "B").preset.name).toBe("Same");
    expect(library.find("mov", "same").preset.id).toBe("c");
  });

  it("explains what is missing", () => {
    expect(() => library.find(undefined, undefined)).toThrow("Give a format");
    expect(() => library.find(undefined, "same")).toThrow(/Several formats/);
    expect(() => library.find("H.264", "nope")).toThrow('No preset "nope" for H.264. See list_presets.');
  });
});

it("finds formats by name and extension, and explains HEVC", () => {
  expect(["h.264", ".MP4", "gif", "mxf", "wmv"].map((name) => findFormat(name).name)).toEqual(["H.264", "H.264", "Animated GIF", "MXF OP1a", "Windows Media"]);
  expect(() => findFormat("H.265")).toThrow(expect.objectContaining({ code: "NOT_SUPPORTED" }));
  expect(() => findFormat("webp")).toThrow(expect.objectContaining({ code: "NOT_FOUND" }));
});

it("has one common format per extension", () => {
  const common = FORMATS.filter((f) => f.common).map((f) => f.extension);
  expect(new Set(common).size).toBe(common.length);
  expect(new Set(FORMATS.map((f) => f.type)).size).toBe(FORMATS.length);
});

it("finds the folders with the user's presets", () => {
  const presets = join(dir, "Documents", "Adobe", "Adobe Media Encoder", "27.0", "Presets");
  mkdirSync(presets, { recursive: true });
  mkdirSync(join(presets, "..", "..", "26.0"));
  expect(userPresetFolders([dir, join(dir, "none")])).toEqual([presets]);
});
