import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './types') return next('./types.ts', context);
    return next(specifier, context);
  },
});
const { parseResolutionInput, sameResolutionInput, isResolutionRecord } = await import('./input.ts');
const { RESOLUTION_TYPES } = await import('./types.ts');
const { WARRANTY_SOLUTIONS } = await import('../../warranty/model/types.ts');
hooks.deregister();

const valid = {
  customerName: 'Test Customer', whatsapp: '6281234567890', orderNumber: 'ORDER-1', store: 'Test Store',
  productName: 'Test Product', sku: 'SKU-1', problem: 'Part is missing.', resolution: 'spare_part',
};
const errors = (overrides) => {
  const result = parseResolutionInput({ ...valid, ...overrides });
  assert.equal(result.ok, false);
  return result.fieldErrors;
};
const accepted = (overrides) => {
  const result = parseResolutionInput({ ...valid, ...overrides });
  assert.equal(result.ok, true, JSON.stringify(result.fieldErrors));
  return result.input;
};

test('normalises whitespace, phone numbers and line endings', () => {
  const input = accepted({
    customerName: '  Test \t  Customer\n', whatsapp: '0812-3456 (7890)', orderNumber: ' A\u0000 B ', store: ' S ',
    productName: ' P\u0007Q ', sku: '', problem: ' line one\r\nline\ttwo\rthree\u0000 ', extra: 'ignored',
  });
  assert.deepEqual(input, {
    customerName: 'Test Customer', whatsapp: '6281234567890', orderNumber: 'A B', store: 'S',
    productName: 'P Q', sku: '', problem: 'line one\nline\ttwo\nthree', resolution: 'spare_part',
  });
  assert.equal(accepted({ whatsapp: '+62 812.3456.7890' }).whatsapp, '6281234567890');
  assert.equal(accepted({ whatsapp: '' }).whatsapp, '');
  assert.equal(accepted({ whatsapp: ' () ' }).whatsapp, '');
  assert.ok(!('extra' in input));
});

test('reports each field with the exact message', () => {
  const messages = errors({
    customerName: 'A', whatsapp: '123', orderNumber: ' ', store: '', productName: '', sku: 'x'.repeat(81), problem: ' ', resolution: 'other',
  });
  assert.deepEqual(messages, {
    customerName: 'Enter a customer name of 2 to 120 characters.',
    whatsapp: 'Enter a valid WhatsApp number with its country code, or leave it blank.',
    orderNumber: 'Enter an order, tracking, or receipt number of up to 120 characters.',
    store: 'Enter the store name in up to 160 characters.',
    productName: 'Enter the product name in up to 180 characters.',
    sku: 'Enter an SKU of up to 80 characters, or leave it blank.',
    problem: 'Describe the issue in up to 3,000 characters.',
    resolution: 'Choose one of the three Resolution types.',
  });
  assert.ok(errors({ whatsapp: 'abc' }).whatsapp);
  assert.ok(errors({ whatsapp: '1'.repeat(16) }).whatsapp);
  assert.equal(accepted({ whatsapp: '1'.repeat(15) }).whatsapp.length, 15);
  assert.equal(accepted({ whatsapp: '1'.repeat(8) }).whatsapp.length, 8);
});

test('limits count code points, not UTF-16 units', () => {
  const emoji = '\u{1F600}';
  assert.ok(accepted({ customerName: emoji.repeat(120) }));
  assert.ok(errors({ customerName: emoji.repeat(121) }).customerName);
  assert.ok(accepted({ customerName: emoji.repeat(2) }));
  assert.ok(errors({ customerName: emoji }).customerName);
  assert.ok(accepted({ orderNumber: 'x'.repeat(120) }));
  assert.ok(errors({ orderNumber: 'x'.repeat(121) }).orderNumber);
  assert.ok(accepted({ store: 'x'.repeat(160) }));
  assert.ok(errors({ store: 'x'.repeat(161) }).store);
  assert.ok(accepted({ productName: 'x'.repeat(180) }));
  assert.ok(errors({ productName: 'x'.repeat(181) }).productName);
  assert.ok(accepted({ sku: 'x'.repeat(80) }));
  assert.ok(accepted({ problem: emoji.repeat(3000) }));
  assert.ok(errors({ problem: emoji.repeat(3001) }).problem);
});

test('non-object input and non-string fields become empty values', () => {
  for (const value of [null, undefined, 'text', 42, []]) {
    const result = parseResolutionInput(value);
    assert.equal(result.ok, false);
    assert.equal(Object.keys(result.fieldErrors).length, 6);
    assert.ok(!('whatsapp' in result.fieldErrors));
    assert.ok(!('sku' in result.fieldErrors));
  }
  const fields = errors({ customerName: 123, orderNumber: {}, store: [], productName: null, problem: 5, resolution: 1 });
  assert.deepEqual(Object.keys(fields).sort(), ['customerName', 'orderNumber', 'problem', 'productName', 'resolution', 'store']);
  assert.equal(accepted({ whatsapp: 628123456789, sku: 7 }).whatsapp, '');
});

test('accepts the three Resolution types and rejects every other warranty solution', () => {
  for (const key of Object.keys(RESOLUTION_TYPES)) assert.equal(accepted({ resolution: key }).resolution, key);
  const others = Object.keys(WARRANTY_SOLUTIONS).filter((key) => !(key in RESOLUTION_TYPES));
  assert.equal(others.length, Object.keys(WARRANTY_SOLUTIONS).length - 3);
  for (const key of others) assert.ok(errors({ resolution: key }).resolution, key);
  assert.ok(errors({ resolution: 'toString' }).resolution);
  assert.ok(errors({ resolution: '__proto__' }).resolution);
});

test('Resolution labels stay identical to the warranty solution labels', () => {
  assert.deepEqual(Object.keys(RESOLUTION_TYPES), ['spare_part', 'missing_item', 'wrong_item']);
  assert.deepEqual(Object.values(RESOLUTION_TYPES), ['Kirim sparepart', 'Kirim Barang Kurang', 'Kirim Barang Salah']);
  for (const key of Object.keys(RESOLUTION_TYPES)) assert.equal(RESOLUTION_TYPES[key], WARRANTY_SOLUTIONS[key]);
});

test('sameResolutionInput compares the eight input fields only', () => {
  const a = accepted({});
  assert.equal(sameResolutionInput(a, { ...a }), true);
  assert.equal(sameResolutionInput({ ...a, id: 'x', version: 9 }, a), true);
  for (const field of Object.keys(a)) {
    assert.equal(sameResolutionInput(a, { ...a, [field]: field === 'resolution' ? 'wrong_item' : `${a[field]}!` }), false, field);
  }
});

test('isResolutionRecord validates stored shape', () => {
  const record = {
    ...valid, id: 'RES-7a338492-4907-4629-89a0-8195b3897b36', version: 1,
    createdAt: '2026-11-13T03:00:00.000Z', updatedAt: '2026-11-13T03:00:00.000Z',
  };
  assert.equal(isResolutionRecord(record), true);
  assert.equal(isResolutionRecord(null), false);
  assert.equal(isResolutionRecord('x'), false);
  for (const patch of [
    { id: 'RES-1' }, { id: 'res-7a338492-4907-4629-89a0-8195b3897b36' }, { version: 0 }, { version: 1.5 }, { version: '1' },
    { createdAt: 'nope' }, { updatedAt: 5 }, { resolution: 'cancel' }, { customerName: 1 }, { sku: undefined },
  ]) assert.equal(isResolutionRecord({ ...record, ...patch }), false, JSON.stringify(patch));
});
