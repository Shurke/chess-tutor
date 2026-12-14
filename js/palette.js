// Командная палитра (⌘K / Ctrl+K / «/»): быстрый переход к любому уроку, набору задач или действию.
// Список строится один раз при открытии; поиск только прячет/показывает готовые строки — без перерисовки.
const norm = (s) => s.toLowerCase().replace(/ё/g, 'е');

export function createPalette({ items, onClose }) {
  const root = document.createElement('div');
  root.id = 'palette';
  root.hidden = true;
  root.innerHTML = `
    <div class="pal-box" role="dialog" aria-modal="true" aria-label="Поиск">
      <div class="pal-search">
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input id="pal-input" type="text" placeholder="Урок, задачи или действие…" autocomplete="off" spellcheck="false" enterkeyhint="go">
        <kbd>Esc</kbd>
      </div>
      <div class="pal-list" role="listbox"></div>
      <p class="pal-empty" hidden>Ничего не нашлось</p>
    </div>`;
  document.body.append(root);
  const input = root.querySelector('input');
  const list = root.querySelector('.pal-list');
  const empty = root.querySelector('.pal-empty');
  let rows = [], visible = [], active = 0, back = null;

  function build() {
    list.textContent = '';
    rows = [];
    let group = null;
    for (const it of items()) {
      if (it.group !== group) {
        group = it.group;
        const h = document.createElement('div');
        h.className = 'pal-group';
        h.textContent = group;
        list.append(h);
        rows.push({ head: h, group });
      }
      const el = document.createElement('button');
      el.className = 'pal-item';
      el.setAttribute('role', 'option');
      el.innerHTML = `<span class="pal-ico">${it.icon || ''}</span><span class="pal-t">${it.title}</span>${it.hint ? `<span class="pal-hint">${it.hint}</span>` : ''}`;
      el.onclick = () => run(it);
      el.onpointermove = () => setActive(visible.indexOf(el));
      list.append(el);
      rows.push({ el, it, key: norm(`${it.title} ${it.keywords || ''} ${it.group}`) });
    }
  }

  function filter() {
    const words = norm(input.value.trim()).split(/\s+/).filter(Boolean);
    visible = [];
    const shownGroups = new Set();
    for (const r of rows) {
      if (r.head) continue;
      const ok = words.every((w) => r.key.includes(w));
      r.el.hidden = !ok;
      if (ok) { visible.push(r.el); shownGroups.add(r.it.group); }
    }
    for (const r of rows) if (r.head) r.head.hidden = !shownGroups.has(r.group);
    empty.hidden = visible.length > 0;
    setActive(0);
  }

  function setActive(i) {
    if (i < 0 || !visible.length) return;
    visible[active]?.classList.remove('on');
    active = Math.min(i, visible.length - 1);
    const el = visible[active];
    el.classList.add('on');
    el.scrollIntoView({ block: 'nearest' });
  }

  function run(it) {
    close();
    it.run();
  }

  function open() {
    if (!root.hidden) return;
    back = document.activeElement;
    build();
    input.value = '';
    root.hidden = false;
    root.classList.remove('closing');
    filter();
    input.focus({ preventScroll: true });
  }

  function close() {
    if (root.hidden) return;
    root.classList.add('closing');
    setTimeout(() => { root.hidden = true; root.classList.remove('closing'); }, 110);
    back?.focus?.({ preventScroll: true });
    onClose?.();
  }

  input.addEventListener('input', filter);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % Math.max(1, visible.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((active - 1 + visible.length) % Math.max(1, visible.length)); }
    else if (e.key === 'Enter') { e.preventDefault(); visible[active]?.click(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    e.stopPropagation();
  });
  root.addEventListener('click', (e) => { if (e.target === root) close(); });

  return { open, close, get isOpen() { return !root.hidden; } };
}
