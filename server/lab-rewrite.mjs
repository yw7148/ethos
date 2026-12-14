import { cleanKeyword, rewrittenKeyword } from '../app/lab-keywords.mjs';
import { reply } from './http.mjs';

const system = [
  'keyword는 현재 이름이고 prompt는 이름 변경 요청입니다. JSON의 keyword 필드에 새 이름 하나만 쓰세요.',
  'prompt가 바꿀 이름만 담은 경우에는 적힌 이름을 그대로 답하세요. 새 이름을 문장 안에서 지정한 경우에도 표기 그대로 새 이름만 답하세요.',
  '“A 말고 B로 바꿔줘”의 답은 “B”입니다. 앞의 이름 A와 “말고”, 조사 “로/으로”, 바꾸라는 표현을 답에 붙이지 마세요.',
  '분위기를 바꾸는 요청에는 현재 이름의 대상이 무엇인지 드러내는 단어를 그대로 남기고 요청한 톤으로 새로 표현하세요. 예를 들어 팀 일정 공유를 부드럽게 바꾸면 함께 나누는 팀 일정이고, 파일 접근권을 다정하게 바꾸면 내가 고르는 파일 접근입니다.',
  '다른 언어를 요청하면 현재 이름의 뜻을 그 언어로 옮기세요. 새 이름은 24자 이내의 명사구입니다. 지시문과 설명을 되풀이하지 마세요. 무엇을 어떻게 바꿀지 알 수 없으면 빈 문자열을 쓰세요.',
].join('\n');
const format = {
  type: 'object', properties: { keyword: { type: 'string' } }, required: ['keyword'], additionalProperties: false,
};

async function payload(req) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 2048) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || typeof value !== 'object' || Object.keys(value).length !== 2) return null;
    const keyword = cleanKeyword(value.keyword);
    const prompt = typeof value.prompt === 'string' && value.prompt.trim();
    if (keyword && prompt && prompt.length <= 180 && !/[\p{Cc}\p{Cf}]/u.test(prompt)) return { keyword, prompt };
  } catch { /* An invalid request cannot reach the model. */ }
  return null;
}

export function keywordRewrite(address, model = 'qwen3:4b') {
  let endpoint;
  if (address) {
    const url = new URL(address);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('ETHOS_OLLAMA_URL은 포트가 있는 127.0.0.1 HTTP 주소여야 합니다.');
    }
    if (!/^qwen[\w.:-]*$/iu.test(model) || /cloud/iu.test(model)) throw new Error('로컬 Qwen 모델 이름을 지정하세요.');
    endpoint = new URL('/api/chat', url);
  }
  let generating = false;

  return async (req, res, origin) => {
    if (req.method !== 'POST') return reply(res, 405, { error: 'POST 요청이 필요합니다.' });
    if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') {
      return reply(res, 403, { error: '현재 실험실에서만 요청할 수 있습니다.' });
    }
    const input = await payload(req);
    if (!input) return reply(res, 400, { error: '키워드와 짧은 요청을 보내세요.' });
    if (!endpoint) return reply(res, 503, { error: 'Ethos AI가 연결되지 않았습니다.' });
    if (generating) return reply(res, 503, { error: 'Ethos AI가 다른 키워드를 작업 중입니다.' });

    generating = true;
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model, stream: false, think: false, keep_alive: '10m', format,
          options: { temperature: 0.25, num_predict: 64, num_ctx: 1024 },
          messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(input) }],
        }),
      });
      if (!response.ok) throw new Error('Model unavailable');
      const result = await response.json();
      const timings = [
        ['load', result.load_duration], ['prompt', result.prompt_eval_duration], ['generate', result.eval_duration],
      ].filter(([, ns]) => Number.isFinite(ns) && ns >= 0).map(([name, ns]) => `${name};dur=${(ns / 1e6).toFixed(1)}`);
      if (timings.length) res.setHeader('Server-Timing', timings.join(', '));
      const keyword = rewrittenKeyword(JSON.parse(result.message.content)?.keyword, input.keyword, input.prompt);
      if (!keyword) return reply(res, 422, { error: 'Ethos AI가 새 이름을 제안하지 못했습니다.' });
      return reply(res, 200, { keyword, source: 'qwen' });
    } catch {
      return reply(res, 503, { error: 'Ethos AI 응답을 받지 못했습니다.' });
    } finally {
      generating = false;
    }
  };
}
