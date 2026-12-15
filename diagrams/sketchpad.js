// Интерактивная тактическая рисовалка (HTML5 Canvas) + наложение эталона поверх рисунка.
// Все координаты штрихов нормализованы (0..1), поэтому при изменении размера окна рисунок сохраняется!

const strokeStore = new Map(); // qNum -> [{ color, widthNorm, eraser, points: [{x,y}] }]
const uiStore = new Map(); // qNum -> { tool, size, overlay, refType }

function getUi(qNum, hasFig) {
  if (!uiStore.has(qNum)) {
    uiStore.set(qNum, {
      tool: 'red', // red | blue | black | eraser
      size: 0.0045,
      overlay: 0,
      refType: hasFig ? 'scan' : 'svg',
    });
  }
  return uiStore.get(qNum);
}

const COLORS = {
  red: '#b33229',
  blue: '#1d5a8a',
  black: '#1a231e',
};

function redraw(canvas, qNum) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const strokes = strokeStore.get(qNum) || [];
  for (const s of strokes) {
    if (!s.points.length) continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, s.widthNorm * w);
    if (s.eraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = s.color;
    }
    ctx.beginPath();
    ctx.moveTo(s.points[0].x * w, s.points[0].y * h);
    if (s.points.length === 1) {
      ctx.lineTo(s.points[0].x * w + 0.5, s.points[0].y * h + 0.5);
    } else {
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x * w, s.points[i].y * h);
      }
    }
    ctx.stroke();
    ctx.restore();
  }
}

export function mountSketchpad(container, { qNum, figureSrc, figureCaption, svgHtml, checklist = [] }) {
  if (!container) return;
  const hasFig = Boolean(figureSrc);
  const ui = getUi(qNum, hasFig);
  if (!strokeStore.has(qNum)) strokeStore.set(qNum, []);

  container.innerHTML = `
    <div class="sketchpad">
      <div class="sketch-toolbar">
        <div class="seg-group" role="group" aria-label="Карандаши">
          <button type="button" class="seg-btn sketch-swatch" data-sk-tool="red" aria-pressed="${ui.tool === 'red'}"><span class="swatch-dot" style="background:#b33229"></span>Свои</button>
          <button type="button" class="seg-btn sketch-swatch" data-sk-tool="blue" aria-pressed="${ui.tool === 'blue'}"><span class="swatch-dot" style="background:#1d5a8a"></span>Противник</button>
          <button type="button" class="seg-btn sketch-swatch" data-sk-tool="black" aria-pressed="${ui.tool === 'black'}"><span class="swatch-dot" style="background:#1a231e"></span>Оргсхема</button>
          <button type="button" class="seg-btn" data-sk-tool="eraser" aria-pressed="${ui.tool === 'eraser'}">Ластик</button>
        </div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" data-sk-size="toggle">${ui.size > 0.006 ? 'Толщина: жирн.' : 'Толщина: тонк.'}</button>
          <button type="button" class="btn btn-sm" data-sk-undo="1">Отменить</button>
          <button type="button" class="btn btn-sm" data-sk-clear="1">Очистить</button>
        </div>
      </div>

      <div class="sketch-surface">
        <canvas class="sketch-canvas" aria-label="Поле для рисования схемы № ${qNum}"></canvas>
        <div class="sketch-overlay" style="opacity:${ui.overlay / 100}">
          ${ui.refType === 'scan' && hasFig
            ? `<img src="${figureSrc}" alt="${figureCaption || 'Эталон из учебника'}" class="sketch-ref-img">`
            : `<div class="sketch-ref-svg">${svgHtml || ''}</div>`
          }
        </div>
      </div>

      <div class="sketch-overlay-bar">
        <label class="overlay-slider-label">
          <span>Наложить эталон поверх: <strong class="tabular" data-sk-ov-val>${ui.overlay}%</strong></span>
          <input type="range" min="0" max="85" step="5" value="${ui.overlay}" data-sk-ov-range>
        </label>
        ${hasFig && svgHtml ? `
          <div class="seg-group" role="group" aria-label="Тип эталона">
            <button type="button" class="seg-btn" data-sk-ref="scan" aria-pressed="${ui.refType === 'scan'}">Скан учебника</button>
            <button type="button" class="seg-btn" data-sk-ref="svg" aria-pressed="${ui.refType === 'svg'}">Векторная схема</button>
          </div>
        ` : ''}
      </div>

      ${checklist.length ? `
        <details class="sketch-checklist">
          <summary>Что должно быть на рисунке (самопроверка, ${checklist.length} п.)</summary>
          <div style="margin-top:6px">
            ${checklist.map((item, i) => `<label class="check-item"><input type="checkbox" data-sk-chk="${qNum}-${i}"><span>${item}</span></label>`).join('')}
          </div>
        </details>
      ` : ''}
    </div>
  `;

  const canvas = container.querySelector('.sketch-canvas');
  const overlayEl = container.querySelector('.sketch-overlay');
  const ovValEl = container.querySelector('[data-sk-ov-val]');

  const resizeCanvas = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (rect.width < 10 || rect.height < 10) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    redraw(canvas, qNum);
  };
  resizeCanvas();

  let ro = null;
  if (window.ResizeObserver) {
    ro = new ResizeObserver(resizeCanvas);
    ro.observe(canvas);
  }

  let drawing = false;
  let currentStroke = null;

  const getNormPt = ev => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)),
      y: Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)),
    };
  };

  canvas.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    ev.preventDefault();
    canvas.setPointerCapture(ev.pointerId);
    drawing = true;
    const isEraser = ui.tool === 'eraser';
    currentStroke = {
      color: COLORS[ui.tool] || COLORS.black,
      widthNorm: isEraser ? 0.032 : ui.size,
      eraser: isEraser,
      points: [getNormPt(ev)],
    };
    strokeStore.get(qNum).push(currentStroke);
    redraw(canvas, qNum);
  });

  canvas.addEventListener('pointermove', ev => {
    if (!drawing || !currentStroke) return;
    ev.preventDefault();
    currentStroke.points.push(getNormPt(ev));
    redraw(canvas, qNum);
  });

  const endStroke = () => {
    drawing = false;
    currentStroke = null;
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  container.querySelectorAll('[data-sk-tool]').forEach(btn => {
    btn.addEventListener('click', () => {
      ui.tool = btn.getAttribute('data-sk-tool');
      container.querySelectorAll('[data-sk-tool]').forEach(b => {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
    });
  });

  container.querySelector('[data-sk-size]').addEventListener('click', ev => {
    ui.size = ui.size > 0.006 ? 0.0045 : 0.009;
    ev.currentTarget.textContent = ui.size > 0.006 ? 'Толщина: жирн.' : 'Толщина: тонк.';
  });

  container.querySelector('[data-sk-undo]').addEventListener('click', () => {
    const arr = strokeStore.get(qNum);
    if (arr.length) arr.pop();
    redraw(canvas, qNum);
  });

  container.querySelector('[data-sk-clear]').addEventListener('click', () => {
    strokeStore.set(qNum, []);
    redraw(canvas, qNum);
  });

  container.querySelector('[data-sk-ov-range]').addEventListener('input', ev => {
    ui.overlay = Number(ev.target.value);
    overlayEl.style.opacity = String(ui.overlay / 100);
    ovValEl.textContent = `${ui.overlay}%`;
  });

  container.querySelectorAll('[data-sk-ref]').forEach(btn => {
    btn.addEventListener('click', () => {
      ui.refType = btn.getAttribute('data-sk-ref');
      if (ro) ro.disconnect();
      mountSketchpad(container, { qNum, figureSrc, figureCaption, svgHtml, checklist });
    });
  });
}
