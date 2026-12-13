export const publicRecordValue = '내가 직접 공개한 기록만 방문자에게 보여준다.';
export const titleOnlyValue = '내가 직접 공개한 기록 중 제목만 방문자에게 보여준다.';
export const recentWork = 'devhub-recent-work';
export const publicationValue = 'publication';

const records = [
  { id: 'memo', publishedAt: null, createdAt: '2026-11-14', title: '공개 전 탐색 메모', body: '아직 게시하지 않은 예시 메모' },
  { id: 'search', publishedAt: '2026-11-13', createdAt: '2026-11-08', title: '검색에서 빈 상태 다듬기', body: '결과가 없을 때 검색 도움말을 보여준다.' },
  { id: 'index', publishedAt: '2026-11-10', createdAt: '2026-11-09', title: '작업 목록에 날짜 표시', body: '글이 게시된 날짜를 제목 아래에 표시한다.' },
];

// The example implementation filters before limiting, but still includes body text.
function exampleResponse(entries) {
  return entries.filter(record => record.publishedAt)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 3)
    .map(({ id, title, body }) => ({ id, title, body }));
}

const escapeHtml = value => value.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]);
function exampleScreen(response) {
  return `<ul>${response.map(({ title, body }) => `<li><h3>${escapeHtml(title)}</h3><p>${escapeHtml(body)}</p></li>`).join('')}</ul>`;
}

const sameOrder = (items, expected) => JSON.stringify(items.map(item => item.id)) === JSON.stringify(expected);
const catalog = {
  'published-first': {
    title: '공개 기록만 최신순으로 남긴다', target: '공개 목록 API',
    criterion: '더 최근에 만든 비공개 메모를 빼고, 공개 글 두 개를 게시일 최신순으로 보여준다.',
    run: () => sameOrder(exampleResponse(records), ['search', 'index']),
  },
  'unpublishing': {
    title: '게시 취소를 목록에 반영한다', target: '공개 목록 API',
    criterion: '글 하나를 비공개로 돌리면 나머지 공개 글 하나만 목록에 남는다.',
    run: () => sameOrder(exampleResponse(records.map(record => record.id === 'search' ? { ...record, publishedAt: null } : record)), ['index']),
  },
  'latest-three': {
    title: '공개 기록을 최대 세 개로 제한한다', target: '공개 목록 API',
    criterion: '공개 글이 네 개면 그중 게시일이 가장 최근인 세 개만 남는다.',
    run: () => sameOrder(exampleResponse([...records,
      { id: 'older', publishedAt: '2026-11-08', title: '메뉴 손보기', body: '키보드로 메뉴 항목에 다가갈 수 있다.' },
      { id: 'oldest', publishedAt: '2026-11-07', title: '빈 목록 정리', body: '목록이 비어 있을 때 안내 문구를 더했다.' },
    ]), ['search', 'index', 'older']),
  },
  'response-fields': {
    title: '목록 응답에서 제목만 전달한다', target: '공개 목록 API',
    criterion: '목록의 각 항목에 제목과 식별자만 남기고 본문 필드를 제외한다.',
    run: () => exampleResponse(records).every(item => Object.keys(item).every(key => ['id', 'title'].includes(key))),
  },
  'screen-body': {
    title: '홈 화면에서 제목만 보여준다', target: '공개 홈 화면',
    criterion: '공개 글의 제목이 화면에 나타나고 본문 문장이 화면에 나타나지 않는다.',
    run: () => {
      const response = exampleResponse(records);
      const screen = exampleScreen(response);
      return response.every(({ title, body }) => screen.includes(escapeHtml(title)) && !screen.includes(escapeHtml(body)));
    },
  },
};

const visibilityChecks = ['published-first', 'unpublishing', 'latest-three'];

export function criteriaFor(task, nodeId, text) {
  if (task.id !== recentWork || nodeId !== publicationValue) return [];
  const sentence = text.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/[.!]$/, '');
  let ids = [];
  if (/^내가 직접 공개한 기록만 (?:방문자에게 )?보여준다$/.test(sentence)) ids = visibilityChecks;
  if (/^내가 직접 공개한 기록(?: 중|에서) 제목만 (?:방문자에게 )?보여준다$/.test(sentence)) ids = [...visibilityChecks, 'response-fields', 'screen-body'];
  return ids.map(id => {
    const { title, target, criterion } = catalog[id];
    return { id, title, target, criterion };
  });
}

export function evaluateExample(criteria, evidence) {
  return {
    checks: criteria.map(criterion => ({
      ...criterion,
      previouslyCovered: evidence.some(test => test.id === criterion.id && test.criterion === criterion.criterion && test.target === criterion.target),
      examplePassed: catalog[criterion.id].run(),
    })),
    records: records.map(({ id, title, createdAt, publishedAt }) => ({ id, title, createdAt, publishedAt }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    response: exampleResponse(records),
    screen: exampleScreen(exampleResponse(records)),
  };
}
