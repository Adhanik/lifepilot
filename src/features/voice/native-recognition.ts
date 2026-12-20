import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
type ExpoSpeechRecognitionModuleType = typeof ExpoSpeechRecognitionModule;
// Optional lookup keeps Expo Go and unsupported platforms usable.
export const recognition =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<ExpoSpeechRecognitionModuleType>(
        "ExpoSpeechRecognition",
      )
    : null;
export const recognitionOptions = {
  lang: "en-IN",
  interimResults: true,
  continuous: false,
  requiresOnDeviceRecognition: true,
  recordingOptions: { persist: false },
  addsPunctuation: true,
} as const;
