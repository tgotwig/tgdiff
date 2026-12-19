const { invoke } = window.__TAURI__.core;

const leftInput = document.getElementById('left-text');
const rightInput = document.getElementById('right-text');
const status = document.getElementById('status');
const rows = document.getElementById('rows');
const tabList = document.getElementById('tab-list');
const addTabButton = document.getElementById('add-tab');
const wrapToggle = document.getElementById('wrap');

const PROMPT = 'Paste text into both boxes to compare.';
const STORAGE_KEY = 'tgdiff.tabs';
const restored = loadTabs();
const tabs = restored.tabs;
let activeTab = restored.activeTab;
let draggedTab = null;
let previewIndex = null;
let draggedElement = null;
let dragStartX = 0;
let draggedOffset = 0;
let dragRects = [];
let dragPointerId = null;
let suppressClick = false;

/** Copies the visible texts into the active tab so they survive a tab switch. */
function saveActiveTab() {
  tabs[activeTab].left = leftInput.value;
  tabs[activeTab].right = rightInput.value;
  saveTabs();
}

/** Loads a valid saved tab session, or returns an empty first tab. */
function loadTabs() {
  const fallback = { tabs: [{ name: 'Tab 1', left: '', right: '' }], activeTab: 0 };
  let saved;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    console.warn('Could not load saved tgdiff tabs.', error);
    return fallback;
  }
  if (!saved) return fallback;
  let session;
  try {
    session = JSON.parse(saved);
  } catch (error) {
    console.warn('Ignoring invalid saved tgdiff tabs.', error);
    return fallback;
  }
  const validTabs = Array.isArray(session?.tabs)
    && session.tabs.length > 0
    && session.tabs.every((tab) => (
      typeof tab?.name === 'string'
      && typeof tab?.left === 'string'
      && typeof tab?.right === 'string'
    ));
  if (!validTabs) {
    console.warn('Ignoring saved tgdiff tabs with an invalid shape.');
    return fallback;
  }
  const activeTab = Number.isInteger(session.activeTab)
    && session.activeTab >= 0
    && session.activeTab < session.tabs.length
    ? session.activeTab
    : 0;
  return { tabs: session.tabs, activeTab };
}

/** Saves tab names, text, order, and active position to the local WebView profile. */
function saveTabs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ tabs, activeTab }));
  } catch (error) {
    console.error('Could not save tgdiff tabs.', error);
  }
}

/** Renders the tab strip; double-clicking a name starts renaming it. */
function renderTabs() {
  tabList.replaceChildren(...tabs.map((tab, index) => {
    const el = document.createElement('div');
    el.className = index === activeTab ? 'tab active' : 'tab';
    el.dataset.index = index;
    const label = document.createElement('span');
    label.className = 'tab-name';
    label.textContent = tab.name;
    label.title = 'Double-click to rename';
    label.addEventListener('dblclick', () => startRename(index, label));
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'tab-close';
    close.textContent = '×';
    close.title = `Close ${tab.name}`;
    close.addEventListener('pointerdown', (event) => event.stopPropagation());
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      closeTab(index);
    });
    el.addEventListener('click', () => {
      if (!suppressClick) switchTab(index);
    });
    el.addEventListener('pointerdown', (event) => startTabDrag(event, index));
    el.append(label, close);
    return el;
  }));
}

/** Starts dragging a tab and stores its position as the drag source. */
function startTabDrag(event, index) {
  if (event.button !== 0 || event.target?.closest('.tab-close, input')) return;
  draggedTab = index;
  draggedElement = event.currentTarget;
  dragPointerId = event.pointerId;
  previewIndex = index;
  dragStartX = event.clientX;
  draggedOffset = 0;
  dragRects = Array.from(tabList.children, (tab) => tab.getBoundingClientRect());
  suppressClick = false;
  window.addEventListener('pointermove', moveTabDrag);
  window.addEventListener('pointerup', dropTab, { once: true });
  window.addEventListener('pointercancel', cancelTabDrag, { once: true });
}

/** Slides the dragged tab and makes room at the pointer's destination. */
function moveTabDrag(event) {
  if (draggedTab === null) return;
  draggedOffset = event.clientX - dragStartX;
  if (Math.abs(draggedOffset) < 5 && !draggedElement.classList.contains('dragging')) return;
  event.preventDefault();
  if (!draggedElement.classList.contains('dragging')) {
    draggedElement.setPointerCapture(dragPointerId);
  }
  suppressClick = true;
  draggedElement.classList.add('dragging');
  const tabs = Array.from(tabList.children);
  let destination = tabs.length;
  for (const [index, rect] of dragRects.entries()) {
    if (event.clientX < rect.left + rect.width / 2) {
      destination = index;
      break;
    }
  }
  if (draggedTab < destination) destination -= 1;
  if (destination !== previewIndex) clearDropPreview();
  previewIndex = destination;
  previewTabPositions();
}

/** Moves the dragged tab to the requested side of the target tab. */
function dropTab() {
  if (draggedTab === null) return;
  const changed = draggedTab !== previewIndex;
  if (!changed) {
    finishTabDrag();
    return;
  }
  saveActiveTab();
  const active = tabs[activeTab];
  const [moved] = tabs.splice(draggedTab, 1);
  tabs.splice(previewIndex, 0, moved);
  activeTab = tabs.indexOf(active);
  saveTabs();
  finishTabDrag();
  renderTabs();
}

/** Slides neighboring tabs aside to reveal the dragged tab's proposed position. */
function previewTabPositions() {
  const elements = Array.from(tabList.children);
  const gap = Number.parseFloat(getComputedStyle(tabList).gap) || 0;
  const width = draggedElement.offsetWidth + gap;
  draggedElement.style.transform = `translateX(${draggedOffset}px)`;
  for (const [index, tab] of elements.entries()) {
    if (index === draggedTab) continue;
    const shift = draggedTab < previewIndex
      ? (index > draggedTab && index <= previewIndex ? -width : 0)
      : (index >= previewIndex && index < draggedTab ? width : 0);
    tab.style.transform = shift ? `translateX(${shift}px)` : '';
  }
}

/** Clears drag styling and ignores the click that may follow a drag. */
function finishTabDrag() {
  const wasDragging = draggedElement?.classList.contains('dragging') ?? false;
  draggedElement?.classList.remove('dragging');
  draggedTab = null;
  previewIndex = null;
  draggedElement = null;
  dragPointerId = null;
  dragRects = [];
  clearDropPreview();
  window.removeEventListener('pointermove', moveTabDrag);
  window.removeEventListener('pointerup', dropTab);
  window.removeEventListener('pointercancel', cancelTabDrag);
  suppressClick = wasDragging;
  if (suppressClick) {
    setTimeout(() => {
      suppressClick = false;
    }, 0);
  }
}

/** Removes insertion styling and animated offsets from all tabs. */
function clearDropPreview() {
  for (const tab of tabList.children) {
    tab.classList.remove('drop-before', 'drop-after');
    tab.style.transform = '';
  }
}

/** Cancels a pointer drag without changing tab order. */
function cancelTabDrag() {
  finishTabDrag();
}

/** Makes a different tab active, restoring its texts and comparing them. */
function switchTab(index) {
  if (index === activeTab) return;
  saveActiveTab();
  activeTab = index;
  saveTabs();
  leftInput.value = tabs[index].left;
  rightInput.value = tabs[index].right;
  renderTabs();
  compare();
}

/** Opens a new empty tab and makes it active. */
function addTab() {
  saveActiveTab();
  tabs.push({ name: `Tab ${tabs.length + 1}`, left: '', right: '' });
  switchTab(tabs.length - 1);
}

/** Closes a tab and creates a fresh default tab when no tabs remain. */
function closeTab(index) {
  saveActiveTab();
  const closedActiveTab = index === activeTab;
  tabs.splice(index, 1);
  if (index < activeTab) activeTab -= 1;
  if (!tabs.length) {
    tabs.push({ name: 'Tab 1', left: '', right: '' });
    activeTab = 0;
  } else if (closedActiveTab) {
    activeTab = Math.min(index, tabs.length - 1);
  }
  leftInput.value = tabs[activeTab].left;
  rightInput.value = tabs[activeTab].right;
  saveTabs();
  renderTabs();
  compare();
}

/** Replaces a tab name label with a text field; Enter or blur saves, Escape cancels. */
function startRename(index, label) {
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'tab-rename';
  input.value = tabs[index].name;
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const name = input.value.trim();
    if (save && name) tabs[index].name = name;
    if (save && name) saveTabs();
    renderTabs();
  };
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') finish(true);
    if (event.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  label.replaceWith(input);
  input.focus();
  input.select();
}

/** Compares the active tab's texts and renders the result. */
async function compare() {
  saveActiveTab();
  const { left, right } = tabs[activeTab];
  if (!left && !right) {
    clear();
    status.textContent = PROMPT;
    return;
  }
  const view = await invoke('compare_text', { left, right });
  render(view);
}

/** Renders a comparison view as aligned side-by-side rows. */
function render(view) {
  clear();
  for (const block of view.blocks) {
    const count = Math.max(block.left.length, block.right.length);
    for (let i = 0; i < count; i++) {
      const row = document.createElement('tr');
      row.className = block.kind;
      row.append(cell(block.left[i], 'left'), cell(block.right[i], 'right'));
      rows.append(row);
    }
  }
  status.textContent = view.identical
    ? 'Files are identical.'
    : `${view.difference_count} difference(s).`;
}

/** Builds one table cell for a line, or an empty cell when the side has no line. */
function cell(line, side) {
  const td = document.createElement('td');
  td.className = line ? side : `${side} empty`;
  if (line) {
    const number = document.createElement('span');
    number.className = 'no';
    number.textContent = line.number;
    td.append(number);
    for (const segment of line.segments) {
      if (segment.changed) {
        const mark = document.createElement('mark');
        mark.textContent = segment.text;
        td.append(mark);
      } else {
        td.append(segment.text);
      }
    }
  }
  return td;
}

/** Clears the comparison rows. */
function clear() {
  rows.replaceChildren();
}

/** Toggles line wrapping in the comparison table to match the Wrap checkbox. */
function applyWrap() {
  document.body.classList.toggle('wrap', wrapToggle.checked);
}

leftInput.addEventListener('input', compare);
rightInput.addEventListener('input', compare);
addTabButton.addEventListener('click', addTab);
wrapToggle.addEventListener('change', applyWrap);
applyWrap();
leftInput.value = tabs[activeTab].left;
rightInput.value = tabs[activeTab].right;
renderTabs();
compare();
