import { createHash } from 'node:crypto';
import { applyAction, confirmedNodeContext, InputError, latest, nodeById, nodeReference } from '../app/model.mjs';

function findNode(state, id) {
  const node = nodeById(state, id);
  if (!node) throw new InputError('작업실에서 해당 ID의 문장을 찾을 수 없습니다.');
  return node;
}

function nodeToken(state, node) {
  const edges = state.edges.filter(edge => edge.from === node.id || edge.to === node.id);
  return createHash('sha256').update(JSON.stringify([node, edges])).digest('hex');
}

export function nodeEditContext(state, id) {
  const node = findNode(state, id);
  return {
    ref: nodeReference(id),
    title: node.label,
    expected: nodeToken(state, node),
    confirmed: latest(node) ? confirmedNodeContext(state, id) : null,
    draft: node.draft ? {
      text: node.draft.text, source: node.draft.source, ideaBank: Boolean(node.draft.ideaBankBase),
    } : null,
  };
}

export function applyNodeEdit(state, id, { type, expected, text }) {
  const node = findNode(state, id);
  const confirmed = latest(node);
  if (type === 'draft') {
    if (typeof text !== 'string' || !text.trim() || text.length > 280) {
      throw new InputError('문장은 1자 이상 280자 이하여야 합니다.');
    }
    text = text.trim();
    if (node.draft?.ideaBankBase === expected && node.draft.text === text) {
      return { status: 'draft', ...nodeEditContext(state, id) };
    }
  } else if (confirmed?.ideaBankDraft === expected) {
    return { status: 'confirmed', ...confirmedNodeContext(state, id) };
  }

  if (nodeToken(state, node) !== expected) throw new InputError('이 문장이 변경되었습니다. 편집 맥락을 다시 읽으세요.');
  if (type === 'draft') {
    const isNewEmptyDraft = !confirmed && !node.draft?.text && !node.draft?.source;
    if (node.draft && !node.draft.ideaBankBase && !isNewEmptyDraft) {
      throw new InputError('작업실에서 작성한 미확정 편집이 있습니다. 기존 초안을 먼저 조정하세요.');
    }
    if (text === (node.draft ?? confirmed)?.text) {
      return { status: node.draft ? 'draft' : 'unchanged', ...nodeEditContext(state, id) };
    }
    if (text === confirmed?.text) throw new InputError('이미 확정된 문장입니다. 기존 초안은 작업실에서 취소할 수 있습니다.');
    applyAction(state, { type: 'draft', id, text });
    node.draft.ideaBankBase = expected;
    return { status: 'draft', ...nodeEditContext(state, id) };
  }

  if (!node.draft?.ideaBankBase) throw new InputError('Idea Bank가 작성한 미확정 초안이 없습니다.');
  applyAction(state, { type: 'confirm', id });
  latest(node).ideaBankDraft = expected;
  return { status: 'confirmed', ...confirmedNodeContext(state, id) };
}
