import { useState } from 'react';
import { Group, Pagination, Stack, Table, Text } from '@mantine/core';

export default function DataTable({ label, columns, rows, empty = 'No records found.', pageSize = 10 }) {
  const [page, setPage] = useState(1);
  const total = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, total);
  if (!rows.length) return <Text size="sm" c="dimmed" role="status">{empty}</Text>;
  return (
    <Stack gap="sm">
      <Table.ScrollContainer minWidth={520} type="native">
        <Table aria-label={label} highlightOnHover>
          <Table.Thead><Table.Tr>
            {columns.map(({ title }) => <Table.Th key={title} scope="col">{title}</Table.Th>)}
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {rows.slice((current - 1) * pageSize, current * pageSize).map((row) => (
              <Table.Tr key={row.id}>{columns.map(({ title, render }) => <Table.Td key={title}>{render(row)}</Table.Td>)}</Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {total > 1 && <Group justify="space-between">
        <Text size="xs" c="dimmed">{(current - 1) * pageSize + 1}–{Math.min(current * pageSize, rows.length)} of {rows.length}</Text>
        <Pagination value={current} onChange={setPage} total={total} size="sm" siblings={0} />
      </Group>}
    </Stack>
  );
}
