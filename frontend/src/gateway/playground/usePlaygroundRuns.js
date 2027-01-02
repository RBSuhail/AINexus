import { useEffect, useRef, useState } from 'react';
import { streamChat } from '../chat.js';

export default function usePlaygroundRuns() {
  const [runs, setRuns] = useState([]);
  const controllers = useRef([]);
  const lastRequest = useRef(null);
  const busy = runs.some(({ status }) => status === 'streaming');

  useEffect(() => () => {
    controllers.current.forEach((controller) => controller.abort());
    controllers.current = [];
  }, []);

  function stop() {
    controllers.current.forEach((controller) => controller.abort());
  }

  function reset() {
    lastRequest.current = null;
    setRuns([]);
  }

  function execute(key, options) {
    if (controllers.current.length) return;
    lastRequest.current = options;
    const pending = options.models.map((model) => ({ model, status: 'streaming', text: '' }));
    const batch = pending.map(() => new AbortController());
    controllers.current = batch;
    setRuns(pending);

    function update(index, patch) {
      if (controllers.current !== batch) return;
      setRuns((current) => current.map((run, i) => i === index
        ? { ...run, ...(typeof patch === 'function' ? patch(run) : patch) } : run));
    }

    const tasks = pending.map(async ({ model }, index) => {
      const { signal } = batch[index];
      const started = performance.now();
      let status = 'completed';
      try {
        for await (const text of streamChat({
          key, model, messages: options.messages, maxTokens: options.maxTokens, signal,
          onCacheStatus: (cache) => update(index, { cache }),
          onUsage: (usage) => update(index, { usage }),
          onMetadata: ({ id, model: resolvedModel, finishReason }) => update(index, (run) => ({
            id: id ?? run.id, resolvedModel: resolvedModel ?? run.resolvedModel,
            finishReason: finishReason ?? run.finishReason,
          })),
        })) {
          if (!signal.aborted) update(index, (run) => ({ text: run.text + text }));
        }
      } catch (error) {
        status = 'failed';
        if (!signal.aborted) update(index, { error: error.message || 'The gateway request failed.' });
      } finally {
        update(index, { status: signal.aborted ? 'stopped' : status, latency: Math.round(performance.now() - started) });
      }
    });
    void Promise.all(tasks).then(() => {
      if (controllers.current === batch) controllers.current = [];
    });
  }

  return {
    runs, busy, stop, reset, execute, canRegenerate: Boolean(lastRequest.current),
    regenerate: (key) => { if (lastRequest.current) execute(key, lastRequest.current); },
  };
}
