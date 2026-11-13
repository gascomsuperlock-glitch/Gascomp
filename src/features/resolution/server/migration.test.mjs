import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const id = 'RES-7a338492-4907-4629-89a0-8195b3897b36';
const otherId = (suffix) => `RES-7a338492-4907-4629-89a0-8195b3897b${suffix}`;
const base = {
  id, customer_name: 'Test Customer', order_number: 'ORDER-1', store: 'Test Store',
  product_name: 'Test Product', problem: 'Part is missing.', resolution: 'spare_part',
};

test('Resolution migration enforces constraints, hides data from public roles and serves service_role', async () => {
  const db = new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
    await db.exec(await readFile(new URL('../../../../supabase/migrations/202611130001_resolution_records.sql', import.meta.url), 'utf8'));
    const insert = (overrides = {}) => {
      const row = { ...base, ...overrides };
      const columns = Object.keys(row);
      const placeholders = columns.map((_, index) => `$${index + 1}`).join(',');
      return db.query(`insert into resolution_records(${columns.join(',')}) values (${placeholders})`, Object.values(row));
    };
    const rejected = (overrides, pattern) => assert.rejects(insert(overrides), pattern, JSON.stringify(overrides));
    const count = async () => (await db.query('select count(*)::int as n from resolution_records')).rows[0].n;
    const text = (length) => 'x'.repeat(length);

    await insert();
    const stored = (await db.query('select * from resolution_records')).rows[0];
    assert.equal(stored.version, 1);
    assert.equal(stored.whatsapp, '');
    assert.equal(stored.sku, '');
    assert.ok(stored.created_at instanceof Date && stored.updated_at instanceof Date);
    await rejected({}, /duplicate key/);

    await rejected({ id: 'RES-123' }, /check/);
    await rejected({ id: id.toUpperCase() }, /check/);
    await rejected({ id: `CD-${id.slice(4)}` }, /check/);
    await rejected({ id: `${id}0` }, /check/);
    await rejected({ id: 'RES-7a338492-4907-4629-89a0-8195b3897b3g' }, /check/);
    const next = { id: otherId('38') };
    await rejected({ ...next, version: 0 }, /check/);
    await rejected({ ...next, customer_name: 'A' }, /check/);
    await rejected({ ...next, customer_name: text(121) }, /check/);
    await rejected({ ...next, customer_name: null }, /null value/);
    await rejected({ ...next, whatsapp: '1234567' }, /check/);
    await rejected({ ...next, whatsapp: '1'.repeat(16) }, /check/);
    await rejected({ ...next, whatsapp: '+628123456789' }, /check/);
    await rejected({ ...next, order_number: '' }, /check/);
    await rejected({ ...next, order_number: text(121) }, /check/);
    await rejected({ ...next, store: '' }, /check/);
    await rejected({ ...next, store: text(161) }, /check/);
    await rejected({ ...next, product_name: '' }, /check/);
    await rejected({ ...next, product_name: text(181) }, /check/);
    await rejected({ ...next, sku: text(81) }, /check/);
    await rejected({ ...next, problem: '' }, /check/);
    await rejected({ ...next, problem: text(3001) }, /check/);
    for (const resolution of ['cancel', 'refund', 'Kirim sparepart', 'replacement', '']) await rejected({ ...next, resolution }, /check/);
    assert.equal(await count(), 1);

    // Boundary values are accepted for every limit and for the other two types.
    await insert({ ...next, customer_name: 'AB', whatsapp: '12345678', sku: text(80), problem: text(3000), resolution: 'missing_item' });
    await insert({
      id: otherId('39'), whatsapp: '1'.repeat(15), resolution: 'wrong_item', store: text(160),
      product_name: text(180), order_number: text(120), customer_name: text(120),
    });
    assert.equal(await count(), 3);

    assert.equal((await db.query("select relrowsecurity from pg_class where relname = 'resolution_records'")).rows[0].relrowsecurity, true);
    assert.equal((await db.query("select count(*)::int as n from pg_indexes where indexname = 'resolution_records_created_at_idx'")).rows[0].n, 1);
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      try {
        await assert.rejects(db.query('select * from resolution_records'), /permission denied/);
        await assert.rejects(db.query('delete from resolution_records'), /permission denied/);
        await assert.rejects(insert({ id: otherId('40') }), /permission denied/);
      } finally { await db.exec('reset role'); }
    }

    await db.exec('set role service_role');
    try {
      await insert({ id: otherId('41') });
      assert.equal(await count(), 4);
      await db.query("update resolution_records set version = 2, problem = 'Changed' where id = $1", [id]);
      assert.equal((await db.query('select version from resolution_records where id = $1', [id])).rows[0].version, 2);
      await db.query('delete from resolution_records where id = $1', [id]);
      assert.equal(await count(), 3);
    } finally { await db.exec('reset role'); }
  } finally { await db.close(); }
});
