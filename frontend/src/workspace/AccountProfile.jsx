import { useEffect, useState } from 'react';
import { Avatar, Menu, Text, UnstyledButton } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import IconLogout from '@tabler/icons-react/icons/IconLogout';
import IconKey from '@tabler/icons-react/icons/IconKey';
import IconUser from '@tabler/icons-react/icons/IconUser';
import { errorMessage, SessionExpired } from '../session.js';

import { AppearanceOptions } from './Appearance.jsx';
import { OrganizationOptions } from './OrganizationSwitcher.jsx';
import styles from './Workspace.module.css';

export default function AccountProfile({ userId, request, onSignOut, switcher, platformAdmin, openKeys, logout, signingOut }) {
  const [opened, setOpened] = useState(false);
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['account-profile', userId],
    queryFn: ({ signal }) => request({ url: '/auth/me', signal }),
    enabled: opened,
    retry: false,
  });

  useEffect(() => {
    if (error instanceof SessionExpired) onSignOut();
  }, [error, onSignOut]);

  return (
    <Menu opened={opened} onChange={setOpened} position="bottom-end" width={280}
      shadow="md" transitionProps={{ duration: 0 }} returnFocus>
      <Menu.Target>
        <UnstyledButton className={styles.accountButton} aria-label="Account menu" title="Account menu">
          <Avatar color="nexus" size={34} radius="xl" aria-hidden>
            {data?.email ? data.email.charAt(0).toUpperCase() : <IconUser size={17} />}
          </Avatar>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown className={styles.menuDropdown}>
        <Menu.Label>Account</Menu.Label>
        {data && <Text size="sm" fw={600} className={styles.accountDetail}>{data.email}</Text>}
        {isPending && !error && <Text size="sm" role="status" className={styles.accountDetail}>Loading account…</Text>}
        {error && !(error instanceof SessionExpired) && (
          <>
            <Text size="sm" role="alert" className={styles.accountDetail}>
              {errorMessage(error, 'Could not load your account.')}
            </Text>
            <Menu.Item closeMenuOnClick={false} disabled={isFetching} onClick={() => refetch()}>Retry</Menu.Item>
          </>
        )}
        {platformAdmin && <Text size="xs" c="dimmed" className={styles.accountDetail}>Platform admin</Text>}
        {switcher?.organization && (
          <Text size="xs" c="dimmed" className={styles.accountDetail}>
            {switcher.organization.name} · {switcher.organization.role}
          </Text>
        )}
        {switcher && (
          <>
            <Menu.Divider />
            <OrganizationOptions {...switcher} />
          </>
        )}
        <Menu.Divider />
        <Menu.Label>Appearance</Menu.Label>
        <AppearanceOptions />
        <Menu.Divider />
        <Menu.Label>Security</Menu.Label>
        {openKeys && <Menu.Item leftSection={<IconKey size={16} aria-hidden />} onClick={openKeys}>Project API keys</Menu.Item>}
        <Menu.Item leftSection={<IconLogout size={16} aria-hidden />} disabled={signingOut}
          closeMenuOnClick={false} onClick={logout}>{signingOut ? 'Signing out…' : 'Sign out'}</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
