import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';

const modulePath = process.env.WARRANTY_PGLITE_MODULE || process.env.CARE_PGLITE_MODULE;

test('solution timestamp migration backfills history without touching updates and tracks solution changes only', { skip: !modulePath }, async () => {
  const { PGlite } = await import(pathToFileURL(modulePath).href);
  const db = new PGlite();
  const sql = await readFile(new URL('../../supabase/migrations/202611100001_warranty_solution_timestamp.sql', import.meta.url), 'utf8');
  try {
    // Mirrors the columns, update trigger, and access rules of the applied warranty migrations.
    await db.exec(`
      create role anon;
      create table public.warranty_tickets (
        ticket_id text primary key,
        status text not null default 'new',
        solution text,
        submitted_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      );
      create function public.gascomp_update_warranty_timestamp() returns trigger
      language plpgsql set search_path = '' as $$
      begin
        new.updated_at = now();
        return new;
      end;
      $$;
      create trigger warranty_tickets_updated before update on public.warranty_tickets
      for each row execute function public.gascomp_update_warranty_timestamp();
      alter table public.warranty_tickets enable row level security;
      grant select on public.warranty_tickets to anon;
      insert into public.warranty_tickets(ticket_id, status, solution, submitted_at, updated_at) values
        ('solved', 'closed', 'spare_part', '2026-10-05T03:00:00Z', '2026-10-20T03:00:00Z'),
        ('open', 'new', null, '2026-10-06T03:00:00Z', '2026-10-06T03:00:00Z');
    `);
    const row = async id => (await db.query('select * from warranty_tickets where ticket_id = $1', [id])).rows[0];
    const before = { solved: await row('solved'), open: await row('open') };

    await db.exec(sql);
    // Existing columns are untouched; solved history takes its last update as the solution time.
    assert.deepEqual(await row('solved'), { ...before.solved, solution_at: before.solved.updated_at });
    assert.deepEqual(await row('open'), { ...before.open, solution_at: null });
    const migrated = { solved: await row('solved'), open: await row('open') };
    await db.exec(sql);
    assert.deepEqual(await row('solved'), migrated.solved);
    assert.deepEqual(await row('open'), migrated.open);

    // A status-only update moves updated_at but keeps the solution time.
    await db.query("update warranty_tickets set status = 'reviewing' where ticket_id = 'solved'");
    let solved = await row('solved');
    assert.ok(solved.updated_at > migrated.solved.updated_at);
    assert.deepEqual(solved.solution_at, migrated.solved.solution_at);
    // Re-saving the same solution keeps it as well.
    await db.query("update warranty_tickets set solution = 'spare_part', status = 'closed' where ticket_id = 'solved'");
    assert.deepEqual((await row('solved')).solution_at, migrated.solved.solution_at);
    // Changing the solution records the time of that update.
    await db.query("update warranty_tickets set solution = 'wrong_item' where ticket_id = 'solved'");
    solved = await row('solved');
    assert.deepEqual(solved.solution_at, solved.updated_at);
    assert.ok(solved.solution_at > migrated.solved.solution_at);

    // The first solution on an open ticket is recorded; clearing it clears the time.
    await db.query("update warranty_tickets set solution = 'missing_item', status = 'closed' where ticket_id = 'open'");
    let open = await row('open');
    assert.deepEqual(open.solution_at, open.updated_at);
    await db.query("update warranty_tickets set solution = null where ticket_id = 'open'");
    open = await row('open');
    assert.equal(open.solution_at, null);

    // New tickets start without a solution time, and the trigger is active again after the backfill.
    await db.query("insert into warranty_tickets(ticket_id) values ('fresh')");
    assert.equal((await row('fresh')).solution_at, null);
    assert.equal((await db.query("select tgenabled from pg_trigger where tgname = 'warranty_tickets_updated'")).rows[0].tgenabled, 'O');

    await db.exec('set role anon');
    assert.deepEqual((await db.query('select * from warranty_tickets')).rows, []);
    await assert.rejects(db.query("update warranty_tickets set solution = 'spare_part'"), /permission denied/);
  } finally {
    await db.close();
  }
});
