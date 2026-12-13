// media/settings.js
import { renderPreview } from './preview.js';
import { state } from './state.js';
import { $, escapeHtml } from './utils.js';

export function renderSettings() {
  if (!state.draft) return;
  const c = state.draft.config;
  const l = state.draft.layout || {};
  const host = $('#settings-form');
  if (!host) return;

  const configFields = [
    ['title', 'Заголовок'],
    ['sectionType', 'sectionType'],
    ['chipLabelField', 'chipLabelField'],
    ['emptyCellSymbol', 'emptyCellSymbol'],
    ['counterPlaceholder', 'counterPlaceholder'],
    ['resetButtonText', 'resetButtonText'],
    ['moduleHrefAnchor', 'moduleHrefAnchor'],
    ['outputPathTemplate', 'outputPathTemplate'],
  ];

  // Стринговые поля layout.json. modulesFolder и modulePrefix могут быть null.
  const layoutStringFields = [
    ['modulesFolder', 'modulesFolder',
      'Папка модулей относительно docs/<lang>. ' +
      '«.» — модули лежат прямо в языковой папке; «Модули» — в подпапке. ' +
      'Пустое значение = не задано (эквивалентно «.»).'],
    ['modulePrefix', 'modulePrefix', ''],
    ['moduleIndexFile', 'moduleIndexFile',
      'Имя файла-индекса модуля (обычно index.md).'],
    ['outFolder', 'outFolder',
      'Имя папки для сгенерированных реестров (по умолчанию «Реестр»).'],
  ];

  host.innerHTML = `
    <h3 style="margin: 8px 0 12px;">Генератор (feature-map.config.json)</h3>
    ${configFields.map(([k, label]) => `
      <div class="dim-field-row">
        <label>${escapeHtml(label)}:</label>
        <input data-cfg="${k}" value="${escapeHtml(String(c[k] ?? ''))}">
      </div>
    `).join('')}

    <h3 style="margin: 20px 0 12px;">Layout (layout.json)</h3>
    ${layoutStringFields.map(([k, label, hint]) => `
      <div class="dim-field-row" ${hint ? `title="${escapeHtml(hint)}"` : ''}>
        <label>${escapeHtml(label)}:</label>
        <input data-layout="${k}"
               value="${escapeHtml(String(l[k] ?? ''))}"
               placeholder="(пусто = не задано)">
      </div>
    `).join('')}

    <div class="dim-field-row" title="Если true, размерности модуля должны совпадать с dimensions.yaml.">
      <label>strictDimensions:</label>
      <input type="checkbox" data-layout-bool="strictDimensions"
             ${l.strictDimensions !== false ? 'checked' : ''}>
    </div>
  `;

  // ── config: как и раньше
  for (const inp of host.querySelectorAll('input[data-cfg]')) {
    inp.onchange = (e) => {
      c[e.target.dataset.cfg] = e.target.value;
      renderPreview();
    };
  }

  // ── layout: строковые поля
  for (const inp of host.querySelectorAll('input[data-layout]')) {
    inp.onchange = (e) => {
      const key = e.target.dataset.layout;
      const val = e.target.value.trim();
      // modulesFolder/modulePrefix в LayoutConfig — string | null.
      // Пустая строка в UI = «не задано» = null в JSON.
      if (val === '' && (key === 'modulesFolder' || key === 'modulePrefix')) {
        l[key] = null;
      } else {
        l[key] = val;
      }
    };
  }

  // ── layout: boolean
  for (const inp of host.querySelectorAll('input[data-layout-bool]')) {
    inp.onchange = (e) => {
      l[e.target.dataset.layoutBool] = e.target.checked;
    };
  }
}