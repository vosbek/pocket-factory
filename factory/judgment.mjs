// The only two places the factory asks a model, and the fences around what comes back.
//   research:     Sonnet with up to three web searches picks the look (walls, roofs, storeys) and the seasons, each season
//                 with a source it actually searched. It sees only the clean label, never what the person typed.
//   checkPicture: Haiku looks at one check render and may suggest a fix from a short list of knobs.
// With the model off, both return the plain default at no cost. Every call reserves its worst case first.
import { costOf, worstCase } from './ledger.mjs';

// Web search results count as input, and every sampling round re-reads them: up to four rounds of three searches.
const RESEARCH_MAX_IN = 300_000, RESEARCH_MAX_OUT = 3_000;
const CHECK_MAX_IN = 4_000, CHECK_MAX_OUT = 800;
// No retries inside the SDK: a retried attempt can be billed and never settled in the ledger.
export const CLIENT_OPTIONS = { maxRetries: 0, timeout: 180_000 };

const FACADES = ['house', 'apartment', 'brick', 'stucco', 'painted', 'timber', 'office', 'plain', 'civic', 'warehouse', 'shophouse'];
const ROOFS = ['auto', 'flat', 'gabled', 'hipped', 'pyramidal'];
const LEAVES = ['spring', 'summer', 'autumn', 'bare', 'blossom'];
const WX = ['', 'rain', 'drizzle', 'snow', 'fluff'];
const KNOBS = ['wall', 'roofColour', 'roof', 'levels'];
const HEX = /^#[0-9a-f]{6}$/i;

const OSM_NOTE = { text: 'Buildings, streets and trees are drawn from OpenStreetMap.', source: 'OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' };

// The look when no model ran: plain, honest, one season.
export const OFF_LOOK = ctx => ({
  facade: ctx.area ? 'house' : 'brick', wall: ctx.area ? ['#e8dcc6', '#ddd0b8', '#efe5d2'] : ['#b98a6e', '#c49a7c', '#a97c62'],
  roof: ctx.area ? 'gabled' : 'flat', roofColour: '#8d877d', levels: ctx.area ? 2 : 4,
  seasons: [{ id: 'clear', label: 'A clear day', leaves: 'summer', wet: false, snow: false, coats: false, umbrellas: false, wx: '', note: OSM_NOTE }],
  months: Array(12).fill('clear'), notes: [],
});

const str = { type: 'string' }, bool = { type: 'boolean' };
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const LOOK_SCHEMA = obj({
  facade: { type: 'string', enum: FACADES }, wall: { type: 'array', items: str }, roof: { type: 'string', enum: ROOFS },
  roofColour: str, levels: { type: 'integer' },
  seasons: { type: 'array', items: obj({ id: str, label: str, leaves: { type: 'string', enum: LEAVES }, wet: bool, snow: bool, coats: bool,
    umbrellas: bool, wx: { type: 'string', enum: WX }, note: obj({ text: str, source: str, url: str }) }) },
  months: { type: 'array', items: str },
  notes: { type: 'array', items: obj({ title: str, text: str, url: str }) },
});
const CHECK_SCHEMA = obj({ issues: { type: 'array', items: obj({ text: str, knob: { type: 'string', enum: [...KNOBS, 'none'] }, value: str }) } });

const RESEARCH_SYSTEM = `You choose how a small hand-drawn isometric drawing of a real place should look.
Search the web (at most three searches) for the place's climate and for what its ordinary buildings look like.
Answer only with JSON for the schema. Rules:
- facade, roof and levels describe the ordinary buildings of the place; wall is 1 to 4 hex colours seen in photographs.
- seasons: 1 to 4 that really look different there (leaves, rain, snow, coats). Each note is one short fact from a page
  you found in your searches, with that page's exact URL. No URL you did not search; no facts from memory.
- months: 12 season ids, January first.
- notes: up to 3 short facts about the place, each with a searched URL. Never name a street, a house or a person.`;

const CHECK_SYSTEM = `You check a picture of a hand-drawn isometric drawing of a real place against what that place looks like.
List at most 3 problems a visitor would notice, plainly, one sentence each. For each, a fix from these knobs only:
wall (a hex colour), roofColour (a hex colour), roof (flat, gabled, hipped, pyramidal), levels (1 to 12), or none.
Answer only with JSON for the schema. If it looks right, answer with no issues.`;

const clip = (s, n) => String(s ?? '').replace(/[<>]/g, '').slice(0, n);

function cleanLook(raw, ctx, searched) {
  const base = OFF_LOOK(ctx), issues = [];
  const look = { ...base };
  if (FACADES.includes(raw?.facade)) look.facade = raw.facade;
  if (ROOFS.includes(raw?.roof)) look.roof = raw.roof;
  const walls = (Array.isArray(raw?.wall) ? raw.wall : []).filter(c => HEX.test(c)).slice(0, 4);
  if (walls.length) look.wall = walls;
  if (HEX.test(raw?.roofColour)) look.roofColour = raw.roofColour;
  if (Number.isInteger(raw?.levels)) look.levels = Math.min(12, Math.max(1, raw.levels));
  const seasons = [];
  for (const s of (Array.isArray(raw?.seasons) ? raw.seasons : []).slice(0, 4)) {
    const id = String(s?.id || '').toLowerCase();
    if (!/^[a-z]{2,12}$/.test(id) || seasons.some(x => x.id === id)) continue;
    if (!searched.has(s?.note?.url)) { issues.push({ status: 'fixed', text: `The "${clip(s?.label, 30)}" season was left out: its source was not a page the research found.` }); continue; }
    seasons.push({ id, label: clip(s.label, 30) || id, leaves: LEAVES.includes(s.leaves) ? s.leaves : 'summer', wet: !!s.wet, snow: !!s.snow,
      coats: !!s.coats, umbrellas: !!s.umbrellas, wx: WX.includes(s.wx) ? s.wx : '',
      note: { text: clip(s.note.text, 160), source: clip(s.note.source, 80), url: s.note.url } });
  }
  if (seasons.length) {
    look.seasons = seasons;
    const ids = new Set(seasons.map(s => s.id));
    const months = Array.isArray(raw?.months) && raw.months.length === 12 && raw.months.every(m => ids.has(m)) ? raw.months : Array(12).fill(seasons[0].id);
    look.months = months;
  }
  look.notes = (Array.isArray(raw?.notes) ? raw.notes : []).filter(n => searched.has(n?.url)).slice(0, 3)
    .map(n => ({ title: clip(n.title, 60), text: clip(n.text, 200), url: n.url }));
  return { look, issues };
}

export const RESEARCH_WORST_USD = worstCase('claude-sonnet-5-5', RESEARCH_MAX_IN, RESEARCH_MAX_OUT, 3);

export function makeJudgment(cfg, ledger, deps = {}) {
  let client = null;
  const getClient = async () => {
    if (client) return client;
    if (deps.client) return (client = deps.client());
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    return (client = new Anthropic(CLIENT_OPTIONS));
  };

  // One model call inside the budget: reserve, send, settle. Returns { message, usd } or { issue }.
  async function call(run, model, maxIn, maxOut, searches, body, what) {
    const res = ledger.reserve(run, worstCase(model, maxIn, maxOut, searches));
    if (!res.ok) return { issue: { status: 'not-done', text: res.reason.replace('this step', what) }, usd: 0 };
    let message;
    try { message = await (await getClient()).messages.create(body); }
    catch (e) {
      // an error answer from the API is not billed; anything else might have been, so count the worst case
      if (e?.status) ledger.release(res.id); else ledger.settle(res.id, worstCase(model, maxIn, maxOut, searches), 'unknown failure');
      return { issue: { status: 'not-done', text: `${what[0].toUpperCase() + what.slice(1)} did not answer (${clip(e?.message, 60)}), so the drawing uses the plain default.` }, usd: 0 };
    }
    const usd = costOf(model, message.usage);
    ledger.settle(res.id, usd);
    if (message.stop_reason !== 'end_turn') return { issue: { status: 'not-done', text: `${what[0].toUpperCase() + what.slice(1)} stopped early (${message.stop_reason}), so the drawing uses the plain default.` }, usd };
    return { message, usd };
  }
  const jsonOf = m => { try { return JSON.parse(m.content.filter(b => b.type === 'text').map(b => b.text).join('')); } catch { return null; } };

  return {
    async research(ctx) {
      if (cfg.modelMode !== 'claude')
        return { look: OFF_LOOK(ctx), usd: 0, issues: [{ status: 'not-done', text: 'No research ran because the model is switched off, so the drawing uses plain colours and one season.' }] };
      const body = {
        model: cfg.researchModel, max_tokens: RESEARCH_MAX_OUT, system: RESEARCH_SYSTEM,
        tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: cfg.maxSearches }],
        output_config: { effort: 'low', format: { type: 'json_schema', schema: LOOK_SCHEMA } },
        messages: [{ role: 'user', content: `Place: ${ctx.label}. Country code: ${ctx.cc || 'unknown'}. Latitude about ${Number(ctx.lat).toFixed(1)}.` + (ctx.area ? ' This is a residential neighbourhood.' : '') }],
      };
      const r = await call(ctx.run, cfg.researchModel, RESEARCH_MAX_IN, RESEARCH_MAX_OUT, cfg.maxSearches, body, 'the research');
      if (r.issue) return { look: OFF_LOOK(ctx), usd: r.usd, issues: [r.issue] };
      const raw = jsonOf(r.message);
      if (!raw) return { look: OFF_LOOK(ctx), usd: r.usd, issues: [{ status: 'not-done', text: 'The research answer could not be read, so the drawing uses the plain default.' }] };
      const searched = new Set(r.message.content.filter(b => b.type === 'web_search_tool_result' && Array.isArray(b.content)).flatMap(b => b.content.map(x => x.url)));
      const { look, issues } = cleanLook(raw, ctx, searched);
      return { look, usd: r.usd, issues, sources: [...searched] };
    },

    async checkPicture(ctx, png) {
      if (cfg.modelMode !== 'claude') return { usd: 0, fixes: [], issues: [] };
      const body = {
        model: cfg.judgeModel, max_tokens: CHECK_MAX_OUT, system: CHECK_SYSTEM,
        output_config: { effort: 'low', format: { type: 'json_schema', schema: CHECK_SCHEMA } },
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: png.toString('base64') } },
          { type: 'text', text: `This is meant to be ${ctx.label}.` }] }],
      };
      const r = await call(ctx.run, cfg.judgeModel, CHECK_MAX_IN, CHECK_MAX_OUT, 0, body, 'the picture check');
      if (r.issue) return { usd: r.usd, fixes: [], issues: [r.issue] };
      const raw = jsonOf(r.message), fixes = [], issues = [];
      for (const i of (Array.isArray(raw?.issues) ? raw.issues : []).slice(0, 3)) {
        const knob = i?.knob, value = String(i?.value ?? '');
        if (knob !== 'none' && !KNOBS.includes(knob)) continue;
        const ok = (knob === 'wall' || knob === 'roofColour') ? HEX.test(value) : knob === 'roof' ? ROOFS.includes(value)
          : knob === 'levels' ? /^\d{1,2}$/.test(value) && +value >= 1 && +value <= 12 : false;
        if (ok) { fixes.push({ knob, value }); issues.push({ status: 'fixed', text: clip(i.text, 160), fix: `${knob} set to ${value}` }); }
        else issues.push({ status: 'suggested', text: clip(i.text, 160) });
      }
      return { usd: r.usd, fixes, issues };
    },
  };
}
