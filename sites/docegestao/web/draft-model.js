import { inputValue, refreshNumbers } from './number-inputs.js';
export const draftKinds = ['customer', 'product', 'order', 'purchase', 'recipe', 'guided-recipe'];
export function captureDraft(form, context) {
  return {
    schemaVersion: 1,
    context,
    values: [...form.querySelectorAll('input[name],select[name],textarea[name]')]
      .filter((el) => !['file', 'password', 'submit'].includes(el.type))
      .map((el) => ({ name: el.name, value: inputValue(el), checked: Boolean(el.checked) })),
    counts: Object.fromEntries(
      ['order', 'recipe', 'purchase', 'guided', 'equipment', 'portion'].map((k) => [
        k,
        form.querySelectorAll(k === 'equipment' ? '[data-equipment-row]' : `[data-${k}-line]`)
          .length,
      ]),
    ),
    step: Number(form.dataset.stepIndex || 0),
    focus: form.contains(document.activeElement) ? document.activeElement.name || '' : '',
  };
}
export function applyDraftValues(form, data) {
  const offset = new Map();
  for (const value of data.values) {
    const matches = [...form.elements].filter((el) => el.name === value.name && el.type !== 'file');
    const index = offset.get(value.name) || 0,
      el = matches[index];
    offset.set(value.name, index + 1);
    if (el) {
      el.value = value.value;
      if (['checkbox', 'radio'].includes(el.type)) el.checked = value.checked;
    }
  }
  refreshNumbers(form);
}
