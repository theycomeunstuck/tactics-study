import { SECTIONS, QUESTIONS, REQUIRED_SCHEME_NUMS, BY_NUM } from './data/questions.js';
import { BATTALION_COMPARISON, CONFUSE_PAIRS, NUMBERS_QUIZ, TACTICAL_SYMBOLS } from './data/tables.js';
import { DIAGRAMS } from './diagrams/svgs.js';

const STORAGE = {
  progress: 'tactics-study-v2-progress',
  schemes: 'tactics-study-v2-schemes',
  last: 'tactics-study-v2-last',
  deck: 'tactics-study-v2-ticket-deck',
};

const INTERVALS = [3, 7, 14, 30];
const GRADE_LABELS = { low: 'Забыл', mid: 'С подсказкой', high: 'Ответил сам' };

let storageOk = true;
let progress = loadJson(STORAGE.progress, {});
let masteredSchemes = new Set(loadJson(STORAGE.schemes, []));
let lastQuestionNum = Number(loadJson(STORAGE.last, 1)) || 1;
let ticketUsed = new Set(loadJson(STORAGE.deck, []));

// Состояние UI
let catalogState = {
  query: '',
  section: 'all',
  onlySchemes: false,
  depth: 'short', // plan | short | detail
  selectedNum: null,
};

// Состояние виджета диаграммы по svgId
const diagramStates = new Map();

// Состояние тренировки
let practiceState = {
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

// Состояние тренажёра цифр
let numbersState = {
  idx: 0,
  answered: null,
  correct: 0,
  total: 0,
  order: NUMBERS_QUIZ.map((_, i) => i),
};

// Состояние билета
let examState = {
  mode: 'ticket', // ticket | cram15
  size: 3,
  timerMinutes: 15,
  ticketNums: [],
  phase: 'idle', // idle | prep | debrief | done
  debriefIdx: 0,
  debriefGrades: {},
  debriefShowAnswer: false,
  timerLeft: 0,
  timerHandle: null,
};

// Модальный просмотрщик
let zoomLevel = 1;
const mainView = document.getElementById('main-view');
const liveStatus = document.getElementById('live-status');
const figureDialog = document.getElementById('figure-dialog');
const figureStage = document.getElementById('figure-stage');
const figureTitle = document.getElementById('figure-dialog-title');
const figureCaption = document.getElementById('figure-dialog-caption');
const settingsDialog = document.getElementById('settings-dialog');

// ---- Хелперы хранения и текста ----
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

function recordGrade(qNum, grade) {
  const q = BY_NUM.get(qNum);
  if (!q || !GRADE_LABELS[grade]) return;
  const prev = progress[q.id] ?? null;
  const sameDayHigh = prev?.grade === 'high' && dayKey(0, prev.at) === dayKey();
  const streak = grade === 'high' ? Math.min((prev?.streak ?? 0) + (sameDayHigh ? 0 : 1), INTERVALS.length) : 0;
  const interval = grade === 'high' ? INTERVALS[streak - 1] : grade === 'mid' ? 1 : 0;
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
  if (!p) return '';
  return `is-${p.grade}`;
}

function getDiagramState(svgId) {
  if (!diagramStates.has(svgId)) {
    const def = DIAGRAMS[svgId];
    diagramStates.set(svgId, {
      mode: 'overview', // overview | mask | blank
      variant: def?.defaultVariant || 'default',
      revealed: new Set(),
      activeId: null,
      showScans: false,
    });
  }
  return diagramStates.get(svgId);
}

// ---- Разбор маршрутов (hash router) ----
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

function stopAllTimers() {
  if (practiceState.timerHandle) {
    clearInterval(practiceState.timerHandle);
    practiceState.timerHandle = null;
    practiceState.timerRunning = false;
  }
  if (examState.timerHandle) {
    clearInterval(examState.timerHandle);
    examState.timerHandle = null;
  }
}

function updateNavActive(routeName) {
  const activeNav = routeName === 'question' ? 'catalog' : routeName;
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.getAttribute('data-nav') === activeNav) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

function renderRoute({ preserveScroll = false } = {}) {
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
    const requestedScope = route.params.get('scope');
    if (requestedScope && (requestedScope !== practiceState.scope || practiceState.queue.length === 0)) {
      initPracticeQueue(requestedScope);
    } else if (practiceState.queue.length === 0) {
      initPracticeQueue(practiceState.scope);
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
    examState.mode = mode === 'cram15' ? 'cram15' : 'ticket';
    document.title = examState.mode === 'cram15' ? '15 минут до зачёта – Общая тактика' : 'Пробный билет – Общая тактика';
    renderExam();
  }

  if (!preserveScroll) {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
}

// ---- Общие рендер-блоки ----
function renderStorageWarning() {
  if (storageOk) return '';
  return `<div class="callout-box" role="alert"><strong>Локальное сохранение недоступно</strong>Браузер ограничил доступ к localStorage – прогресс сохранится только до закрытия вкладки.</div>`;
}

function renderStatusStrip() {
  const s = getStats();
  const resumeNum = BY_NUM.has(lastQuestionNum) ? lastQuestionNum : 1;
  return `<div class="status-strip">
    <div class="strip-stats">
      <span class="strip-stat">Ответил сам: <strong>${s.mastered}</strong> из ${s.total}</span>
      <span class="strip-stat">Схемы: <strong>${s.schemesDone}</strong> из ${s.schemesTotal}</span>
      <span class="strip-stat">К повторению: <strong>${s.due}</strong></span>
    </div>
    <div class="btn-row">
      <a class="btn btn-sm" href="#/q/${resumeNum}">Продолжить № ${resumeNum}</a>
      <a class="btn btn-sm btn-primary" href="#/practice?scope=${s.due > 0 ? 'due' : 'all'}">${s.due > 0 ? `Повторить (${s.due})` : 'Начать тренировку'}</a>
      <a class="btn btn-sm" href="#/exam?mode=cram15">15 минут до зачёта</a>
    </div>
  </div>`;
}

function renderDetailedBlocks(blocks) {
  return blocks.map(block => {
    if (block.type === 'p') {
      return `<p>${esc(block.text)}</p>`;
    }
    if (block.type === 'list') {
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<ul>${block.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
    }
    if (block.type === 'ol') {
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}<ol>${block.items.map(i => `<li>${esc(i)}</li>`).join('')}</ol>`;
    }
    if (block.type === 'callout') {
      return `<div class="callout-box"><strong>${esc(block.title)}</strong>${esc(block.text)}</div>`;
    }
    if (block.type === 'table') {
      return `${block.title ? `<h3>${esc(block.title)}</h3>` : ''}
        <div class="table-wrap"><table class="data-table">
          <thead><tr>${block.headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>${block.rows.map(r => `<tr>${r.map((cell, ci) => ci === 0 ? `<th scope="row">${esc(cell)}</th>` : `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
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

function renderConfuseBox(dc) {
  if (!dc) return '';
  const row = dc.rows[0];
  return `<aside class="confuse-box" aria-label="${esc(dc.title)}">
    <div class="confuse-head">${esc(dc.title)}</div>
    <div class="confuse-grid">
      <div class="confuse-col"><strong>${esc(row.leftLabel)}</strong>${esc(row.left)}</div>
      <div class="confuse-col"><strong>${esc(row.rightLabel)}</strong>${esc(row.right)}</div>
    </div>
    ${dc.tip ? `<div class="confuse-tip">${esc(dc.tip)}</div>` : ''}
  </aside>`;
}

function renderFiguresGrid(figures, heading = 'Оригиналы рисунков из учебника ТПУ (2016)') {
  if (!figures?.length) return '';
  return `<section class="figures-section" style="margin-top:18px">
    <h3 style="font-family:var(--font-sans);font-size:0.96rem;margin:0 0 8px">${esc(heading)}</h3>
    <div class="figures-grid">
      ${figures.map((fig, idx) => `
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
          <button type="button" class="seg-btn" data-d-mode="blank" aria-pressed="${st.mode === 'blank'}">Чистый лист</button>
        </div>
      </div>
    </div>

    <div class="scheme-canvas">
      ${st.mode === 'blank' ? `
        <div class="blank-sheet">
          <h4>Нарисуйте схему по памяти на бумаге</h4>
          <p class="muted small">После того как нарисуете от руки, переключитесь на «Обзор» или откройте скан из учебника и отметьте каждый обязательный элемент:</p>
          <div style="margin-top:10px">
            ${(q.schemeChecklist || []).map((item, i) => `
              <label class="check-item"><input type="checkbox" data-blank-chk="${q.num}-${i}"><span>${esc(item)}</span></label>
            `).join('')}
          </div>
          <div class="btn-row" style="margin-top:12px">
            <button type="button" class="btn btn-sm btn-primary" data-d-mode="overview">Сверить со схемой</button>
            ${showScanBtn ? `<button type="button" class="btn btn-sm" data-open-figure="${esc(q.figures[0].src)}" data-fig-caption="${esc(q.figures[0].caption)}" data-fig-page="${esc(q.figures[0].page)}">Открыть скан учебника</button>` : ''}
          </div>
        </div>
      ` : `
        ${def.renderSvg({ variant: st.variant, masked, revealed: st.revealed, activeId: st.activeId })}
      `}
    </div>

    ${st.mode !== 'blank' ? `
      <div class="node-inspector">
        <div style="flex:1;min-width:200px">
          ${activeNode
            ? `<strong>${esc(activeNode.label)}:</strong> ${esc(activeNode.detail)}`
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

// ---- Раздел 1: Вопросы (master-detail) ----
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
    return `<li class="muted small" style="padding:16px 12px">По запросу «${esc(catalogState.query)}» ничего не найдено. Попробуйте сбросить фильтры.</li>`;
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
    return `<div class="panel"><h2>Выберите вопрос слева</h2><p class="muted">Все 31 зачётных вопроса из перечня с краткими и подробными ответами, схемами и оригиналами рисунков.</p></div>`;
  }
  const sec = SECTIONS.find(s => s.id === q.section);
  const prev = q.num > 1 ? BY_NUM.get(q.num - 1) : null;
  const next = q.num < 31 ? BY_NUM.get(q.num + 1) : null;
  const d = catalogState.depth;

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
      <p class="small muted" style="margin:6px 0 0">${esc(q.pages)}</p>
    </header>

    <div class="tablist" role="tablist" aria-label="Глубина ответа">
      <button type="button" class="tab-btn" role="tab" data-depth="plan" aria-selected="${d === 'plan'}">План (30 сек)</button>
      <button type="button" class="tab-btn" role="tab" data-depth="short" aria-selected="${d === 'short'}">Кратко</button>
      <button type="button" class="tab-btn" role="tab" data-depth="detail" aria-selected="${d === 'detail'}">Подробно</button>
    </div>

    <div class="q-prose" role="tabpanel">
      ${d === 'plan' ? `
        <ol>${q.plan.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        ${renderMnemonic(q)}
      ` : d === 'short' ? `
        <p>${esc(q.shortAnswer)}</p>
        ${renderMnemonic(q)}
      ` : `
        ${renderDetailedBlocks(q.detailedBlocks)}
        ${renderMnemonic(q)}
      `}
    </div>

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
        <button type="button" class="rate-btn rate-mid" data-rate-q="${q.num}" data-rate-val="mid">С подсказкой<small>завтра</small></button>
        <button type="button" class="rate-btn rate-high" data-rate-q="${q.num}" data-rate-val="high">Ответил сам<small>интервал</small></button>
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

  bindCatalogControls();
  bindQuestionInteractive(mainView);
}

function bindCatalogControls() {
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
      document.querySelectorAll('[data-sec-filter]').forEach(b => {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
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
        const nextMode = btn.getAttribute('data-d-mode');
        st.mode = nextMode;
        if (nextMode === 'mask') st.revealed = new Set();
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
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          activate();
        }
      });
    });

    const nextBtn = host.querySelector('[data-d-next]');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        const ids = (svgId === 'q8' && st.variant === 'bmp') ? def.order.filter(k => k !== 'ptv') : def.order;
        const hiddenId = ids.find(id => !st.revealed.has(id));
        if (hiddenId) {
          st.revealed.add(hiddenId);
          st.activeId = hiddenId;
          rerenderHost();
        }
      });
    }

    const revealAllBtn = host.querySelector('[data-d-reveal-all]');
    if (revealAllBtn) {
      revealAllBtn.addEventListener('click', () => {
        def.order.forEach(id => st.revealed.add(id));
        rerenderHost();
      });
    }

    const zoomBtn = host.querySelector('[data-open-svg-zoom]');
    if (zoomBtn) {
      zoomBtn.addEventListener('click', () => openSvgModal(svgId));
    }

    const toggleScanBtn = host.querySelector('[data-toggle-scans]');
    if (toggleScanBtn) {
      toggleScanBtn.addEventListener('click', () => {
        st.showScans = !st.showScans;
        rerenderHost();
      });
    }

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

// ---- Раздел 2: Тренировка (SRS + активное воспроизведение) ----
function initPracticeQueue(scope) {
  practiceState.scope = scope;
  const today = dayKey();
  let nums = [];
  if (scope === 'due') {
    nums = QUESTIONS.filter(q => !progress[q.id] || progress[q.id].due <= today).map(q => q.num);
  } else if (scope === 'weak') {
    nums = QUESTIONS.filter(q => !progress[q.id] || progress[q.id].grade !== 'high').map(q => q.num);
  } else if (scope === 'schemes') {
    nums = [...REQUIRED_SCHEME_NUMS];
  } else if (scope.startsWith('section:')) {
    const secId = scope.slice(8);
    nums = QUESTIONS.filter(q => q.section === secId).map(q => q.num);
  } else {
    nums = QUESTIONS.map(q => q.num);
  }
  practiceState.queue = nums;
  practiceState.idx = 0;
  practiceState.showHint = false;
  practiceState.showAnswer = false;
  practiceState.doneCount = 0;
  practiceState.sessionStats = { low: 0, mid: 0, high: 0 };
}

function formatTimer(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderPractice() {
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

  mainView.innerHTML = `
    <div class="page-head">
      <h1>Тренировка устного ответа</h1>
      <p>Сначала попробуйте ответить вслух, не открывая текст. Если нужно – нажмите «План» или <kbd>Space</kbd>, затем оцените себя клавишами <kbd>1</kbd>–<kbd>3</kbd>.</p>
    </div>

    <div class="filter-row" style="margin-bottom:16px" role="group" aria-label="Выбор набора вопросов">
      ${scopeOptions.map(o => `<button type="button" class="chip" data-p-scope="${esc(o.id)}" aria-pressed="${practiceState.scope === o.id}">${esc(o.label)}</button>`).join('')}
    </div>

    <div class="practice-layout">
      <section class="practice-card" id="practice-card">
        ${!q ? `
          <h2>Сессия завершена</h2>
          <p class="muted">Ответов в этой сессии: ${practiceState.doneCount}. Ответил сам: ${practiceState.sessionStats.high}, с подсказкой: ${practiceState.sessionStats.mid}, забыл: ${practiceState.sessionStats.low}.</p>
          <div class="btn-row" style="margin-top:14px">
            <button type="button" class="btn btn-primary" id="btn-practice-restart">Пройти этот набор снова</button>
            <a class="btn" href="#/exam?mode=ticket">Перейти к пробному билету</a>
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
              <button type="button" class="btn" id="btn-p-hint">${practiceState.showHint ? 'Скрыть опорный план' : 'Подсказка (план)'}</button>
              <button type="button" class="btn" id="btn-p-skip">Пропустить</button>
            </div>
            ${practiceState.showHint ? `<div class="callout-box" style="margin-top:16px"><strong>Опорный план</strong><ol style="margin:0">${q.plan.map(p => `<li>${esc(p)}</li>`).join('')}</ol></div>` : ''}
          ` : `
            <div class="btn-row" style="margin-bottom:14px">
              <button type="button" class="btn btn-sm" id="btn-p-hide">Скрыть ответ</button>
              <a class="btn btn-sm" href="#/q/${q.num}">Открыть подробный разбор № ${q.num}</a>
            </div>
            <div class="callout-box"><strong>Краткий ответ</strong>${esc(q.shortAnswer)}</div>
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
                <button type="button" class="rate-btn rate-mid" data-p-rate="mid">2. С подсказкой<small>завтра</small></button>
                <button type="button" class="rate-btn rate-high" data-p-rate="high">3. Ответил сам<small>через 3–30 дн.</small></button>
              </div>
            </div>
          `}
        `}
      </section>

      <aside class="practice-side">
        <h2 style="font-family:var(--font-sans);font-size:1rem;margin-bottom:6px">Прогресс сессии</h2>
        <div class="small muted tabular">Пройдено: ${practiceState.doneCount} | Осталось: ${Math.max(0, totalQ - practiceState.idx)}</div>
        <div class="progress-bar"><span style="width:${totalQ ? Math.round((practiceState.idx / totalQ) * 100) : 100}%"></span></div>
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

  document.querySelectorAll('[data-p-scope]').forEach(btn => {
    btn.addEventListener('click', () => {
      const sc = btn.getAttribute('data-p-scope');
      initPracticeQueue(sc);
      renderPractice();
    });
  });

  const restartBtn = document.getElementById('btn-practice-restart');
  if (restartBtn) {
    restartBtn.addEventListener('click', () => {
      initPracticeQueue(practiceState.scope);
      renderPractice();
    });
  }

  const revealBtn = document.getElementById('btn-p-reveal');
  if (revealBtn) revealBtn.addEventListener('click', () => { practiceState.showAnswer = true; renderPractice(); });
  const hideBtn = document.getElementById('btn-p-hide');
  if (hideBtn) hideBtn.addEventListener('click', () => { practiceState.showAnswer = false; renderPractice(); });
  const hintBtn = document.getElementById('btn-p-hint');
  if (hintBtn) hintBtn.addEventListener('click', () => { practiceState.showHint = !practiceState.showHint; renderPractice(); });
  const skipBtn = document.getElementById('btn-p-skip');
  if (skipBtn) skipBtn.addEventListener('click', () => {
    practiceState.idx++;
    practiceState.showHint = false;
    practiceState.showAnswer = false;
    renderPractice();
  });

  document.querySelectorAll('[data-p-rate]').forEach(btn => {
    btn.addEventListener('click', () => submitPracticeRate(btn.getAttribute('data-p-rate')));
  });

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
            const t = document.getElementById('btn-p-timer-toggle');
            if (t) t.textContent = 'Запустить';
          }
        }, 1000);
      }
      timerToggle.textContent = practiceState.timerRunning ? 'Пауза' : 'Запустить';
    });
  }
  const tReset = document.getElementById('btn-p-timer-reset');
  if (tReset) tReset.addEventListener('click', () => {
    practiceState.timerSec = 90;
    document.getElementById('practice-timer-display').textContent = formatTimer(90);
  });
  const t3m = document.getElementById('btn-p-timer-3m');
  if (t3m) t3m.addEventListener('click', () => {
    practiceState.timerSec = 180;
    document.getElementById('practice-timer-display').textContent = formatTimer(180);
  });

  bindDiagramHosts(mainView);
  bindFigureTriggers(mainView);
}

function submitPracticeRate(grade) {
  const qNum = practiceState.queue[practiceState.idx];
  if (!qNum) return;
  recordGrade(qNum, grade);
  practiceState.doneCount++;
  practiceState.sessionStats[grade]++;
  // Если «Забыл» – вернуть через 2 карточки в текущей сессии
  if (grade === 'low') {
    const insertAt = Math.min(practiceState.queue.length, practiceState.idx + 3);
    practiceState.queue.splice(insertAt, 0, qNum);
  }
  practiceState.idx++;
  practiceState.showHint = false;
  practiceState.showAnswer = false;
  announce(`Оценено: ${GRADE_LABELS[grade]}.`);
  renderPractice();
}

// ---- Раздел 3: Схемы, цифры, сравнения и условные знаки ----
function renderSchemes(activeTab, selectedNum) {
  const validTab = ['diagrams', 'numbers', 'compare', 'symbols'].includes(activeTab) ? activeTab : 'diagrams';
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
              ${esc(item.explanation)} <span class="muted small">(${esc(item.page)})</span>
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
            <tbody>${BATTALION_COMPARISON.rows.map(r => `<tr>${r.map((c, i) => i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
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
      <p class="muted" style="margin-bottom:14px">12 базовых условных обозначений, которые встречаются в вопросах № 8–11, 14–16, 18, 29 и 30. Красный – свои подразделения, синий – противник.</p>
      <div class="symbols-grid">
        ${TACTICAL_SYMBOLS.map(sym => `
          <article class="symbol-card">
            ${sym.svg}
            <div>
              <h3>${esc(sym.label)}</h3>
              <p>${esc(sym.desc)}</p>
            </div>
          </article>
        `).join('')}
      </div>
    `;
  }

  mainView.innerHTML = `
    <div class="page-head" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:10px">
      <div>
        <h1>Схемы и цифры</h1>
        <p>Интерактивные тактические схемы (3 режима), тренажёр БЧС и нормативов, сравнение батальонов и памятка знаков.</p>
      </div>
      <span class="badge badge-ok tabular">Схемы: <span id="schemes-count-live">${s.schemesDone} из ${s.schemesTotal}</span></span>
    </div>

    <div class="tablist" role="tablist" aria-label="Подразделы практикума">
      <a class="tab-btn" role="tab" href="#/schemes?tab=diagrams&q=${targetNum}" aria-selected="${validTab === 'diagrams'}" style="text-decoration:none">10 схем</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=numbers" aria-selected="${validTab === 'numbers'}" style="text-decoration:none">Тренажёр цифр</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=compare" aria-selected="${validTab === 'compare'}" style="text-decoration:none">Таблицы и пары</a>
      <a class="tab-btn" role="tab" href="#/schemes?tab=symbols" aria-selected="${validTab === 'symbols'}" style="text-decoration:none">Условные знаки</a>
    </div>

    ${bodyHtml}
  `;

  if (validTab === 'diagrams') {
    bindDiagramHosts(mainView);
    bindFigureTriggers(mainView);
  } else if (validTab === 'numbers') {
    document.querySelectorAll('[data-num-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const picked = btn.getAttribute('data-num-opt');
        const item = NUMBERS_QUIZ[numbersState.order[numbersState.idx]];
        numbersState.answered = picked;
        numbersState.total++;
        if (picked === item.answer) numbersState.correct++;
        renderSchemes('numbers', targetNum);
      });
    });
    const nextBtn = document.getElementById('btn-num-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        numbersState.idx++;
        numbersState.answered = null;
        renderSchemes('numbers', targetNum);
      });
    }
    const restartBtn = document.getElementById('btn-num-restart');
    if (restartBtn) {
      restartBtn.addEventListener('click', () => {
        numbersState.order = NUMBERS_QUIZ.map((_, i) => i).sort(() => Math.random() - 0.5);
        numbersState.idx = 0;
        numbersState.answered = null;
        numbersState.correct = 0;
        numbersState.total = 0;
        renderSchemes('numbers', targetNum);
      });
    }
  }
}

// ---- Раздел 4: Пробный билет и «15 минут до зачёта» ----
function drawTicket(size) {
  let pool = QUESTIONS.filter(q => !ticketUsed.has(q.num));
  if (pool.length < size) {
    ticketUsed.clear();
    pool = [...QUESTIONS];
  }
  const chosen = [];
  const usedSections = new Set();
  const shuffled = [...pool].sort(() => Math.random() - 0.5);

  for (const q of shuffled) {
    if (chosen.length >= size) break;
    if (!usedSections.has(q.section)) {
      chosen.push(q.num);
      usedSections.add(q.section);
    }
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
  const isCram = examState.mode === 'cram15';
  mainView.innerHTML = `
    <div class="page-head">
      <h1>${isCram ? 'До зачёта 15 минут' : 'Пробный билет'}</h1>
      <p>${isCram ? 'Режим быстрого повторения: просмотр НЕ меняет ваши оценки в интервальном повторении.' : 'Состав реального билета зависит от преподавателя. По умолчанию тянутся 3 вопроса из разных разделов без повторов.'}</p>
    </div>

    <div class="tablist" role="tablist" aria-label="Режим экзамена">
      <a class="tab-btn" role="tab" href="#/exam?mode=ticket" aria-selected="${!isCram}" style="text-decoration:none">Пробный билет</a>
      <a class="tab-btn" role="tab" href="#/exam?mode=cram15" aria-selected="${isCram}" style="text-decoration:none">15 минут до зачёта</a>
    </div>

    ${isCram ? renderCram15() : renderTicketView()}
  `;

  if (isCram) {
    bindFigureTriggers(mainView);
  } else {
    bindTicketControls();
    bindDiagramHosts(mainView);
    bindFigureTriggers(mainView);
  }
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
          <p class="small muted" style="margin:2px 0 0">Подготовьте план ответа и нарисуйте схемы на черновике без подсказок.</p>
        </div>
        ${examState.timerMinutes > 0 ? `<div style="text-align:right">
          <div class="timer-readout" id="exam-timer-display" style="margin:0;font-size:1.65rem">${formatTimer(examState.timerLeft)}</div>
          <button type="button" class="btn btn-sm" id="btn-exam-timer-start">${examState.timerHandle ? 'Пауза' : 'Запустить таймер'}</button>
        </div>` : ''}
      </div>
      <ol class="ticket-list">
        ${examState.ticketNums.map((num, idx) => {
          const q = BY_NUM.get(num);
          return `<li>
            <span class="ticket-idx">${idx + 1}</span>
            <div>
              <strong>№ ${q.num}. ${esc(q.title)}</strong>
              <div class="q-item-meta">${q.hasRequiredScheme ? '<span class="badge badge-scheme">Нужна схема</span>' : ''}</div>
            </div>
          </li>`;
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
        <div class="callout-box"><strong>Краткий ответ</strong>${esc(q.shortAnswer)}</div>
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
        return `<li>
          <span class="ticket-idx">${idx + 1}</span>
          <div style="flex:1">
            <a href="#/q/${q.num}"><strong>№ ${q.num}. ${esc(q.shortTitle)}</strong></a>
            <div style="margin-top:4px"><span class="badge ${cls}">${esc(GRADE_LABELS[g] || 'Без оценки')}</span></div>
          </div>
        </li>`;
      }).join('')}
    </ol>
    <div class="btn-row">
      ${failed.length ? `<button type="button" class="btn btn-primary" id="btn-retry-failed">Повторить пропущенное (${failed.length})</button>` : ''}
      <button type="button" class="btn" id="btn-draw-ticket">Новый билет</button>
    </div>
  </section>`;
}

function bindTicketControls() {
  document.querySelectorAll('[data-t-size]').forEach(btn => {
    btn.addEventListener('click', () => {
      examState.size = Number(btn.getAttribute('data-t-size'));
      renderExam();
    });
  });
  document.querySelectorAll('[data-t-min]').forEach(btn => {
    btn.addEventListener('click', () => {
      examState.timerMinutes = Number(btn.getAttribute('data-t-min'));
      renderExam();
    });
  });
  const drawBtn = document.getElementById('btn-draw-ticket');
  if (drawBtn) drawBtn.addEventListener('click', () => drawTicket(examState.size));

  const timerBtn = document.getElementById('btn-exam-timer-start');
  if (timerBtn) {
    timerBtn.addEventListener('click', () => {
      if (examState.timerHandle) {
        clearInterval(examState.timerHandle);
        examState.timerHandle = null;
        timerBtn.textContent = 'Продолжить';
      } else {
        timerBtn.textContent = 'Пауза';
        examState.timerHandle = setInterval(() => {
          examState.timerLeft = Math.max(0, examState.timerLeft - 1);
          const el = document.getElementById('exam-timer-display');
          if (el) el.textContent = formatTimer(examState.timerLeft);
          if (examState.timerLeft === 0) {
            clearInterval(examState.timerHandle);
            examState.timerHandle = null;
            announce('Время подготовки билета вышло.');
          }
        }, 1000);
      }
    });
  }

  const debriefBtn = document.getElementById('btn-start-debrief');
  if (debriefBtn) {
    debriefBtn.addEventListener('click', () => {
      if (examState.timerHandle) { clearInterval(examState.timerHandle); examState.timerHandle = null; }
      examState.phase = 'debrief';
      examState.debriefIdx = 0;
      examState.debriefShowAnswer = false;
      renderExam();
    });
  }

  const revealBtn = document.getElementById('btn-debrief-reveal');
  if (revealBtn) revealBtn.addEventListener('click', () => { examState.debriefShowAnswer = true; renderExam(); });

  document.querySelectorAll('[data-d-rate]').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = btn.getAttribute('data-d-rate');
      const num = examState.ticketNums[examState.debriefIdx];
      recordGrade(num, g);
      examState.debriefGrades[num] = g;
      if (examState.debriefIdx + 1 < examState.ticketNums.length) {
        examState.debriefIdx++;
        examState.debriefShowAnswer = false;
      } else {
        examState.phase = 'done';
      }
      renderExam();
    });
  });

  const retryBtn = document.getElementById('btn-retry-failed');
  if (retryBtn) {
    retryBtn.addEventListener('click', () => {
      const failed = examState.ticketNums.filter(n => examState.debriefGrades[n] !== 'high');
      practiceState.scope = 'weak';
      practiceState.queue = failed;
      practiceState.idx = 0;
      practiceState.showHint = false;
      practiceState.showAnswer = false;
      practiceState.doneCount = 0;
      practiceState.sessionStats = { low: 0, mid: 0, high: 0 };
      window.location.hash = '#/practice';
    });
  }
}

function renderCram15() {
  const weakList = QUESTIONS.filter(q => !progress[q.id] || progress[q.id].grade !== 'high').slice(0, 10);
  return `
    <section class="cram-stage">
      <h2 style="font-size:1.2rem">Шаг 1 (5 минут) – слабые и новые вопросы</h2>
      <p class="small muted">Проговорите одной фразой определение и число пунктов. Просмотр не меняет ваши оценки.</p>
      ${weakList.length ? weakList.map(q => `
        <div class="cram-row">
          <strong class="tabular muted">№ ${padNum(q.num)}</strong>
          <div><strong>${esc(q.shortTitle)}</strong><br><span class="small muted">${esc(q.plan[0])}</span></div>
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
      <p class="small muted" style="margin-bottom:12px">Пробегите глазами все схемы. Нажмите на любой рисунок, чтобы открыть его крупно.</p>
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

// ---- Модальные окна (<dialog>) ----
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
  if (zoomLevel === 1) {
    target.style.transform = '';
    target.style.maxWidth = target.tagName === 'IMG' ? '100%' : '980px';
  } else {
    target.style.maxWidth = 'none';
    target.style.transform = `scale(${zoomLevel})`;
    target.style.transformOrigin = 'top left';
  }
  document.getElementById('zoom-reset').textContent = `${Math.round(zoomLevel * 100)}%`;
}

function initModalsAndGlobalControls() {
  document.getElementById('zoom-in').addEventListener('click', () => { zoomLevel = Math.min(2.5, zoomLevel + 0.25); applyZoom(); });
  document.getElementById('zoom-out').addEventListener('click', () => { zoomLevel = Math.max(0.75, zoomLevel - 0.25); applyZoom(); });
  document.getElementById('zoom-reset').addEventListener('click', () => { zoomLevel = 1; applyZoom(); });
  document.getElementById('figure-close').addEventListener('click', () => figureDialog.close());

  document.getElementById('btn-settings').addEventListener('click', () => {
    const note = document.getElementById('storage-state-note');
    note.textContent = storageOk ? 'Прогресс и выбранная тема сохраняются локально в браузере.' : 'Локальное хранилище недоступно – используйте экспорт JSON.';
    document.getElementById('btn-reset-confirm').hidden = true;
    document.getElementById('reset-feedback').textContent = '';
    document.getElementById('backup-feedback').textContent = '';
    if (!settingsDialog.open) settingsDialog.showModal();
  });
  document.getElementById('settings-close').addEventListener('click', () => settingsDialog.close());

  document.getElementById('btn-search-jump').addEventListener('click', () => {
    if (!['catalog', 'question'].includes(parseRoute().name)) {
      window.location.hash = '#/catalog';
      setTimeout(() => document.getElementById('catalog-search')?.focus(), 60);
    } else {
      document.getElementById('catalog-search')?.focus();
    }
  });

  // Экспорт JSON
  document.getElementById('btn-export-progress').addEventListener('click', () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      progress,
      schemes: [...masteredSchemes],
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tactics-progress-${dayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    document.getElementById('backup-feedback').textContent = 'Файл с прогрессом сохранён.';
  });

  // Импорт JSON
  document.getElementById('input-import-progress').addEventListener('change', async ev => {
    const file = ev.target.files?.[0];
    const fb = document.getElementById('backup-feedback');
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data && typeof data.progress === 'object') {
        progress = data.progress;
        saveJson(STORAGE.progress, progress);
      }
      if (Array.isArray(data?.schemes)) {
        masteredSchemes = new Set(data.schemes.filter(n => REQUIRED_SCHEME_NUMS.includes(Number(n))).map(Number));
        saveJson(STORAGE.schemes, [...masteredSchemes]);
      }
      fb.textContent = 'Прогресс успешно загружен.';
      renderRoute({ preserveScroll: true });
    } catch {
      fb.textContent = 'Не удалось прочитать файл JSON. Проверьте формат резервной копии.';
    }
    ev.target.value = '';
  });

  // Сброс данных (с подтверждением)
  const resetBtn = document.getElementById('btn-reset-progress');
  const confirmBtn = document.getElementById('btn-reset-confirm');
  resetBtn.addEventListener('click', () => {
    confirmBtn.hidden = false;
    confirmBtn.focus();
  });
  confirmBtn.addEventListener('click', () => {
    progress = {};
    masteredSchemes = new Set();
    ticketUsed = new Set();
    saveJson(STORAGE.progress, progress);
    saveJson(STORAGE.schemes, []);
    saveJson(STORAGE.deck, []);
    confirmBtn.hidden = true;
    document.getElementById('reset-feedback').textContent = 'Весь прогресс очищен.';
    renderRoute({ preserveScroll: true });
  });

  // Фоллбек закрытия по клику вне <dialog> (Safari, без поддержки closedby)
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

  // Клавиатурные сокращения
  document.addEventListener('keydown', ev => {
    if (figureDialog.open || settingsDialog.open) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;

    const r = parseRoute();
    if (ev.key === '/') {
      ev.preventDefault();
      if (!['catalog', 'question'].includes(r.name)) {
        window.location.hash = '#/catalog';
        setTimeout(() => document.getElementById('catalog-search')?.focus(), 60);
      } else {
        document.getElementById('catalog-search')?.focus();
      }
      return;
    }

    if (r.name === 'practice') {
      if (ev.code === 'Space' && !practiceState.showAnswer && practiceState.queue[practiceState.idx]) {
        ev.preventDefault();
        practiceState.showAnswer = true;
        renderPractice();
      } else if (practiceState.showAnswer && ['1', '2', '3'].includes(ev.key)) {
        ev.preventDefault();
        submitPracticeRate({ 1: 'low', 2: 'mid', 3: 'high' }[ev.key]);
      }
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
