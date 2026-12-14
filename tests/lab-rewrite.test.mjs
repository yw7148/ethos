import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { keywordRewrite } from '../server/lab-rewrite.mjs';

async function listen(t, handler) {
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('lab rewrite forwards every request, rejects invalid model replies, and can retry', async t => {
  const input = { keyword: '공개 선택권', prompt: '더 따뜻하게' };
  const explicit = { ...input, prompt: 'A 말고 실험실로 바꿔줘' };
  const noun = { ...input, prompt: '자율성' };
  const valid = '편안한 공개 선택';
  const outputs = [input.prompt, null, valid, 'A 말고 실험실', '작업실', '실험실로', '실험실', noun.prompt];
  const calls = [];
  const ollama = await listen(t, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push({ path: req.url, body: JSON.parse(Buffer.concat(chunks).toString()) });
    const keyword = outputs.shift();
    if (keyword === null) {
      res.writeHead(500);
      return res.end();
    }
    res.end(JSON.stringify({
      message: { content: JSON.stringify({ keyword }) },
      load_duration: 12_000_000,
      eval_duration: 34_000_000,
    }));
  });
  const rewrite = keywordRewrite(ollama, 'qwen3:4b-instruct-2507-q4_K_M');
  const lab = await listen(t, (req, res) => rewrite(req, res, lab));
  const post = (origin = lab, body = input) => fetch(lab + '/api/rewrite', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  assert.equal((await post('http://127.0.0.1:1')).status, 403);
  assert.equal((await post(lab, { ...input, extra: '개인 데이터 아님' })).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await post()).status, 422);
  assert.equal((await post()).status, 503);
  const success = await post();
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(), { keyword: valid, source: 'qwen' });
  assert.equal(success.headers.get('Server-Timing'), 'load;dur=12.0, generate;dur=34.0');
  for (let attempt = 0; attempt < 3; attempt++) {
    const rejected = await post(lab, explicit);
    assert.equal(rejected.status, 422);
    assert.equal(Object.hasOwn(await rejected.json(), 'keyword'), false);
  }
  for (const [request, keyword] of [[explicit, '실험실'], [noun, '자율성']]) {
    const renamed = await post(lab, request);
    assert.equal(renamed.status, 200);
    assert.deepEqual(await renamed.json(), { keyword, source: 'qwen' });
  }
  const expected = [input, input, input, explicit, explicit, explicit, explicit, noun];
  assert.equal(calls.length, expected.length);
  for (const [index, call] of calls.entries()) {
    assert.equal(call.path, '/api/chat');
    assert.equal(call.body.model, 'qwen3:4b-instruct-2507-q4_K_M');
    assert.equal(call.body.keep_alive, '10m');
    assert.deepEqual(JSON.parse(call.body.messages[1].content), expected[index]);
  }
});

test('the lab only accepts configured loopback Qwen endpoints', () => {
  assert.throws(() => keywordRewrite('http://127.0.0.1:11473/other'));
  assert.throws(() => keywordRewrite('http://192.0.2.1:11473'));
  assert.throws(() => keywordRewrite('http://127.0.0.1:11473', 'qwen3:4b-cloud'));
});
