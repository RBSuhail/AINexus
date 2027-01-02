import { ActionIcon, Menu, useMantineColorScheme } from '@mantine/core';
import IconCheck from '@tabler/icons-react/icons/IconCheck';
import IconDeviceDesktop from '@tabler/icons-react/icons/IconDeviceDesktop';
import IconMoon from '@tabler/icons-react/icons/IconMoon';
import IconSun from '@tabler/icons-react/icons/IconSun';

const modes = [
  { value: 'light', label: 'Light', icon: IconSun },
  { value: 'dark', label: 'Dark', icon: IconMoon },
  { value: 'auto', label: 'System', icon: IconDeviceDesktop },
];

export default function Appearance() {
  const { colorScheme } = useMantineColorScheme();
  const { icon: Current, label } = modes.find((mode) => mode.value === colorScheme);

  return (
    <Menu position="bottom-end" width={184} shadow="md">
      <Menu.Target>
        <ActionIcon variant="default" size={40} title="Appearance" aria-label={`Appearance, ${label}`}>
          <Current size={19} stroke={1.7} aria-hidden />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Appearance</Menu.Label>
        <AppearanceOptions />
      </Menu.Dropdown>
    </Menu>
  );
}

export function AppearanceOptions() {
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  return modes.map(({ value, label, icon: Icon }) => (
    <Menu.Item key={value} leftSection={<Icon size={17} aria-hidden />}
      aria-current={value === colorScheme ? 'true' : undefined}
      rightSection={value === colorScheme && <IconCheck size={16} aria-hidden />}
      onClick={() => setColorScheme(value)}>
      {label}
    </Menu.Item>
  ));
}
