// Интерактивные векторные SVG-схемы для всех 10 графических вопросов (№ 8–11, 14–16, 18, 29–30).
// Режимы: «Обзор» (подписи открыты), «Скрыть подписи» (проверка памяти с нумерацией), «Чистый лист» (управляется в app.js).

function esc(str) {
  return String(str).replace(/[&<>"']/g, ch => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
  ));
}

function gridDefs(id) {
  return `<defs>
    <pattern id="topo-${id}" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="var(--grid-line)" stroke-width="0.7"/>
    </pattern>
    <marker id="arr-red-${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--tactical-red)"/>
    </marker>
    <marker id="arr-ink-${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--ink-muted)"/>
    </marker>
  </defs>`;
}

// Хелпер для интерактивной подписи/блока со скрытием в режиме проверки памяти
function nodeBox({ x, y, w, h, id, num, lines, masked, revealed, active, dashed = false, stack = 0, tone = 'ink', fontSize = 12 }) {
  const isHidden = masked && !revealed;
  const stroke = tone === 'red' ? 'var(--tactical-red)' : tone === 'accent' ? 'var(--accent)' : 'var(--diagram-stroke)';
  const fill = active ? 'var(--accent-soft)' : 'var(--surface)';
  const dashAttr = dashed ? ' stroke-dasharray="5 3"' : '';
  let backRects = '';
  for (let i = stack; i >= 1; i--) {
    const off = i * 5;
    backRects += `<rect x="${x + off}" y="${y + off}" width="${w}" height="${h}" rx="3" fill="var(--surface)" stroke="${stroke}" stroke-width="1.2"${dashAttr}/>`;
  }
  const cx = x + w / 2;
  const cy = y + h / 2;
  let content = '';
  if (isHidden) {
    content = `<circle cx="${cx}" cy="${cy}" r="13" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>
      <text x="${cx}" y="${cy + 4.5}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--accent)" class="svg-num">${num}</text>`;
  } else {
    const lh = fontSize + 3;
    const startY = cy - ((lines.length - 1) * lh) / 2 + fontSize * 0.34;
    content = lines.map((line, i) => (
      `<text x="${cx}" y="${startY + i * lh}" text-anchor="middle" font-size="${fontSize}" font-weight="${i === 0 ? 600 : 400}" fill="var(--ink)">${esc(line)}</text>`
    )).join('');
  }
  const cls = `svg-node${active ? ' is-active' : ''}${isHidden ? ' is-masked' : ''}`;
  const aria = isHidden ? `Скрытый элемент ${num}, нажмите для открытия` : lines.join(' ');
  return `<g class="${cls}" data-node-id="${id}" role="button" tabindex="0" aria-label="${esc(aria)}">
    ${backRects}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="${active ? 'var(--accent)' : stroke}" stroke-width="${active ? 2.2 : 1.5}"${dashAttr}/>
    ${content}
  </g>`;
}

// Компактная плашка подписи (на тактических схемах Q14, Q15, Q16, Q18, Q29, Q30)
function tagChip({ x, y, w = 88, h = 24, id, num, text, masked, revealed, active, tone = 'ink' }) {
  const isHidden = masked && !revealed;
  const color = tone === 'red' ? 'var(--tactical-red)' : tone === 'blue' ? 'var(--tactical-blue)' : 'var(--ink)';
  const cls = `svg-node${active ? ' is-active' : ''}${isHidden ? ' is-masked' : ''}`;
  const aria = isHidden ? `Скрытая подпись ${num}` : text;
  if (isHidden) {
    return `<g class="${cls}" data-node-id="${id}" role="button" tabindex="0" aria-label="${esc(aria)}">
      <circle cx="${x}" cy="${y}" r="12" fill="var(--surface)" stroke="var(--accent)" stroke-width="1.8"/>
      <text x="${x}" y="${y + 4.5}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--accent)" class="svg-num">${num}</text>
    </g>`;
  }
  return `<g class="${cls}" data-node-id="${id}" role="button" tabindex="0" aria-label="${esc(aria)}">
    <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="var(--surface)" fill-opacity="0.94" stroke="${active ? 'var(--accent)' : 'var(--border-strong)'}" stroke-width="${active ? 1.8 : 1}"/>
    <text x="${x}" y="${y + 4}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${color}">${esc(text)}</text>
  </g>`;
}

// Вспомогательные тактические символы
function trenchArc(d, teeth = 8, color = 'var(--tactical-red)', side = -1) {
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/>` +
    teeth;
}

function drawBmp(x, y, s = 1, dashed = false, color = 'var(--tactical-red)', angle = 0) {
  const d = dashed ? ' stroke-dasharray="4 3"' : '';
  return `<g transform="translate(${x},${y}) rotate(${angle}) scale(${s})">
    <polygon points="-9,14 -9,-4 0,-15 9,-4 9,14" fill="var(--surface)" stroke="${color}" stroke-width="1.9"${d}/>
  </g>`;
}

function drawTank(x, y, s = 1, dashed = false, color = 'var(--tactical-red)', angle = 0) {
  const d = dashed ? ' stroke-dasharray="4 3"' : '';
  return `<g transform="translate(${x},${y}) rotate(${angle}) scale(${s})">
    <polygon points="0,-16 9,0 0,16 -9,0" fill="var(--surface)" stroke="${color}" stroke-width="1.9"${d}/>
  </g>`;
}

function drawKnp(x, y, bars = 1, label = '') {
  let b = '';
  for (let i = 0; i < bars; i++) {
    const yy = -19 - i * 5;
    b += `<line x1="-6" y1="${yy}" x2="6" y2="${yy}" stroke="var(--tactical-red)" stroke-width="1.8"/>`;
  }
  return `<g transform="translate(${x},${y})">
    <polygon points="-11,8 0,-11 11,8" fill="var(--surface)" stroke="var(--tactical-red)" stroke-width="1.8"/>
    <line x1="0" y1="-11" x2="0" y2="${-20 - bars * 5}" stroke="var(--tactical-red)" stroke-width="1.8"/>
    ${b}
    ${label ? `<text x="14" y="5" font-size="10.5" font-weight="600" fill="var(--ink)">${esc(label)}</text>` : ''}
  </g>`;
}

export const DIAGRAMS = {
  q8: {
    title: 'Схема организации мотострелкового батальона (ВС РФ)',
    subtitle: 'По пособию ТПУ 2016, с. 28–30. Нажмите на любой блок для пояснения или переключите вариант БМП/БТР.',
    variants: [
      { id: 'bmp', label: 'МСБ на БМП (508 чел.)' },
      { id: 'btr', label: 'МСБ на БТР (563 чел.)' },
    ],
    defaultVariant: 'btr',
    order: ['cmd', 'upr', 'shtab', 'msr', 'minbat', 'vsv', 'gv', 'vob', 'mpb', 'ptv'],
    nodes: {
      cmd: { label: 'Командир батальона', detail: 'Единоначальник, руководит штабом, ротами и отдельными взводами мсб.' },
      upr: { label: 'Управление', detail: 'Заместители командира: ЗКПВР, ЗКВ (по вооружению), ЗКТ (по тылу).' },
      shtab: { label: 'Штаб (во главе с НШ)', detail: 'Планирование боя, разведка, связь, организация СУВ и учёт.' },
      msr: { label: '3 мотострелковые роты', detail: 'В каждой: отделение управления + 3 мсв (по 3 мсо по 9 чел.). На БМП – 112 чел., 11 БМП. На БТР – 121 чел., 12 БТР, добавляется ГПУЛВ (3 ПТРК «Метис», 2 ПКМ).' },
      minbat: { label: 'Миномётная батарея', detail: '85 чел., 13 ГАЗ-66: взвод управления (отд. разведки и связи) + 2 взвода 120-мм (по 4) + 1 взвод 82-мм «Василёк» (3).' },
      vsv: { label: 'Взвод связи', detail: 'Обеспечивает радио- и проводную связь КНП батальона со штабом полка/бригады и ротами.' },
      gv: { label: 'Гранатомётный взвод', detail: '6 автоматических гранатомётов АГС-17 «Пламя».' },
      vob: { label: 'Взвод обеспечения', detail: 'ТО и ремонт ВВТ, подвоз боеприпасов/ГСМ (10 Урал-4320), питание (3 полевые кухни ПАК-200). Всего 30 авто в мсб.' },
      mpb: { label: 'Медицинский пункт (МПБ)', detail: 'Оказание первой врачебной помощи больным и раненым, подготовка к эвакуации.' },
      ptv: { label: 'Противотанковый взвод', detail: 'ТОЛЬКО в мсб на БТР! 3 отделения: 2 отд. ПТРК «Фагот» (по 2 = 4 шт.) + гранатомётное отд. (2 СПГ-9).' },
    },
    renderSvg({ variant, masked, revealed, activeId }) {
      const isBtr = variant === 'btr';
      const ids = isBtr ? this.order : this.order.filter(k => k !== 'ptv');
      const numOf = id => ids.indexOf(id) + 1;
      const lines = {
        msr: isBtr ? ['3 мср (×3 мсв', '+ ГПУЛВ)'] : ['3 мср', '(×3 мсв ×3 мсо)'],
      };
      return `<svg viewBox="0 0 760 390" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q8')}
        <rect width="760" height="390" fill="url(#topo-q8)"/>
        <g stroke="var(--diagram-stroke)" stroke-width="1.5" fill="none">
          <line x1="255" y1="52" x2="310" y2="52"/>
          <line x1="450" y1="52" x2="505" y2="52"/>
          <line x1="380" y1="80" x2="380" y2="225"/>
          <path d="M 195 140 L 195 118 L 565 118 L 565 140"/>
          <path d="M 90 250 L 90 225 L 670 225 L 670 250"/>
          <line x1="250" y1="225" x2="250" y2="250"/>
          <line x1="510" y1="225" x2="510" y2="250"/>
          ${isBtr ? '<line x1="380" y1="225" x2="380" y2="312" stroke-dasharray="5 3"/>' : ''}
        </g>
        <text x="394" y="106" font-size="11" fill="var(--ink-muted)">Роты</text>
        <text x="394" y="213" font-size="11" fill="var(--ink-muted)">Взводы</text>
        ${nodeBox({ x: 310, y: 26, w: 140, h: 54, id: 'cmd', num: numOf('cmd'), lines: ['Командир', 'батальона'], masked, revealed: revealed.has('cmd'), active: activeId === 'cmd' })}
        ${nodeBox({ x: 115, y: 28, w: 140, h: 50, id: 'upr', num: numOf('upr'), lines: ['Управление', '(ЗКПВР, ЗКВ, ЗКТ)'], masked, revealed: revealed.has('upr'), active: activeId === 'upr', fontSize: 11 })}
        ${nodeBox({ x: 505, y: 28, w: 140, h: 50, id: 'shtab', num: numOf('shtab'), lines: ['Штаб', '(во главе с НШ)'], masked, revealed: revealed.has('shtab'), active: activeId === 'shtab', fontSize: 11 })}
        ${nodeBox({ x: 115, y: 140, w: 155, h: 54, id: 'msr', num: numOf('msr'), lines: lines.msr, masked, revealed: revealed.has('msr'), active: activeId === 'msr', stack: 2, tone: 'red' })}
        ${nodeBox({ x: 488, y: 140, w: 155, h: 54, id: 'minbat', num: numOf('minbat'), lines: ['Миномётная батарея', '8×120 + 3×82 мм'], masked, revealed: revealed.has('minbat'), active: activeId === 'minbat', fontSize: 11 })}
        ${nodeBox({ x: 25, y: 250, w: 130, h: 50, id: 'vsv', num: numOf('vsv'), lines: ['Взвод связи'], masked, revealed: revealed.has('vsv'), active: activeId === 'vsv' })}
        ${nodeBox({ x: 185, y: 250, w: 130, h: 50, id: 'gv', num: numOf('gv'), lines: ['Гранатомётный', '(6 АГС-17)'], masked, revealed: revealed.has('gv'), active: activeId === 'gv', fontSize: 11 })}
        ${nodeBox({ x: 445, y: 250, w: 130, h: 50, id: 'vob', num: numOf('vob'), lines: ['Обеспечения', '(10 Урал, 3 ПАК)'], masked, revealed: revealed.has('vob'), active: activeId === 'vob', fontSize: 11 })}
        ${nodeBox({ x: 605, y: 250, w: 130, h: 50, id: 'mpb', num: numOf('mpb'), lines: ['МПБ', '(мед. пункт)'], masked, revealed: revealed.has('mpb'), active: activeId === 'mpb', fontSize: 11 })}
        ${isBtr
          ? nodeBox({ x: 295, y: 312, w: 170, h: 54, id: 'ptv', num: numOf('ptv'), lines: ['Противотанковый', '4 ПТРК + 2 СПГ-9'], masked, revealed: revealed.has('ptv'), active: activeId === 'ptv', dashed: true, tone: 'red', fontSize: 11 }) +
            `<text x="485" y="344" font-size="11.5" font-weight="600" fill="var(--tactical-red)">только мсб на БТР</text>`
          : `<text x="380" y="344" text-anchor="middle" font-size="11.5" fill="var(--ink-muted)">В мсб на БМП отдельного ПТВ и ГПУЛВ нет (переключите на БТР, чтобы увидеть их)</text>`
        }
      </svg>`;
    },
  },

  q9: {
    title: 'Схема организации танкового батальона (ВС РФ)',
    subtitle: 'По пособию ТПУ 2016, с. 49–50. Переключите штат МСП (40 танков) и ТП (31 танк).',
    variants: [
      { id: 'msp', label: 'ТБ МСП (40 танков)' },
      { id: 'tp', label: 'ТБ ТП (31 танк)' },
    ],
    defaultVariant: 'msp',
    order: ['cmd', 'upr', 'shtab', 'tr', 'tr_upr', 'tv', 'vsv', 'vob', 'oto', 'mpb'],
    nodes: {
      cmd: { label: 'Командир тб', detail: 'Имеет командирский танк (именно он даёт «+1» к сумме 3×13 = 39 → 40 или 3×10 = 30 → 31).' },
      upr: { label: 'Управление', detail: 'Заместители командира танкового батальона.' },
      shtab: { label: 'Штаб', detail: 'Штаб батальона (во главе с НШ) – планирование, разведка, связь и СУВ.' },
      tr: { label: '3 танковые роты', detail: 'В ТБ МСП – 13 танков в роте (231 чел. в тб); в ТБ ТП – 10 танков в роте (144 чел. в тб).' },
      tr_upr: { label: 'Управление тр (1 танк)', detail: 'Танк командира роты (обозначен одним ромбом на схеме с. 49).' },
      tv: { label: '3 танковых взвода', detail: 'По 4 танка Т-72БМ во взводе (ТБ МСП) или по 3 танка во взводе (ТБ ТП).' },
      vsv: { label: 'Взвод связи', detail: 'На схеме с. 49 показаны 1 танк, БМП-1К и БМП.' },
      vob: { label: 'Взвод обеспечения', detail: 'Подвоз боеприпасов, ГСМ, продовольствия, ремонт и эвакуация.' },
      oto: { label: 'ОТО', detail: 'Отделение технического обслуживания – отдельный элемент на схеме с. 49.' },
      mpb: { label: 'МПБ', detail: 'Медицинский пункт батальона.' },
    },
    renderSvg({ variant, masked, revealed, activeId }) {
      const isMsp = variant === 'msp';
      const perTv = isMsp ? 4 : 3;
      const total = isMsp ? 40 : 31;
      const numOf = id => this.order.indexOf(id) + 1;
      let tvDiamonds = '';
      for (let i = 0; i < perTv; i++) {
        tvDiamonds += drawTank(218 + i * 18, 344 + i * 4, 0.72, false, 'var(--tactical-red)');
      }
      return `<svg viewBox="0 0 760 390" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q9')}
        <rect width="760" height="390" fill="url(#topo-q9)"/>
        <g stroke="var(--diagram-stroke)" stroke-width="1.5" fill="none">
          <line x1="255" y1="52" x2="310" y2="52"/>
          <line x1="450" y1="52" x2="505" y2="52"/>
          <line x1="380" y1="80" x2="380" y2="112"/>
          <path d="M 165 138 L 165 112 L 665 112 L 665 138"/>
          <line x1="345" y1="112" x2="345" y2="138"/>
          <line x1="468" y1="112" x2="468" y2="138"/>
          <line x1="572" y1="112" x2="572" y2="232"/>
          <line x1="165" y1="194" x2="165" y2="232"/>
          <path d="M 88 260 L 88 232 L 245 232 L 245 260"/>
          <line x1="88" y1="310" x2="88" y2="332"/>
          <line x1="245" y1="310" x2="245" y2="328"/>
        </g>
        <text x="580" y="348" font-size="12" font-weight="600" fill="var(--ink)">Итого: ${total} танков Т-72БМ</text>
        <text x="580" y="366" font-size="11" fill="var(--ink-muted)">${isMsp ? '3×(1 + 3×4) + 1 = 40 (231 чел.)' : '3×(1 + 3×3) + 1 = 31 (144 чел.)'}</text>
        ${nodeBox({ x: 310, y: 26, w: 140, h: 54, id: 'cmd', num: numOf('cmd'), lines: ['Командир тб', '(+1 танк)'], masked, revealed: revealed.has('cmd'), active: activeId === 'cmd' })}
        ${nodeBox({ x: 115, y: 28, w: 140, h: 50, id: 'upr', num: numOf('upr'), lines: ['Управление'], masked, revealed: revealed.has('upr'), active: activeId === 'upr' })}
        ${nodeBox({ x: 505, y: 28, w: 140, h: 50, id: 'shtab', num: numOf('shtab'), lines: ['Штаб'], masked, revealed: revealed.has('shtab'), active: activeId === 'shtab' })}
        ${nodeBox({ x: 98, y: 138, w: 134, h: 52, id: 'tr', num: numOf('tr'), lines: ['3 танковые роты', isMsp ? '(по 13 танков)' : '(по 10 танков)'], masked, revealed: revealed.has('tr'), active: activeId === 'tr', stack: 2, tone: 'red', fontSize: 11 })}
        ${nodeBox({ x: 288, y: 138, w: 114, h: 50, id: 'vsv', num: numOf('vsv'), lines: ['Взвод связи', '(1 танк, 2 БМП)'], masked, revealed: revealed.has('vsv'), active: activeId === 'vsv', fontSize: 10.5 })}
        ${nodeBox({ x: 416, y: 138, w: 106, h: 50, id: 'vob', num: numOf('vob'), lines: ['Взвод', 'обеспечения'], masked, revealed: revealed.has('vob'), active: activeId === 'vob', fontSize: 11 })}
        ${nodeBox({ x: 524, y: 232, w: 96, h: 48, id: 'oto', num: numOf('oto'), lines: ['ОТО'], masked, revealed: revealed.has('oto'), active: activeId === 'oto' })}
        ${nodeBox({ x: 620, y: 138, w: 94, h: 50, id: 'mpb', num: numOf('mpb'), lines: ['МПБ'], masked, revealed: revealed.has('mpb'), active: activeId === 'mpb' })}
        ${nodeBox({ x: 26, y: 260, w: 124, h: 50, id: 'tr_upr', num: numOf('tr_upr'), lines: ['Управление тр', '(1 танк)'], masked, revealed: revealed.has('tr_upr'), active: activeId === 'tr_upr', fontSize: 11 })}
        ${nodeBox({ x: 180, y: 260, w: 130, h: 50, id: 'tv', num: numOf('tv'), lines: ['3 тв', `(по ${perTv} танка)`], masked, revealed: revealed.has('tv'), active: activeId === 'tv', stack: 2, tone: 'red', fontSize: 11 })}
        ${drawTank(88, 348, 0.85, false, 'var(--tactical-red)')}
        ${tvDiamonds}
      </svg>`;
    },
  },

  q10: {
    title: 'Организация мотопехотного батальона армии США',
    subtitle: 'По схеме с. 56 и БЧС с. 57. Обратите внимание: 4 МПР (не 3!).',
    variants: [],
    defaultVariant: 'default',
    order: ['cmd', 'hq', 'mpr', 'mpv', 'mpo', 'at', 'atv', 'tow'],
    nodes: {
      cmd: { label: 'КОМАНДИР', detail: 'Мотопехотный батальон армии США (входит в состав бригады). Всего 896 чел., 54 M2 Bradley.' },
      hq: { label: 'Штабная рота (7 эл.)', detail: 'Управление роты, разведвзвод, взвод связи, обеспечения, медицинский, ремонтный и миномётный взвод (2 секции по 3 × 106,7-мм СМ = 6).' },
      mpr: { label: '4 мотопехотные роты', detail: 'По схеме на с. 56 – стопка из 4 прямоугольников! 4 × 3 × 3 = 36 мпо → сходится с 36 ПТРК Dragon в БЧС!' },
      mpv: { label: '3 мотопехотных взвода', detail: 'В каждом: секция управления + 3 мотопехотных отделения (МПО).' },
      mpo: { label: '3 МПО (по 10 чел.)', detail: 'На отделение: 1 БМП M2 Bradley, 1 ПУ ПТУР Dragon, 1 пулемёт M-60 (7,62 мм), 1 66-мм гранатомёт.' },
      at: { label: 'Противотанковая рота', detail: 'Отдельная рота в составе батальона: управление роты + 3 противотанковых взвода.' },
      atv: { label: '3 противотанковых взвода', detail: 'В каждом: секция управления + 4 ПТУР TOW.' },
      tow: { label: '12 ПТУР TOW', detail: '3 взвода × 4 расчёта = 12 ПТРК TOW (плюс ПУ TOW на БМП M2).' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      const hqList = ['Управление роты', 'Разведыват. взвод', 'Взвод связи', 'Взвод обеспечения', 'Медицинский взвод', 'Ремонтный взвод', 'Миномётный (2×3 СМ)'];
      return `<svg viewBox="0 0 760 430" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q10')}
        <rect width="760" height="430" fill="url(#topo-q10)"/>
        <g stroke="var(--diagram-stroke)" stroke-width="1.5" fill="none">
          <line x1="380" y1="68" x2="380" y2="112"/>
          <path d="M 122 112 L 122 92 L 620 92 L 620 112"/>
          <line x1="122" y1="160" x2="122" y2="395"/>
          <line x1="380" y1="168" x2="380" y2="215"/>
          <line x1="380" y1="268" x2="380" y2="314"/>
          <line x1="620" y1="164" x2="620" y2="215"/>
          <line x1="620" y1="268" x2="620" y2="314"/>
        </g>
        ${hqList.map((txt, i) => `
          <line x1="122" y1="${190 + i * 32}" x2="138" y2="${190 + i * 32}" stroke="var(--diagram-stroke)" stroke-width="1.2"/>
          <rect x="138" y="${177 + i * 32}" width="144" height="25" rx="2" fill="var(--surface)" stroke="var(--diagram-stroke)" stroke-width="1.1"/>
          <text x="210" y="${193 + i * 32}" text-anchor="middle" font-size="10.2" fill="var(--ink)">${esc(masked && !revealed.has('hq') ? '• • •' : txt)}</text>
        `).join('')}
        ${nodeBox({ x: 300, y: 20, w: 160, h: 48, id: 'cmd', num: numOf('cmd'), lines: ['КОМАНДИР', '(896 чел., 54 M2)'], masked, revealed: revealed.has('cmd'), active: activeId === 'cmd', fontSize: 11.5 })}
        ${nodeBox({ x: 46, y: 112, w: 152, h: 48, id: 'hq', num: numOf('hq'), lines: ['Штабная рота', '(7 подразделений)'], masked, revealed: revealed.has('hq'), active: activeId === 'hq', fontSize: 11 })}
        ${nodeBox({ x: 302, y: 112, w: 156, h: 48, id: 'mpr', num: numOf('mpr'), lines: ['4 МПР', '(стопка из 4)'], masked, revealed: revealed.has('mpr'), active: activeId === 'mpr', stack: 3, tone: 'red', fontSize: 11.5 })}
        ${nodeBox({ x: 308, y: 215, w: 144, h: 48, id: 'mpv', num: numOf('mpv'), lines: ['3 МПВ', '(+ упр. роты)'], masked, revealed: revealed.has('mpv'), active: activeId === 'mpv', stack: 2, tone: 'red', fontSize: 11 })}
        ${nodeBox({ x: 308, y: 314, w: 144, h: 52, id: 'mpo', num: numOf('mpo'), lines: ['3 МПО', '10 чел., M2, Dragon'], masked, revealed: revealed.has('mpo'), active: activeId === 'mpo', stack: 2, tone: 'red', fontSize: 10.5 })}
        ${nodeBox({ x: 540, y: 112, w: 160, h: 48, id: 'at', num: numOf('at'), lines: ['Противотанковая', 'рота (ПТР)'], masked, revealed: revealed.has('at'), active: activeId === 'at', fontSize: 11 })}
        ${nodeBox({ x: 548, y: 215, w: 144, h: 48, id: 'atv', num: numOf('atv'), lines: ['3 ПТВ', '(+ упр. роты)'], masked, revealed: revealed.has('atv'), active: activeId === 'atv', stack: 2, fontSize: 11 })}
        ${nodeBox({ x: 548, y: 314, w: 144, h: 52, id: 'tow', num: numOf('tow'), lines: ['4 ПТУР TOW', '(всего 12 в ПТР)'], masked, revealed: revealed.has('tow'), active: activeId === 'tow', stack: 3, fontSize: 11 })}
        <text x="530" y="404" text-anchor="middle" font-size="11" fill="var(--ink-muted)">БЧС (с. 57): 896 чел. | 54 M2 Bradley | 6 БРМ M3 | 6 × 106,7-мм СМ | 12 TOW | 36 Dragon | 23 M113</text>
      </svg>`;
    },
  },

  q11: {
    title: 'Организация мотопехотного батальона армии ФРГ',
    subtitle: 'По схемам с. 68 и с. 65 (БЧС с. 67). Обратите внимание: 4 МПР × 4 МПВ = 53 БМП Marder.',
    variants: [],
    defaultVariant: 'default',
    order: ['cmd', 'shtab', 'hq', 'mpr', 'mpv', 'mor', 'morp'],
    nodes: {
      cmd: { label: 'Командир мпб ФРГ', detail: '1002 чел., 53 БМП Marder (включая 1 командирскую), 15 БТР M113, 16 ПТРК Milan.' },
      shtab: { label: 'Штаб', detail: 'Находится при командире батальона.' },
      hq: { label: 'Штабная рота и снабжения', detail: 'Как в тб ФРГ (с. 65): 3 взвода (рекогнесцировочный, снабжения, ремонта) и 4 отделения (управления, колёсных и гусеничных машин, связи, медицинское).' },
      mpr: { label: '4 мотопехотные роты', detail: '4 стопки на схеме с. 68! В каждой роте 13 БМП Marder (4×13 + 1 = 53 БМП).' },
      mpv: { label: '4 МПВ в роте', detail: 'По 3 БМП Marder в каждом взводе + 1 машина управления роты = 13 БМП. На Marder: 20-мм Mk20, 7,62 MG3A1, десант 7 чел.' },
      mor: { label: 'Миномётная рота', detail: 'Отдельная рота батальона (в отличие от США, где минвзвод в штабной роте).' },
      morp: { label: '2 огневых взвода', detail: 'Всего 10 × 120-мм самоходных миномётов.' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      const platoons = ['Взвод: рекогнесцир.', 'Взвод: снабжения', 'Взвод: ремонта'];
      const squads = ['Отд.: управления', 'Отд.: кол. и гус. машин', 'Отд.: связи', 'Отд.: медицинское'];
      return `<svg viewBox="0 0 760 400" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q11')}
        <rect width="760" height="400" fill="url(#topo-q11)"/>
        <g stroke="var(--diagram-stroke)" stroke-width="1.5" fill="none">
          <line x1="286" y1="48" x2="332" y2="48"/>
          <line x1="406" y1="74" x2="406" y2="118"/>
          <path d="M 145 118 L 145 96 L 620 96 L 620 118"/>
          <line x1="145" y1="168" x2="145" y2="334"/>
          <line x1="406" y1="176" x2="406" y2="232"/>
          <line x1="620" y1="170" x2="620" y2="232"/>
        </g>
        ${platoons.map((t, i) => `
          <line x1="145" y1="${205 + i * 36}" x2="128" y2="${205 + i * 36}" stroke="var(--diagram-stroke)" stroke-width="1.1"/>
          <rect x="16" y="${192 + i * 36}" width="112" height="26" rx="2" fill="var(--surface)" stroke="var(--diagram-stroke)" stroke-width="1"/>
          <text x="72" y="${209 + i * 36}" text-anchor="middle" font-size="9.5" fill="var(--ink)">${esc(masked && !revealed.has('hq') ? '• •' : t)}</text>
        `).join('')}
        ${squads.map((t, i) => `
          <line x1="145" y1="${205 + i * 36}" x2="162" y2="${205 + i * 36}" stroke="var(--diagram-stroke)" stroke-width="1.1"/>
          <rect x="162" y="${192 + i * 36}" width="126" height="26" rx="2" fill="var(--surface)" stroke="var(--diagram-stroke)" stroke-width="1"/>
          <text x="225" y="${209 + i * 36}" text-anchor="middle" font-size="9.5" fill="var(--ink)">${esc(masked && !revealed.has('hq') ? '• •' : t)}</text>
        `).join('')}
        ${nodeBox({ x: 184, y: 24, w: 102, h: 48, id: 'shtab', num: numOf('shtab'), lines: ['Штаб'], masked, revealed: revealed.has('shtab'), active: activeId === 'shtab' })}
        ${nodeBox({ x: 332, y: 24, w: 148, h: 50, id: 'cmd', num: numOf('cmd'), lines: ['Командир', '(1002 чел.)'], masked, revealed: revealed.has('cmd'), active: activeId === 'cmd' })}
        ${nodeBox({ x: 64, y: 118, w: 162, h: 50, id: 'hq', num: numOf('hq'), lines: ['Штабная рота', 'и снабжения'], masked, revealed: revealed.has('hq'), active: activeId === 'hq', fontSize: 11 })}
        ${nodeBox({ x: 326, y: 118, w: 158, h: 50, id: 'mpr', num: numOf('mpr'), lines: ['4 МПР', '(по 13 Marder)'], masked, revealed: revealed.has('mpr'), active: activeId === 'mpr', stack: 3, tone: 'red', fontSize: 11.5 })}
        ${nodeBox({ x: 332, y: 232, w: 146, h: 52, id: 'mpv', num: numOf('mpv'), lines: ['4 МПВ', '(по 3 БМП Marder)'], masked, revealed: revealed.has('mpv'), active: activeId === 'mpv', stack: 3, tone: 'red', fontSize: 11 })}
        ${nodeBox({ x: 544, y: 118, w: 152, h: 50, id: 'mor', num: numOf('mor'), lines: ['Миномётная', 'рота'], masked, revealed: revealed.has('mor'), active: activeId === 'mor', fontSize: 11 })}
        ${nodeBox({ x: 546, y: 232, w: 148, h: 52, id: 'morp', num: numOf('morp'), lines: ['2 огневых взвода', '(10 × 120-мм СМ)'], masked, revealed: revealed.has('morp'), active: activeId === 'morp', stack: 1, fontSize: 11 })}
        <text x="515" y="362" text-anchor="middle" font-size="11" fill="var(--ink-muted)">БЧС (с. 67): 1002 чел. | 53 БМП Marder | 15 M113 | 10 × 120-мм СМ | 16 ПТРК Milan</text>
      </svg>`;
    },
  },

  q14: {
    title: 'Боевой порядок мсо в обороне (Рис. 1)',
    subtitle: 'По пособию ТПУ 2016, с. 87. Фронт до 100 м, интервал до 8 м, БМП до 50 м позади.',
    variants: [],
    defaultVariant: 'default',
    order: ['front', 'gap', 's1', 'p', 'k', 'g', 'bmp_main', 'bmp_alt'],
    nodes: {
      front: { label: 'Фронт: до 100 м', detail: 'Мотострелковое отделение обороняет позицию до 100 м по фронту.' },
      gap: { label: 'Интервал: до 8 м', detail: 'Одиночные/парные окопы на расстоянии до 8 м друг от друга.' },
      s1: { label: 'С / СС (стрелки)', detail: 'Стрелок и старший стрелок ведут огонь в назначенных основных и доп. секторах.' },
      p: { label: 'П (пулемётчик)', detail: 'Размещается для флангового и перекрёстного огня перед передним краем и в промежутках.' },
      k: { label: 'К (командир мсо)', detail: 'Занимает место с наилучшим обзором для управления огнём и отделением.' },
      g: { label: 'СГ / ПГ (гранатомёт)', detail: 'Сектор на танкоопасном направлении.' },
      bmp_main: { label: 'БМП (основная, до 50 м)', detail: 'В центре, на фланге или позади отделения до 50 м. Без десанта: засада, кочующее средство или БнГ.' },
      bmp_alt: { label: 'Запасной окоп БМП', detail: 'Обязательно оборудуется запасная позиция + ходы сообщения к соседям и в тыл.' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      const troops = [
        { x: 96, y: 120, code: 'С', id: 's1' },
        { x: 184, y: 120, code: 'СС', id: 's1' },
        { x: 274, y: 120, code: 'П', id: 'p' },
        { x: 368, y: 112, code: 'К', id: 'k' },
        { x: 462, y: 120, code: 'СГ', id: 'g' },
        { x: 554, y: 132, code: 'ПГ', id: 'g' },
        { x: 646, y: 120, code: 'С', id: 's1' },
      ];
      let teeth = '';
      for (let tx = 65; tx <= 685; tx += 22) {
        teeth += `<line x1="${tx}" y1="78" x2="${tx}" y2="66" stroke="var(--tactical-red)" stroke-width="1.6"/>`;
      }
      return `<svg viewBox="0 0 760 350" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q14')}
        <rect width="760" height="350" fill="url(#topo-q14)"/>
        <text x="380" y="32" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--tactical-blue)">↑ Направление на противника ↑</text>
        <path d="M 55 78 Q 220 72 380 78 T 700 78" fill="none" stroke="var(--tactical-red)" stroke-width="2.5"/>
        ${teeth}
        ${troops.map(t => {
          const isMask = masked && !revealed.has(t.id);
          return `<g class="svg-node${activeId === t.id ? ' is-active' : ''}" data-node-id="${t.id}" role="button" tabindex="0" aria-label="${esc(t.code)}">
            <circle cx="${t.x}" cy="${t.y}" r="22" fill="var(--surface)" stroke="${activeId === t.id ? 'var(--accent)' : 'var(--tactical-red)'}" stroke-width="${activeId === t.id ? 2.4 : 1.8}"/>
            <text x="${t.x}" y="${t.y + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="${isMask ? 'var(--accent)' : 'var(--ink)'}">${isMask ? '?' : esc(t.code)}</text>
          </g>`;
        }).join('')}
        <!-- Ходы сообщения -->
        <path d="M 55 184 L 370 184 L 370 218 M 370 184 L 700 184" fill="none" stroke="var(--diagram-stroke)" stroke-width="1.3" stroke-dasharray="6 4"/>
        <text x="58" y="178" font-size="9.5" fill="var(--ink-muted)">← ход к левому соседу</text>
        <text x="645" y="178" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">к правому соседу →</text>
        <!-- Основной и запасной окоп БМП -->
        <path d="M 342 214 Q 370 198 398 214" fill="none" stroke="var(--tactical-red)" stroke-width="1.8"/>
        ${drawBmp(370, 232, 1.35, false)}
        ${drawBmp(175, 250, 1.25, true)}
        <!-- Размерные линии -->
        <g stroke="var(--ink-muted)" stroke-width="1.2">
          <line x1="96" y1="298" x2="646" y2="298" marker-start="url(#arr-ink-q14)" marker-end="url(#arr-ink-q14)"/>
          <line x1="96" y1="146" x2="96" y2="306"/>
          <line x1="646" y1="146" x2="646" y2="306"/>
          <line x1="118" y1="150" x2="162" y2="150"/>
          <line x1="690" y1="80" x2="690" y2="232" marker-start="url(#arr-ink-q14)" marker-end="url(#arr-ink-q14)"/>
        </g>
        ${tagChip({ x: 370, y: 298, w: 94, id: 'front', num: numOf('front'), text: 'до 100 м', masked, revealed: revealed.has('front'), active: activeId === 'front' })}
        ${tagChip({ x: 140, y: 150, w: 62, id: 'gap', num: numOf('gap'), text: 'до 8 м', masked, revealed: revealed.has('gap'), active: activeId === 'gap' })}
        ${tagChip({ x: 690, y: 196, w: 72, id: 'bmp_main', num: numOf('bmp_main'), text: 'до 50 м', masked, revealed: revealed.has('bmp_main'), active: activeId === 'bmp_main' })}
        ${tagChip({ x: 175, y: 280, w: 120, id: 'bmp_alt', num: numOf('bmp_alt'), text: 'Запасной окоп БМП', masked, revealed: revealed.has('bmp_alt'), active: activeId === 'bmp_alt' })}
        ${tagChip({ x: 465, y: 236, w: 142, id: 'bmp_main', num: numOf('bmp_main'), text: 'Основная позиция БМП', masked, revealed: revealed.has('bmp_main'), active: activeId === 'bmp_main' })}
      </svg>`;
    },
  },

  q15: {
    title: 'Боевой порядок мсв в обороне (Рис. 2)',
    subtitle: 'Опорный пункт до 500 × 400 м (на Рис. 2 – вариант 400 × 300 м).',
    variants: [],
    defaultVariant: 'default',
    order: ['size', 'mso3', 'mso2', 'mso1', 'knp', 'gap_n', 'bmp_gap'],
    nodes: {
      size: { label: 'ОП мсв: до 500 × 400 м', detail: 'По тексту с. 88 до 500 м по фронту и до 400 м в глубину (на Рис. 2 подписано 400 × 300 м).' },
      mso3: { label: '3 мсо (1-я траншея)', detail: 'Фланговая позиция отделения до 100 м, БМП с основной и запасной позицией.' },
      mso2: { label: '2 мсо (1-я траншея)', detail: 'Может усиливаться приданным танком или ПТ-отделением.' },
      mso1: { label: '1 мсо (2-я линия, 100–200 м)', detail: 'Вариант эшелонирования на опасном направлении (или уступом на 50–70 м при угрозе флангу).' },
      knp: { label: 'КНП командира взвода', detail: 'Треугольник с одной поперечной чертой. Обеспечивает обзор и круговое управление.' },
      gap_n: { label: 'Промежуток: до 300 м', detail: 'Расстояние до опорного пункта соседнего взвода перекрывается перекрёстным огнём.' },
      bmp_gap: { label: 'Интервал машин: до 200 м', detail: 'БМП (БТР) и танки располагаются по фронту и в глубину с интервалом до 200 м.' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      return `<svg viewBox="0 0 760 360" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q15')}
        <rect width="760" height="360" fill="url(#topo-q15)"/>
        <!-- Контур опорного пункта -->
        <ellipse cx="345" cy="198" rx="285" ry="126" fill="var(--surface)" fill-opacity="0.4" stroke="var(--tactical-red)" stroke-width="2" stroke-dasharray="14 6"/>
        <!-- 1-я траншея -->
        <path d="M 70 124 Q 185 88 345 128 Q 505 88 625 124" fill="none" stroke="var(--tactical-red)" stroke-width="2.6"/>
        <!-- 2-я линия (1 мсо) -->
        <path d="M 278 212 Q 345 204 412 212" fill="none" stroke="var(--tactical-red)" stroke-width="2.4"/>
        <!-- Сосед справа -->
        <path d="M 672 130 Q 720 120 752 132" fill="none" stroke="var(--tactical-red)" stroke-width="2"/>
        <!-- Размерные линии -->
        <g stroke="var(--ink-muted)" stroke-width="1.2">
          <line x1="60" y1="44" x2="630" y2="44" marker-start="url(#arr-ink-q15)" marker-end="url(#arr-ink-q15)"/>
          <line x1="60" y1="44" x2="60" y2="145"/>
          <line x1="630" y1="44" x2="630" y2="145"/>
          <line x1="32" y1="108" x2="32" y2="324" marker-start="url(#arr-ink-q15)" marker-end="url(#arr-ink-q15)"/>
          <line x1="345" y1="128" x2="345" y2="206" marker-start="url(#arr-ink-q15)" marker-end="url(#arr-ink-q15)"/>
          <line x1="628" y1="88" x2="674" y2="88" marker-start="url(#arr-ink-q15)" marker-end="url(#arr-ink-q15)"/>
          <line x1="168" y1="262" x2="340" y2="262" marker-start="url(#arr-ink-q15)" marker-end="url(#arr-ink-q15)"/>
        </g>
        <!-- Машины и КНП -->
        ${drawBmp(168, 178, 1.05)}
        ${drawBmp(140, 275, 0.9, true, 'var(--tactical-red)', 35)}
        ${drawBmp(368, 286, 1.05)}
        ${drawBmp(510, 176, 1.05)}
        ${drawTank(575, 165, 0.95)}
        ${drawTank(490, 265, 0.85, true, 'var(--tactical-red)', -30)}
        ${drawKnp(304, 244, 1, 'КНП')}
        <text x="20" y="218" font-size="10.5" fill="var(--ink-muted)" transform="rotate(-90 20 218)" text-anchor="middle">до 400 (300) м</text>
        ${tagChip({ x: 345, y: 44, w: 184, id: 'size', num: numOf('size'), text: 'до 500 м (Рис. 2: до 400 м)', masked, revealed: revealed.has('size'), active: activeId === 'size' })}
        ${tagChip({ x: 168, y: 128, w: 72, id: 'mso3', num: numOf('mso3'), text: '3 мсо', masked, revealed: revealed.has('mso3'), active: activeId === 'mso3', tone: 'red' })}
        ${tagChip({ x: 520, y: 128, w: 72, id: 'mso2', num: numOf('mso2'), text: '2 мсо', masked, revealed: revealed.has('mso2'), active: activeId === 'mso2', tone: 'red' })}
        ${tagChip({ x: 345, y: 170, w: 94, id: 'mso1', num: numOf('mso1'), text: '100–200 м', masked, revealed: revealed.has('mso1'), active: activeId === 'mso1' })}
        ${tagChip({ x: 405, y: 230, w: 72, id: 'mso1', num: numOf('mso1'), text: '1 мсо', masked, revealed: revealed.has('mso1'), active: activeId === 'mso1', tone: 'red' })}
        ${tagChip({ x: 256, y: 262, w: 80, id: 'bmp_gap', num: numOf('bmp_gap'), text: 'до 200 м', masked, revealed: revealed.has('bmp_gap'), active: activeId === 'bmp_gap' })}
        ${tagChip({ x: 652, y: 88, w: 78, id: 'gap_n', num: numOf('gap_n'), text: 'до 300 м', masked, revealed: revealed.has('gap_n'), active: activeId === 'gap_n' })}
      </svg>`;
    },
  },

  q16: {
    title: 'Боевой порядок мср в обороне (Рис. 3 и 4)',
    subtitle: 'Опорный пункт до 1–1,5 км × до 1 км. Переключайте 1 эшелон и 2 эшелона.',
    variants: [
      { id: '1e', label: 'В 1 эшелон (Рис. 3)' },
      { id: '2e', label: 'В 2 эшелона (Рис. 4)' },
    ],
    defaultVariant: '2e',
    order: ['front', 'depth', 'v1', 'v2', 'v3', 'bng', 'knp'],
    nodes: {
      front: { label: 'Фронт: 1–1,5 км', detail: 'Опорный пункт мотострелковой роты (позиция роты – до 2 км).' },
      depth: { label: 'Глубина: до 1 км (2 траншеи)', detail: 'Между 1-й и 2-й траншеями в двухэшелонной обороне – 300–600 м.' },
      v1: { label: '1 мсв', detail: 'Опорный пункт взвода (до 400–500 м), может усиливаться танками/гранатомётами.' },
      v2: { label: '2 мсв', detail: 'В первом эшелоне; между ОП взводов – промежутки до 300 м.' },
      v3: { label: '3 мсв', detail: 'При 1 эш. – в первой линии; при 2 эш. – на второй траншее (контратака, глубина).' },
      bng: { label: 'Бронегруппа (БнГ)', detail: 'Несколько танков/БМП без десанта для быстрого усиления опасного направления.' },
      knp: { label: 'КНП роты', detail: 'Треугольник с двумя поперечными чертами – в глубине ОП для контроля боя.' },
    },
    renderSvg({ variant, masked, revealed, activeId }) {
      const is1e = variant === '1e';
      const numOf = id => this.order.indexOf(id) + 1;
      if (is1e) {
        return `<svg viewBox="0 0 760 360" class="tac-svg" role="img" aria-label="${esc(this.title)}">
          ${gridDefs('q16a')}
          <rect width="760" height="360" fill="url(#topo-q16a)"/>
          <!-- Противник слева -->
          <path d="M 55 85 L 55 275" stroke="var(--tactical-blue)" stroke-width="2.6" stroke-dasharray="18 8"/>
          <line x1="55" y1="180" x2="108" y2="180" stroke="var(--tactical-blue)" stroke-width="2.2"/>
          <!-- Контур ОП роты (углом назад) -->
          <path d="M 160 52 C 300 40 530 70 590 180 C 530 290 300 320 160 308 C 225 225 225 135 160 52 Z" fill="var(--surface)" fill-opacity="0.45" stroke="var(--tactical-red)" stroke-width="2.4"/>
          <ellipse cx="220" cy="100" rx="54" ry="42" fill="none" stroke="var(--tactical-red)" stroke-width="1.6"/>
          <ellipse cx="330" cy="180" rx="88" ry="44" fill="none" stroke="var(--tactical-red)" stroke-width="1.6"/>
          <ellipse cx="220" cy="260" rx="54" ry="42" fill="none" stroke="var(--tactical-red)" stroke-width="1.6"/>
          <ellipse cx="480" cy="242" rx="48" ry="30" fill="none" stroke="var(--tactical-red)" stroke-width="1.6"/>
          ${drawBmp(466, 240, 0.72, false, 'var(--tactical-red)', -70)}
          ${drawTank(496, 246, 0.72, false, 'var(--tactical-red)', -70)}
          ${drawKnp(398, 178, 2, '1 мср')}
          <g stroke="var(--ink-muted)" stroke-width="1.2">
            <line x1="115" y1="52" x2="115" y2="308" marker-start="url(#arr-ink-q16a)" marker-end="url(#arr-ink-q16a)"/>
            <line x1="160" y1="26" x2="590" y2="26" marker-start="url(#arr-ink-q16a)" marker-end="url(#arr-ink-q16a)"/>
          </g>
          ${tagChip({ x: 375, y: 26, w: 94, id: 'depth', num: numOf('depth'), text: 'до 1000 м', masked, revealed: revealed.has('depth'), active: activeId === 'depth' })}
          ${tagChip({ x: 115, y: 180, w: 80, id: 'front', num: numOf('front'), text: '1–1,5 км', masked, revealed: revealed.has('front'), active: activeId === 'front' })}
          ${tagChip({ x: 220, y: 100, w: 66, id: 'v2', num: numOf('v2'), text: '2 мсв', masked, revealed: revealed.has('v2'), active: activeId === 'v2', tone: 'red' })}
          ${tagChip({ x: 295, y: 180, w: 72, id: 'v1', num: numOf('v1'), text: '1 мсв', masked, revealed: revealed.has('v1'), active: activeId === 'v1', tone: 'red' })}
          ${tagChip({ x: 220, y: 260, w: 66, id: 'v3', num: numOf('v3'), text: '3 мсв', masked, revealed: revealed.has('v3'), active: activeId === 'v3', tone: 'red' })}
          ${tagChip({ x: 480, y: 286, w: 92, id: 'bng', num: numOf('bng'), text: 'БнГ / 1 мср', masked, revealed: revealed.has('bng'), active: activeId === 'bng', tone: 'red' })}
          ${tagChip({ x: 448, y: 148, w: 72, id: 'knp', num: numOf('knp'), text: 'КНП мср', masked, revealed: revealed.has('knp'), active: activeId === 'knp' })}
        </svg>`;
      }
      return `<svg viewBox="0 0 760 360" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q16b')}
        <rect width="760" height="360" fill="url(#topo-q16b)"/>
        <path d="M 55 75 L 55 285" stroke="var(--tactical-blue)" stroke-width="2.6" stroke-dasharray="18 8"/>
        <line x1="55" y1="180" x2="108" y2="180" stroke="var(--tactical-blue)" stroke-width="2.2"/>
        <!-- 1-я и 2-я траншеи -->
        <path d="M 195 55 Q 170 180 195 305" fill="none" stroke="var(--tactical-red)" stroke-width="2.6"/>
        <path d="M 525 55 Q 505 180 525 305" fill="none" stroke="var(--tactical-red)" stroke-width="2.6"/>
        <!-- ОП взводов -->
        <ellipse cx="265" cy="96" rx="80" ry="44" fill="var(--surface)" fill-opacity="0.5" stroke="var(--tactical-red)" stroke-width="1.8"/>
        <ellipse cx="265" cy="264" rx="80" ry="44" fill="var(--surface)" fill-opacity="0.5" stroke="var(--tactical-red)" stroke-width="1.8"/>
        <rect x="206" y="156" width="88" height="48" rx="22" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="5 3"/>
        <text x="250" y="184" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--accent)">Л / мсв</text>
        <ellipse cx="595" cy="180" rx="88" ry="88" fill="var(--surface)" fill-opacity="0.5" stroke="var(--tactical-red)" stroke-width="1.8"/>
        ${drawTank(612, 212, 0.72, false, 'var(--tactical-red)', -75)}
        ${drawBmp(642, 224, 0.72, false, 'var(--tactical-red)', -75)}
        ${drawKnp(574, 150, 2, 'КНП')}
        <g stroke="var(--ink-muted)" stroke-width="1.2">
          <line x1="115" y1="55" x2="115" y2="305" marker-start="url(#arr-ink-q16b)" marker-end="url(#arr-ink-q16b)"/>
          <line x1="195" y1="28" x2="525" y2="28" marker-start="url(#arr-ink-q16b)" marker-end="url(#arr-ink-q16b)"/>
        </g>
        ${tagChip({ x: 360, y: 28, w: 96, id: 'depth', num: numOf('depth'), text: '300–600 м', masked, revealed: revealed.has('depth'), active: activeId === 'depth' })}
        ${tagChip({ x: 115, y: 180, w: 80, id: 'front', num: numOf('front'), text: '1–1,5 км', masked, revealed: revealed.has('front'), active: activeId === 'front' })}
        ${tagChip({ x: 265, y: 96, w: 72, id: 'v1', num: numOf('v1'), text: '1 мсв', masked, revealed: revealed.has('v1'), active: activeId === 'v1', tone: 'red' })}
        ${tagChip({ x: 265, y: 264, w: 72, id: 'v2', num: numOf('v2'), text: '2 мсв', masked, revealed: revealed.has('v2'), active: activeId === 'v2', tone: 'red' })}
        ${tagChip({ x: 560, y: 196, w: 72, id: 'v3', num: numOf('v3'), text: '3 мсв', masked, revealed: revealed.has('v3'), active: activeId === 'v3', tone: 'red' })}
        ${tagChip({ x: 616, y: 248, w: 82, id: 'bng', num: numOf('bng'), text: 'БнГ мср', masked, revealed: revealed.has('bng'), active: activeId === 'bng', tone: 'red' })}
        ${tagChip({ x: 626, y: 132, w: 74, id: 'knp', num: numOf('knp'), text: 'КНП мср', masked, revealed: revealed.has('knp'), active: activeId === 'knp' })}
      </svg>`;
    },
  },

  q18: {
    title: 'Наступление с ходу на обороняющегося противника (Рис. 8)',
    subtitle: 'Последовательное развёртывание из исходного района (до 40 км) до переднего края противника.',
    variants: [],
    defaultVariant: 'default',
    order: ['pk', 'rbu', 'rpa', 'rrvk', 'rrrk', 'rrbk', 'ip', 'ir'],
    nodes: {
      pk: { label: 'Передний край противника', detail: 'Синяя линия обороны противника, которую подразделения атакуют без остановки.' },
      rbu: { label: 'РБУ (400 / 300 / 200 м)', detail: 'Рубеж безопасного удаления от разрывов своих снарядов: пешие ≥400 м, БМП/БТР ≥300 м, танки ≥200 м.' },
      rpa: { label: 'РПА (600 м и более)', detail: 'Рубеж перехода в атаку (стрела). Выход в установленное время «Ч»; рядом выбирается рубеж спешивания.' },
      rrvk: { label: 'РРВК (3–4 км; Рис. 8: 2–3 км)', detail: 'Рубеж развёртывания во взводные колонны (1 поперечная черта). Здесь же возможен рубеж посадки десанта на танки.' },
      rrrk: { label: 'РРРК (6–8 км; Рис. 8: 4–6 км)', detail: 'Рубеж развёртывания в ротные колонны (2 черты) – вне огня прямой наводкой орудий, танков и ПТРК.' },
      rrbk: { label: 'РРБК (15–20 км)', detail: 'Рубеж развёртывания в батальонные колонны – вне зоны эффективного огня основной массы артиллерии.' },
      ip: { label: 'Исходный пункт (5–10 км от ИР)', detail: 'Яркий местный предмет для своевременного вытягивания колонны и набора скорости.' },
      ir: { label: 'Исходный район (до 40 км)', detail: 'Размещение подразделений мсб (1, 2, 3 мср, тр, минбатр, гв, зрв, воб) для подготовки и пополнения запасов.' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      const lines = [
        { x: 108, id: 'rbu', label: 'РБУ', dist: '400/300/200 м', style: 'rbu' },
        { x: 194, id: 'rpa', label: 'РПА', dist: '≥600 м', style: 'arrow' },
        { x: 282, id: 'rrvk', label: 'РРВК', dist: '2–3 (3–4) км', style: 'bar1' },
        { x: 372, id: 'rrrk', label: 'РРРК', dist: '4–6 (6–8) км', style: 'bar2' },
        { x: 460, id: 'rrbk', label: 'РРБК', dist: '15–20 км', style: 'bar3' },
        { x: 548, id: 'ip', label: 'ИП', dist: '5–10 км от ИР', style: 'plain' },
      ];
      return `<svg viewBox="0 0 760 350" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q18')}
        <rect width="760" height="350" fill="url(#topo-q18)"/>
        <!-- Передний край противника -->
        <path d="M 48 64 L 48 278" stroke="var(--tactical-blue)" stroke-width="2.8" stroke-dasharray="22 8"/>
        <text x="48" y="46" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--tactical-blue)">ПК прот.</text>
        <!-- Направление атаки -->
        <line x1="600" y1="262" x2="72" y2="262" stroke="var(--tactical-red)" stroke-width="1.8" stroke-dasharray="6 4" marker-end="url(#arr-red-q18)"/>
        <!-- Рубежи -->
        ${lines.map(l => {
          let glyph = '';
          if (l.style === 'rbu') {
            glyph = `<path d="M ${l.x} 64 L ${l.x} 118 L ${l.x - 10} 128 L ${l.x} 138 L ${l.x} 190 L ${l.x - 10} 200 L ${l.x} 210 L ${l.x} 248" fill="none" stroke="var(--tactical-red)" stroke-width="2"/>`;
          } else {
            glyph = `<line x1="${l.x}" y1="64" x2="${l.x}" y2="248" stroke="var(--tactical-red)" stroke-width="2" stroke-dasharray="18 8"/>`;
          }
          if (l.style === 'arrow') glyph += `<line x1="${l.x}" y1="156" x2="${l.x - 24}" y2="156" stroke="var(--tactical-red)" stroke-width="2" marker-end="url(#arr-red-q18)"/>`;
          if (l.style === 'bar1') glyph += `<line x1="${l.x - 14}" y1="156" x2="${l.x}" y2="156" stroke="var(--tactical-red)" stroke-width="2"/><line x1="${l.x - 7}" y1="150" x2="${l.x - 7}" y2="162" stroke="var(--tactical-red)" stroke-width="1.8"/>`;
          if (l.style === 'bar2') glyph += `<line x1="${l.x - 16}" y1="156" x2="${l.x}" y2="156" stroke="var(--tactical-red)" stroke-width="2"/><line x1="${l.x - 6}" y1="150" x2="${l.x - 6}" y2="162" stroke="var(--tactical-red)" stroke-width="1.6"/><line x1="${l.x - 11}" y1="150" x2="${l.x - 11}" y2="162" stroke="var(--tactical-red)" stroke-width="1.6"/>`;
          if (l.style === 'bar3') glyph += `<line x1="${l.x - 18}" y1="156" x2="${l.x}" y2="156" stroke="var(--tactical-red)" stroke-width="2"/><line x1="${l.x - 5}" y1="150" x2="${l.x - 5}" y2="162" stroke="var(--tactical-red)" stroke-width="1.5"/><line x1="${l.x - 10}" y1="150" x2="${l.x - 10}" y2="162" stroke="var(--tactical-red)" stroke-width="1.5"/><line x1="${l.x - 15}" y1="150" x2="${l.x - 15}" y2="162" stroke="var(--tactical-red)" stroke-width="1.5"/>`;
          return glyph +
            `<line x1="${l.x - 6}" y1="64" x2="${l.x + 6}" y2="64" stroke="var(--tactical-red)" stroke-width="2"/>` +
            `<line x1="${l.x - 6}" y1="248" x2="${l.x + 6}" y2="248" stroke="var(--tactical-red)" stroke-width="2"/>` +
            tagChip({ x: l.x, y: 46, w: 66, id: l.id, num: numOf(l.id), text: l.label, masked, revealed: revealed.has(l.id), active: activeId === l.id, tone: 'red' }) +
            `<text x="${l.x}" y="294" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${esc(masked && !revealed.has(l.id) ? '?' : l.dist)}</text>`;
        }).join('')}
        <!-- Исходный район -->
        <path d="M 608 100 C 630 62 720 62 738 118 C 750 170 738 242 688 246 C 632 250 598 202 608 100 Z" fill="var(--surface)" fill-opacity="0.7" stroke="var(--tactical-red)" stroke-width="2"/>
        <text x="674" y="132" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink)">1 мсб</text>
        <text x="674" y="158" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">1–3 мср, тр</text>
        <text x="674" y="182" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">минбатр, гв</text>
        <text x="674" y="204" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">зрв, воб</text>
        ${tagChip({ x: 674, y: 274, w: 120, id: 'ir', num: numOf('ir'), text: 'ИР (до 40 км)', masked, revealed: revealed.has('ir'), active: activeId === 'ir', tone: 'red' })}
        ${tagChip({ x: 48, y: 318, w: 72, id: 'pk', num: numOf('pk'), text: 'ПК', masked, revealed: revealed.has('pk'), active: activeId === 'pk', tone: 'blue' })}
        <text x="415" y="330" text-anchor="middle" font-size="11" fill="var(--ink-muted)">В скобках – значения из текста с. 103; вне скобок – подписи на Рис. 8 (с. 104).</text>
      </svg>`;
    },
  },

  q29: {
    title: 'Схемы организации радиосвязи (Рис. 13 и 14)',
    subtitle: 'Слева – радионаправление (2 ПУ). Справа – радиосеть (3+ ПУ, основной способ в СВ).',
    variants: [],
    defaultVariant: 'default',
    order: ['rn_tb', 'rn_kp', 'rs_main', 'rs_sub'],
    nodes: {
      rn_tb: { label: 'Р-134 (ТБ)', detail: 'Радионаправление № 72: связь ровно между двумя пунктами (ТБ ↔ КП).' },
      rn_kp: { label: 'Р-134 (КП)', detail: '+ Простота, большая пропускная способность, направленные антенны (даль/скрытность). − Большой расход станций и частот.' },
      rs_main: { label: 'Главная Р-159 (2 мср)', detail: 'Радиосеть № 77 – главный способ организации радиосвязи в подразделениях СВ.' },
      rs_sub: { label: 'Корреспонденты (1, 2, 3 мсв, птв)', detail: '+ Циркулярная передача («круглый стол»), экономия частот. − Очередь, нельзя направленные антенны, ниже скрытность и помехозащищённость.' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      const subs = ['птв', '3 мсв', '2 мсв', '1 мсв'];
      return `<svg viewBox="0 0 760 280" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q29')}
        <rect width="760" height="280" fill="url(#topo-q29)"/>
        <!-- Разделитель -->
        <line x1="335" y1="20" x2="335" y2="262" stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="4 4"/>
        <text x="165" y="28" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">Радионаправление (Рис. 13)</text>
        <text x="548" y="28" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">Радиосеть (Рис. 14)</text>
        <!-- Левая схема: Р/н -->
        <rect x="28" y="108" width="90" height="106" fill="none" stroke="var(--diagram-stroke)" stroke-dasharray="4 3"/>
        <rect x="214" y="108" width="90" height="106" fill="none" stroke="var(--diagram-stroke)" stroke-dasharray="4 3"/>
        <polygon points="73,60 98,74 73,88" fill="none" stroke="var(--ink)" stroke-width="1.8"/><line x1="73" y1="88" x2="73" y2="108" stroke="var(--ink)" stroke-width="1.6"/>
        <rect x="259" y="64" width="38" height="22" fill="none" stroke="var(--ink)" stroke-width="1.8"/><line x1="259" y1="86" x2="259" y2="108" stroke="var(--ink)" stroke-width="1.6"/>
        <line x1="73" y1="196" x2="259" y2="196" stroke="var(--ink)" stroke-width="2"/>
        <text x="166" y="188" text-anchor="middle" font-size="10.5" fill="var(--ink-muted)">Р/н № 72</text>
        ${tagChip({ x: 73, y: 158, w: 68, id: 'rn_tb', num: numOf('rn_tb'), text: 'Р-134 (тб)', masked, revealed: revealed.has('rn_tb'), active: activeId === 'rn_tb' })}
        ${tagChip({ x: 259, y: 158, w: 68, id: 'rn_kp', num: numOf('rn_kp'), text: 'Р-134 (кп)', masked, revealed: revealed.has('rn_kp'), active: activeId === 'rn_kp' })}
        <text x="166" y="242" text-anchor="middle" font-size="10.2" fill="var(--ink-muted)">+ Направл. антенны, скорость  |  − Расход р/ст</text>
        <!-- Правая схема: Р/с -->
        <line x1="398" y1="196" x2="692" y2="196" stroke="var(--tactical-red)" stroke-width="2"/>
        ${subs.map((lbl, i) => {
          const cx = 398 + i * 68;
          return `<rect x="${cx - 26}" y="108" width="52" height="106" fill="none" stroke="var(--tactical-red)" stroke-dasharray="4 3"/>
            <polygon points="${cx - 10},92 ${cx},72 ${cx + 10},92" fill="none" stroke="var(--tactical-red)" stroke-width="1.6"/>
            <line x1="${cx}" y1="72" x2="${cx}" y2="58" stroke="var(--tactical-red)" stroke-width="1.5"/>
            <line x1="${cx - 6}" y1="64" x2="${cx + 6}" y2="64" stroke="var(--tactical-red)" stroke-width="1.5"/>
            <circle cx="${cx}" cy="158" r="20" fill="var(--surface)" stroke="var(--tactical-red)" stroke-width="1.7"/>
            <text x="${cx}" y="162" text-anchor="middle" font-size="9.5" font-weight="600" fill="var(--ink)">Р-159</text>
            <text x="${cx}" y="52" text-anchor="middle" font-size="10" fill="var(--ink-muted)">${esc(masked && !revealed.has('rs_sub') ? '?' : lbl)}</text>`;
        }).join('')}
        ${tagChip({ x: 500, y: 214, w: 158, id: 'rs_sub', num: numOf('rs_sub'), text: 'Корреспонденты (3+ ПУ)', masked, revealed: revealed.has('rs_sub'), active: activeId === 'rs_sub', tone: 'red' })}
        <rect x="662" y="108" width="62" height="106" fill="none" stroke="var(--tactical-red)" stroke-dasharray="4 3"/>
        <circle cx="693" cy="158" r="22" fill="var(--surface)" stroke="var(--tactical-red)" stroke-width="2.2"/>
        <text x="693" y="162" text-anchor="middle" font-size="10" font-weight="700" fill="var(--tactical-red)">Р-159</text>
        ${tagChip({ x: 693, y: 74, w: 92, id: 'rs_main', num: numOf('rs_main'), text: 'Главная (2 мср)', masked, revealed: revealed.has('rs_main'), active: activeId === 'rs_main', tone: 'red' })}
        <text x="548" y="248" text-anchor="middle" font-size="10.2" fill="var(--ink-muted)">+ «Круглый стол», экономия  |  − Очередь, скрытность</text>
      </svg>`;
    },
  },

  q30: {
    title: 'Схемы организации проводной связи (Рис. 15 и 16)',
    subtitle: 'Слева – по направлению (отдельные линии). Справа – по оси (метод доп. подключения).',
    variants: [],
    defaultVariant: 'default',
    order: ['dir_hub', 'dir_lines', 'ax_hub', 'ax_trunk'],
    nodes: {
      dir_hub: { label: 'Коммутатор 2 мсб (по направлению)', detail: 'К каждой роте идёт отдельная кабельная линия (1-к-1).' },
      dir_lines: { label: 'Отдельные линии 1, 2, 3 мср', detail: '+ Надёжность, простота, удобство, пропускная способность. − Большой расход кабеля и времени; обрыв вырубает только 1 абонента.' },
      ax_hub: { label: 'Коммутатор 2 мсб (по оси)', detail: 'Общая кабельная магистраль с дополнительным подключением рот.' },
      ax_trunk: { label: 'Общая ось (3, 2, 1 мср)', detail: '+ Малый расход кабеля, передача сразу нескольким. − Сложность, при вызове звонят все аппараты, низкая живучесть и пропускная способность.' },
    },
    renderSvg({ masked, revealed, activeId }) {
      const numOf = id => this.order.indexOf(id) + 1;
      return `<svg viewBox="0 0 760 280" class="tac-svg" role="img" aria-label="${esc(this.title)}">
        ${gridDefs('q30')}
        <rect width="760" height="280" fill="url(#topo-q30)"/>
        <line x1="365" y1="20" x2="365" y2="262" stroke="var(--border-strong)" stroke-width="1" stroke-dasharray="4 4"/>
        <text x="180" y="28" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">По направлению (Рис. 15)</text>
        <text x="562" y="28" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">По оси (Рис. 16)</text>
        <!-- Направление -->
        <g stroke="var(--tactical-red)" stroke-width="2" fill="none">
          <line x1="292" y1="142" x2="178" y2="86"/>
          <line x1="290" y1="150" x2="98" y2="146"/>
          <line x1="292" y1="158" x2="98" y2="210"/>
          <circle cx="310" cy="150" r="20" fill="var(--surface)"/>
          <line x1="310" y1="130" x2="310" y2="92"/><polygon points="310,92 332,102 310,112" fill="var(--surface)"/>
        </g>
        ${drawKnp(146, 86, 2, '1 мср')}
        ${drawKnp(66, 146, 2, '2 мср')}
        ${drawKnp(66, 210, 2, '3 мср')}
        ${tagChip({ x: 310, y: 186, w: 72, id: 'dir_hub', num: numOf('dir_hub'), text: '2 мсб', masked, revealed: revealed.has('dir_hub'), active: activeId === 'dir_hub', tone: 'red' })}
        ${tagChip({ x: 192, y: 192, w: 120, id: 'dir_lines', num: numOf('dir_lines'), text: '3 отд. линии', masked, revealed: revealed.has('dir_lines'), active: activeId === 'dir_lines' })}
        <text x="180" y="250" text-anchor="middle" font-size="10.2" fill="var(--ink-muted)">+ Надёжность  |  − Много кабеля и времени</text>
        <!-- Ось -->
        <g stroke="var(--tactical-red)" stroke-width="2" fill="none">
          <line x1="436" y1="152" x2="684" y2="152" stroke-width="2.6"/>
          <line x1="490" y1="152" x2="562" y2="96"/>
          <line x1="598" y1="152" x2="544" y2="206"/>
          <circle cx="416" cy="152" r="20" fill="var(--surface)"/>
          <line x1="416" y1="132" x2="416" y2="94"/><polygon points="416,94 438,104 416,114" fill="var(--surface)"/>
        </g>
        ${drawKnp(584, 96, 2, '3 мср')}
        ${drawKnp(524, 206, 2, '2 мср')}
        ${drawKnp(706, 152, 2, '1 мср')}
        ${tagChip({ x: 416, y: 188, w: 72, id: 'ax_hub', num: numOf('ax_hub'), text: '2 мсб', masked, revealed: revealed.has('ax_hub'), active: activeId === 'ax_hub', tone: 'red' })}
        ${tagChip({ x: 642, y: 204, w: 118, id: 'ax_trunk', num: numOf('ax_trunk'), text: 'Общая магистраль', masked, revealed: revealed.has('ax_trunk'), active: activeId === 'ax_trunk' })}
        <text x="562" y="250" text-anchor="middle" font-size="10.2" fill="var(--ink-muted)">+ Экономия кабеля  |  − Звонят все, обрыв!</text>
      </svg>`;
    },
  },
};
