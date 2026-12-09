export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(text: string, onClick: () => void, className?: string): HTMLButtonElement {
  const node = element('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

export function fieldset(title: string): HTMLFieldSetElement {
  const node = element('fieldset');
  node.append(element('legend', title));
  return node;
}

export function labeled(label: string, control: HTMLElement, unit?: string): HTMLLabelElement {
  const wrapper = element('label', undefined, 'field');
  const box = element('span', undefined, 'input-box');
  box.append(control);
  if (unit) box.append(element('span', unit, 'unit'));
  wrapper.append(element('span', label), box);
  return wrapper;
}

export function textField(label: string) {
  const input = element('input');
  return { input, element: labeled(label, input) };
}

export function selectField<T extends string>(label: string, options: readonly (readonly [T, string])[]) {
  const input = element('select');
  for (const [value, name] of options) {
    const option = element('option', name);
    option.value = value;
    input.append(option);
  }
  return {
    element: labeled(label, input),
    input,
    set(value: T) { input.value = value; },
    read(): T {
      const choice = options.find(([value]) => value === input.value);
      if (!choice) throw new Error(`${label}：请选择一个有效选项`);
      return choice[0];
    },
  };
}

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function shiftExponent(text: string, delta: number): string {
  const [mantissa, exponent = '0'] = text.toLowerCase().split('e');
  return `${mantissa}e${Number(exponent) + delta}`;
}

export function numberField(label: string, percent = false) {
  const input = element('input');
  input.inputMode = 'decimal';
  let loaded: { text: string; value: number } | undefined;

  function readOptional(): number | undefined {
    if (loaded && loaded.text === input.value) return loaded.value;
    const text = input.value.trim();
    if (!text) return undefined;
    const value = DECIMAL.test(text) ? Number(percent ? shiftExponent(text, -2) : text) : NaN;
    if (!Number.isFinite(value)) throw new Error(`${label}：请输入有限数值`);
    return value;
  }

  return {
    element: labeled(label, input, percent ? '%' : undefined),
    set(value: number | undefined) {
      if (value === undefined) {
        loaded = undefined;
        input.value = '';
        return;
      }
      const scaled = percent ? shiftExponent(String(value), 2) : String(value);
      const display = Number(scaled);
      const text = Number.isFinite(display) ? String(display) : scaled;
      loaded = { text, value };
      input.value = text;
    },
    readOptional,
    read(): number {
      const value = readOptional();
      if (value === undefined) throw new Error(`${label}：请填写数值`);
      return value;
    },
  };
}

interface Row<T> {
  element: HTMLElement;
  read: () => T;
}

export function rows<T>(title: string, singular: string, create: (value?: T) => Row<T>) {
  const group = fieldset(title);
  group.className = 'list';
  const entries = element('div', undefined, 'entries');
  const items: Row<T>[] = [];

  function changed() {
    group.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function add(value?: T): Row<T> {
    const row = create(value);
    const remove = button('删除', () => {
      const index = items.indexOf(row);
      items.splice(index, 1);
      row.element.remove();
      changed();
      addButton.focus();
    }, 'subtle');
    remove.setAttribute('aria-label', `删除${singular}`);
    row.element.append(remove);
    entries.append(row.element);
    items.push(row);
    return row;
  }

  const addButton = button(`添加${singular}`, () => {
    const row = add();
    changed();
    row.element.querySelector('input')?.focus();
  }, 'subtle');
  group.append(entries, addButton);
  return {
    element: group,
    set(values: readonly T[] = []) {
      items.length = 0;
      entries.replaceChildren();
      values.forEach(value => add(value));
    },
    read(): T[] { return items.map(row => row.read()); },
  };
}
