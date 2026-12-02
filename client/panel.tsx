import {
  type PluginAgentPanelProps,
  useAgent,
  useRpc,
  useSubscription,
} from "@getpaseo/plugin/client";
import { Icon, Markdown, ScrollView, TextInput, copyText, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  type NativeSyntheticEvent,
  Pressable,
  type ScrollView as NativeScrollView,
  Text,
  type TextInputKeyPressEventData,
  View,
} from "react-native";
import { type BtwQuestion, MAX_QUESTION_CHARS, btwAsk, btwClear, btwWatch } from "../shared/contracts";

function elapsed(question: BtwQuestion): string | null {
  if (question.finishedAt === null) return null;
  return `${((question.finishedAt - question.startedAt) / 1000).toFixed(1)}s`;
}

export function BtwPanel({ theme, layout, params }: PluginAgentPanelProps) {
  const agentId = params.agentId;
  const agentTitle = useAgent(agentId, (agent) => agent.title);
  const ask = useRpc(btwAsk);
  const clear = useRpc(btwClear);
  const toast = useToast();
  const [questions, setQuestions] = useState<BtwQuestion[]>([]);
  const [draft, setDraft] = useState("");
  const scroll = useRef<NativeScrollView>(null);

  const watchInput = useMemo(() => ({ agentId }), [agentId]);
  const subscription = useSubscription(btwWatch, watchInput, (event) => {
    setQuestions(event.questions);
  });

  const busy = questions.some((question) => question.status === "running");

  const submit = useCallback(() => {
    const question = draft.trim();
    if (!question) return;
    setDraft("");
    ask({ agentId, question }).catch((error: unknown) => {
      setDraft(question);
      toast.error(error instanceof Error ? error.message : String(error));
    });
  }, [agentId, ask, draft, toast]);

  const onKeyPress = useCallback(
    (event: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
      // Enter sends and Shift+Enter breaks the line where a hardware keyboard reports modifiers (web)
      const native = event.nativeEvent as TextInputKeyPressEventData & { shiftKey?: boolean };
      if (layout.platform === "web" && native.key === "Enter" && !native.shiftKey) {
        event.preventDefault();
        submit();
      }
    },
    [layout.platform, submit],
  );

  const onClear = useCallback(() => {
    clear({ agentId }).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : String(error));
    });
  }, [agentId, clear, toast]);

  const onCopy = useCallback(
    (text: string) => {
      copyText(text).then(
        () => toast.show("Answer copied"),
        () => toast.error("Could not copy the answer"),
      );
    },
    [toast],
  );

  const { colors } = theme;
  const pad = layout.compact ? 12 : 16;
  const styles = useMemo(
    () => ({
      root: { flex: 1, backgroundColor: colors.surface0 },
      header: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: pad,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      },
      headerText: { flex: 1, color: colors.foregroundMuted, fontSize: 12 },
      headerButton: { flexDirection: "row" as const, alignItems: "center" as const, gap: 4, padding: 4 },
      muted: { color: colors.foregroundMuted, fontSize: 12 },
      list: { padding: pad, gap: 16 },
      empty: { padding: pad * 2, gap: 8, alignItems: "center" as const },
      emptyTitle: { color: colors.foreground, fontSize: 15, fontWeight: "600" as const },
      emptyText: { color: colors.foregroundMuted, fontSize: 13, textAlign: "center" as const },
      question: {
        alignSelf: "flex-end" as const,
        maxWidth: "90%" as const,
        backgroundColor: colors.surface2,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 8,
      },
      questionText: { color: colors.foreground, fontSize: 14 },
      meta: { flexDirection: "row" as const, alignItems: "center" as const, gap: 10, marginTop: 4 },
      error: { color: colors.statusDanger, fontSize: 13 },
      composer: {
        flexDirection: "row" as const,
        alignItems: "flex-end" as const,
        gap: 8,
        padding: pad,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      },
      input: {
        flex: 1,
        minHeight: 38,
        maxHeight: 140,
        color: colors.foreground,
        backgroundColor: colors.surface1,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        fontSize: 14,
      },
      send: {
        height: 38,
        paddingHorizontal: 14,
        borderRadius: 8,
        alignItems: "center" as const,
        justifyContent: "center" as const,
        backgroundColor: colors.accent,
      },
      sendText: { color: colors.accentForeground, fontSize: 14, fontWeight: "600" as const },
    }),
    [colors, pad],
  );

  const canSend = draft.trim().length > 0;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.headerText} numberOfLines={1}>
          {subscription.status === "error"
            ? `Disconnected: ${subscription.error.message}`
            : `Side questions about ${agentTitle ?? "this agent"} · not added to its conversation`}
        </Text>
        {questions.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear side questions"
            onPress={onClear}
            style={styles.headerButton}
          >
            <Icon name="Trash2" size={14} color={colors.foregroundMuted} />
            <Text style={styles.muted}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {questions.length === 0 ? (
          <View style={styles.empty}>
            <Icon name="MessageCircleQuestion" size={28} color={colors.foregroundMuted} />
            <Text style={styles.emptyTitle}>Ask a side question</Text>
            <Text style={styles.emptyText}>
              Type /btw followed by a question in the composer, or ask below. The answer uses this
              agent's conversation as context and never interrupts or changes it.
            </Text>
          </View>
        ) : (
          questions.map((question) => (
            <View key={question.id}>
              <View style={styles.question}>
                <Text style={styles.questionText} selectable>
                  {question.question}
                </Text>
              </View>
              {question.answer ? <Markdown>{question.answer}</Markdown> : null}
              {question.error ? <Text style={styles.error}>{question.error}</Text> : null}
              <View style={styles.meta}>
                {question.status === "running" ? (
                  <>
                    <ActivityIndicator size="small" color={colors.foregroundMuted} />
                    <Text style={styles.muted}>{question.answer ? "Answering…" : "Thinking…"}</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.muted}>
                      {[
                        question.model,
                        elapsed(question),
                        question.contextTrimmed ? "oldest context trimmed" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                    {question.answer ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Copy answer"
                        onPress={() => onCopy(question.answer)}
                        style={styles.headerButton}
                      >
                        <Icon name="Copy" size={13} color={colors.foregroundMuted} />
                        <Text style={styles.muted}>Copy</Text>
                      </Pressable>
                    ) : null}
                  </>
                )}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <View style={styles.composer}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          onKeyPress={onKeyPress}
          placeholder={busy ? "Ask another (queued after the current answer)" : "Ask a side question"}
          placeholderTextColor={colors.foregroundMuted}
          maxLength={MAX_QUESTION_CHARS}
          multiline
          accessibilityLabel="Side question"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send side question"
          disabled={!canSend}
          onPress={submit}
          style={[styles.send, !canSend ? { opacity: 0.5 } : null]}
        >
          <Text style={styles.sendText}>Ask</Text>
        </Pressable>
      </View>
    </View>
  );
}
