import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const hooks = registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'server-only') return { url: 'data:text/javascript,export{}', shortCircuit: true };
  if (specifier.endsWith('/supabase/server')) return { url: 'data:text/javascript,export const isSupabaseConfigured=()=>false;export const createAdminSupabaseClient=()=>null;', shortCircuit: true };
  if (specifier.startsWith('@/shared/')) return next(new URL(`../../../${specifier.slice(2)}.ts`, import.meta.url).href, context);
  if (context.parentURL?.includes('/node_modules/')) return next(specifier, context);
  if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context);
  return next(specifier, context);
} });
const previous = process.cwd();
const root = await mkdtemp(path.join(tmpdir(), 'solution-date-export-'));
process.chdir(root);
const store = await import('./local-ticket-store.ts');
const service = await import('./ticket-service.ts');
process.chdir(previous);
hooks.deregister();

const ticketRoot = path.join(root, '.data', 'warranty-tickets');
const october = { start: '2026-09-30T17:00:00.000Z', end: '2026-10-31T17:00:00.000Z' };
const thisMonth = () => {
  const start = new Date(Date.now() - 86_400_000).toISOString();
  return { start, end: new Date(Date.now() + 86_400_000).toISOString() };
};
async function seed(ticketId, fields) {
  await mkdir(path.join(ticketRoot, ticketId), { recursive: true });
  await writeFile(path.join(ticketRoot, ticketId, 'ticket.json'), JSON.stringify({ ticketId, evidence: [], ...fields }));
}
const stored = async ticketId => JSON.parse(await readFile(path.join(ticketRoot, ticketId, 'ticket.json'), 'utf8'));
const ids = tickets => tickets.map(ticket => ticket.ticketId);

test('a claim from an earlier month appears in the month its solution is saved', async () => {
  try {
    const carried = 'GWC-20261005-AAAAAA';
    const unsolved = 'GWC-20261006-BBBBBB';
    const legacy = 'GWC-20261007-CCCCCC';
    await seed(carried, { submittedAt: '2026-10-05T03:00:00.000Z', updatedAt: '2026-10-05T03:00:00.000Z' });
    await seed(unsolved, { submittedAt: '2026-10-06T03:00:00.000Z', updatedAt: '2026-10-06T03:00:00.000Z' });
    // Saved before solution times existed: the last update stands in for the solution time.
    await seed(legacy, { submittedAt: '2026-09-07T03:00:00.000Z', updatedAt: '2026-10-07T03:00:00.000Z', solution: 'missing_item', status: 'closed' });

    await store.updateLocalTicketStatus(carried, 'closed', 'spare_part');
    const saved = (await stored(carried)).solutionAt;
    assert.equal(saved, (await stored(carried)).updatedAt);

    // By submission date the October report holds both October claims; nothing was submitted now.
    assert.deepEqual(ids(await service.listWarrantyTicketsForRange(october)), [carried, unsolved]);
    assert.deepEqual(ids(await service.listWarrantyTicketsForRange(thisMonth())), []);
    // By solution date the carried claim moves to the current range and unsolved tickets are left out.
    assert.deepEqual(ids(await service.listWarrantyTicketsForRange(thisMonth(), 'solution')), [carried]);
    assert.deepEqual(ids(await service.listWarrantyTicketsForRange(october, 'solution')), [legacy]);

    // Status-only changes and re-saving the same solution keep the solution time.
    await store.updateLocalTicketStatus(carried, 'reviewing', undefined);
    await store.updateLocalTicketStatus(carried, 'closed', 'spare_part');
    assert.equal((await stored(carried)).solutionAt, saved);
    await store.updateLocalTicketStatus(legacy, 'reviewing', undefined);
    assert.equal((await stored(legacy)).solutionAt, '2026-10-07T03:00:00.000Z');
    assert.deepEqual(ids(await service.listWarrantyTicketsForRange(october, 'solution')), [legacy]);

    // Correcting to a different solution records a new time.
    await new Promise(resolve => setTimeout(resolve, 5));
    await store.updateLocalTicketStatus(carried, undefined, 'wrong_item');
    assert.ok((await stored(carried)).solutionAt > saved);
  } finally { await rm(root, { recursive: true, force: true }); }
});
