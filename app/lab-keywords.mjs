const warmExamples = {
  principle: '서로를 위한 당연함',
  publication: '편안하게 고르는 공개',
  workspace: '나만의 작은 메모',
  ordering: '편안한 공개 범위',
  'devhub-work': '다정한 공개 홈',
  reasoning: '선택을 이해하는 마음',
  'blog-writing': '마음을 담는 초고',
  'blog-work': '함께 읽는 글',
  try: '편하게 해보는 경험',
  'home-work': '따뜻한 첫걸음',
};

export function cleanKeyword(value) {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const keyword = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  return Array.from(keyword).length <= 24 && /[\p{L}\p{N}]/u.test(keyword) ? keyword : null;
}

export function directKeyword(request) {
  const quoted = request.match(/^[“"‘']([^”"’']+)[”"’'](?:\s*(?:으?로)?\s*(?:바꿔\s*줘|바꿔\s*주세요|변경해\s*줘))?[.!]?$/u);
  if (quoted) return cleanKeyword(quoted[1]);
  const replacement = request.match(/^(.+?)으?로\s*(?:바꿔(?:\s*줘|\s*주세요)?|변경해(?:\s*줘|\s*주세요)?|고쳐(?:\s*줘|\s*주세요)?)[.!]?$/u);
  if (replacement) {
    const name = replacement[1].replace(/^(?:이|현재)\s*(?:키워드|이름)(?:를|을)\s*/u, '');
    if (!/^(?:더\s|좀\s|영어$|한국어$|한글$|일본어$|새롭게$|다르게$)/u.test(name)) return cleanKeyword(name);
  }
  if (/바꿔|변경|고쳐|줄여|늘려|표현해|다듬|길게|어떻게|(?:하게|스럽게)[.!]?$/u.test(request)) return null;
  return cleanKeyword(request);
}

export function exampleKeyword(id, request) {
  return /따뜻|다정|부드럽/u.test(request) ? warmExamples[id] ?? null : null;
}
