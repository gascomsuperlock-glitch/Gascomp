import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
const rows = Array.from({ length: 1201 }, (_, index) => ({ ticket_id: `T-${String(index).padStart(4, '0')}`, submitted_at: '2026-09-15T00:00:00Z', updated_at: '2026-09-15T00:00:00Z', solution: index === 7 ? 'spare_part' : null, solution_at: index === 7 ? '2026-09-20T00:00:00Z' : null, status: 'new', deleted_at: index === 5 ? '2026-09-15' : null }));
const calls = [];
const filters = [];
globalThis.exportClient = { from(table) {
  assert.equal(table, 'warranty_tickets');
  const query = { select() { return this; }, order() { return this; }, range(start, end) { this.start=start; this.end=end; calls.push([start,end]); return this; }, gte(column, value) { filters.push(['gte',column,value]); return this; }, lt(column,value) { filters.push(['lt',column,value]); return this; }, then(resolve) { resolve({ data: rows.slice(this.start,this.end+1), error: null }); } };
  return query;
} };
const hooks = registerHooks({resolve(specifier,context,next) {
  if (specifier === 'server-only') return {url:'data:text/javascript,export{}',shortCircuit:true};
  if (specifier.endsWith('/supabase/server')) return {url:'data:text/javascript,export const createAdminSupabaseClient=()=>globalThis.exportClient;',shortCircuit:true};
  if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return next(specifier+'.ts',context);
  return next(specifier,context);
}});
const { listSupabaseTickets }=await import('./supabase-ticket-store.ts');hooks.deregister();
const bounds={start:'2026-08-31T17:00:00.000Z',end:'2026-09-30T17:00:00.000Z'};
const expectedFilters=column=>[['gte',column,bounds.start],['lt',column,bounds.end]];
test('monthly export reads beyond 1000 records, excludes deleted tickets, and skips evidence',async()=>{
  calls.length=0;filters.length=0;
  const tickets=await listSupabaseTickets(bounds);
  assert.equal(tickets.length,1200);
  assert.deepEqual(calls,[[0,499],[500,999],[1000,1499]]);
  assert.deepEqual(filters,[...expectedFilters('submitted_at'),...expectedFilters('submitted_at'),...expectedFilters('submitted_at')]);
  assert.ok(tickets.some(ticket=>ticket.ticketId==='T-1200'));
});
test('solution-date export filters the solution time column and maps it onto tickets',async()=>{
  calls.length=0;filters.length=0;
  const tickets=await listSupabaseTickets(bounds,'solution');
  assert.deepEqual(filters.slice(0,2),expectedFilters('solution_at'));
  assert.ok(filters.every(([,column])=>column==='solution_at'));
  assert.equal(tickets.find(ticket=>ticket.ticketId==='T-0007').solutionAt,'2026-09-20T00:00:00Z');
  assert.equal(tickets.find(ticket=>ticket.ticketId==='T-0008').solutionAt,null);
});
