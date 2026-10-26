import * as Speech from "expo-speech";

export function speakNavCue(text: string) {
  Speech.stop();
  Speech.speak(text, {
    language: "fr-FR",
    rate: 1.05,
    pitch: 1,
  });
}

export function stopNavSpeech() {
  Speech.stop();
}
