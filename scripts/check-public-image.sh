#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

work="$(mktemp -d)"
image="ethos-public-check:$(basename "$work" | tr '[:upper:]' '[:lower:]')"
container=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null 2>&1 || true; fi
  docker image rm "$image" >/dev/null 2>&1 || true
  find "$work" -depth -delete
}
trap cleanup EXIT

cat > "$work/allowed" <<'FILES'
app/lab-keywords.mjs
scripts/serve-public-lab.mjs
server/lab-inference.mjs
server/public-lab.mjs
FILES
mkdir -p "$work/context/.ethos"
for path in $(cat "$work/allowed") .dockerignore Dockerfile app/graph.mjs scripts/serve-lab.mjs server/mcp.mjs server/store.mjs; do
  mkdir -p "$work/context/$(dirname "$path")"
  cp "$path" "$work/context/$path"
done
for path in app/.env.fixture server/synthetic.sqlite scripts/key.fixture .ethos/ignored.fixture sensitive.fixture; do
  printf 'synthetic exclusion test\n' > "$work/context/$path"
done
printf 'FROM scratch\nCOPY . /context/\n' |
  docker buildx build --file - --output "type=local,dest=$work/context-copy" "$work/context"
(cd "$work/context-copy/context" && find . -type f | sed 's|^\./||' | LC_ALL=C sort) > "$work/context-files"
diff -u "$work/allowed" "$work/context-files"

docker buildx build --load -t "$image" .
test "$(docker image inspect --format='{{.Config.User}}' "$image")" = 65532:65532
mkdir "$work/image"
docker save "$image" | tar -x -C "$work/image"
node --input-type=module -e 'import { readFileSync } from "node:fs"; for (const layer of JSON.parse(readFileSync(process.argv[1]))[0].Layers) console.log(layer)' "$work/image/manifest.json" > "$work/layers"
while IFS= read -r layer; do
  tar -tf "$work/image/$layer"
done < "$work/layers" | sed -n -e '/\/$/d' -e 's|^\(./\)\{0,1\}srv/ethos/||p' | LC_ALL=C sort > "$work/image-files"
diff -u "$work/allowed" "$work/image-files"

# No published ports, credentials, database volumes, or remote model endpoints.
export ETHOS_SERVICE_TOKEN="$(node -p 'require("node:crypto").randomBytes(32).toString("hex")')"
container="$(docker run -d --read-only --network none   -e ETHOS_SERVICE_TOKEN -e ETHOS_OLLAMA_URL=http://127.0.0.1:11434   -e NODE_USE_ENV_PROXY=1 -e HTTP_PROXY=http://127.0.0.1:11435 -e http_proxy=http://127.0.0.1:11435   -e NO_PROXY= -e no_proxy= "$image")"
docker exec -i -e NODE_USE_ENV_PROXY=0 "$container" /nodejs/bin/node --input-type=module - <<'JS'
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as pause } from 'node:timers/promises';

assert.equal(process.getuid(), 65532);
const base = 'http://127.0.0.1:4174';
let health;
for (let i = 0; i < 30 && !health; i++) {
  try { health = await fetch(base + '/healthz'); }
  catch { await pause(100); }
}
assert.equal(health?.status, 200);
assert.equal(health.headers.get('cache-control'), 'no-store');
const calls = [];
let proxyCalls = 0;
const proxy = createServer((req, res) => { proxyCalls++; req.resume(); res.writeHead(500).end(); });
const model = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks));
  calls.push({ path: req.url, model: body.model, keepAlive: 'keep_alive' in body });
  if (calls.length === 1) return res.writeHead(307, { Location: 'http://127.0.0.1:11435/redirect' }).end();
  res.end(JSON.stringify({ model: body.model, done: true, done_reason: 'stop',
    message: { role: 'assistant', content: '{"keyword":"실험실"}' } }));
});
try {
  await once(proxy.listen(11435, '127.0.0.1'), 'listening');
  await once(model.listen(11434, '127.0.0.1'), 'listening');
  const post = (token = process.env.ETHOS_SERVICE_TOKEN) => fetch(base + '/api/rewrite', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'X-Ethos-Client': 'b'.repeat(64) },
    body: JSON.stringify({ keyword: '공개 선택권', prompt: '공개 선택권 말고 실험실로 바꿔줘' }),
  });
  assert.equal((await post('invalid')).status, 401);
  assert.equal((await post()).status, 503);
  const result = await post();
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await result.json(), { keyword: '실험실', source: 'qwen' });
  assert.equal(proxyCalls, 0);
  assert.deepEqual(calls, Array.from({ length: 2 }, () => ({
    path: '/api/chat', model: 'qwen3:4b-instruct-2507-q4_K_M', keepAlive: false,
  })));
} finally {
  proxy.close();
  model.close();
}
console.log('Public container: allowlisted layers, uid 65532, no-store, denied redirect and no proxy calls.');
JS
