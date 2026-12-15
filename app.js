'use strict';

const view = document.querySelector('#view');
const statusMessage = document.querySelector('#status');
const hero = view.innerHTML.trim();
const byId = new Map(questions.map((question, index) => [question.id, { ...question, number: index + 1 }]));
const storageKey = 'tactics-study-progress-v1';
const lessonStorageKey = 'tactics-study-lessons-v1';
const gradeLabels = { low: 'Не вспомнил', mid: 'Ответил частично', high: 'Ответил уверенно' };
const gradeTimes = { low: 'сегодня', mid: 'завтра', high: 'через несколько дней' };
const intervals = [3, 7, 14, 30];
const dateFormat = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long' });
let storageAvailable = true;
let progress = loadProgress();
const passedLessons = loadLessons();
let practice = null;
let ticket = null;
let route = null;
let cancelTimer = () => {};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
  ));
}

function dayKey(offset = 0, timestamp = Date.now()) {
  const date = new Date(timestamp);
  date.setDate(date.getDate() + offset);
  const [year, month, day] = [date.getFullYear(), date.getMonth() + 1, date.getDate()];
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function loadLessons() {
  try {
    const saved = JSON.parse(localStorage.getItem(lessonStorageKey));
    return new Set(Array.isArray(saved) ? saved.filter(id => lessons.some(lesson => lesson.id === id)) : []);
  } catch {
    return new Set();
  }
}

function passLesson(id) {
  passedLessons.add(id);
  try { localStorage.setItem(lessonStorageKey, JSON.stringify([...passedLessons])); } catch {
    storageAvailable = false;
    view.querySelectorAll('.storage-warning').forEach(element => { element.hidden = false; });
  }
}

function loadProgress() {
  let saved;
  try {
    saved = localStorage.getItem(storageKey);
  } catch {
    storageAvailable = false;
    return {};
  }
  try {
    const stored = JSON.parse(saved);
    return Object.fromEntries([...byId.keys()].flatMap(id => {
      const item = stored?.[id];
      return item && Object.hasOwn(gradeLabels, item.grade) && /^\d{4}-\d{2}-\d{2}$/.test(item.due) &&
        Number.isInteger(item.streak) && item.streak >= (item.grade === 'high' ? 1 : 0) && item.streak <= intervals.length &&
        Number.isFinite(item.at) ? [[id, item]] : [];
    }));
  } catch {
    return {};
  }
}

function record(id, grade, previous = progress[id] ?? null) {
  if (!byId.has(id) || !Object.hasOwn(gradeLabels, grade)) return;
  const sameDaySuccess = previous?.grade === 'high' && dayKey(0, previous.at) === dayKey();
  const streak = grade === 'high' ? Math.min((previous?.streak ?? 0) + (sameDaySuccess ? 0 : 1), intervals.length) : 0;
  const interval = grade === 'high' ? intervals[streak - 1] : grade === 'mid' ? 1 : 0;
  progress = { ...progress, [id]: { grade, streak, due: dayKey(interval), at: Date.now() } };
  try {
    localStorage.setItem(storageKey, JSON.stringify(progress));
  } catch {
    storageAvailable = false;
    view.querySelectorAll('.storage-warning').forEach(element => { element.hidden = false; });
  }
}

function calculateStats() {
  const states = Object.values(progress);
  return {
    seen: states.length,
    mastered: states.filter(item => item.grade === 'high').length,
    due: states.filter(item => item.due <= dayKey()).length,
    newCount: questions.length - states.length,
  };
}

function questionNumber(question) {
  return String(question.number).padStart(2, '0');
}

function gradeName(id) {
  return gradeLabels[progress[id]?.grade] ?? 'Новый';
}

function signal(message) {
  statusMessage.textContent = message;
}

function focusHeading() {
  const heading = view.querySelector('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function storageNotice() {
  return `<p class="muted small storage-warning" ${storageAvailable ? 'hidden' : ''}>Браузер ограничил сохранение. Прогресс доступен до закрытия страницы.</p>`;
}

function pageHeading(title, description = '') {
  return `<header class="section-heading"><h1 class="section-title">${escapeHtml(title)}</h1>
    ${description ? `<p class="lede">${escapeHtml(description)}</p>` : ''}</header>`;
}

function renderHome() {
  const { seen, mastered, due, newCount } = calculateStats();
  view.innerHTML = `${hero}
    <div class="home-grid">
      <section class="panel home-progress" aria-labelledby="progress-title">
        <h2 class="block-title" id="progress-title">Ваш прогресс</h2>
        <div class="progress-line"><span>Изучено</span><strong>${seen} из ${questions.length}</strong></div>
        <progress max="${questions.length}" value="${seen}" aria-label="Изученные вопросы"></progress>
        <dl class="progress-metrics">
          <div><dt>К повторению</dt><dd>${due}</dd></div>
          <div><dt>Новых</dt><dd>${newCount}</dd></div>
          <div><dt>Уверенных</dt><dd>${mastered}</dd></div>
        </dl>
        ${storageNotice()}
      </section>
      <section class="panel" aria-labelledby="topics-title">
        <div class="plan-heading"><h2 class="block-title" id="topics-title">Разделы</h2><a class="small text-link" href="#connections">Карта связей</a></div>
        <ul class="topic-list">${Object.entries(topics).map(([id, title]) => {
          const section = questions.filter(question => question.topic === id);
          const covered = section.filter(question => progress[question.id]).length;
          return `<li><a href="#catalog?topic=${id}"><strong>${escapeHtml(title)}</strong><small>${covered} из ${section.length} <span aria-hidden="true">↗</span></small></a></li>`;
        }).join('')}</ul>
      </section>
    </div>`;
  const cta = view.querySelector('.hero .primary');
  if (passedLessons.size) cta.textContent = passedLessons.size === lessons.length ? 'Открыть маршрут' : 'Продолжить уроки';
  view.querySelector('#plan-count').textContent = `${passedLessons.size} из ${lessons.length}`;
  view.querySelector('#home-plan').innerHTML = lessonLinks();
}

function lessonLinks(current) {
  const next = lessons.find(lesson => !passedLessons.has(lesson.id))?.id;
  const ready = readyForTicket();
  return lessons.map((lesson, index) => {
    const passed = passedLessons.has(lesson.id);
    const state = passed ? 'Тест пройден' : next === lesson.id ? 'Следующий' : `${lesson.time} мин`;
    return `<li><a href="#learn?id=${lesson.id}" ${lesson.id === current ? 'aria-current="step"' : ''}>
      <span class="step-number" aria-hidden="true">${passed ? '✓' : index + 1}</span><strong>${escapeHtml(topics[lesson.topic])}</strong><small>${state}</small>
      </a></li>`;
  }).join('') + `<li><a href="#ticket"><span class="step-number" aria-hidden="true">5</span><strong>Пробный билет</strong><small>${ready ? 'Вы готовы' : '3 вопроса'}</small></a></li>`;
}

function readyForTicket() {
  return passedLessons.size === lessons.length && lessons.every(lesson => (
    lesson.practice.some(id => progress[id]?.grade === 'high')
  ));
}

function readinessMarkup() {
  const oralTopics = lessons.filter(lesson => lesson.practice.some(id => progress[id]?.grade === 'high')).length;
  return `<p class="muted small readiness">${readyForTicket()
    ? 'База пройдена. Попробуйте ответить на смешанный билет.'
    : `Перед первым билетом пройдите 4 мини-теста и уверенно ответьте вслух хотя бы на одну карточку каждого урока. Мини-тесты – ${passedLessons.size} из ${lessons.length}, устные ответы по разделам – ${oralTopics} из ${lessons.length}.`}</p>`;
}

function renderLearn(params) {
  const explicit = lessons.find(item => item.id === params.get('id'));
  const lesson = explicit ?? lessons.find(item => !passedLessons.has(item.id)) ??
    lessons.find(item => !item.practice.some(id => progress[id]?.grade === 'high')) ?? lessons[0];
  if (!explicit) history.replaceState(null, '', `#learn?id=${lesson.id}`);
  const index = lessons.indexOf(lesson);
  const next = lessons[index + 1];
  const passed = passedLessons.has(lesson.id);
  view.innerHTML = `${pageHeading('Подготовка с нуля', 'Прочитайте мини-конспект, проверьте себя на одном примере и попробуйте ответить вслух.')}
    <div class="study-layout">
      <article class="panel lesson-panel" aria-labelledby="lesson-title">
        <p class="eyeline">Урок ${index + 1} из ${lessons.length} · около ${lesson.time} мин</p>
        <h2 class="block-title" id="lesson-title">${escapeHtml(lesson.title)}</h2>
        <p>${escapeHtml(lesson.intro)}</p>
        ${diagramMarkup(lesson.concepts, lesson.diagramCaption)}
        <p class="lesson-example"><strong>Пример</strong><br>${escapeHtml(lesson.example)}</p>
        <form class="lesson-quiz" id="lesson-quiz">
          <fieldset><legend>Проверьте себя</legend><p>${escapeHtml(lesson.question)}</p>
            ${lesson.options.map((option, choice) => `<label class="quiz-option"><input required type="radio" name="choice" value="${choice}"><span>${escapeHtml(option)}</span></label>`).join('')}
          </fieldset>
          <button type="submit" class="button primary">Проверить ответ</button>
          <p class="quiz-feedback" role="status" id="quiz-feedback" ${passed ? 'data-state="correct"' : 'hidden'}>${passed ? 'Мини-тест уже пройден. Можно перейти к устным карточкам.' : ''}</p>
        </form>
        <div class="actions lesson-actions" id="lesson-actions" ${passed ? '' : 'hidden'}>
          <a class="button primary" href="#practice?lesson=${lesson.id}">Ответить вслух · ${lesson.practice.length} карточки</a>
          <a class="button secondary" href="${next ? `#learn?id=${next.id}` : '#ticket'}">${next ? 'Следующий урок' : 'Пробный билет'}</a>
        </div>
      </article>
      <aside class="panel study-side" aria-labelledby="lesson-plan-title">
        <h2 class="block-title" id="lesson-plan-title">Маршрут</h2>
        <ol class="plan-list" id="lesson-plan">${lessonLinks(lesson.id)}</ol>
        <div id="lesson-readiness">${readinessMarkup()}</div>
        ${storageNotice()}
      </aside>
    </div>`;
  const form = view.querySelector('#lesson-quiz');
  const feedback = view.querySelector('#quiz-feedback');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const selected = Number(new FormData(form).get('choice'));
    const correct = selected === lesson.correct;
    feedback.hidden = false;
    feedback.dataset.state = correct ? 'correct' : 'retry';
    feedback.textContent = lesson.feedback[selected];
    if (correct) {
      passLesson(lesson.id);
      view.querySelector('#lesson-plan').innerHTML = lessonLinks(lesson.id);
      view.querySelector('#lesson-actions').hidden = false;
      view.querySelector('#lesson-readiness').innerHTML = readinessMarkup();
    }
  });
}

function normalize(text) {
  return text.toLowerCase().replaceAll('ё', 'е').trim();
}

function renderConnections(params) {
  const positions = { theory: [23, 24], organization: [77, 24], civil: [23, 76], communication: [77, 76] };
  const paths = {
    'theory-organization': 'M 138 72 L 300 72 L 462 72',
    'organization-communication': 'M 450 72 L 450 143 L 450 228',
    'communication-civil': 'M 462 228 L 300 228 L 138 228',
    'theory-civil': 'M 138 72 L 138 150 L 138 228',
    'organization-civil': 'M 462 72 L 300 150 L 138 228',
    'communication-organization': 'M 474 228 L 474 157 L 474 72',
  };
  const start = params.get('topic');
  view.innerHTML = `${pageHeading('Как связаны темы', 'Выберите раздел. Линии покажут его связи, а рядом появятся пояснения на знакомых примерах.')}
    <div class="graph-layout">
      <div class="panel graph-panel">
        <div class="graph-map" role="group" aria-label="Разделы карты связей">
          <svg class="graph-lines" viewBox="0 0 600 300" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <defs><marker id="graph-arrow" viewBox="0 0 15 15" markerWidth="14" markerHeight="14" markerUnits="userSpaceOnUse" refX="8" refY="7.5" orient="auto"><polygon points="0,1 14,7.5 0,14" fill="context-stroke"/></marker></defs>
            ${topicConnections.map(edge => `<path data-link="${edge.from}-${edge.to}" d="${paths[`${edge.from}-${edge.to}`]}" marker-mid="url(#graph-arrow)" vector-effect="non-scaling-stroke"/>`).join('')}
          </svg>
          ${Object.entries(positions).map(([id, [x, y]]) => `<button class="graph-node" type="button" data-node="${id}" style="--x:${x}%;--y:${y}%" aria-pressed="false" aria-controls="graph-details">${escapeHtml(topics[id])}</button>`).join('')}
        </div>
        <p class="muted small graph-caption">Выделенные линии связывают выбранную тему с остальными.</p>
      </div>
      <section class="panel graph-details" id="graph-details" aria-labelledby="graph-details-heading"></section>
    </div>`;
  const details = view.querySelector('#graph-details');
  const buttons = [...view.querySelectorAll('[data-node]')];
  const edgePaths = new Map([...view.querySelectorAll('[data-link]')].map(path => [path.dataset.link, path]));

  function select(id, updateUrl = false) {
    const active = topicConnections.filter(edge => edge.from === id || edge.to === id);
    const lesson = lessons.find(item => item.topic === id);
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.node === id)));
    topicConnections.forEach(edge => edgePaths.get(`${edge.from}-${edge.to}`).classList.toggle('graph-active', active.includes(edge)));
    details.innerHTML = `<h2 class="block-title" id="graph-details-heading">${escapeHtml(topics[id])}</h2>
      <ul class="connection-list">${active.map(edge => `<li><p class="eyeline">${escapeHtml(topics[edge.from])} → ${escapeHtml(topics[edge.to])}</p>
        <h3>${escapeHtml(edge.label)}</h3><p>${escapeHtml(edge.explanation)}</p></li>`).join('')}</ul>
      <a class="button secondary" href="#learn?id=${lesson.id}">Открыть урок</a>`;
    if (updateUrl) {
      history.replaceState(null, '', `#connections?topic=${id}`);
      signal(`${topics[id]}. Связей с другими разделами – ${active.length}.`);
    }
  }

  buttons.forEach(button => button.addEventListener('click', () => select(button.dataset.node, true)));
  select(Object.hasOwn(positions, start) ? start : 'theory');
}

function renderSyllabus(params) {
  view.innerHTML = `${pageHeading('Программа зачёта', 'Здесь собран весь список из 31 вопроса. Под некоторыми вопросами есть карточки по базовым понятиям.')}
    <div class="filters">
      <label>Поиск<input id="syllabus-query" type="search" placeholder="Номер или часть формулировки" autocomplete="off"></label>
      <label>Раздел<select id="syllabus-section"><option value="">Все разделы</option>
        ${syllabusSections.map(section => `<option value="${section.first}">${escapeHtml(section.title)}</option>`).join('')}</select></label>
      <label>Формат<select id="syllabus-format"><option value="">Все вопросы</option><option value="graphic">Графические вопросы</option><option value="related">Есть карточки по теме</option></select></label>
    </div>
    <p class="muted small" id="syllabus-count" role="status"></p>
    <div class="syllabus-groups" id="syllabus-results"></div>`;
  const input = view.querySelector('#syllabus-query');
  const sectionFilter = view.querySelector('#syllabus-section');
  const format = view.querySelector('#syllabus-format');
  const results = view.querySelector('#syllabus-results');
  const count = view.querySelector('#syllabus-count');
  const related = new Map();
  input.value = params.get('number') ?? '';
  for (const question of questions) {
    if (!question.syllabus) continue;
    const [first, last = first] = question.syllabus.split('–').map(Number);
    for (let number = first; number <= last; number += 1) {
      if (!related.has(number)) related.set(number, []);
      related.get(number).push(question);
    }
  }

  function filter() {
    let matches = 0;
    const terms = normalize(input.value).split(/\s+/).filter(Boolean);
    const sections = syllabusSections.map(section => {
      if (sectionFilter.value && Number(sectionFilter.value) !== section.first) return '';
      const entries = syllabusTitles.slice(section.first - 1, section.last).map((title, offset) => {
        const number = section.first + offset;
        const cards = related.get(number) ?? [];
        const graphic = /графически|схемой/i.test(title);
        if (format.value === 'graphic' && !graphic || format.value === 'related' && !cards.length) return '';
        if (!terms.every(term => /^#?\d+$/.test(term) ? Number(term.replace('#', '')) === number : normalize(title).includes(term))) return '';
        matches += 1;
        const comparison = cards.find(card => card.id === 'organization-vs-order');
        const links = cards.filter(card => card !== comparison).map(card => `<a href="#practice?id=${card.id}">${escapeHtml(card.question)}</a>`);
        return `<li class="syllabus-row" value="${number}"><span class="row-id" aria-hidden="true">${String(number).padStart(2, '0')}</span><div>
          <p class="item-title"><span class="visually-hidden">Вопрос ${number}. </span>${escapeHtml(title)} ${graphic ? '<span class="tag">Графический вопрос</span>' : ''}</p>
          ${links.length ? `<div class="related-links">${links.join('')}</div>` : ''}
          ${comparison ? `<details ${number === 16 && input.value.trim() === '16' ? 'open' : ''}><summary>Схема различий между понятиями</summary>
            ${diagramMarkup(comparison.diagram, comparison.caption)}
            <p class="small muted">МСР – мотострелковая рота. На схеме показана разница в значении терминов.</p>
            <a class="small text-link" href="#practice?id=${comparison.id}">Открыть карточку по терминам</a></details>` : ''}
          </div></li>`;
      }).join('');
      return entries ? `<section class="panel syllabus-panel"><h2 class="block-title">${escapeHtml(section.title)}</h2><ol class="catalog-list" start="${section.first}">${entries}</ol></section>` : '';
    }).join('');
    count.textContent = `Найдено ${matches} из ${syllabusTitles.length}`;
    results.innerHTML = sections || '<p class="panel muted">Измените запрос или выберите другой фильтр.</p>';
  }

  input.addEventListener('input', filter);
  sectionFilter.addEventListener('change', filter);
  format.addEventListener('change', filter);
  filter();
}

function renderCatalog(params) {
  view.innerHTML = `${pageHeading('Карточки для тренировки', 'Найдите понятие, выберите раздел или вернитесь к вопросам, которые сложнее вспомнить.')}
    <div class="filters">
      <label>Поиск<input id="query" type="search" placeholder="Номер или термин" autocomplete="off"></label>
      <label>Раздел<select id="topic"><option value="">Все разделы</option>
        ${Object.entries(topics).map(([id, label]) => `<option value="${id}">${escapeHtml(label)}</option>`).join('')}</select></label>
      <label>Результат<select id="grade"><option value="">Любой</option><option value="due">К повторению</option><option value="new">Новый</option>
        ${Object.entries(gradeLabels).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
    </div>
    <p class="muted small" id="catalog-count" role="status"></p>
    <div class="panel catalog-panel" id="catalog-results"></div>`;
  const input = view.querySelector('#query');
  const topic = view.querySelector('#topic');
  const grade = view.querySelector('#grade');
  topic.value = Object.hasOwn(topics, params.get('topic')) ? params.get('topic') : '';
  const results = view.querySelector('#catalog-results');
  const count = view.querySelector('#catalog-count');

  function filter() {
    const terms = normalize(input.value).split(/\s+/).filter(Boolean);
    const matching = [...byId.values()].filter(question => {
      const state = progress[question.id];
      const matchesGrade = !grade.value || (grade.value === 'new' ? !state :
        grade.value === 'due' ? state?.due <= dayKey() : state?.grade === grade.value);
      const searchable = normalize(`${question.question} ${question.answer} ${topics[question.topic]}`);
      return matchesGrade && (!topic.value || question.topic === topic.value) && terms.every(term => (
        /^#?\d+$/.test(term) ? Number(term.replace('#', '')) === question.number : searchable.includes(term)
      ));
    });
    count.textContent = `Найдено ${matching.length} из ${questions.length}`;
    results.innerHTML = matching.length ? `<ul class="catalog-list">${matching.map(question => `
      <li><a class="catalog-row" href="#practice?id=${question.id}">
        <span class="row-id">${questionNumber(question)}</span>
        <span><strong class="item-title">${escapeHtml(question.question)}</strong><small class="item-meta">${escapeHtml(topics[question.topic])}</small></span>
        <span class="tag row-state">${gradeName(question.id)}</span>
      </a></li>`).join('')}</ul>` : '<p class="empty">Измените запрос или выберите другой фильтр.</p>';
  }

  input.addEventListener('input', filter);
  topic.addEventListener('change', filter);
  grade.addEventListener('change', filter);
  filter();
}

function createQueue(params) {
  const id = params.get('id');
  if (byId.has(id)) return [id];
  const lesson = lessons.find(item => item.id === params.get('lesson'));
  if (lesson) return [...lesson.practice];
  if (params.get('scope') === 'all') return [...byId.keys()];
  const due = [];
  const unseen = [];
  const today = dayKey();
  for (const id of byId.keys()) {
    if (!progress[id]) unseen.push(id);
    else if (progress[id].due <= today) due.push(id);
  }
  due.sort((left, right) => progress[left].due.localeCompare(progress[right].due) || progress[left].at - progress[right].at);
  return [...due, ...unseen];
}

function sourceMarkup(question) {
  const source = sources[question.source];
  const syllabus = question.syllabus && question.source !== 'syllabus' ? ` · Тема № ${question.syllabus} в перечне` : '';
  const label = question.source === 'syllabus' ? `${source.label}, № ${question.syllabus}` : source.label;
  return `<p class="source">${source.url ? `<a href="${escapeHtml(source.url)}">${escapeHtml(label)}</a>` : escapeHtml(label)}${escapeHtml(syllabus)}</p>`;
}

function diagramMarkup(items, caption) {
  return items ? `<figure class="diagram"><ol class="sequence" style="--columns:${items.length}">
    ${items.map(([title, detail]) => `<li><strong>${escapeHtml(title)}</strong><small>${escapeHtml(detail)}</small></li>`).join('')}</ol>
    <figcaption>${escapeHtml(caption)}</figcaption></figure>` : '';
}

function answerMarkup(question) {
  return `<h3 class="answer-heading" tabindex="-1">Краткий ответ</h3>
    <p class="short-answer">${escapeHtml(question.answer)}</p>${diagramMarkup(question.diagram, question.caption)}
    <h3>Сверьте свой ответ</h3>
    <ul class="checklist">${question.check.map(point => `<li>${escapeHtml(point)}</li>`).join('')}</ul>
    <details><summary>Пояснение и пример</summary><p>${escapeHtml(question.detail)}</p></details>${sourceMarkup(question)}`;
}

function ratingMarkup(grade = null) {
  return `<div class="rating"><h3>Как получилось?</h3><div class="actions">
    ${Object.entries(gradeLabels).map(([id, label]) => `<button type="button" class="button rate-${id}" data-grade="${id}" ${grade !== null ? `aria-pressed="${id === grade}"` : ''}>${label}</button>`).join('')}
    </div><p class="small muted rate-note">${grade ? `Следующее повторение – ${gradeTimes[grade]}.` : 'Самооценка определяет, когда вопрос вернётся в очередь.'}</p></div>`;
}

function timerMarkup() {
  return `<div class="timer-box"><p class="eyeline">Таймер ответа</p><p class="timer" data-clock>1:30</p>
    <div class="actions"><button class="button secondary" data-clock-toggle type="button">Запустить</button>
    <button class="button quiet" data-clock-reset type="button" hidden>Сбросить</button></div></div>`;
}

function attachTimer() {
  const clock = view.querySelector('[data-clock]');
  if (!clock) return;
  const toggle = view.querySelector('[data-clock-toggle]');
  const reset = view.querySelector('[data-clock-reset]');
  let remaining = 90000;
  let deadline = 0;
  let interval;

  function display() {
    const seconds = Math.ceil(remaining / 1000);
    clock.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  function tick() {
    remaining = Math.max(0, deadline - Date.now());
    display();
    if (remaining === 0) {
      stop();
      toggle.textContent = 'Запустить снова';
      signal('Время ответа вышло.');
    }
  }

  function stop() {
    clearInterval(interval);
    interval = undefined;
  }

  toggle.addEventListener('click', () => {
    if (interval !== undefined) {
      tick();
      stop();
      if (remaining) toggle.textContent = 'Продолжить';
      return;
    }
    if (remaining === 0) remaining = 90000;
    deadline = Date.now() + remaining;
    interval = setInterval(tick, 150);
    reset.hidden = false;
    toggle.textContent = 'Пауза';
    display();
  });
  reset.addEventListener('click', () => {
    stop();
    remaining = 90000;
    toggle.textContent = 'Запустить';
    toggle.focus();
    reset.hidden = true;
    display();
  });
  cancelTimer = stop;
}

function showPracticeSummary() {
  const { stats, queue } = practice;
  const today = dayKey();
  const next = Object.values(progress).map(item => item.due).filter(due => due > today).sort()[0];
  const upcoming = next ? `Ближайшее запланированное повторение – ${dateFormat.format(new Date(`${next}T12:00:00`))}.` : '';
  const ended = queue.length > 0;
  const lessonIndex = lessons.findIndex(lesson => lesson.id === route.params.get('lesson'));
  const nextLesson = lessonIndex >= 0 ? lessons[lessonIndex + 1] : null;
  view.innerHTML = `${pageHeading(ended ? 'Сессия завершена' : 'Очередь на сегодня пуста')}
    <section class="panel method">
      ${ended ? `<p>За эту сессию оценено ${stats.rated} из ${queue.length}. Уверенных ответов – ${stats.high}.</p>` : ''}
      ${calculateStats().due ? '<p>Есть вопросы, которые можно повторить сегодня.</p>' : upcoming ? `<p>${escapeHtml(upcoming)}</p>` : ''}
      <div class="actions">
        ${lessonIndex >= 0 ? `<a class="button primary" href="${nextLesson ? `#learn?id=${nextLesson.id}` : '#learn'}">${nextLesson ? 'Следующий урок' : 'К маршруту'}</a>
          <button class="button secondary" type="button" id="repeat-lesson">Повторить карточки урока</button>` : ''}
        ${lessonIndex < 0 && (calculateStats().due || calculateStats().newCount) ? '<button class="button primary" type="button" id="restart-practice">Продолжить тренировку</button>' : ''}
        <a href="#catalog" class="button secondary">Все карточки</a>
        ${lessonIndex < 0 && route.params.get('scope') !== 'all' ? '<a href="#practice?scope=all" class="button quiet">Пройти все карточки</a>' : ''}
      </div>${storageNotice()}
    </section>`;
  view.querySelector('#restart-practice')?.addEventListener('click', () => {
    if (route.params.size) location.hash = 'practice';
    else renderPractice(route.params, true);
  });
  view.querySelector('#repeat-lesson')?.addEventListener('click', () => renderPractice(route.params, true));
}

function renderPractice(params, restart = false) {
  cancelTimer();
  const key = params.toString();
  if (restart || practice?.key !== key) {
    practice = { key, queue: createQueue(params), index: 0, stats: { rated: 0, high: 0 } };
  }
  const { index, queue } = practice;
  const question = byId.get(queue[index]);
  if (!question) {
    showPracticeSummary();
    if (restart) focusHeading();
    return;
  }
  view.innerHTML = `<div class="study-layout">
    <article class="panel question-card study-main" aria-labelledby="question-title">
      <div class="question-meta"><span class="tag">${escapeHtml(topics[question.topic])}</span><span class="muted small">Вопрос ${questionNumber(question)}</span></div>
      <h1 class="question-title" id="question-title">${escapeHtml(question.question)}</h1>
      <p class="muted question-intro">Ответьте вслух своими словами, затем сверьтесь с разбором.</p>
      <div class="actions">
        <button class="button primary" id="reveal" type="button" aria-controls="answer" aria-expanded="false">Сверить ответ</button>
        <button class="button secondary" id="hint-toggle" type="button" aria-controls="hint" aria-expanded="false">Показать план</button>
      </div>
      <div class="hint" id="hint" hidden><p><strong>План ответа</strong><br>${escapeHtml(question.hint)}</p></div>
      <section class="answer" id="answer" hidden>${answerMarkup(question)}${ratingMarkup()}</section>
    </article>
    <aside class="panel study-side" aria-label="Сессия">
      <h2 class="block-title">Тренировка</h2>
      <div class="progress-line"><span>Вопрос в сессии</span><strong>${index + 1} из ${queue.length}</strong></div>
      <progress class="card-progress" value="${index}" max="${queue.length}" aria-label="Завершено в сессии"></progress>
      <button class="button quiet" id="skip" type="button">Пропустить</button>
      ${timerMarkup()}${storageNotice()}
    </aside>
  </div>`;
  attachTimer();
  if (restart) focusHeading();
  const hint = view.querySelector('#hint');
  const hintToggle = view.querySelector('#hint-toggle');
  hintToggle.addEventListener('click', () => {
    hint.hidden = !hint.hidden;
    hintToggle.setAttribute('aria-expanded', String(!hint.hidden));
    hintToggle.textContent = hint.hidden ? 'Показать план' : 'Скрыть план';
  });
  const reveal = view.querySelector('#reveal');
  const answer = view.querySelector('#answer');
  reveal.addEventListener('click', () => {
    answer.hidden = !answer.hidden;
    reveal.setAttribute('aria-expanded', String(!answer.hidden));
    reveal.textContent = answer.hidden ? 'Сверить ответ' : 'Скрыть ответ';
    if (!answer.hidden) answer.querySelector('.answer-heading').focus();
  });

  function advance() {
    practice.index += 1;
    renderPractice(params);
    focusHeading();
  }

  view.querySelector('#skip').addEventListener('click', advance);
  view.querySelectorAll('[data-grade]').forEach(button => button.addEventListener('click', () => {
    const grade = button.dataset.grade;
    record(question.id, grade);
    practice.stats.rated += 1;
    if (grade === 'high') practice.stats.high += 1;
    signal(`${gradeLabels[grade]}. Следующее повторение – ${gradeTimes[grade]}.`);
    advance();
  }));
}

function shuffle(items) {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

function newTicket() {
  const previousIds = ticket?.ids ?? [];
  const ids = shuffle(Object.keys(topics)).slice(0, 3).map(topic => {
    const group = questions.filter(question => question.topic === topic);
    const fresh = group.filter(question => !previousIds.includes(question.id));
    return shuffle(fresh.length ? fresh : group)[0].id;
  });
  ticket = { ids, index: 0, graded: {}, gradeBaseline: {}, lastSaved: {} };
  renderTicket();
  focusHeading();
}

function renderTicket() {
  cancelTimer();
  if (!ticket) {
    view.innerHTML = `${pageHeading('Пробный билет', 'Три вопроса из разных разделов. Разбор откроется после завершения билета.')}
      <section class="panel method">
        <h2 class="block-title">Репетиция зачёта</h2>
        ${readinessMarkup()}
        <ol class="ticket-list"><li>Вытяните билет. Вопросы будут появляться по одному.</li><li>Отвечайте вслух. Можно запустить таймер на 90 секунд.</li><li>После последнего вопроса сверьтесь с ответами и оцените себя.</li></ol>
        <div class="actions"><button class="button primary" id="new-ticket" type="button">Вытянуть билет</button>
          ${readyForTicket() ? '' : '<a class="button secondary" href="#learn">Сначала пройти основу</a>'}</div>
      </section>`;
    view.querySelector('#new-ticket').addEventListener('click', newTicket);
    return;
  }
  const question = byId.get(ticket.ids[ticket.index]);
  if (!question) {
    renderTicketReview();
    return;
  }
  view.innerHTML = `<div class="study-layout">
    <article class="panel question-card study-main" aria-labelledby="question-title">
      <div class="question-meta"><span class="tag">${escapeHtml(topics[question.topic])}</span><span class="small muted">Вопрос ${questionNumber(question)}</span></div>
      <h1 class="question-title" id="question-title">${escapeHtml(question.question)}</h1>
      <p class="muted question-intro">Ответьте вслух. Сверка откроется в конце билета.</p>
      <div class="actions"><button type="button" class="button primary" id="next-ticket">${ticket.index + 1 === ticket.ids.length ? 'Завершить и сверить' : 'Следующий вопрос'}</button>
        ${ticket.index ? '<button type="button" class="button quiet" id="previous-ticket">Предыдущий вопрос</button>' : ''}</div>
    </article>
    <aside class="panel" aria-label="Пробный билет"><h2 class="block-title">Пробный билет</h2>
      <p class="ticket-step">Вопрос <strong>${ticket.index + 1} из ${ticket.ids.length}</strong></p>${timerMarkup()}</aside>
    </div>`;
  attachTimer();
  view.querySelector('#next-ticket').addEventListener('click', () => {
    ticket.index += 1;
    renderTicket();
    focusHeading();
  });
  view.querySelector('#previous-ticket')?.addEventListener('click', () => {
    ticket.index -= 1;
    renderTicket();
    focusHeading();
  });
}

function renderTicketReview() {
  const gradeCount = Object.keys(ticket.graded).length;
  view.innerHTML = `${pageHeading('Разбор билета', 'Сравните свои ответы с разбором и отметьте результат. Самооценка попадёт в общую очередь повторения.')}
    <section class="panel summary-card method">
      <p class="progress-line" id="ticket-count">Оценено ${gradeCount} из ${ticket.ids.length}</p>
      <div class="actions"><button type="button" class="button primary" id="new-ticket">Вытянуть новый билет</button>
        <a href="#home" class="button secondary">Посмотреть прогресс</a></div>${storageNotice()}
    </section>
    <div class="method">${ticket.ids.map((id, index) => {
      const question = byId.get(id);
      return `<article data-result="${id}" class="panel result-item"><details ${index === 0 ? 'open' : ''}>
        <summary>${index + 1}. ${escapeHtml(question.question)}</summary><div class="answer">${answerMarkup(question)}${ratingMarkup(ticket.graded[id] ?? '')}
          <p class="small"><a class="text-link" href="#practice?id=${id}">Повторить карточку</a></p></div>
      </details></article>`;
    }).join('')}</div>`;
  view.querySelector('#new-ticket').addEventListener('click', newTicket);
  view.querySelectorAll('[data-result]').forEach(item => {
    const id = item.dataset.result;
    const buttons = item.querySelectorAll('[data-grade]');
    buttons.forEach(button => button.addEventListener('click', () => {
      const grade = button.dataset.grade;
      if (ticket.graded[id] === grade) return;
      if (!ticket.graded[id] || progress[id] !== ticket.lastSaved[id]) ticket.gradeBaseline[id] = progress[id] ?? null;
      record(id, grade, ticket.gradeBaseline[id]);
      ticket.lastSaved[id] = progress[id];
      ticket.graded[id] = grade;
      buttons.forEach(option => option.setAttribute('aria-pressed', String(option === button)));
      item.querySelector('.rate-note').textContent = `Следующее повторение – ${gradeTimes[grade]}.`;
      view.querySelector('#ticket-count').textContent = `Оценено ${Object.keys(ticket.graded).length} из ${ticket.ids.length}`;
      signal(`${gradeLabels[grade]}. Следующее повторение – ${gradeTimes[grade]}.`);
    }));
  });
}

function renderMethod() {
  view.innerHTML = `<div class="method">${pageHeading('Метод и источники')}
    <section class="panel"><h2 class="block-title">Как устроена тренировка</h2>
      <p>Попытка воспроизвести ответ по памяти помогает дольше удерживать материал. Повторения в разные дни дают возможность проверить себя снова. План ответа открывается по запросу, краткий разбор – после устной попытки.</p>
      <p>После отметки «Не вспомнил» вопрос вернётся сегодня, после частичного ответа – завтра. Уверенный ответ откладывает вопрос на 3 дня. Следующие уверенные ответы в разные дни увеличивают интервал до 7, 14 и 30 дней. Очередь предлагает вопросы к повторению, затем новые.</p>
      <p>Самооценка и даты повторения сохраняются в этом браузере.</p>
      <ul class="small">
        <li><a href="https://journals.sagepub.com/doi/10.1111/j.1467-9280.2006.01693.x">Roediger и Karpicke, 2006. Test-Enhanced Learning</a></li>
        <li><a href="https://doi.org/10.1177/1529100612453266">Dunlosky и соавт., 2013. Improving Students’ Learning With Effective Learning Techniques</a></li>
      </ul>
    </section>
    <section class="panel"><h2 class="block-title">Границы программы</h2>
      <p>Тренажёр содержит ${questions.length} авторских вопросов по теории, организационным понятиям, связи и гражданской защите. Формулировки и билеты тренировочные. Для части карточек указаны номера близких тем из примерного перечня к зачёту.</p>
      <ul class="small">${Object.values(sources).map(source => `<li>${source.url ? `<a href="${escapeHtml(source.url)}">${escapeHtml(source.label)}</a>` : escapeHtml(source.label)}</li>`).join('')}</ul>
    </section></div>`;
}

function renderRoute(initial = false) {
  cancelTimer();
  cancelTimer = () => {};
  const [target, search] = location.hash.slice(1).split('?');
  const params = new URLSearchParams(search);
  const name = ['home', 'learn', 'syllabus', 'practice', 'catalog', 'connections', 'ticket', 'method'].includes(target) ? target : 'home';
  if (route?.name === 'practice' && name !== 'practice' && practice?.index >= practice?.queue.length) practice = null;
  route = { name, params };
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === (name === 'practice' && params.has('lesson') ? 'learn' : name === 'practice' ? 'catalog' : name)) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const title = { home: 'Подготовка к зачёту', learn: 'Подготовка с нуля', syllabus: 'Программа зачёта', practice: 'Тренировка', catalog: 'Карточки для тренировки', connections: 'Карта связей', ticket: 'Пробный билет', method: 'Метод и источники' };
  document.title = `Общая тактика – ${title[name]}`;
  if (name === 'home') renderHome();
  else if (name === 'learn') renderLearn(params);
  else if (name === 'syllabus') renderSyllabus(params);
  else if (name === 'catalog') renderCatalog(params);
  else if (name === 'connections') renderConnections(params);
  else if (name === 'practice') renderPractice(params);
  else if (name === 'ticket') renderTicket();
  else renderMethod();
  if (!initial) focusHeading();
}

window.addEventListener('hashchange', () => renderRoute());
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault();
  document.querySelector('#content').focus();
});
renderRoute(true);
