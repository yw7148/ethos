import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanKeyword, directKeyword, exampleKeyword, needsClarification, rewrittenKeyword } from '../app/lab-keywords.mjs';

test('the lab uses an explicit name directly and reserves qualitative requests for rewriting', () => {
  assert.equal(directKeyword('내가 정하는 공개 범위로 바꿔줘'), '내가 정하는 공개 범위');
  assert.equal(directKeyword('“다정한 기록”으로 바꿔줘'), '다정한 기록');
  assert.equal(directKeyword('현재 이름을 책임감으로 바꿔 주세요'), '책임감');
  assert.equal(directKeyword('작은 기쁨'), '작은 기쁨');
  assert.equal(directKeyword('자율성'), '자율성');
  assert.equal(directKeyword('상호 이해'), '상호 이해');
  assert.equal(directKeyword('더 따뜻하게'), null);
  assert.equal(directKeyword('더 따뜻하게 바꿔줘'), null);
  assert.equal(directKeyword('좀 더 부드러운 느낌으로 바꿔줘'), null);
  assert.equal(directKeyword('부드러운 느낌으로 바꿔줘'), null);
  assert.equal(directKeyword('더 다정한 표현으로 바꿔줘'), null);
  assert.equal(directKeyword('짧은 문구로'), null);
  assert.equal(directKeyword('영어로 바꿔줘'), null);
  assert.equal(directKeyword('이 키워드를 영어로 바꿔줘'), null);
  assert.equal(directKeyword('좀 더 자연스럽게 표현해줘'), null);
  assert.equal(exampleKeyword('publication', '더 따뜻하게 바꿔줘'), '편안하게 고르는 공개');
  assert.equal(exampleKeyword('publication', '영어로 바꿔줘'), null);
});

test('unclear commands wait for clarification and model replies cannot echo instructions', () => {
  for (const request of ['다시', '알아서 바꿔줘', '이 이름을 다른 걸로 바꿔줘', '바꿔줘']) {
    assert.equal(directKeyword(request), null);
    assert.equal(needsClarification(request), true);
  }
  assert.equal(needsClarification('더 따뜻하게'), false);
  assert.equal(needsClarification('영어로 바꿔줘'), false);

  const original = '공개 선택권';
  const request = '좀 더 부드러운 느낌으로 바꿔줘';
  for (const output of ['', '공개선택권', '좀더 부드러운 느낌으로 바꿔 줘.', '더 부드럽게', '다시', '부드러운 느낌', '다른 이름으로 바꿔봐']) {
    assert.equal(rewrittenKeyword(output, original, request), null);
  }
  assert.equal(rewrittenKeyword('편안한 공개 선택', original, request), '편안한 공개 선택');
  assert.equal(rewrittenKeyword('Public choice', original, '영어로 바꿔줘'), 'Public choice');
});

test('lab keywords stay short and on one line', () => {
  assert.equal(cleanKeyword('  내   이름  '), '내 이름');
  assert.equal(cleanKeyword('두 줄\n제목'), null);
  assert.equal(cleanKeyword('글'.repeat(25)), null);
  assert.equal(cleanKeyword('…'), null);
});
