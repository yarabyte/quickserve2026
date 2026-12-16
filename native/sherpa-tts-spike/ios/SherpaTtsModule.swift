// =============================================================================
// UNCOMPILED / UNVERIFIED SKELETON.
//
// Never built, never run. Written against:
//  - the sherpa-onnx Swift API as read from
//    https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/master/swift-api-examples/SherpaOnnx.swift
//    (sherpaOnnxOfflineTtsVitsModelConfig / ...ModelConfig / ...Config,
//     SherpaOnnxOfflineTtsWrapper.generate(text:sid:speed:), SherpaOnnxGeneratedAudioWrapper
//     .samples / .sampleRate / .save(filename:) -> Int32). `dataDir` is deprecated and
//     ignored since v2.0.0, so it is left empty.
//  - the Expo Modules API DSL as used by node_modules/expo-speech (Name, Constant,
//    AsyncFunction, Record, GenericException).
// SherpaOnnx.swift (from swift-api-examples/) must be added to the pod together with a
// way to see the C header (see README.md, "iOS").
//
// JS contract: lib/voice/SherpaEngine.ts (`SherpaTtsNativeModule`). Keep both in sync
// and bump CONTRACT_VERSION on every breaking change.
// =============================================================================
import ExpoModulesCore
import Foundation

private let CONTRACT_VERSION = 1

// The code of a GenericException is inferred from the class name by ExpoModulesCore
// (e.g. ModelLoadException -> ERR_MODEL_LOAD): verify against the JS contract.
internal final class ModelLoadException: GenericException<String> {
  override var reason: String { param }
}
internal final class NoVoiceLoadedException: Exception {
  override var reason: String { "No voice loaded: call loadVoice() first" }
}
internal final class SynthesisException: GenericException<String> {
  override var reason: String { param }
}
internal final class CancelledException: Exception {
  override var reason: String { "Synthesis cancelled" }
}
internal final class SherpaIoException: GenericException<String> {
  override var reason: String { param }
}

struct LoadVoiceRequest: Record {
  @Field var voiceId: String = ""
  @Field var modelPath: String = ""
  @Field var tokensPath: String = ""
  @Field var lexiconPath: String = ""
  @Field var numThreads: Int?
  @Field var noiseScale: Double?
  @Field var noiseScaleW: Double?
  @Field var lengthScale: Double?
}

struct SynthesizeRequest: Record {
  @Field var text: String = ""
  @Field var outputPath: String = ""
  @Field var speakerId: Int = 0
  @Field var speed: Double = 1.0
}

public final class SherpaTtsModule: Module {
  private let queue = DispatchQueue(label: "expo.modules.sherpatts", qos: .userInitiated)
  private var tts: SherpaOnnxOfflineTtsWrapper?
  private let cancelLock = NSLock()
  private var cancelRequested = false

  private func setCancelRequested(_ value: Bool) {
    cancelLock.lock()
    cancelRequested = value
    cancelLock.unlock()
  }

  private func isCancelRequested() -> Bool {
    cancelLock.lock()
    defer { cancelLock.unlock() }
    return cancelRequested
  }

  public func definition() -> ModuleDefinition {
    Name("SherpaTts")

    Constant("contractVersion") { CONTRACT_VERSION }

    AsyncFunction("loadVoice") { (request: LoadVoiceRequest, promise: Promise) in
      self.queue.async {
        let fm = FileManager.default
        for path in [request.modelPath, request.tokensPath, request.lexiconPath] {
          if !fm.fileExists(atPath: path) {
            promise.reject(ModelLoadException("File not found: \(path)"))
            return
          }
        }
        let vits = sherpaOnnxOfflineTtsVitsModelConfig(
          model: request.modelPath,
          lexicon: request.lexiconPath,
          tokens: request.tokensPath,
          noiseScale: Float(request.noiseScale ?? 0.667),
          noiseScaleW: Float(request.noiseScaleW ?? 0.8),
          lengthScale: Float(request.lengthScale ?? 1.0)
        )
        let model = sherpaOnnxOfflineTtsModelConfig(
          vits: vits,
          numThreads: request.numThreads ?? 2,
          debug: 0,
          provider: "cpu"
        )
        var config = sherpaOnnxOfflineTtsConfig(model: model, maxNumSentences: 1)
        let wrapper = SherpaOnnxOfflineTtsWrapper(config: &config)

        let vocabulary = Self.readLexiconWords(path: request.lexiconPath)
        self.tts = wrapper
        promise.resolve([
          "sampleRate": Int(wrapper.sampleRate),
          "numSpeakers": Int(wrapper.numSpeakers),
          "vocabulary": vocabulary,
        ])
      }
    }

    AsyncFunction("unloadVoice") { (promise: Promise) in
      self.queue.async {
        self.tts = nil
        promise.resolve(nil)
      }
    }

    // Writes a 16-bit PCM mono WAV. iOS: the Swift wrapper offers no mid-generation
    // abort in this skeleton, so cancel() is honoured as soon as generate() returns
    // (the JS side also ignores late results after stop()).
    AsyncFunction("synthesizeToFile") { (request: SynthesizeRequest, promise: Promise) in
      self.queue.async {
        guard let tts = self.tts else {
          promise.reject(NoVoiceLoadedException())
          return
        }
        self.setCancelRequested(false)
        let audio = tts.generate(
          text: request.text,
          sid: request.speakerId,
          speed: Float(request.speed)
        )
        if self.isCancelRequested() {
          promise.reject(CancelledException())
          return
        }
        let samples = audio.samples
        if samples.isEmpty {
          promise.reject(SynthesisException("No audio generated"))
          return
        }
        let directory = (request.outputPath as NSString).deletingLastPathComponent
        try? FileManager.default.createDirectory(
          atPath: directory, withIntermediateDirectories: true)
        // save(filename:) returns 1 on success in the C API (unverified): check the value.
        if audio.save(filename: request.outputPath) != 1 {
          promise.reject(SherpaIoException("Could not write \(request.outputPath)"))
          return
        }
        let sampleRate = Int(audio.sampleRate)
        promise.resolve([
          "path": request.outputPath,
          "sampleRate": sampleRate,
          "durationMs": samples.count * 1000 / max(sampleRate, 1),
        ])
      }
    }

    AsyncFunction("cancel") { () in
      self.setCancelRequested(true)
    }

    OnDestroy {
      self.tts = nil
    }
  }

  /// First column of every non-empty lexicon line (format assumed: `word ph1 ph2 ...`).
  private static func readLexiconWords(path: String) -> [String] {
    guard let content = try? String(contentsOfFile: path, encoding: .utf8) else { return [] }
    var seen = Set<String>()
    var words: [String] = []
    for line in content.split(whereSeparator: \.isNewline) {
      let trimmed = line.trimmingCharacters(in: .whitespaces)
      guard let first = trimmed.split(separator: " ", maxSplits: 1).first else { continue }
      let word = String(first)
      if seen.insert(word).inserted { words.append(word) }
    }
    return words
  }
}
