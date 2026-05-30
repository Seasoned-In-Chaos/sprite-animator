const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

export function createSSEConnection(url) {
  return new EventSource(url);
}

export function connectToSSE(path, handlers = {}) {
  const url = `${API_BASE}${path}`;
  const source = new EventSource(url);

  const cleanup = () => {
    source.close();
  };

  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (handlers.onData) handlers.onData(data);
    } catch (e) {
      console.error('SSE parse error:', e);
    }
  };

  source.addEventListener('progress', (event) => {
    try {
      const data = JSON.parse(event.data);
      if (handlers.onProgress) handlers.onProgress(data);
    } catch (e) {
      console.error('SSE progress parse error:', e);
    }
  });

  source.addEventListener('result', (event) => {
    try {
      const data = JSON.parse(event.data);
      if (handlers.onResult) handlers.onResult(data);
    } catch (e) {
      console.error('SSE result parse error:', e);
    }
  });

  source.addEventListener('warning', (event) => {
    try {
      const data = JSON.parse(event.data);
      if (handlers.onWarning) handlers.onWarning(data);
    } catch (e) {
      console.error('SSE warning parse error:', e);
    }
  });

  source.addEventListener('complete', (event) => {
    try {
      const data = JSON.parse(event.data);
      if (handlers.onComplete) handlers.onComplete(data);
    } catch (e) {
      console.error('SSE complete parse error:', e);
    }
    source.close();
  });

  source.onerror = () => {
    if (handlers.onError) handlers.onError('SSE connection error');
    source.close();
  };

  return { cleanup, source };
}

export async function fetchSSE(path, file, handlers = {}) {
  const url = `${API_BASE}${path}`;
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(url, { method: 'POST', body: formData });

  if (!response.ok) {
    throw new Error(`SSE request failed: ${response.status}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    let currentEvent = '';
    for (const line of lines) {
      if (line.startsWith('event: ')) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith('data: ')) {
        try {
          const data = JSON.parse(line.slice(6));
          if (currentEvent === 'progress' && handlers.onProgress) {
            handlers.onProgress(data);
          } else if (currentEvent === 'result' && handlers.onResult) {
            handlers.onResult(data);
          } else if (currentEvent === 'warning' && handlers.onWarning) {
            handlers.onWarning(data);
          } else if (currentEvent === 'complete' && handlers.onComplete) {
            handlers.onComplete(data);
          } else if (handlers.onData) {
            handlers.onData({ event: currentEvent, ...data });
          }
        } catch (e) {
          // skip malformed data
        }
      }
    }
  }
}
