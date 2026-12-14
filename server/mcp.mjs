import { createInterface } from 'node:readline';
import { confirmedNodeContext, InputError, parseNodeReference, taskContext } from '../app/model.mjs';
import { applyNodeEdit, nodeEditContext } from './node-edit.mjs';
import { changeExistingStudio, initializeStudio, readStudio } from './store.mjs';

const flags = process.argv.slice(2);
const editing = flags.length === 1 && flags[0] === '--idea-bank-edit';
if (flags.length && !editing) {
  console.error('Usage: node server/mcp.mjs [--idea-bank-edit]');
  process.exit(2);
}
if (editing) initializeStudio();

const protocols = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const annotations = { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true };
const taskTool = {
  name: 'get_task_context', title: '확정한 작업 맥락 읽기',
  description: '지정 작업의 확정 문장과 버전, 출처, 연결, 확인 기준, 예시 검증 범위를 읽습니다. taskId를 생략하면 작업 목록을 반환합니다.',
  inputSchema: { type: 'object', properties: { taskId: { type: 'string' } }, additionalProperties: false },
  annotations,
};
const nodeTool = {
  name: 'get_node_context', title: '참조 ID로 확정 문장 읽기',
  description: '개인 가치의 ethos:… 참조로 확정 문장, 버전, 원문과 직접 연결된 확정 문장을 읽습니다.',
  inputSchema: {
    type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'], additionalProperties: false,
  },
  annotations,
};

const referenceField = { type: 'string', description: '개인 가치의 ethos:… 참조' };
const expectedField = { type: 'string', pattern: '^[a-f0-9]{64}$', description: '이 노드의 편집 맥락 또는 초안 결과에서 받은 expected' };
const writingAnnotations = { ...annotations, readOnlyHint: false };
const editTools = [
  {
    name: 'get_node_edit_context', title: 'Idea Bank 문장 편집 맥락 읽기',
    description: '개인 가치의 현재 확정본과 미확정 초안을 읽고 충돌 확인에 필요한 expected를 받습니다.',
    inputSchema: { type: 'object', properties: { ref: referenceField }, required: ['ref'], additionalProperties: false },
    annotations,
  },
  {
    name: 'update_node_draft', title: '지정 문장을 초안으로 수정',
    description: '사용자가 문장 변경을 요청했을 때만 호출합니다. 개인 가치 참조 하나의 본문을 미확정 초안으로 바꾸며 원문, 연결, 확정본을 보존합니다.',
    inputSchema: {
      type: 'object',
      properties: { ref: referenceField, expected: expectedField, text: { type: 'string', minLength: 1, maxLength: 280 } },
      required: ['ref', 'expected', 'text'], additionalProperties: false,
    },
    annotations: writingAnnotations,
  },
  {
    name: 'confirm_node_draft', title: '지정한 Idea Bank 초안 확정',
    description: '사용자가 해당 문장의 확정을 명시적으로 요청했을 때만 호출합니다. expected와 일치하는 Idea Bank 초안을 확정 버전으로 기록합니다.',
    inputSchema: {
      type: 'object', properties: { ref: referenceField, expected: expectedField },
      required: ['ref', 'expected'], additionalProperties: false,
    },
    annotations: writingAnnotations,
  },
];
const tools = new Map([taskTool, nodeTool, ...(editing ? editTools : [])].map(tool => [tool.name, tool]));

function workspaceId(reference) {
  const parsed = parseNodeReference(reference.trim());
  if (!parsed) throw new InputError('ethos:publication 같은 개인 가치 참조를 사용하세요.');
  if (parsed.lab) throw new InputError('실험실 참조는 해당 실험실 탭에서만 사용할 수 있습니다.');
  return parsed.id;
}

function call(name, args) {
  if (name === taskTool.name) {
    const state = readStudio();
    return args.taskId === undefined ? { tasks: state.tasks } : taskContext(state, args.taskId);
  }
  const id = workspaceId(args.ref);
  if (name === 'update_node_draft' || name === 'confirm_node_draft') {
    const type = name === 'update_node_draft' ? 'draft' : 'confirm';
    const change = changeExistingStudio(state => ({
      result: applyNodeEdit(state, id, { type, expected: args.expected, text: args.text }),
    }));
    if (!change) throw new InputError('Ethos 개인 가치 데이터베이스가 없습니다.');
    return change.result;
  }
  const state = readStudio({ useExample: false });
  if (!state) throw new InputError('Ethos 개인 가치 데이터베이스가 없습니다.');
  return name === nodeTool.name ? confirmedNodeContext(state, id) : nodeEditContext(state, id);
}

function validArgs(tool, args) {
  if (!tool || !args || typeof args !== 'object' || Array.isArray(args)) return false;
  const { properties, required = [] } = tool.inputSchema;
  return required.every(key => Object.hasOwn(args, key)) && Object.entries(args).every(([key, value]) => {
    if (!Object.hasOwn(properties, key) || typeof value !== 'string') return false;
    const field = properties[key];
    return !field.pattern || new RegExp(field.pattern).test(value);
  });
}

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
    send({ id, result: {
      protocolVersion, serverInfo: { name: 'ethos', version: '0.1.0' }, capabilities: { tools: {} },
      ...(editing ? { instructions: 'Idea Bank 모드입니다. 방향을 묻는 말에는 제안만 하세요. 변경 요청은 초안으로 저장하고, 그 문장을 확정하라는 명시적 요청이 있을 때만 해당 초안을 확정하세요.' } : {}),
    } });
  } else if (method === 'ping') {
    send({ id, result: {} });
  } else if (!ready) {
    failure(id, -32002, 'Initialize the connection first');
  } else if (method === 'tools/list') {
    send({ id, result: { tools: [...tools.values()] } });
  } else if (method === 'tools/call') {
    const args = params?.arguments === undefined ? {} : params.arguments;
    if (!validArgs(tools.get(params?.name), args)) {
      failure(id, -32602, 'Unknown tool or invalid arguments');
      continue;
    }
    try {
      send({ id, result: content(call(params.name, args)) });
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
