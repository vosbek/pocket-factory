// The run board: every run, its steps, its issues and its drawing. Polls the factory every two seconds.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const STATUS = { queued: 'Waiting', running: 'Drawing', done: 'Done', failed: 'Failed', refused: 'Refused', withheld: 'Withheld' };
const ISSUE = { fixed: 'Fixed', suggested: 'Suggested', 'not-done': 'Not done' };
const MODEL_STEPS = new Set(['Research the place', 'Check the picture']);
const money = v => `$${(+v || 0).toFixed(2)}`;
const when = iso => iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const secs = ms => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);
const pill = s => `<span class="pill s-${esc(s)}">${esc(STATUS[s] || s)}</span>`;

let runs = [], budget = null, waiting = 0;

async function get(url) { const r = await fetch(url, { credentials: 'same-origin' }); if (r.status === 401) location.reload(); return r.json(); }

async function refresh() {
  try {
    const [list, b] = await Promise.all([get('/api/runs'), get('/api/budget')]);
    runs = list.runs; waiting = list.waiting; budget = b;
    paint();
  } catch { /* the next poll tries again */ }
}

function paintBudget() {
  if (!budget) return;
  const used = budget.spent + budget.reserved, pct = Math.min(100, (used / budget.cap) * 100);
  $('#budget').innerHTML = `<b>${money(budget.spent)}</b> of ${money(budget.cap)} spent
    <div class="meter"><i></i></div>
    Model: <b>${budget.model === 'claude' ? 'on' : 'off'}</b>${budget.model === 'claude' ? '' : ' (drawings are free)'}`;
  $('#budget .meter i').style.width = `${pct}%`;
  $('#nav-runs').textContent = runs.length || '';
}

function pageRuns() {
  const rows = runs.map(r => `<tr class="go" data-id="${esc(r.id)}" tabindex="0">
      <td>${esc(r.label)}${r.area ? ' <span class="note">(neighbourhood)</span>' : ''}</td><td>${pill(r.status)}</td>
      <td>${esc(when(r.created))}</td><td class="num">${(r.issues || []).length}</td><td class="num">${money(r.usd)}</td></tr>`).join('');
  return `<h1>Runs</h1>
    <p class="lead">Every drawing anyone has asked for, its steps, and the issues the factory found on the way. Open one to see what it fixed, what it suggests, and what it left undone.</p>
    <section class="card" aria-labelledby="ask-h">
      <h2 id="ask-h">Draw a place</h2>
      <form class="ask" id="ask">
        <label for="place" class="sr">Place or address</label>
        <input id="place" name="place" maxlength="120" autocomplete="off" placeholder="A town, a neighbourhood, a landmark or an address" required>
        <button class="btn" type="submit">Draw it</button>
      </form>
      <p class="note">A home address is drawn as its neighbourhood, never the house: we find your area, not your front door. What you type is used once, to find the place on OpenStreetMap, and is not kept.</p>
      <p class="msg" id="ask-msg" role="status"></p>
    </section>
    <section class="card">
      <h2>All runs${waiting ? ` <span class="note">(${waiting} waiting)</span>` : ''}</h2>
      ${runs.length ? `<table><thead><tr><th>Place</th><th>Status</th><th>Asked</th><th class="num">Issues</th><th class="num">Cost</th></tr></thead><tbody>${rows}</tbody></table>`
        : '<p class="empty">No drawings yet. Type a place above to make the first one.</p>'}
    </section>`;
}

function pageRun(id) {
  const r = runs.find(x => x.id === id);
  if (!r) return `<a class="back" href="#runs">All runs</a><p class="empty">That run is not on the board.</p>`;
  const steps = (r.steps || []).map(s => `<li class="st-${esc(s.status)}"><span class="dot"></span>${esc(s.name)}
      ${MODEL_STEPS.has(s.name) ? '<span class="model">model</span>' : ''}<span class="ms">${s.ms !== undefined ? secs(s.ms) : esc(s.status === 'waiting' ? '' : s.status)}</span></li>`).join('');
  const issues = (r.issues || []).map(i => `<li class="i-${esc(i.status)}"><span class="tag">${esc(ISSUE[i.status] || i.status)}</span>
      <span>${esc(i.text)}${i.fix ? `<small>Fix: ${esc(i.fix)}</small>` : ''}</span></li>`).join('');
  const shareUrl = r.share ? `${location.origin}/d/${r.share}` : '';
  return `<a class="back" href="#runs">All runs</a>
    <h1>${esc(r.label)}</h1>
    <p class="lead">${pill(r.status)} Asked ${esc(when(r.created))}${r.finished ? `, finished ${esc(when(r.finished))}` : ''}. Cost ${money(r.usd)}.</p>
    ${r.reason ? `<p class="reason">${esc(r.reason)}</p>` : ''}
    <div class="grid2">
      <div>
        <section class="card"><h2>Steps</h2><ol class="steps">${steps || '<li>Waiting for its turn.</li>'}</ol></section>
        <section class="card"><h2>Issues</h2>${issues ? `<ul class="issues">${issues}</ul>` : '<p class="empty">None so far.</p>'}</section>
      </div>
      <section class="card"><h2>The drawing</h2>
        ${r.status === 'done' ? `<img class="pic" src="/api/runs/${esc(r.id)}/picture" alt="The check picture of ${esc(r.label)}, drawn by the factory">
          <div class="actions">
            <a class="btn" href="/d/${esc(r.share)}" target="_blank" rel="noopener">Open the drawing</a>
            <a class="btn ghost" href="/api/runs/${esc(r.id)}/drawing?download=1">Download</a>
            <button class="btn ghost" type="button" id="copy" data-url="${esc(shareUrl)}">Copy share link</button>
          </div>
          <p class="note">The share link opens the drawing for anyone who has it, without the password. The download is one file that works offline.</p>
          <p class="msg" id="copy-msg" role="status"></p>`
        : `<p class="empty">${r.status === 'running' || r.status === 'queued' ? 'Drawing. This page updates by itself.' : 'No drawing for this run.'}</p>`}
      </section>
    </div>`;
}

function pageSafety() {
  const b = budget || { spent: 0, reserved: 0, left: 0, cap: 0, model: 'off' };
  return `<h1>Fence, guardrails, budget</h1>
    <p class="lead">The rules every run goes through. They are plain code, tested, and the order and the budget are model-checked (TLA+ files in the repository). The model only researches the place and checks the picture.</p>
    <section class="card"><h2>Budget</h2>
      <div class="facts"><div><b>${money(b.spent)}</b>spent of ${money(b.cap)}, ever</div><div><b>${money(b.left)}</b>left</div><div><b>${b.model === 'claude' ? 'On' : 'Off'}</b>model</div></div>
      <p class="note">Every model call reserves its worst case before it is sent and settles what it really cost after. A call that would pass the site's total, or one drawing's own limit, is never sent: that step runs without the model and the run says so.</p>
    </section>
    <section class="card"><h2>Fence: what the factory takes in</h2><ul class="rules">
      <li>Places and addresses only: no links, code or email addresses, 120 characters at most.</li>
      <li>Only real places: a place OpenStreetMap cannot find, or where almost nothing is mapped, is refused with a reason.</li>
      <li>What you type is used once, to find the place. It is never stored, and the model never sees it.</li>
      <li>One drawing at a time, a few a day, and a short queue.</li></ul></section>
    <section class="card"><h2>Guardrails: what every run must pass</h2><ul class="rules">
      <li>A home address is drawn as its neighbourhood: the square sits on a 400 m grid away from the house, never slides back toward it, and is checked to leave the house outside.</li>
      <li>In a neighbourhood drawing every name is left out: streets, buildings and shops. The page names only the town.</li>
      <li>The model's answers are fenced too: colours and numbers in range, and every season's fact must come from a page its own search found.</li>
      <li>The final check scans the finished file for any part of the address before anything is published; a drawing that fails is withheld and nothing from it is kept.</li></ul></section>`;
}

function paint() {
  paintBudget();
  const route = location.hash.slice(1) || 'runs';
  const [page, id] = route.split('/');
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === (page === 'run' ? 'runs' : page)));
  const active = document.activeElement, typing = active && active.id === 'place' ? active.value : null;
  if (page === 'runs' && document.getElementById('ask')) {           // keep the form as it is while someone types
    const t = document.querySelector('.main section:last-child');
    if (t) t.outerHTML = pageRuns().split('</section>').slice(1).join('</section>').trim();
  } else {
    $('#main').innerHTML = page === 'run' ? pageRun(id) : page === 'safety' ? pageSafety() : pageRuns();
  }
  if (typing !== null) { const i = $('#place'); if (i && i !== active) { i.value = typing; i.focus(); } }
}

document.addEventListener('submit', async e => {
  if (e.target.id !== 'ask') return;
  e.preventDefault();
  const input = $('#place'), msg = $('#ask-msg'), btn = e.target.querySelector('button');
  btn.disabled = true; msg.className = 'msg'; msg.textContent = 'Sending...';
  try {
    const res = await fetch('/api/runs', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ place: input.value }) });
    const out = await res.json();
    if (!res.ok) { msg.className = 'msg bad'; msg.textContent = out.reason || 'That did not work.'; return; }
    input.value = '';
    await refresh();
    location.hash = `run/${out.id}`;
  } catch { msg.className = 'msg bad'; msg.textContent = 'The factory did not answer. Try again in a moment.'; }
  finally { btn.disabled = false; }
});

document.addEventListener('click', async e => {
  const row = e.target.closest('tr.go');
  if (row) { location.hash = `run/${row.dataset.id}`; return; }
  if (e.target.id === 'copy') {
    try { await navigator.clipboard.writeText(e.target.dataset.url); $('#copy-msg').textContent = 'Link copied.'; }
    catch { $('#copy-msg').textContent = e.target.dataset.url; }
  }
});
document.addEventListener('keydown', e => {
  const row = e.target.closest && e.target.closest('tr.go');
  if (row && e.key === 'Enter') location.hash = `run/${row.dataset.id}`;
});
window.addEventListener('hashchange', () => { $('#main').innerHTML = ''; paint(); $('#main').focus(); });

refresh();
setInterval(refresh, 2000);
