import { renderDimensions } from './dimensions.js';
import { state } from './state.js';
import { $ } from './utils.js';

export function renderAxes() {
  if (!state.draft) return;
  const dimNames = Object.keys(state.draft.dimensions || {});
  const cfg = state.draft.config;
  const rowSel = $('#sel-row'), colSel = $('#sel-col');
  if (!rowSel || !colSel) return;

  const fill = (sel, val, isRow) => {
    sel.innerHTML = '';

    // Если пусто, но размерности есть — принудительно выбираем первую
    let effectiveVal = val;
    if (!effectiveVal && dimNames.length > 0) {
      effectiveVal = isRow ? dimNames[0] : (dimNames[1] || dimNames[0]);
      if (isRow) cfg.rowDimension = effectiveVal;
      else cfg.columnDimension = effectiveVal;
    }

    for (const d of dimNames) {
      const opt = document.createElement('option');
      opt.value = d; opt.textContent = d;
      if (d === effectiveVal) opt.selected = true;
      sel.appendChild(opt);
    }
  };
  fill(rowSel, cfg.rowDimension, true);
  fill(colSel, cfg.columnDimension, false);

  rowSel.onchange = () => { cfg.rowDimension = rowSel.value; renderAxes(); renderDimensions(); };
  colSel.onchange = () => { cfg.columnDimension = colSel.value; renderAxes(); renderDimensions(); };

  const host = $('#strips-list');
  if (!host) return;

  host.innerHTML = '';

  // Исключаем оси, которые уже заняты под Row и Column
  const availableDims = dimNames.filter(d => d !== cfg.rowDimension && d !== cfg.columnDimension);

  if (availableDims.length === 0) {
    host.innerHTML = '<span class="muted" style="font-size: 12px;">Нет доступных размерностей для фильтров</span>';
    return;
  }

  for (const d of availableDims) {
    // Используем div вместо label, чтобы избежать наследования стилей .dim-field-row label
    const item = document.createElement('div');
    // Задаём минимальную ширину, чтобы колонки были ровными
    item.style.cssText = 'display: block; align-items: left; gap: 6px; cursor: pointer; min-width: 140px;';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.style.margin = '0px 12px';
    cb.checked = (cfg.stripDimensions ?? []).includes(d);

    const span = document.createElement('span');
    span.textContent = d;
    span.style.whiteSpace = 'nowrap'; // Запрещаем перенос текста

    item.appendChild(cb);
    item.appendChild(span);

    // Эмуляция клика по label: при клике на div переключаем чекбокс
    item.addEventListener('click', (e) => {
      if (e.target !== cb) {
        cb.checked = !cb.checked;
      }
      const set = new Set(cfg.stripDimensions ?? []);
      cb.checked ? set.add(d) : set.delete(d);
      cfg.stripDimensions = Array.from(set);
      renderDimensions();
    });

    host.appendChild(item);
  }
}