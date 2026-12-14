import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanKeyword, rewrittenKeyword } from '../app/lab-keywords.mjs';

test('a model can return a standalone or explicitly requested name verbatim', () => {
  const original = '공개 선택권';
  for (const request of ['공개 선택권 말고 실험실로 바꿔줘', 'A 말고 실험실로 바꿔줘', '실험실로 바꿔줘', '새 이름은 실험실']) {
    assert.equal(rewrittenKeyword('실험실', original, request), '실험실');
    for (const output of ['실험실로', 'A 말고 실험실', '공개 선택권 말고 실험실', '실험실입니다', '작업실', ' 실험실 ', request]) {
      assert.equal(rewrittenKeyword(output, original, request), null);
    }
  }
  assert.equal(rewrittenKeyword('자율성', original, '자율성'), '자율성');
  assert.equal(rewrittenKeyword('자유', original, '자율성'), null);
  assert.equal(rewrittenKeyword('상호 이해', original, '상호 이해'), '상호 이해');
  assert.equal(rewrittenKeyword('이름을 가진 공간', original, '이름을 가진 공간'), '이름을 가진 공간');
  assert.equal(rewrittenKeyword(original, original, original), original);
  assert.equal(rewrittenKeyword('한 단어', original, '“한 단어”로 바꿔줘'), '한 단어');
});

test('a model must offer a new name for a style or language request and leave vague commands unapplied', () => {
  const original = '공개 선택권';
  for (const request of ['다시', '알아서 바꿔줘', '이 이름을 다른 걸로 바꿔줘', '바꿔줘']) {
    assert.equal(rewrittenKeyword(request, original, request), null);
    assert.equal(rewrittenKeyword('편안한 공개 선택', original, request), null);
  }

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
