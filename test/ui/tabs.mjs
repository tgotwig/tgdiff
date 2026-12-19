import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../../src/ui/main.js', import.meta.url), 'utf8');

class ClassList {
  values = new Set();

  add(...names) {
    names.forEach((name) => this.values.add(name));
  }

  remove(...names) {
    names.forEach((name) => this.values.delete(name));
  }

  contains(name) {
    return this.values.has(name);
  }

  toggle(name, force) {
    if (force === undefined ? !this.values.has(name) : force) {
      this.values.add(name);
    } else {
      this.values.delete(name);
    }
  }
}

class Element {
  children = [];
  classList = new ClassList();
  style = {};
  dataset = {};
  listeners = new Map();
  value = '';
  checked = false;
  textContent = '';
  className = '';
  offsetWidth = 100;
  left = 0;

  constructor(tagName = 'DIV') {
    this.tagName = tagName.toUpperCase();
  }

  addEventListener(name, listener) {
    const listeners = this.listeners.get(name) ?? [];
    listeners.push(listener);
    this.listeners.set(name, listeners);
  }

  dispatch(name, values = {}) {
    const event = {
      currentTarget: this,
      target: this,
      button: 0,
      pointerId: 1,
      preventDefault() {},
      stopPropagation() {},
      ...values,
    };
    for (const listener of this.listeners.get(name) ?? []) listener(event);
  }

  replaceChildren(...children) {
    this.children = children;
  }

  append(...children) {
    this.children.push(...children);
  }

  replaceWith(replacement) {
    this.replacement = replacement;
  }

  setPointerCapture() {
    this.pointerCaptureCount = (this.pointerCaptureCount ?? 0) + 1;
  }
  focus() {}
  select() {}

  getBoundingClientRect() {
    return { left: this.left, width: this.offsetWidth };
  }

  closest(selector) {
    if (this.tagName === 'INPUT' && selector.includes('input')) return this;
    if (this.className.split(' ').includes('tab-close') && selector.includes('.tab-close')) {
      return this;
    }
    return null;
  }
}

function app(storage, warnings = []) {
  const ids = Object.fromEntries([
    'left-text',
    'right-text',
    'status',
    'rows',
    'tab-list',
    'add-tab',
    'wrap',
  ].map((id) => [id, new Element()]));
  ids.wrap.checked = true;

  const windowListeners = new Map();
  const window = {
    __TAURI__: {
      core: {
        invoke: async () => ({ identical: true, difference_count: 0, blocks: [] }),
      },
    },
    addEventListener(name, listener) {
      const listeners = windowListeners.get(name) ?? [];
      listeners.push(listener);
      windowListeners.set(name, listeners);
    },
    removeEventListener(name, listener) {
      windowListeners.set(
        name,
        (windowListeners.get(name) ?? []).filter((item) => item !== listener),
      );
    },
    dispatch(name, event) {
      for (const listener of [...(windowListeners.get(name) ?? [])]) listener(event);
    },
  };
  const document = {
    body: new Element(),
    createElement: (tagName) => new Element(tagName),
    getElementById: (id) => ids[id],
  };
  const console = {
    error: (...values) => warnings.push(values),
    warn: (...values) => warnings.push(values),
  };

  vm.runInContext(source, vm.createContext({
    console,
    document,
    getComputedStyle: () => ({ gap: '4' }),
    localStorage: storage,
    setTimeout: (callback) => callback(),
    window,
  }));

  return { ids, window };
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    values,
  };
}

test('restore tab names, order, active tab, and text', () => {
  const storage = memoryStorage();
  let instance = app(storage);

  instance.ids['left-text'].value = 'first left';
  instance.ids['right-text'].value = 'first right';
  instance.ids['left-text'].dispatch('input');
  instance.ids['add-tab'].dispatch('click');
  instance.ids['left-text'].value = 'second left';
  instance.ids['right-text'].value = 'second right';
  instance.ids['right-text'].dispatch('input');

  instance = app(storage);

  assert.deepEqual(
    instance.ids['tab-list'].children.map((tab) => tab.children[0].textContent),
    ['Tab 1', 'Tab 2'],
  );
  assert.equal(instance.ids['tab-list'].children[1].className, 'tab active');
  assert.equal(instance.ids['left-text'].value, 'second left');
  assert.equal(instance.ids['right-text'].value, 'second right');
});

test('persist reordered tabs and their active content', () => {
  const storage = memoryStorage();
  const instance = app(storage);
  instance.ids['add-tab'].dispatch('click');
  instance.ids['left-text'].value = 'second left';
  instance.ids['right-text'].value = 'second right';
  instance.ids['right-text'].dispatch('input');

  const tabs = instance.ids['tab-list'].children;
  tabs.forEach((tab, index) => {
    tab.left = index * 104;
  });
  tabs[1].dispatch('pointerdown', { clientX: 110 });
  instance.window.dispatch('pointermove', {
    clientX: 0,
    preventDefault() {},
  });
  instance.window.dispatch('pointerup', {});

  const restored = app(storage);
  assert.deepEqual(
    restored.ids['tab-list'].children.map((tab) => tab.children[0].textContent),
    ['Tab 2', 'Tab 1'],
  );
  assert.equal(restored.ids['tab-list'].children[0].className, 'tab active');
  assert.equal(restored.ids['left-text'].value, 'second left');
  assert.equal(restored.ids['right-text'].value, 'second right');
});

test('rename a tab by double click and restore the new name', () => {
  const storage = memoryStorage();
  const instance = app(storage);
  const tab = instance.ids['tab-list'].children[0];
  const label = tab.children[0];

  tab.dispatch('pointerdown', { clientX: 20, target: label });
  instance.window.dispatch('pointerup', {});
  label.dispatch('dblclick');

  const input = label.replacement;
  assert.equal(input.tagName, 'INPUT');
  assert.equal(tab.pointerCaptureCount, undefined);
  input.value = 'Comparison';
  input.dispatch('keydown', { key: 'Enter' });

  const restored = app(storage);
  assert.equal(restored.ids['tab-list'].children[0].children[0].textContent, 'Comparison');
});

test('cancel a tab rename without changing its saved name', () => {
  const storage = memoryStorage();
  const instance = app(storage);
  const label = instance.ids['tab-list'].children[0].children[0];

  label.dispatch('dblclick');
  const input = label.replacement;
  input.value = 'Cancelled';
  input.dispatch('keydown', { key: 'Escape' });

  const restored = app(storage);
  assert.equal(restored.ids['tab-list'].children[0].children[0].textContent, 'Tab 1');
});

test('close an inactive tab without changing the active tab', () => {
  const storage = memoryStorage();
  const instance = app(storage);
  instance.ids['add-tab'].dispatch('click');
  instance.ids['left-text'].value = 'second left';
  instance.ids['left-text'].dispatch('input');

  instance.ids['tab-list'].children[0].children[1].dispatch('click');

  const restored = app(storage);
  assert.deepEqual(
    restored.ids['tab-list'].children.map((tab) => tab.children[0].textContent),
    ['Tab 2'],
  );
  assert.equal(restored.ids['left-text'].value, 'second left');
  assert.equal(restored.ids['tab-list'].children[0].className, 'tab active');
});

test('close the active tab and select an adjacent tab', () => {
  const storage = memoryStorage();
  const instance = app(storage);
  instance.ids['add-tab'].dispatch('click');
  instance.ids['add-tab'].dispatch('click');
  instance.ids['tab-list'].children[1].dispatch('click');
  instance.ids['left-text'].value = 'middle left';
  instance.ids['left-text'].dispatch('input');

  instance.ids['tab-list'].children[1].children[1].dispatch('click');

  const restored = app(storage);
  assert.deepEqual(
    restored.ids['tab-list'].children.map((tab) => tab.children[0].textContent),
    ['Tab 1', 'Tab 3'],
  );
  assert.equal(restored.ids['tab-list'].children[1].className, 'tab active');
  assert.equal(restored.ids['left-text'].value, '');
});

test('create a default tab after closing the final tab', () => {
  const storage = memoryStorage();
  const instance = app(storage);
  instance.ids['left-text'].value = 'temporary';
  instance.ids['left-text'].dispatch('input');

  instance.ids['tab-list'].children[0].children[1].dispatch('click');

  const restored = app(storage);
  assert.deepEqual(
    restored.ids['tab-list'].children.map((tab) => tab.children[0].textContent),
    ['Tab 1'],
  );
  assert.equal(restored.ids['left-text'].value, '');
  assert.equal(restored.ids['right-text'].value, '');
});

test('ignore invalid saved tab data', () => {
  const warnings = [];
  const instance = app(memoryStorage({ 'tgdiff.tabs': '{bad json' }), warnings);

  assert.deepEqual(
    instance.ids['tab-list'].children.map((tab) => tab.children[0].textContent),
    ['Tab 1'],
  );
  assert.equal(instance.ids['left-text'].value, '');
  assert.equal(instance.ids['right-text'].value, '');
  assert.equal(warnings.length, 1);
});
