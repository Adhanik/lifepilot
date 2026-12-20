import { useReducedMotion } from "@/components/ui/useReducedMotion";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SQLiteProvider } from "expo-sqlite";
import {
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useState } from "react";
import { migrateDatabase } from "@/data/migrations";
import { TaskProvider } from "@/features/tasks/TaskContext";
import { colors, spacing, typography } from "@/theme";

export default function RootLayout() {
  const reducedMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const [databaseError, setDatabaseError] = useState(false);

  if (databaseError) {
    return (
      <View style={styles.errorScreen}>
        <Text style={typography.title}>LifePilot</Text>
        <Text style={styles.errorText}>
          Your tasks cannot be opened right now. Your data has not been reset or
          deleted. Please close and reopen LifePilot to try again.
        </Text>
      </View>
    );
  }

  return (
    <SQLiteProvider
      databaseName="lifepilot.db"
      onInit={migrateDatabase}
      onError={() => setDatabaseError(true)}
    >
      <TaskProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            animation: reducedMotion ? "none" : "default",
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="voice" options={{ presentation: "modal" }} />
          <Stack.Screen
            name="settings/preferences"
            options={{ presentation: "modal" }}
          />
          <Stack.Screen
            name="tasks/new"
            options={{
              presentation: Platform.OS === "ios" ? "formSheet" : "modal",
              sheetAllowedDetents: fontScale > 1.3 ? [1] : [0.75, 1],
              sheetGrabberVisible: true,
              sheetExpandsWhenScrolledToEdge: true,
            }}
          />
          <Stack.Screen name="tasks/[id]" options={{ presentation: "modal" }} />
        </Stack>
      </TaskProvider>
    </SQLiteProvider>
  );
}

const styles = StyleSheet.create({
  errorScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xxxl,
    backgroundColor: colors.background,
    gap: spacing.lg,
  },
  errorText: {
    ...typography.body,
    textAlign: "center",
    color: colors.textSecondary,
  },
});
