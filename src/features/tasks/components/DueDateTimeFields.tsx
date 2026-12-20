import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Button, Card } from "@/components/ui";
import { colors, radii, spacing, typography } from "@/theme";

type Props = {
  dueAt: Date | null;
  dueHasTime: boolean;
  onChange: (date: Date | null, hasTime: boolean) => void;
};
const timePresets = [
  { label: "Morning", sublabel: "9:00 AM", hour: 9 },
  { label: "Afternoon", sublabel: "3:00 PM", hour: 15 },
  { label: "Evening", sublabel: "7:00 PM", hour: 19 },
];

export function DueDateTimeFields({ dueAt, dueHasTime, onChange }: Props) {
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [draftTime, setDraftTime] = useState<Date | null>(null);
  const now = new Date();
  const isToday = sameDay(dueAt, now);
  const tomorrow = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
  );
  const isTomorrow = sameDay(dueAt, tomorrow);
  const preset =
    dueAt && dueHasTime && dueAt.getMinutes() === 0
      ? timePresets.find((item) => item.hour === dueAt.getHours())
      : undefined;
  function selectDate(offset: number) {
    const current = dueAt ?? new Date();
    const date = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      current.getHours(),
      current.getMinutes(),
    );
    onChange(date, dueHasTime);
  }
  function selectTime(hour: number) {
    if (!dueAt) return;
    const date = new Date(dueAt);
    date.setHours(hour, 0, 0, 0);
    onChange(date, true);
  }
  function changePicker(event: DateTimePickerEvent, date?: Date) {
    if (Platform.OS === "android") setPicker(null);
    if (!date || (event.type !== "set" && Platform.OS === "android")) return;
    if (picker === "date") {
      const next = new Date(dueAt ?? new Date());
      next.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
      onChange(next, dueHasTime);
    } else if (Platform.OS === "ios") {
      // Keep wheel changes as a draft until the user explicitly confirms them.
      setDraftTime(date);
    } else {
      const next = new Date(dueAt ?? new Date());
      next.setHours(date.getHours(), date.getMinutes(), 0, 0);
      onChange(next, true);
    }
  }
  return (
    <>
      <View style={styles.headingRow}>
        <Text style={styles.label}>
          DUE DATE <Text style={styles.optional}>OPTIONAL</Text>
        </Text>
        {dueAt ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onChange(null, false);
              setPicker(null);
            }}
          >
            <Text style={styles.clear}>Clear</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.choices}>
        <Choice
          label="Today"
          selected={isToday}
          onPress={() => selectDate(0)}
        />
        <Choice
          label="Tomorrow"
          selected={isTomorrow}
          onPress={() => selectDate(1)}
        />
        <Choice
          label="Custom Date"
          selected={!!dueAt && !isToday && !isTomorrow}
          onPress={() => {
            if (!dueAt) onChange(new Date(), false);
            setPicker(picker === "date" ? null : "date");
          }}
        />
      </View>
      {dueAt ? (
        <Text style={styles.selectedDate}>
          {dueAt.toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </Text>
      ) : (
        <Text style={styles.optionalText}>
          Leave blank for a task without a deadline.
        </Text>
      )}
      {picker === "date" ? (
        <Picker
          value={dueAt ?? new Date()}
          mode="date"
          onChange={changePicker}
          onDone={() => setPicker(null)}
        />
      ) : null}
      {dueAt ? (
        <>
          <View style={styles.headingRow}>
            <Text style={styles.label}>DUE TIME</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onChange(dueAt, false);
                setPicker(null);
              }}
            >
              <Text style={styles.clear}>Any time</Text>
            </Pressable>
          </View>
          <View style={styles.choices}>
            {timePresets.map((item) => (
              <Choice
                key={item.label}
                label={item.label}
                sublabel={item.sublabel}
                selected={preset?.label === item.label}
                onPress={() => {
                  selectTime(item.hour);
                  setPicker(null);
                }}
              />
            ))}
            <Choice
              label="Custom Time"
              sublabel={
                dueHasTime && !preset
                  ? dueAt.toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  : "Choose"
              }
              selected={dueHasTime && !preset}
              onPress={() => {
                if (picker === "time") {
                  setPicker(null);
                  setDraftTime(null);
                } else {
                  setDraftTime(new Date(dueAt));
                  setPicker("time");
                }
              }}
            />
          </View>
          {picker === "time" ? (
            <Card style={styles.picker}>
              <Text style={styles.pickerTitle}>Choose a time</Text>
              <DateTimePicker
                value={draftTime ?? dueAt}
                mode="time"
                display={Platform.OS === "ios" ? "spinner" : "default"}
                onChange={changePicker}
              />
              <View style={styles.pickerActions}>
                <Button
                  label="Cancel"
                  variant="secondary"
                  style={styles.pickerButton}
                  onPress={() => {
                    setPicker(null);
                    setDraftTime(null);
                  }}
                />
                <Button
                  label={Platform.OS === "ios" ? "Confirm time" : "Done"}
                  style={styles.pickerButton}
                  onPress={() => {
                    if (draftTime) {
                      const next = new Date(dueAt);
                      next.setHours(
                        draftTime.getHours(),
                        draftTime.getMinutes(),
                        0,
                        0,
                      );
                      onChange(next, true);
                    }
                    setPicker(null);
                    setDraftTime(null);
                  }}
                />
              </View>
            </Card>
          ) : null}
        </>
      ) : null}
    </>
  );
}
function Picker({
  value,
  mode,
  onChange,
  onDone,
}: {
  value: Date;
  mode: "date" | "time";
  onChange: (event: DateTimePickerEvent, date?: Date) => void;
  onDone: () => void;
}) {
  return (
    <Card style={styles.picker}>
      <DateTimePicker
        value={value}
        mode={mode}
        display={Platform.OS === "ios" ? "spinner" : "default"}
        onChange={onChange}
      />
      <Button label="Done" variant="secondary" onPress={onDone} />
    </Card>
  );
}
function Choice({
  label,
  sublabel,
  selected,
  onPress,
}: {
  label: string;
  sublabel?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
        {label}
      </Text>
      {sublabel ? <Text style={styles.sublabel}>{sublabel}</Text> : null}
    </Pressable>
  );
}
function sameDay(a: Date | null, b: Date) {
  return (
    !!a &&
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
const styles = StyleSheet.create({
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.md,
  },
  label: typography.label,
  optional: { fontSize: 10, color: colors.textTertiary },
  clear: { ...typography.bodySmall, color: colors.primary, fontWeight: "600" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  choice: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
  },
  choiceSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  choiceText: { ...typography.bodySmall, color: colors.text },
  choiceTextSelected: { color: colors.primary, fontWeight: "600" },
  sublabel: { ...typography.caption, fontSize: 10 },
  selectedDate: { ...typography.bodySmall, color: colors.primary },
  optionalText: typography.bodySmall,
  picker: { paddingBottom: spacing.md, gap: spacing.sm },
  pickerTitle: { ...typography.subheading, textAlign: "center" },
  pickerActions: { flexDirection: "row", gap: spacing.sm },
  pickerButton: { flex: 1 },
});
