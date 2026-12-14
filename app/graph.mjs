import { nodeReference } from './node-reference.mjs';

const colors = {
  green: { ink: '#2d5745', mist: '#9dbca2', light: '#d3dcae' },
  sage: { ink: '#546548', mist: '#b9c5a1', light: '#e0e0bf' },
  clay: { ink: '#70513d', mist: '#d3b6a2', light: '#e3cfab' },
  blue: { ink: '#395e63', mist: '#a4bfc2', light: '#c5d6bf' },
};

const portraitPositions = {
  principle: [0, -154], publication: [-83, -41], workspace: [-113, -241],
  ordering: [-113, 71], 'devhub-work': [-76, 193], reasoning: [92, -64],
  'blog-writing': [110, -218], 'blog-work': [113, 58], try: [87, 164], 'home-work': [112, 264],
};

function part(tag, className, text) {
  const item = document.createElement(tag);
  item.className = className;
  if (text) item.textContent = text;
  return item;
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
  const control = part('div', 'node-reference');
  control.append(copy, manual, feedback);
  return control;
}

export function createGraph(stage, { composer, zoomControls, nodes, edges, onSelect }) {
  const world = stage.querySelector('.world');
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const pointers = new Map();
  const boxes = new Map();
  const neighbors = new Map(nodes.map(node => [node.id, new Set()]));
  for (const { from, to } of edges) {
    neighbors.get(from).add(to);
    neighbors.get(to).add(from);
  }
  let portrait, active, keyboard, drag, pinch;
  let mode = 'overview';
  let view = { x: 0, y: 0, scale: 1 };
  let positions = new Map();

  function arrange() {
    portrait = stage.clientWidth <= 640;
    positions = new Map(nodes.map(node => {
      const [x, y] = portrait ? portraitPositions[node.id]
        : [node.x * 1.25, node.y * 1.4 + (node.kind === 'principle' ? 82 : 0)];
      const { box } = boxes.get(node.id);
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
      return [node.id, { node, box, x, y }];
    }));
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
    const { x, y, scale } = view;
    const { clientWidth: width, clientHeight: height } = stage;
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
    const emphasis = keyboard ?? active;
    world.classList.toggle('has-emphasis', Boolean(emphasis));
    for (const [id, { box }] of boxes) {
      box.classList.toggle('highlighted', id === emphasis);
      box.classList.toggle('related', Boolean(neighbors.get(emphasis)?.has(id)));
    }
    paintClouds(emphasis);

    for (const id of neighbors.get(emphasis) ?? []) {
      const a = positions.get(emphasis);
      const b = positions.get(id);
      const middle = (a.x + b.x) / 2;
      const thread = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      thread.addColorStop(0, '#55796700');
      thread.addColorStop(0.5, '#55796799');
      thread.addColorStop(1, '#55796700');
      ctx.strokeStyle = thread;
      ctx.lineWidth = 1.2 / scale;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(middle, a.y, middle, b.y, b.x, b.y);
      ctx.stroke();
    }
  }

  function viewport() {
    const rect = stage.getBoundingClientRect();
    const padding = getComputedStyle(stage);
    const floor = Math.min(composer.getBoundingClientRect().top, zoomControls.getBoundingClientRect().top);
    const top = parseFloat(padding.paddingTop);
    return {
      left: parseFloat(padding.paddingLeft), right: stage.clientWidth - parseFloat(padding.paddingRight),
      top, bottom: Math.max(top + 1, floor - rect.top - 12),
    };
  }

  function fit() {
    mode = 'overview';
    const bounds = [...positions.values()].map(({ x, y, box }) => ({
      left: x - box.offsetWidth / 2 - 4, right: x + box.offsetWidth / 2 + 4,
      top: y - box.offsetHeight / 2 - 4, bottom: y + box.offsetHeight / 2 + 4,
    }));
    const left = Math.min(...bounds.map(node => node.left));
    const right = Math.max(...bounds.map(node => node.right));
    const top = Math.min(...bounds.map(node => node.top));
    const bottom = Math.max(...bounds.map(node => node.bottom));
    const visible = viewport();
    const scale = Math.min(portrait ? 1.18 : 1.38, (visible.right - visible.left) / (right - left), (visible.bottom - visible.top) / (bottom - top));
    view = {
      scale,
      x: (visible.left + visible.right - scale * (left + right)) / 2,
      y: (visible.top + visible.bottom - scale * (top + bottom)) / 2,
    };
    draw();
  }

  function reveal(id) {
    const { x, y, box } = positions.get(id);
    const { left, right, top, bottom } = viewport();
    const screenX = view.x + x * view.scale;
    const screenY = view.y + y * view.scale;
    const width = box.offsetWidth * view.scale / 2;
    const height = box.offsetHeight * view.scale / 2;
    const referenceHeight = id === active ? 35 * view.scale : 0;
    if (screenX - width >= left && screenX + width <= right && screenY - height >= top && screenY + height + referenceHeight <= bottom) return;
    mode = 'custom';
    const scale = Math.min(view.scale, (right - left) / box.offsetWidth, (bottom - top) / (box.offsetHeight + (id === active ? 35 : 0)));
    view = { scale, x: (left + right) / 2 - x * scale, y: (top + bottom - referenceHeight) / 2 - y * scale };
  }

  function select(id) {
    if (active !== id) {
      world.querySelector('.node-reference')?.remove();
      boxes.get(active)?.label.setAttribute('aria-pressed', 'false');
      active = id;
      if (active) {
        const { box, label } = boxes.get(active);
        label.setAttribute('aria-pressed', 'true');
        box.append(referenceControl(nodeReference(active, true)));
        reveal(active);
      }
    }
    draw();
  }

  function update(id, keyword) {
    boxes.get(id).label.textContent = keyword;
    if (active === id) reveal(id);
    draw();
  }

  function zoom(multiplier, x = stage.clientWidth / 2, y = viewport().bottom / 2, dx = 0, dy = 0) {
    mode = 'custom';
    const scale = Math.max(Math.min(0.25, view.scale), Math.min(2.8, view.scale * multiplier));
    const ratio = scale / view.scale;
    view = { scale, x: x + dx - (x - view.x) * ratio, y: y + dy - (y - view.y) * ratio };
    draw();
  }

  function gesture() {
    const [a, b] = pointers.values();
    const rect = stage.getBoundingClientRect();
    return { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top,
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }

  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('.node-reference') || pointers.size === 2) return;
    if (pointers.size && event.pointerType !== 'touch') return;
    event.preventDefault();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    stage.setPointerCapture(event.pointerId);
    if (pointers.size === 2) {
      drag = null;
      pinch = gesture();
      return;
    }
    const id = event.target.closest('.sentence')?.dataset.node;
    if (keyboard) document.activeElement.blur();
    drag = { id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, x: view.x, y: view.y };
  });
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
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    mode = 'custom';
    stage.classList.add('dragging');
    view.x = drag.x + dx;
    view.y = drag.y + dy;
    draw();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    stage.addEventListener(type, event => {
      if (!pointers.delete(event.pointerId)) return;
      pinch = null;
      if (drag?.pointer !== event.pointerId) return;
      const tap = !drag.moved && type === 'pointerup';
      const id = drag.id;
      drag = null;
      stage.classList.remove('dragging');
      if (tap) onSelect(id ?? null);
    });
  }
  stage.addEventListener('wheel', event => {
    if (event.target.closest('input')) return;
    event.preventDefault();
    const rect = stage.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    zoom(Math.exp(-delta * 0.003), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  world.addEventListener('focusin', event => {
    const id = event.target.closest('.sentence')?.dataset.node;
    if (!id || id === active || !event.target.matches('.words:focus-visible')) return;
    keyboard = id;
    reveal(id);
    draw();
  });
  world.addEventListener('focusout', () => {
    if (!keyboard) return;
    keyboard = null;
    draw();
  });

  for (const node of nodes) {
    const box = part('div', `sentence ${node.kind}`);
    box.dataset.node = node.id;
    box.style.setProperty('--tone', colors[node.group].ink);
    const label = part('button', 'words', node.keyword);
    label.type = 'button';
    label.setAttribute('aria-pressed', 'false');
    label.addEventListener('click', event => { if (event.detail === 0) onSelect(node.id); });
    box.append(label);
    world.append(box);
    boxes.set(node.id, { box, label });
  }
  arrange();
  fit();
  new ResizeObserver(() => {
    arrange();
    if (mode === 'overview') fit();
    else {
      if (active) reveal(active);
      draw();
    }
  }).observe(stage);

  return { select, update, fit, zoom };
}
