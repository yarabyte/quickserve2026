# UNCOMPILED / UNVERIFIED template. Modelled on node_modules/expo-speech/ios/ExpoSpeech.podspec.
#
# Before this can work:
#  1. Build the iOS xcframeworks from the sherpa-onnx source tag you target
#     (official prebuilt iOS binaries stop at v1.13.4): run build-ios.sh and copy the
#     resulting sherpa-onnx.xcframework and onnxruntime.xcframework into ios/Frameworks/.
#  2. Copy swift-api-examples/SherpaOnnx.swift next to SherpaTtsModule.swift.
#  3. Make the C API header visible to Swift. A bridging header does not work inside a
#     framework target: expose it through a module map / umbrella header instead
#     (this is the least certain step of the whole spike).
Pod::Spec.new do |s|
  s.name           = 'SherpaTts'
  s.version        = '0.0.1'
  s.summary        = 'Offline Piper TTS through sherpa-onnx'
  s.description    = 'Local Expo module wrapping sherpa-onnx offline TTS (VITS / Piper with lexicon).'
  s.license        = { :type => 'MIT' }
  s.author         = 'Quick Serve'
  s.homepage       = 'https://example.invalid'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,mm,swift}'
  s.vendored_frameworks = [
    'Frameworks/sherpa-onnx.xcframework',
    'Frameworks/onnxruntime.xcframework'
  ]
  s.libraries = 'c++'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end
