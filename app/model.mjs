import { criteriaFor, evaluateExample, publicationValue, recentWork } from './checks.mjs';

export const initialNode = publicationValue;
export const nodeById = (state, id) => state.nodes.find(node => node.id === id);
export const latest = node => node.versions.at(-1);
export const editable = node => node.draft ?? latest(node);
export const nodeReference = (id, lab = false) => `ethos:${lab ? 'lab:' : ''}${encodeURIComponent(id)}`;

export function parseNodeReference(reference) {
  if (typeof reference !== 'string' || !reference.startsWith('ethos:')) return null;
  const lab = reference.startsWith('ethos:lab:');
  try {
    const id = decodeURIComponent(reference.slice(lab ? 'ethos:lab:'.length : 'ethos:'.length));
    if (id && nodeReference(id, lab) === reference) return { id, lab };
  } catch { /* Malformed escape sequences cannot identify a node. */ }
  return null;
}

export function neighbors(state, id) {
  return state.edges.filter(edge => edge.from === id || edge.to === id).map(edge => ({
    relation: edge.relation,
    node: nodeById(state, edge.from === id ? edge.to : edge.from),
  }));
}

function snapshot(state, node, { text, source }, confirmedAt) {
  return {
    version: node.versions.length + 1, text, source, confirmedAt,
    links: neighbors(state, node.id).flatMap(({ node: other, relation }) => {
      const version = latest(other);
      if (!version) return [];
      return [{ id: other.id, relation, title: other.label, version: version.version, text: version.text, source: version.source }];
    }),
    tasks: state.tasks.filter(task => node.taskIds.includes(task.id)).map(task => ({
      id: task.id, title: task.title, criteria: criteriaFor(task, node.id, text),
    })),
  };
}

export function createState(nodes, edges, tasks) {
  const confirmedAt = '2026-12-01T00:00:00.000Z';
  const state = {
    revision: 0, tasks, edges,
    nodes: nodes.map(({ text, source = null, ...node }) => ({
      ...node, draft: null, versions: [{ version: 1, text, source }],
    })),
    verification: { taskId: recentWork, nodeId: publicationValue, version: 1, checkedAt: confirmedAt, checks: [] },
  };
  for (const node of state.nodes) {
    node.versions = [snapshot(state, { ...node, versions: [] }, latest(node), confirmedAt)];
  }
  const criteria = latest(nodeById(state, publicationValue)).tasks.find(task => task.id === recentWork).criteria;
  state.verification.checks = evaluateExample(criteria, []).checks.filter(check => check.examplePassed)
    .map(({ id, criterion, target }) => ({ id, criterion, target }));
  return state;
}

export class InputError extends Error {}

export function confirmedNodeContext(state, id) {
  const node = nodeById(state, id);
  if (!node) throw new InputError('작업실에서 해당 ID의 문장을 찾을 수 없습니다.');
  const version = latest(node);
  if (!version) throw new InputError('이 문장은 아직 확정되지 않았습니다.');
  const confirmed = (entry, snapshot) => ({
    ref: nodeReference(entry.id), title: entry.label, kind: entry.kind,
    version: snapshot.version, text: snapshot.text, source: snapshot.source, confirmedAt: snapshot.confirmedAt,
  });
  const links = neighbors(state, id).flatMap(({ node: other, relation }) => {
    const linked = latest(other);
    return linked ? [{ relation, ...confirmed(other, linked) }] : [];
  });
  return { ...confirmed(node, version), links };
}

function cleanText(text, maxLength) {
  if (typeof text !== 'string' || text.length > maxLength) throw new InputError('입력 길이를 확인하세요.');
  return text.trim();
}

function cleanSource(source) {
  if (source === null) return null;
  if (!source || typeof source !== 'object') throw new InputError('원문을 확인하세요.');
  const title = cleanText(source.title, 100);
  const quote = cleanText(source.quote, 500);
  const href = cleanText(source.href, 2000);
  let url;
  if (href) {
    try { url = new URL(href); } catch { throw new InputError('원문 주소를 확인하세요.'); }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new InputError('원문 주소는 http 또는 https 주소여야 합니다.');
  }
  if (!title) throw new InputError('원문 제목을 입력하세요.');
  return { title, href: url?.href ?? '', quote };
}

export function applyAction(state, action, now = new Date().toISOString()) {
  if (!action || typeof action !== 'object') throw new InputError('변경 내용을 확인하세요.');
  const node = nodeById(state, action.id);
  if (!node) throw new InputError('지도에서 문장을 찾을 수 없습니다.');
  const result = { selected: node.id };
  switch (action.type) {
    case 'draft': {
      const entry = editable(node);
      const text = cleanText(action.text, 280);
      const source = action.source === undefined ? entry.source : cleanSource(action.source);
      const version = latest(node);
      node.draft = text !== version?.text || JSON.stringify(source) !== JSON.stringify(version?.source) ? { text, source } : null;
      break;
    }
    case 'confirm':
      if (!node.draft || !node.draft.text) throw new InputError('확정할 문장을 입력하세요.');
      node.versions.push(snapshot(state, node, node.draft, now));
      node.draft = null;
      break;
    case 'discard':
      if (latest(node)) {
        node.draft = null;
      } else {
        result.selected = neighbors(state, node.id)[0]?.node.id ?? initialNode;
        state.nodes = state.nodes.filter(entry => entry.id !== node.id);
        state.edges = state.edges.filter(edge => edge.from !== node.id && edge.to !== node.id);
      }
      break;
    case 'connect': {
      if (!latest(node)) throw new InputError('선택한 문장을 먼저 확정하세요.');
      if (state.nodes.length >= 100) throw new InputError('이 지도에는 문장을 100개까지 연결할 수 있습니다.');
      if (!/^sentence-[a-f0-9-]{36}$/.test(action.newId) || nodeById(state, action.newId)) throw new InputError('새 문장을 만들 수 없습니다.');
      let x = node.x;
      let y = node.y + 128;
      while (state.nodes.some(other => Math.abs(x - other.x) < 236 && Math.abs(y - other.y) < 100)) {
        x += x <= 600 ? -140 : 140;
        y += 85;
      }
      state.nodes.push({
        id: action.newId, label: '연결 문장', kind: 'decision', group: node.group,
        x, y, taskIds: [...node.taskIds], draft: { text: '', source: null }, versions: [],
      });
      state.edges.push({ from: node.id, to: action.newId, relation: '연결 문장' });
      result.selected = action.newId;
      break;
    }
    case 'position':
      if (![action.x, action.y].every(value => Number.isFinite(value) && Math.abs(value) <= 20000)) throw new InputError('지도 좌표를 확인하세요.');
      Object.assign(node, { x: action.x, y: action.y });
      break;
    default:
      throw new InputError('지원하지 않는 변경입니다.');
  }
  state.revision += 1;
  return result;
}

export function taskContext(state, taskId) {
  const task = state.tasks.find(item => item.id === taskId);
  if (!task) throw new InputError('작업을 찾을 수 없습니다.');
  const statements = state.nodes.flatMap(node => {
    const version = latest(node);
    const assignment = version?.tasks.find(item => item.id === taskId);
    if (!assignment) return [];
    const { version: number, text, source, confirmedAt, links } = version;
    return [{
      id: node.id, title: node.label, kind: node.kind, version: number, text, source, confirmedAt,
      linksAtConfirmation: links.filter(link => nodeById(state, link.id)?.taskIds.includes(taskId)),
      criteria: assignment.criteria,
    }];
  });
  const preferred = statements.find(node => node.id === task.anchor);
  const criteria = preferred?.criteria ?? [];
  const verification = state.verification.taskId === taskId ? state.verification : null;
  const example = verification && criteria.length ? evaluateExample(criteria, verification.checks) : null;
  return {
    task, statements, primaryValue: preferred ?? null, criteria,
    criteriaStatus: criteria.length ? 'mapped' : 'manual', verification, example,
    recheck: example?.checks.filter(check => !check.previouslyCovered).map(({ id, title, target, criterion }) => ({ id, title, target, criterion })) ?? [],
  };
}
