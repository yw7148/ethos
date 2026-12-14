import { publicationValue, titleOnlyValue, recentWork } from './checks.mjs';
import { editable, initialNode, latest, neighbors, nodeById, nodeReference, parseNodeReference, taskContext } from './model.mjs';
import { createGraph } from './graph.mjs';

const $ = id => document.getElementById(id);
function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value) item.textContent = value;
  if (className) item.className = className;
  return item;
}
function button(label, onClick, className) {
  const item = element('button', label, className);
  item.type = 'button';
  item.addEventListener('click', onClick);
  return item;
}
function sourceView(source) {
  const block = element('div', '', 'source-view');
  if (!source) {
    block.append(element('p', '연결된 원문이 없습니다.', 'quiet'));
    return block;
  }
  if (source.href) {
    const link = element('a', source.title);
    link.href = source.href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    block.append(link);
  } else block.append(element('strong', source.title));
  if (source.quote) block.append(element('blockquote', source.quote));
  return block;
}

function memoReturn(params, demo) {
  if (demo || !params.has('returnTo')) return null;
  try {
    const url = new URL(params.get('returnTo'));
    if (url.origin === 'https://devhub.youngwon.me' && !url.username && !url.password) return url;
  } catch { /* An invalid return link is ignored. */ }
  return null;
}

function createSearch(toggle, panel, { getNodes, getText, chooseNode, demo }) {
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
    matches = text ? getNodes().filter(node => {
      if (byReference) return reference?.lab === demo && reference.id === node.id;
      const searchable = normalize(`${node.label} ${getText(node)}`);
      return terms.every(term => searchable.includes(term));
    }) : [];
    current = -1;
    query.removeAttribute('aria-activedescendant');
    list.hidden = !matches.length;
    query.setAttribute('aria-expanded', String(!list.hidden));
    empty.textContent = byReference && reference && reference.lab !== demo ? '이 지도에서 사용할 수 없는 참조입니다.'
      : text && !matches.length ? '검색 결과가 없습니다.' : '';
    list.replaceChildren(...matches.map((node, index) => {
      const option = element('li');
      option.id = `search-option-${index}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.append(element('strong', node.label), element('span', getText(node)));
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
  return { close, isComposing: () => composing };
}

export function startStudio({ state: initial, change, demo = false, lab }) {
  let state = initial;
  const params = new URLSearchParams(location.search);
  const mapUrl = new URL(location.href);
  mapUrl.search = '';
  mapUrl.hash = '';
  if (params.get('view') === 'home') {
    const home = element('main', '', 'map map-home');
    const open = element('a', demo ? '공개 실험실 지도 열기' : '작업실 지도 열기', 'outline');
    open.href = mapUrl.href;
    home.append(element('h1', 'Ethos', 'brand-wordmark'), open);
    $('app').replaceChildren(home);
    return;
  }
  const returnUrl = memoReturn(params, demo);
  const homeUrl = new URL(mapUrl);
  homeUrl.searchParams.set('view', 'home');
  const requested = () => new URLSearchParams(location.hash.slice(1)).get('node');
  let active = nodeById(state, requested())?.id ?? null;
  let taskId = nodeById(state, active ?? initialNode)?.taskIds[0] ?? recentWork;
  let typed, timer, writing, composing, busy;

  $('app').innerHTML = `
    <main class="map" aria-label="${demo ? '공개 실험실 가치 지도' : '작업실 가치 지도'}">
      <div id="stage" class="stage"><canvas aria-hidden="true"></canvas><div class="world"></div></div>
      <div class="map-identity">
        <a id="map-back" class="map-icon" aria-label="뒤로가기" title="뒤로가기">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6"/></svg>
        </a>
        <h1 class="brand-wordmark">Ethos</h1>
      </div>
      <button id="search-toggle" class="map-icon search-toggle" type="button" aria-label="문장 검색" title="문장 검색" aria-expanded="false" aria-controls="search-panel">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg>
      </button>
      <div id="search-panel" class="search-panel" role="search" aria-label="가치 지도" hidden>
        <input type="search" role="combobox" aria-label="문장이나 이름 검색" aria-autocomplete="list" aria-controls="search-results" aria-expanded="false" placeholder="문장이나 이름 검색" autocomplete="off" spellcheck="false">
        <ul id="search-results" role="listbox" aria-label="검색 결과" hidden></ul>
        <p class="search-empty" role="status"></p>
      </div>
      <div id="zoom" class="zoom" role="group" aria-label="지도 보기 설정">
        <button id="minus" type="button" aria-label="축소">−</button><button id="plus" type="button" aria-label="확대">+</button><button id="fit" type="button" class="fit">전체 보기</button>
      </div>
      <aside id="detail" class="detail" aria-labelledby="selected-label" hidden>
        <div class="detail-head">
          <div class="detail-title"><h2 id="selected-label"></h2><span id="draft-status" class="version"></span></div>
          <button id="close" class="close" type="button" aria-label="문장 상세 닫기">×</button>
        </div>
        <div class="detail-body">
          <div class="detail-actions">
            <button id="connect" type="button" class="outline">문장 연결</button>
            <div id="version-actions" class="version-actions"><button id="confirm" type="button" class="primary">문장 확정</button><button id="discard" type="button" class="ghost">편집 취소</button></div>
          </div>
          <p id="status" class="status" role="status"></p>
          <section class="connections" aria-labelledby="relations-heading"><h3 id="relations-heading">연결된 문장</h3><ul id="relations"></ul></section>
          <div id="source"></div>
          <div id="history"></div>
          <details id="context" class="context">
            <summary>작업 맥락과 검증</summary>
            <div class="context-header"><label for="task-picker" class="sr-only">작업 선택</label><select id="task-picker"></select></div>
            <div id="output"></div>
          </details>
          <div id="detail-links" class="detail-links" hidden>
            <a id="lab-link" hidden target="_blank" rel="noopener noreferrer">공개 실험실 ↗</a>
          </div>
        </div>
      </aside>
    </main>`;

  if (lab) {
    const link = $('lab-link');
    link.href = lab;
    link.hidden = false;
    $('detail-links').hidden = false;
  }
  const back = $('map-back');
  back.href = (returnUrl ?? homeUrl).href;
  back.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    perform(() => {
      // A fresh tab can still count its initial about:blank entry.
      const hasPrevious = history.length > 1 && (window.navigation?.canGoBack || document.referrer || history.length > 2);
      if (returnUrl) location.assign(returnUrl.href);
      else if (hasPrevious) history.back();
      else location.replace(homeUrl.href);
    });
  });

  const picker = $('task-picker');
  const detail = $('detail');
  const context = $('context');
  for (const task of state.tasks) picker.add(new Option(task.title, task.id));
  picker.addEventListener('change', () => { taskId = picker.value; renderContext(); });
  context.addEventListener('toggle', renderContext);

  const selected = () => nodeById(state, active);
  const textOf = node => typed?.id === node.id ? typed.text : editable(node).text;
  const search = createSearch($('search-toggle'), $('search-panel'), {
    getNodes: () => state.nodes,
    getText: textOf,
    chooseNode: id => select(id, { focus: true }),
    demo,
  });
  function controls() {
    const node = selected();
    if (!node) return;
    const version = latest(node);
    const isDraft = Boolean(node.draft || textOf(node).trim() !== version?.text);
    $('draft-status').textContent = isDraft ? '미확정' : `v${version.version} 확정`;
    $('draft-status').classList.toggle('draft', isDraft);
    $('version-actions').hidden = !isDraft;
    $('confirm').disabled = Boolean(busy || composing || !textOf(node).trim());
    $('discard').disabled = Boolean(busy || composing);
    $('connect').disabled = Boolean(busy || composing || !version);
    const words = document.querySelector('textarea.words');
    if (words) words.readOnly = Boolean(busy);
    const sample = document.querySelector('.example-action');
    if (sample) sample.hidden = node.id === publicationValue && isDraft;
  }
  function status(message = '', error = false) {
    $('status').textContent = message;
    $('status').classList.toggle('error', error);
  }
  function schedule() {
    clearTimeout(timer);
    if (!composing) timer = setTimeout(() => flush().catch(error => status(error.message, true)), 320);
  }
  function input(id, text) {
    typed = { id, text };
    controls();
    if (!busy) schedule();
  }
  async function flush() {
    clearTimeout(timer);
    if (composing) return;
    if (writing) {
      await writing;
      return flush();
    }
    const edit = typed;
    if (!edit) return;
    if (edit.text.trim() === editable(nodeById(state, edit.id)).text) {
      typed = null;
      return;
    }
    writing = change(state.revision, { type: 'draft', ...edit }).then(result => {
      state = result.state;
      if (typed === edit) typed = null;
      controls();
      renderContext();
      if (!busy) status('편집본을 저장했습니다.');
    });
    try { await writing; }
    finally { writing = null; }
  }

  const graph = createGraph($('stage'), { detail, zoomControls: $('zoom') }, {
    select,
    deselect,
    reference: id => nodeReference(id, demo),
    move: (id, x, y) => {
      if (composing || busy) { graph.render(state, active, textOf); return; }
      return perform(async () => {
        state = (await change(state.revision, { type: 'position', id, x, y })).state;
        graph.render(state, active, textOf);
      }, () => graph.render(state, active, textOf));
    },
    edit: input,
    compositionStart: () => { composing = true; clearTimeout(timer); controls(); },
    compositionEnd: (id, text) => { composing = false; input(id, text); },
    confirm: () => { if (!$('confirm').disabled && !$('version-actions').hidden) mutate({ type: 'confirm' }); },
  });

  async function perform(operation, onError) {
    if (composing || busy) return;
    busy = true;
    controls();
    status();
    try {
      await flush();
      await operation();
    } catch (error) {
      status(error.message, true);
      onError?.();
    } finally {
      busy = false;
      controls();
    }
  }
  function select(id, { focus = false, edit = false } = {}) {
    if (id === active && !focus && !edit) return;
    return perform(() => {
      active = id;
      if (!selected().taskIds.includes(taskId)) taskId = selected().taskIds[0] ?? taskId;
      render(focus ? 'focus' : 'select', edit);
    });
  }
  function deselect({ fit = false, restoreFocus = false } = {}) {
    if (!active) {
      if (fit) graph.fit();
      return;
    }
    return perform(() => {
      const previous = active;
      active = null;
      if (requested()) history.replaceState(null, '', location.pathname + location.search);
      context.open = false;
      render(fit ? 'initial' : undefined);
      if (restoreFocus) graph.focusButton(previous);
    });
  }
  function mutate(action, message) {
    const id = active;
    return perform(async () => {
      const result = await change(state.revision, { id, ...action });
      state = result.state;
      active = result.selected;
      render(action.type === 'connect' ? 'focus' : 'select', action.type === 'connect');
      if (action.type === 'confirm') status(`v${latest(selected()).version} 확정본을 저장했습니다.`);
      else if (message) status(message);
    });
  }
  $('confirm').addEventListener('click', () => mutate({ type: 'confirm' }));
  $('discard').addEventListener('click', () => mutate({ type: 'discard' }, '편집을 취소했습니다.'));
  $('connect').addEventListener('click', () => mutate({ type: 'connect', newId: `sentence-${crypto.randomUUID()}` }));
  $('close').addEventListener('click', event => deselect({ restoreFocus: event.detail === 0 }));
  $('minus').addEventListener('click', () => graph.zoom(1 / 1.24));
  $('plus').addEventListener('click', () => graph.zoom(1.24));
  $('fit').addEventListener('click', () => deselect({ fit: true }));

  window.addEventListener('hashchange', () => {
    const id = requested();
    if (nodeById(state, id)) select(id, { focus: true });
    else deselect();
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || composing || search.isComposing()) return;
    if (search.close(true)) {
      event.preventDefault();
      return;
    }
    if (!active) return;
    event.preventDefault();
    deselect({ restoreFocus: true });
  });
  const viewport = window.visualViewport;
  if (viewport) {
    const updateHeight = () => {
      if (viewport.scale !== 1) return;
      $('app').style.setProperty('--visible-height', `${viewport.height}px`);
    };
    viewport.addEventListener('resize', updateHeight);
    updateHeight();
  }
  window.addEventListener('beforeunload', event => {
    if (typed || writing) { event.preventDefault(); event.returnValue = ''; }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && typed) flush().catch(() => {});
  });

  function relations() {
    const list = $('relations');
    list.replaceChildren();
    for (const { node, relation } of neighbors(state, active)) {
      const link = button('', () => select(node.id, { focus: true }), 'relation');
      link.append(element('span', node.label), element('span', '↗', 'arrow'));
      link.title = `${relation} · ${textOf(node) || node.label}`;
      const item = element('li');
      item.append(link);
      list.append(item);
    }
  }
  function source() {
    const current = editable(selected()).source;
    const block = $('source');
    const head = element('h3', '원문');
    const details = element('details', '', 'source-edit');
    const form = element('form');
    for (const [name, label, max] of [['title', '원문 제목', 100], ['href', '주소 (선택)', 2000], ['quote', '인용 구절 (선택)', 500]]) {
      const field = element('label', label);
      const input = element(name === 'quote' ? 'textarea' : 'input');
      if (name === 'href') input.type = 'url';
      input.name = name;
      input.maxLength = max;
      input.required = name === 'title';
      input.value = current?.[name] ?? '';
      field.append(input);
      form.append(field);
    }
    const submit = element('button', '편집본에 연결', 'outline');
    submit.type = 'submit';
    form.append(submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      mutate({ type: 'draft', text: textOf(selected()), source: Object.fromEntries(new FormData(form)) }, '원문을 편집본에 연결했습니다.');
    });
    details.append(element('summary', current ? '원문 수정' : '원문 연결'), form);
    block.replaceChildren(head, sourceView(current), details);
  }
  function historyList() {
    const list = $('history');
    list.replaceChildren();
    if (!selected().versions.length) return;
    const details = element('details');
    details.append(element('summary', `확정 이력 (${selected().versions.length})`));
    for (const version of [...selected().versions].reverse()) {
      const entry = element('details', '', 'history-entry');
      const date = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(new Date(version.confirmedAt));
      entry.append(element('summary', `v${version.version} · ${date}`), element('p', version.text), sourceView(version.source));
      for (const link of version.links) entry.append(element('p', `${link.title} v${link.version} · ${link.text}`, 'quiet'));
      for (const task of version.tasks) {
        for (const criterion of task.criteria) entry.append(element('p', `${criterion.target} · ${criterion.criterion}`, 'quiet'));
      }
      details.append(entry);
    }
    list.append(details);
  }

  function renderContext() {
    if (!active || !context.open) return;
    picker.value = taskId;
    const data = taskContext(state, taskId);
    const value = element('div', '', 'reading');
    const right = element('div', '', 'coverage');
    const readingHead = element('div', '', 'reading-head');
    readingHead.append(element('h3', demo ? '작업이 읽는 확정본 예시' : 'MCP가 읽는 확정본'));
    const primary = data.primaryValue;
    if (primary) readingHead.append(element('span', `v${primary.version}`, 'version'));
    value.append(readingHead);
    if (primary) value.append(button(primary.text, () => select(primary.id, { focus: true }), 'quoted'));
    const pending = selected().draft && data.statements.some(statement => statement.id === active);
    if (pending) value.append(element('p', '미확정 편집이 있습니다. 확정하면 작업 맥락에 반영됩니다.', 'quiet'));
    const related = data.statements.filter(statement => statement.id !== primary?.id);
    if (related.length) {
      const list = element('details');
      list.append(element('summary', `함께 읽는 문장 (${related.length})`));
      for (const item of related) list.append(button(`${item.title} · v${item.version}`, () => select(item.id, { focus: true }), 'related-statement'));
      value.append(list);
    }
    if (primary?.id === publicationValue && primary.version === 1 && !nodeById(state, publicationValue).draft) {
      const sample = button('제목만 보여주는 예시 넣기', () => {
        perform(async () => {
          if (nodeById(state, publicationValue).draft) return;
          const result = await change(state.revision, { type: 'draft', id: publicationValue, text: titleOnlyValue });
          state = result.state;
          active = result.selected;
          render('focus', true);
          status('예시를 편집본에 넣었습니다.');
        });
      }, 'example-action');
      value.append(sample);
    }

    right.append(element('h3', '확인 기준과 검증 범위'));
    if (data.criteriaStatus === 'manual') {
      right.append(element('p', '이 문장에 연결된 자동 확인 기준이 없습니다. 연결된 결정과 원문을 읽고 직접 확인하세요.', 'quiet'));
    } else {
      const heading = element('p', data.recheck.length ? `${data.recheck.length}개 기준을 다시 확인해야 합니다.` : `예시 검증 v${data.verification.version}에서 ${data.verification.checks.length}개 기준을 확인했습니다.`, data.recheck.length ? 'attention' : 'verified');
      right.append(heading);
      if (data.recheck.length) {
        const list = element('ul', '', 'rechecks');
        for (const item of data.recheck) list.append(element('li', `${item.target} · ${item.criterion}`));
        right.append(list);
      }
      const details = element('details');
      details.append(element('summary', '예시 데이터와 검사 결과'));
      const checks = element('ul', '', 'check-results');
      for (const item of data.example.checks) {
        const label = `${item.examplePassed ? '통과' : '실패'} · ${item.title}`;
        const entry = element('li', '', item.examplePassed ? '' : 'attention');
        entry.append(element('strong', label), element('p', item.criterion));
        if (!item.previouslyCovered) entry.append(element('small', `v${data.verification.version} 검증 범위에 없던 기준`));
        checks.append(entry);
      }
      details.append(checks, element('p', '입력 기록 (생성일 최신순, 게시일 기준으로 노출)', 'quiet'));
      const records = element('ul', '', 'example-records');
      for (const record of data.example.records) {
        records.append(element('li', `${record.title} · 생성 ${record.createdAt} · ${record.publishedAt ? `게시 ${record.publishedAt}` : '비공개'}`));
      }
      details.append(records, element('p', '예시 공개 목록 응답', 'quiet'), element('pre', JSON.stringify(data.example.response, null, 2)),
        element('p', '예시 공개 홈 마크업', 'quiet'), element('pre', data.example.screen));
      right.append(details);
    }
    $('output').replaceChildren(value, right);
  }
  function render(placement, edit = false) {
    detail.hidden = !active;
    if (active) {
      $('selected-label').textContent = selected().label;
      controls();
      relations();
      source();
      historyList();
      renderContext();
      if (placement) detail.querySelector('.detail-body').scrollTop = 0;
    }
    graph.render(state, active, textOf, placement, edit);
    controls();
  }
  render(active ? 'focus' : 'initial');
}
