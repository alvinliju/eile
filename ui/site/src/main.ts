import { attributesModule, eventListenersModule, h, init, type VNode } from 'snabbdom';
import { cycleDay, includes, monthDays, periods, today, type Period } from '@eile/cycle';
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource/fraunces/latin-700.css';
import './style.css';

// Keep the original key so the rename preserves existing browser records.
const key = 'orbit.periods.v1';
const patch = init([attributesModule, eventListenersModule]);
let root: VNode | Element = document.querySelector('#app')!;
let entries: Period[] = [];
let history = false;
let month = today();
let error = '';

const format = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
const full = (day: string) => format(day, { dateStyle: 'long' });
const short = (day: string) => format(day, { dateStyle: 'medium' });
const message = (e: unknown) => e instanceof Error ? e.message : 'Could not save changes.';
const dialog = () => document.querySelector('dialog')!;

function load() {
  try {
    entries = periods(JSON.parse(localStorage.getItem(key) ?? '[]'));
    error = '';
  } catch {
    entries = [];
    error = 'Cannot read local data. Check browser storage before logging.';
  }
  render();
}

function save(next: Period[]) {
  try {
    const checked = periods(next);
    localStorage.setItem(key, JSON.stringify(checked));
    entries = checked;
    dialog().close();
    render();
  } catch (e) {
    dialog().querySelector('[role=alert]')!.textContent = message(e);
  }
}

function button(text: string, cls: string, click: () => void, attrs = {}) {
  return h('button', { attrs: { type: 'button', class: cls, ...attrs }, on: { click } }, text);
}

function show(title: string, content: VNode[]) {
  const modal = dialog();
  const container = document.createElement('section');
  modal.replaceChildren(container);
  patch(container, h('section', [
    h('div', { attrs: { class: 'flex items-center justify-between mb-5' } }, [
      h('h2#title', title), button('×', 'arrow', () => modal.close(), { 'aria-label': 'Close' }),
    ]), ...content, h('p.error', { attrs: { role: 'alert' } }),
  ]));
  modal.showModal();
}

function edit(day: string, record?: Period) {
  const others = entries.filter(p => p !== record);
  const field = (label: string, name: string, value = '') => h('label', [label,
    h('input', { attrs: { type: 'date', name, value, required: name === 'start', max: today(), min: '0001-01-01' } }),
  ]);
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const data = new FormData(event.target as HTMLFormElement);
    const start = String(data.get('start'));
    const end = String(data.get('end') || '');
    save([...others, end ? { start, end } : { start }]);
  };
  show(record ? 'Edit period' : 'Log period', [
    h('form', { attrs: { class: 'grid gap-4' }, on: { submit } }, [
      field('Start date', 'start', record?.start ?? day),
      field('End date (optional)', 'end', record?.end),
      h('button.primary', { attrs: { type: 'submit' } }, 'Save period'),
      ...(record ? [button('Delete period', 'danger', () => {
        if (confirm('Delete the period starting ' + full(record.start) + '?')) save(others);
      })] : []),
    ]),
  ]);
}

function dataPanel() {
  function download() {
    const file = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    link.download = 'eile.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  async function restore(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const imported = periods(JSON.parse(await file.text()));
      if (confirm('Replace all local records with ' + imported.length + ' entries from this file?')) save(imported);
    } catch {
      dialog().querySelector('[role=alert]')!.textContent = 'Could not read this file. Choose a valid Eile export.';
    }
    input.value = '';
  }
  show('Your data', [
    h('p', { attrs: { class: 'mb-5' } }, 'Dates stay in this browser. Clearing site data removes them. Local records and exported files are unencrypted. Keep your copy somewhere private.'),
    button('Download JSON', 'primary w-full', download, { disabled: !!error }),
    h('label', { attrs: { class: 'block mt-5' } }, ['Restore from JSON', h('input', { attrs: { type: 'file', accept: '.json' }, on: { change: restore } })]),
    ...(!error && entries.length ? [button('Delete all records', 'danger mt-5 w-full', () => {
      if (confirm('Permanently delete all Eile records from this browser?')) save([]);
    })] : []),
  ]);
}

function calendar(date: string) {
  const days = monthDays(month);
  function move(n: number) {
    month = n ? monthDays(month, n)[0] : date;
    render();
  }
  return h('section.paper', { attrs: { 'aria-label': 'Period calendar' } }, [
    h('div', { attrs: { class: 'flex items-center justify-between gap-2' } }, [
      h('h2', { attrs: { 'aria-live': 'polite' } }, format(days[0], { month: 'long', year: 'numeric' })),
      h('div', { attrs: { class: 'flex items-center' } }, [
        button('‹', 'arrow', () => move(-1), { 'aria-label': 'Previous month' }),
        button('›', 'arrow', () => move(1), { 'aria-label': 'Next month', disabled: days.at(-1)! >= date }),
      ]),
    ]),
    h('div', { attrs: { class: 'days grid grid-cols-7' } }, [
      ...['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => h('span', d)),
      ...Array.from({ length: new Date(days[0]).getUTCDay() }, () => h('i')),
      ...days.map(day => {
        const p = entries.find(item => includes(item, day));
        return button(String(+day.slice(-2)), 'day' + (p ? ' logged' : '') + (day === date ? ' now' : ''),
          () => edit(day, p), {
            'aria-label': (p ? 'Edit period, ' : 'Log period, ') + full(day),
            disabled: day > date || !!error, 'aria-current': day === date ? 'date' : false,
          });
      }),
    ]),
    h('div', { attrs: { class: 'legend flex items-center gap-5' } }, [
      h('span', 'Today'), h('span', 'Period'), button('Go to today', 'ml-auto underline-offset-4 hover:underline', () => move(0)),
    ]),
  ]);
}

function timeline() {
  return h('section.paper', [
    h('h2', 'History'),
    h('div.records', entries.length ? entries.map(p =>
      button(short(p.start) + (p.end ? ' – ' + short(p.end) : ' · Start only'), 'record', () => edit(p.start, p))
    ) : [h('p', 'Your logged periods will appear here.')]),
  ]);
}

function render() {
  const date = today();
  const last = entries[0];
  const current = entries.find(p => includes(p, date));
  function tab(label: string, isHistory: boolean) {
    return button(label, 'tab', () => { history = isHistory; render(); }, { 'aria-pressed': String(isHistory === history) });
  }
  root = patch(root, h('div#app', [
    h('header', { attrs: { class: 'flex items-center' } }, [
      h('a', { attrs: { class: 'brand flex items-center', href: '/', 'aria-label': 'Eile home' } }, [h('img', { attrs: { src: '/mark.svg', alt: '' } }), 'Eile']),
      h('nav', { attrs: { class: 'flex items-center' } }, [tab('Calendar', false), tab('History', true)]),
      button('Your data', 'data ml-auto', dataPanel),
    ]),
    h('main', [
      h('section', { attrs: { class: 'summary text-center' } }, [
        h('img.planet', { attrs: { src: '/planet.svg', alt: '' } }),
        h('div.eyebrow', format(date, { weekday: 'long', month: 'short', day: 'numeric' })),
        h('h1', last ? 'Cycle day ' + cycleDay(last.start, date) : 'Your cycle'),
        h('p', error || (last ? 'Last period started ' + short(last.start) : 'Log your first period to start tracking.')),
        button(current ? 'Edit period' : 'Log period', 'primary log', () => edit(date, current), { disabled: !!error }),
      ]),
      history ? timeline() : calendar(date),
    ]),
    h('footer', { attrs: { class: 'flex items-center justify-center' } }, [h('span.device'), 'Stored in this browser · Unencrypted']),
  ]));
}

load();
window.addEventListener('storage', e => { if (e.key === key || !e.key) { dialog().close(); load(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !dialog().open) load(); });
