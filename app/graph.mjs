const colors = {
  green: ['#2d6352', '#d4e6d5'], sage: ['#50654f', '#e0e9ce'],
  clay: ['#8d573e', '#edddd0'], blue: ['#456478', '#d8e5ee'],
};

export function createGraph(stage, callbacks) {
  const world = stage.querySelector('.world');
  const canvas = stage.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const zoomLevel = document.querySelector('#zoom-level');
  let state, active, drag;
  let mode = 'overview';
  let view = { x: 0, y: 0, scale: 1 };
  let boxes = new Map();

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
    stage.style.backgroundPosition = `${x % 20}px ${y % 20}px`;
    zoomLevel.textContent = `${Math.round(scale * 100)}%`;

    for (const { node, box } of boxes.values()) {
      const radius = node.id === active ? 154 : 125;
      const glow = ctx.createRadialGradient(node.x, node.y, 0, node.x, node.y, radius);
      glow.addColorStop(0, colors[node.group][1] + (node.id === active ? 'e6' : 'a8'));
      glow.addColorStop(1, colors[node.group][1] + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(node.x - radius, node.y - radius, radius * 2, radius * 2);
      box.style.left = `${node.x}px`;
      box.style.top = `${node.y}px`;
    }
    for (const { from, to } of state.edges) {
      const a = boxes.get(from).node;
      const b = boxes.get(to).node;
      const selected = from === active || to === active;
      const middle = (a.y + b.y) / 2;
      ctx.strokeStyle = selected ? '#769688' : '#748a7e69';
      ctx.lineWidth = selected ? 1.4 / scale : 1 / scale;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(a.x, middle, b.x, middle, b.x, b.y);
      ctx.stroke();
    }
  }

  function fit() {
    mode = 'overview';
    const nodes = [...boxes.values()].map(entry => entry.node);
    const left = Math.min(...nodes.map(node => node.x - 122));
    const right = Math.max(...nodes.map(node => node.x + 122));
    const top = Math.min(...nodes.map(node => node.y - 57));
    const bottom = Math.max(...nodes.map(node => node.y + 57));
    const scale = Math.min(1.12, (stage.clientWidth - 28) / (right - left), (stage.clientHeight - 18) / (bottom - top));
    view = { scale, x: (stage.clientWidth - scale * (left + right)) / 2, y: (stage.clientHeight - scale * (bottom + top)) / 2 };
    draw();
  }

  function focus() {
    mode = 'focus';
    const node = boxes.get(active).node;
    const scale = Math.min((stage.clientWidth - 26) / 292, Math.max(stage.clientWidth < 600 ? 1.03 : 1.1, view.scale));
    view = { scale, x: stage.clientWidth / 2 - node.x * scale, y: stage.clientHeight / 2 - node.y * scale };
    draw();
  }

  function zoom(multiplier, x = stage.clientWidth / 2, y = stage.clientHeight / 2) {
    mode = 'custom';
    const scale = Math.max(Math.min(0.25, view.scale), Math.min(2.4, view.scale * multiplier));
    view = { scale, x: x - (x - view.x) * scale / view.scale, y: y - (y - view.y) * scale / view.scale };
    draw();
  }

  function start(event, id) {
    if (event.button !== 0 || drag) return;
    if (!id && event.target.closest('.sentence')) return;
    event.preventDefault();
    event.stopPropagation();
    const node = id && boxes.get(id).node;
    drag = { id, initialX: event.clientX, initialY: event.clientY, x: node ? node.x : view.x, y: node ? node.y : view.y, pointer: event.pointerId };
    stage.setPointerCapture(event.pointerId);
  }

  stage.addEventListener('pointerdown', event => start(event, null));
  stage.addEventListener('pointermove', event => {
    if (drag?.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.initialX;
    const dy = event.clientY - drag.initialY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    stage.classList.add('dragging');
    if (drag.id) {
      const node = boxes.get(drag.id).node;
      node.x = drag.x + dx / view.scale;
      node.y = drag.y + dy / view.scale;
    } else {
      mode = 'custom';
      view.x = drag.x + dx;
      view.y = drag.y + dy;
    }
    draw();
  });
  const end = event => {
    if (drag?.pointer !== event.pointerId) return;
    const { id, moved, x, y } = drag;
    drag = null;
    stage.classList.remove('dragging');
    if (!id) return;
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
    if ((!event.ctrlKey && !event.metaKey) || event.target.closest('textarea')) return;
    event.preventDefault();
    const box = stage.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * 0.005), event.clientX - box.left, event.clientY - box.top);
  }, { passive: false });
  new ResizeObserver(() => {
    if (!state) return;
    if (mode === 'overview') fit();
    else if (mode === 'focus') focus();
    else draw();
  }).observe(stage);

  function render(next, selected, getText, placement, edit) {
    state = next;
    active = selected;
    world.replaceChildren();
    boxes = new Map();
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
        if (edit) words.focus({ preventScroll: true });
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
    if (placement === 'initial') {
      if (stage.clientWidth < 600) focus();
      else fit();
    } else if (placement === 'focus' || (placement === 'select' && stage.clientWidth < 600)) focus();
    else draw();
  }

  return { render, fit, focus, zoom };
}
