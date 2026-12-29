export interface Format {
  name: string;
  /** Class and file type, as preset files store them. */
  type: string;
  extension: string;
  kind: "video" | "audio" | "images";
  /** The preset that Media Encoder picks when only the format is given. For Windows Media that is sound only, so here it is a video. */
  defaultPreset: string;
  /** The format meant when a client asks for the extension only, such as "mp4". */
  common?: boolean;
}

const f = (name: string, type: string, extension: string, kind: Format["kind"], defaultPreset: string, common?: boolean): Format => ({ name, type, extension, kind, defaultPreset, common });

/**
 * The formats that scripts can encode. Each was encoded once in Media Encoder 2027 to learn its type and extension.
 * The names are those in Media Encoder, except GIF Sequence, which it calls GIF.
 * Left out: HEVC, which Media Encoder refuses in scripts, MPEG Preview, and P2 Movie and
 * Wraptor DCP, which write a folder of their own instead of the wanted file.
 */
export const FORMATS: Format[] = [
  f("AAC Audio", "1313424203:1094796064", "aac", "audio", "d2f3857d-22e3-4401-959c-8c856e2e74b1", true),
  f("AIFF", "1061109567:1095321158", "aif", "audio", "3119ffd5-e786-4cea-a135-fa5bd9aa114f", true),
  f("Animated GIF", "1195984486:1195984486", "gif", "video", "b2a365a6-b6b1-4ea4-bc8a-b7c7dde29bd9", true),
  f("Apple ProRes MXF OP1a", "1297630752:1347246150", "mxf", "video", "6d692c3a-d0a1-4409-ab28-d3e9e63e48e0"),
  f("AS-10", "1095971120:1297625392", "mxf", "video", "d045aacd-3153-4871-9ba7-41aa204bc8ca"),
  f("AS-11", "1095971121:1297625393", "mxf", "video", "80cc2486-8e50-4d93-800d-28cc16a699b8"),
  f("AVI", "1061109567:1096173910", "avi", "video", "c7f63fab-faec-432d-927b-95d5302ae188", true),
  f("AVI (Uncompressed)", "1432579440:1096173910", "avi", "video", "7f569688-73e2-41df-803c-c80c825cf0e7"),
  f("BMP", "1061109567:1145651778", "bmp", "images", "29111163-6cde-4c06-825e-226b6d24998b", true),
  f("DNxHR/DNxHD MXF OP1a", "1297630752:1145919558", "mxf", "video", "05edb8d8-6ff5-4602-bff1-8b670060518f"),
  f("DPX", "1061109567:1146116128", "dpx", "images", "d9e2ca6f-2611-45df-a865-df9f3b5f54d1", true),
  f("GIF Sequence", "1195984467:1195984486", "gif", "images", "868fe674-49d5-46c0-99be-481890a2379a"),
  f("H.264", "1313424203:1211250228", "mp4", "video", "9bb57b43-b3d1-448f-bdb0-4c5e3dcf9750", true),
  f("H.264 Blu-ray", "1313424203:1211250242", "m4v", "video", "df0d9587-7d53-42f5-ad05-2abccef616fa"),
  f("JPEG", "1061109567:1246774599", "jpg", "images", "64facb2f-5657-43dd-9da8-f0831aafa1f6", true),
  f("JPEG 2000 MXF OP1a", "1297630752:1246582854", "mxf", "video", "1919b7a9-3c7f-4d18-aa6a-61123c4fb5b4"),
  f("MP3", "1061109567:1297101600", "mp3", "audio", "4a9e3df1-86bf-4dd7-97e8-b7eb7d003454", true),
  f("MPEG2", "1280266825:1836082994", "mpg", "video", "f6d6719d-15fa-4984-a84d-7688aa9d432c", true),
  f("MPEG2 Blu-ray", "1280266825:1835164704", "m2v", "video", "ddd63e4a-a216-4f74-b89e-9bf756c3e53b"),
  f("MPEG2-DVD", "1280266825:1685480480", "m2v", "video", "87e9eab9-631d-43ec-8e98-5b7fdc83ef0a"),
  f("MPEG4", "1313424203:1297101856", "3gp", "video", "ea8078a7-72cd-4921-bce1-d891cdd7bafc", true),
  f("MXF OP1a", "1480868673:1297630808", "mxf", "video", "05edb8d8-6ff5-4602-bff1-8b670060518e", true),
  f("OpenEXR", "1699043410:1866815570", "exr", "images", "5a485366-136f-483f-a86c-3d1a302b2288", true),
  f("PNG", "1061109567:1347307296", "png", "images", "60b0a48e-364c-405c-90a0-9a072898cc25", true),
  f("QuickTime", "1061109567:1299148630", "mov", "video", "d2d8c44a-fedb-4180-86b8-de99926f8eb7", true),
  f("RawPCM", "1380013904:1346587936", "pcm", "audio", "968dc5d3-4c4d-41af-aa1c-a4a438362370", true),
  f("Targa", "1061109567:1414547779", "tga", "images", "1ce6cade-712f-4a6e-8bf8-6e29fca7ae75", true),
  f("TIFF", "1061109567:1414088262", "tif", "images", "54f85f2e-65b5-4289-bf3a-3bee321bb849", true),
  f("Waveform Audio", "1061109567:1463899717", "wav", "audio", "f9d77413-d97c-457b-9640-72e9844e2cde", true),
  f("Windows Media", "1061109567:1464686112", "wmv", "video", "1eeb5d53-582d-415e-955b-8fdab5659646", true),
];
