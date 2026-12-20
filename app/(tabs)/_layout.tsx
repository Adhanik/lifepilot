import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useWindowDimensions } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { colors } from "@/theme";

const tabs = [
  { name: "index", title: "Home", icon: "home-outline", activeIcon: "home" },
  {
    name: "tasks",
    title: "Tasks",
    icon: "checkmark-circle-outline",
    activeIcon: "checkmark-circle",
  },
  {
    name: "inbox",
    title: "Inbox",
    icon: "file-tray-outline",
    activeIcon: "file-tray",
  },
  {
    name: "assistant",
    title: "Assistant",
    icon: "sparkles-outline",
    activeIcon: "sparkles",
  },
] as const;

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 58 + insets.bottom + Math.max(0, fontScale - 1) * 12,
          paddingTop: 6,
          paddingBottom: Math.max(6, insets.bottom),
        },
        tabBarLabelStyle: { fontSize: 10, fontWeight: "600" },
      }}
    >
      <Tabs.Screen name="settings" options={{ href: null }} />
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarButtonTestID: `tab-${tab.name}`,
            tabBarIcon: ({ color, focused, size }) => (
              <Ionicons
                name={focused ? tab.activeIcon : tab.icon}
                color={String(color)}
                size={size}
              />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
