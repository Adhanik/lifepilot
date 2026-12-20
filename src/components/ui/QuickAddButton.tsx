import { router } from "expo-router";
import { Pressable } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { colors } from "@/theme";
export function QuickAddButton() {
  return (
    <Pressable
      testID="quick-add"
      accessibilityRole="button"
      accessibilityLabel="Add reminder"
      onPress={() => router.navigate("/tasks/new")}
      style={({ pressed }) => ({
        position: "absolute",
        right: 20,
        bottom: 16,
        flexDirection: "row",
        gap: 8,
        alignItems: "center",
        borderRadius: 28,
        width: 52,
        justifyContent: "center",
        height: 52,
        backgroundColor: colors.primary,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons name="add" size={24} color={colors.white} />
    </Pressable>
  );
}
