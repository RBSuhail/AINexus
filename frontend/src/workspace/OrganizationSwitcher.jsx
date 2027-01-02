import { Button, Menu } from '@mantine/core';
import IconBuilding from '@tabler/icons-react/icons/IconBuilding';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconChevronDown from '@tabler/icons-react/icons/IconChevronDown';
import IconDoorEnter from '@tabler/icons-react/icons/IconDoorEnter';
import styles from './Workspace.module.css';

export function OrganizationOptions({ organization, organizations, selectOrganization, join }) {
  return (
    <>
      <Menu.Label>Organizations</Menu.Label>
      {organizations.map(({ id, name }) => (
        <Menu.Item key={id} aria-current={id === organization?.id ? 'true' : undefined}
          rightSection={id === organization?.id && <IconCheck size={16} aria-hidden />}
          onClick={() => selectOrganization(id)}>{name}</Menu.Item>
      ))}
      <Menu.Item leftSection={<IconDoorEnter size={16} aria-hidden />} onClick={join}>
        Join an organization
      </Menu.Item>
    </>
  );
}

export default function OrganizationSwitcher(props) {
  return (
    <Menu width={240} position="bottom-start" shadow="md" transitionProps={{ duration: 0 }}>
      <Menu.Target>
        <Button className={styles.switcher} variant="default" fullWidth justify="space-between"
          aria-label="Switch organization" leftSection={<IconBuilding size={16} aria-hidden />}
          rightSection={<IconChevronDown size={15} aria-hidden />}>
          {props.organization?.name ?? 'Select organization'}
        </Button>
      </Menu.Target>
      <Menu.Dropdown className={styles.menuDropdown}><OrganizationOptions {...props} /></Menu.Dropdown>
    </Menu>
  );
}
