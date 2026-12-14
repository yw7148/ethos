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

const rename = /^(.*?)(으?로\s*)?(?:바꿔|바꾸어|변경해|고쳐|수정해)(?:\s*(?:줘(?:요)?|주세요|주십시오))?[.!?…。？！]*$/u;
const currentName = /^(?:(?:이|현재)\s*)?(?:키워드|이름)(?:를|을)\s*/u;
const vague = /^(?:다시|또|한\s*번|좀\s*더|더|좀|그냥|알아서|적당히|아무거나|이거|저거|그거|이렇게|저렇게|그렇게|다르게|새롭게|다른\s*(?:것|거|걸|이름|키워드)|새\s*(?:이름|키워드)|이름|키워드|수정|변경|추천)$/u;
const language = /^(?:한국어|한글|우리말|영어|영문|일본어|중국어|프랑스어|독일어|스페인어|다른\s*언어)(?:\s+(?:이름|말|표현|단어|문구))?$/u;
const manner = /^(?:명사구?|한\s*(?:단어|문장)|[두세네]\s*(?:단어|글자)|존댓말|반말)$|(?:^|\s)(?:느낌|말투|문체|스타일|톤|뉘앙스|쪽|(?:다른|같은|쉬운|짧은|따뜻한|다정한|부드러운|친근한|자연스러운|좋은)\s*(?:이름|말|표현|단어|문구))$/u;
const editInstruction = /(?:바꿔|바꾸어|변경해|고쳐|수정해|줄여|늘려|다듬어|표현해|번역해|추천해|만들어)(?:\s*(?:봐|보세요|줄래|볼까))?$/u;
const instructionEnd = /(?:하게|스럽게|르게|볍게|럽게|짧게|길게|좋게|쉽게|예쁘게|크게|작게|간단히|명확히|자연히|줘(?:요|\s*봐)?|주세요|주십시오|해\s*봐|해\s*볼까|어때(?:요)?|싶어(?:요)?|좋겠어(?:요)?)$/u;
const englishInstruction = /^(?:please\b|(?:make|change|rewrite|rename|shorten|translate)\s|(?:try again|again)$)/iu;
const quotedName = /^"([^"]+)"$|^“([^”]+)”$|^'([^']+)'$|^‘([^’]+)’$/u;

function withoutEnding(value) {
  return value.replace(/[.!?…。？！]+$/u, '').trimEnd();
}

export function needsClarification(request) {
  const target = (request.match(rename)?.[1] ?? withoutEnding(request)).replace(currentName, '').trim();
  return !target || vague.test(target);
}

function nameKeyword(value) {
  const keyword = cleanKeyword(value);
  if (!keyword || /[?!…。？！:]/u.test(keyword) || quotedName.test(keyword)) return null;
  const phrase = withoutEnding(keyword);
  const method = phrase.replace(/으?로$/u, '');
  if (language.test(method) || manner.test(method) || vague.test(phrase)) return null;
  return editInstruction.test(phrase) || instructionEnd.test(phrase) || englishInstruction.test(phrase) ? null : keyword;
}

export function directKeyword(request) {
  const replacement = request.match(rename);
  const title = replacement ? replacement[1].replace(currentName, '').trim() : request;
  const quoted = withoutEnding(title).match(quotedName);
  if (quoted) return cleanKeyword(quoted.slice(1).find(Boolean));
  // A method or language before a rename verb describes how to rewrite.
  if (replacement && !replacement[2]) return null;
  return nameKeyword(title);
}

export function rewrittenKeyword(value, original, request) {
  const keyword = nameKeyword(value);
  const comparable = text => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu, '');
  if (!keyword) return null;
  const candidate = comparable(keyword);
  return candidate === comparable(original) || candidate === comparable(request) ? null : keyword;
}

export function exampleKeyword(id, request) {
  return /따뜻|다정|부드럽/u.test(request) ? warmExamples[id] ?? null : null;
}
