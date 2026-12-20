import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, Text } from "react-native";
import { Card } from "./Card";
import { colors, spacing, typography } from "@/theme";

export function EmptyState({
  title,
  description,
  icon = "checkmark-circle-outline",
}: {
  title: string;
  description: string;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Card muted style={styles.card}>
      <Ionicons name={icon} size={30} color={colors.primary} />
      <Text style={typography.subheading}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { alignItems: "center", gap: spacing.sm, padding: spacing.lg },
  description: { ...typography.bodySmall, textAlign: "center" },
});
