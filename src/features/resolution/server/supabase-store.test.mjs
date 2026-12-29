import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { resolveAppModules } from '../../../shared/lib/test-modules.mjs';

const state = { rows: new Map(), calls: [], insertError: null, loseInsert: false, loseUpdate: false, readFails: false, deleteError: null, clientArgs: [] };

function matches(row, filters) {
  return filters.every(([op, column, value]) => {
    if (op === 'eq') return row[column] === value;
    const time = Date.parse(row[column]);
    return op === 'gte' ? time >= Date.parse(value) : time < Date.parse(value);
  });
}
// Minimal PostgREST-like builder: thenable, chainable, records the filters it receives.
function query(mode, patch) {
  const filters = [];
  const order = [];
  let range = null;
  let single = false;
  const builder = {
    eq(column, value) { filters.push(['eq', column, value]); state.calls.push(['eq', column, value]); return builder; },
    gte(column, value) { filters.push(['gte', column, value]); state.calls.push(['gte', column, value]); return builder; },
    lt(column, value) { filters.push(['lt', column, value]); state.calls.push(['lt', column, value]); return builder; },
    order(column, options) { order.push([column, options?.ascending ?? true]); return builder; },
    range(from, to) { range = [from, to]; state.calls.push(['range', from, to]); return builder; },
    select() { return builder; },
    maybeSingle() { single = true; return builder; },
    then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
  };
  function run() {
    const selected = [...state.rows.values()].filter((row) => matches(row, filters));
    if (mode === 'delete') {
      if (state.deleteError) return { data: null, error: state.deleteError };
      for (const row of selected) state.rows.delete(row.id);
      return { data: null, error: null };
    }
    if (mode === 'update') {
      for (const row of selected) Object.assign(row, patch);
      if (state.loseUpdate) throw new Error('Response lost');
      return single ? { data: selected[0] ?? null, error: null } : { data: selected, error: null };
    }
    if (state.readFails) return { data: null, error: new Error('Read failed') };
    for (const [column, ascending] of [...order].reverse()) {
      selected.sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * (ascending ? 1 : -1));
    }
    if (single) return { data: selected[0] ?? null, error: null };
    return { data: range ? selected.slice(range[0], range[1] + 1) : selected, error: null };
  }
  return builder;
}
const client = {
  from(table) {
    assert.equal(table, 'resolution_records');
    return {
      select: () => query('select'),
      update: (patch) => query('update', patch),
      delete: () => query('delete'),
      async insert(row) {
        state.calls.push(['insert', row]);
        if (state.insertError) return { error: state.insertError };
        if (state.rows.has(row.id)) return { error: Object.assign(new Error('duplicate key'), { code: '23505' }) };
        state.rows.set(row.id, { ...row });
        if (state.loseInsert) throw new Error('Response lost');
        return { error: null };
      },
    };
  },
};
globalThis.resolutionStoreClient = (fetchImplementation) => { state.clientArgs.push(fetchImplementation); return client; };

resolveAppModules();
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export {};', shortCircuit: true };
    if (specifier === '@/shared/integrations/supabase/server') {
      return { url: 'data:text/javascript,export function createAdminSupabaseClient(f){return globalThis.resolutionStoreClient(f)}', shortCircuit: true };
    }
    if (['../model/input', './input', './types', '../model/types'].includes(specifier)) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
});
const { createResolutionRecord, deleteResolutionRecord, listResolutionRecords, listResolutionRecordsForRange, updateResolutionRecord, ResolutionConflict } = await import('./record-store.ts');
hooks.deregister();

const input = {
  customerName: 'Test Customer', whatsapp: '6281234567890', orderNumber: 'ORDER-1', store: 'Test Store',
  productName: 'Test Product', sku: 'SKU-1', problem: 'Part is missing.', resolution: 'missing_item',
};
const idOf = (n) => `RES-00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (n, createdAt, extra = {}) => ({
  id: idOf(n), version: 1, created_at: createdAt, updated_at: createdAt, customer_name: 'Test Customer', whatsapp: '', order_number: 'O',
  store: 'S', product_name: 'P', sku: '', problem: 'Issue', resolution: 'spare_part', ...extra,
});
function reset() {
  state.rows.clear(); state.calls.length = 0; state.clientArgs.length = 0;
  Object.assign(state, { insertError: null, loseInsert: false, loseUpdate: false, readFails: false, deleteError: null });
}

test('create writes snake_case columns and the client gets a bounded fetch', async () => {
  reset();
  const { record, created } = await createResolutionRecord(idOf(1), input);
  assert.equal(created, true);
  const written = state.rows.get(idOf(1));
  assert.deepEqual(written, {
    id: idOf(1), version: 1, created_at: record.createdAt, updated_at: record.updatedAt,
    customer_name: 'Test Customer', whatsapp: '6281234567890', order_number: 'ORDER-1', store: 'Test Store',
    product_name: 'Test Product', sku: 'SKU-1', problem: 'Part is missing.', resolution: 'missing_item',
  });
  assert.equal(typeof state.clientArgs[0], 'function');
});

test('duplicate key (23505) returns the existing record when details match and conflicts otherwise', async () => {
  reset();
  const first = await createResolutionRecord(idOf(1), input);
  const replay = await createResolutionRecord(idOf(1), input);
  assert.equal(replay.created, false);
  assert.deepEqual(replay.record, first.record);
  await assert.rejects(createResolutionRecord(idOf(1), { ...input, store: 'Other' }), ResolutionConflict);
});

test('lost insert response is reconciled; other failures with no row are rethrown', async () => {
  reset();
  state.loseInsert = true;
  const result = await createResolutionRecord(idOf(1), input);
  assert.equal(result.created, false);
  assert.equal(state.rows.size, 1);
  reset();
  state.insertError = Object.assign(new Error('check violation'), { code: '23514' });
  await assert.rejects(createResolutionRecord(idOf(2), input), /check violation/);
  assert.equal(state.rows.size, 0);
  state.readFails = true;
  await assert.rejects(createResolutionRecord(idOf(2), input), /check violation/);
});

test('update filters on id and version, increments version, and normalises timestamps', async () => {
  reset();
  state.rows.set(idOf(1), row(1, '2026-11-13T03:00:00+00:00'));
  const result = await updateResolutionRecord(idOf(1), 1, input);
  assert.equal(result.status, 'updated');
  assert.equal(result.record.version, 2);
  assert.equal(result.record.createdAt, '2026-11-13T03:00:00.000Z');
  assert.equal(result.record.customerName, 'Test Customer');
  assert.deepEqual(state.calls.filter(([op]) => op === 'eq'), [['eq', 'id', idOf(1)], ['eq', 'version', 1]]);
  assert.equal(state.rows.get(idOf(1)).version, 2);
  assert.equal(state.rows.get(idOf(1)).created_at, '2026-11-13T03:00:00+00:00');
});

test('stale versions return the latest record; unknown ids are missing', async () => {
  reset();
  state.rows.set(idOf(1), row(1, '2026-11-13T03:00:00+00:00', { version: 3 }));
  const stale = await updateResolutionRecord(idOf(1), 2, input);
  assert.equal(stale.status, 'conflict');
  assert.equal(stale.record.version, 3);
  assert.equal(state.rows.get(idOf(1)).version, 3);
  assert.deepEqual(await updateResolutionRecord(idOf(7), 1, input), { status: 'missing' });
  assert.deepEqual(await updateResolutionRecord('../../x', 1, input), { status: 'missing' });
});

test('an update whose response was lost is recognised as applied, and a failed one is rethrown', async () => {
  reset();
  state.rows.set(idOf(1), row(1, '2026-11-13T03:00:00+00:00'));
  state.loseUpdate = true;
  const result = await updateResolutionRecord(idOf(1), 1, input);
  assert.equal(result.status, 'updated');
  assert.equal(result.record.version, 2);
  // The same retry now sees version 2 with identical content: still an applied replay.
  state.loseUpdate = false;
  assert.equal((await updateResolutionRecord(idOf(1), 1, input)).status, 'updated');
  assert.equal(state.rows.get(idOf(1)).version, 2);
  // Different content at the next version is a conflict, not a replay.
  assert.equal((await updateResolutionRecord(idOf(1), 1, { ...input, problem: 'Other' })).status, 'conflict');
  state.rows.set(idOf(2), row(2, '2026-11-13T03:00:00+00:00', { version: 4 }));
  state.loseUpdate = true;
  await assert.rejects(updateResolutionRecord(idOf(2), 1, input), /Response lost/);
});

test('delete removes only the id, tolerates repeats and surfaces failures', async () => {
  reset();
  state.rows.set(idOf(1), row(1, '2026-11-13T03:00:00Z'));
  state.rows.set(idOf(2), row(2, '2026-11-13T03:00:00Z'));
  await deleteResolutionRecord(idOf(1));
  await deleteResolutionRecord(idOf(1));
  assert.deepEqual([...state.rows.keys()], [idOf(2)]);
  state.deleteError = new Error('Delete failed');
  await assert.rejects(deleteResolutionRecord(idOf(2)), /Delete failed/);
  state.calls.length = 0;
  await deleteResolutionRecord('../../x');
  assert.deepEqual(state.calls, []);
});

test('range uses gte/lt on created_at and returns oldest first', async () => {
  reset();
  state.rows.set(idOf(1), row(1, '2026-10-31T16:59:59.999+00:00'));
  state.rows.set(idOf(2), row(2, '2026-10-31T17:00:00+00:00'));
  state.rows.set(idOf(4), row(4, '2026-11-01T10:00:00+00:00'));
  state.rows.set(idOf(3), row(3, '2026-11-01T10:00:00+00:00'));
  state.rows.set(idOf(5), row(5, '2026-11-01T17:00:00+00:00'));
  const bounds = { start: '2026-10-31T17:00:00.000Z', end: '2026-11-01T17:00:00.000Z' };
  const records = await listResolutionRecordsForRange(bounds);
  assert.deepEqual(records.map((record) => record.id), [idOf(2), idOf(3), idOf(4)]);
  assert.ok(records.every((record) => /Z$/.test(record.createdAt)));
  assert.deepEqual(state.calls.filter(([op]) => op === 'gte' || op === 'lt'), [['gte', 'created_at', bounds.start], ['lt', 'created_at', bounds.end]]);
});

test('list pages through more than 500 rows, newest first', async () => {
  reset();
  for (let n = 1; n <= 1203; n += 1) {
    state.rows.set(idOf(n), row(n, new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString().replace('Z', '+00:00')));
  }
  const records = await listResolutionRecords();
  assert.equal(records.length, 1203);
  assert.equal(new Set(records.map((record) => record.id)).size, 1203);
  assert.equal(records[0].id, idOf(1203));
  assert.equal(records.at(-1).id, idOf(1));
  assert.deepEqual(state.calls.filter(([op]) => op === 'range'), [['range', 0, 499], ['range', 500, 999], ['range', 1000, 1499]]);
  // An exact multiple of the page size needs one more (empty) page.
  reset();
  for (let n = 1; n <= 500; n += 1) state.rows.set(idOf(n), row(n, '2026-11-01T00:00:00+00:00'));
  assert.equal((await listResolutionRecords()).length, 500);
  assert.equal(state.calls.filter(([op]) => op === 'range').length, 2);
});
