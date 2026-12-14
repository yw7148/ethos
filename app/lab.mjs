import { exampleEdges, exampleNodes } from '../data/map.mjs';
import { createGraph } from './graph.mjs';
import { cleanKeyword, directKeyword, exampleKeyword, needsClarification, rewrittenKeyword } from './lab-keywords.mjs';
import { parseNodeReference } from './node-reference.mjs';

const $ = id => document.getElementById(id);
function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value) item.textContent = value;
  if (className) item.className = className;
  return item;
}
function createSearch(toggle, panel, { nodes, chooseNode }) {
  const query = panel.querySelector('input');
  const list = panel.querySelector('ul');
  const empty = panel.querySelector('p');
  const normalize = value => value.normalize('NFKC').toLowerCase();
  let matches = [], current = -1, composing = false;

  function pointTo(index) {
    if (current >= 0) list.children[current].setAttribute('aria-selected', 'false');
    current = index;
    const option = list.children[index];
    option.setAttribute('aria-selected', 'true');
    query.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }

  function results() {
    const raw = query.value.trim();
    const byReference = raw.startsWith('ethos:');
    const reference = byReference && parseNodeReference(raw);
    const text = normalize(raw);
    const terms = text.split(/\s+/);
    matches = text ? nodes.filter(node => {
      if (byReference) return reference?.lab === true && reference.id === node.id;
      const searchable = normalize(node.keyword);
      return terms.every(term => searchable.includes(term));
    }) : [];
    current = -1;
    query.removeAttribute('aria-activedescendant');
    list.hidden = !matches.length;
    query.setAttribute('aria-expanded', String(!list.hidden));
    empty.textContent = byReference && reference && !reference.lab ? '이 지도에서 사용할 수 없는 참조입니다.'
      : text && !matches.length ? '검색 결과가 없습니다.' : '';
    list.replaceChildren(...matches.map((node, index) => {
      const option = element('li');
      option.id = `search-option-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = node.keyword;
      option.addEventListener('click', () => choose(node.id));
      return option;
    }));
    list.scrollTop = 0;
  }

  function close(restoreFocus = false) {
    if (panel.hidden) return false;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    query.setAttribute('aria-expanded', 'false');
    query.removeAttribute('aria-activedescendant');
    composing = false;
    if (restoreFocus) toggle.focus({ preventScroll: true });
    return true;
  }

  function choose(id) {
    if (composing) return;
    close(true);
    chooseNode(id);
  }

  toggle.addEventListener('click', () => {
    if (close(true)) return;
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    results();
    query.focus({ preventScroll: true });
    query.select();
  });
  query.addEventListener('input', event => {
    if (!composing && !event.isComposing) results();
  });
  query.addEventListener('compositionstart', () => { composing = true; });
  query.addEventListener('compositionend', () => { composing = false; results(); });
  query.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229 || composing || !matches.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const last = matches.length - 1;
      pointTo(event.key === 'ArrowDown' ? (current === last ? 0 : current + 1) : (current <= 0 ? last : current - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(matches[Math.max(0, current)].id);
    }
  });
  document.addEventListener('pointerdown', event => {
    if (!panel.contains(event.target) && !toggle.contains(event.target)) close();
  });
  return {
    close, isComposing: () => composing,
    refresh: () => { if (!panel.hidden && !composing) results(); },
  };
}

const storageKey = 'ethos-lab-keywords-v1';
let saved = {};
try { saved = JSON.parse(sessionStorage.getItem(storageKey)) ?? {}; }
catch { /* Storage may be disabled in this browser. */ }
const defaults = new Map(exampleNodes.map(node => [
  node.id, node.id === 'principle' ? '당연한 일' : node.id === 'workspace' ? '나만의 메모' : node.label.split(' · ').at(-1),
]));
const nodes = exampleNodes.map(node => ({ ...node, keyword: cleanKeyword(saved[node.id]?.keyword) ?? defaults.get(node.id) }));
const earlier = new Map(nodes.map(node => [node.id, cleanKeyword(saved[node.id]?.earlier)]));
const drafts = new Map();
const feedback = new Map();
const pending = new Set();
let active, composing = false, imeEnter = false;

$('app').innerHTML = `
  <main class="map" aria-label="Ethos 실험실">
    <div id="stage" class="stage"><canvas aria-hidden="true"></canvas><div class="world"></div></div>
    <div class="map-identity">
      <a id="map-back" class="map-icon" aria-label="뒤로가기" title="뒤로가기">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>
      </a>
      <h1 class="brand-wordmark">Ethos</h1>
    </div>
    <button id="search-toggle" class="map-icon search-toggle" type="button" aria-label="키워드 검색" title="키워드 검색" aria-expanded="false" aria-controls="search-panel">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg>
    </button>
    <div id="search-panel" class="search-panel" role="search" aria-label="가치 구름" hidden>
      <input type="search" role="combobox" aria-label="키워드나 실험실 ID 검색" aria-autocomplete="list" aria-controls="search-results" aria-expanded="false" placeholder="키워드나 실험실 ID 검색" autocomplete="off" spellcheck="false">
      <ul id="search-results" role="listbox" aria-label="검색 결과" hidden></ul>
      <p class="search-empty" role="status"></p>
    </div>
    <div id="zoom" class="zoom" role="group" aria-label="지도 보기 설정">
      <button id="minus" type="button" aria-label="축소">−</button><button id="plus" type="button" aria-label="확대">+</button><button id="fit" type="button" class="fit">전체 보기</button>
    </div>
    <form id="composer" class="composer" aria-label="실험실 키워드 바꾸기">
      <div class="composer-feedback">
        <span id="rewrite-status" role="status"></span>
        <button id="example" type="button" hidden></button>
        <button id="undo" type="button" hidden>되돌리기</button>
      </div>
      <span id="target" class="composer-target" hidden></span>
      <input id="prompt" type="text" aria-label="키워드 변경 요청" maxlength="180" placeholder="키워드를 골라 바꿔 보세요" autocomplete="off" disabled>
      <button id="send" class="send" type="submit" aria-label="변경 요청 보내기" title="보내기" disabled>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 18V6m-5 5 5-5 5 5"/></svg>
      </button>
    </form>
  </main>`;

const composer = $('composer');
const prompt = $('prompt');
const target = $('target');
const send = $('send');
const example = $('example');
const undo = $('undo');
const selected = () => nodes.find(node => node.id === active);
const graph = createGraph($('stage'), { composer, zoomControls: $('zoom'), nodes, edges: exampleEdges, onSelect: select });
const search = createSearch($('search-toggle'), $('search-panel'), { nodes, chooseNode: select });

function renderComposer() {
  const node = selected();
  const busy = pending.has(active);
  const message = feedback.get(active);
  const suggestion = !busy && message?.request === prompt.value ? message?.example : null;
  target.hidden = !node;
  target.textContent = node?.keyword ?? '';
  target.title = target.textContent;
  prompt.disabled = !node;
  prompt.placeholder = node ? '어떻게 바꿀까요?' : '키워드를 골라 바꿔 보세요';
  send.disabled = !node || busy || composing || !prompt.value.trim();
  $('rewrite-status').textContent = busy ? 'Ethos AI가 이름을 생각하는 중…' : message?.status ?? '';
  example.hidden = !suggestion;
  example.disabled = composing;
  example.textContent = suggestion ? `예시 적용 · ${suggestion}` : '';
  undo.hidden = !earlier.get(active);
  undo.disabled = busy;
}

function select(id) {
  if (active !== id) {
    active = id;
    prompt.value = drafts.get(id) ?? '';
  }
  graph.select(id);
  renderComposer();
}

function fit() {
  select(null);
  graph.fit();
}

function save() {
  const changes = Object.fromEntries(nodes.filter(node => node.keyword !== defaults.get(node.id) || earlier.get(node.id))
    .map(node => [node.id, { keyword: node.keyword, earlier: earlier.get(node.id) }]));
  try { sessionStorage.setItem(storageKey, JSON.stringify(changes)); }
  catch { /* The tab remains editable when storage is disabled. */ }
}

function setDraft(id, value) {
  if (value) drafts.set(id, value);
  else drafts.delete(id);
  if (active === id && prompt.value !== value) prompt.value = value;
}

function change(node, keyword, source) {
  if (keyword !== node.keyword) {
    earlier.set(node.id, node.keyword);
    node.keyword = keyword;
    graph.update(node.id, keyword);
    search.refresh();
    save();
    feedback.set(node.id, { status: source });
  } else feedback.set(node.id, { status: '이미 사용 중인 이름이에요.' });
}

async function requestRewrite(keyword, request) {
  try {
    const response = await fetch('./api/rewrite', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(35_000),
      body: JSON.stringify({ keyword, prompt: request }),
    });
    if (!response.ok) return null;
    const result = await response.json();
    return result.source === 'qwen' ? rewrittenKeyword(result.keyword, keyword, request) : null;
  } catch { return null; }
}

composer.addEventListener('submit', async event => {
  event.preventDefault();
  const node = selected();
  const draft = prompt.value;
  const request = draft.trim();
  if (!node || !request || composing || imeEnter || pending.has(node.id)) return;
  const direct = directKeyword(request);
  if (direct) {
    setDraft(node.id, '');
    change(node, direct, '이름을 직접 바꿨어요.');
    renderComposer();
    return;
  }
  if (needsClarification(request)) {
    feedback.set(node.id, { status: '새 이름이나 원하는 느낌을 적어 주세요.' });
    renderComposer();
    return;
  }
  pending.add(node.id);
  renderComposer();
  const fromModel = await requestRewrite(node.keyword, request);
  pending.delete(node.id);
  if (fromModel) {
    if (drafts.get(node.id) === draft) setDraft(node.id, '');
    change(node, fromModel, 'Ethos AI가 바꿨어요.');
  } else {
    feedback.set(node.id, {
      status: 'Ethos AI가 바꾸지 못했어요. 다시 보내 주세요.',
      request: draft,
      example: exampleKeyword(node.id, request),
    });
  }
  renderComposer();
});

example.addEventListener('click', () => {
  const node = selected();
  const message = feedback.get(active);
  if (!node || composing || pending.has(active) || !message?.example || message.request !== prompt.value) return;
  setDraft(node.id, '');
  change(node, message.example, '예시를 적용했어요.');
  renderComposer();
});

undo.addEventListener('click', () => {
  const node = selected();
  const previous = earlier.get(active);
  if (!node || !previous || pending.has(active)) return;
  node.keyword = previous;
  earlier.delete(active);
  graph.update(node.id, previous);
  search.refresh();
  feedback.set(active, { status: '되돌렸어요.' });
  save();
  renderComposer();
});
prompt.addEventListener('input', () => {
  setDraft(active, prompt.value);
  renderComposer();
});
prompt.addEventListener('compositionstart', () => { composing = true; renderComposer(); });
prompt.addEventListener('compositionend', () => {
  composing = false;
  setDraft(active, prompt.value);
  renderComposer();
});
prompt.addEventListener('keydown', event => {
  if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229 || composing)) {
    imeEnter = true;
    setTimeout(() => { imeEnter = false; }, 0);
  }
});
$('minus').addEventListener('click', () => graph.zoom(1 / 1.24));
$('plus').addEventListener('click', () => graph.zoom(1.24));
$('fit').addEventListener('click', fit);
const back = $('map-back');
back.href = new URL('.', location.href).href;
back.addEventListener('click', event => {
  if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  if (history.length > 1 && (window.navigation?.canGoBack || document.referrer || history.length > 2)) history.back();
  else fit();
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || composing || search.isComposing()) return;
  if (search.close(true)) event.preventDefault();
  else if (active) {
    event.preventDefault();
    select(null);
  }
});

const viewport = window.visualViewport;
if (viewport) {
  const updateHeight = () => {
    if (viewport.scale === 1) $('app').style.setProperty('--visible-height', `${viewport.height}px`);
  };
  viewport.addEventListener('resize', updateHeight);
  updateHeight();
}
