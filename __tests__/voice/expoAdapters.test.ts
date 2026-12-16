/**
 * The default adapters of modelManager.ts talk to expo-file-system (SDK 57 object API)
 * and expo-crypto. Neither package is installed in the app yet, so they are mocked as
 * virtual modules shaped after the SDK 57 docs / type declarations.
 */
import { ModelError } from "@/lib/voice/modelManager";

type Listener = (p: { bytesWritten: number; totalBytes: number }) => void;

const mockLog: string[] = [];

class MockFile {
  static tasks: MockTask[] = [];
  static defaultExists = true;
  static createDownloadTask(url: string, destination: MockFile, options?: { onProgress?: Listener }) {
    const t = new MockTask(url, destination, options?.onProgress);
    MockFile.tasks.push(t);
    return t;
  }
  uri: string;
  exists = MockFile.defaultExists;
  size = 42;
  constructor(...parts: unknown[]) {
    this.uri = parts.map((p) => (typeof p === "string" ? p : (p as { uri: string }).uri)).join("/");
  }
  create(options?: object) {
    mockLog.push(`file.create ${this.uri} ${JSON.stringify(options)}`);
    this.exists = true;
  }
  write(content: string) {
    mockLog.push(`file.write ${this.uri} ${content}`);
  }
  delete() {
    mockLog.push(`file.delete ${this.uri}`);
  }
  async text() {
    return "text";
  }
  async bytes() {
    return new Uint8Array([1, 2, 3]);
  }
  async move(dest: MockFile, options?: object) {
    mockLog.push(`file.move ${this.uri} -> ${dest.uri} ${JSON.stringify(options)}`);
  }
}

class MockDirectory {
  uri: string;
  exists = true;
  constructor(...parts: unknown[]) {
    this.uri = parts.join("/");
  }
  create(options?: object) {
    mockLog.push(`dir.create ${this.uri} ${JSON.stringify(options)}`);
  }
  delete() {
    mockLog.push(`dir.delete ${this.uri}`);
  }
}

class MockTask {
  state = "idle";
  fileResult: object | null = {};
  constructor(
    readonly url: string,
    readonly destination: MockFile,
    readonly onProgress?: Listener,
    readonly saved?: object
  ) {
    if (saved) this.state = "paused";
  }
  static fromSavable(state: object, options?: { onProgress?: Listener }) {
    const t = new MockTask("restored", new MockFile("x"), options?.onProgress, state);
    MockFile.tasks.push(t);
    return t;
  }
  async downloadAsync() {
    mockLog.push("task.downloadAsync");
    return this.fileResult;
  }
  async resumeAsync() {
    mockLog.push("task.resumeAsync");
    return this.fileResult;
  }
  async pauseAsync() {
    mockLog.push("task.pauseAsync");
  }
  savable() {
    return { url: this.url, fileUri: "f", isDirectory: false, resumeData: "r" };
  }
  cancel() {
    mockLog.push("task.cancel");
  }
  release() {
    mockLog.push("task.release");
  }
}

jest.mock(
  "expo-file-system",
  () => ({
    File: MockFile,
    Directory: MockDirectory,
    DownloadTask: MockTask,
    Paths: {
      document: { uri: "file:///doc" },
      cache: { uri: "file:///cache" },
      availableDiskSpace: 123456,
      join: (...parts: string[]) => parts.join("/"),
    },
  }),
  { virtual: true }
);

const mockDigest = jest.fn(async (_algorithm: string, data: Uint8Array) => {
  const out = new Uint8Array(32);
  out[0] = data.length;
  out[31] = 255;
  return out.buffer;
});

jest.mock(
  "expo-crypto",
  () => ({
    digest: (a: string, d: Uint8Array) => mockDigest(a, d),
    CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  }),
  { virtual: true }
);

import { createExpoCryptoPort, createExpoFileSystemPort } from "@/lib/voice/modelManager";

beforeEach(() => {
  mockLog.length = 0;
  MockFile.tasks = [];
  MockFile.defaultExists = true;
});

describe("createExpoFileSystemPort", () => {
  it("maps directories, space and paths to Paths / File / Directory", async () => {
    const fs = createExpoFileSystemPort();
    expect(fs.documentDirectoryUri()).toBe("file:///doc");
    expect(fs.cacheDirectoryUri()).toBe("file:///cache");
    expect(fs.availableDiskSpaceBytes()).toBe(123456);
    expect(fs.join("a", "b")).toBe("a/b");
    expect(fs.exists("file:///x")).toBe(true);
    expect(fs.sizeOf("file:///x")).toBe(42);
    expect(await fs.readText("file:///x")).toBe("text");
    expect(await fs.readBytes("file:///x")).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("creates directories idempotently with intermediates, and deletes files / directories", () => {
    const fs = createExpoFileSystemPort();
    fs.ensureDirectory("file:///doc/voice-models");
    fs.deleteFile("file:///doc/a");
    fs.deleteDirectory("file:///cache/sherpa-tts");
    expect(mockLog).toEqual([
      'dir.create file:///doc/voice-models {"intermediates":true,"idempotent":true}',
      "file.delete file:///doc/a",
      "dir.delete file:///cache/sherpa-tts",
    ]);
  });

  it("creates a missing file before writing text, and only writes when it exists", () => {
    const fs = createExpoFileSystemPort();
    MockFile.defaultExists = false;
    fs.writeText("file:///doc/state.json", "{}");
    MockFile.defaultExists = true;
    fs.writeText("file:///doc/state.json", "{}");
    expect(mockLog).toEqual([
      'file.create file:///doc/state.json {"intermediates":true}',
      "file.write file:///doc/state.json {}",
      "file.write file:///doc/state.json {}",
    ]);
  });

  it("moves with overwrite", async () => {
    const fs = createExpoFileSystemPort();
    await fs.moveFile("file:///a.part", "file:///a.onnx", { overwrite: true });
    expect(mockLog).toEqual(['file.move file:///a.part -> file:///a.onnx {"overwrite":true}']);
  });

  it("wraps createDownloadTask: idle -> downloadAsync, null result means paused", async () => {
    const fs = createExpoFileSystemPort();
    const progress: unknown[] = [];
    const port = fs.createDownloadTask("https://h/x.onnx", "file:///doc/x.part", {
      onProgress: (p) => progress.push(p),
    });
    const task = MockFile.tasks[0];
    expect(task.url).toBe("https://h/x.onnx");
    expect(task.destination.uri).toBe("file:///doc/x.part");
    task.onProgress?.({ bytesWritten: 1, totalBytes: 2 });
    expect(progress).toEqual([{ bytesWritten: 1, totalBytes: 2 }]);

    await expect(port.run()).resolves.toBe("completed");
    task.fileResult = null;
    await expect(port.run()).resolves.toBe("paused");
    await port.pause();
    port.cancel();
    port.release();
    expect(mockLog).toEqual([
      "task.downloadAsync",
      "task.downloadAsync",
      "task.pauseAsync",
      "task.cancel",
      "task.release",
    ]);
  });

  it("restores a paused task with DownloadTask.fromSavable and resumes it", async () => {
    const fs = createExpoFileSystemPort();
    const state = { url: "https://h/x.onnx", fileUri: "file:///doc/x.part", isDirectory: false, resumeData: "r" };
    const port = fs.restoreDownloadTask(state, { onProgress: () => undefined });
    expect(MockFile.tasks[0].saved).toBe(state);
    await expect(port.run()).resolves.toBe("completed");
    expect(mockLog).toEqual(["task.resumeAsync"]);
    expect(port.savable()).toMatchObject({ resumeData: "r" });
  });
});

describe("createExpoCryptoPort", () => {
  it("hashes with SHA-256 and returns lowercase hex", async () => {
    const crypto = createExpoCryptoPort();
    const hex = await crypto.sha256Hex(new Uint8Array([1, 2, 3]));
    expect(mockDigest).toHaveBeenCalledWith("SHA-256", new Uint8Array([1, 2, 3]));
    expect(hex).toBe("03" + "00".repeat(30) + "ff");
  });
});

describe("missing dependencies", () => {
  afterEach(() => {
    jest.resetModules();
  });

  it("throws a clear ModelError when expo-file-system or expo-crypto is not installed", () => {
    // Earlier tests instantiated the virtual mocks; drop them so doMock takes effect.
    jest.resetModules();
    jest.doMock(
      "expo-file-system",
      () => {
        throw new Error("Cannot find module 'expo-file-system'");
      },
      { virtual: true }
    );
    jest.doMock(
      "expo-crypto",
      () => {
        throw new Error("Cannot find module 'expo-crypto'");
      },
      { virtual: true }
    );
    const isolated = require("@/lib/voice/modelManager") as typeof import("@/lib/voice/modelManager");
    const cases: [() => unknown, string][] = [
      [isolated.createExpoFileSystemPort, "expo-file-system"],
      [isolated.createExpoCryptoPort, "expo-crypto"],
    ];
    for (const [factory, name] of cases) {
      let caught: unknown;
      try {
        factory();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as ModelError).name).toBe("ModelError");
      expect((caught as ModelError).code).toBe("dependency-missing");
      expect((caught as ModelError).message).toContain(`npx expo install ${name}`);
    }
  });
});
