// One drawing at a time. What was typed waits here, in memory only, until its run starts.
export function makeQueue({ cfg, store, runner }) {
  // A restart loses the typed text, so runs that never finished cannot go on.
  for (const r of store.list()) {
    if (r.status === 'queued' || r.status === 'running')
      store.update(r.id, { status: 'failed', reason: 'The site restarted before this drawing finished. Ask for it again.',
        steps: (r.steps || []).map(s => (s.status === 'done' ? s : { ...s, status: 'skipped' })) });
  }
  const waiting = [];
  let busy = null;

  function pump() {
    if (busy || !waiting.length) return;
    const job = waiting.shift();
    busy = Promise.resolve().then(() => runner(job)).catch(e => console.error('runner:', e.message))
      .finally(() => { busy = null; pump(); });
  }

  return {
    submit(text) {
      if (store.createdToday() >= cfg.runsPerDay)
        return { ok: false, reason: `The factory makes ${cfg.runsPerDay} drawings a day and today's are all asked for. Try again tomorrow.` };
      if (waiting.length >= cfg.queueMax)
        return { ok: false, reason: `${waiting.length} drawings are already in the queue. Try again in a few minutes.` };
      const { id } = store.create();
      waiting.push({ id, text });
      pump();
      return { ok: true, id };
    },
    waiting: () => waiting.length,
    async idle() { while (busy || waiting.length) await (busy || Promise.resolve()); },
  };
}
