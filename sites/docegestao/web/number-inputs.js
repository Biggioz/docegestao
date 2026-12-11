// Presentation only: APIs and drafts keep canonical decimals; domain money stays integer cents.
const units = '(?:kWh/h|kg/h|m³/h|kWh|m³|kg|ml|mL|g|L|min|h|un\\.?|dias?|fornadas?|%)';
const decoratedUnit = new RegExp('\\s*' + units + '$', 'i');
function assertUnit(value, spec) {
  if (typeof value !== 'string') return;
  const suffix = value.trim().match(new RegExp('(' + units + ')$', 'i'))?.[1];
  const supplied = /R\$/.test(value) ? 'BRL' : suffix;
  const normalized = (v) =>
    String(v || '')
      .toLowerCase()
      .replace(/\.$/, '');
  if (supplied && normalized(supplied) !== normalized(spec.unit))
    throw Error('Use a unidade indicada neste campo. Não fazemos conversões automáticas.');
}
export function decimalString(value) {
  if (value == null || String(value).trim() === '') return null;
  let s = String(value).trim().replaceAll('\u00a0', ' ');
  const localized = /R\$/.test(s) || decoratedUnit.test(s) || s.includes(',');
  s = s
    .replace(/^R\$\s*/, '')
    .replace(decoratedUnit, '')
    .trim();
  if (localized) {
    if (!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d*)?$/.test(s))
      throw Error('Use um número como 5,00 ou 1.234,56.');
    s = s.replaceAll('.', '').replace(',', '.');
  }
  if (/^-?\.\d+$/.test(s)) s = s.replace('.', '0.');
  if (!/^-?\d+(?:\.\d*)?$/.test(s)) throw Error('Informe um número válido.');
  const [whole, fraction = ''] = s.split('.');
  const normalized = whole.replace(/^(-?)0+(?=\d)/, '$1') + (fraction ? '.' + fraction : '');
  if (!Number.isFinite(Number(normalized))) throw Error('Número fora do limite.');
  return normalized;
}
export function numberValue(value) {
  try {
    const s = decimalString(value);
    return s == null ? NaN : Number(s);
  } catch {
    return NaN;
  }
}
export function scaledInteger(value, scale = 1) {
  const s = decimalString(value);
  if (s == null) return null;
  const negative = s.startsWith('-'),
    [whole, fraction = ''] = s.replace(/^-/, '').split('.');
  const denominator = 10n ** BigInt(fraction.length);
  const numerator = BigInt(whole + fraction) * BigInt(scale);
  const result = Number((numerator + denominator / 2n) / denominator) * (negative ? -1 : 1);
  if (!Number.isSafeInteger(result)) throw Error('Número fora do limite.');
  return result;
}
export function numericSpec(label, name, step = '1', hint = '') {
  const precision = Math.max(0, Math.min(6, (String(step).split('.')[1] || '').length));
  // Physical output uses a separate explicit unit selector. Never label it as sale units.
  if (name === 'outputAmount' || name === 'portionAmount') return { unit: '', precision };
  let unit = /R\$/.test(label) ? 'BRL' : /%/.test(label) ? '%' : '';
  if (!unit && name === 'rate') unit = hint || '';
  if (!unit && /minutes|Minutes/.test(name)) unit = 'min';
  if (!unit && /minutos|\(min\)/i.test(label)) unit = 'min';
  if (!unit && /horas|hours/i.test(label + name)) unit = 'h';
  if (!unit) unit = label.match(/\((kg|g|ml|mL|L|m³|kWh)\)/)?.[1] || '';
  if (!unit && /amount|minimum|referenceAmount/.test(name)) unit = hint || 'un.';
  if (!unit && name === 'shelfDays') unit = 'dias';
  if (!unit && name === 'batches') unit = 'fornadas';
  if (!unit && /yield|quantity|output|monthlyUnits|simulatedUnits/.test(name)) unit = 'un.';
  if (unit === 'un') unit = 'un.';
  return { unit, precision: unit === 'BRL' ? 2 : precision };
}
export function formatNumber(value, spec, editing = false) {
  assertUnit(value, spec);
  const s = decimalString(value);
  if (s == null) return '';
  const [whole, f = ''] = s.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fraction = spec.unit === 'BRL' ? f.padEnd(2, '0') : editing ? f : f.replace(/0+$/, '');
  const trailingComma = editing && typeof value === 'string' && value.includes(',') && !fraction;
  const numeric = grouped + (fraction || trailingComma ? ',' + fraction : '');
  return spec.unit === 'BRL' ? 'R$ ' + numeric : numeric + (spec.unit ? ' ' + spec.unit : '');
}
export function numericError(value, spec, { min, max, step } = {}) {
  if (!String(value ?? '').trim()) return '';
  try {
    assertUnit(value, spec);
    const s = decimalString(value),
      n = Number(s),
      fraction = s.split('.')[1] || '';
    if (fraction.length > spec.precision)
      return spec.precision
        ? `Use até ${spec.precision} casas decimais.`
        : 'Use um número inteiro.';
    if (min != null && min !== '' && n < Number(min))
      return 'O valor é menor que o mínimo permitido.';
    if (max != null && max !== '' && n > Number(max))
      return 'O valor ultrapassa o máximo permitido.';
    if (step && step !== 'any') {
      const dp = Math.max(
        fraction.length,
        (String(step).split('.')[1] || '').length,
        (String(min || '').split('.')[1] || '').length,
      );
      const scale = 10 ** dp;
      if (
        (BigInt(scaledInteger(s, scale)) - BigInt(scaledInteger(min || 0, scale))) %
          BigInt(scaledInteger(step, scale)) !==
        0n
      )
        return 'Use a precisão indicada para este campo.';
    }
    return '';
  } catch {
    return 'Informe um número válido, como 5,00.';
  }
}
export function inputValue(el) {
  try {
    return el.dataset?.numberUnit != null ? (decimalString(el.value) ?? '') : el.value;
  } catch {
    return el.value;
  } // An unfinished draft may preserve invalid text for review.
}
export function formValues(form) {
  const numeric = new Map(),
    offsets = new Map();
  for (const el of form.elements)
    if (el.dataset?.numberUnit != null && !el.matches(':disabled')) {
      if (!numeric.has(el.name)) numeric.set(el.name, []);
      numeric.get(el.name).push(el);
    }
  return Object.fromEntries(
    [...new FormData(form)].map(([key, value]) => {
      const index = offsets.get(key) || 0,
        el = numeric.get(key)?.[index];
      offsets.set(key, index + 1);
      if (typeof value !== 'string' || !el) return [key, value];
      const error = numericError(value, specFor(el), {
        min: el.getAttribute('min'),
        max: el.getAttribute('max'),
        step: el.getAttribute('step'),
      });
      if (error) {
        if (el.closest('[hidden]:not([data-step])')) return [key, ''];
        throw Error(error);
      }
      return [key, decimalString(value) ?? ''];
    }),
  );
}
function unitHint(el) {
  if (el.name === 'rate')
    return (
      { electric: 'kWh/h', bottled_lpg: 'kg/h', piped_gn: 'm³/h', piped_lpg: 'm³/h' }[
        el.form?.elements.energyKind?.value
      ] || ''
    );
  const row = el.closest('[data-guided-line],[data-recipe-line],[data-purchase-line]');
  const ingredient = row?.querySelector('[name=ingredientId]');
  if (ingredient?.value) {
    const text = ingredient.selectedOptions[0]?.textContent || '';
    const match = text.match(/(?:·|—)\s*(g|ml|un)\s*$/);
    if (match) return match[1];
  }
  return row?.querySelector('[name=unit]')?.value || el.form?.elements.unit?.value || '';
}
function specFor(el) {
  return numericSpec(
    el.closest('label')?.textContent || el.getAttribute('aria-label') || '',
    el.name,
    el.getAttribute('step') || '1',
    unitHint(el),
  );
}
function validity(el, spec) {
  const error = numericError(el.value, spec, {
    min: el.getAttribute('min'),
    max: el.getAttribute('max'),
    step: el.getAttribute('step'),
  });
  el.setCustomValidity(error);
  if (error) el.setAttribute('aria-invalid', 'true');
  else el.removeAttribute('aria-invalid');
}
function numericBounds(value) {
  const start = value.search(/[-\d]/),
    endMatch = value.match(/[-\d][\d.,]*/);
  return [Math.max(0, start), endMatch ? start + endMatch[0].length : 0];
}
function paint(el, editing = false) {
  if (el.type === 'password') return;
  const spec = specFor(el),
    raw = el.value,
    caret = el.selectionStart ?? raw.length;
  el.dataset.numberUnit = spec.unit;
  el.dataset.numberPrecision = String(spec.precision);
  try {
    const formatted = formatNumber(raw, spec, editing);
    if (formatted !== raw) {
      const comma = raw.indexOf(','),
        decimals = comma >= 0 && caret > comma;
      const digits = raw.slice(0, decimals ? comma : caret).replace(/\D/g, '').length;
      el.value = formatted;
      if (editing && el.ownerDocument.activeElement === el) {
        let position;
        if (decimals)
          position =
            formatted.indexOf(',') + 1 + raw.slice(comma + 1, caret).replace(/\D/g, '').length;
        else {
          const end =
            formatted.indexOf(',') < 0 ? numericBounds(formatted)[1] : formatted.indexOf(',');
          const positions = [...formatted.slice(0, end).matchAll(/\d/g)].map((m) => m.index + 1);
          position = digits
            ? positions[Math.min(digits, positions.length) - 1]
            : numericBounds(formatted)[0];
        }
        el.setSelectionRange(position ?? 0, position ?? 0);
      }
    }
  } catch {
    /* Keep the exact invalid input for correction; never coerce to zero. */
  }
  validity(el, spec);
}
export function refreshNumbers(root) {
  for (const el of root.querySelectorAll('input[type=number],input[data-number-unit]')) {
    if (el.type === 'password') continue;
    if (el.type === 'number') {
      el.type = 'text';
      el.inputMode = Number(el.getAttribute('step') || 1) < 1 ? 'decimal' : 'numeric';
      el.setAttribute('autocomplete', 'off');
      el.spellcheck = false;
      el.dataset.numberUnit = specFor(el).unit;
      el.setAttribute(
        'aria-description',
        el.dataset.numberUnit === 'BRL'
          ? 'Valor em reais. Digitar 5 significa cinco reais. Vírgula para os centavos.'
          : 'Número na unidade indicada. Use vírgula para decimais.',
      );
      paint(el);
      el.defaultValue = el.value;
    } else if (el.ownerDocument.activeElement !== el) paint(el);
  }
}
export function installNumberInputs(doc) {
  const refresh = () => refreshNumbers(doc);
  const input = (ev) => {
    if (ev.target.matches('input[data-number-unit]') && !ev.isComposing) paint(ev.target, true);
    queueMicrotask(refresh);
  };
  doc.addEventListener('input', input, true);
  doc.addEventListener(
    'beforeinput',
    (ev) => {
      const el = ev.target;
      if (
        !el.matches('input[data-number-unit]') ||
        el.readOnly ||
        el.disabled ||
        ev.isComposing ||
        el.type === 'password'
      )
        return;
      const [start, end] = numericBounds(el.value);
      const spec = specFor(el),
        comma = el.value.indexOf(',');
      const a = el.selectionStart,
        b = el.selectionEnd;
      if (a !== b) return;
      if (a < start || a > end)
        el.setSelectionRange(Math.max(start, Math.min(a, end)), Math.max(start, Math.min(a, end)));
      if (
        ev.inputType === 'insertText' &&
        /^[,.]$/.test(ev.data || '') &&
        spec.precision > 0 &&
        comma >= 0
      ) {
        ev.preventDefault();
        el.setSelectionRange(comma + 1, end);
        return;
      }
      if (
        ev.inputType === 'insertText' &&
        /^\d$/.test(ev.data || '') &&
        comma >= 0 &&
        el.selectionStart > comma &&
        end - comma - 1 >= spec.precision
      ) {
        ev.preventDefault();
        if (el.selectionStart < end) {
          el.setRangeText(ev.data, el.selectionStart, el.selectionStart + 1, 'end');
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
        return;
      }
      if (
        ev.inputType === 'deleteContentBackward' &&
        comma >= 0 &&
        el.selectionStart === comma &&
        el.value.slice(start, comma).replace(/\D/g, '').length === 1 &&
        /^0*$/.test(el.value.slice(comma + 1, end))
      ) {
        ev.preventDefault();
        el.value = '';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    },
    true,
  );
  doc.addEventListener('change', () => queueMicrotask(refresh), true);
  doc.addEventListener('click', () => queueMicrotask(refresh), true);
  doc.addEventListener(
    'focusout',
    (ev) => {
      if (ev.target.matches('input[data-number-unit]')) paint(ev.target);
    },
    true,
  );
  new MutationObserver(refresh).observe(doc.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  refresh();
}
