import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { resolveAppModules } from '../../../shared/lib/test-modules.mjs';

resolveAppModules();
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export {};', shortCircuit: true };
    if (specifier === '@/shared/integrations/supabase/server') {
      return { url: 'data:text/javascript,export function createAdminSupabaseClient(){return null}', shortCircuit: true };
    }
    if (specifier === '../model/input' || specifier === './input' || specifier === './types' || specifier === '../model/types') {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});
const store = await import('./record-store.ts');
hooks.deregister();
const { createResolutionRecord, deleteResolutionRecord, listResolutionRecords, listResolutionRecordsForRange, updateResolutionRecord, ResolutionConflict } = store;

const input = {
  customerName: 'Test Customer', whatsapp: '', orderNumber: 'ORDER-1', store: 'Test Store',
  productName: 'Test Product', sku: '', problem: 'Part is missing.', resolution: 'spare_part',
};
const idOf = (n) => `RES-00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const stored = (n, createdAt) => ({ ...input, id: idOf(n), version: 1, createdAt, updatedAt: createdAt });

async function inTempDir(action) {
  const dir = await mkdtemp(path.join(tmpdir(), 'resolution-store-'));
  const cwd = process.cwd();
  process.chdir(dir);
  try { await action(dir); } finally { process.chdir(cwd); await rm(dir, { recursive: true, force: true }); }
}
async function seed(records) {
  const dir = path.join(process.cwd(), '.data', 'resolution-records');
  await mkdir(dir, { recursive: true });
  for (const record of records) await writeFile(path.join(dir, `${record.id}.json`), JSON.stringify(record));
}

test('create is idempotent for the same details and conflicts for different ones', () => inTempDir(async (dir) => {
  const first = await createResolutionRecord(idOf(1), input);
  assert.equal(first.created, true);
  assert.equal(first.record.version, 1);
  assert.equal(first.record.createdAt, first.record.updatedAt);
  assert.match(first.record.createdAt, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  const replay = await createResolutionRecord(idOf(1), input);
  assert.deepEqual(replay, { record: first.record, created: false });
  await assert.rejects(createResolutionRecord(idOf(1), { ...input, problem: 'Different' }), ResolutionConflict);
  const concurrent = await Promise.all(Array.from({ length: 5 }, () => createResolutionRecord(idOf(2), input)));
  assert.equal(concurrent.filter((result) => result.created).length, 1);
  assert.equal(new Set(concurrent.map((result) => result.record.createdAt)).size, 1);
  const directory = path.join(dir, '.data', 'resolution-records');
  assert.deepEqual((await readdir(directory)).sort(), [`${idOf(1)}.json`, `${idOf(2)}.json`]);
  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  assert.equal((await stat(path.join(directory, `${idOf(1)}.json`))).mode & 0o777, 0o600);
}));

test('list orders newest first with id as tie-breaker', () => inTempDir(async () => {
  await seed([
    stored(1, '2026-11-01T03:00:00.000Z'), stored(3, '2026-11-03T03:00:00.000Z'),
    stored(2, '2026-11-03T03:00:00.000Z'), stored(4, '2026-11-02T03:00:00.000Z'),
  ]);
  assert.deepEqual((await listResolutionRecords()).map((record) => record.id), [idOf(2), idOf(3), idOf(4), idOf(1)]);
}));

test('update raises the version, keeps createdAt, and reports stale or missing records', () => inTempDir(async () => {
  const { record } = await createResolutionRecord(idOf(1), input);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const changed = { ...input, problem: 'Updated issue', resolution: 'wrong_item' };
  const updated = await updateResolutionRecord(idOf(1), 1, changed);
  assert.equal(updated.status, 'updated');
  assert.equal(updated.record.version, 2);
  assert.equal(updated.record.createdAt, record.createdAt);
  assert.ok(updated.record.updatedAt > record.updatedAt);
  assert.equal(updated.record.problem, 'Updated issue');

  const stale = await updateResolutionRecord(idOf(1), 1, { ...input, problem: 'Stale write' });
  assert.equal(stale.status, 'conflict');
  assert.deepEqual(stale.record, updated.record);
  // Retrying the already-applied update is also a conflict locally; the file is untouched.
  assert.deepEqual((await listResolutionRecords())[0], updated.record);

  assert.deepEqual(await updateResolutionRecord(idOf(9), 1, input), { status: 'missing' });
  assert.deepEqual(await updateResolutionRecord('../../x', 1, input), { status: 'missing' });
}));

test('delete is idempotent and a racing update cannot revive the record', () => inTempDir(async () => {
  await createResolutionRecord(idOf(1), input);
  const results = await Promise.all([
    updateResolutionRecord(idOf(1), 1, { ...input, problem: 'First' }),
    deleteResolutionRecord(idOf(1)),
    updateResolutionRecord(idOf(1), 2, { ...input, problem: 'Second' }),
  ]);
  assert.equal(results[0].status, 'updated');
  assert.deepEqual(results[2], { status: 'missing' });
  assert.deepEqual(await updateResolutionRecord(idOf(1), 2, input), { status: 'missing' });
  assert.deepEqual(await listResolutionRecords(), []);
  await deleteResolutionRecord(idOf(1));
  await deleteResolutionRecord('../../x');
  assert.deepEqual(await listResolutionRecords(), []);
}));

test('range includes the start and excludes the end, oldest first', () => inTempDir(async () => {
  await seed([
    stored(1, '2026-10-31T16:59:59.999Z'), stored(2, '2026-10-31T17:00:00.000Z'),
    stored(4, '2026-11-01T10:00:00.000Z'), stored(3, '2026-11-01T10:00:00.000Z'),
    stored(5, '2026-11-01T17:00:00.000Z'),
  ]);
  const records = await listResolutionRecordsForRange({ start: '2026-10-31T17:00:00.000Z', end: '2026-11-01T17:00:00.000Z' });
  assert.deepEqual(records.map((record) => record.id), [idOf(2), idOf(3), idOf(4)]);
  assert.deepEqual(await listResolutionRecordsForRange({ start: '2027-01-01T00:00:00.000Z', end: '2027-01-02T00:00:00.000Z' }), []);
}));

test('invalid record IDs never touch the filesystem', () => inTempDir(async (dir) => {
  await assert.rejects(createResolutionRecord('../../x', input), /Invalid/);
  await assert.rejects(createResolutionRecord('RES-UPPER', input));
  await assert.rejects(readdir(path.join(dir, '.data')), { code: 'ENOENT' });
}));

test('production does not fall back to local persistence', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await assert.rejects(listResolutionRecords(), /Resolution storage is not configured\./);
    await assert.rejects(listResolutionRecordsForRange({ start: '2026-11-01T00:00:00.000Z', end: '2026-11-02T00:00:00.000Z' }), /not configured/);
    await assert.rejects(createResolutionRecord(idOf(1), input), /not configured/);
    await assert.rejects(updateResolutionRecord(idOf(1), 1, input), /not configured/);
    await assert.rejects(deleteResolutionRecord(idOf(1)), /not configured/);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous;
  }
});
