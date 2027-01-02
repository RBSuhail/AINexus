import { useState } from 'react';
import { Button, Group, Pagination, Stack, Table, Text } from '@mantine/core';

export default function DataTable({ label, columns, rows, empty = 'No records found.', pageSize = 10, pagination }) {
  const [page, setPage] = useState(1);
  const count = pagination?.total ?? rows.length;
  const total = Math.max(1, Math.ceil(count / pageSize));
  const current = pagination?.page ?? Math.min(page, total);
  const shown = pagination ? rows : rows.slice((current - 1) * pageSize, current * pageSize);
  return (
    <Stack gap="sm">
      {shown.length ? <Table.ScrollContainer minWidth={520} type="native">
        <Table aria-label={label} highlightOnHover>
          <Table.Thead><Table.Tr>
            {columns.map(({ title }) => <Table.Th key={title} scope="col">{title}</Table.Th>)}
          </Table.Tr></Table.Thead>
          <Table.Tbody>
            {shown.map((row) => (
              <Table.Tr key={row.id}>{columns.map(({ title, render }) => <Table.Td key={title}>{render(row)}</Table.Td>)}</Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer> : <Text size="sm" c="dimmed" role="status">{empty}</Text>}
      {(total > 1 || current > 1) && <Group justify="space-between">
        <Text size="xs" c="dimmed">{shown.length ? `${(current - 1) * pageSize + 1}–${Math.min(current * pageSize, count)} of ${count}` : `${count} results`}</Text>
        {current > total ? <Button size="xs" variant="default" onClick={() => pagination.onChange(total)}>Go to last page</Button>
          : <Pagination value={current} onChange={pagination?.onChange ?? setPage} total={total} size="sm" siblings={0} />}
      </Group>}
    </Stack>
  );
}
