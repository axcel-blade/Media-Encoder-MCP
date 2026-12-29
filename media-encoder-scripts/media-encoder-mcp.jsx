// Media Encoder MCP. Adobe Media Encoder runs this file when the Media Encoder MCP server starts it. It takes requests
// from the server through files in ~/.media-encoder-mcp/app, and runs only the operations listed in `operations` below.
// ExtendScript is ES3: no JSON, no Array.prototype.indexOf, no trailing commas, and mixed && and || need brackets.
(function () {
if ($.global.mediaEncoderMcp) return;

var PROTOCOL = 1;
var POLL_MS = 200;
var HEARTBEAT_MS = 2000;
var MAX_JOBS = 500;
var ENTIRE = 0;
var CUSTOM = 3;
/** The server puts the full path here, because environment variables can lose letters such as "ü". */
var ROOT = "@MEDIA_ENCODER_FOLDER@";
var host = app.getEncoderHost();
var frontend = app.getFrontend();
var exporter = app.getExporter();
var lastBeat = 0;
var running = false;
/** Media Encoder cannot list its queue, so this keeps the items that were added here. */
var jobs = [];
var current = null;
var addErrors = [];

function fail(code, message) {
  var error = new Error(message);
  error.mcpCode = code;
  throw error;
}

// ---------------------------------------------------------------- JSON

function quote(text) {
  var out = '"';
  for (var i = 0; i < text.length; i++) {
    var c = text.charAt(i);
    var code = text.charCodeAt(i);
    if (c === '"' || c === "\\") out += "\\" + c;
    else if (code < 32 || code > 126) out += "\\u" + ("000" + code.toString(16)).slice(-4);
    else out += c;
  }
  return out + '"';
}

function stringify(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value === "number") return isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "string") return quote(value);
  var parts = [];
  if (value instanceof Array) {
    for (var i = 0; i < value.length; i++) parts.push(stringify(value[i]));
    return "[" + parts.join(",") + "]";
  }
  for (var key in value) {
    if (value.hasOwnProperty(key) && value[key] !== undefined) parts.push(quote(key) + ":" + stringify(value[key]));
  }
  return "{" + parts.join(",") + "}";
}

/** Only text that is pure JSON reaches eval. This is the check from Douglas Crockford's json2.js.
 * ExtendScript ends a regular expression at a / inside brackets unless it is escaped. */
function parseJson(text) {
  var rest = text
    .replace(/\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4})/g, "@")
    .replace(/"[^"\\\n\r]*"|true|false|null|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?/g, "]")
    .replace(/(?:^|:|,)(?:\s*\[)+/g, "");
  if (!/^[\],:{}\s]*$/.test(rest)) fail("VALIDATION_ERROR", "The request is not valid JSON");
  return eval("(" + text + ")");
}

// ---------------------------------------------------------------- helpers

/** ExtendScript reads %20 in a path as a space, so a file with % in its name would be taken for another one. */
function plain(path) {
  return path.replace(/%/g, "%25");
}

function toFile(path) {
  return new File(plain(path));
}

function toFolder(path) {
  return new Folder(plain(path));
}

function makeFolder(path) {
  var folder = toFolder(path);
  if (!folder.exists) folder.create();
}

function same(a, b) {
  return String(a).replace(/\\/g, "/").toLowerCase() === String(b).replace(/\\/g, "/").toLowerCase();
}

function isOpen(job) {
  return job.state === "queued" || job.state === "encoding";
}

function withoutExtension(path) {
  return String(path).replace(/\.[^.\\\/]*$/, "");
}

/** The unfinished job that writes `output`. A preset can lead to another extension, such as .wma for sound only. */
function openJob(output) {
  var close = null;
  for (var i = jobs.length - 1; i >= 0; i--) {
    if (same(jobs[i].output, output)) return isOpen(jobs[i]) ? jobs[i] : null;
    if (isOpen(jobs[i]) && same(withoutExtension(jobs[i].output), withoutExtension(output))) close = jobs[i];
  }
  if (close) close.output = String(output);
  return close;
}

function remember(args, sources, wrapper) {
  if (jobs.length >= MAX_JOBS) {
    for (var i = 0; i < jobs.length; i++) {
      if (!isOpen(jobs[i])) {
        jobs.splice(i, 1);
        break;
      }
    }
  }
  // The wrapper is kept because Media Encoder may drop an item's events with it.
  jobs.push({ id: args.id, sources: sources, output: args.output, state: "queued", progress: 0, error: null, started: null, finished: null, wrapper: wrapper });
  return { id: args.id };
}

/** Always sets the range: without it, a new item takes over the range of the last item with the same source. */
function setRange(wrapper, args) {
  var custom = args.start !== undefined;
  if (!wrapper.setWorkArea(custom ? CUSTOM : ENTIRE, custom ? args.start : 0, custom ? args.end : 0)) {
    fail("APP_ERROR", "The item is in the queue, but Media Encoder did not accept its start and end time. Do not start the queue before the user has removed the item.");
  }
}

function needSource(path) {
  if (!toFile(path).exists) fail("FILE_NOT_FOUND", "Not found: " + path);
}

/** Why the last item failed, or an empty text. Media Encoder gives this for the item it encoded last. */
function lastError(job) {
  try {
    return String(parseJson(String(job.wrapper.getLogOutput())).error || "");
  } catch (e) {
    return "";
  }
}

// ---------------------------------------------------------------- events

frontend.addEventListener("onBatchItemCreationFailed", function (event) {
  addErrors.push({ source: String(event.srcFilePath), message: String(event.error) });
  if (addErrors.length > 20) addErrors.shift();
}, false);

host.addEventListener("onItemEncodingStarted", function (event) {
  current = openJob(event.outputFilePath);
  if (!current) return;
  current.state = "encoding";
  current.started = new Date().getTime();
}, false);

host.addEventListener("onEncodingItemProgressUpdate", function (event) {
  var progress = Number(event.progress);
  if (current && progress > current.progress) current.progress = progress;
}, false);

host.addEventListener("onItemEncodeComplete", function (event) {
  // Stopping reports the same item twice. The second time it is no longer open.
  var job = openJob(event.outputFilePath);
  if (!job) return;
  current = null;
  job.finished = new Date().getTime();
  if (String(event.result) === "True") {
    job.state = "done";
    job.progress = 1;
  } else {
    job.error = lastError(job);
    // The queue also stops after a last item that failed, but a stopped item has no error text.
    job.state = !job.error && /^stop/.test(String(host.getBatchEncoderStatus())) ? "stopped" : "failed";
    if (job.state === "failed" && !job.error) job.error = "Media Encoder could not encode this item. See File > Show Log in Media Encoder.";
  }
}, false);

// ---------------------------------------------------------------- operations

var SOUND_INFO = ["duration", "numChannels", "sampleRate", "audioDuration", "description"];
var PICTURE_INFO = ["width", "height", "frameRate", "fieldType", "parX", "parY", "dropFrameTimeCode"];

var operations = {
  status: function () {
    var open = 0;
    for (var i = 0; i < jobs.length; i++) if (isOpen(jobs[i])) open++;
    return { version: String(BridgeTalk.appVersion), queue: String(host.getBatchEncoderStatus()), openJobs: open };
  },

  media_info: function (args) {
    needSource(args.path);
    // Not exporter.getSourceMediaInfo: it repeats the answer for the first file until Media Encoder is closed.
    var info = host.getSourceInfo(args.path);
    var out = {};
    // For a file it cannot read, Media Encoder repeats the last numbers, but without a description.
    if (!info || !info.description) return out;
    // For sound it makes up a picture. Only a real one has its size in the description.
    var picture = /\d+ x \d+/.test(String(info.description).replace(args.path, ""));
    var names = picture ? SOUND_INFO.concat(PICTURE_INFO) : SOUND_INFO;
    for (var i = 0; i < names.length; i++) {
      var value = info[names[i]];
      if (value !== undefined && value !== null && value !== "") out[names[i]] = value;
    }
    return out;
  },

  add: function (args) {
    needSource(args.source);
    var wrapper = frontend.addFileToBatch(args.source, "", args.preset, args.output);
    if (!wrapper) return { id: null };
    setRange(wrapper, args);
    return remember(args, [args.source], wrapper);
  },

  join: function (args) {
    for (var i = 0; i < args.sources.length; i++) needSource(args.sources[i]);
    var wrapper = frontend.stitchFiles(args.sources.join(";"), "", args.preset, args.output);
    if (!wrapper) return { id: null };
    setRange(wrapper, args);
    return remember(args, args.sources, wrapper);
  },

  sequence: function (args) {
    needSource(args.first);
    if (!frontend.addFileSequenceToBatch(args.folder, args.first, args.preset, args.output)) return { id: null };
    return remember(args, [args.first], null);
  },

  /** The reasons for items that could not be added. Media Encoder reports them only after the request that added them. */
  add_errors: function () {
    var out = addErrors;
    addErrors = [];
    return out;
  },

  start: function () {
    // The queue takes up new items by itself while it runs.
    if (/^running/.test(String(host.getBatchEncoderStatus()))) return { started: true };
    return { started: host.runBatch() === true };
  },

  pause: function () {
    return { paused: host.pauseBatch() === true };
  },

  stop: function () {
    return { stopped: host.stopBatch() === true };
  },

  clear: function () {
    if (host.isBatchRunning()) fail("VALIDATION_ERROR", "The queue is running. Stop it first.");
    if (!exporter.removeAllBatchItems()) fail("APP_ERROR", "Media Encoder did not clear the queue");
    var left = [];
    for (var i = 0; i < jobs.length; i++) if (!isOpen(jobs[i])) left.push(jobs[i]);
    var removed = jobs.length - left.length;
    jobs = left;
    return { removedJobs: removed };
  },

  jobs: function () {
    var out = [];
    for (var i = 0; i < jobs.length; i++) {
      var job = jobs[i];
      out.push({ id: job.id, sources: job.sources, output: job.output, state: job.state, progress: job.progress, error: job.error, started: job.started, finished: job.finished });
    }
    return out;
  }
};

// ---------------------------------------------------------------- requests

/** Written under another name first, so the server never reads half a file. */
function write(path, value) {
  var file = toFile(path + ".tmp");
  file.encoding = "UTF-8";
  if (!file.open("w")) return;
  file.write(stringify(value));
  file.close();
  var target = toFile(path);
  if (target.exists) target.remove();
  file.rename(target.name);
}

function runRequest(id, request) {
  var response = ROOT + "/responses/" + id + ".json";
  var answer;
  if (!operations.hasOwnProperty(request.op)) {
    answer = { ok: false, error: { code: "VALIDATION_ERROR", message: "Unknown operation: " + request.op } };
  } else {
    try {
      answer = { ok: true, result: operations[request.op](request.args) };
    } catch (e) {
      answer = { ok: false, error: { code: e.mcpCode || "APP_ERROR", message: String(e.message || e) } };
    }
  }
  write(response, answer);
}

function tick() {
  // A dialog can let the next task start before this one is done.
  if (running) return;
  running = true;
  try {
    var now = new Date().getTime();
    if (now - lastBeat >= HEARTBEAT_MS) {
      lastBeat = now;
      makeFolder(ROOT + "/requests");
      makeFolder(ROOT + "/responses");
      write(ROOT + "/status.json", { protocol: PROTOCOL, time: now, version: String(BridgeTalk.appVersion) });
    }
    var files = toFolder(ROOT + "/requests").getFiles("*.json") || [];
    files.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      file.encoding = "UTF-8";
      if (!file.open("r")) continue;
      var text = file.read();
      file.close();
      // Deleting claims the request. If the server withdrew it first, it must not run.
      if (!file.remove()) continue;
      var id = file.name.replace(/\.json$/, "");
      if (!/^[0-9a-f\-]+$/.test(id)) continue;
      var request = null;
      try {
        request = parseJson(text);
      } catch (e) {
        write(ROOT + "/responses/" + id + ".json", { ok: false, error: { code: "VALIDATION_ERROR", message: "The request is not valid JSON" } });
        continue;
      }
      if (request.expiresAt > new Date().getTime()) runRequest(id, request);
    }
    // The time spent on requests must not look like a stopped script.
    if (files.length) lastBeat = 0;
  } finally {
    running = false;
  }
}

$.global.mediaEncoderMcp = {
  run: function () {
    try {
      tick();
    } catch (e) {
      // The next run tries again.
    }
  }
};
// A repeating task. A task that plans the next one stops for good when Media Encoder drops a single run.
app.scheduleTask("$.global.mediaEncoderMcp.run()", POLL_MS, true);
})();
