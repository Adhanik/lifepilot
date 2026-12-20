import { useEffect, useReducer, useRef } from "react";
import {
  AppState,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useReducedMotion } from "@/components/ui/useReducedMotion";
import { Button } from "@/components/ui";
import { IconButton } from "@/components/ui/IconButton";
import { colors, typography } from "@/theme";
import {
  recognition,
  recognitionOptions,
} from "@/features/voice/native-recognition";
import {
  VoiceSession,
  queueVoiceTranscript,
} from "@/features/voice/voice-session";
export default function VoiceScreen() {
  const model = useRef(new VoiceSession()).current;
  const [, redraw] = useReducer((n) => n + 1, 0);
  const mounted = useRef(true);
  const reducedMotion = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (model.state !== "listening" || reducedMotion) {
      pulse.setValue(1);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.06,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => {
      animation.stop();
      pulse.setValue(1);
    };
  }, [model.state, reducedMotion, pulse]);
  const sessionId = useRef(
    `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const render = () => {
    if (mounted.current) redraw();
  };
  useEffect(() => {
    mounted.current = true;
    const subs = recognition
      ? [
          recognition.addListener("start", () => {
            model.listen();
            render();
          }),
          recognition.addListener("result", (e) => {
            model.result(e.results[0]?.transcript ?? "", e.isFinal);
            render();
          }),
          recognition.addListener("error", (e) => {
            model.fail(
              e.error === "not-allowed"
                ? "Microphone access was denied. Enable it in Settings or type below."
                : e.error === "language-not-supported" ||
                    e.error === "service-not-allowed"
                  ? "On-device English (India) recognition is unavailable. No audio was sent. You can type instead."
                  : e.error === "interrupted"
                    ? "Recording was interrupted. Please try again."
                    : e.message ||
                      "Speech recognition failed. Please try again.",
            );
            render();
          }),
          recognition.addListener("end", () => {
            model.end();
            render();
          }),
        ]
      : [];
    const app = AppState.addEventListener("change", (s) => {
      if (
        s === "background" &&
        ["listening", "transcribing"].includes(model.state)
      ) {
        recognition?.abort();
        model.fail("Recording stopped when the app entered the background.");
        render();
      }
    });
    return () => {
      mounted.current = false;
      model.cancel();
      subs.forEach((s) => s.remove());
      app.remove();
      recognition?.abort();
    };
  }, [model]);
  useEffect(() => {
    if (!["listening", "transcribing"].includes(model.state)) return;
    const timer = setTimeout(
      () => {
        recognition?.abort();
        model.fail(
          "No final speech was received. Close and try again, or type your message.",
        );
        render();
      },
      model.state === "listening" ? 45000 : 10000,
    );
    return () => clearTimeout(timer);
  }, [model.state]);
  async function start() {
    if (!model.begin()) return;
    render();
    try {
      if (!recognition)
        throw new Error(
          "Voice needs the LifePilot iOS development build. Expo Go can still send typed messages.",
        );
      if (
        !recognition.isRecognitionAvailable() ||
        !recognition.supportsOnDeviceRecognition()
      )
        throw new Error(
          "On-device speech recognition is unavailable on this device. You can type instead.",
        );
      if ((await recognition.getStateAsync()) !== "inactive")
        throw new Error(
          "The microphone is finishing another recording. Close this sheet and try again.",
        );
      const permission = await recognition.requestMicrophonePermissionsAsync();
      if (!mounted.current || model.state !== "permission") return;
      if (!permission.granted)
        throw new Error(
          "Microphone access was denied. Enable it in Settings or type your message.",
        );
      recognition.start(recognitionOptions);
    } catch (e) {
      model.fail(
        e instanceof Error ? e.message : "Unable to start recognition.",
      );
      render();
    }
  }
  function submit() {
    const text = model.submit();
    if (!text) return;
    render();
    recognition?.abort();
    if (queueVoiceTranscript(sessionId.current, text))
      router.replace({
        pathname: "/assistant",
        params: { voiceSession: sessionId.current },
      });
  }
  const recording = ["permission", "listening", "transcribing"].includes(
    model.state,
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={{
            padding: 20,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text style={[typography.heading, { flex: 1 }]}>Speak your mind</Text>
          <IconButton
            icon="chevron-down"
            label="Dismiss keyboard"
            testID="voice-keyboard-dismiss"
            onPress={() => Keyboard.dismiss()}
          />
          <IconButton
            icon="close"
            label="Cancel voice capture"
            testID="voice-close"
            onPress={() => {
              model.cancel();
              recognition?.abort();
              router.back();
            }}
          />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 36 }}
        >
          <View style={{ alignItems: "center", paddingVertical: 12, gap: 16 }}>
            <Animated.View
              style={{
                transform: [{ scale: pulse }],
                width: 72,
                height: 72,
                borderRadius: 40,
                backgroundColor: colors.primarySoft,
                justifyContent: "center",
                alignItems: "center",
              }}
            >
              <Ionicons
                name={recording ? "mic" : "mic-outline"}
                size={42}
                color={colors.text}
              />
            </Animated.View>
            <Text
              testID="voice-state"
              accessibilityLiveRegion="polite"
              style={typography.heading}
            >
              {
                {
                  idle: "A thought becomes a reminder",
                  permission: "Allow microphone access",
                  listening: "Listening…",
                  transcribing: "Finishing transcription…",
                  review: "Make it sound like you",
                  processing: "Opening Assistant…",
                  failure: "Let’s try another way",
                  cancelled: "Cancelled",
                }[model.state]
              }
            </Text>
            <Text style={{ ...typography.bodySmall, textAlign: "center" }}>
              English (India) · On-device only{"\n"}Review your words before
              sending.
            </Text>
          </View>
          {model.state === "idle" ? (
            <Button
              label="Start listening"
              testID="voice-start"
              onPress={() => void start()}
            />
          ) : null}
          {model.state === "listening" ? (
            <Button
              label="Stop listening"
              testID="voice-stop"
              onPress={() => {
                model.stop();
                recognition?.stop();
                render();
              }}
            />
          ) : null}
          {recording ? (
            <Text testID="voice-live" style={typography.body}>
              {model.partial ||
                "Say a reminder, ask a question, or describe a change."}
            </Text>
          ) : (
            <TextInput
              testID="voice-transcript"
              accessibilityLabel="Review or type your message"
              placeholder="Your words appear here. You can also type."
              placeholderTextColor={colors.textTertiary}
              multiline
              value={model.text}
              onChangeText={(t) => {
                model.edit(t);
                render();
              }}
              style={{
                ...typography.body,
                padding: 16,
                borderRadius: 16,
                backgroundColor: colors.surface,
                minHeight: 120,
              }}
            />
          )}
          {model.error ? (
            <Text
              testID="voice-error"
              accessibilityRole="alert"
              style={{ ...typography.bodySmall, color: colors.accent }}
            >
              {model.error}
            </Text>
          ) : null}
          {model.state === "failure" && model.error.includes("denied") ? (
            <Button
              label="Open device Settings"
              variant="secondary"
              onPress={() => void Linking.openSettings()}
            />
          ) : null}

          <Button
            label="Send to Assistant"
            testID="voice-submit"
            disabled={model.state !== "review" || !model.text.trim()}
            onPress={submit}
          />
          <Text style={typography.caption}>
            Audio stays on this device and is never saved. Submitted text
            follows your Assistant privacy settings.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
