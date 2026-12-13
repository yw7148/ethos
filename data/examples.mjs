import { publicRecordValue, recentWork } from '../app/checks.mjs';
import { createState } from '../app/model.mjs';

const blog = 'blog-decision-summary';
const home = 'home-lab-entry';

const tasks = [
  { id: recentWork, title: 'DevHub 공개 홈에 최근 작업 3개 표시', anchor: 'publication' },
  { id: blog, title: '블로그 글에 결정 요약 추가', anchor: 'reasoning' },
  { id: home, title: '홈에서 실험실로 바로 이동', anchor: 'try' },
];

const examples = [
  { id: 'principle', label: 'youngwon.me', kind: 'principle', group: 'green', x: 509, y: 91, taskIds: [recentWork, blog, home],
    text: '당연한 일이 당연하게 이루어지도록',
    source: { title: 'Ethos README', href: 'https://github.com/yw7148/ethos#ethos', quote: '당연한 일이 당연하게 이루어지도록' } },
  { id: 'publication', label: '가치 · 공개 선택권', kind: 'value', group: 'green', x: 371, y: 255, taskIds: [recentWork],
    text: publicRecordValue,
    source: { title: 'Ethos README · 첫 실험 초안', href: 'https://github.com/yw7148/ethos#첫-실험-초안', quote: publicRecordValue } },
  { id: 'workspace', label: '기록 · 작업실의 메모', kind: 'source', group: 'sage', x: 140, y: 139, taskIds: [recentWork],
    text: '작업실에 적은 메모는 게시하기 전까지 나만 읽을 수 있다.',
    source: { title: '작업실 메모 예시', href: '', quote: '작성과 게시를 별도 동작으로 둔다.' } },
  { id: 'ordering', label: '결정 · 공개 범위', kind: 'decision', group: 'green', x: 139, y: 364, taskIds: [recentWork],
    text: '공개한 기록을 먼저 고르고, 그중 최신 세 개를 뽑는다.',
    source: { title: 'Ethos README · 구현 예시', href: 'https://github.com/yw7148/ethos#첫-실험-초안', quote: '방문자가 볼 수 있는 기록을 먼저 고르고, 그 안에서 최신 세 개를 뽑는다.' } },
  { id: 'devhub-work', label: '작업 · DevHub 공개 홈', kind: 'work', group: 'blue', x: 418, y: 441, taskIds: [recentWork],
    text: '글 하나를 비공개로 돌리면 공개 홈에서도 사라져야 한다.',
    source: { title: '공개 홈 검증 예시', href: 'https://github.com/yw7148/ethos#첫-실험-초안', quote: '하나를 비공개로 돌리면 한 개만 남는다.' } },
  { id: 'reasoning', label: '가치 · 결정의 이유', kind: 'value', group: 'clay', x: 737, y: 229, taskIds: [blog],
    text: '무엇을 바꿨는지와 함께 왜 그렇게 결정했는지도 남긴다.' },
  { id: 'blog-writing', label: '기록 · 글의 초고', kind: 'source', group: 'clay', x: 905, y: 103, taskIds: [blog],
    text: '요약에 담지 못한 제약은 본문에서 다시 찾을 수 있게 한다.',
    source: { title: '블로그 초고 예시', href: '', quote: '선택한 이유는 요약에, 그때 검토한 제약은 본문에 적는다.' } },
  { id: 'blog-work', label: '작업 · 블로그', kind: 'work', group: 'clay', x: 937, y: 345, taskIds: [blog],
    text: '글의 요약에서 실제로 확인한 결과까지 따라갈 수 있다.' },
  { id: 'try', label: '가치 · 직접 경험', kind: 'value', group: 'blue', x: 678, y: 412, taskIds: [home],
    text: '설명을 읽다가 곧바로 써볼 수 있게 한다.' },
  { id: 'home-work', label: '작업 · 홈 탐색', kind: 'work', group: 'blue', x: 882, y: 502, taskIds: [home],
    text: '체험할 수 있는 실험은 홈에서 바로 연다.' },
];

const edges = [
  ['principle', 'publication', '이어지는 가치'], ['publication', 'workspace', '관련 기록'],
  ['publication', 'ordering', '구현 결정'], ['publication', 'devhub-work', '영향을 받는 작업'],
  ['ordering', 'devhub-work', '검증할 동작'], ['principle', 'reasoning', '이어지는 가치'],
  ['reasoning', 'blog-writing', '관련 기록'], ['reasoning', 'blog-work', '영향을 받는 작업'],
  ['principle', 'try', '이어지는 가치'], ['try', 'home-work', '영향을 받는 작업'],
].map(([from, to, relation]) => ({ from, to, relation }));

export function exampleMap() {
  return createState(structuredClone(examples), structuredClone(edges), structuredClone(tasks));
}
