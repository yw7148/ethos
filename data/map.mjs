export const exampleNodes = [
  { id: 'principle', label: 'youngwon.me', kind: 'principle', group: 'green', x: 509, y: 91 },
  { id: 'publication', label: '가치 · 공개 선택권', kind: 'value', group: 'green', x: 371, y: 255 },
  { id: 'workspace', label: '기록 · 작업실의 메모', kind: 'source', group: 'sage', x: 140, y: 139 },
  { id: 'ordering', label: '결정 · 공개 범위', kind: 'decision', group: 'green', x: 139, y: 364 },
  { id: 'devhub-work', label: '작업 · DevHub 공개 홈', kind: 'work', group: 'blue', x: 418, y: 441 },
  { id: 'reasoning', label: '가치 · 결정의 이유', kind: 'value', group: 'clay', x: 737, y: 229 },
  { id: 'blog-writing', label: '기록 · 글의 초고', kind: 'source', group: 'clay', x: 905, y: 103 },
  { id: 'blog-work', label: '작업 · 블로그', kind: 'work', group: 'clay', x: 937, y: 345 },
  { id: 'try', label: '가치 · 직접 경험', kind: 'value', group: 'blue', x: 678, y: 412 },
  { id: 'home-work', label: '작업 · 홈 탐색', kind: 'work', group: 'blue', x: 882, y: 502 },
];

export const exampleEdges = [
  ['principle', 'publication', '이어지는 가치'], ['publication', 'workspace', '관련 기록'],
  ['publication', 'ordering', '구현 결정'], ['publication', 'devhub-work', '영향을 받는 작업'],
  ['ordering', 'devhub-work', '검증할 동작'], ['principle', 'reasoning', '이어지는 가치'],
  ['reasoning', 'blog-writing', '관련 기록'], ['reasoning', 'blog-work', '영향을 받는 작업'],
  ['principle', 'try', '이어지는 가치'], ['try', 'home-work', '영향을 받는 작업'],
].map(([from, to, relation]) => ({ from, to, relation }));
