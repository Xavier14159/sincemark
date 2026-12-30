import { createHash } from 'node:crypto';

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function escape(value) {
  // Show invisible direction overrides explicitly, even inside source lines.
  return String(value).replace(/[&<>"']/g, c => entities[c])
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,
      c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function label(value) {
  return escape(value).replace(/\n/g, '\\n').replace(/\t/g, '\\t');
}

function totals({ additions, deletions }) {
  return `<span class="totals"><span class="plus">+${escape(additions)}</span> <span class="minus">−${escape(deletions)}</span></span>`;
}

function diffTable(file) {
  if (file.binary) return '<p class="note">Binary file · No text preview available.</p>';

  const rows = [];
  const modes = [];
  let before, after;
  for (const line of file.diff.split(/\r?\n/)) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
      rows.push(`<tr class="hunk"><td colspan="4">${escape(line)}</td></tr>`);
    } else if (before === undefined) {
      if (/^(old|new) mode \d+$/.test(line)) modes.push(line);
    } else if (line.startsWith('\\')) {
      rows.push(`<tr class="marker"><td colspan="4">${escape(line)}</td></tr>`);
    } else if (/^[ +\-]/.test(line)) {
      const sign = line[0];
      const kind = sign === '+' ? 'add' : sign === '-' ? 'del' : 'context';
      rows.push(`<tr class="${kind}"><td>${sign === '+' ? '' : before++}</td><td>${sign === '-' ? '' : after++}</td><td>${sign}</td><td>${escape(line.slice(1))}</td></tr>`);
    }
  }
  const mode = modes.length ? `<p class="note">${escape(modes.join(' → '))}</p>` : '';
  if (!rows.length) {
    return mode || (file.status === 'modified'
      ? '<p class="note">No line changes to display.</p>'
      : '<p class="note">Empty file · No lines to display.</p>');
  }
  return `${mode}<div class="scroll" tabindex="0" role="region" aria-label="Diff for ${label(file.path)}">
    <table aria-label="Line changes">
      <thead class="sr"><tr><th>Before</th><th>After</th><th>Change</th><th>Content</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
  </div>`;
}

function badge(status) {
  const kind = ['added', 'modified', 'deleted'].includes(status) ? status : 'changed';
  return `<span class="badge ${kind}">${kind}</span>`;
}

function fileCard(file, i) {
  return `<details open id="file-${i}">
    <summary><bdi>${label(file.path)}</bdi>${badge(file.status)}${totals(file)}</summary>
    ${diffTable(file)}
  </details>`;
}

function fileLink(file, i) {
  return `<a href="#file-${i}" data-status="${label(file.status)}">
    <span class="symbol ${label(file.status)}" aria-label="${label(file.status)}">${label(file.status.charAt(0).toUpperCase())}</span>
    <bdi>${label(file.path)}</bdi>${totals(file)}
  </a>`;
}

// Keep user-controlled text out of the executable code and the stylesheet.
const script = `
const search = document.querySelector('#search');
const statusFilter = document.querySelector('#status');
const links = Array.from(document.querySelectorAll('nav a'));
const cards = Array.from(document.querySelectorAll('details'));
const fold = document.querySelector('#fold');
const expand = document.querySelector('#expand');
const wrap = document.querySelector('#wrap');

function filter() {
  const term = search.value.trim().toLowerCase();
  let count = 0;
  links.forEach((link, i) => {
    const matches = (!statusFilter.value || statusFilter.value === link.dataset.status)
      && link.querySelector('bdi').textContent.toLowerCase().includes(term);
    cards[i].hidden = link.hidden = !matches;
    if (matches) count++;
  });
  document.querySelector('#count').textContent = count + ' of ' + links.length;
  document.querySelector('#no-results').hidden = count > 0;
  expand.disabled = fold.disabled = count === 0;
}
if (search) {
  search.addEventListener('input', filter);
  statusFilter.addEventListener('change', filter);
  document.querySelector('#reset').addEventListener('click', () => {
    search.value = statusFilter.value = '';
    filter();
    search.focus();
  });
  links.forEach((link, i) => link.addEventListener('click', () => {
    cards[i].open = true;
    cards[i].querySelector('summary').focus({ preventScroll: true });
  }));
  fold.addEventListener('click', () => cards.forEach(card => { if (!card.hidden) card.open = false; }));
  expand.addEventListener('click', () => cards.forEach(card => { if (!card.hidden) card.open = true; }));
  wrap.addEventListener('click', () => {
    wrap.setAttribute('aria-pressed', document.body.classList.toggle('wrap'));
  });
  filter();
  document.body.classList.add('interactive');
}
`;

const style = `
*{box-sizing:border-box}
:root{--ink:#192a37;--sub:#526577;--rule:#d9e0e6;--accent:#09675f;--mono:ui-monospace,"SFMono-Regular",Consolas,"Liberation Mono",monospace}
body{margin:0;background:#f5f7f9;color:var(--ink);font:15px/1.5 system-ui,sans-serif}
[hidden],body:not(.interactive) .tools{display:none!important}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
:focus-visible{outline:3px solid #1578cc;outline-offset:-3px}
main,.bar{width:min(1480px,94%);margin:auto}
header{background:#122734;color:white}
.bar,.brand,.intro,.meta,.tools,.heading,summary,nav a,.totals{display:flex;align-items:center;gap:12px}
.bar,.intro,.heading{justify-content:space-between}
.bar{height:60px}
.brand{font-size:19px;letter-spacing:-.6px;font-weight:700;gap:8px}
.bar small{font-size:13px;color:#c3d9e3}
.intro{flex-wrap:wrap;padding:30px 0 26px}
.intro>div{min-width:0}
h1,h2,p{margin:0}
h1{font-size:clamp(24px,3vw,33px);letter-spacing:-.04em;line-height:1.25;overflow-wrap:anywhere}
.since{color:var(--sub);margin-top:5px;font-size:14px}
.meta{flex-wrap:wrap;font-size:16px;font-weight:600}
.meta .totals{padding-left:14px;border-left:1px solid #bccad2}
.totals{font:600 13px var(--mono);gap:8px;white-space:nowrap}
.intro .totals{font-size:18px;gap:14px}
.plus{color:#09653b}
.minus{color:#ae303c}
.workspace{display:grid;grid-template-columns:clamp(240px,24vw,340px) minmax(0,1fr);gap:22px;align-items:start;padding-bottom:48px}
aside,details,.empty{border:1px solid var(--rule);border-radius:10px;background:white;box-shadow:0 2px 4px #192a3705}
aside{position:sticky;top:16px;max-height:calc(100vh - 32px);display:flex;flex-direction:column;overflow:hidden}
.heading{padding:15px 16px 12px}
h2{font-size:15px;letter-spacing:-.02em}
#count{font-size:12px;color:var(--sub);font-variant-numeric:tabular-nums}
.tools{gap:6px;flex-wrap:wrap}
aside .tools{padding:0 12px 13px}
input,select,button{min-width:0;background:white;border:1px solid #cbd5de;color:var(--ink);border-radius:6px;padding:7px 10px;font:500 13px/1.4 system-ui,sans-serif}
input{flex:1 1 104px}
select{flex:1 0 98px}
button,select,summary{cursor:pointer}
button:hover,select:hover,nav a:hover,summary:hover{background:#f0f5f8}
button[aria-pressed=true]{color:var(--accent);border-color:#76bcb6;background:#e3f8f4}
button:disabled{opacity:.55}
nav{overflow:auto;border-top:1px solid var(--rule);padding:6px}
nav a{gap:8px;padding:10px 7px;border-radius:6px;color:inherit;text-decoration:none;font:13px/1.45 var(--mono)}
nav .totals{font-size:11px;gap:5px}
bdi{white-space:pre-wrap;overflow-wrap:anywhere;flex:1;min-width:0}
.symbol,.badge{padding:3px 7px;border-radius:5px;font:600 12px/1.35 system-ui,sans-serif;text-transform:capitalize}
.symbol{padding:2px 0;width:20px;text-align:center;font:600 12px/16px var(--mono)}
.added{background:#dcf6e7;color:#13603a}
.modified{background:#e2efff;color:#23579b}
.deleted{background:#ffe5e7;color:#a42438}
section>.tools{margin-bottom:12px}
#wrap{margin-left:auto}
details{scroll-margin-top:16px;margin-bottom:16px;overflow:hidden}
details:target{border-color:#429c93;box-shadow:0 0 0 2px #9ce1da66}
summary{padding:15px;font:600 14px/1.45 var(--mono)}
summary::-webkit-details-marker{display:none}
summary:before{content:"";width:7px;height:7px;transform:rotate(-45deg);border:solid var(--sub);border-width:0 2px 2px 0;margin:0 3px}
details[open] summary:before{transform:translateY(-2px) rotate(45deg)}
.note,.scroll{border-top:1px solid var(--rule)}
.note,.empty{color:var(--sub);padding:20px;font-size:14px;text-align:center}
.empty{padding:50px 18px}
.empty h2{font-size:20px;color:var(--ink)}
.empty p,.empty button{margin-top:8px}
.scroll{overflow:auto}
table{width:100%;border-collapse:collapse;white-space:pre;tab-size:4;font:13px/1.65 var(--mono)}
td{vertical-align:top;padding:0 12px 0 2px}
td:not(:last-child){width:1%;text-align:right;padding:0 9px;color:#526272;background:#16293808;user-select:none}
td:nth-child(3){padding:0 8px;background:none;font-weight:bold}
.hunk td,.marker td{padding:6px 12px;background:#edf3fa;color:#3e5c7e}
.marker td{background:#f7f8f9;color:var(--sub);font-style:italic}
.add{background:#e2f9ec}
.del{background:#ffebec}
.add td:not(:last-child){background:#ccf2de;color:#12653c}
.del td:not(:last-child){background:#ffdbdd;color:#993040}
.wrap td:last-child{white-space:pre-wrap;overflow-wrap:anywhere}
@media(max-width:780px){
  .workspace{grid-template-columns:minmax(0,1fr);gap:14px}
  aside{position:static;max-height:none}
  nav{max-height:180px}
  .intro{padding:20px 0}
  summary{padding:12px 9px;gap:7px;font-size:12px}
  td:not(:last-child){padding:0 5px}
  .badge,.totals{font-size:11px}
  .tools button{font-size:12px;padding:7px}
}
@media print{
  aside,.tools{display:none}
  .workspace{display:block}
  .scroll{overflow:visible}
  td:last-child{white-space:pre-wrap;overflow-wrap:anywhere}
}
`;

function digest(source) {
  return createHash('sha256').update(source).digest('base64');
}

export function renderReport({ name, startedAt, files, skipped }) {
  const total = { additions: 0, deletions: 0 };
  for (const file of files) {
    total.additions += file.additions;
    total.deletions += file.deletions;
  }
  const title = label(name);
  const date = label(startedAt).replace('T', ' ').replace(/(?:\.\d+)?Z$/, ' UTC');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'sha256-${digest(style)}'; script-src 'sha256-${digest(script)}'">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title} · SinceMark</title>
  <style>${style}</style>
</head>
<body>
  <header><div class="bar">
    <div class="brand"><svg aria-hidden="true" width="27" height="27" viewBox="0 0 28 28" fill="none">
      <path d="M3 23V5h21l-6 6H9v12z" fill="#5bdfbf"/><path d="M13 15h11l-6 6h-5z" fill="#e0fff7"/>
    </svg>SinceMark</div>
    <small>Offline change report</small>
  </div></header>
  <main>
    <div class="intro">
      <div><h1><bdi>${title}</bdi></h1><p class="since">Changes since ${date}</p></div>
      <div class="meta">${files.length} ${files.length === 1 ? 'file' : 'files'} changed
        ${totals(total)}${skipped ? `<small>${escape(skipped)} skipped</small>` : ''}
      </div>
    </div>
    ${files.length ? `<div class="workspace">
      <aside aria-label="Changed files">
        <div class="heading"><h2>Files</h2><span id="count" role="status">${files.length} of ${files.length}</span></div>
        <div class="tools">
          <input type="search" id="search" placeholder="Filter paths" aria-label="Filter by path">
          <select id="status" aria-label="Filter by status">
            <option value="">All statuses</option>
            <option value="added">Added</option><option value="modified">Modified</option><option value="deleted">Deleted</option>
          </select>
        </div>
        <nav aria-label="Jump to file">${files.map(fileLink).join('')}</nav>
      </aside>
      <section aria-label="File changes">
        <div class="tools">
          <button id="expand">Expand all</button><button id="fold">Collapse all</button>
          <button id="wrap" aria-pressed="false">Wrap lines</button>
        </div>
        <div class="empty" id="no-results" hidden><h2>No matching files</h2><button id="reset">Clear filters</button></div>
        ${files.map(fileCard).join('\n')}
      </section>
    </div>` : `<div class="empty"><h2>No changes found</h2><p>The compared files match the starting snapshot.</p></div>`}
  </main>
  <script>${script}</script>
</body>
</html>`;
}
