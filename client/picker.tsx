import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

export interface PickerOption {
  /** null is the "same as the main chat" choice. */
  value: string | null;
  label: string;
  description?: string;
}

interface PickerProps {
  theme: PluginAgentPanelProps["theme"];
  /** What is being picked: "Model". Names the pill and titles the list. */
  title: string;
  icon: string;
  /** The pill's text: the value in effect, whether picked or inherited. */
  current: string;
  selected: string | null;
  options: readonly PickerOption[];
  onSelect(value: string | null): void;
}

/** A pill that opens a list of choices in a modal. */
export function Picker({ theme, title, icon, current, selected, options, onSelect }: PickerProps) {
  const [open, setOpen] = useState(false);
  const { colors } = theme;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${current}`}
        onPress={() => setOpen(true)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          flexShrink: 1,
          paddingHorizontal: 8,
          paddingVertical: 4,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface1,
        }}
      >
        <Icon name={icon} size={12} color={colors.foregroundMuted} />
        <Text
          numberOfLines={1}
          style={{ flexShrink: 1, color: colors.foregroundMuted, fontSize: 12 }}
        >
          {current}
        </Text>
        <Icon name="ChevronDown" size={12} color={colors.foregroundMuted} />
      </Pressable>
      <Modal title={title} open={open} onOpenChange={setOpen}>
        <Modal.Content contentContainerStyle={{ padding: 8, gap: 2 }}>
          {options.map((option) => {
            const active = option.value === selected;
            return (
              <Pressable
                key={option.value ?? "\u0000inherit"}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setOpen(false);
                  if (!active) onSelect(option.value);
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 8,
                  backgroundColor: active ? colors.surface2 : "transparent",
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ color: colors.foreground, fontSize: 14 }}>{option.label}</Text>
                  {option.description ? (
                    <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
                      {option.description}
                    </Text>
                  ) : null}
                </View>
                {active ? <Icon name="Check" size={16} color={colors.accent} /> : null}
              </Pressable>
            );
          })}
        </Modal.Content>
      </Modal>
    </>
  );
}
