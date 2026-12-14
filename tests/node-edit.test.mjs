import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, confirmedNodeContext, nodeReference, parseNodeReference, taskContext } from '../app/model.mjs';
import { recentWork } from '../app/checks.mjs';
import { exampleMap } from '../data/examples.mjs';
import { applyNodeEdit, nodeEditContext } from '../server/node-edit.mjs';

test('node references encode arbitrary IDs and keep the workspace and lab distinct', () => {
  const id = 'lab:한글 /?#';
  const studio = nodeReference(id);
  const lab = nodeReference(id, true);
  assert.deepEqual(parseNodeReference(studio), { id, lab: false });
  assert.deepEqual(parseNodeReference(lab), { id, lab: true });
  assert.notEqual(studio, lab);
  assert.equal(parseNodeReference('ethos:lab:%z'), null);
  assert.equal(parseNodeReference('ethos:lab:'), null);
});

test('Idea Bank edits only the addressed text and retries do not create extra revisions', () => {
  const state = exampleMap();
  const id = 'publication';
  const original = confirmedNodeContext(state, id);
  const before = nodeEditContext(state, id);
  applyAction(state, { type: 'draft', id: 'ordering', text: '작업실에서 수정 중' });
  const other = nodeEditContext(state, 'ordering');
  const request = { type: 'draft', text: '직접 게시한 기록만 보여준다.', expected: before.expected };
  const draft = applyNodeEdit(state, id, request);
  assert.equal(draft.draft.ideaBank, true);
  assert.equal(draft.draft.text, request.text);
  assert.deepEqual(confirmedNodeContext(state, id), original);
  assert.equal(taskContext(state, recentWork).primaryValue.version, 1);
  assert.equal(state.revision, 2);
  assert.deepEqual(applyNodeEdit(state, id, request), draft);
  assert.equal(state.revision, 2);
  assert.throws(() => applyNodeEdit(state, id, { ...request, text: '이전 조회로 다시 수정' }), /변경되었습니다/);
  const confirm = { type: 'confirm', expected: draft.expected };
  const saved = applyNodeEdit(state, id, confirm);
  assert.equal(saved.ref, original.ref);
  assert.equal(saved.version, 2);
  assert.equal(saved.text, request.text);
  assert.deepEqual(saved.source, original.source);
  assert.deepEqual(saved.links, original.links);
  const otherAfter = nodeEditContext(state, 'ordering');
  assert.equal(otherAfter.expected, other.expected);
  assert.deepEqual(otherAfter.draft, other.draft);
  assert.equal(otherAfter.confirmed.links.find(link => link.ref === saved.ref).version, 2);
  assert.equal(taskContext(state, recentWork).primaryValue.version, 2);
  assert.deepEqual(applyNodeEdit(state, id, confirm), saved);
  assert.equal(state.revision, 3);
});

test('a manual draft takes over and cannot be changed or confirmed through Idea Bank', () => {
  const state = exampleMap();
  const id = 'publication';
  const before = nodeEditContext(state, id);
  const draft = applyNodeEdit(state, id, { type: 'draft', text: '대화에서 제안한 수정', expected: before.expected });
  applyAction(state, { type: 'draft', id, text: '작업실에서 직접 수정' });
  const manual = nodeEditContext(state, id);
  assert.equal(manual.draft.ideaBank, false);
  assert.throws(() => applyNodeEdit(state, id, { type: 'confirm', expected: draft.expected }), /변경되었습니다/);
  assert.throws(() => applyNodeEdit(state, id, { type: 'confirm', expected: manual.expected }), /Idea Bank가 작성한/);
  assert.throws(() => applyNodeEdit(state, id, { type: 'draft', text: '또 다른 제안', expected: manual.expected }), /작업실에서 작성한/);
  assert.deepEqual(nodeEditContext(state, id), manual);
});

test('unconfirmed references and links stay out of confirmed context', () => {
  const state = exampleMap();
  const id = 'sentence-85d699fb-14f4-4ea4-90d6-e4da4eca8239';
  applyAction(state, { type: 'connect', id: 'publication', newId: id });
  assert.throws(() => confirmedNodeContext(state, id), /확정되지 않았습니다/);
  assert.equal(confirmedNodeContext(state, 'publication').links.some(link => link.ref === nodeReference(id)), false);
  const draft = applyNodeEdit(state, id, { type: 'draft', text: '새 연결 문장', expected: nodeEditContext(state, id).expected });
  assert.equal(draft.confirmed, null);
  const saved = applyNodeEdit(state, id, { type: 'confirm', expected: draft.expected });
  assert.equal(saved.version, 1);
  assert.equal(confirmedNodeContext(state, 'publication').links.some(link => link.ref === saved.ref), true);
});
