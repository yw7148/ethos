import { publicRecordValue, recentWork } from '../app/checks.mjs';
import { createState } from '../app/model.mjs';
import { exampleEdges, exampleNodes } from './map.mjs';

const blog = 'blog-decision-summary';
const home = 'home-lab-entry';

const tasks = [
  { id: recentWork, title: 'DevHub 공개 홈에 최근 작업 3개 표시', anchor: 'publication' },
  { id: blog, title: '블로그 글에 결정 요약 추가', anchor: 'reasoning' },
  { id: home, title: '홈에서 실험실로 바로 이동', anchor: 'try' },
];

const examples = {
  'principle': { taskIds: [recentWork, blog, home],
    text: '당연한 일이 당연하게 이루어지도록',
    source: { title: 'Ethos README', href: 'https://github.com/yw7148/ethos#ethos', quote: '당연한 일이 당연하게 이루어지도록' } },
  'publication': { taskIds: [recentWork],
    text: publicRecordValue,
    source: { title: 'Ethos README · 첫 실험 초안', href: 'https://github.com/yw7148/ethos#첫-실험-초안', quote: publicRecordValue } },
  'workspace': { taskIds: [recentWork],
    text: '작업실에 적은 메모는 게시하기 전까지 나만 읽을 수 있다.',
    source: { title: '작업실 메모 예시', href: '', quote: '작성과 게시를 별도 동작으로 둔다.' } },
  'ordering': { taskIds: [recentWork],
    text: '공개한 기록을 먼저 고르고, 그중 최신 세 개를 뽑는다.',
    source: { title: 'Ethos README · 구현 예시', href: 'https://github.com/yw7148/ethos#첫-실험-초안', quote: '방문자가 볼 수 있는 기록을 먼저 고르고, 그 안에서 최신 세 개를 뽑는다.' } },
  'devhub-work': { taskIds: [recentWork],
    text: '글 하나를 비공개로 돌리면 공개 홈에서도 사라져야 한다.',
    source: { title: '공개 홈 검증 예시', href: 'https://github.com/yw7148/ethos#첫-실험-초안', quote: '하나를 비공개로 돌리면 한 개만 남는다.' } },
  'reasoning': { taskIds: [blog],
    text: '무엇을 바꿨는지와 함께 왜 그렇게 결정했는지도 남긴다.' },
  'blog-writing': { taskIds: [blog],
    text: '요약에 담지 못한 제약은 본문에서 다시 찾을 수 있게 한다.',
    source: { title: '블로그 초고 예시', href: '', quote: '선택한 이유는 요약에, 그때 검토한 제약은 본문에 적는다.' } },
  'blog-work': { taskIds: [blog],
    text: '글의 요약에서 실제로 확인한 결과까지 따라갈 수 있다.' },
  'try': { taskIds: [home],
    text: '설명을 읽다가 곧바로 써볼 수 있게 한다.' },
  'home-work': { taskIds: [home],
    text: '체험할 수 있는 실험은 홈에서 바로 연다.' },
};

export function exampleMap() {
  const nodes = exampleNodes.map(node => ({ ...node, ...examples[node.id] }));
  return createState(structuredClone(nodes), structuredClone(exampleEdges), structuredClone(tasks));
}
