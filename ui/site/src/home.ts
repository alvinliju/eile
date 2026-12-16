/// <reference types="vite/client" />
import '@fontsource-variable/dm-sans/index.css';
import '@fontsource/fraunces/latin-700.css';
import '@fontsource/fraunces/latin-600-italic.css';
import './home.css';

// An illustrated March with fictional dates, independent of the tracker.
const grid = document.querySelector('.dates')!;
for (const day of [...'SMTWTFS', ...Array.from({ length: 31 }, (_, i) => i + 1)]) {
  const cell = document.createElement('span');
  cell.textContent = String(day);
  if (typeof day === 'number' && day >= 9 && day <= 13) cell.className = 'period';
  if (day === 24) cell.className = 'today';
  grid.append(cell);
}

for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-panel]')) {
  const panel = document.getElementById(button.dataset.panel!) as HTMLDialogElement;
  button.onclick = () => {
    panel.showModal();
    if (panel.id === 'source' && !code.textContent) void readFile();
  };
  panel.onclick = e => { if (e.target === panel) panel.close(); };
}

// Keep the source viewer local. Only the selected file is fetched.
const files = import.meta.glob<string>([
  '../../../README.md', '../../../package.json', '../../../pnpm-workspace.yaml',
  '../../../tsconfig.json', '../../../pnpm-lock.yaml', '../../../.gitignore',
  '../../cycle/{package.json,*.test.ts,src/*.ts}', '../{index.html,app/index.html,package.json,vite.config.ts}',
  '../src/*.{ts,css}', '../public/*.svg',
], { query: '?raw', import: 'default' });
// Vite omits the importing module from glob results.
files['./home.ts'] = () => import('./home.ts?raw').then(m => m.default);
const select = document.querySelector('select')!;
const code = document.querySelector('code')!;
for (const path of Object.keys(files)) {
  const name = new URL(path, 'file:///ui/site/src/').pathname.slice(1);
  select.add(new Option(name, path, false, name === 'README.md'));
}
async function readFile() {
  const path = select.value;
  code.textContent = 'Loading…';
  try {
    const contents = await files[path]();
    if (select.value === path) {
      code.textContent = contents;
      code.parentElement!.scrollTop = 0;
      code.parentElement!.scrollLeft = 0;
    }
  } catch {
    code.textContent = 'Could not load this file. Try reloading the page.';
  }
}
select.onchange = readFile;
