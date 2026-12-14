import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exampleMap } from '../data/examples.mjs';
import { applyAction, latest, nodeById, taskContext } from '../app/model.mjs';
import { publicationValue, publicRecordValue, recentWork, titleOnlyValue } from '../app/checks.mjs';

const context = state => taskContext(state, recentWork);

test('publishing a title-only value preserves the old snapshot and exposes both coverage gaps', () => {
  const state = exampleMap();
  const version1 = structuredClone(context(state).primaryValue);
  assert.equal(version1.text, publicRecordValue);
  assert.deepEqual(context(state).recheck, []);
  applyAction(state, { type: 'draft', id: publicationValue, text: titleOnlyValue });
  assert.deepEqual(context(state).primaryValue, version1);
  applyAction(state, { type: 'confirm', id: publicationValue });
  const updated = context(state);
  assert.equal(updated.primaryValue.text, titleOnlyValue);
  assert.equal(updated.primaryValue.version, 2);
  assert.deepEqual(updated.primaryValue.source, version1.source);
  assert.deepEqual(updated.primaryValue.linksAtConfirmation, version1.linksAtConfirmation);
  assert.deepEqual(nodeById(state, publicationValue).versions[0].tasks[0].criteria, version1.criteria);
  assert.equal(updated.statements.find(item => item.id === 'principle').linksAtConfirmation.length, 1);
  assert.deepEqual(updated.recheck.map(item => item.id), ['response-fields', 'screen-body']);
  assert.deepEqual(updated.example.checks.map(check => check.examplePassed), [true, true, true, false, false]);
  assert.match(updated.example.screen, /결과가 없을 때 검색 도움말을 보여준다/);
  assert.equal(updated.example.response.length, 2);
});

test('a new connected sentence and its source stay out of MCP until confirmed', () => {
  const state = exampleMap();
  const id = 'sentence-85d699fb-14f4-4ea4-90d6-e4da4eca8239';
  applyAction(state, { type: 'connect', id: publicationValue, newId: id });
  const source = { title: '편집 검증용 원문', href: 'https://example.test/notes#publication', quote: '변경 당시의 문장' };
  applyAction(state, { type: 'draft', id, text: '직접 연결한 결정', source });
  assert.equal(context(state).statements.some(item => item.id === id), false);
  applyAction(state, { type: 'confirm', id });
  const entry = context(state).statements.find(item => item.id === id);
  assert.deepEqual(entry.source, source);
  assert.equal(entry.linksAtConfirmation[0].text, publicRecordValue);
  applyAction(state, { type: 'draft', id, text: '직접 연결한 결정', source: { ...source, quote: '수정한 인용 구절' } });
  applyAction(state, { type: 'confirm', id });
  assert.deepEqual(nodeById(state, id).versions[0].source, source);
  assert.equal(latest(nodeById(state, id)).source.quote, '수정한 인용 구절');
});

test('arbitrary sentences get manual verification and discarded new connections leave no link', () => {
  const state = exampleMap();
  applyAction(state, { type: 'draft', id: publicationValue, text: '본문을 포함한 기록도 다시 살펴본다.' });
  applyAction(state, { type: 'confirm', id: publicationValue });
  assert.equal(context(state).criteriaStatus, 'manual');
  assert.equal(context(state).example, null);
  const id = 'sentence-85d699fb-14f4-4ea4-90d6-e4da4eca8239';
  applyAction(state, { type: 'connect', id: publicationValue, newId: id });
  assert.equal(applyAction(state, { type: 'discard', id }).selected, publicationValue);
  assert.equal(nodeById(state, id), undefined);
  assert.equal(state.edges.some(edge => edge.to === id), false);
});
