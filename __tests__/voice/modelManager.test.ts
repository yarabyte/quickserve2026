import { createHash } from "crypto";
import {
  DISK_SAFETY_FACTOR,
  ModelError,
  ModelManager,
  STATE_FILE_NAME,
  bytesToHex,
  toNativePath,
  type CryptoPort,
  type DownloadPauseState,
  type DownloadProgress,
  type DownloadRunResult,
  type DownloadTaskPort,
  type FileSystemPort,
  type VoiceDownloadProgress,
} from "@/lib/voice/modelManager";
import { VOICE_CATALOG, type VoiceCatalogEntry } from "@/lib/voice/catalog";

async function flush() {
  for (let i = 0; i < 40; i++) await Promise.resolve();
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

const MODEL_BYTES = new Uint8Array(Array.from({ length: 2000 }, (_, i) => i % 251));
const MODEL_SHA = sha256(MODEL_BYTES);
const URL_1 = "https://models.example.test/voices/test-voice.onnx";

function entry(overrides: Partial<VoiceCatalogEntry> = {}): VoiceCatalogEntry {
  return {
    ...VOICE_CATALOG[0],
    id: "fr_FR-test-medium",
    language: "fr-FR",
    sizeBytes: 1000,
    sizeIsApproximate: false,
    url: URL_1,
    sha256: MODEL_SHA,
    ...overrides,
  };
}

class FakeTask implements DownloadTaskPort {
  state: "idle" | "active" | "paused" | "completed" | "cancelled" | "error";
  cancelled = false;
  released = false;
  private resolveRun: ((r: DownloadRunResult) => void) | null = null;
  private rejectRun: ((e: unknown) => void) | null = null;

  constructor(
    private readonly fs: FakeFs,
    readonly url: string,
    readonly destinationUri: string,
    readonly onProgress: ((p: DownloadProgress) => void) | undefined,
    readonly restoredFrom: DownloadPauseState | null
  ) {
    this.state = restoredFrom ? "paused" : "idle";
  }

  run(): Promise<DownloadRunResult> {
    if (this.restoredFrom && this.fs.restoreFails) {
      return Promise.reject(new Error("resume data rejected by the OS"));
    }
    this.state = "active";
    return new Promise<DownloadRunResult>((resolve, reject) => {
      this.resolveRun = resolve;
      this.rejectRun = reject;
    });
  }

  progress(bytesWritten: number, totalBytes = -1) {
    this.onProgress?.({ bytesWritten, totalBytes });
  }

  /** The server delivered `bytes`. */
  complete(bytes: Uint8Array = MODEL_BYTES) {
    this.fs.files.set(this.destinationUri, bytes);
    this.state = "completed";
    this.resolveRun?.("completed");
  }

  fail(error: Error) {
    this.state = "error";
    this.rejectRun?.(error);
  }

  async pause(): Promise<void> {
    this.state = "paused";
    this.resolveRun?.("paused");
  }

  savable(): DownloadPauseState {
    if (this.state !== "paused") throw new Error("savable() only works while paused");
    return {
      url: this.url,
      fileUri: this.destinationUri,
      isDirectory: false,
      resumeData: "RESUME-DATA-123",
    };
  }

  cancel(): void {
    this.cancelled = true;
    this.state = "cancelled";
    this.rejectRun?.(new Error("cancelled"));
  }

  release(): void {
    this.released = true;
  }
}

class FakeFs implements FileSystemPort {
  files = new Map<string, Uint8Array | string>();
  dirs = new Set<string>();
  free = Number.MAX_SAFE_INTEGER;
  tasks: FakeTask[] = [];
  restoreFails = false;
  deleted: string[] = [];

  documentDirectoryUri = () => "file:///doc";
  cacheDirectoryUri = () => "file:///cache";
  availableDiskSpaceBytes = () => this.free;
  join = (...parts: string[]) =>
    parts
      .map((p, i) => (i === 0 ? p.replace(/\/+$/, "") : p.replace(/^\/+|\/+$/g, "")))
      .join("/");
  ensureDirectory = (uri: string) => void this.dirs.add(uri);
  exists = (uri: string) => this.files.has(uri) || this.dirs.has(uri);
  sizeOf = (uri: string) => {
    const f = this.files.get(uri);
    return f === undefined ? 0 : typeof f === "string" ? f.length : f.length;
  };
  async readText(uri: string) {
    const f = this.files.get(uri);
    if (typeof f !== "string") throw new Error(`no text file ${uri}`);
    return f;
  }
  async readBytes(uri: string) {
    const f = this.files.get(uri);
    if (!(f instanceof Uint8Array)) throw new Error(`no binary file ${uri}`);
    return f;
  }
  writeText = (uri: string, text: string) => void this.files.set(uri, text);
  deleteFile = (uri: string) => {
    if (this.files.delete(uri)) this.deleted.push(uri);
  };
  deleteDirectory = (uri: string) => void this.dirs.delete(uri);
  async moveFile(from: string, to: string) {
    const f = this.files.get(from);
    if (f === undefined) throw new Error(`cannot move missing ${from}`);
    this.files.set(to, f);
    this.files.delete(from);
  }
  createDownloadTask = (
    url: string,
    destinationUri: string,
    options: { onProgress?: (p: DownloadProgress) => void }
  ) => {
    // iOS/Android write a partial file at the destination while downloading.
    this.files.set(destinationUri, new Uint8Array([1, 2, 3]));
    const t = new FakeTask(this, url, destinationUri, options.onProgress, null);
    this.tasks.push(t);
    return t;
  };
  restoreDownloadTask = (
    state: DownloadPauseState,
    options: { onProgress?: (p: DownloadProgress) => void }
  ) => {
    const t = new FakeTask(this, state.url, state.fileUri, options.onProgress, state);
    this.tasks.push(t);
    return t;
  };
}

const nodeCrypto: CryptoPort = {
  sha256Hex: async (bytes) => sha256(bytes),
};

const DIR = "file:///doc/voice-models";
const FINAL = `${DIR}/fr_FR-test-medium.onnx`;
const PART = `${DIR}/fr_FR-test-medium.onnx.part`;
const STATE = `${DIR}/${STATE_FILE_NAME}`;

function makeManager(
  fs = new FakeFs(),
  voice: VoiceCatalogEntry = entry(),
  crypto: CryptoPort = nodeCrypto
) {
  const manager = new ModelManager({ fs, crypto, catalog: [voice], now: () => 1234 });
  return { fs, manager, voice };
}

describe("ModelManager refusals", () => {
  it("refuses a catalog entry whose url and sha256 are null (nothing is hosted yet)", async () => {
    const fs = new FakeFs();
    const manager = new ModelManager({ fs, crypto: nodeCrypto }); // real catalog
    await expect(manager.download("fr_FR-mls-medium")).rejects.toMatchObject({
      name: "ModelError",
      code: "not-downloadable",
    });
    expect(fs.tasks).toHaveLength(0);
    expect(fs.dirs.size).toBe(0);
  });

  it("refuses every shipped catalog entry today", async () => {
    const fs = new FakeFs();
    const manager = new ModelManager({ fs, crypto: nodeCrypto });
    for (const v of VOICE_CATALOG) {
      await expect(manager.download(v.id)).rejects.toMatchObject({ code: "not-downloadable" });
    }
    expect(fs.tasks).toHaveLength(0);
  });

  it("refuses when only one of url / sha256 is present", async () => {
    for (const patch of [{ url: null }, { sha256: null }, { sha256: "abc" }, { sizeBytes: null }]) {
      const { manager, fs } = makeManager(new FakeFs(), entry(patch));
      await expect(manager.download("fr_FR-test-medium")).rejects.toMatchObject({
        code: "not-downloadable",
      });
      expect(fs.tasks).toHaveLength(0);
    }
  });

  it("refuses unknown voices", async () => {
    const { manager } = makeManager();
    await expect(manager.download("nope")).rejects.toMatchObject({ code: "unknown-voice" });
  });

  it("refuses when free space is below size x 1.5, accepts exactly size x 1.5", async () => {
    expect(DISK_SAFETY_FACTOR).toBe(1.5);
    const { manager, fs } = makeManager();
    fs.free = 1499;
    const err = await manager.download("fr_FR-test-medium").catch((e) => e);
    expect(err).toBeInstanceOf(ModelError);
    expect(err.code).toBe("insufficient-space");
    expect(err.details).toMatchObject({ required: 1500, available: 1499 });
    expect(fs.tasks).toHaveLength(0);
    expect(manager.isDownloading("fr_FR-test-medium")).toBe(false);

    fs.free = 1500;
    const p = manager.download("fr_FR-test-medium");
    await flush();
    expect(fs.tasks).toHaveLength(1);
    fs.tasks[0].complete();
    await expect(p).resolves.toMatchObject({ status: "completed" });
  });
});

describe("ModelManager download and verification", () => {
  it("downloads to .part, verifies the SHA-256, then renames atomically", async () => {
    const { manager, fs } = makeManager();
    const progress: VoiceDownloadProgress[] = [];
    const p = manager.download("fr_FR-test-medium", { onProgress: (x) => progress.push(x) });
    await flush();

    expect(fs.tasks).toHaveLength(1);
    const task = fs.tasks[0];
    expect(task.url).toBe(URL_1);
    expect(task.destinationUri).toBe(PART);
    expect(manager.isDownloading("fr_FR-test-medium")).toBe(true);

    task.progress(500, 2000);
    task.progress(1000); // unknown total: falls back to the catalog size
    task.complete();
    const outcome = await p;

    expect(progress.map((x) => x.fraction)).toEqual([0.25, 1]);
    expect(progress[1]).toMatchObject({ voiceId: "fr_FR-test-medium", totalBytes: 1000 });
    expect(outcome.status).toBe("completed");
    expect(fs.files.has(PART)).toBe(false);
    expect(fs.files.get(FINAL)).toBe(MODEL_BYTES);
    expect(fs.files.has(STATE)).toBe(false);
    expect(task.released).toBe(true);
    expect(manager.isDownloading("fr_FR-test-medium")).toBe(false);

    expect(manager.list().map((v) => v.id)).toEqual(["fr_FR-test-medium"]);
    expect(manager.getInstalled("fr_FR-test-medium")).toMatchObject({
      uri: FINAL,
      sizeBytes: MODEL_BYTES.length,
    });
  });

  it("accepts an uppercase expected hash", async () => {
    const { manager, fs } = makeManager(new FakeFs(), entry({ sha256: MODEL_SHA.toUpperCase() }));
    const p = manager.download("fr_FR-test-medium");
    await flush();
    fs.tasks[0].complete();
    await expect(p).resolves.toMatchObject({ status: "completed" });
  });

  it("deletes the file and reports hash-mismatch when the SHA-256 is wrong", async () => {
    const { manager, fs } = makeManager();
    const p = manager.download("fr_FR-test-medium");
    const rejected = p.catch((e) => e);
    await flush();
    fs.tasks[0].complete(new Uint8Array([9, 9, 9, 9]));
    const err = await rejected;

    expect(err).toBeInstanceOf(ModelError);
    expect(err.code).toBe("hash-mismatch");
    expect(err.details).toMatchObject({
      expected: MODEL_SHA,
      actual: sha256(new Uint8Array([9, 9, 9, 9])),
    });
    expect(fs.files.has(PART)).toBe(false);
    expect(fs.files.has(FINAL)).toBe(false);
    expect(fs.deleted).toContain(PART);
    expect(manager.list()).toEqual([]);
    expect(manager.isDownloading("fr_FR-test-medium")).toBe(false);
  });

  it("cleans up and reports download-failed on a network error", async () => {
    const { manager, fs } = makeManager();
    const rejected = manager.download("fr_FR-test-medium").catch((e) => e);
    await flush();
    fs.tasks[0].fail(new Error("socket hang up"));
    const err = await rejected;
    expect(err).toMatchObject({ name: "ModelError", code: "download-failed" });
    expect(err.message).toContain("socket hang up");
    expect(fs.files.has(PART)).toBe(false);
    expect(fs.tasks[0].released).toBe(true);
  });

  it("reports download-failed when hashing throws, and removes the partial file", async () => {
    const { manager, fs } = makeManager(new FakeFs(), entry(), {
      sha256Hex: async () => {
        throw new Error("out of memory");
      },
    });
    const rejected = manager.download("fr_FR-test-medium").catch((e) => e);
    await flush();
    fs.tasks[0].complete();
    expect(await rejected).toMatchObject({ code: "download-failed" });
    expect(fs.files.has(PART)).toBe(false);
    expect(fs.files.has(FINAL)).toBe(false);
  });

  it("shares one transfer between concurrent calls and returns installed voices directly", async () => {
    const { manager, fs } = makeManager();
    const a = manager.download("fr_FR-test-medium");
    const b = manager.download("fr_FR-test-medium");
    await flush();
    expect(fs.tasks).toHaveLength(1);
    fs.tasks[0].complete();
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra).toEqual(rb);

    await expect(manager.download("fr_FR-test-medium")).resolves.toMatchObject({
      status: "completed",
    });
    expect(fs.tasks).toHaveLength(1);
  });

  it("does not let a throwing progress callback abort the transfer", async () => {
    const { manager, fs } = makeManager();
    const p = manager.download("fr_FR-test-medium", {
      onProgress: () => {
        throw new Error("ui");
      },
    });
    await flush();
    fs.tasks[0].progress(10, 100);
    fs.tasks[0].complete();
    await expect(p).resolves.toMatchObject({ status: "completed" });
  });
});

describe("ModelManager pause / resume", () => {
  it("persists the savable state on pause and resumes from it, even after a restart", async () => {
    const { manager, fs, voice } = makeManager();
    const first = manager.download("fr_FR-test-medium");
    await flush();
    const task1 = fs.tasks[0];

    await expect(manager.pause("fr_FR-test-medium")).resolves.toBe(true);
    await expect(first).resolves.toEqual({ status: "paused" });

    const persisted = JSON.parse(fs.files.get(STATE) as string);
    expect(persisted.version).toBe(1);
    expect(persisted.downloads["fr_FR-test-medium"]).toMatchObject({
      url: URL_1,
      sha256: MODEL_SHA,
      savedAt: 1234,
      savable: { url: URL_1, fileUri: PART, isDirectory: false, resumeData: "RESUME-DATA-123" },
    });
    expect(task1.released).toBe(true);
    expect(await manager.listPaused()).toEqual(["fr_FR-test-medium"]);
    expect(manager.getInstalled("fr_FR-test-medium")).toBeNull();

    // New manager instance = app restarted. Same files on disk.
    const restarted = new ModelManager({ fs, crypto: nodeCrypto, catalog: [voice] });
    const progress: VoiceDownloadProgress[] = [];
    const second = restarted.download("fr_FR-test-medium", { onProgress: (p) => progress.push(p) });
    await flush();

    expect(fs.tasks).toHaveLength(2);
    const task2 = fs.tasks[1];
    expect(task2.restoredFrom).toEqual(persisted.downloads["fr_FR-test-medium"].savable);
    // The partial data is NOT thrown away when resuming.
    task2.progress(1500, 2000);
    fs.files.set(PART, MODEL_BYTES);
    task2.complete();
    await expect(second).resolves.toMatchObject({ status: "completed" });

    expect(progress[0].fraction).toBe(0.75);
    expect(fs.tasks.filter((t) => !t.restoredFrom)).toHaveLength(1); // no second fresh download
    expect(fs.files.get(FINAL)).toBe(MODEL_BYTES);
    expect(fs.files.has(STATE)).toBe(false);
    expect(await restarted.listPaused()).toEqual([]);
  });

  it("pause() returns false when nothing is running", async () => {
    const { manager } = makeManager();
    await expect(manager.pause("fr_FR-test-medium")).resolves.toBe(false);
  });

  it("pauseAll() pauses every running download", async () => {
    const { manager, fs } = makeManager();
    const p = manager.download("fr_FR-test-medium");
    await flush();
    await manager.pauseAll();
    await expect(p).resolves.toEqual({ status: "paused" });
    expect(fs.files.has(STATE)).toBe(true);
  });

  it("discards saved state when the hosted file changed (different url or hash)", async () => {
    const { manager, fs } = makeManager();
    const first = manager.download("fr_FR-test-medium");
    await flush();
    await manager.pause("fr_FR-test-medium");
    await first;

    const newer = entry({ url: "https://models.example.test/voices/v2.onnx" });
    const manager2 = new ModelManager({ fs, crypto: nodeCrypto, catalog: [newer] });
    const second = manager2.download("fr_FR-test-medium");
    await flush();

    expect(fs.tasks).toHaveLength(2);
    expect(fs.tasks[1].restoredFrom).toBeNull();
    expect(fs.tasks[1].url).toBe("https://models.example.test/voices/v2.onnx");
    expect(fs.files.has(STATE)).toBe(false);
    fs.tasks[1].complete();
    await expect(second).resolves.toMatchObject({ status: "completed" });
  });

  it("discards saved state whose destination path is no longer the current .part path", async () => {
    const { manager, fs, voice } = makeManager();
    const first = manager.download("fr_FR-test-medium");
    await flush();
    await manager.pause("fr_FR-test-medium");
    await first;
    const state = JSON.parse(fs.files.get(STATE) as string);
    state.downloads["fr_FR-test-medium"].savable.fileUri =
      "file:///old-container/voice-models/fr_FR-test-medium.onnx.part";
    fs.files.set(STATE, JSON.stringify(state));

    const manager2 = new ModelManager({ fs, crypto: nodeCrypto, catalog: [voice] });
    const second = manager2.download("fr_FR-test-medium");
    await flush();
    expect(fs.tasks).toHaveLength(2);
    expect(fs.tasks[1].restoredFrom).toBeNull();
    fs.tasks[1].complete();
    await expect(second).resolves.toMatchObject({ status: "completed" });
  });

  it("starts over when the resume data is rejected", async () => {
    const { manager, fs, voice } = makeManager();
    const first = manager.download("fr_FR-test-medium");
    await flush();
    await manager.pause("fr_FR-test-medium");
    await first;

    fs.restoreFails = true;
    const manager2 = new ModelManager({ fs, crypto: nodeCrypto, catalog: [voice] });
    const second = manager2.download("fr_FR-test-medium");
    await flush();

    expect(fs.tasks).toHaveLength(3);
    expect(fs.tasks[1].restoredFrom).not.toBeNull();
    expect(fs.tasks[1].released).toBe(true);
    expect(fs.tasks[2].restoredFrom).toBeNull();
    fs.tasks[2].complete();
    await expect(second).resolves.toMatchObject({ status: "completed" });
  });

  it("ignores a corrupt state file", async () => {
    const { manager, fs } = makeManager();
    fs.files.set(STATE, "{not json");
    const p = manager.download("fr_FR-test-medium");
    await flush();
    expect(fs.tasks[0].restoredFrom).toBeNull();
    fs.tasks[0].complete();
    await expect(p).resolves.toMatchObject({ status: "completed" });
  });
});

describe("ModelManager cancel / delete", () => {
  it("cancel() aborts a running download and removes its partial data", async () => {
    const { manager, fs } = makeManager();
    const rejected = manager.download("fr_FR-test-medium").catch((e) => e);
    await flush();
    await manager.cancel("fr_FR-test-medium");
    const err = await rejected;
    expect(err).toMatchObject({ code: "cancelled" });
    expect(fs.tasks[0].cancelled).toBe(true);
    expect(fs.files.has(PART)).toBe(false);
    expect(manager.isDownloading("fr_FR-test-medium")).toBe(false);
  });

  it("cancel() discards a paused download", async () => {
    const { manager, fs } = makeManager();
    const p = manager.download("fr_FR-test-medium");
    await flush();
    await manager.pause("fr_FR-test-medium");
    await p;
    expect(fs.files.has(STATE)).toBe(true);
    await manager.cancel("fr_FR-test-medium");
    expect(fs.files.has(STATE)).toBe(false);
    expect(fs.files.has(PART)).toBe(false);
  });

  it("delete() removes the model, the partial file and the saved state", async () => {
    const { manager, fs } = makeManager();
    const p = manager.download("fr_FR-test-medium");
    await flush();
    fs.tasks[0].complete();
    await p;
    fs.files.set(PART, new Uint8Array([1]));
    fs.files.set(
      STATE,
      JSON.stringify({
        version: 1,
        downloads: { "fr_FR-test-medium": { url: URL_1, sha256: MODEL_SHA, savable: {}, savedAt: 1 } },
      })
    );

    await expect(manager.delete("fr_FR-test-medium")).resolves.toBe(true);
    expect(fs.files.has(FINAL)).toBe(false);
    expect(fs.files.has(PART)).toBe(false);
    expect(fs.files.has(STATE)).toBe(false);
    expect(manager.list()).toEqual([]);
    await expect(manager.delete("fr_FR-test-medium")).resolves.toBe(false);
  });

  it("delete() cancels a download in progress", async () => {
    const { manager, fs } = makeManager();
    const rejected = manager.download("fr_FR-test-medium").catch((e) => e);
    await flush();
    await expect(manager.delete("fr_FR-test-medium")).resolves.toBe(true);
    expect(await rejected).toMatchObject({ code: "cancelled" });
    expect(fs.files.has(PART)).toBe(false);
  });

  it("list() only reports voices that exist in the catalog and on disk", async () => {
    const { manager, fs } = makeManager();
    fs.files.set(`${DIR}/unknown.onnx`, new Uint8Array([1]));
    expect(manager.list()).toEqual([]);
    fs.files.set(FINAL, MODEL_BYTES);
    expect(manager.list()).toHaveLength(1);
  });
});

describe("helpers", () => {
  it("toNativePath strips the file scheme and decodes", () => {
    expect(toNativePath("file:///data/user/0/app/cache/a.wav")).toBe("/data/user/0/app/cache/a.wav");
    expect(toNativePath("file:///a%20b/c.onnx")).toBe("/a b/c.onnx");
    expect(toNativePath("/already/plain")).toBe("/already/plain");
  });

  it("bytesToHex encodes bytes and array buffers", () => {
    expect(bytesToHex(new Uint8Array([0, 15, 16, 255]))).toBe("000f10ff");
    expect(bytesToHex(new Uint8Array([1, 2]).buffer)).toBe("0102");
  });
});
