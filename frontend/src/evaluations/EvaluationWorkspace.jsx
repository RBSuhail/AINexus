import { Tabs } from '@mantine/core';
import IconListDetails from '@tabler/icons-react/icons/IconListDetails';
import IconPlayerPlay from '@tabler/icons-react/icons/IconPlayerPlay';
import styles from './Evaluations.module.css';
import EvaluationDatasets from './EvaluationDatasets.jsx';
import EvaluationRuns from './EvaluationRuns.jsx';

export default function EvaluationWorkspace({ path, ...props }) {
  return (
    <Tabs defaultValue={props.initialPrompt?.promptId ? 'runs' : 'datasets'} keepMounted={false} classNames={{ list: styles.tabs, tab: styles.tab }}>
      <Tabs.List mb="lg" aria-label="Evaluation sections">
        <Tabs.Tab value="datasets" leftSection={<IconListDetails size={17} aria-hidden />}>Datasets</Tabs.Tab>
        <Tabs.Tab value="runs" leftSection={<IconPlayerPlay size={17} aria-hidden />}>Runs</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="datasets"><EvaluationDatasets {...props} path={`${path}/evaluation-datasets`} /></Tabs.Panel>
      <Tabs.Panel value="runs"><EvaluationRuns {...props} path={path} /></Tabs.Panel>
    </Tabs>
  );
}
