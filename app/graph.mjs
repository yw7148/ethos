const colors = {
  green: ['#2d6352', '#d4e6d5'], sage: ['#50654f', '#e0e9ce'],
  clay: ['#8d573e', '#edddd0'], blue: ['#456478', '#d8e5ee'],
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

export function createGraph(stage, { detail, zoomControls }, callbacks) {
  const world = stage.querySelector('.world');
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const pointers = new Map();
  let state, active, drag, pinch, portrait, stretch;
  let offsets = new Map();
  let mode = 'overview';
  let view = { x: 0, y: 0, scale: 1 };
  let boxes = new Map();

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
    stage.style.backgroundPosition = `${x % 24}px ${y % 24}px`;

    for (const { node, box } of boxes.values()) {
      const { x, y } = point(node);
      const radius = portrait ? 94 : 150;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, colors[node.group][1] + (node.id === active ? 'e6' : 'a8'));
      glow.addColorStop(1, colors[node.group][1] + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      box.style.left = `${x}px`;
      box.style.top = `${y}px`;
    }
    for (const { from, to } of state.edges) {
      const a = point(boxes.get(from).node);
      const b = point(boxes.get(to).node);
      const selected = from === active || to === active;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const middleX = (a.x + b.x) / 2;
      const middleY = (a.y + b.y) / 2;
      ctx.strokeStyle = selected ? '#557967' : '#748a7e91';
      ctx.lineWidth = (selected ? 1.65 : 1.15) / scale;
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
    const nodes = [...boxes.values()].map(({ node, box }) => ({
      ...point(node), halfWidth: box.offsetWidth / 2 + 3, halfHeight: box.offsetHeight / 2 + 3,
    }));
    const left = Math.min(...nodes.map(node => node.x - node.halfWidth));
    const right = Math.max(...nodes.map(node => node.x + node.halfWidth));
    const top = Math.min(...nodes.map(node => node.y - node.halfHeight));
    const bottom = Math.max(...nodes.map(node => node.y + node.halfHeight));
    const visible = viewport(false);
    const scale = Math.min(portrait ? 1.15 : 1.38, (visible.right - visible.left) / (right - left), (visible.bottom - visible.top) / (bottom - top));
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
    const currentY = view.y + y * view.scale;
    const halfWidth = box.offsetWidth * view.scale / 2;
    const halfHeight = box.offsetHeight * view.scale / 2;
    if (onlyIfNeeded && view.scale >= 1 && currentX - halfWidth >= left && currentX + halfWidth <= right
      && currentY - halfHeight >= top && currentY + halfHeight <= bottom) {
      mode = 'custom';
      draw();
      return;
    }
    mode = 'focus';
    const scale = Math.min((right - left) / box.offsetWidth, (bottom - top) / box.offsetHeight, Math.max(1.1, view.scale));
    view = { scale, x: (left + right) / 2 - x * scale, y: (top + bottom) / 2 - y * scale };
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

  function start(event, id) {
    if (event.button !== 0 || event.target.closest('textarea')) return;
    if (pointers.size) {
      if (event.pointerType !== 'touch' || pointers.size !== 1) return;
      event.preventDefault();
      event.stopPropagation();
      if (drag?.id) Object.assign(boxes.get(drag.id).node, { x: drag.x, y: drag.y });
      drag = null;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      stage.setPointerCapture(event.pointerId);
      pinch = gesture();
      draw();
      return;
    }
    if (!id && event.target.closest('.sentence')) return;
    event.preventDefault();
    event.stopPropagation();
    const node = id && boxes.get(id).node;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    drag = { id, initialX: event.clientX, initialY: event.clientY, x: node ? node.x : view.x, y: node ? node.y : view.y, pointer: event.pointerId };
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
    const { id, moved, x, y } = drag;
    drag = null;
    stage.classList.remove('dragging');
    if (!id) {
      if (!moved && event.type === 'pointerup') callbacks.deselect();
      return;
    }
    const node = boxes.get(id).node;
    if (event.type === 'pointerup') {
      if (moved) callbacks.move(id, node.x, node.y);
      else callbacks.select(id);
    } else {
      Object.assign(node, { x, y });
      draw();
    }
  };
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(event, end);
  stage.addEventListener('wheel', event => {
    if (event.target.closest('textarea')) return;
    event.preventDefault();
    const box = stage.getBoundingClientRect();
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    zoom(Math.exp(-delta * 0.003), event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  const resize = new ResizeObserver(() => {
    if (!state) return;
    layout();
    if (mode === 'overview') fit();
    else if (mode === 'focus' && active) focus();
    else draw();
  });
  resize.observe(stage);
  resize.observe(detail);

  function render(next, selected, getText, placement, edit) {
    state = next;
    active = selected;
    layout();
    world.replaceChildren();
    boxes = new Map();
    let editor;
    for (const entry of state.nodes) {
      const node = { ...entry };
      const box = document.createElement('div');
      box.className = `sentence ${node.kind}${node.id === active ? ' selected' : ''}`;
      box.dataset.node = node.id;
      box.style.setProperty('--tone', colors[node.group][0]);
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'grip';
      grip.textContent = node.label;
      grip.title = `${node.label} 선택 또는 끌어서 이동`;
      grip.addEventListener('pointerdown', event => start(event, node.id));
      grip.addEventListener('click', event => { if (event.detail === 0) callbacks.select(node.id, { edit: true }); });
      box.append(grip);
      if (node.id === active) {
        const words = document.createElement('textarea');
        words.className = 'words';
        words.setAttribute('aria-label', `${node.label} 문장`);
        words.rows = 2;
        words.maxLength = 280;
        words.placeholder = '연결할 문장을 적으세요';
        words.spellcheck = false;
        words.value = getText(node);
        const size = () => {
          words.style.height = '0px';
          words.style.height = `${words.scrollHeight + 2}px`;
        };
        words.addEventListener('input', () => { size(); callbacks.edit(node.id, words.value); });
        words.addEventListener('compositionstart', callbacks.compositionStart);
        words.addEventListener('compositionend', () => { size(); callbacks.compositionEnd(node.id, words.value); });
        words.addEventListener('keydown', event => {
          if (event.isComposing || event.keyCode === 229) return;
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            callbacks.confirm();
          }
        });
        box.append(words);
        world.append(box);
        size();
        editor = words;
      } else {
        const words = document.createElement('button');
        words.type = 'button';
        words.className = 'words';
        words.textContent = getText(node) || '작성 중인 문장';
        words.addEventListener('click', () => callbacks.select(node.id, { edit: true }));
        box.append(words);
        world.append(box);
      }
      boxes.set(node.id, { node, box });
    }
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
