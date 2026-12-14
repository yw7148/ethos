import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanKeyword, directKeyword, exampleKeyword } from '../app/lab-keywords.mjs';

test('the lab uses an explicit name directly and reserves qualitative requests for rewriting', () => {
  assert.equal(directKeyword('내가 정하는 공개 범위로 바꿔줘'), '내가 정하는 공개 범위');
  assert.equal(directKeyword('“다정한 기록”으로 바꿔줘'), '다정한 기록');
  assert.equal(directKeyword('작은 기쁨'), '작은 기쁨');
  assert.equal(directKeyword('더 따뜻하게 바꿔줘'), null);
  assert.equal(directKeyword('영어로 바꿔줘'), null);
  assert.equal(directKeyword('이 키워드를 영어로 바꿔줘'), null);
  assert.equal(directKeyword('좀 더 자연스럽게 표현해줘'), null);
  assert.equal(exampleKeyword('publication', '더 따뜻하게 바꿔줘'), '편안하게 고르는 공개');
  assert.equal(exampleKeyword('publication', '영어로 바꿔줘'), null);
});

test('lab keywords stay short and on one line', () => {
  assert.equal(cleanKeyword('  내   이름  '), '내 이름');
  assert.equal(cleanKeyword('두 줄\n제목'), null);
  assert.equal(cleanKeyword('글'.repeat(25)), null);
  assert.equal(cleanKeyword('…'), null);
});
