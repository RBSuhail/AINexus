export const MOCK_MODEL = 'nexus-mock';

async function ensureSuccess(response) {
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || 'The gateway could not complete the request.');
  }
  return response;
}

export async function listGatewayModels({ key, signal }) {
  const response = await fetch('/v1/models', {
    credentials: 'omit',
    headers: { Authorization: `Bearer ${key}` },
    signal,
  });
  const data = await (await ensureSuccess(response)).json();
  return data.data.map((model) => model.id);
}

export function chatPayload({ prompt, messages, model = MOCK_MODEL, maxTokens }) {
  return {
    model,
    messages: messages ?? [{ role: 'user', content: prompt }],
    stream: true,
    stream_options: { include_usage: true },
    ...(maxTokens ? { max_completion_tokens: maxTokens } : {}),
  };
}

export function exportChatCode(options, origin) {
  const body = JSON.stringify(JSON.stringify(chatPayload(options), null, 2));
  return [
    `const response = await fetch(${JSON.stringify(origin + '/v1/chat/completions')}, {`,
    '  method: "POST",',
    '  headers: { Authorization: "Bearer " + process.env.NEXUS_API_KEY, "Content-Type": "application/json" },',
    `  body: ${body},`,
    '});',
    'if (!response.ok) throw new Error("Gateway request failed: " + response.status);',
    'for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) process.stdout.write(chunk);',
  ].join('\n');
}

export async function* streamChat({ key, signal, onCacheStatus, onUsage, onModel, onMetadata, ...options }) {
  const response = await fetch('/v1/chat/completions', {
    method: 'POST',
    credentials: 'omit',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload(options)),
    signal,
  });

  await ensureSuccess(response);
  onCacheStatus?.(response.headers.get('X-Nexus-Cache'));
  if (!response.body) throw new Error('The gateway did not return a stream.');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error('The gateway stream ended early.');
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return;
        const chunk = JSON.parse(data);
        if (chunk.error) throw new Error(chunk.error.message || 'The provider stream failed.');
        if (chunk.usage) onUsage?.(chunk.usage);
        if (chunk.model) onModel?.(chunk.model);
        onMetadata?.({ id: chunk.id, model: chunk.model, finishReason: chunk.choices?.[0]?.finish_reason });
        const text = chunk.choices?.[0]?.delta?.content;
        if (text) yield text;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
