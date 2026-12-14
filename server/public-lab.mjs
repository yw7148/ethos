import { timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { inferPublicRewrite, readRewriteInput, setModelTiming } from './lab-inference.mjs';

const ollama = 'http://127.0.0.1:11434';
const model = 'qwen3:4b-instruct-2507-q4_K_M';
const hexKey = /^[0-9a-f]{64}$/u;
const retryMessage = 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.';
const windowMs = 60_000;

function reply(res, status, body = { error: retryMessage }, headers = {}) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

function createLimit(now) {
  let count = 0, until = 0, expiry;
  const byClient = new Map();
  function clear() {
    count = 0;
    until = 0;
    byClient.clear();
  }
  return {
    check(client) {
      const time = now();
      if (time >= until) {
        clearTimeout(expiry);
        clear();
        until = time + windowMs;
        expiry = setTimeout(clear, windowMs);
        expiry.unref();
      }
      const clientCount = byClient.get(client) ?? 0;
      if (count >= 24 || clientCount >= 6) return Math.max(1, Math.ceil((until - time) / 1000));
      count++;
      byClient.set(client, clientCount + 1);
      return 0;
    },
    close() { clearTimeout(expiry); clear(); },
  };
}

export function createPublicLab(env, {
  now = Date.now, requestModel, inferenceMs = 25_000,
  observe = event => console.info(JSON.stringify(event)),
} = {}) {
  if (!hexKey.test(env.ETHOS_SERVICE_TOKEN ?? '')) throw new Error('Invalid ETHOS_SERVICE_TOKEN configuration');
  if (env.ETHOS_OLLAMA_URL !== ollama || (env.ETHOS_OLLAMA_MODEL ?? model) !== model) {
    throw new Error('Invalid dedicated Ollama configuration');
  }
  const token = Buffer.from(env.ETHOS_SERVICE_TOKEN, 'hex');
  const endpoint = new URL('/api/chat', ollama);
  const limit = createLimit(now);
  const close = { Connection: 'close' };
  let generating = false;

  const server = createServer({
    maxHeaderSize: 8192, headersTimeout: 5000, requestTimeout: 8000,
    connectionsCheckingInterval: 500, keepAliveTimeout: 3000,
  }, async (req, res) => {
    if (req.method === 'GET' && req.url === '/healthz') return reply(res, 200, { status: 'ok' });
    if (req.url !== '/api/rewrite') return reply(res, 404, undefined, close);
    if (req.method !== 'POST') return reply(res, 405, undefined, { ...close, Allow: 'POST' });

    const bearer = req.headers.authorization?.match(/^Bearer ([0-9a-f]{64})$/u)?.[1];
    if (!bearer || req.headersDistinct.authorization.length !== 1 || !timingSafeEqual(token, Buffer.from(bearer, 'hex'))) {
      return reply(res, 401, undefined, close);
    }
    const client = req.headers['x-ethos-client'];
    if (typeof client !== 'string' || !hexKey.test(client)) return reply(res, 400, undefined, close);
    const retry = limit.check(client);
    if (retry) return reply(res, 429, undefined, { ...close, 'Retry-After': String(retry) });
    if (req.headers['content-type'] !== 'application/json') return reply(res, 415, undefined, close);
    if (generating) return reply(res, 503, undefined, { ...close, 'Retry-After': '2' });

    const timer = setTimeout(() => reply(res, 408, undefined, close), 3000);
    let parsed;
    try {
      parsed = await readRewriteInput(req);
    } catch {
      return reply(res, 400, undefined, close);
    } finally {
      clearTimeout(timer);
    }
    if (res.destroyed || res.writableEnded) return;
    if (!parsed.input) return reply(res, parsed.status, undefined, close);
    if (generating) return reply(res, 503, undefined, { 'Retry-After': '2' });

    generating = true;
    const disconnected = new AbortController();
    res.once('close', () => { if (!res.writableFinished) disconnected.abort(); });
    const deadline = AbortSignal.timeout(inferenceMs);
    const signal = AbortSignal.any([disconnected.signal, deadline]);
    const started = performance.now();
    let result, outcome = 'unavailable';
    try {
      result = await inferPublicRewrite(endpoint, model, parsed.input, signal, requestModel);
      signal.throwIfAborted();
      setModelTiming(res, result.timings);
      if (result.keyword) {
        outcome = 'success';
        return reply(res, 200, { keyword: result.keyword, source: 'qwen' });
      }
      if (result.keyword === null) {
        outcome = 'invalid_keyword';
        return reply(res, 422);
      }
      return reply(res, 503);
    } catch {
      if (disconnected.signal.aborted) {
        outcome = 'cancelled';
        return;
      }
      if (deadline.aborted) {
        outcome = 'timeout';
        return reply(res, 504);
      }
      return reply(res, 503);
    } finally {
      generating = false;
      observe({
        event: 'ethos_model_request', outcome, durationMs: Math.round(performance.now() - started),
        upstreamStatus: result?.upstreamStatus, stagesMs: result?.timings,
      });
    }
  });
  server.maxConnections = 64;
  server.on('close', () => limit.close());
  server.on('clientError', (error, socket) => {
    if (!socket.writable) return socket.destroy();
    const status = error.code === 'ERR_HTTP_REQUEST_TIMEOUT' ? '408 Request Timeout' : '400 Bad Request';
    socket.end(`HTTP/1.1 ${status}\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  });
  return server;
}
