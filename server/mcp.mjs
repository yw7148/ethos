import { createInterface } from 'node:readline';
import { InputError, taskContext } from '../app/model.mjs';
import { readStudio } from './store.mjs';

const protocols = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const tool = {
  name: 'get_task_context', title: '확정한 작업 맥락 읽기',
  description: '지정 작업의 확정 문장과 버전, 출처, 연결, 확인 기준, 예시 검증 범위를 읽습니다. taskId를 생략하면 작업 목록을 반환합니다.',
  inputSchema: { type: 'object', properties: { taskId: { type: 'string' } }, additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
};

const send = message => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
const failure = (id, code, message) => send({ id, error: { code, message } });
const content = (value, isError = false) => ({
  content: [{ type: 'text', text: JSON.stringify(value, null, 2) }],
  ...(isError ? { isError } : { structuredContent: value }),
});
let connected = false;
let ready = false;

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let request;
  try { request = JSON.parse(line); } catch { failure(null, -32700, 'Parse error'); continue; }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    failure(request?.id ?? null, -32600, 'Invalid Request');
    continue;
  }
  const { id, method, params } = request;
  if (id === undefined) {
    if (method === 'notifications/initialized' && connected) ready = true;
    continue;
  }
  if (method === 'initialize') {
    if (connected || typeof params?.protocolVersion !== 'string') {
      failure(id, -32602, 'Invalid initialization parameters');
      continue;
    }
    const protocolVersion = protocols.includes(params.protocolVersion) ? params.protocolVersion : protocols[0];
    connected = true;
    send({ id, result: { protocolVersion, serverInfo: { name: 'ethos', version: '0.1.0' }, capabilities: { tools: {} } } });
  } else if (method === 'ping') {
    send({ id, result: {} });
  } else if (!ready) {
    failure(id, -32002, 'Initialize the connection first');
  } else if (method === 'tools/list') {
    send({ id, result: { tools: [tool] } });
  } else if (method === 'tools/call') {
    const args = params?.arguments === undefined ? {} : params.arguments;
    if (params?.name !== tool.name || !args || typeof args !== 'object' || Array.isArray(args) ||
        Object.keys(args).some(key => key !== 'taskId') || ('taskId' in args && typeof args.taskId !== 'string')) {
      failure(id, -32602, 'Unknown tool or invalid arguments');
      continue;
    }
    try {
      const state = readStudio();
      const result = args.taskId === undefined ? { tasks: state.tasks } : taskContext(state, args.taskId);
      send({ id, result: content(result) });
    } catch (error) {
      if (error instanceof InputError) send({ id, result: content({ error: error.message }, true) });
      else {
        console.error(error);
        failure(id, -32603, 'Could not read the local Ethos store');
      }
    }
  } else {
    failure(id, -32601, 'Method not found');
  }
}
