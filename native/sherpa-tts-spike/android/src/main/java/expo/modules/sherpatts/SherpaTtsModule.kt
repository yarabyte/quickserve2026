// =============================================================================
// UNCOMPILED / UNVERIFIED SKELETON.
//
// Never built, never run. Written against:
//  - the sherpa-onnx Kotlin API as read from
//    https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/master/sherpa-onnx/kotlin-api/Tts.kt
//    (OfflineTts, OfflineTtsConfig, OfflineTtsModelConfig, OfflineTtsVitsModelConfig,
//     GeneratedAudio.save, generateWithCallback). Package name `com.k2fsa.sherpa.onnx`
//    and the callback contract (return 1 = continue, 0 = stop) are from memory.
//  - the Expo Modules API DSL as used by node_modules/expo-speech (Name, Constant,
//    AsyncFunction, CodedException) and https://docs.expo.dev/modules/module-api/.
// Expect to fix imports and API details when you first compile it.
//
// JS contract: lib/voice/SherpaEngine.ts (`SherpaTtsNativeModule`). Keep both in sync
// and bump CONTRACT_VERSION on every breaking change.
// =============================================================================
package expo.modules.sherpatts

import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

private const val CONTRACT_VERSION = 1

// Codes are given explicitly so they match the JS contract (ERR_*).
class ModelLoadException(message: String, cause: Throwable? = null) :
  CodedException("ERR_MODEL_LOAD", message, cause)

class NoVoiceLoadedException :
  CodedException("ERR_NO_VOICE_LOADED", "No voice loaded: call loadVoice() first", null)

class SynthesisException(message: String, cause: Throwable? = null) :
  CodedException("ERR_SYNTHESIS", message, cause)

class CancelledException :
  CodedException("ERR_CANCELLED", "Synthesis cancelled", null)

class SherpaIoException(message: String, cause: Throwable? = null) :
  CodedException("ERR_IO", message, cause)

class LoadVoiceRequest : Record {
  @Field val voiceId: String = ""
  @Field val modelPath: String = ""
  @Field val tokensPath: String = ""
  @Field val lexiconPath: String = ""
  @Field val numThreads: Int? = null
  @Field val noiseScale: Double? = null
  @Field val noiseScaleW: Double? = null
  @Field val lengthScale: Double? = null
}

class SynthesizeRequest : Record {
  @Field val text: String = ""
  @Field val outputPath: String = ""
  @Field val speakerId: Int = 0
  @Field val speed: Double = 1.0
}

class SherpaTtsModule : Module() {
  // One loaded voice at a time. `lock` guards load / unload / generate against each other.
  private val lock = Any()
  private var tts: OfflineTts? = null
  private val cancelRequested = AtomicBoolean(false)

  override fun definition() = ModuleDefinition {
    Name("SherpaTts")

    Constant("contractVersion") { CONTRACT_VERSION }

    // Loads a Piper/VITS voice with a lexicon (no espeak-ng: sherpa-onnx v2 dropped it,
    // so dataDir is intentionally left empty).
    AsyncFunction("loadVoice") Coroutine { request: LoadVoiceRequest ->
      withContext(Dispatchers.Default) {
        for (path in listOf(request.modelPath, request.tokensPath, request.lexiconPath)) {
          if (!File(path).isFile) throw ModelLoadException("File not found: $path")
        }
        try {
          val vits = OfflineTtsVitsModelConfig(
            model = request.modelPath,
            lexicon = request.lexiconPath,
            tokens = request.tokensPath,
            noiseScale = (request.noiseScale ?: 0.667).toFloat(),
            noiseScaleW = (request.noiseScaleW ?: 0.8).toFloat(),
            lengthScale = (request.lengthScale ?: 1.0).toFloat(),
          )
          val config = OfflineTtsConfig(
            model = OfflineTtsModelConfig(
              vits = vits,
              numThreads = request.numThreads ?: 2,
              debug = false,
              provider = "cpu",
            ),
            maxNumSentences = 1,
          )
          val vocabulary = readLexiconWords(request.lexiconPath)
          val created = OfflineTts(config = config) // assetManager = null: files are on disk
          synchronized(lock) {
            tts?.free()
            tts = created
          }
          mapOf(
            "sampleRate" to created.sampleRate(),
            "numSpeakers" to created.numSpeakers(),
            "vocabulary" to vocabulary,
          )
        } catch (e: CodedException) {
          throw e
        } catch (e: Throwable) {
          throw ModelLoadException("Could not load ${request.voiceId}: ${e.message}", e)
        }
      }
    }

    AsyncFunction("unloadVoice") Coroutine { ->
      withContext(Dispatchers.Default) {
        synchronized(lock) {
          tts?.free()
          tts = null
        }
      }
    }

    // Writes a 16-bit PCM mono WAV. Runs on a background dispatcher; cancel() can abort it.
    AsyncFunction("synthesizeToFile") Coroutine { request: SynthesizeRequest ->
      withContext(Dispatchers.Default) {
        val engine = synchronized(lock) { tts } ?: throw NoVoiceLoadedException()
        cancelRequested.set(false)
        try {
          val audio = engine.generateWithCallback(
            text = request.text,
            sid = request.speakerId,
            speed = request.speed.toFloat(),
          ) { _ -> if (cancelRequested.get()) 0 else 1 } // 0 = stop generating (unverified)
          if (cancelRequested.get()) throw CancelledException()
          val out = File(request.outputPath)
          out.parentFile?.mkdirs()
          if (!audio.save(request.outputPath)) {
            throw SherpaIoException("Could not write ${request.outputPath}")
          }
          mapOf(
            "path" to request.outputPath,
            "sampleRate" to audio.sampleRate,
            "durationMs" to (audio.samples.size * 1000L / audio.sampleRate),
          )
        } catch (e: CodedException) {
          throw e
        } catch (e: Throwable) {
          throw SynthesisException("Synthesis failed: ${e.message}", e)
        }
      }
    }

    AsyncFunction("cancel") { ->
      cancelRequested.set(true)
    }

    OnDestroy {
      synchronized(lock) {
        tts?.free()
        tts = null
      }
    }
  }

  /** First column of every non-empty lexicon line (format assumed: `word ph1 ph2 ...`). */
  private fun readLexiconWords(path: String): List<String> {
    val words = LinkedHashSet<String>()
    File(path).useLines { lines ->
      for (line in lines) {
        val word = line.trim().split(Regex("\\s+"), limit = 2).firstOrNull()
        if (!word.isNullOrEmpty()) words.add(word)
      }
    }
    return words.toList()
  }
}
