import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable } from "react-native";
import { colors } from "@/theme";
export function IconButton({
  icon,
  label,
  onPress,
  testID,
  accent = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  testID?: string;
  accent?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: accent ? colors.primarySoft : colors.surface,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Ionicons name={icon} size={23} color={colors.primary} />
    </Pressable>
  );
}
