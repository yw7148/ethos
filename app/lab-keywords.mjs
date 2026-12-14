export function cleanKeyword(value) {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}]/u.test(value)) return null;
  const keyword = value.normalize('NFC').trim().replace(/\s+/g, ' ');
  return Array.from(keyword).length <= 24 && /[\p{L}\p{N}]/u.test(keyword) ? keyword : null;
}

const rename = /^(.*?)(으?로\s*)?(?:(?:바꿔|바꾸어|변경해|고쳐|수정해|지정해|정해)(?:\s*(?:줘(?:요)?|주세요|주십시오|줄래(?:요)?))?|해\s*(?:줘(?:요)?|주세요|주십시오|줄래(?:요)?))$/u;
const currentName = /^(?:(?:이|현재)\s*)?(?:키워드|이름|제목)(?:를|을)\s*/u;
const nameField = /^(?:새\s*)?(?:키워드|이름|제목)(?:(?:은|는)\s+|\s*:\s*)(.+)$/u;
const contrast = /\s+말고(?:\s*,)?\s+/u;
const vague = /^(?:다시|또|한\s*번|좀\s*더|더|좀|그냥|알아서|적당히|아무거나|이거|저거|그거|이렇게|저렇게|그렇게|다르게|새롭게|다른\s*(?:것|거|걸|이름|키워드)|새\s*(?:이름|키워드)|이름|키워드|수정|변경|추천)$/u;
const language = /^(?:한국어|한글|우리말|영어|영문|일본어|중국어|프랑스어|독일어|스페인어|다른\s*언어)(?:\s+(?:이름|말|표현|단어|문구))?$/u;
const manner = /^(?:명사구?|한\s*(?:단어|문장)|[두세네]\s*(?:단어|글자)|존댓말|반말)$|(?:^|\s)(?:느낌|분위기|말투|어조|문체|스타일|톤|뉘앙스|쪽|(?:다른|같은|쉬운|짧은|따뜻한|다정한|부드러운|친근한|자연스러운|좋은)\s*(?:이름|말|표현|단어|문구))$/u;
const editInstruction = /(?:바꿔|바꾸어|변경해|고쳐|수정해|줄여|늘려|다듬어|표현해|번역해|추천해|만들어)(?:\s*(?:봐|보세요|줄래|볼까))?$/u;
const instructionEnd = /(?:하게|스럽게|르게|볍게|럽게|짧게|길게|좋게|쉽게|예쁘게|크게|작게|간단히|명확히|자연히|줘(?:요|\s*봐)?|주세요|주십시오|해\s*봐|해\s*볼까|어때(?:요)?|싶어(?:요)?|좋겠어(?:요)?|입니다|이에요|예요)$/u;
const englishInstruction = /^(?:please\b|(?:make|change|rewrite|rename|shorten|translate)\s|(?:try again|again)$)/iu;
const quotedName = /^"([^"]+)"$|^“([^”]+)”$|^'([^']+)'$|^‘([^’]+)’$/u;

function withoutEnding(value) {
  return value.replace(/[.!?…。？！]+$/u, '').trimEnd();
}

function isInstruction(value) {
  const phrase = withoutEnding(value);
  const method = phrase.replace(/으?로$/u, '');
  return /[?!…。？！:]/u.test(value) || /(?:^|\s)말고(?:\s|$)/u.test(phrase)
    || vague.test(phrase) || language.test(method) || manner.test(method)
    || /^(?:더|좀|조금|약간)\s+.+로$/u.test(phrase)
    || editInstruction.test(phrase) || instructionEnd.test(phrase) || englishInstruction.test(phrase);
}

function explicitName(target, replacement, field) {
  const literal = target.match(quotedName);
  const name = literal ? target : target.split(contrast).at(-1);
  const quoted = literal ?? name.match(quotedName);
  if (quoted) return quoted.slice(1).find(Boolean);
  if (replacement && !replacement[2] && !field && name === target) return null;
  if (!name || isInstruction(name)) return null;
  return field || replacement || name !== target || cleanKeyword(name) ? name : null;
}

export function rewrittenKeyword(value, original, request) {
  if (!value || cleanKeyword(value) !== value) return null;
  const text = withoutEnding(request);
  const replacement = text.match(rename);
  const field = text.match(nameField)?.[1];
  const target = (field ?? (replacement ? replacement[1].replace(currentName, '') : text)).trim();
  if (!target || vague.test(target)) return null;
  // A requested name is only an equality check. The result always comes from the model.
  const expected = explicitName(target, replacement, field);
  if (expected !== null) return value === cleanKeyword(expected) ? value : null;
  if (quotedName.test(value) || isInstruction(value)) return null;
  const comparable = text => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\s]/gu, '');
  const candidate = comparable(value);
  return candidate === comparable(original) || candidate === comparable(request) ? null : value;
}
