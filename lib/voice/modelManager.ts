/**
 * Download / verify / delete / list offline voice models.
 *
 * Built on the expo-file-system SDK 57 object API (File, Directory, Paths,
 * File.createDownloadTask, DownloadTask.fromSavable, Paths.availableDiskSpace) and
 * expo-crypto `digest`, but all I/O goes through the small `FileSystemPort` /
 * `CryptoPort` interfaces so the logic is unit-testable with fakes. The real
 * adapters (`createExpoFileSystemPort`, `createExpoCryptoPort`) load the Expo
 * packages lazily, so merely importing this file never requires them.
 *
 * NOTE: `expo-file-system`, `expo-crypto` (and `expo-audio`, used by SherpaEngine)
 * are not dependencies of the app yet. Run `npx expo install expo-file-system
 * expo-crypto expo-audio` before using the default adapters.
 *
 * Docs: https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/
 *       https://docs.expo.dev/versions/v57.0.0/sdk/crypto/
 *
 * Install protocol (atomic): download to `<id>.onnx.part`, verify SHA-256, then
 * rename to `<id>.onnx`. The final file exists only if it was verified. A paused
 * download persists `DownloadTask.savable()` in `download-state.json` next to the
 * models so it can be resumed later (even after an app restart).
 *
 * The catalog's `url` must point at ONE file (the `.onnx`); tokens/lexicon are
 * expected to ship with the app (see native/sherpa-tts-spike/README.md).
 */
import {
  VOICE_CATALOG,
  isDownloadable,
  type VoiceCatalogEntry,
} from "./catalog";

// ---------------------------------------------------------------------- ports

/** Structural copy of expo-file-system's `DownloadPauseState`. */
export interface DownloadPauseState {
  url: string;
  fileUri: string;
  isDirectory: boolean;
  headers?: Record<string, string>;
  resumeData?: string;
}

export interface DownloadProgress {
  bytesWritten: number;
  /** -1 when the server sent no Content-Length. */
  totalBytes: number;
}

export type DownloadRunResult = "completed" | "paused";

export interface DownloadTaskPort {
  /** Starts (idle task) or resumes (paused task) the transfer. */
  run(): Promise<DownloadRunResult>;
  /** Requests a pause and resolves once resume data is available. */
  pause(): Promise<void>;
  /** Only valid while paused. */
  savable(): DownloadPauseState;
  cancel(): void;
  release(): void;
}

export interface FileSystemPort {
  documentDirectoryUri(): string;
  cacheDirectoryUri(): string;
  availableDiskSpaceBytes(): number;
  join(...parts: string[]): string;
  ensureDirectory(uri: string): void;
  exists(uri: string): boolean;
  sizeOf(uri: string): number;
  readText(uri: string): Promise<string>;
  readBytes(uri: string): Promise<Uint8Array>;
  writeText(uri: string, text: string): void;
  /** Must not throw when the file does not exist. */
  deleteFile(uri: string): void;
  /** Deletes a directory and its contents. Must not throw when it does not exist. */
  deleteDirectory(uri: string): void;
  moveFile(from: string, to: string, options?: { overwrite?: boolean }): Promise<void>;
  createDownloadTask(
    url: string,
    destinationUri: string,
    options: { onProgress?: (p: DownloadProgress) => void }
  ): DownloadTaskPort;
  restoreDownloadTask(
    state: DownloadPauseState,
    options: { onProgress?: (p: DownloadProgress) => void }
  ): DownloadTaskPort;
}

export interface CryptoPort {
  /** Lowercase hex SHA-256 of `bytes`. */
  sha256Hex(bytes: Uint8Array): Promise<string>;
}

// --------------------------------------------------------------------- errors

export type ModelErrorCode =
  | "unknown-voice"
  | "not-downloadable"
  | "insufficient-space"
  | "hash-mismatch"
  | "download-failed"
  | "cancelled"
  | "dependency-missing";

export class ModelError extends Error {
  readonly code: ModelErrorCode;
  readonly details?: Record<string, unknown>;
  constructor(
    code: ModelErrorCode,
    message: string,
    details?: Record<string, unknown>,
    cause?: unknown
  ) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
    this.name = "ModelError";
    this.code = code;
    this.details = details;
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

// -------------------------------------------------------------------- manager

/** Free space required = model size x this factor. */
export const DISK_SAFETY_FACTOR = 1.5;
export const MODELS_DIRECTORY_NAME = "voice-models";
export const STATE_FILE_NAME = "download-state.json";

export interface InstalledVoice {
  id: string;
  entry: VoiceCatalogEntry;
  /** `file://` URI of the verified model file. */
  uri: string;
  /** Actual size on disk. */
  sizeBytes: number;
}

export interface VoiceDownloadProgress {
  voiceId: string;
  bytesWritten: number;
  /** Server-reported total, or the catalog size when the server sent none. */
  totalBytes: number;
  /** 0..1 */
  fraction: number;
}

export interface DownloadOptions {
  onProgress?: (progress: VoiceDownloadProgress) => void;
}

export type DownloadOutcome =
  | { status: "completed"; voice: InstalledVoice }
  | { status: "paused" };

interface SavedDownload {
  url: string;
  sha256: string;
  savable: DownloadPauseState;
  savedAt: number;
}

interface StateFile {
  version: 1;
  downloads: Record<string, SavedDownload>;
}

interface ActiveDownload {
  promise: Promise<DownloadOutcome>;
  task: DownloadTaskPort | null;
  cancelled: boolean;
}

export interface ModelManagerOptions {
  fs: FileSystemPort;
  crypto: CryptoPort;
  catalog?: readonly VoiceCatalogEntry[];
  now?: () => number;
  directoryName?: string;
}

export class ModelManager {
  private readonly fs: FileSystemPort;
  private readonly crypto: CryptoPort;
  private readonly catalog: readonly VoiceCatalogEntry[];
  private readonly now: () => number;
  private readonly directoryName: string;
  private readonly active = new Map<string, ActiveDownload>();

  constructor(options: ModelManagerOptions) {
    this.fs = options.fs;
    this.crypto = options.crypto;
    this.catalog = options.catalog ?? VOICE_CATALOG;
    this.now = options.now ?? (() => Date.now());
    this.directoryName = options.directoryName ?? MODELS_DIRECTORY_NAME;
  }

  get directoryUri(): string {
    return this.fs.join(this.fs.documentDirectoryUri(), this.directoryName);
  }

  modelUri(voiceId: string): string {
    return this.fs.join(this.directoryUri, `${voiceId}.onnx`);
  }

  private partUri(voiceId: string): string {
    return this.fs.join(this.directoryUri, `${voiceId}.onnx.part`);
  }

  private get stateUri(): string {
    return this.fs.join(this.directoryUri, STATE_FILE_NAME);
  }

  /** Verified, installed voices. */
  list(): InstalledVoice[] {
    const out: InstalledVoice[] = [];
    for (const entry of this.catalog) {
      const installed = this.getInstalled(entry.id);
      if (installed) out.push(installed);
    }
    return out;
  }

  getInstalled(voiceId: string): InstalledVoice | null {
    const entry = this.catalog.find((e) => e.id === voiceId);
    if (!entry) return null;
    const uri = this.modelUri(voiceId);
    if (!this.fs.exists(uri)) return null;
    return { id: voiceId, entry, uri, sizeBytes: this.fs.sizeOf(uri) };
  }

  /** Ids of downloads that were paused and can be resumed with `download()`. */
  async listPaused(): Promise<string[]> {
    return Object.keys((await this.readState()).downloads);
  }

  isDownloading(voiceId: string): boolean {
    return this.active.has(voiceId);
  }

  /**
   * Downloads (or resumes) a voice. Resolves `{status: 'paused'}` when `pause()` was
   * called, `{status: 'completed'}` once the file is verified and installed.
   * Concurrent calls for the same voice share one transfer.
   */
  download(voiceId: string, options: DownloadOptions = {}): Promise<DownloadOutcome> {
    const running = this.active.get(voiceId);
    if (running) return running.promise;

    const entry = this.catalog.find((e) => e.id === voiceId);
    if (!entry) {
      return Promise.reject(
        new ModelError("unknown-voice", `Unknown voice "${voiceId}"`, { voiceId })
      );
    }
    const installed = this.getInstalled(voiceId);
    if (installed) {
      return Promise.resolve({ status: "completed", voice: installed });
    }
    if (!isDownloadable(entry)) {
      return Promise.reject(
        new ModelError(
          "not-downloadable",
          `Voice "${voiceId}" is not hosted yet (url, sha256 or size missing in the catalog)`,
          { voiceId }
        )
      );
    }

    const state = { task: null, cancelled: false } as unknown as ActiveDownload;
    state.promise = this.runDownload(entry, options, state).finally(() => {
      if (this.active.get(voiceId) === state) this.active.delete(voiceId);
    });
    this.active.set(voiceId, state);
    return state.promise;
  }

  /**
   * Pauses an active download and persists its resume state. Resolves true when the
   * download is paused and saved, false when nothing was running.
   */
  async pause(voiceId: string): Promise<boolean> {
    const running = this.active.get(voiceId);
    if (!running || !running.task) return false;
    try {
      await running.task.pause();
    } catch {
      return false;
    }
    const outcome = await running.promise.catch(() => null);
    return outcome?.status === "paused";
  }

  /** Call when the app goes to background so downloads can be resumed later. */
  async pauseAll(): Promise<void> {
    await Promise.all([...this.active.keys()].map((id) => this.pause(id)));
  }

  /** Cancels a running or paused download and removes its partial data. */
  async cancel(voiceId: string): Promise<void> {
    const running = this.active.get(voiceId);
    if (running) {
      running.cancelled = true;
      running.task?.cancel();
      await running.promise.catch(() => undefined);
    }
    this.fs.deleteFile(this.partUri(voiceId));
    await this.clearSaved(voiceId);
  }

  /** Removes the installed model and any partial data. true if something was removed. */
  async delete(voiceId: string): Promise<boolean> {
    let removed = false;
    if (this.active.has(voiceId)) {
      await this.cancel(voiceId);
      removed = true;
    }
    const model = this.modelUri(voiceId);
    if (this.fs.exists(model)) {
      this.fs.deleteFile(model);
      removed = true;
    }
    const part = this.partUri(voiceId);
    if (this.fs.exists(part)) {
      this.fs.deleteFile(part);
      removed = true;
    }
    if (await this.clearSaved(voiceId)) removed = true;
    return removed;
  }

  // ----------------------------------------------------------------- internals

  private async runDownload(
    entry: VoiceCatalogEntry,
    options: DownloadOptions,
    active: ActiveDownload
  ): Promise<DownloadOutcome> {
    const voiceId = entry.id;
    const url = entry.url as string;
    const sha256 = entry.sha256 as string;
    const sizeBytes = entry.sizeBytes as number;

    this.fs.ensureDirectory(this.directoryUri);

    const required = Math.ceil(sizeBytes * DISK_SAFETY_FACTOR);
    const available = this.fs.availableDiskSpaceBytes();
    if (available < required) {
      throw new ModelError(
        "insufficient-space",
        `Not enough free space for "${voiceId}": ${required} bytes needed, ${available} available`,
        { voiceId, required, available }
      );
    }

    const partUri = this.partUri(voiceId);
    const onProgress = (p: DownloadProgress) => {
      const total = p.totalBytes > 0 ? p.totalBytes : sizeBytes;
      const fraction = total > 0 ? Math.min(1, Math.max(0, p.bytesWritten / total)) : 0;
      try {
        options.onProgress?.({
          voiceId,
          bytesWritten: p.bytesWritten,
          totalBytes: total,
          fraction,
        });
      } catch {
        // A throwing UI callback must not abort the transfer.
      }
    };

    let saved: SavedDownload | undefined = (await this.readState()).downloads[voiceId];
    if (
      saved &&
      (saved.url !== url || saved.sha256 !== sha256 || saved.savable.fileUri !== partUri)
    ) {
      // The hosted file changed since the pause, or the app container moved (iOS can
      // change the container path across updates): the resume data is useless.
      this.fs.deleteFile(partUri);
      await this.clearSaved(voiceId);
      saved = undefined;
    }

    let task: DownloadTaskPort | null = null;
    let result: DownloadRunResult | null = null;

    if (active.cancelled) {
      await this.cleanupAfterCancel(voiceId);
      throw new ModelError("cancelled", `Download of "${voiceId}" was cancelled`, { voiceId });
    }

    if (saved) {
      try {
        task = this.fs.restoreDownloadTask(saved.savable, { onProgress });
        active.task = task;
        result = await task.run();
      } catch (error) {
        task?.release();
        task = null;
        active.task = null;
        if (active.cancelled) {
          await this.cleanupAfterCancel(voiceId);
          throw new ModelError("cancelled", `Download of "${voiceId}" was cancelled`, { voiceId });
        }
        // Stale or unusable resume data: start over.
        this.fs.deleteFile(partUri);
        await this.clearSaved(voiceId);
        result = null;
      }
    }

    if (result === null) {
      this.fs.deleteFile(partUri);
      try {
        task = this.fs.createDownloadTask(url, partUri, { onProgress });
        active.task = task;
        result = await task.run();
      } catch (error) {
        task?.release();
        active.task = null;
        this.fs.deleteFile(partUri);
        if (active.cancelled) {
          await this.cleanupAfterCancel(voiceId);
          throw new ModelError("cancelled", `Download of "${voiceId}" was cancelled`, { voiceId });
        }
        throw new ModelError(
          "download-failed",
          `Download of "${voiceId}" failed: ${error instanceof Error ? error.message : String(error)}`,
          { voiceId },
          error
        );
      }
    }

    if (result === "paused") {
      try {
        await this.writeSaved(voiceId, {
          url,
          sha256,
          savable: (task as DownloadTaskPort).savable(),
          savedAt: this.now(),
        });
      } finally {
        task?.release();
        active.task = null;
      }
      return { status: "paused" };
    }

    task?.release();
    active.task = null;
    return this.verifyAndInstall(entry);
  }

  private async verifyAndInstall(entry: VoiceCatalogEntry): Promise<DownloadOutcome> {
    const voiceId = entry.id;
    const partUri = this.partUri(voiceId);
    const finalUri = this.modelUri(voiceId);
    const expected = (entry.sha256 as string).toLowerCase();

    let actual: string;
    try {
      // The whole file is read into memory (63-77 MB for the Piper voices).
      actual = (await this.crypto.sha256Hex(await this.fs.readBytes(partUri))).toLowerCase();
    } catch (error) {
      this.fs.deleteFile(partUri);
      await this.clearSaved(voiceId);
      throw new ModelError(
        "download-failed",
        `Could not verify "${voiceId}": ${error instanceof Error ? error.message : String(error)}`,
        { voiceId },
        error
      );
    }

    if (actual !== expected) {
      this.fs.deleteFile(partUri);
      await this.clearSaved(voiceId);
      throw new ModelError(
        "hash-mismatch",
        `Downloaded file for "${voiceId}" does not match the expected SHA-256; it was deleted`,
        { voiceId, expected, actual }
      );
    }

    if (this.fs.exists(finalUri)) this.fs.deleteFile(finalUri);
    await this.fs.moveFile(partUri, finalUri, { overwrite: true });
    await this.clearSaved(voiceId);
    const voice = this.getInstalled(voiceId);
    if (!voice) {
      throw new ModelError(
        "download-failed",
        `"${voiceId}" was verified but is missing after the rename`,
        { voiceId }
      );
    }
    return { status: "completed", voice };
  }

  private async cleanupAfterCancel(voiceId: string): Promise<void> {
    this.fs.deleteFile(this.partUri(voiceId));
    await this.clearSaved(voiceId);
  }

  private async readState(): Promise<StateFile> {
    const empty: StateFile = { version: 1, downloads: {} };
    const uri = this.stateUri;
    try {
      if (!this.fs.exists(uri)) return empty;
      const parsed = JSON.parse(await this.fs.readText(uri)) as Partial<StateFile>;
      if (parsed && parsed.version === 1 && parsed.downloads && typeof parsed.downloads === "object") {
        return { version: 1, downloads: parsed.downloads };
      }
    } catch {
      // Corrupt state file: behave as if there were none.
    }
    return empty;
  }

  private async writeState(state: StateFile): Promise<void> {
    this.fs.ensureDirectory(this.directoryUri);
    if (Object.keys(state.downloads).length === 0) {
      this.fs.deleteFile(this.stateUri);
      return;
    }
    this.fs.writeText(this.stateUri, JSON.stringify(state));
  }

  private async writeSaved(voiceId: string, saved: SavedDownload): Promise<void> {
    const state = await this.readState();
    state.downloads[voiceId] = saved;
    await this.writeState(state);
  }

  /** Returns true when an entry was removed. */
  private async clearSaved(voiceId: string): Promise<boolean> {
    const state = await this.readState();
    if (!(voiceId in state.downloads)) return false;
    delete state.downloads[voiceId];
    await this.writeState(state);
    return true;
  }
}

// ------------------------------------------------------------------- helpers

/** expo-file-system returns `file://` URIs; native code wants plain paths. */
export function toNativePath(uri: string): string {
  let path = uri.replace(/^file:\/\//, "");
  try {
    path = decodeURIComponent(path);
  } catch {
    // keep the raw path
  }
  return path;
}

export function bytesToHex(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = "";
  for (let i = 0; i < view.length; i++) {
    out += view[i].toString(16).padStart(2, "0");
  }
  return out;
}

// ------------------------------------------------- default (Expo) adapters

/** The subset of expo-file-system SDK 57 used here (structural, see the docs page above). */
interface ExpoFsFile {
  uri: string;
  exists: boolean;
  size: number;
  textSync?(): string;
  text(): Promise<string>;
  bytes(): Promise<Uint8Array>;
  create(options?: { intermediates?: boolean; overwrite?: boolean }): void;
  write(content: string): void;
  delete(): void;
  move(destination: unknown, options?: { overwrite?: boolean }): Promise<void>;
}

interface ExpoFsDirectory {
  uri: string;
  exists: boolean;
  create(options?: { intermediates?: boolean; idempotent?: boolean }): void;
  delete(): void;
}

interface ExpoFsDownloadTask {
  readonly state: string;
  downloadAsync(): Promise<unknown | null>;
  resumeAsync(): Promise<unknown | null>;
  pauseAsync(): Promise<void>;
  savable(): DownloadPauseState;
  cancel(): void;
  release(): void;
}

interface ExpoFileSystemModule {
  File: {
    new (...uris: unknown[]): ExpoFsFile;
    createDownloadTask(
      url: string,
      destination: unknown,
      options?: { onProgress?: (p: DownloadProgress) => void }
    ): ExpoFsDownloadTask;
  };
  Directory: new (...uris: unknown[]) => ExpoFsDirectory;
  DownloadTask: {
    fromSavable(
      state: DownloadPauseState,
      options?: { onProgress?: (p: DownloadProgress) => void }
    ): ExpoFsDownloadTask;
  };
  Paths: {
    readonly document: { uri: string };
    readonly cache: { uri: string };
    readonly availableDiskSpace: number;
    join(...parts: string[]): string;
  };
}

function missingDependency(name: string, cause: unknown): ModelError {
  return new ModelError(
    "dependency-missing",
    `"${name}" is not installed. Run: npx expo install ${name}`,
    { module: name },
    cause
  );
}

function wrapDownloadTask(task: ExpoFsDownloadTask): DownloadTaskPort {
  return {
    async run() {
      const file =
        task.state === "paused" ? await task.resumeAsync() : await task.downloadAsync();
      return file ? "completed" : "paused";
    },
    pause: () => task.pauseAsync(),
    savable: () => task.savable(),
    cancel: () => task.cancel(),
    release: () => {
      try {
        task.release();
      } catch {
        // already released
      }
    },
  };
}

/** Real file-system adapter. Requires `expo-file-system` (SDK 57 object API). */
export function createExpoFileSystemPort(): FileSystemPort {
  // Literal require lexically inside try/catch: Expo's Metro config enables
  // `allowOptionalDependencies`, so the bundle still builds when the package is absent.
  let fsModule: ExpoFileSystemModule;
  try {
    fsModule = require("expo-file-system");
  } catch (error) {
    throw missingDependency("expo-file-system", error);
  }
  const { File, Directory, DownloadTask, Paths } = fsModule;

  return {
    documentDirectoryUri: () => Paths.document.uri,
    cacheDirectoryUri: () => Paths.cache.uri,
    availableDiskSpaceBytes: () => Paths.availableDiskSpace,
    join: (...parts) => Paths.join(...parts),
    ensureDirectory(uri) {
      new Directory(uri).create({ intermediates: true, idempotent: true });
    },
    exists: (uri) => new File(uri).exists,
    sizeOf: (uri) => new File(uri).size,
    readText: (uri) => new File(uri).text(),
    readBytes: (uri) => new File(uri).bytes(),
    writeText(uri, text) {
      const file = new File(uri);
      if (!file.exists) file.create({ intermediates: true });
      file.write(text);
    },
    deleteFile(uri) {
      const file = new File(uri);
      if (file.exists) file.delete();
    },
    deleteDirectory(uri) {
      const dir = new Directory(uri);
      if (dir.exists) dir.delete();
    },
    moveFile: (from, to, options) => new File(from).move(new File(to), options),
    createDownloadTask: (url, destinationUri, options) =>
      wrapDownloadTask(
        File.createDownloadTask(url, new File(destinationUri), {
          onProgress: options.onProgress,
        })
      ),
    restoreDownloadTask: (state, options) =>
      wrapDownloadTask(
        DownloadTask.fromSavable(state, { onProgress: options.onProgress })
      ),
  };
}

/** Real hashing adapter. Requires `expo-crypto`. */
export function createExpoCryptoPort(): CryptoPort {
  let Crypto: {
    digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
    CryptoDigestAlgorithm: { SHA256: string };
  };
  try {
    Crypto = require("expo-crypto");
  } catch (error) {
    throw missingDependency("expo-crypto", error);
  }
  return {
    async sha256Hex(bytes) {
      const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
      return bytesToHex(digest);
    },
  };
}

/** ModelManager wired to the real Expo adapters. */
export function createModelManager(
  overrides: Partial<ModelManagerOptions> = {}
): ModelManager {
  return new ModelManager({
    fs: overrides.fs ?? createExpoFileSystemPort(),
    crypto: overrides.crypto ?? createExpoCryptoPort(),
    catalog: overrides.catalog,
    now: overrides.now,
    directoryName: overrides.directoryName,
  });
}
