const colors = {
  green: { ink: '#2d5745', mist: '#9dbca2', light: '#d3dcae' },
  sage: { ink: '#546548', mist: '#b9c5a1', light: '#e0e0bf' },
  clay: { ink: '#70513d', mist: '#d3b6a2', light: '#e3cfab' },
  blue: { ink: '#395e63', mist: '#a4bfc2', light: '#c5d6bf' },
};

// Reflow the example's starting positions in portrait while retaining saved moves.
const portraitAnchors = {
  principle: [509, 91, 0, -65],
  publication: [371, 255, -101, -201],
  workspace: [140, 139, -103, -325],
  ordering: [139, 364, -102, 74],
  'devhub-work': [418, 441, -100, 307],
  reasoning: [737, 229, 101, -201],
  'blog-writing': [905, 103, 102, -325],
  'blog-work': [937, 345, 103, 74],
  try: [678, 412, 101, 207],
  'home-work': [882, 502, 102, 327],
};

function part(tag, className, text) {
  const item = document.createElement(tag);
  item.className = className;
  if (text) item.textContent = text;
  return item;
}

function clue(node, text) {
  if (node.kind === 'principle') return text;
  if (node.label === '연결 문장' && text) {
    const letters = Array.from(text);
    return letters.length > 17 ? letters.slice(0, 16).join('').trimEnd() + '…' : text;
  }
  return node.label.replace(/^[^·]+ · /, '');
}

function referenceControl(reference) {
  const copy = part('button', 'copy-id', 'ID 복사');
  copy.type = 'button';
  copy.setAttribute('aria-label', 'ID 복사');
  const feedback = part('span', 'sr-only');
  feedback.setAttribute('role', 'status');
  const manual = part('input', 'manual-id');
  manual.readOnly = true;
  manual.hidden = true;
  manual.value = reference;
  manual.setAttribute('aria-label', '수동 복사용 Ethos ID');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(reference);
      manual.hidden = true;
      copy.textContent = 'ID 복사됨';
      feedback.textContent = 'ID를 복사했습니다.';
    } catch {
      if (!manual.isConnected) return;
      manual.hidden = false;
      manual.focus({ preventScroll: true });
      manual.select();
      feedback.textContent = '자동 복사에 실패했습니다. 선택한 ID를 수동으로 복사하세요.';
    }
  });
  return { copy, manual, feedback };
}

export function createGraph(stage, { detail, zoomControls }, callbacks) {
  const world = stage.querySelector('.world');
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const pointers = new Map();
  let state, active, keyboard, drag, pinch, portrait, stretch;
  let anchor = 14;
  let overviewScale = 1;
  let offsets = new Map();
  let mode = 'overview';
  let view = { x: 0, y: 0, scale: 1 };
  let boxes = new Map();
  let positions = new Map();
  let neighbors = new Map();

  function layout() {
    portrait = stage.clientWidth <= 640;
    stretch = portrait ? { x: 1, y: 1 } : { x: 1.25, y: 1.48 };
    offsets = new Map();
    const parents = new Map(state.edges.map(edge => [edge.to, edge.from]));
    for (const node of state.nodes) {
      const anchor = portrait && portraitAnchors[node.id];
      if (anchor) {
        const [oldX, oldY, x, y] = anchor;
        offsets.set(node.id, { x: x - oldX, y: y - oldY });
      } else if (node.kind === 'principle') offsets.set(node.id, { x: 0, y: 82 });
      else if (node.id.startsWith('sentence-')) offsets.set(node.id, offsets.get(parents.get(node.id)));
    }
  }

  function point(node) {
    const offset = offsets.get(node.id);
    return { x: node.x * stretch.x + (offset?.x ?? 0), y: node.y * stretch.y + (offset?.y ?? 0) };
  }

  function arrange() {
    const style = getComputedStyle(world);
    anchor = parseFloat(style.getPropertyValue('--node-anchor'));
    const line = parseFloat(style.getPropertyValue('--context-line'));
    const placed = [...boxes.values()].map(entry => ({ ...entry, ...point(entry.node), width: entry.box.offsetWidth }));
    positions = new Map(placed.map(entry => [entry.node.id, entry]));

    for (const entry of placed) {
      const { x, y, box, title, toolbar, sizeEditor, width } = entry;
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      // Let more text appear downwards, leaving the next heading and its position intact.
      const below = placed.filter(other => other.y > y && Math.abs(other.x - x) < (other.width + width) / 2 + 6);
      const gap = Math.min(...below.map(other => other.y - y));
      if (title) {
        const room = Math.min(140, gap - title.offsetHeight - 11);
        box.style.setProperty('--context-room', `${Math.max(0, Math.floor(room / line) * line)}px`);
      } else {
        box.style.setProperty('--editor-room', `${Math.max(38, Math.min(120, gap - toolbar.offsetHeight - 13))}px`);
        sizeEditor();
      }
    }
  }

  function wash(x, y, rx, ry, color, alpha) {
    const left = (x - rx) * view.scale + view.x;
    const top = (y - ry) * view.scale + view.y;
    if (left > stage.clientWidth || top > stage.clientHeight || left + 2 * rx * view.scale < 0
      || top + 2 * ry * view.scale < 0) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rx, ry);
    const fog = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    fog.addColorStop(0, color);
    fog.addColorStop(0.41, color + 'a0');
    fog.addColorStop(0.76, color + '32');
    fog.addColorStop(1, color + '00');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = fog;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  function paintClouds(emphasis) {
    for (const { node, x, y } of positions.values()) {
      if (node.kind !== 'principle' && node.kind !== 'value') continue;
      const tone = colors[node.group];
      const radius = portrait ? 133 : node.kind === 'principle' ? 294 : 231;
      const related = [...neighbors.get(node.id)].map(id => positions.get(id)).filter(other =>
        other.node.kind !== 'principle' && Math.hypot(other.x - x, other.y - y) < radius * 1.55);
      const driftX = related.reduce((sum, other) => sum + other.x - x, 0) / (related.length + 2);
      const driftY = related.reduce((sum, other) => sum + other.y - y, 0) / (related.length + 2);
      const fade = emphasis && emphasis !== node.id && !neighbors.get(emphasis)?.has(node.id) ? 0.72 : 1;
      wash(x + driftX, y + driftY + 13, radius * 1.32, radius * 0.94, tone.light, 0.61 * fade);
      wash(x + driftX / 2 + radius * 0.22, y + driftY / 2 + radius * 0.14, radius, radius * 0.71, tone.mist, 0.39 * fade);
    }
    for (const { node, x, y } of positions.values()) {
      const tone = colors[node.group];
      const related = neighbors.get(emphasis)?.has(node.id);
      const strong = node.id === emphasis;
      const radius = portrait ? 92 : node.kind === 'value' ? 151 : 119;
      const alpha = strong ? 0.67 : related ? 0.44 : emphasis ? 0.13 : 0.26;
      wash(x - radius * 0.21, y + 16, radius, radius * 0.6, tone.mist, alpha);
      wash(x + radius * 0.36, y - radius * 0.12, radius * 0.88, radius * 0.57, tone.light, alpha * 0.7);
    }
  }

  function draw() {
    if (!state) return;
    const { x, y, scale } = view;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    const depth = scale >= Math.max(0.92, overviewScale * 1.52) ? 'source'
      : scale >= Math.max(0.76, overviewScale * 1.16) ? 'text' : 'overview';
    const emphasis = keyboard ?? active;
    if (world.dataset.depth !== depth) world.dataset.depth = depth;
    world.classList.toggle('has-emphasis', Boolean(emphasis));
    for (const { node, box } of boxes.values()) {
      box.classList.toggle('highlighted', node.id === emphasis);
      box.classList.toggle('related', Boolean(neighbors.get(emphasis)?.has(node.id)));
    }
    paintClouds(emphasis);
    for (const { from, to } of state.edges) {
      const selected = from === emphasis || to === emphasis;
      if (!selected && (depth === 'overview' || emphasis)) continue;
      const a = positions.get(from);
      const b = positions.get(to);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const middleX = (a.x + b.x) / 2;
      const middleY = (a.y + b.y) / 2;
      const thread = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      thread.addColorStop(0, '#55796700');
      thread.addColorStop(0.5, selected ? '#557967bf' : depth === 'source' ? '#657c694d' : '#657c6933');
      thread.addColorStop(1, '#55796700');
      ctx.strokeStyle = thread;
      ctx.lineWidth = (selected ? 1.35 : 0.9) / scale;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      if (portrait && Math.abs(dy) > 220 && Math.abs(dx) < 35) {
        // Let long links pass around intermediate sentences in the same column.
        const bend = Math.min(104, Math.abs(dy) / 5) * (middleX < 0 ? -1 : 1);
        ctx.bezierCurveTo(a.x + bend, a.y + dy / 4, b.x + bend, b.y - dy / 4, b.x, b.y);
      } else if (portrait && Math.abs(dy) > 220 && Math.abs(dx) < 145) {
        ctx.bezierCurveTo(a.x, middleY, a.x, b.y, b.x, b.y);
      } else if (Math.abs(dx) > Math.abs(dy)) {
        ctx.bezierCurveTo(middleX, a.y, middleX, b.y, b.x, b.y);
      } else {
        ctx.bezierCurveTo(a.x, middleY, b.x, middleY, b.x, b.y);
      }
      ctx.stroke();
    }
  }

  function viewport(avoidDetail) {
    const stageRect = stage.getBoundingClientRect();
    const padding = getComputedStyle(stage);
    const zoomTop = zoomControls.getBoundingClientRect().top - stageRect.top;
    const bounds = {
      left: parseFloat(padding.paddingLeft),
      right: stage.clientWidth - parseFloat(padding.paddingRight),
      top: parseFloat(padding.paddingTop),
      bottom: zoomTop - 10,
    };
    if (avoidDetail && !detail.hidden) {
      const panel = detail.getBoundingClientRect();
      if (portrait) bounds.bottom = panel.top - stageRect.top - 10;
      else bounds.right = panel.left - stageRect.left - 18;
    }
    bounds.right = Math.max(bounds.left + 1, bounds.right);
    bounds.bottom = Math.max(bounds.top + 1, bounds.bottom);
    return bounds;
  }

  function fit() {
    mode = 'overview';
    world.dataset.depth = 'overview';
    const nodes = [...boxes.values()].map(({ node, box }) => ({
      ...point(node), halfWidth: box.offsetWidth / 2 + 3, height: box.offsetHeight,
    }));
    const left = Math.min(...nodes.map(node => node.x - node.halfWidth));
    const right = Math.max(...nodes.map(node => node.x + node.halfWidth));
    const top = Math.min(...nodes.map(node => node.y - anchor - 4));
    const bottom = Math.max(...nodes.map(node => node.y - anchor + node.height + 4));
    const visible = viewport(false);
    const scale = Math.min(portrait ? 1.15 : 1.38, (visible.right - visible.left) / (right - left), (visible.bottom - visible.top) / (bottom - top));
    overviewScale = scale;
    view = {
      scale,
      x: (visible.left + visible.right - scale * (left + right)) / 2,
      y: (visible.top + visible.bottom - scale * (top + bottom)) / 2,
    };
    draw();
  }

  function focus(onlyIfNeeded = false) {
    const { node, box } = boxes.get(active);
    const { x, y } = point(node);
    const { left, right, top, bottom } = viewport(true);
    const currentX = view.x + x * view.scale;
    const centerY = y - anchor + box.offsetHeight / 2;
    const currentY = view.y + centerY * view.scale;
    const halfWidth = box.offsetWidth * view.scale / 2;
    const halfHeight = box.offsetHeight * view.scale / 2;
    if (onlyIfNeeded && view.scale >= 1 && currentX - halfWidth >= left && currentX + halfWidth <= right
      && currentY - halfHeight >= top && currentY + halfHeight <= bottom) {
      mode = 'custom';
      draw();
      return;
    }
    mode = 'focus';
    const scale = Math.min((right - left) / box.offsetWidth, (bottom - top) / box.offsetHeight, Math.max(1.1, overviewScale * 1.22, view.scale));
    view = { scale, x: (left + right) / 2 - x * scale, y: (top + bottom) / 2 - centerY * scale };
    draw();
  }

  function zoom(multiplier, x = stage.clientWidth / 2, y = stage.clientHeight / 2, dx = 0, dy = 0) {
    mode = 'custom';
    const scale = Math.max(Math.min(0.2, view.scale), Math.min(3, view.scale * multiplier));
    const ratio = scale / view.scale;
    view = { scale, x: x + dx - (x - view.x) * ratio, y: y + dy - (y - view.y) * ratio };
    draw();
  }

  function gesture() {
    const [a, b] = pointers.values();
    const rect = stage.getBoundingClientRect();
    return {
      x: (a.x + b.x) / 2 - rect.left,
      y: (a.y + b.y) / 2 - rect.top,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  }

  function start(event, id, edit) {
    if (event.button !== 0 || event.target.closest('textarea, input, .copy-id')) return;
    if (pointers.size) {
      if (event.pointerType !== 'touch' || pointers.size !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      if (drag?.id) Object.assign(boxes.get(drag.id).node, { x: drag.x, y: drag.y });
      drag = null;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      stage.setPointerCapture(event.pointerId);
      pinch = gesture();
      arrange();
      draw();
      return;
    }
    if (!id && event.target.closest('.sentence')) return;
    event.preventDefault();
    event.stopPropagation();
    const node = id && boxes.get(id).node;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!id && keyboard) document.activeElement.blur();
    drag = { id, edit, initialX: event.clientX, initialY: event.clientY, x: node ? node.x : view.x, y: node ? node.y : view.y, pointer: event.pointerId };
    stage.setPointerCapture(event.pointerId);
  }

  stage.addEventListener('pointerdown', event => start(event, null));
  stage.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch) {
      const next = gesture();
      zoom(next.distance / pinch.distance, pinch.x, pinch.y, next.x - pinch.x, next.y - pinch.y);
      pinch = next;
      return;
    }
    if (drag?.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.initialX;
    const dy = event.clientY - drag.initialY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    stage.classList.add('dragging');
    if (drag.id) {
      const node = boxes.get(drag.id).node;
      node.x = drag.x + dx / (view.scale * stretch.x);
      node.y = drag.y + dy / (view.scale * stretch.y);
      arrange();
    } else {
      mode = 'custom';
      view.x = drag.x + dx;
      view.y = drag.y + dy;
    }
    draw();
  });
  const end = event => {
    if (!pointers.delete(event.pointerId)) return;
    if (pinch) {
      pinch = null;
      stage.classList.remove('dragging');
      return;
    }
    if (drag?.pointer !== event.pointerId) return;
    const { id, edit, moved, x, y } = drag;
    drag = null;
    stage.classList.remove('dragging');
    if (!id) {
      if (!moved && event.type === 'pointerup') callbacks.deselect();
      return;
    }
    const node = boxes.get(id).node;
    if (event.type === 'pointerup') {
      if (moved) callbacks.move(id, node.x, node.y);
      else callbacks.select(id, { edit });
    } else {
      Object.assign(node, { x, y });
      arrange();
      draw();
    }
  };
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(event, end);
  stage.addEventListener('wheel', event => {
    if (event.target.closest('textarea, input')) return;
    event.preventDefault();
    const box = stage.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    zoom(Math.exp(-delta * 0.003), event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  world.addEventListener('focusin', event => {
    const id = event.target.closest('.sentence')?.dataset.node;
    if (!id || id === active || !event.target.matches('button:focus-visible')) return;
    keyboard = id;
    const { x, y, width, box } = positions.get(id);
    box.classList.add('highlighted');
    const visible = viewport(true);
    const left = view.x + (x - width / 2) * view.scale;
    const right = left + width * view.scale;
    const top = view.y + (y - anchor) * view.scale;
    const bottom = top + box.offsetHeight * view.scale;
    if (left < visible.left || right > visible.right || top < visible.top || bottom > visible.bottom) {
      mode = 'custom';
      view.x = (visible.left + visible.right) / 2 - x * view.scale;
      view.y = (visible.top + visible.bottom) / 2 - (y - anchor + box.offsetHeight / 2) * view.scale;
    }
    draw();
  });
  world.addEventListener('focusout', () => {
    if (!keyboard) return;
    keyboard = null;
    draw();
  });
  const resize = new ResizeObserver(() => {
    if (!state) return;
    layout();
    arrange();
    if (mode === 'overview') fit();
    else if (mode === 'focus' && active) focus();
    else draw();
  });
  resize.observe(stage);
  resize.observe(detail);

  function render(next, selected, getText, placement, edit) {
    state = next;
    active = selected;
    keyboard = null;
    layout();
    world.replaceChildren();
    boxes = new Map();
    neighbors = new Map(state.nodes.map(node => [node.id, new Set()]));
    for (const { from, to } of state.edges) {
      neighbors.get(from).add(to);
      neighbors.get(to).add(from);
    }
    let editor;
    for (const entry of state.nodes) {
      const node = { ...entry };
      const box = part('div', `sentence ${node.kind}${node.id === active ? ' selected' : ''}`);
      const text = getText(node);
      box.dataset.node = node.id;
      box.style.setProperty('--tone', colors[node.group].ink);
      let title, toolbar, sizeEditor;
      if (node.id === active) {
        const grip = part('button', 'grip', node.label);
        grip.type = 'button';
        grip.title = `${node.label} 끌어서 이동`;
        grip.addEventListener('pointerdown', event => start(event, node.id, false));
        grip.addEventListener('click', () => editor?.focus({ preventScroll: true }));
        toolbar = part('div', 'sentence-actions');
        const { copy, manual, feedback } = referenceControl(callbacks.reference(node.id));
        toolbar.append(grip, copy, feedback);
        const words = part('textarea', 'words');
        words.setAttribute('aria-label', `${node.label} 문장`);
        words.rows = 2;
        words.maxLength = 280;
        words.placeholder = '연결할 문장을 적으세요';
        words.spellcheck = false;
        words.value = text;
        sizeEditor = () => {
          words.style.height = '0px';
          words.style.height = `${words.scrollHeight + 2}px`;
        };
        words.addEventListener('input', () => { sizeEditor(); callbacks.edit(node.id, words.value); });
        words.addEventListener('compositionstart', callbacks.compositionStart);
        words.addEventListener('compositionend', () => { sizeEditor(); callbacks.compositionEnd(node.id, words.value); });
        words.addEventListener('keydown', event => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            callbacks.confirm();
          }
        });
        box.append(toolbar, words, manual);
        world.append(box);
        editor = words;
      } else {
        const words = part('button', 'words');
        words.type = 'button';
        const heading = clue(node, text) || '작성 중인 문장';
        words.setAttribute('aria-label', text && text !== node.label ? `${node.label} · ${text}` : node.label);
        words.title = `${node.label} 선택 또는 끌어서 이동`;
        title = part('span', 'word-title', heading);
        const context = part('span', 'word-context');
        if (text && text !== heading) context.append(part('span', 'word-copy', text));
        const source = (node.draft ?? node.versions.at(-1))?.source;
        if (source) {
          const evidence = part('span', 'word-source');
          evidence.append(part('span', 'word-origin', source.title));
          if (source.quote && source.quote !== text) evidence.append(part('span', 'word-quote', source.quote));
          context.append(evidence);
        }
        words.append(title, context);
        words.addEventListener('pointerdown', event => start(event, node.id, true));
        words.addEventListener('click', event => { if (event.detail === 0) callbacks.select(node.id, { edit: true }); });
        box.append(words);
        world.append(box);
      }
      boxes.set(node.id, { node, box, title, toolbar, sizeEditor });
    }
    arrange();
    if (placement === 'initial') fit();
    else if (placement === 'focus') focus();
    else if (placement === 'select') focus(!portrait);
    else {
      if (!active && mode === 'focus') mode = 'custom';
      draw();
    }
    if (edit) editor?.focus({ preventScroll: true });
  }

  return {
    render, fit, zoom,
    focusButton: id => boxes.get(id)?.box.querySelector('.words').focus({ preventScroll: true }),
  };
}
