import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer, request } from 'node:http';
import { Readable } from 'node:stream';
import { requestModelDirect } from '../server/lab-inference.mjs';
import { test } from 'node:test';
import { createPublicLab } from '../server/public-lab.mjs';

const env = { ETHOS_SERVICE_TOKEN: randomBytes(32).toString('hex'), ETHOS_OLLAMA_URL: 'http://127.0.0.1:11434' };
const rename = { keyword: '공개 선택권', prompt: '공개 선택권 말고 실험실로 바꿔줘' };
const noun = { keyword: rename.keyword, prompt: '자율성' };
const client = 'a'.repeat(64);
const good = {
  'Content-Type': 'application/json', Authorization: `Bearer ${env.ETHOS_SERVICE_TOKEN}`,
  'X-Ethos-Client': client,
};

async function setup(t, options = {}) {
  const events = [];
  const server = createPublicLab(env, { observe: event => events.push(event), ...options });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (input = rename, headers = good, signal) => fetch(base + '/api/rewrite', {
    method: 'POST', headers, body: JSON.stringify(input), signal,
  });
  return { base, events, post };
}

const model = 'qwen3:4b-instruct-2507-q4_K_M';
const modelJSON = keyword => ({
  model, created_at: '2026-01-01T00:00:00Z', done: true, done_reason: 'stop',
  message: { role: 'assistant', content: JSON.stringify({ keyword }), tool_calls: [] },
  load_duration: 8_000_000, eval_duration: 15_000_000, prompt_eval_count: 12,
});
const modelReply = keyword => ({
  status: 200, headers: {}, body: Readable.from([Buffer.from(JSON.stringify(modelJSON(keyword)))]),
  async close() { this.body.destroy(); },
});
const abortable = signal => new Promise((_, reject) => {
  if (signal.aborted) reject(signal.reason);
  else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
});

test('public mode needs both the secret and the configured sidecar and cannot use the local mode', () => {
  for (const configuration of [
    {}, { ...env, ETHOS_SERVICE_TOKEN: 'short' }, { ...env, ETHOS_SERVICE_TOKEN: env.ETHOS_SERVICE_TOKEN + '\n' },
    { ETHOS_SERVICE_TOKEN: env.ETHOS_SERVICE_TOKEN },
    { ...env, ETHOS_OLLAMA_URL: 'http://127.0.0.1:11473' },
    { ...env, ETHOS_OLLAMA_URL: 'http://127.0.0.1:11434/api/chat' },
    { ...env, ETHOS_OLLAMA_URL: 'http://ollama' },
    { ...env, ETHOS_OLLAMA_MODEL: 'qwen3:cloud' },
  ]) assert.throws(() => createPublicLab(configuration), /Invalid/u);
});

test('the public lab admits authenticated bounded input and accepts only a single model reply', async t => {
  const inputs = [];
  const { base, events, post } = await setup(t, {
    requestModel: async (url, options) => {
      assert.equal(url.href, 'http://127.0.0.1:11434/api/chat');
      const payload = JSON.parse(options.body);
      assert.equal(payload.model, model);
      assert.equal(Object.hasOwn(payload, 'keep_alive'), false);
      const input = JSON.parse(payload.messages[1].content);
      inputs.push(input);
      return modelReply(input.prompt === '자율성' ? '자율성' : '실험실');
    },
  });
  for (const [path, expected] of [['/healthz', 200], ['/', 404], ['/mcp', 404], ['/api/chat', 404], ['/api/rewrite', 405]]) {
    const res = await fetch(base + path);
    assert.equal(res.status, expected);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
  }
  const withoutBearer = { ...good, Origin: base, 'X-Forwarded-For': '127.0.0.1' };
  delete withoutBearer.Authorization;
  assert.equal((await post(rename, withoutBearer)).status, 401);
  assert.equal((await post(rename, { ...good, 'X-Ethos-Client': 'invalid' })).status, 400);
  assert.equal((await post({ ...rename, keep_alive: '10m' })).status, 400);
  assert.equal((await post({ ...rename, prompt: '가'.repeat(181) })).status, 400);
  assert.equal((await post({ ...rename, prompt: '가'.repeat(700) })).status, 413);
  assert.equal(inputs.length, 0);
  for (const [input, keyword] of [[rename, '실험실'], [noun, '자율성']]) {
    const res = await post(input);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('Cache-Control'), 'no-store');
    assert.equal(res.headers.get('Server-Timing'), 'load;dur=8.0, generate;dur=15.0');
    assert.deepEqual(await res.json(), { keyword, source: 'qwen' });
  }
  assert.deepEqual(inputs, [rename, noun]);
  assert.equal(events.length, 2);
  for (const event of events) {
    assert.equal(event.outcome, 'success');
    assert.equal(event.upstreamStatus, 200);
    assert.deepEqual(Object.keys(event).sort(), ['durationMs', 'event', 'outcome', 'stagesMs', 'upstreamStatus']);
  }
});

test('public request budgets bound one client and all clients and reset after the window', async t => {
  let time = 0, calls = 0;
  const { post } = await setup(t, { now: () => time, requestModel: async () => { calls++; return modelReply('실험실'); } });
  for (let n = 0; n < 6; n++) assert.equal((await post()).status, 200);
  const perClient = await post();
  assert.equal(perClient.status, 429);
  assert.equal(perClient.headers.get('Retry-After'), '60');
  for (let id = 0; id < 18; id++) {
    assert.equal((await post(rename, { ...good, 'X-Ethos-Client': id.toString(16).padStart(64, '0') })).status, 200);
  }
  const global = await post(rename, { ...good, 'X-Ethos-Client': 'b'.repeat(64) });
  assert.equal(global.status, 429);
  assert.equal(calls, 24);
  time += 60_000;
  assert.equal((await post()).status, 200);
});

test('public inference rejects simultaneous work and reclaims the slot on disconnect', async t => {
  const entered = Promise.withResolvers(), cancelled = Promise.withResolvers(), upstreamClosed = Promise.withResolvers();
  let calls = 0;
  const upstream = createServer(async (req, res) => {
    req.resume();
    if (++calls === 1) {
      res.once('close', () => upstreamClosed.resolve());
      entered.resolve();
      return;
    }
    res.end(JSON.stringify(modelJSON('실험실')));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => new Promise(resolve => { upstream.close(resolve); upstream.closeAllConnections(); }));
  const { post, events } = await setup(t, {
    observe: event => { if (event.outcome === 'cancelled') cancelled.resolve(); events.push(event); },
    requestModel: (_, options) => requestModelDirect(new URL(`http://127.0.0.1:${upstream.address().port}/api/chat`), options),
  });
  const cancellation = new AbortController();
  const first = post(rename, good, cancellation.signal);
  await entered.promise;
  assert.equal((await post()).status, 503);
  assert.equal(calls, 1);
  cancellation.abort();
  await assert.rejects(first, { name: 'AbortError' });
  await Promise.all([cancelled.promise, upstreamClosed.promise]);
  assert.equal((await post()).status, 200);
  assert.equal(calls, 2);
  assert.deepEqual(events.map(event => event.outcome), ['cancelled', 'success']);
});

test('public inference has a deadline and returns no fallback on timeout or unsuitable model results', async t => {
  let calls = 0;
  const { events, post } = await setup(t, {
    inferenceMs: 75,
    requestModel: async (_, { signal }) => {
      calls++;
      if (calls === 1) return abortable(signal);
      if (calls === 2) return modelReply('실험실로');
      if (calls === 3) return { ...modelReply('discarded'), status: 500 };
      return modelReply('실험실');
    },
  });
  for (const status of [504, 422, 503, 200]) {
    const res = await post();
    assert.equal(res.status, status);
    const body = await res.json();
    if (status !== 200) assert.deepEqual(body, { error: 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.' });
    else assert.deepEqual(body, { keyword: '실험실', source: 'qwen' });
  }
  assert.deepEqual(events.map(event => event.outcome), ['timeout', 'invalid_keyword', 'unavailable', 'success']);
});

test('a partial upload cannot keep the public body open or reach the model', { timeout: 6000 }, async t => {
  const { base, events } = await setup(t, { requestModel: async () => assert.fail('unexpected model request') });
  const req = request(base + '/api/rewrite', { method: 'POST', headers: { ...good, 'Content-Length': '200' } });
  req.write('{');
  const [response] = await once(req, 'response');
  response.resume();
  assert.equal(response.statusCode, 408);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(events, []);
});

test('public inference requires the configured complete assistant reply and exact keyword JSON', async t => {
  const envelopes = [
    { ...modelJSON('실험실'), model: 'another-model' },
    { ...modelJSON('실험실'), done: false },
    { ...modelJSON('실험실'), done_reason: 'length' },
    { ...modelJSON('실험실'), message: { ...modelJSON('실험실').message, role: 'user' } },
    { ...modelJSON('실험실'), message: { ...modelJSON('실험실').message, tool_calls: [{}] } },
    { ...modelJSON('실험실'), extra: true },
    { ...modelJSON('실험실'), message: { role: 'assistant', content: '{"keyword":"실험실","extra":true}' } },
    { ...modelJSON('실험실'), message: { role: 'assistant', content: '{"keyword":"다른 값","keyword":"실험실"}' } },
    { ...modelJSON('실험실'), message: { role: 'assistant', content: '{"keyword":"실험실로"}' } },
    modelJSON('실험실'),
  ];
  let closed = 0;
  const { post } = await setup(t, {
    requestModel: async () => ({
      status: 200, headers: {}, body: Readable.from([Buffer.from(JSON.stringify(envelopes.shift()))]),
      async close() { this.body.destroy(); closed++; },
    }),
  });
  const requests = [503, 503, 503, 503, 503, 503, 422, 422, 422, 200];
  for (const [index, status] of requests.entries()) {
    const result = await post(rename, { ...good, 'X-Ethos-Client': index.toString(16).padStart(64, '0') });
    assert.equal(result.status, status);
    const body = await result.json();
    assert.equal(Object.hasOwn(body, 'keyword'), status === 200);
    assert.equal(closed, index + 1);
  }
});

test('the byte limit closes chunked upstream data even with no length header and no end', { timeout: 6000 }, async t => {
  const upstreamClosed = Promise.withResolvers();
  const fixture = createServer((req, res) => {
    req.resume();
    res.once('close', () => upstreamClosed.resolve());
    res.write(JSON.stringify(modelJSON('실험실')));
    res.write(' '.repeat(8192));
    res.write(' '.repeat(8192));
  });
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  t.after(() => new Promise(resolve => { fixture.close(resolve); fixture.closeAllConnections(); }));
  const { post } = await setup(t, {
    requestModel: (_, options) => requestModelDirect(new URL(`http://127.0.0.1:${fixture.address().port}/api/chat`), options),
  });
  assert.equal((await post()).status, 503);
  await upstreamClosed.promise;
});

test('the direct model transport treats redirects as errors without issuing another request', async t => {
  const paths = [];
  const fixture = createServer((req, res) => {
    paths.push(req.url);
    req.resume();
    if (req.url === '/api/chat') res.writeHead(307, { Location: '/redirect' });
    res.end(JSON.stringify(modelJSON('실험실')));
  });
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  t.after(() => new Promise(resolve => { fixture.close(resolve); fixture.closeAllConnections(); }));
  const { post } = await setup(t, {
    requestModel: (_, options) => requestModelDirect(new URL(`http://127.0.0.1:${fixture.address().port}/api/chat`), options),
  });
  assert.equal((await post()).status, 503);
  assert.deepEqual(paths, ['/api/chat']);
});

test('the deadline closes an in-flight upstream body and the public server then accepts new work', { timeout: 6000 }, async t => {
  const upstreamClosed = Promise.withResolvers();
  let attempts = 0;
  const fixture = createServer((req, res) => {
    req.resume();
    if (++attempts === 1) {
      res.once('close', upstreamClosed.resolve);
      res.write('{"message":');
    } else {
      res.end(JSON.stringify(modelJSON('실험실')));
    }
  });
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  t.after(() => new Promise(resolve => { fixture.close(resolve); fixture.closeAllConnections(); }));
  const { post, events } = await setup(t, {
    inferenceMs: 250,
    requestModel: (_, options) => requestModelDirect(new URL(`http://127.0.0.1:${fixture.address().port}/api/chat`), options),
  });
  assert.equal((await post()).status, 504);
  await upstreamClosed.promise;
  assert.equal((await post()).status, 200);
  assert.deepEqual(events.map(event => event.outcome), ['timeout', 'success']);
});
