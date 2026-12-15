import { SECTIONS, QUESTIONS, REQUIRED_SCHEME_NUMS, BY_NUM } from './data/questions.js';
import { BATTALION_COMPARISON, CONFUSE_PAIRS, NUMBERS_QUIZ, TACTICAL_SYMBOLS } from './data/tables.js';
import { GLOSSARY, GLOSSARY_MAP, linkGlossary, SCALE_LADDER, PROFESSOR_TRAPS, SEQUENCE_DRILLS } from './data/extras.js';
import { DIAGRAMS } from './diagrams/svgs.js';
import { mountSketchpad } from './diagrams/sketchpad.js';

const STORAGE = {
  progress: 'tactics-study-v2-progress',
  schemes: 'tactics-study-v2-schemes',
  last: 'tactics-study-v2-last',
  deck: 'tactics-study-v2-ticket-deck',
  cadence: 'tactics-study-v2-cadence',
  blitz: 'tactics-study-v2-blitz',
};

const GRADE_LABELS = { low: 'Забыл', mid: 'С подсказкой', high: 'Ответил сам' };
const CADENCE_INTERVALS = {
  sprint: { high: [1, 1, 2], mid: 0, label: 'Зачёт завтра' },
  week: { high: [2, 4, 7], mid: 1, label: '3–7 дней' },
};

let storageOk = true;
let progress = loadJson(STORAGE.progress, {});
let masteredSchemes = new Set(loadJson(STORAGE.schemes, []));
let blitzMastered = new Set(loadJson(STORAGE.blitz, []));
let lastQuestionNum = Number(loadJson(STORAGE.last, 1)) || 1;
let ticketUsed = new Set(loadJson(STORAGE.deck, []));
let cadence = loadJson(STORAGE.cadence, 'sprint');
if (cadence !== 'sprint' && cadence !== 'week') cadence = 'sprint';

let heatmapCollapsedMobile = true;
let activeScaleId = 'msr';
let glossarySearch = '';

const TRAP_BY_Q = new Map(PROFESSOR_TRAPS.map(t => [t.qNum, t]));

let catalogState = {
  query: '',
  section: 'all',
  onlySchemes: false,
  depth: 'short', // plan | short | detail
  selectedNum: null,
};

const diagramStates = new Map();

let practiceState = {
  tab: 'cards', // cards | blitz | order
  scope: 'all',
  queue: [],
  idx: 0,
  showHint: false,
  showAnswer: false,
  doneCount: 0,
  sessionStats: { low: 0, mid: 0, high: 0 },
  timerSec: 90,
  timerRunning: false,
  timerHandle: null,
};

let blitzState = {
  filter: 'all', // all | todo
  queue: PROFESSOR_TRAPS.map(t => t.id),
  idx: 0,
  showAnswer: false,
};

let orderState = {
  drillId: SEQUENCE_DRILLS[0].id,
  pool: [],
  chosen: [],
  checked: false,
};

let numbersState = {
  idx: 0,
  answered: null,
  correct: 0,
  total: 0,
  order: NUMBERS_QUIZ.map((_, i) => i),
};

let examState = {
  mode: 'ticket', // ticket | cram15 | print
  size: 3,
  timerMinutes: 15,
  ticketNums: [],
  phase: 'idle', // idle | prep | debrief | done
  debriefIdx: 0,
  debriefGrades: {},
  debriefShowAnswer: false,
  timerLeft: 0,
  timerHandle: null,
  printIncludeAnswers: true,
  printIncludeSchemes: true,
  printIncludeTables: true,
};

let zoomLevel = 1;
const mainView = document.getElementById('main-view');
const liveStatus = document.getElementById('live-status');
const abbrPopover = document.getElementById('abbr-popover');
const figureDialog = document.getElementById('figure-dialog');
const figureStage = document.getElementById('figure-stage');
const figureTitle = document.getElementById('figure-dialog-title');
const figureCaption = document.getElementById('figure-dialog-caption');
const settingsDialog = document.getElementById('settings-dialog');

// ---- Хелперы ----
function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    storageOk = false;
    return fallback;
  }
}

function saveJson(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    storageOk = false;
  }
}

function esc(val) {
  return String(val ?? '').replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function norm(text) {
  return String(text ?? '').toLowerCase().replaceAll('ё', 'е').trim();
}

function dayKey(offset = 0, ts = Date.now()) {
  const d = new Date(ts);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function announce(msg) {
  if (liveStatus) liveStatus.textContent = msg;
}

function padNum(n) {
  return String(n).padStart(2, '0');
}

function setCadence(next) {
  cadence = next === 'week' ? 'week' : 'sprint';
  saveJson(STORAGE.cadence, cadence);
  syncCadenceButtons();
}

function syncCadenceButtons() {
  document.querySelectorAll('[data-cadence-choice]').forEach(el => {
    el.setAttribute('aria-pressed', el.getAttribute('data-cadence-choice') === cadence ? 'true' : 'false');
  });
}

function recordGrade(qNum, grade) {
  const q = BY_NUM.get(qNum);
  if (!q || !GRADE_LABELS[grade]) return;
  const cfg = CADENCE_INTERVALS[cadence];
  const prev = progress[q.id] ?? null;
  const sameDayHigh = prev?.grade === 'high' && dayKey(0, prev.at) === dayKey();
  const streak = grade === 'high' ? Math.min((prev?.streak ?? 0) + (sameDayHigh ? 0 : 1), cfg.high.length) : 0;
  const interval = grade === 'high' ? cfg.high[streak - 1] : grade === 'mid' ? cfg.mid : 0;
  progress = {
    ...progress,
    [q.id]: { grade, streak, due: dayKey(interval), at: Date.now() },
  };
  saveJson(STORAGE.progress, progress);
}

function toggleSchemeMastered(qNum, forceVal = null) {
  const next = forceVal === null ? !masteredSchemes.has(qNum) : Boolean(forceVal);
  if (next) masteredSchemes.add(qNum);
  else masteredSchemes.delete(qNum);
  saveJson(STORAGE.schemes, [...masteredSchemes]);
}

function toggleBlitzMastered(trapId, val) {
  if (val) blitzMastered.add(trapId);
  else blitzMastered.delete(trapId);
  saveJson(STORAGE.blitz, [...blitzMastered]);
}

function getStats() {
  const today = dayKey();
  let mastered = 0;
  let due = 0;
  let weak = 0;
  let seen = 0;
  for (const q of QUESTIONS) {
    const p = progress[q.id];
    if (!p) continue;
    seen++;
    if (p.grade === 'high') mastered++;
    if (p.grade === 'low' || p.grade === 'mid') weak++;
    if (p.due <= today) due++;
  }
  return {
    total: QUESTIONS.length,
    seen,
    mastered,
    weak,
    due,
    schemesDone: REQUIRED_SCHEME_NUMS.filter(n => masteredSchemes.has(n)).length,
    schemesTotal: REQUIRED_SCHEME_NUMS.length,
    blitzDone: blitzMastered.size,
  };
}

function gradeBadgeMarkup(q) {
  const p = progress[q.id];
  if (!p) return '<span class="badge">Новый</span>';
  if (p.grade === 'high') return '<span class="badge badge-ok">Ответил сам</span>';
  if (p.grade === 'mid') return '<span class="badge badge-mid">С подсказкой</span>';
  return '<span class="badge badge-low">Повторить</span>';
}

function statusDotClass(q) {
  const p = progress[q.id];
  return p ? `is-${p.grade}` : '';
}

function getDiagramState(svgId) {
  if (!diagramStates.has(svgId)) {
    const def = DIAGRAMS[svgId];
    diagramStates.set(svgId, {
      mode: 'overview', // overview | mask | blank (Рисовать + эталон)
      variant: def?.defaultVariant || 'default',
      revealed: new Set(),
      activeId: null,
      showScans: false,
    });
  }
  return diagramStates.get(svgId);
}

// ---- Поповер расшифровки аббревиатур ----
function closeAbbrPopover() {
  if (abbrPopover) abbrPopover.hidden = true;
}

function openAbbrPopover(btn) {
  const key = btn.getAttribute('data-abbr');
  const entry = GLOSSARY_MAP.get(key);
  if (!entry || !abbrPopover) return;
  const currentQ = parseRoute().num;
  abbrPopover.innerHTML = `
    <div class="abbr-popover-head">
      <strong>${esc(entry.term)} – ${esc(entry.full)}</strong>
      <button type="button" class="abbr-popover-close" aria-label="Закрыть подсказку">✕</button>
    </div>
    <p style="margin:0 0 6px">${esc(entry.note)}</p>
    ${entry.qNum && entry.qNum !== currentQ ? `<a class="small" href="#/q/${entry.qNum}">К вопросу № ${entry.qNum}</a>` : ''}
  `;
  abbrPopover.hidden = false;
  const rect = btn.getBoundingClientRect();
  const popRect = abbrPopover.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - popRect.width / 2;
  left = Math.max(8, Math.min(window.innerWidth - popRect.width - 8, left));
  let top = rect.bottom + 8;
  if (top + popRect.height > window.innerHeight - 12) {
    top = Math.max(8, rect.top - popRect.height - 8);
  }
  abbrPopover.style.left = `${Math.round(left)}px`;
  abbrPopover.style.top = `${Math.round(top)}px`;
  abbrPopover.querySelector('.abbr-popover-close').addEventListener('click', closeAbbrPopover);
}

// ---- Роутер ----
function parseRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/catalog';
  const [pathPart, queryPart] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const params = new URLSearchParams(queryPart || '');
  if (path.startsWith('/q/')) {
    const n = Number(path.slice(3));
    if (BY_NUM.has(n)) return { name: 'question', num: n, params };
  }
  if (path === '/practice') return { name: 'practice', params };
  if (path === '/schemes') return { name: 'schemes', params };
  if (path === '/exam') return { name: 'exam', params };
  return { name: 'catalog', params };
}

function updateNavActive(routeName) {
  const activeNav = routeName === 'question' ? 'catalog' : routeName;
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.getAttribute('data-nav') === activeNav) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function renderRoute({ preserveScroll = false } = {}) {
  closeAbbrPopover();
  const route = parseRoute();
  updateNavActive(route.name);

  if (route.name !== 'practice' && practiceState.timerHandle) {
    clearInterval(practiceState.timerHandle);
    practiceState.timerHandle = null;
    practiceState.timerRunning = false;
  }

  if (route.name === 'catalog') {
    const isDesktop = window.matchMedia('(min-width: 960px)').matches;
    if (isDesktop && !catalogState.selectedNum) {
      catalogState.selectedNum = BY_NUM.has(lastQuestionNum) ? lastQuestionNum : 1;
    } else if (!isDesktop) {
      catalogState.selectedNum = null;
    }
    document.title = 'Общая тактика – 31 вопрос к зачёту';
    renderCatalog(false);
  } else if (route.name === 'question') {
    catalogState.selectedNum = route.num;
    lastQuestionNum = route.num;
    saveJson(STORAGE.last, route.num);
    const q = BY_NUM.get(route.num);
    document.title = `№ ${q.num}. ${q.shortTitle} – Общая тактика`;
    renderCatalog(true);
  } else if (route.name === 'practice') {
    const tab = route.params.get('tab');
    if (tab && ['cards', 'blitz', 'order'].includes(tab)) practiceState.tab = tab;
    const requestedScope = route.params.get('scope');
    if (requestedScope && (requestedScope !== practiceState.scope || practiceState.queue.length === 0)) {
      initPracticeQueue(requestedScope);
    } else if (practiceState.queue.length === 0) {
      initPracticeQueue(practiceState.scope);
    }
    const drillParam = route.params.get('drill');
    if (drillParam && SEQUENCE_DRILLS.some(d => d.id === drillParam)) {
      initOrderDrill(drillParam);
    } else if (orderState.pool.length === 0 && orderState.chosen.length === 0) {
      initOrderDrill(orderState.drillId);
    }
    document.title = 'Тренировка – Общая тактика';
    renderPractice();
  } else if (route.name === 'schemes') {
    const tab = route.params.get('tab') || 'diagrams';
    const selected = Number(route.params.get('q')) || REQUIRED_SCHEME_NUMS[0];
    document.title = 'Схемы и цифры – Общая тактика';
    renderSchemes(tab, selected);
  } else if (route.name === 'exam') {
    const mode = route.params.get('mode') || examState.mode || 'ticket';
    examState.mode = ['ticket', 'cram15', 'print'].includes(mode) ? mode : 'ticket';
    document.title = examState.mode === 'cram15' ? '15 минут до зачёта – Общая тактика' : examState.mode === 'print' ? 'Шпаргалка / PDF – Общая тактика' : 'Пробный билет – Общая тактика';
    renderExam();
  }

  if (!preserveScroll) window.scrollTo({ top: 0, behavior: 'auto' });
}

// ---- Общие компоненты ----
function renderStorageWarning() {
  if (storageOk) return '';
  return `<div class="callout-box" role="alert"><strong>Локальное сохранение недоступно</strong>Браузер ограничил localStorage – используйте экспорт JSON в настройках.</div>`;
}

function renderStatusStrip() {
  const s = getStats();
  const resumeNum = BY_NUM.has(lastQuestionNum) ? lastQuestionNum : 1;
  return `<div class="status-strip">
    <div class="strip-stats">
      <span class="strip-stat">Ответил сам: <strong>${s.mastered}</strong>/${s.total}</span>
      <span class="strip-stat">Схемы: <strong>${s.schemesDone}</strong>/${s.schemesTotal}</span>
      <span class="strip-stat">Блиц: <strong>${s.blitzDone}</strong>/31</span>
      <span class="strip-stat">К повторению: <strong>${s.due}</strong></span>
    </div>
    <div class="btn-row">
      <div class="seg-group" role="group" aria-label="Срок подготовки">
        <button type="button" class="seg-btn" data-cadence-inline="sprint" aria-pressed="${cadence === 'sprint'}">Зачёт завтра</button>
        <button type="button" class="seg-btn" data-cadence-inline="week" aria-pressed="${cadence === 'week'}">3–7 дней</button>
      </div>
      <a class="btn btn-sm" href="#/schemes?tab=scale">Масштабы (мсо–мсб)</a>
      <a class="btn btn-sm btn-primary" href="#/practice?tab=cards&scope=${s.due > 0 ? 'due' : 'all'}">${s.due > 0 ? `Повторить (${s.due})` : 'Тренировка'}</a>
      <a class="btn btn-sm" href="#/q/${resumeNum}">№ ${resumeNum}</a>
    </div>
  </div>`;
}

function renderHeatmap() {
  return `<section class="heatmap-card${heatmapCollapsedMobile ? ' is-collapsed' : ''}" id="heatmap-card" aria-label="Карта готовности по 31 вопросу">
    <div class="heatmap-head">
      <div style="display:flex;align-items:center;gap:10px">
        <h2 class="heatmap-title">Карта готовности: 31 вопрос</h2>
        <button type="button" class="btn btn-sm heatmap-toggle-btn" id="btn-heatmap-toggle">${heatmapCollapsedMobile ? 'Показать карту' : 'Скрыть карту'}</button>
      </div>
      <div class="heatmap-legend">
        <span><span class="hm-swatch"></span>новый</span>
        <span><span class="hm-swatch is-low"></span>забыл</span>
        <span><span class="hm-swatch is-mid"></span>подсказка</span>
        <span><span class="hm-swatch is-high"></span>уверенно</span>
        <span><span class="hm-swatch is-scheme"></span>схема (точка зелёная – готово)</span>
      </div>
    </div>
    <div class="heatmap-groups">
      ${SECTIONS.map(sec => {
        const items = QUESTIONS.filter(q => q.section === sec.id);
        return `<div class="heatmap-group" title="${esc(sec.title)}">
          ${items.map(q => {
            const p = progress[q.id];
            const stCls = p ? `is-${p.grade}` : '';
            const cur = catalogState.selectedNum === q.num ? 'is-current' : '';
            const sch = q.hasRequiredScheme ? `has-scheme${masteredSchemes.has(q.num) ? ' scheme-ok' : ''}` : '';
            const titleTxt = `№ ${q.num}. ${q.shortTitle}${p ? ` (${GRADE_LABELS[p.grade]})` : ' (новый)'}${q.hasRequiredScheme ? ' – обязательная схема' : ''}`;
            return `<a class="hm-tile ${stCls} ${sch} ${cur}" href="#/q/${q.num}" title="${esc(titleTxt)}" aria-label="${esc(titleTxt)}">${padNum(q.num)}</a>`;
          }).join('')}
        </div>`;
      }).join('')}
    </div>
  </section>`;
}

function renderDetailedBlocks(blocks) {
  return blocks.map(block => {
    if (block.type === 'p') return `<p>${linkGlossary(block.text)}</p>`;
    if (block.type === 'list') {
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<ul>${block.items.map(i => `<li>${linkGlossary(i)}</li>`).join('')}</ul>`;
    }
    if (block.type === 'ol') {
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<ol>${block.items.map(i => `<li>${linkGlossary(i)}</li>`).join('')}</ol>`;
    }
    if (block.type === 'callout') {
      return `<div class="callout-box"><strong>${esc(block.title)}</strong>${linkGlossary(block.text)}</div>`;
    }
    if (block.type === 'table') {
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}
        <div class="table-wrap"><table class="data-table">
          <thead><tr>${block.headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${block.rows.map(r => `<tr>${r.map((cell, ci) => ci === 0 ? `<th scope="row">${linkGlossary(cell)}</th>` : `<td>${linkGlossary(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table></div>`;
    }
    return '';
  }).join('');
}

function renderMnemonic(q) {
  if (!q.mnemonic) return '';
  return `<details class="mnemonic-box">
    <summary>Мнемоника для запоминания</summary>
    <span class="mnemonic-code">${esc(q.mnemonic.label)}</span>
    <p class="small muted">${esc(q.mnemonic.hint)}</p>
  </details>`;
}

function renderTrapBox(qNum) {
  const trap = TRAP_BY_Q.get(qNum);
  if (!trap) return '';
  return `<details class="trap-box">
    <summary>Доп. вопрос от препода (на засыпку)</summary>
    <p class="trap-q">${linkGlossary(trap.question)}</p>
    <p class="trap-a">${linkGlossary(trap.answer)} <span class="muted small">(${esc(trap.page)})</span></p>
  </details>`;
}

function renderConfuseBox(dc) {
  if (!dc) return '';
  const row = dc.rows[0];
  return `<aside class="confuse-box" aria-label="${esc(dc.title)}">
    <div class="confuse-head">${esc(dc.title)}</div>
    <div class="confuse-grid">
      <div class="confuse-col"><strong>${esc(row.leftLabel)}</strong>${linkGlossary(row.left)}</div>
      <div class="confuse-col"><strong>${esc(row.rightLabel)}</strong>${linkGlossary(row.right)}</div>
    </div>
    ${dc.tip ? `<div class="confuse-tip">${linkGlossary(dc.tip)}</div>` : ''}
  </aside>`;
}

function renderFiguresGrid(figures, heading = 'Оригиналы рисунков из учебника ТПУ (2016)') {
  if (!figures?.length) return '';
  return `<section class="figures-section" style="margin-top:18px">
    <h3 style="font-family:var(--font-sans);font-size:0.96rem;margin:0 0 8px">${esc(heading)}</h3>
    <div class="figures-grid">
      ${figures.map(fig => `
        <figure class="scan-card">
          <button type="button" class="scan-frame" data-open-figure="${esc(fig.src)}" data-fig-caption="${esc(fig.caption)}" data-fig-page="${esc(fig.page)}" aria-label="Увеличить рисунок: ${esc(fig.caption)}">
            <img src="${esc(fig.src)}" alt="${esc(fig.caption)}" loading="lazy">
          </button>
          <figcaption>
            <span>${esc(fig.caption)}</span>
            <span class="badge tabular">${esc(fig.page)}</span>
          </figcaption>
        </figure>
      `).join('')}
    </div>
  </section>`;
}

function renderDiagramWidget(q, { compact = false } = {}) {
  if (!q.svgId || !DIAGRAMS[q.svgId]) return '';
  const def = DIAGRAMS[q.svgId];
  const st = getDiagramState(q.svgId);
  const masked = st.mode === 'mask';
  const isSchemeOk = masteredSchemes.has(q.num);
  const ids = (q.svgId === 'q8' && st.variant === 'bmp') ? def.order.filter(k => k !== 'ptv') : def.order;
  const activeNode = st.activeId ? def.nodes[st.activeId] : null;
  const showScanBtn = q.figures && q.figures.length > 0;

  return `<section class="scheme-block" data-diagram-host="${esc(q.svgId)}" data-q-num="${q.num}">
    <div class="scheme-toolbar">
      <div class="scheme-title-wrap">
        <h3>${esc(def.title)}</h3>
        <p>${esc(def.subtitle)}</p>
      </div>
      <div class="btn-row">
        ${def.variants.length ? `<div class="seg-group" role="group" aria-label="Вариант схемы">
          ${def.variants.map(v => `<button type="button" class="seg-btn" data-d-variant="${esc(v.id)}" aria-pressed="${st.variant === v.id}">${esc(v.label)}</button>`).join('')}
        </div>` : ''}
        <div class="seg-group" role="group" aria-label="Режим работы со схемой">
          <button type="button" class="seg-btn" data-d-mode="overview" aria-pressed="${st.mode === 'overview'}">Обзор</button>
          <button type="button" class="seg-btn" data-d-mode="mask" aria-pressed="${st.mode === 'mask'}">Скрыть подписи</button>
          <button type="button" class="seg-btn" data-d-mode="blank" aria-pressed="${st.mode === 'blank'}">Рисовать + эталон</button>
        </div>
      </div>
    </div>

    <div class="scheme-canvas">
      ${st.mode === 'blank' ? `<div class="sketchpad-slot" data-sketch-slot="${esc(q.svgId)}"></div>` : def.renderSvg({ variant: st.variant, masked, revealed: st.revealed, activeId: st.activeId })}
    </div>

    ${st.mode !== 'blank' ? `
      <div class="node-inspector">
        <div style="flex:1;min-width:200px">
          ${activeNode
            ? `<strong>${esc(activeNode.label)}:</strong> ${linkGlossary(activeNode.detail)}`
            : `<span class="muted">${masked ? `Скрыто элементов: ${ids.filter(id => !st.revealed.has(id)).length} из ${ids.length}. Нажмите на номер в схеме или «Открыть следующий».` : 'Нажмите на любой блок или подпись в схеме, чтобы увидеть пояснение.'}</span>`
          }
        </div>
        <div class="btn-row">
          ${masked ? `
            <button type="button" class="btn btn-sm" data-d-next="1">Открыть следующий</button>
            <button type="button" class="btn btn-sm" data-d-reveal-all="1">Показать всё</button>
          ` : ''}
          <button type="button" class="btn btn-sm" data-open-svg-zoom="${esc(q.svgId)}">На весь экран</button>
        </div>
      </div>
    ` : ''}

    <div class="scheme-foot">
      <label class="check-item" style="margin:0;font-weight:600">
        <input type="checkbox" data-toggle-scheme="${q.num}" ${isSchemeOk ? 'checked' : ''}>
        <span>Схему № ${q.num} рисую уверенно</span>
      </label>
      ${compact && showScanBtn ? `<button type="button" class="btn btn-sm" data-toggle-scans="${esc(q.svgId)}">${st.showScans ? 'Скрыть скан учебника' : 'Показать скан из учебника'}</button>` : ''}
    </div>

    ${compact && st.showScans ? `<div style="padding:12px;border-top:1px solid var(--border);background:var(--surface)">${renderFiguresGrid(q.figures, 'Оригинал из пособия ТПУ 2016')}</div>` : ''}
  </section>`;
}

// ---- Раздел 1: Вопросы ----
function filterQuestions() {
  const qNorm = norm(catalogState.query);
  return QUESTIONS.filter(q => {
    if (catalogState.section !== 'all' && q.section !== catalogState.section) return false;
    if (catalogState.onlySchemes && !q.hasRequiredScheme) return false;
    if (!qNorm) return true;
    const cleanNum = qNorm.replace(/^[#№]/, '').trim();
    if (/^\d+$/.test(cleanNum) && String(q.num) === cleanNum) return true;
    const hay = norm(`${q.num} ${q.title} ${q.shortTitle} ${q.searchTerms} ${q.shortAnswer}`);
    return hay.includes(qNorm);
  });
}

function renderRailItems(filtered) {
  if (!filtered.length) {
    return `<li class="muted small" style="padding:16px 12px">По запросу «${esc(catalogState.query)}» ничего не найдено.</li>`;
  }
  const grouped = catalogState.section === 'all' && !catalogState.query && !catalogState.onlySchemes;
  let html = '';
  let lastSec = null;
  for (const q of filtered) {
    if (grouped && q.section !== lastSec) {
      lastSec = q.section;
      const sec = SECTIONS.find(s => s.id === q.section);
      html += `<li class="rail-section-title">${esc(sec.title)} (${esc(sec.range)})</li>`;
    }
    const sel = catalogState.selectedNum === q.num;
    html += `<li>
      <a class="q-item${sel ? ' is-selected' : ''}" href="#/q/${q.num}" ${sel ? 'aria-current="true"' : ''}>
        <span class="status-dot ${statusDotClass(q)}" title="${esc(progress[q.id] ? GRADE_LABELS[progress[q.id].grade] : 'Новый')}"></span>
        <span class="q-num">${padNum(q.num)}</span>
        <span class="q-item-body">
          <span>${esc(q.shortTitle)}</span>
          <span class="q-item-meta">
            ${q.hasRequiredScheme ? '<span class="badge badge-scheme">Схема</span>' : ''}
            ${masteredSchemes.has(q.num) ? '<span class="badge badge-ok">Нарисовал</span>' : ''}
          </span>
        </span>
      </a>
    </li>`;
  }
  return html;
}

function renderQuestionDetail(q) {
  if (!q) {
    return `<div class="panel"><h2>Выберите вопрос слева</h2><p class="muted">Все 31 зачётных вопроса с ответами, интерактивными схемами, рисовалкой и доп. вопросами от препода.</p></div>`;
  }
  const sec = SECTIONS.find(s => s.id === q.section);
  const prev = q.num > 1 ? BY_NUM.get(q.num - 1) : null;
  const next = q.num < 31 ? BY_NUM.get(q.num + 1) : null;
  const d = catalogState.depth;
  const hasDrill = SEQUENCE_DRILLS.find(dr => dr.qNum === q.num);
  const highHint = cadence === 'sprint' ? 'через 1 день' : 'через 2–7 дн.';
  const midHint = cadence === 'sprint' ? 'сегодня' : 'завтра';

  return `
    <a class="btn btn-sm mobile-back" href="#/catalog">← Ко всем вопросам</a>
    <header class="q-header">
      <div class="q-meta-line">
        <span class="badge tabular">Вопрос ${padNum(q.num)} из 31</span>
        <span>${esc(sec.title)}</span>
        ${q.hasRequiredScheme ? '<span class="badge badge-scheme">Обязательная схема</span>' : ''}
        ${gradeBadgeMarkup(q)}
      </div>
      <h1 class="q-title">${esc(q.title)}</h1>
      <p class="small muted" style="margin:6px 0 0">${esc(q.pages)}${hasDrill ? ` · <a href="#/practice?tab=order&drill=${hasDrill.id}">Потренировать порядок</a>` : ''}</p>
    </header>

    <div class="tablist" role="tablist" aria-label="Глубина ответа">
      <button type="button" class="tab-btn" role="tab" data-depth="plan" aria-selected="${d === 'plan'}">План (30 сек)</button>
      <button type="button" class="tab-btn" role="tab" data-depth="short" aria-selected="${d === 'short'}">Кратко</button>
      <button type="button" class="tab-btn" role="tab" data-depth="detail" aria-selected="${d === 'detail'}">Подробно</button>
    </div>

    <div class="q-prose" role="tabpanel">
      ${d === 'plan' ? `
        <ol>${q.plan.map(p => `<li>${linkGlossary(p)}</li>`).join('')}</ol>
        ${renderMnemonic(q)}
      ` : d === 'short' ? `
        <p>${linkGlossary(q.shortAnswer)}</p>
        ${renderMnemonic(q)}
      ` : `
        ${renderDetailedBlocks(q.detailedBlocks)}
        ${renderMnemonic(q)}
      `}
    </div>

    ${renderTrapBox(q.num)}
    ${q.svgId ? renderDiagramWidget(q) : ''}
    ${q.figures?.length ? renderFiguresGrid(q.figures, q.hasRequiredScheme ? 'Оригиналы рисунков из пособия ТПУ (2016)' : 'Иллюстрации из пособия ТПУ (2016)') : ''}
    ${renderConfuseBox(q.dontConfuse)}

    <section class="checklist-box" aria-label="Самопроверка устного ответа">
      <h3>Проверьте себя перед переходом дальше</h3>
      ${q.checklist.map((item, i) => `
        <label class="check-item"><input type="checkbox" data-qchk="${q.num}-${i}"><span>${esc(item)}</span></label>
      `).join('')}
    </section>

    <footer class="q-footer">
      <div class="rate-row" aria-label="Оценить свой ответ">
        <button type="button" class="rate-btn rate-low" data-rate-q="${q.num}" data-rate-val="low">Забыл<small>сегодня</small></button>
        <button type="button" class="rate-btn rate-mid" data-rate-q="${q.num}" data-rate-val="mid">С подсказкой<small>${midHint}</small></button>
        <button type="button" class="rate-btn rate-high" data-rate-q="${q.num}" data-rate-val="high">Ответил сам<small>${highHint}</small></button>
      </div>
      <div class="btn-row">
        ${prev ? `<a class="btn btn-sm" href="#/q/${prev.num}">← № ${prev.num}</a>` : ''}
        ${next ? `<a class="btn btn-sm btn-primary" href="#/q/${next.num}">№ ${next.num} →</a>` : ''}
      </div>
    </footer>
  `;
}

function renderCatalog(isDetailView) {
  const filtered = filterQuestions();
  const activeQ = catalogState.selectedNum ? BY_NUM.get(catalogState.selectedNum) : null;

  mainView.innerHTML = `
    ${renderStorageWarning()}
    ${renderStatusStrip()}
    ${renderHeatmap()}
    <div class="workbench${isDetailView ? ' is-detail' : ''}">
      <aside class="rail" aria-label="Список вопросов к зачёту">
        <div class="rail-controls">
          <div class="search-wrap">
            <input type="search" id="catalog-search" class="search-input" placeholder="Поиск: номер, мардер, сув, ось…" value="${esc(catalogState.query)}" aria-label="Поиск по вопросам">
            <button type="button" class="search-clear" id="catalog-search-clear" aria-label="Очистить поиск" ${catalogState.query ? '' : 'hidden'}>✕</button>
          </div>
          <div class="filter-row" role="group" aria-label="Фильтр по разделам">
            <button type="button" class="chip" data-sec-filter="all" aria-pressed="${catalogState.section === 'all'}">Все 31</button>
            <button type="button" class="chip chip-scheme" id="filter-only-schemes" aria-pressed="${catalogState.onlySchemes}">Схемы (10)</button>
            ${SECTIONS.map(s => `<button type="button" class="chip" data-sec-filter="${s.id}" aria-pressed="${catalogState.section === s.id}">${esc(s.title)}</button>`).join('')}
          </div>
        </div>
        <ul class="rail-list" id="rail-list">${renderRailItems(filtered)}</ul>
      </aside>
      <article class="question-pane" id="question-pane">
        ${renderQuestionDetail(activeQ)}
      </article>
    </div>
  `;

  bindInlineCadence(mainView);
  bindCatalogControls();
  bindQuestionInteractive(mainView);
}

function bindInlineCadence(root) {
  root.querySelectorAll('[data-cadence-inline]').forEach(btn => {
    btn.addEventListener('click', () => {
      setCadence(btn.getAttribute('data-cadence-inline'));
      renderRoute({ preserveScroll: true });
    });
  });
}

function bindCatalogControls() {
  const hmToggle = document.getElementById('btn-heatmap-toggle');
  if (hmToggle) {
    hmToggle.addEventListener('click', () => {
      heatmapCollapsedMobile = !heatmapCollapsedMobile;
      const card = document.getElementById('heatmap-card');
      card.classList.toggle('is-collapsed', heatmapCollapsedMobile);
      hmToggle.textContent = heatmapCollapsedMobile ? 'Показать карту' : 'Скрыть карту';
    });
  }

  const search = document.getElementById('catalog-search');
  const clearBtn = document.getElementById('catalog-search-clear');
  const listEl = document.getElementById('rail-list');
  if (search) {
    search.addEventListener('input', () => {
      catalogState.query = search.value;
      clearBtn.hidden = !search.value;
      listEl.innerHTML = renderRailItems(filterQuestions());
    });
    search.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && search.value) {
        search.value = '';
        catalogState.query = '';
        clearBtn.hidden = true;
        listEl.innerHTML = renderRailItems(filterQuestions());
      }
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      catalogState.query = '';
      search.value = '';
      clearBtn.hidden = true;
      listEl.innerHTML = renderRailItems(filterQuestions());
      search.focus();
    });
  }
  document.querySelectorAll('[data-sec-filter]').forEach(btn => {
    btn.addEventListener('click', () => {
      catalogState.section = btn.getAttribute('data-sec-filter');
      document.querySelectorAll('[data-sec-filter]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'));
      listEl.innerHTML = renderRailItems(filterQuestions());
    });
  });
  const onlyBtn = document.getElementById('filter-only-schemes');
  if (onlyBtn) {
    onlyBtn.addEventListener('click', () => {
      catalogState.onlySchemes = !catalogState.onlySchemes;
      onlyBtn.setAttribute('aria-pressed', String(catalogState.onlySchemes));
      listEl.innerHTML = renderRailItems(filterQuestions());
    });
  }
}

function bindQuestionInteractive(root) {
  root.querySelectorAll('[data-depth]').forEach(btn => {
    btn.addEventListener('click', () => {
      catalogState.depth = btn.getAttribute('data-depth');
      const pane = document.getElementById('question-pane');
      const q = BY_NUM.get(catalogState.selectedNum);
      if (pane && q) {
        pane.innerHTML = renderQuestionDetail(q);
        bindQuestionInteractive(pane);
      }
    });
  });

  root.querySelectorAll('[data-rate-q]').forEach(btn => {
    btn.addEventListener('click', () => {
      const qNum = Number(btn.getAttribute('data-rate-q'));
      const grade = btn.getAttribute('data-rate-val');
      recordGrade(qNum, grade);
      announce(`Вопрос ${qNum}: отмечено «${GRADE_LABELS[grade]}».`);
      renderCatalog(parseRoute().name === 'question');
    });
  });

  bindDiagramHosts(root);
  bindFigureTriggers(root);
}

function bindDiagramHosts(root) {
  root.querySelectorAll('[data-diagram-host]').forEach(host => {
    const svgId = host.getAttribute('data-diagram-host');
    const qNum = Number(host.getAttribute('data-q-num'));
    const q = BY_NUM.get(qNum);
    const def = DIAGRAMS[svgId];
    const st = getDiagramState(svgId);
    const isCompact = Boolean(host.closest('#schemes-diagram-container'));

    // Если открыт режим «Рисовать + эталон» – монтируем Canvas-рисовалку
    const sketchSlot = host.querySelector(`[data-sketch-slot="${svgId}"]`);
    if (sketchSlot) {
      mountSketchpad(sketchSlot, {
        qNum,
        figureSrc: q.figures?.[0]?.src || '',
        figureCaption: q.figures?.[0]?.caption || '',
        svgHtml: def.renderSvg({ variant: st.variant, masked: false, revealed: new Set(def.order), activeId: null }),
        checklist: q.schemeChecklist || [],
      });
    }

    const rerenderHost = () => {
      const temp = document.createElement('div');
      temp.innerHTML = renderDiagramWidget(q, { compact: isCompact });
      const fresh = temp.firstElementChild;
      host.replaceWith(fresh);
      bindDiagramHosts(fresh.parentElement || document);
      bindFigureTriggers(fresh);
    };

    host.querySelectorAll('[data-d-variant]').forEach(btn => {
      btn.addEventListener('click', () => {
        st.variant = btn.getAttribute('data-d-variant');
        st.activeId = null;
        rerenderHost();
      });
    });

    host.querySelectorAll('[data-d-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        st.mode = btn.getAttribute('data-d-mode');
        if (st.mode === 'mask') st.revealed = new Set();
        st.activeId = null;
        rerenderHost();
      });
    });

    host.querySelectorAll('[data-node-id]').forEach(node => {
      const activate = () => {
        const id = node.getAttribute('data-node-id');
        if (st.mode === 'mask') st.revealed.add(id);
        st.activeId = id;
        rerenderHost();
      };
      node.addEventListener('click', activate);
      node.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); }
      });
    });

    const nextBtn = host.querySelector('[data-d-next]');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const ids = (svgId === 'q8' && st.variant === 'bmp') ? def.order.filter(k => k !== 'ptv') : def.order;
        const hiddenId = ids.find(id => !st.revealed.has(id));
        if (hiddenId) { st.revealed.add(hiddenId); st.activeId = hiddenId; rerenderHost(); }
      });
    }

    const revealAllBtn = host.querySelector('[data-d-reveal-all]');
    if (revealAllBtn) {
      revealAllBtn.addEventListener('click', () => { def.order.forEach(id => st.revealed.add(id)); rerenderHost(); });
    }

    const zoomBtn = host.querySelector('[data-open-svg-zoom]');
    if (zoomBtn) zoomBtn.addEventListener('click', () => openSvgModal(svgId));

    const toggleScanBtn = host.querySelector('[data-toggle-scans]');
    if (toggleScanBtn) toggleScanBtn.addEventListener('click', () => { st.showScans = !st.showScans; rerenderHost(); });

    const schemeChk = host.querySelector('[data-toggle-scheme]');
    if (schemeChk) {
      schemeChk.addEventListener('change', () => {
        toggleSchemeMastered(qNum, schemeChk.checked);
        announce(`Схема № ${qNum}: ${schemeChk.checked ? 'отмечена как уверенная' : 'снята отметка'}.`);
        const s = getStats();
        const stripCounter = document.querySelector('#schemes-count-live');
        if (stripCounter) stripCounter.textContent = `${s.schemesDone} из ${s.schemesTotal}`;
      });
    }
  });
}

function bindFigureTriggers(root) {
  root.querySelectorAll('[data-open-figure]').forEach(btn => {
    btn.addEventListener('click', () => {
      openImageModal(
        btn.getAttribute('data-open-figure'),
        btn.getAttribute('data-fig-caption') || 'Рисунок из учебника',
        btn.getAttribute('data-fig-page') || '',
      );
    });
  });
}

// ---- Раздел 2: Тренировка (3 вкладки: Устные карточки | Блиц-засыпка | Собери по порядку) ----
function initPracticeQueue(scope) {
  practiceState.scope = scope;
  const today = dayKey();
  let nums = [];
  if (scope === 'due') nums = QUESTIONS.filter(q => !progress[q.id] || progress[q.id].due <= today).map(q => q.num);
  else if (scope === 'weak') nums = QUESTIONS.filter(q => !progress[q.id] || progress[q.id].grade !== 'high').map(q => q.num);
  else if (scope === 'schemes') nums = [...REQUIRED_SCHEME_NUMS];
  else if (scope.startsWith('section:')) nums = QUESTIONS.filter(q => q.section === scope.slice(8)).map(q => q.num);
  else nums = QUESTIONS.map(q => q.num);
  practiceState.queue = nums;
  practiceState.idx = 0;
  practiceState.showHint = false;
  practiceState.showAnswer = false;
  practiceState.doneCount = 0;
  practiceState.sessionStats = { low: 0, mid: 0, high: 0 };
}

function initBlitzQueue(filter) {
  blitzState.filter = filter;
  blitzState.queue = PROFESSOR_TRAPS
    .filter(t => filter === 'all' || !blitzMastered.has(t.id))
    .map(t => t.id);
  blitzState.idx = 0;
  blitzState.showAnswer = false;
}

function initOrderDrill(drillId) {
  const drill = SEQUENCE_DRILLS.find(d => d.id === drillId) || SEQUENCE_DRILLS[0];
  orderState.drillId = drill.id;
  orderState.pool = drill.items.map((text, idx) => ({ idx, text })).sort(() => Math.random() - 0.5);
  orderState.chosen = [];
  orderState.checked = false;
}

function formatTimer(sec) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function renderPractice() {
  const tab = practiceState.tab;
  const headerTabs = `
    <div class="page-head">
      <h1>Тренировка устного зачёта</h1>
      <p>Устные карточки под ваш срок, блиц по каверзным вопросам преподавателя и сборка строгих алгоритмов по порядку.</p>
    </div>
    <div class="tablist" role="tablist" aria-label="Режимы тренировки">
      <a class="tab-btn" role="tab" href="#/practice?tab=cards" aria-selected="${tab === 'cards'}" style="text-decoration:none">Устные карточки</a>
      <a class="tab-btn" role="tab" href="#/practice?tab=blitz" aria-selected="${tab === 'blitz'}" style="text-decoration:none">Блиц-засыпка (${blitzMastered.size}/31)</a>
      <a class="tab-btn" role="tab" href="#/practice?tab=order" aria-selected="${tab === 'order'}" style="text-decoration:none">Собери по порядку</a>
    </div>
  `;

  if (tab === 'blitz') {
    const trapId = blitzState.queue[blitzState.idx];
    const trap = PROFESSOR_TRAPS.find(t => t.id === trapId);
    mainView.innerHTML = `${headerTabs}
      <div class="btn-row" style="margin-bottom:14px">
        <button type="button" class="chip" data-b-filter="all" aria-pressed="${blitzState.filter === 'all'}">Все 31</button>
        <button type="button" class="chip" data-b-filter="todo" aria-pressed="${blitzState.filter === 'todo'}">Неусвоенные (${PROFESSOR_TRAPS.length - blitzMastered.size})</button>
      </div>
      <section class="panel" style="max-width:780px">
        ${!trap ? `
          <h2>Блиц завершён!</h2>
          <p class="muted">Уверенных ответов: <strong>${blitzMastered.size} из 31</strong>.</p>
          <button type="button" class="btn btn-primary" id="btn-blitz-restart">Пройти снова</button>
        ` : `
          <div class="q-meta-line">
            <span class="badge badge-scheme">Доп. вопрос от препода</span>
            <span class="badge tabular">${blitzState.idx + 1} / ${blitzState.queue.length}</span>
            <a class="small" href="#/q/${trap.qNum}">К вопросу № ${trap.qNum}</a>
            ${blitzMastered.has(trap.id) ? '<span class="badge badge-ok">Уверенно</span>' : ''}
          </div>
          <h2 class="q-title" style="font-size:1.32rem;margin-bottom:14px">${linkGlossary(trap.question)}</h2>
          ${!blitzState.showAnswer ? `
            <button type="button" class="btn btn-primary" id="btn-blitz-reveal">Показать ответ (Space)</button>
          ` : `
            <div class="callout-box"><strong>Ответ по пособию (${esc(trap.page)})</strong>${linkGlossary(trap.answer)}</div>
            <div class="rate-row" style="margin-top:14px">
              <button type="button" class="rate-btn rate-low" data-b-rate="repeat">Повторить</button>
              <button type="button" class="rate-btn rate-high" data-b-rate="ok">Ответил уверенно</button>
            </div>
          `}
        `}
      </section>
    `;

    document.querySelectorAll('[data-b-filter]').forEach(b => {
      b.addEventListener('click', () => { initBlitzQueue(b.getAttribute('data-b-filter')); renderPractice(); });
    });
    const rb = document.getElementById('btn-blitz-reveal');
    if (rb) rb.addEventListener('click', () => { blitzState.showAnswer = true; renderPractice(); });
    const rs = document.getElementById('btn-blitz-restart');
    if (rs) rs.addEventListener('click', () => { initBlitzQueue('all'); renderPractice(); });
    document.querySelectorAll('[data-b-rate]').forEach(b => {
      b.addEventListener('click', () => {
        const val = b.getAttribute('data-b-rate');
        if (val === 'ok') toggleBlitzMastered(trap.id, true);
        else toggleBlitzMastered(trap.id, false);
        blitzState.idx++;
        blitzState.showAnswer = false;
        renderPractice();
      });
    });
    return;
  }

  if (tab === 'order') {
    const drill = SEQUENCE_DRILLS.find(d => d.id === orderState.drillId) || SEQUENCE_DRILLS[0];
    const allPlaced = orderState.pool.length === 0;
    const exactCount = orderState.chosen.filter((item, i) => item.idx === i).length;

    mainView.innerHTML = `${headerTabs}
      <div class="schemes-picker" role="group" aria-label="Выбор алгоритма">
        ${SEQUENCE_DRILLS.map(d => `<button type="button" class="btn btn-sm ${d.id === drill.id ? 'btn-primary' : ''}" data-o-drill="${d.id}">№ ${d.qNum}: ${esc(d.title)}</button>`).join('')}
      </div>
      <section class="panel">
        <div class="q-meta-line">
          <span class="badge tabular">Вопрос № ${drill.qNum}</span>
          <a class="small" href="#/q/${drill.qNum}">Открыть полный разбор</a>
        </div>
        <h2 style="font-size:1.25rem;margin-bottom:4px">${esc(drill.title)}</h2>
        <p class="small muted">${esc(drill.subtitle)} Нажмите на шаг слева, чтобы добавить его в цепочку справа.</p>

        <div class="order-layout">
          <div class="order-col">
            <h3>Перемешанные шаги (${orderState.pool.length})</h3>
            ${orderState.pool.length
              ? orderState.pool.map(item => `<button type="button" class="order-item" data-o-add="${item.idx}"><span>${esc(item.text)}</span><span class="muted">+</span></button>`).join('')
              : '<p class="small muted">Все шаги перенесены – нажмите «Проверить порядок».</p>'
            }
          </div>
          <div class="order-col">
            <h3>Ваш порядок (${orderState.chosen.length} / ${drill.items.length})</h3>
            ${orderState.chosen.length
              ? orderState.chosen.map((item, pos) => {
                  const stateCls = !orderState.checked ? '' : item.idx === pos ? ' is-right' : ' is-wrong';
                  return `<div class="order-slot">
                    <button type="button" class="order-item${stateCls}" data-o-remove="${pos}" title="Убрать обратно">
                      <span><strong>${pos + 1}.</strong> ${esc(item.text)}${orderState.checked && item.idx !== pos ? ` <em class="small">(должен быть № ${item.idx + 1})</em>` : ''}</span>
                      <span>✕</span>
                    </button>
                    <div class="order-move">
                      <button type="button" data-o-up="${pos}" ${pos === 0 ? 'disabled' : ''} aria-label="Выше">↑</button>
                      <button type="button" data-o-dn="${pos}" ${pos === orderState.chosen.length - 1 ? 'disabled' : ''} aria-label="Ниже">↓</button>
                    </div>
                  </div>`;
                }).join('')
              : '<p class="small muted">Пока пусто. Выберите первый шаг слева.</p>'
            }
          </div>
        </div>

        <div class="btn-row">
          <button type="button" class="btn btn-primary" id="btn-order-check" ${orderState.chosen.length === 0 ? 'disabled' : ''}>Проверить порядок</button>
          <button type="button" class="btn" id="btn-order-show">Показать эталон</button>
          <button type="button" class="btn" id="btn-order-shuffle">Перемешать снова</button>
        </div>
        ${orderState.checked ? `<div class="callout-box" style="margin-top:12px"><strong>Результат: ${exactCount} из ${drill.items.length} на своих местах</strong>${allPlaced && exactCount === drill.items.length ? 'Безупречно! Этот перечень можно смело отвечать на зачёте.' : 'Красные пункты стоят не на своём месте – исправьте кнопками ↑ / ↓ и проверьте снова.'}</div>` : ''}
      </section>
    `;

    document.querySelectorAll('[data-o-drill]').forEach(b => b.addEventListener('click', () => { initOrderDrill(b.getAttribute('data-o-drill')); renderPractice(); }));
    document.querySelectorAll('[data-o-add]').forEach(b => b.addEventListener('click', () => {
      const idx = Number(b.getAttribute('data-o-add'));
      const pos = orderState.pool.findIndex(x => x.idx === idx);
      if (pos >= 0) {
        orderState.chosen.push(orderState.pool.splice(pos, 1)[0]);
        orderState.checked = false;
        renderPractice();
      }
    }));
    document.querySelectorAll('[data-o-remove]').forEach(b => b.addEventListener('click', () => {
      const pos = Number(b.getAttribute('data-o-remove'));
      orderState.pool.push(orderState.chosen.splice(pos, 1)[0]);
      orderState.checked = false;
      renderPractice();
    }));
    document.querySelectorAll('[data-o-up]').forEach(b => b.addEventListener('click', () => {
      const pos = Number(b.getAttribute('data-o-up'));
      if (pos > 0) { [orderState.chosen[pos - 1], orderState.chosen[pos]] = [orderState.chosen[pos], orderState.chosen[pos - 1]]; orderState.checked = false; renderPractice(); }
    }));
    document.querySelectorAll('[data-o-dn]').forEach(b => b.addEventListener('click', () => {
      const pos = Number(b.getAttribute('data-o-dn'));
      if (pos + 1 < orderState.chosen.length) { [orderState.chosen[pos + 1], orderState.chosen[pos]] = [orderState.chosen[pos], orderState.chosen[pos + 1]]; orderState.checked = false; renderPractice(); }
    }));
    document.getElementById('btn-order-check').addEventListener('click', () => { orderState.checked = true; renderPractice(); });
    document.getElementById('btn-order-shuffle').addEventListener('click', () => { initOrderDrill(drill.id); renderPractice(); });
    document.getElementById('btn-order-show').addEventListener('click', () => {
      orderState.chosen = drill.items.map((text, idx) => ({ idx, text }));
      orderState.pool = [];
      orderState.checked = true;
      renderPractice();
    });
    return;
  }

  // Вкладка 1: Устные карточки
  const qNum = practiceState.queue[practiceState.idx];
  const q = qNum ? BY_NUM.get(qNum) : null;
  const totalQ = practiceState.queue.length;
  const scopeOptions = [
    { id: 'all', label: 'Все 31' },
    { id: 'due', label: 'К повторению' },
    { id: 'weak', label: 'Слабые / новые' },
    { id: 'schemes', label: 'Только схемы (10)' },
    ...SECTIONS.map(s => ({ id: `section:${s.id}`, label: s.title })),
  ];
  const midLbl = cadence === 'sprint' ? 'в этом круге' : 'завтра';
  const highLbl = cadence === 'sprint' ? '1 день' : '2–7 дн.';

  mainView.innerHTML = `${headerTabs}
    <div class="filter-row" style="margin-bottom:16px" role="group" aria-label="Выбор набора вопросов">
      ${scopeOptions.map(o => `<button type="button" class="chip" data-p-scope="${esc(o.id)}" aria-pressed="${practiceState.scope === o.id}">${esc(o.label)}</button>`).join('')}
    </div>

    <div class="practice-layout">
      <section class="practice-card" id="practice-card">
        ${!q ? `
          <h2>Сессия завершена</h2>
          <p class="muted">Ответов в этой сессии: ${practiceState.doneCount}. Ответил сам: ${practiceState.sessionStats.high}, с подсказкой: ${practiceState.sessionStats.mid}, забыл: ${practiceState.sessionStats.low}.</p>
          <div class="btn-row" style="margin-top:14px">
            <button type="button" class="btn btn-primary" id="btn-practice-restart">Пройти снова</button>
            <a class="btn" href="#/exam?mode=ticket">Пробный билет</a>
          </div>
        ` : `
          <div class="q-meta-line">
            <span class="badge tabular">Вопрос ${padNum(q.num)}</span>
            <span class="badge tabular">Карточка ${practiceState.idx + 1} из ${totalQ}</span>
            ${q.hasRequiredScheme ? '<span class="badge badge-scheme">Нужна схема</span>' : ''}
            ${gradeBadgeMarkup(q)}
          </div>
          <h2 class="q-title" style="margin-bottom:14px">${esc(q.title)}</h2>
          ${!practiceState.showAnswer ? `
            <p class="muted">Ответьте вслух своими словами (определение → перечень → пояснение/цифры).</p>
            <div class="btn-row" style="margin-top:16px">
              <button type="button" class="btn btn-primary" id="btn-p-reveal">Показать ответ <span class="small" style="opacity:.8">(Space)</span></button>
              <button type="button" class="btn" id="btn-p-hint">${practiceState.showHint ? 'Скрыть план' : 'Подсказка (план)'}</button>
              <button type="button" class="btn" id="btn-p-skip">Пропустить</button>
            </div>
            ${practiceState.showHint ? `<div class="callout-box" style="margin-top:16px"><strong>Опорный план</strong><ol style="margin:0">${q.plan.map(p => `<li>${linkGlossary(p)}</li>`).join('')}</ol></div>` : ''}
          ` : `
            <div class="btn-row" style="margin-bottom:14px">
              <button type="button" class="btn btn-sm" id="btn-p-hide">Скрыть ответ</button>
              <a class="btn btn-sm" href="#/q/${q.num}">Полный разбор № ${q.num}</a>
            </div>
            <div class="callout-box"><strong>Краткий ответ</strong>${linkGlossary(q.shortAnswer)}</div>
            ${renderTrapBox(q.num)}
            ${renderMnemonic(q)}
            ${q.svgId ? renderDiagramWidget(q, { compact: true }) : ''}
            ${!q.svgId && q.figures?.length ? renderFiguresGrid(q.figures, 'Иллюстрация из пособия') : ''}
            <div class="checklist-box">
              <h3>Критерии самопроверки</h3>
              ${q.checklist.map((item, i) => `<label class="check-item"><input type="checkbox" data-pchk="${i}"><span>${esc(item)}</span></label>`).join('')}
            </div>
            <div style="margin-top:18px">
              <p class="small muted" style="margin-bottom:8px">Как получилось? (клавиши 1, 2, 3)</p>
              <div class="rate-row">
                <button type="button" class="rate-btn rate-low" data-p-rate="low">1. Забыл<small>через 2 карточки</small></button>
                <button type="button" class="rate-btn rate-mid" data-p-rate="mid">2. С подсказкой<small>${midLbl}</small></button>
                <button type="button" class="rate-btn rate-high" data-p-rate="high">3. Ответил сам<small>${highLbl}</small></button>
              </div>
            </div>
          `}
        `}
      </section>

      <aside class="practice-side">
        <h2 style="font-family:var(--font-sans);font-size:1rem;margin-bottom:6px">Прогресс сессии</h2>
        <div class="small muted tabular">Пройдено: ${practiceState.doneCount} | Осталось: ${Math.max(0, totalQ - practiceState.idx)}</div>
        <div class="progress-bar"><span style="width:${totalQ ? Math.round((practiceState.idx / totalQ) * 100) : 100}%"></span></div>
        <span class="small muted" style="display:block;margin-bottom:5px">Режим повторения</span>
        <div class="seg-group" style="width:100%" role="group" aria-label="Срок подготовки">
          <button type="button" class="seg-btn" style="flex:1" data-cadence-inline="sprint" aria-pressed="${cadence === 'sprint'}">Завтра</button>
          <button type="button" class="seg-btn" style="flex:1" data-cadence-inline="week" aria-pressed="${cadence === 'week'}">3–7 дн.</button>
        </div>
        <hr style="border:0;border-top:1px solid var(--border);margin:14px 0">
        <h2 style="font-family:var(--font-sans);font-size:0.95rem;margin-bottom:2px">Таймер ответа</h2>
        <div class="timer-readout" id="practice-timer-display">${formatTimer(practiceState.timerSec)}</div>
        <div class="btn-row">
          <button type="button" class="btn btn-sm" id="btn-p-timer-toggle">${practiceState.timerRunning ? 'Пауза' : 'Запустить'}</button>
          <button type="button" class="btn btn-sm" id="btn-p-timer-reset">1:30</button>
          <button type="button" class="btn btn-sm" id="btn-p-timer-3m">3:00</button>
        </div>
      </aside>
    </div>
  `;

  bindInlineCadence(mainView);
  document.querySelectorAll('[data-p-scope]').forEach(btn => btn.addEventListener('click', () => { initPracticeQueue(btn.getAttribute('data-p-scope')); renderPractice(); }));
  const restartBtn = document.getElementById('btn-practice-restart');
  if (restartBtn) restartBtn.addEventListener('click', () => { initPracticeQueue(practiceState.scope); renderPractice(); });
  const revealBtn = document.getElementById('btn-p-reveal');
  if (revealBtn) revealBtn.addEventListener('click', () => { practiceState.showAnswer = true; renderPractice(); });
  const hideBtn = document.getElementById('btn-p-hide');
  if (hideBtn) hideBtn.addEventListener('click', () => { practiceState.showAnswer = false; renderPractice(); });
  const hintBtn = document.getElementById('btn-p-hint');
  if (hintBtn) hintBtn.addEventListener('click', () => { practiceState.showHint = !practiceState.showHint; renderPractice(); });
  const skipBtn = document.getElementById('btn-p-skip');
  if (skipBtn) skipBtn.addEventListener('click', () => { practiceState.idx++; practiceState.showHint = false; practiceState.showAnswer = false; renderPractice(); });
  document.querySelectorAll('[data-p-rate]').forEach(btn => btn.addEventListener('click', () => submitPracticeRate(btn.getAttribute('data-p-rate'))));

  const timerToggle = document.getElementById('btn-p-timer-toggle');
  if (timerToggle) {
    timerToggle.addEventListener('click', () => {
      if (practiceState.timerRunning) {
        clearInterval(practiceState.timerHandle);
        practiceState.timerHandle = null;
        practiceState.timerRunning = false;
      } else {
        practiceState.timerRunning = true;
        practiceState.timerHandle = setInterval(() => {
          practiceState.timerSec = Math.max(0, practiceState.timerSec - 1);
          const el = document.getElementById('practice-timer-display');
          if (el) el.textContent = formatTimer(practiceState.timerSec);
          if (practiceState.timerSec === 0) {
            clearInterval(practiceState.timerHandle);
            practiceState.timerHandle = null;
            practiceState.timerRunning = false;
            announce('Время ответа истекло.');
          }
        }, 1000);
      }
      timerToggle.textContent = practiceState.timerRunning ? 'Пауза' : 'Запустить';
    });
  }
  const tReset = document.getElementById('btn-p-timer-reset');
  if (tReset) tReset.addEventListener('click', () => { practiceState.timerSec = 90; document.getElementById('practice-timer-display').textContent = formatTimer(90); });
  const t3m = document.getElementById('btn-p-timer-3m');
  if (t3m) t3m.addEventListener('click', () => { practiceState.timerSec = 180; document.getElementById('practice-timer-display').textContent = formatTimer(180); });

  bindDiagramHosts(mainView);
  bindFigureTriggers(mainView);
}

function submitPracticeRate(grade) {
  const qNum = practiceState.queue[practiceState.idx];
  if (!qNum) return;
  recordGrade(qNum, grade);
  practiceState.doneCount++;
  practiceState.sessionStats[grade]++;
  if (grade === 'low' || (grade === 'mid' && cadence === 'sprint')) {
    const gap = grade === 'low' ? 3 : 5;
    practiceState.queue.splice(Math.min(practiceState.queue.length, practiceState.idx + gap), 0, qNum);
  }
  practiceState.idx++;
  practiceState.showHint = false;
  practiceState.showAnswer = false;
  announce(`Оценено: ${GRADE_LABELS[grade]}.`);
  renderPractice();
}

// ---- Раздел 3: Схемы, Матрёшка масштабов, Цифры, Таблицы, Знаки и словарь ----
function renderMatryoshkaSvg() {
  const boxes = [
    { id: 'msb', x: 18, y: 20, w: 344, h: 244, lbl: 'МСБ – батальон (508/563 чел.)', sub: 'БРО 3–5×2,5 км | полоса до 3 (5) км' },
    { id: 'msr', x: 42, y: 66, w: 296, h: 182, lbl: 'МСР – рота (112/121 чел.)', sub: 'ОП 1–1,5×1 км | фронт до 1500 м' },
    { id: 'msv', x: 66, y: 116, w: 248, h: 116, lbl: 'МСВ – взвод (~30 чел.)', sub: 'ОП до 500×400 м | фронт до 300 м' },
    { id: 'mso', x: 92, y: 168, w: 196, h: 48, lbl: 'МСО – 9 чел., 1 БМП', sub: 'об. 100 м | наст. 50 м' },
  ];
  return `<svg viewBox="0 0 380 284" class="matryoshka-svg" role="img" aria-label="Вложенность масштабов МСО, МСВ, МСР, МСБ">
    ${boxes.map(b => {
      const act = activeScaleId === b.id;
      return `<g class="scale-tier-box" data-scale-pick="${b.id}" role="button" tabindex="0" aria-label="${esc(b.lbl)}">
        <rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="${act ? 'var(--accent-soft)' : 'var(--bg)'}" stroke="${act ? 'var(--accent)' : 'var(--border-strong)'}" stroke-width="${act ? 2.6 : 1.5}"/>
        <text x="${b.x + 12}" y="${b.y + 20}" font-size="11.5" font-weight="700" fill="${act ? 'var(--accent)' : 'var(--ink)'}">${esc(b.lbl)}</text>
        <text x="${b.x + 12}" y="${b.y + 35}" font-size="9.5" fill="var(--ink-muted)">${esc(b.sub)}</text>
      </g>`;
    }).join('')}
  </svg>`;
}

function renderGlossaryCards() {
  const q = norm(glossarySearch);
  const items = GLOSSARY.filter(g => !q || norm(`${g.term} ${g.full} ${g.note}`).includes(q));
  if (!items.length) return '<p class="muted small">Ничего не найдено.</p>';
  return items.map(g => `
    <article class="glossary-card">
      <div><strong>${esc(g.term)}</strong> – ${esc(g.full)}</div>
      <p class="small muted" style="margin:3px 0 0">${esc(g.note)}${g.qNum ? ` <a href="#/q/${g.qNum}">№ ${g.qNum}</a>` : ''}</p>
    </article>
  `).join('');
}

function renderSchemes(activeTab, selectedNum) {
  const validTab = ['diagrams', 'scale', 'numbers', 'compare', 'symbols'].includes(activeTab) ? activeTab : 'diagrams';
  const s = getStats();
  const targetNum = REQUIRED_SCHEME_NUMS.includes(selectedNum) ? selectedNum : REQUIRED_SCHEME_NUMS[0];
  const targetQ = BY_NUM.get(targetNum);

  let bodyHtml = '';
  if (validTab === 'diagrams') {
    bodyHtml = `
      <div class="schemes-picker" role="group" aria-label="10 обязательных схем">
        ${REQUIRED_SCHEME_NUMS.map(num => {
          const q = BY_NUM.get(num);
          const ok = masteredSchemes.has(num);
          return `<a class="btn btn-sm ${num === targetNum ? 'btn-primary' : ''}" href="#/schemes?tab=diagrams&q=${num}">${ok ? '✓ ' : ''}№ ${num} ${esc(q.shortTitle.replace(' (структура и БЧС)', '').replace(' (схема)', ''))}</a>`;
        }).join('')}
      </div>
      <div id="schemes-diagram-container">
        <div class="q-meta-line" style="margin-bottom:6px">
          <span class="badge tabular">Вопрос № ${targetQ.num}</span>
          <a class="small" href="#/q/${targetQ.num}">Открыть полный текст ответа</a>
        </div>
        ${renderDiagramWidget(targetQ, { compact: true })}
      </div>
    `;
  } else if (validTab === 'scale') {
    const tier = SCALE_LADDER.find(t => t.id === activeScaleId) || SCALE_LADDER[2];
    bodyHtml = `
      <div class="scale-layout">
        ${renderMatryoshkaSvg()}
        <section class="panel">
          <div class="q-meta-line">
            <span class="badge badge-ok">${esc(tier.code)}</span>
            <span class="small muted">Нажмите на уровень матрёшки слева</span>
          </div>
          <h2 style="font-size:1.3rem">${esc(tier.title)}</h2>
          <ul style="margin-top:8px">
            <li><strong>Состав:</strong> ${linkGlossary(tier.staff)}</li>
            <li><strong>В обороне:</strong> ${linkGlossary(tier.defense)}</li>
            <li><strong>В наступлении:</strong> ${linkGlossary(tier.offense)}</li>
            <li><strong>Знак КНП:</strong> ${esc(tier.knp)}</li>
          </ul>
          <div class="btn-row" style="margin-top:12px">
            ${tier.qNums.map(n => `<a class="btn btn-sm" href="#/q/${n}">Вопрос № ${n}</a>`).join('')}
          </div>
        </section>
      </div>
      <section class="panel">
        <h2 style="font-size:1.15rem">Сводная шкала масштабов (МСО → МСБ)</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Уровень</th><th>Состав</th><th>Оборона</th><th>Наступление</th><th>КНП</th></tr></thead>
            <tbody>
              ${SCALE_LADDER.map(t => `<tr><th scope="row">${esc(t.code)}</th><td>${linkGlossary(t.staff)}</td><td>${linkGlossary(t.defense)}</td><td>${linkGlossary(t.offense)}</td><td>${esc(t.knp)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </section>
    `;
  } else if (validTab === 'numbers') {
    const item = NUMBERS_QUIZ[numbersState.order[numbersState.idx]];
    const isFinished = numbersState.idx >= NUMBERS_QUIZ.length;
    bodyHtml = `
      <section class="panel" style="max-width:780px">
        <div class="q-meta-line">
          <span class="badge tabular">Тренажёр цифр и БЧС</span>
          <span class="badge tabular">Верно: ${numbersState.correct} из ${numbersState.total}</span>
          ${!isFinished ? `<span class="badge tabular">Вопрос ${numbersState.idx + 1} / ${NUMBERS_QUIZ.length}</span>` : ''}
        </div>
        ${isFinished ? `
          <h2>Все 24 вопроса пройдены</h2>
          <p class="muted">Результат: <strong>${numbersState.correct} из ${NUMBERS_QUIZ.length}</strong>.</p>
          <button type="button" class="btn btn-primary" id="btn-num-restart">Начать заново в случайном порядке</button>
        ` : `
          <h2 class="q-title" style="font-size:1.3rem;margin-bottom:6px">${esc(item.prompt)}</h2>
          <p class="small muted">Единицы измерения: ${esc(item.unit)} · к вопросу <a href="#/q/${item.qNum}">№ ${item.qNum}</a></p>
          <div class="quiz-grid">
            ${item.options.map(opt => {
              let cls = 'quiz-opt';
              if (numbersState.answered !== null) {
                if (opt === item.answer) cls += ' is-correct';
                else if (opt === numbersState.answered) cls += ' is-wrong';
              }
              return `<button type="button" class="${cls}" data-num-opt="${esc(opt)}" ${numbersState.answered !== null ? 'disabled' : ''}>${esc(opt)} <span class="muted small">${esc(item.unit)}</span></button>`;
            }).join('')}
          </div>
          ${numbersState.answered !== null ? `
            <div class="callout-box">
              <strong>${numbersState.answered === item.answer ? 'Верно!' : `Правильный ответ: ${esc(item.answer)} ${esc(item.unit)}`}</strong>
              ${linkGlossary(item.explanation)} <span class="muted small">(${esc(item.page)})</span>
            </div>
            <button type="button" class="btn btn-primary" id="btn-num-next">${numbersState.idx + 1 < NUMBERS_QUIZ.length ? 'Следующая цифра' : 'Показать итог'}</button>
          ` : ''}
        `}
      </section>
    `;
  } else if (validTab === 'compare') {
    bodyHtml = `
      <section class="panel" style="margin-bottom:20px">
        <h2 style="font-size:1.25rem">${esc(BATTALION_COMPARISON.title)}</h2>
        <p class="small muted">${esc(BATTALION_COMPARISON.note)}</p>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr>${BATTALION_COMPARISON.columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
            <tbody>${BATTALION_COMPARISON.rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${linkGlossary(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
      </section>
      <h2 style="font-size:1.25rem;margin-bottom:10px">8 главных пар «Не перепутай»</h2>
      ${CONFUSE_PAIRS.map(p => renderConfuseBox({
        title: p.title,
        rows: [{ aspect: p.aspect, leftLabel: p.leftLabel, left: p.left, rightLabel: p.rightLabel, right: p.right }],
        tip: p.tip,
      })).join('')}
    `;
  } else {
    bodyHtml = `
      <h2 style="font-size:1.2rem;margin-bottom:8px">12 базовых условных обозначений</h2>
      <p class="muted small" style="margin-bottom:12px">Красный – свои подразделения, синий – противник.</p>
      <div class="symbols-grid" style="margin-bottom:26px">
        ${TACTICAL_SYMBOLS.map(sym => `<article class="symbol-card">${sym.svg}<div><h3>${esc(sym.label)}</h3><p>${esc(sym.desc)}</p></div></article>`).join('')}
      </div>
      <section class="panel">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px">
          <h2 style="font-size:1.2rem;margin:0">Словарь аббревиатур (${GLOSSARY.length})</h2>
          <input type="search" id="glossary-search" class="search-input" style="max-width:280px" placeholder="Поиск: гпулв, скк, ррбк…" value="${esc(glossarySearch)}" aria-label="Поиск по словарю">
        </div>
        <div class="glossary-grid" id="glossary-grid">${renderGlossaryCards()}</div>
      </section>
    `;
  }

  mainView.innerHTML = `
    <div class="page-head" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:10px">
      <div>
        <h1>Схемы и цифры</h1>
        <p>Интерактивные тактические схемы с рисовалкой, «Матрёшка масштабов», тренажёр БЧС, таблицы и словарь.</p>
      </div>
      <span class="badge badge-ok tabular">Схемы: <span id="schemes-count-live">${s.schemesDone} из ${s.schemesTotal}</span></span>
    </div>

    <div class="tablist" role="tablist" aria-label="Подразделы практикума">
      <a class="tab-btn" role="tab" href="#/schemes?tab=diagrams&q=${targetNum}" aria-selected="${validTab === 'diagrams'}" style="text-decoration:none">10 схем</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=scale" aria-selected="${validTab === 'scale'}" style="text-decoration:none">Матрёшка масштабов</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=numbers" aria-selected="${validTab === 'numbers'}" style="text-decoration:none">Тренажёр цифр</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=compare" aria-selected="${validTab === 'compare'}" style="text-decoration:none">Таблицы и пары</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=symbols" aria-selected="${validTab === 'symbols'}" style="text-decoration:none">Знаки и словарь</a>
    </div>
    ${bodyHtml}
  `;

  if (validTab === 'diagrams') {
    bindDiagramHosts(mainView);
    bindFigureTriggers(mainView);
  } else if (validTab === 'scale') {
    mainView.querySelectorAll('[data-scale-pick]').forEach(el => {
      const pick = () => { activeScaleId = el.getAttribute('data-scale-pick'); renderSchemes('scale', targetNum); };
      el.addEventListener('click', pick);
      el.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } });
    });
  } else if (validTab === 'numbers') {
    document.querySelectorAll('[data-num-opt]').forEach(btn => btn.addEventListener('click', () => {
      const picked = btn.getAttribute('data-num-opt');
      const item = NUMBERS_QUIZ[numbersState.order[numbersState.idx]];
      numbersState.answered = picked;
      numbersState.total++;
      if (picked === item.answer) numbersState.correct++;
      renderSchemes('numbers', targetNum);
    }));
    const nextBtn = document.getElementById('btn-num-next');
    if (nextBtn) nextBtn.addEventListener('click', () => { numbersState.idx++; numbersState.answered = null; renderSchemes('numbers', targetNum); });
    const restartBtn = document.getElementById('btn-num-restart');
    if (restartBtn) restartBtn.addEventListener('click', () => {
      numbersState.order = NUMBERS_QUIZ.map((_, i) => i).sort(() => Math.random() - 0.5);
      numbersState.idx = 0; numbersState.answered = null; numbersState.correct = 0; numbersState.total = 0;
      renderSchemes('numbers', targetNum);
    });
  } else if (validTab === 'symbols') {
    const gs = document.getElementById('glossary-search');
    const grid = document.getElementById('glossary-grid');
    if (gs && grid) {
      gs.addEventListener('input', () => { glossarySearch = gs.value; grid.innerHTML = renderGlossaryCards(); });
    }
  }
}

// ---- Раздел 4: Билет, 15 минут, Печатная / PDF-шпаргалка ----
function drawTicket(size) {
  let pool = QUESTIONS.filter(q => !ticketUsed.has(q.num));
  if (pool.length < size) { ticketUsed.clear(); pool = [...QUESTIONS]; }
  const chosen = [];
  const usedSections = new Set();
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  for (const q of shuffled) {
    if (chosen.length >= size) break;
    if (!usedSections.has(q.section)) { chosen.push(q.num); usedSections.add(q.section); }
  }
  for (const q of shuffled) {
    if (chosen.length >= size) break;
    if (!chosen.includes(q.num)) chosen.push(q.num);
  }
  chosen.forEach(n => ticketUsed.add(n));
  saveJson(STORAGE.deck, [...ticketUsed]);
  examState.size = size;
  examState.ticketNums = chosen;
  examState.phase = 'prep';
  examState.debriefIdx = 0;
  examState.debriefGrades = {};
  examState.debriefShowAnswer = false;
  if (examState.timerHandle) clearInterval(examState.timerHandle);
  examState.timerLeft = examState.timerMinutes * 60;
  examState.timerHandle = null;
  renderExam();
}

function renderExam() {
  const mode = examState.mode;
  const heading = mode === 'cram15' ? 'До зачёта 15 минут' : mode === 'print' ? 'Шпаргалка / PDF для печати' : 'Пробный билет';
  const desc = mode === 'cram15'
    ? 'Режим быстрого повторения: просмотр НЕ меняет ваши оценки.'
    : mode === 'print'
      ? 'Выберите блоки и нажмите «Распечатать / Сохранить в PDF» (A4, две колонки, без меню и кнопок).'
      : 'Состав реального билета зависит от преподавателя. По умолчанию тянутся 3 вопроса из разных разделов без повторов.';

  mainView.innerHTML = `
    <div class="page-head">
      <h1>${heading}</h1>
      <p>${desc}</p>
    </div>
    <div class="tablist" role="tablist" aria-label="Режим экзамена">
      <a class="tab-btn" role="tab" href="#/exam?mode=ticket" aria-selected="${mode === 'ticket'}" style="text-decoration:none">Пробный билет</a>
      <a class="tab-btn" role="tab" href="#/exam?mode=cram15" aria-selected="${mode === 'cram15'}" style="text-decoration:none">15 минут до зачёта</a>
      <a class="tab-btn" role="tab" href="#/exam?mode=print" aria-selected="${mode === 'print'}" style="text-decoration:none">Шпаргалка / PDF</a>
    </div>
    ${mode === 'cram15' ? renderCram15() : mode === 'print' ? renderPrintSheet() : renderTicketView()}
  `;

  if (mode === 'cram15') {
    bindFigureTriggers(mainView);
  } else if (mode === 'print') {
    document.getElementById('chk-print-ans').addEventListener('change', e => { examState.printIncludeAnswers = e.target.checked; renderExam(); });
    document.getElementById('chk-print-sch').addEventListener('change', e => { examState.printIncludeSchemes = e.target.checked; renderExam(); });
    document.getElementById('chk-print-tbl').addEventListener('change', e => { examState.printIncludeTables = e.target.checked; renderExam(); });
    document.getElementById('btn-do-print').addEventListener('click', () => window.print());
  } else {
    bindTicketControls();
    bindDiagramHosts(mainView);
    bindFigureTriggers(mainView);
  }
}

function renderPrintSheet() {
  return `
    <div class="print-config panel no-print">
      <div class="btn-row" style="gap:14px">
        <label class="check-item" style="margin:0"><input type="checkbox" id="chk-print-ans" ${examState.printIncludeAnswers ? 'checked' : ''}><span>31 краткий ответ</span></label>
        <label class="check-item" style="margin:0"><input type="checkbox" id="chk-print-sch" ${examState.printIncludeSchemes ? 'checked' : ''}><span>10 обязательных схем</span></label>
        <label class="check-item" style="margin:0"><input type="checkbox" id="chk-print-tbl" ${examState.printIncludeTables ? 'checked' : ''}><span>Таблица батальонов и пары</span></label>
      </div>
      <button type="button" class="btn btn-primary" id="btn-do-print">Распечатать / Сохранить в PDF</button>
    </div>

    <div class="print-sheet">
      <h2 style="font-size:1.35rem;margin-bottom:4px">Общая тактика – сводная шпаргалка к зачёту (ТПУ, 2016)</h2>
      <p style="font-size:0.82rem;color:#555;margin-bottom:14px">31 официальный вопрос, нормативы, БЧС и 10 обязательных графических схем.</p>

      ${examState.printIncludeAnswers ? `
        <div class="print-answers-grid">
          ${QUESTIONS.map(q => `
            <article class="print-q-card">
              <h3>${q.num}. ${esc(q.shortTitle)}${q.hasRequiredScheme ? ' [схема]' : ''}</h3>
              <p style="margin:0">${esc(q.shortAnswer)}</p>
              ${q.mnemonic ? `<p style="margin:2px 0 0;font-size:0.78rem;color:#333"><strong>Памятка:</strong> ${esc(q.mnemonic.label)} – ${esc(q.mnemonic.hint)}</p>` : ''}
            </article>
          `).join('')}
        </div>
      ` : ''}

      ${examState.printIncludeSchemes ? `
        <h2 style="font-size:1.15rem;margin:14px 0 8px">10 обязательных схем (оригиналы из пособия)</h2>
        <div class="print-schemes-grid">
          ${REQUIRED_SCHEME_NUMS.map(num => {
            const q = BY_NUM.get(num);
            const fig = q.figures[0];
            return `<figure class="print-fig">
              <img src="${esc(fig.src)}" alt="№ ${q.num}. ${esc(fig.caption)}">
              <figcaption><strong>№ ${q.num}.</strong> ${esc(fig.caption)} (${esc(fig.page)})</figcaption>
            </figure>`;
          }).join('')}
        </div>
      ` : ''}

      ${examState.printIncludeTables ? `
        <h2 style="font-size:1.15rem;margin:14px 0 8px">${esc(BATTALION_COMPARISON.title)}</h2>
        <div class="table-wrap" style="margin-bottom:14px">
          <table class="data-table">
            <thead><tr>${BATTALION_COMPARISON.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
            <tbody>${BATTALION_COMPARISON.rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
          </table>
        </div>
        <h2 style="font-size:1.15rem;margin:10px 0 6px">8 пар «Не перепутай»</h2>
        <div class="print-answers-grid">
          ${CONFUSE_PAIRS.map(p => `<article class="print-q-card"><h3>${esc(p.title)}</h3><p style="margin:0"><strong>${esc(p.leftLabel)}:</strong> ${esc(p.left)}<br><strong>${esc(p.rightLabel)}:</strong> ${esc(p.right)}</p></article>`).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function renderTicketView() {
  if (examState.phase === 'idle') {
    return `<section class="ticket-sheet">
      <h2 style="font-size:1.3rem">Настройки билета</h2>
      <div style="display:flex;flex-wrap:wrap;gap:18px;margin:16px 0 22px">
        <div>
          <span class="small muted" style="display:block;margin-bottom:5px">Вопросов в билете</span>
          <div class="seg-group" role="group" aria-label="Число вопросов">
            ${[2, 3, 4].map(n => `<button type="button" class="seg-btn" data-t-size="${n}" aria-pressed="${examState.size === n}">${n} вопр.</button>`).join('')}
          </div>
        </div>
        <div>
          <span class="small muted" style="display:block;margin-bottom:5px">Таймер подготовки</span>
          <div class="seg-group" role="group" aria-label="Таймер подготовки">
            ${[0, 10, 15].map(m => `<button type="button" class="seg-btn" data-t-min="${m}" aria-pressed="${examState.timerMinutes === m}">${m === 0 ? 'Без таймера' : `${m} мин`}</button>`).join('')}
          </div>
        </div>
      </div>
      <p class="small muted tabular" style="margin-bottom:16px">Осталось невыпавших вопросов в колоде: ${QUESTIONS.length - ticketUsed.size} из ${QUESTIONS.length}.</p>
      <button type="button" class="btn btn-primary" id="btn-draw-ticket">Вытянуть билет</button>
    </section>`;
  }

  if (examState.phase === 'prep') {
    return `<section class="ticket-sheet">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
        <div>
          <h2 style="font-size:1.3rem;margin:0">Билет (${examState.ticketNums.length} вопроса)</h2>
          <p class="small muted" style="margin:2px 0 0">Подготовьте план ответа и нарисуйте схемы без подсказок.</p>
        </div>
        ${examState.timerMinutes > 0 ? `<div style="text-align:right">
          <div class="timer-readout" id="exam-timer-display" style="margin:0;font-size:1.65rem">${formatTimer(examState.timerLeft)}</div>
          <button type="button" class="btn btn-sm" id="btn-exam-timer-start">${examState.timerHandle ? 'Пауза' : 'Запустить таймер'}</button>
        </div>` : ''}
      </div>
      <ol class="ticket-list">
        ${examState.ticketNums.map((num, idx) => {
          const q = BY_NUM.get(num);
          return `<li><span class="ticket-idx">${idx + 1}</span><div><strong>№ ${q.num}. ${esc(q.title)}</strong><div class="q-item-meta">${q.hasRequiredScheme ? '<span class="badge badge-scheme">Нужна схема</span>' : ''}</div></div></li>`;
        }).join('')}
      </ol>
      <div class="btn-row">
        <button type="button" class="btn btn-primary" id="btn-start-debrief">Готов отвечать – перейти к разбору</button>
        <button type="button" class="btn" id="btn-draw-ticket">Вытянуть другой билет</button>
      </div>
    </section>`;
  }

  if (examState.phase === 'debrief') {
    const qNum = examState.ticketNums[examState.debriefIdx];
    const q = BY_NUM.get(qNum);
    return `<section class="ticket-sheet">
      <div class="q-meta-line">
        <span class="badge tabular">Разбор вопроса ${examState.debriefIdx + 1} из ${examState.ticketNums.length}</span>
        <span class="badge tabular">№ ${q.num}</span>
        ${q.hasRequiredScheme ? '<span class="badge badge-scheme">Обязательная схема</span>' : ''}
      </div>
      <h2 class="q-title" style="font-size:1.35rem;margin-bottom:14px">${esc(q.title)}</h2>
      ${!examState.debriefShowAnswer ? `
        <p class="muted">Ответьте на вопрос вслух, затем откройте образец для сверки.</p>
        <button type="button" class="btn btn-primary" id="btn-debrief-reveal">Показать эталон ответа</button>
      ` : `
        <div class="callout-box"><strong>Краткий ответ</strong>${linkGlossary(q.shortAnswer)}</div>
        ${renderTrapBox(q.num)}
        ${q.svgId ? renderDiagramWidget(q, { compact: true }) : ''}
        <p class="small muted" style="margin:14px 0 8px">Как ответили?</p>
        <div class="rate-row">
          <button type="button" class="rate-btn rate-low" data-d-rate="low">Забыл</button>
          <button type="button" class="rate-btn rate-mid" data-d-rate="mid">С подсказкой</button>
          <button type="button" class="rate-btn rate-high" data-d-rate="high">Ответил сам</button>
        </div>
      `}
    </section>`;
  }

  const failed = examState.ticketNums.filter(n => examState.debriefGrades[n] !== 'high');
  return `<section class="ticket-sheet">
    <h2 style="font-size:1.35rem">Билет разобран</h2>
    <ol class="ticket-list">
      ${examState.ticketNums.map((num, idx) => {
        const q = BY_NUM.get(num);
        const g = examState.debriefGrades[num];
        const cls = g === 'high' ? 'badge-ok' : g === 'mid' ? 'badge-mid' : 'badge-low';
        return `<li><span class="ticket-idx">${idx + 1}</span><div style="flex:1"><a href="#/q/${q.num}"><strong>№ ${q.num}. ${esc(q.shortTitle)}</strong></a><div style="margin-top:4px"><span class="badge ${cls}">${esc(GRADE_LABELS[g] || 'Без оценки')}</span></div></div></li>`;
      }).join('')}
    </ol>
    <div class="btn-row">
      ${failed.length ? `<button type="button" class="btn btn-primary" id="btn-retry-failed">Повторить пропущенное (${failed.length})</button>` : ''}
      <button type="button" class="btn" id="btn-draw-ticket">Новый билет</button>
    </div>
  </section>`;
}

function bindTicketControls() {
  document.querySelectorAll('[data-t-size]').forEach(btn => btn.addEventListener('click', () => { examState.size = Number(btn.getAttribute('data-t-size')); renderExam(); }));
  document.querySelectorAll('[data-t-min]').forEach(btn => btn.addEventListener('click', () => { examState.timerMinutes = Number(btn.getAttribute('data-t-min')); renderExam(); }));
  const drawBtn = document.getElementById('btn-draw-ticket');
  if (drawBtn) drawBtn.addEventListener('click', () => drawTicket(examState.size));
  const timerBtn = document.getElementById('btn-exam-timer-start');
  if (timerBtn) {
    timerBtn.addEventListener('click', () => {
      if (examState.timerHandle) { clearInterval(examState.timerHandle); examState.timerHandle = null; timerBtn.textContent = 'Продолжить'; }
      else {
        timerBtn.textContent = 'Пауза';
        examState.timerHandle = setInterval(() => {
          examState.timerLeft = Math.max(0, examState.timerLeft - 1);
          const el = document.getElementById('exam-timer-display');
          if (el) el.textContent = formatTimer(examState.timerLeft);
          if (examState.timerLeft === 0) { clearInterval(examState.timerHandle); examState.timerHandle = null; announce('Время подготовки билета вышло.'); }
        }, 1000);
      }
    });
  }
  const debriefBtn = document.getElementById('btn-start-debrief');
  if (debriefBtn) debriefBtn.addEventListener('click', () => {
    if (examState.timerHandle) { clearInterval(examState.timerHandle); examState.timerHandle = null; }
    examState.phase = 'debrief'; examState.debriefIdx = 0; examState.debriefShowAnswer = false; renderExam();
  });
  const revealBtn = document.getElementById('btn-debrief-reveal');
  if (revealBtn) revealBtn.addEventListener('click', () => { examState.debriefShowAnswer = true; renderExam(); });
  document.querySelectorAll('[data-d-rate]').forEach(btn => btn.addEventListener('click', () => {
    const g = btn.getAttribute('data-d-rate');
    const num = examState.ticketNums[examState.debriefIdx];
    recordGrade(num, g);
    examState.debriefGrades[num] = g;
    if (examState.debriefIdx + 1 < examState.ticketNums.length) { examState.debriefIdx++; examState.debriefShowAnswer = false; }
    else examState.phase = 'done';
    renderExam();
  }));
  const retryBtn = document.getElementById('btn-retry-failed');
  if (retryBtn) retryBtn.addEventListener('click', () => {
    const failed = examState.ticketNums.filter(n => examState.debriefGrades[n] !== 'high');
    practiceState.tab = 'cards'; practiceState.scope = 'weak'; practiceState.queue = failed;
    practiceState.idx = 0; practiceState.showHint = false; practiceState.showAnswer = false;
    practiceState.doneCount = 0; practiceState.sessionStats = { low: 0, mid: 0, high: 0 };
    window.location.hash = '#/practice?tab=cards';
  });
}

function renderCram15() {
  const weakList = QUESTIONS.filter(q => !progress[q.id] || progress[q.id].grade !== 'high').slice(0, 10);
  return `
    <section class="cram-stage">
      <h2 style="font-size:1.2rem">Шаг 1 (5 минут) – слабые и новые вопросы</h2>
      <p class="small muted">Проговорите одной фразой определение и число пунктов.</p>
      ${weakList.length ? weakList.map(q => `
        <div class="cram-row">
          <strong class="tabular muted">№ ${padNum(q.num)}</strong>
          <div><strong>${esc(q.shortTitle)}</strong><br><span class="small muted">${linkGlossary(q.plan[0])}</span></div>
          <a class="btn btn-sm" href="#/q/${q.num}">Открыть</a>
        </div>
      `).join('') : '<p class="badge badge-ok">Все 31 вопрос отмечены как уверенные!</p>'}
    </section>

    <section class="cram-stage">
      <h2 style="font-size:1.2rem">Шаг 2 (5 минут) – 8 пар «Не перепутай»</h2>
      ${CONFUSE_PAIRS.map(p => renderConfuseBox({
        title: p.title,
        rows: [{ aspect: p.aspect, leftLabel: p.leftLabel, left: p.left, rightLabel: p.rightLabel, right: p.right }],
        tip: p.tip,
      })).join('')}
    </section>

    <section class="cram-stage">
      <h2 style="font-size:1.2rem">Шаг 3 (5 минут) – 10 обязательных схем</h2>
      <div class="figures-grid">
        ${REQUIRED_SCHEME_NUMS.map(num => {
          const q = BY_NUM.get(num);
          const fig = q.figures[0];
          return `<figure class="scan-card">
            <button type="button" class="scan-frame" data-open-figure="${esc(fig.src)}" data-fig-caption="№ ${q.num}. ${esc(fig.caption)}" data-fig-page="${esc(fig.page)}">
              <img src="${esc(fig.src)}" alt="№ ${q.num}. ${esc(fig.caption)}" loading="lazy" style="max-height:190px">
            </button>
            <figcaption>
              <a href="#/schemes?tab=diagrams&q=${q.num}"><strong>№ ${q.num}. ${esc(q.shortTitle)}</strong></a>
              ${masteredSchemes.has(num) ? '<span class="badge badge-ok">✓</span>' : ''}
            </figcaption>
          </figure>`;
        }).join('')}
      </div>
    </section>
  `;
}

// ---- Модальные окна (<dialog>) и глобальные события ----
function openImageModal(src, caption, page) {
  zoomLevel = 1;
  figureTitle.textContent = page ? `Рисунок из учебника (${page})` : 'Рисунок из учебника';
  figureCaption.textContent = caption;
  figureStage.innerHTML = `<img src="${esc(src)}" alt="${esc(caption)}" id="zoom-target" style="max-width:100%;height:auto">`;
  if (!figureDialog.open) figureDialog.showModal();
}

function openSvgModal(svgId) {
  const def = DIAGRAMS[svgId];
  const st = getDiagramState(svgId);
  zoomLevel = 1;
  figureTitle.textContent = def.title;
  figureCaption.textContent = def.subtitle;
  figureStage.innerHTML = `<div id="zoom-target" style="width:100%;max-width:980px;margin:0 auto">${def.renderSvg({ variant: st.variant, masked: false, revealed: new Set(def.order), activeId: null })}</div>`;
  if (!figureDialog.open) figureDialog.showModal();
}

function applyZoom() {
  const target = document.getElementById('zoom-target');
  if (!target) return;
  if (zoomLevel === 1) { target.style.transform = ''; target.style.maxWidth = target.tagName === 'IMG' ? '100%' : '980px'; }
  else { target.style.maxWidth = 'none'; target.style.transform = `scale(${zoomLevel})`; target.style.transformOrigin = 'top left'; }
  document.getElementById('zoom-reset').textContent = `${Math.round(zoomLevel * 100)}%`;
}

function initModalsAndGlobalControls() {
  document.getElementById('zoom-in').addEventListener('click', () => { zoomLevel = Math.min(2.5, zoomLevel + 0.25); applyZoom(); });
  document.getElementById('zoom-out').addEventListener('click', () => { zoomLevel = Math.max(0.75, zoomLevel - 0.25); applyZoom(); });
  document.getElementById('zoom-reset').addEventListener('click', () => { zoomLevel = 1; applyZoom(); });
  document.getElementById('figure-close').addEventListener('click', () => figureDialog.close());

  document.getElementById('btn-settings').addEventListener('click', () => {
    const note = document.getElementById('storage-state-note');
    note.textContent = storageOk ? 'Прогресс, блиц, темп и тема сохраняются локально в браузере.' : 'Локальное хранилище недоступно – используйте экспорт JSON.';
    syncCadenceButtons();
    document.getElementById('btn-reset-confirm').hidden = true;
    document.getElementById('reset-feedback').textContent = '';
    document.getElementById('backup-feedback').textContent = '';
    if (!settingsDialog.open) settingsDialog.showModal();
  });
  document.getElementById('settings-close').addEventListener('click', () => settingsDialog.close());

  document.querySelectorAll('[data-cadence-choice]').forEach(el => {
    el.addEventListener('click', () => { setCadence(el.getAttribute('data-cadence-choice')); renderRoute({ preserveScroll: true }); });
  });

  document.getElementById('btn-search-jump').addEventListener('click', () => {
    if (!['catalog', 'question'].includes(parseRoute().name)) {
      window.location.hash = '#/catalog';
      setTimeout(() => document.getElementById('catalog-search')?.focus(), 60);
    } else document.getElementById('catalog-search')?.focus();
  });

  document.getElementById('btn-export-progress').addEventListener('click', () => {
    const payload = { version: 2, exportedAt: new Date().toISOString(), cadence, progress, schemes: [...masteredSchemes], blitz: [...blitzMastered] };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `tactics-progress-${dayKey()}.json`; a.click();
    URL.revokeObjectURL(url);
    document.getElementById('backup-feedback').textContent = 'Файл с прогрессом сохранён.';
  });

  document.getElementById('input-import-progress').addEventListener('change', async ev => {
    const file = ev.target.files?.[0];
    const fb = document.getElementById('backup-feedback');
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data && typeof data.progress === 'object') { progress = data.progress; saveJson(STORAGE.progress, progress); }
      if (Array.isArray(data?.schemes)) { masteredSchemes = new Set(data.schemes.filter(n => REQUIRED_SCHEME_NUMS.includes(Number(n))).map(Number)); saveJson(STORAGE.schemes, [...masteredSchemes]); }
      if (Array.isArray(data?.blitz)) { blitzMastered = new Set(data.blitz); saveJson(STORAGE.blitz, [...blitzMastered]); }
      if (data?.cadence === 'sprint' || data?.cadence === 'week') setCadence(data.cadence);
      fb.textContent = 'Прогресс успешно загружен.';
      renderRoute({ preserveScroll: true });
    } catch { fb.textContent = 'Не удалось прочитать файл JSON.'; }
    ev.target.value = '';
  });

  const resetBtn = document.getElementById('btn-reset-progress');
  const confirmBtn = document.getElementById('btn-reset-confirm');
  resetBtn.addEventListener('click', () => { confirmBtn.hidden = false; confirmBtn.focus(); });
  confirmBtn.addEventListener('click', () => {
    progress = {}; masteredSchemes = new Set(); blitzMastered = new Set(); ticketUsed = new Set();
    saveJson(STORAGE.progress, progress); saveJson(STORAGE.schemes, []); saveJson(STORAGE.blitz, []); saveJson(STORAGE.deck, []);
    confirmBtn.hidden = true;
    document.getElementById('reset-feedback').textContent = 'Весь прогресс очищен.';
    renderRoute({ preserveScroll: true });
  });

  // Делегированный клик по аббревиатурам и закрытие поповера при клике снаружи
  document.addEventListener('click', ev => {
    const abbrBtn = ev.target.closest('.abbr-term');
    if (abbrBtn) {
      ev.stopPropagation();
      openAbbrPopover(abbrBtn);
      return;
    }
    if (abbrPopover && !abbrPopover.hidden && !abbrPopover.contains(ev.target)) {
      closeAbbrPopover();
    }
  });

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (e, dlg) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dlg of document.querySelectorAll('dialog[closedby="any"]')) {
      let downOut = false;
      dlg.addEventListener('pointerdown', e => { downOut = isOutside(e, dlg); });
      dlg.addEventListener('pointerup', e => { if (downOut && isOutside(e, dlg)) dlg.close(); });
    }
  }

  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && abbrPopover && !abbrPopover.hidden) { closeAbbrPopover(); return; }
    if (figureDialog.open || settingsDialog.open) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;

    const r = parseRoute();
    if (ev.key === '/') {
      ev.preventDefault();
      if (!['catalog', 'question'].includes(r.name)) {
        window.location.hash = '#/catalog';
        setTimeout(() => document.getElementById('catalog-search')?.focus(), 60);
      } else document.getElementById('catalog-search')?.focus();
      return;
    }

    if (r.name === 'practice' && practiceState.tab === 'cards') {
      if (ev.code === 'Space' && !practiceState.showAnswer && practiceState.queue[practiceState.idx]) {
        ev.preventDefault(); practiceState.showAnswer = true; renderPractice();
      } else if (practiceState.showAnswer && ['1', '2', '3'].includes(ev.key)) {
        ev.preventDefault(); submitPracticeRate({ 1: 'low', 2: 'mid', 3: 'high' }[ev.key]);
      }
      return;
    }

    if (r.name === 'practice' && practiceState.tab === 'blitz' && ev.code === 'Space' && !blitzState.showAnswer && blitzState.queue[blitzState.idx]) {
      ev.preventDefault(); blitzState.showAnswer = true; renderPractice();
      return;
    }

    if (r.name === 'question') {
      if (ev.key === 'ArrowLeft' && r.num > 1) window.location.hash = `#/q/${r.num - 1}`;
      if (ev.key === 'ArrowRight' && r.num < 31) window.location.hash = `#/q/${r.num + 1}`;
    }
  });
}

window.addEventListener('hashchange', () => renderRoute());
window.addEventListener('DOMContentLoaded', () => {
  initModalsAndGlobalControls();
  renderRoute();
});
