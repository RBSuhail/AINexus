import { ActionIcon, Button, Group, Select, Stack, Text, Textarea, Title } from '@mantine/core';
import IconArrowDown from '@tabler/icons-react/icons/IconArrowDown';
import IconArrowUp from '@tabler/icons-react/icons/IconArrowUp';
import IconCopy from '@tabler/icons-react/icons/IconCopy';
import IconTrash from '@tabler/icons-react/icons/IconTrash';
import styles from './Playground.module.css';

const roles = ['system', 'developer', 'user', 'assistant'].map((value) => ({
  value, label: value[0].toUpperCase() + value.slice(1),
}));
const example = 'Explain how a solar panel turns sunlight into electricity in three short bullets.';

export default function Messages({ messages, busy, update, insert, remove, move, onImport, onExecute }) {
  return <section className={styles.panel} aria-labelledby="playground-messages">
    <Group className={styles.panelHeader} justify="space-between">
      <Title order={2} id="playground-messages">Request</Title>
      {onImport && <Button variant="subtle" size="compact-sm" disabled={busy || messages.length >= 64}
        onClick={onImport}>Import published prompt</Button>}
    </Group>
    <Stack className={styles.scroll} gap="sm" onKeyDown={(event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
        event.preventDefault();
        onExecute();
      }
    }}>
      {messages.map((message, index) => <div className={styles.message} key={message.id}>
        <Group className={styles.messageHead} justify="space-between" gap={4}>
          <Select aria-label={`Message ${index + 1} role`} data={roles} value={message.role}
            onChange={(role) => update(message.id, { role })} allowDeselect={false} disabled={busy} w={112} />
          <Group gap={4} wrap="nowrap">
            {[
              ['Move up', IconArrowUp, index === 0, () => move(index, -1)],
              ['Move down', IconArrowDown, index === messages.length - 1, () => move(index, 1)],
              ['Duplicate', IconCopy, messages.length >= 64, () => insert(message, index + 1)],
              ['Delete', IconTrash, messages.length <= 1, () => remove(message.id)],
            ].map(([label, Icon, disabled, action]) => <ActionIcon key={label} variant="subtle" size="lg"
              aria-label={`${label} message ${index + 1}`} title={`${label} message ${index + 1}`}
              disabled={busy || disabled} onClick={action}><Icon size={16} aria-hidden /></ActionIcon>)}
          </Group>
        </Group>
        <Textarea variant="unstyled" aria-label={index === 0 ? 'Prompt' : `Message ${index + 1}`}
          placeholder="Enter message content…" autosize minRows={3} maxRows={12} disabled={busy}
          value={message.content} maxLength={8192}
          onChange={(event) => update(message.id, { content: event.currentTarget.value })} />
        {message.source && <Text size="xs" c="dimmed">{message.source}</Text>}
      </div>)}
      <Group gap="xs">
        <Button variant="default" size="compact-sm" disabled={busy || messages.length >= 64}
          onClick={() => insert({ role: 'user', content: '' })}>Add message</Button>
        {messages.length === 1 && <Button variant="subtle" size="compact-sm" disabled={busy}
          onClick={() => update(messages[0].id, { content: messages[0].content ? '' : example })}>
          {messages[0].content ? 'Clear prompt' : 'Use sample prompt'}
        </Button>}
        {messages.length === 1 && !messages[0].content && <Button variant="subtle" size="compact-sm" disabled={busy}
          onClick={() => update(messages[0].id, {
            content: 'Extract the customer, issue and urgency as JSON. Sam cannot sign in and has a demo in 10 minutes.',
          })}>Extract JSON</Button>}
      </Group>
    </Stack>
  </section>;
}
