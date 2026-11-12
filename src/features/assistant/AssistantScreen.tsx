import { useEffect, useRef, useState, useCallback } from 'react';
import { ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSQLiteContext } from 'expo-sqlite';
import { router, useFocusEffect } from 'expo-router';
import { useTasks } from '@/features/tasks/TaskContext';
import { listTasks } from '@/features/tasks/task-repository';
import { duplicateRequiringConfirmation } from './duplicate-detection';
import { executeConfirmedAction } from './action-executor';
import { parseStructuredIntention } from './intent-parser';
import { intentProposal } from './intent-model';
import { resolveReminderIntent } from './pending-intent';
import { resolveTaskDraft, TaskDraft } from './task-draft';
import { handleAssistantMessage } from './assistant-flow';
import { getTaskDraft, saveTaskDraft } from './conversation-repository';
import { savePendingIntent, getPendingIntent } from './conversation-repository';
import { requestAssistant } from './assistant-client';
import { AssistantAction } from './assistant-schema';
import { addMessage, clearConversations, getConversation, Message, setMessageStatus, claimMessage } from './conversation-repository';
import { Button, Card } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';
const prompts = ['Remind me to pay my electricity bill tomorrow at 3 PM.', 'What tasks do I have today?', 'Show my overdue tasks.', 'What should I focus on today?'];
export default function AssistantScreen() {
  const db = useSQLiteContext();
  const { tasks, reminders, saveTask, changeStatus, removeTask, snooze } = useTasks();
  const [conversationId, setConversationId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pendingIntent, setPendingIntent] = useState<TaskDraft | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => { const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardVisible(true)); const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardVisible(false)); return () => { show.remove(); hide.remove(); request.current?.abort(); }; }, []);
  useEffect(() => { void getConversation(db).then(async (c) => { setConversationId(c.id); setMessages(c.messages); setPendingIntent(await getTaskDraft(db, c.id)); }); }, [db]);
  useFocusEffect(useCallback(() => { if (conversationId) void getConversation(db, conversationId).then((c) => setMessages(c.messages)); }, [db, conversationId]));
  async function send(text = input, isRetry = false) {
    if (!text.trim() || loading || !conversationId) return;
    setError('');
    const resolution = handleAssistantMessage(text, pendingIntent, tasks, reminders);
    if (resolution) {
      if (!isRetry) await addMessage(db, conversationId, { role: 'user', content: text.trim(), status: 'complete' });
      const action = resolution.response.type === 'proposal' ? resolution.response.action : undefined;
      const messageId = await addMessage(db, conversationId, { role: 'assistant', content: resolution.response.message, status: action ? 'pending' : 'complete', action });
      if (action) await db.runAsync('UPDATE messages SET proposal_id = ? WHERE id = ?', `p-${Date.now()}-${messageId}`, messageId);
      await saveTaskDraft(db, conversationId, resolution.draft); setPendingIntent(resolution.draft);
      setMessages((await getConversation(db, conversationId)).messages); setInput(''); return;
    }
    setLoading(true); setInput('');
    const controller = new AbortController(); request.current = controller;
    if (!isRetry) await addMessage(db, conversationId, { role: 'user', content: text.trim(), status: 'complete' });
    try {
      const response = await requestAssistant(text.trim(), tasks, reminders, messages, controller.signal);
      const action = response.type === 'proposal' ? response.action : undefined;
      await addMessage(db, conversationId, { role: 'assistant', content: response.message, status: action ? 'pending' : 'complete', action });
      setMessages((await getConversation(db, conversationId)).messages);
    } catch (err) { setError(err instanceof Error ? err.message : 'The assistant is unavailable. Please retry.'); }
    finally { setLoading(false); request.current = null; }
  }
  async function confirm(message: Message) {
    const action = message.action;
    if (!action || message.status !== 'pending') return;
    if (action.type !== 'create_task' && !tasks.some((task) => task.id === action.taskId)) { Alert.alert('Task not found', 'This task changed since the proposal. No changes were made.'); return; }
    await persistConfirmed(message);
  }
  async function persistConfirmed(message: Message, allowDuplicate = false) {
    const action = message.action;
    if (!action) return;
    if (action.type === 'create_task' && !action.linkedTaskId) {
      const duplicate = duplicateRequiringConfirmation(await listTasks(db), action.task, allowDuplicate);
      if (duplicate && !allowDuplicate) {
        const date = duplicate.task.dueAt ? new Date(duplicate.task.dueAt).toLocaleString() : 'no deadline';
        Alert.alert(duplicate.kind === 'strong' ? 'This task may already exist' : 'A similar task exists on this date', `Existing: “${duplicate.task.title}” — ${date}.`, [
          { text: 'Review / update existing', onPress: () => router.push(`/tasks/${duplicate.task.id}`) },
          { text: 'Create separate task anyway', onPress: () => void persistConfirmed(message, true) },
          { text: 'Cancel', style: 'cancel' },
        ]);
        return;
      }
    }
    await saveTaskDraft(db, conversationId, null); setPendingIntent(null);
    const outcome = await executeConfirmedAction(action, { tasks, saveTask, changeStatus, removeTask, snooze, claim: () => claimMessage(db, message.id) });
      if (message.taskId) await db.runAsync('UPDATE messages SET task_id = ? WHERE id = ?', message.taskId, message.id);
      if (outcome.reminderScheduled === false) await addMessage(db, conversationId, { role: 'assistant', content: 'Task saved, but its notification could not be scheduled. Open the task to review permission or scheduling status. The task was not duplicated.', status: 'complete' });
      if (outcome.taskId) await db.runAsync('UPDATE messages SET task_id = ? WHERE id = ?', outcome.taskId, message.id);
      setMessages((await getConversation(db, conversationId)).messages);
  }
  function edit(message: Message) {
    const action = message.action;
    if (!action) return;
    if (message.taskId) { router.push(`/tasks/${message.taskId}`); return; }
    if (action.type === 'create_task') router.push({ pathname: '/tasks/new', params: { task: JSON.stringify(action.task), reminder: action.reminder ? JSON.stringify(action.reminder) : '', proposalId: message.proposalId ?? String(message.id), linkedTaskId: message.taskId ?? '' } });
    else router.push(`/tasks/${action.taskId}`);
  }

  return <SafeAreaView style={styles.safeArea}><KeyboardAvoidingView style={styles.safeArea} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={80}>
    <View style={styles.header}><View><Text style={typography.label}>YOUR PERSONAL COPILOT</Text><Text style={typography.title}>Assistant</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Start new conversation" onPress={() => Alert.alert('Start a new conversation?', 'This clears the locally stored conversation from this device.', [{ text: 'Cancel', style: 'cancel' }, { text: 'New conversation', onPress: () => void clearConversations(db).then(() => getConversation(db)).then((next) => { setConversationId(next.id); setMessages([]); }) }])}><Ionicons name="create-outline" size={25} color={colors.primary} /></Pressable></View>
    {pendingIntent ? <Card style={styles.pending}><Text style={typography.bodySmall}>Finishing reminder: {pendingIntent.title ?? 'Choose a task'}</Text><Pressable accessibilityRole="button" onPress={() => { void savePendingIntent(db, conversationId, null); setPendingIntent(null); }}><Text style={styles.dismissText}>Cancel pending reminder</Text></Pressable></Card> : null}
    <ScrollView ref={scroll} contentContainerStyle={styles.messages} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
      {!messages.length ? <><Card muted style={styles.intro}><Ionicons name="sparkles" size={26} color={colors.primary} /><Text style={typography.subheading}>How can I help?</Text><Text style={typography.bodySmall}>Ask about your tasks or describe a change. You’ll review every action before it happens.</Text></Card>{prompts.map((prompt) => <Pressable key={prompt} onPress={() => setInput(prompt)} style={styles.prompt}><Text style={styles.promptText}>{prompt}</Text></Pressable>)}</> : null}
      {messages.map((message) => <View key={message.id} style={[styles.bubble, message.role === 'user' ? styles.user : styles.assistant]}>
        <Text style={[styles.messageText, message.role === 'user' && styles.userText]}>{message.content}</Text>
        {message.action && message.status === 'pending' ? <View style={styles.actions}><Button label="Confirm" onPress={() => void confirm(message)} /><Button label="Edit" variant="secondary" onPress={() => edit(message)} /><Button label="Cancel" variant="secondary" onPress={() => { void setMessageStatus(db, message.id, 'cancelled').then(() => savePendingIntent(db, conversationId, null)).then(() => getConversation(db, conversationId)).then((next) => { setPendingIntent(null); setMessages(next.messages); }); }} /></View> : null}
        {message.status === 'executed' ? <Text style={styles.status}>✓ Task created</Text> : null}{message.status === 'cancelled' ? <Text style={styles.status}>Cancelled — no changes made</Text> : null}
      </View>)}
      {loading ? <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={typography.bodySmall}>Thinking carefully…</Text></View> : null}
      {error ? <Card style={styles.error}><Text style={styles.errorText}>{error}</Text><Button label="Retry" variant="secondary" onPress={() => void send(messages.filter((item) => item.role === 'user').at(-1)?.content ?? '')} /></Card> : null}
    </ScrollView>
    <View style={styles.composerTools}>{keyboardVisible ? <Pressable accessibilityRole="button" accessibilityLabel="Dismiss keyboard" onPress={() => Keyboard.dismiss()} style={styles.dismiss}><Ionicons name="chevron-down" size={18} color={colors.primary} /><Text style={styles.dismissText}>Dismiss keyboard</Text></Pressable> : null}{loading ? <Pressable accessibilityRole="button" accessibilityLabel="Cancel AI request" onPress={() => request.current?.abort()}><Text style={styles.dismissText}>Cancel request</Text></Pressable> : null}</View>
    <View style={styles.inputRow}><TextInput value={input} onChangeText={setInput} placeholder="Ask about your tasks…" placeholderTextColor={colors.textTertiary} multiline style={styles.input} maxLength={4000} /><Pressable accessibilityRole="button" accessibilityLabel="Send message" disabled={!input.trim() || loading} onPress={() => void send()} style={[styles.send, (!input.trim() || loading) && styles.disabled]}><Ionicons name="arrow-up" size={22} color={colors.white} /></Pressable></View>
    <Text style={styles.privacy}>AI requires your local gateway and connectivity. Relevant tasks are shared with its configured provider; provider keys are never stored in the app.</Text>
  </KeyboardAvoidingView></SafeAreaView>;
}
const styles = StyleSheet.create({
  composerTools: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.lg }, dismiss: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }, dismissText: { ...typography.bodySmall, color: colors.primary, fontWeight: '600' },
  pending: { marginHorizontal: spacing.xl, marginBottom: spacing.sm, gap: spacing.sm },
  safeArea: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: spacing.xl, paddingBottom: spacing.md },
  messages: { padding: spacing.xl, gap: spacing.md, flexGrow: 1 }, intro: { alignItems: 'center', gap: spacing.sm, padding: spacing.xl },
  prompt: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border }, promptText: { ...typography.bodySmall, color: colors.primary },
  bubble: { borderRadius: radii.md, padding: spacing.md, maxWidth: '90%', gap: spacing.sm }, user: { alignSelf: 'flex-end', backgroundColor: colors.primary }, assistant: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  messageText: { ...typography.body, fontSize: 15 }, userText: { color: colors.white }, actions: { gap: spacing.sm, minWidth: 210 }, status: { ...typography.caption, color: colors.primary },
  loading: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }, error: { gap: spacing.sm }, errorText: { ...typography.bodySmall, color: colors.accent },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm }, input: { flex: 1, maxHeight: 110, ...typography.body, backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  send: { width: 46, height: 46, borderRadius: radii.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }, disabled: { opacity: 0.4 }, privacy: { ...typography.caption, textAlign: 'center', padding: spacing.sm, paddingBottom: spacing.md },
});
