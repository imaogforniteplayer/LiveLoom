\set ON_ERROR_STOP on
-- expect_error(sql): passes only if the statement is refused.
create function public.expect_error(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'refused as expected: %', sqlerrm; return; end;
  raise exception 'SHOULD HAVE FAILED: %', q;
end $$;
create function public.expect(q text, wanted bigint) returns void language plpgsql as $$
declare got bigint;
begin execute q into got; if got is distinct from wanted then raise exception '% returned %, wanted %', q, got, wanted; end if; end $$;
grant execute on function public.expect_error(text), public.expect(text, bigint) to anon, authenticated;

insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-0000000000ad');
insert into public.admin_roles values ('00000000-0000-0000-0000-0000000000ad', 'admin');
select public.expect('select count(*) from public.profiles', 3);

-- Creator A
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.overlays (id, owner_id, name, document, token_hash) values ('10000000-0000-0000-0000-000000000001', auth.uid(), 'A', '{}', '\x01');
insert into public.stream_sessions (id, owner_id, source) values ('20000000-0000-0000-0000-000000000001', auth.uid(), 'demo');
insert into public.viewer_profiles (owner_id, platform_id, external_viewer_id, display_name) values (auth.uid(), 'twitch', 'v1', 'Viewer');
insert into public.rewards (id, owner_id, name, cost) values ('30000000-0000-0000-0000-000000000001', auth.uid(), 'Song', 60);
select public.expect($q$select public.adjust_points((select id from public.viewer_profiles), 100, 'follow', 'k1')$q$, 100);
select public.expect($q$select public.adjust_points((select id from public.viewer_profiles), 100, 'follow', 'k1')$q$, 100);
select public.expect($q$select public.redeem_reward((select id from public.viewer_profiles), '30000000-0000-0000-0000-000000000001', 'r1')$q$, 40);
select public.expect_error($q$select public.redeem_reward((select id from public.viewer_profiles), '30000000-0000-0000-0000-000000000001', 'r2')$q$);
select public.expect('select count(*) from public.points_transactions', 2);
select public.expect_error($q$update public.viewer_profiles set balance = 999999$q$);
select public.expect_error($q$insert into public.viewer_profiles (owner_id, platform_id, external_viewer_id, display_name, balance) values (auth.uid(), 'kick', 'v2', 'x', 500)$q$);
select public.expect_error($q$insert into public.points_transactions (owner_id, viewer_id, amount, reason, idempotency_key) select auth.uid(), id, 5, 'x', 'z' from public.viewer_profiles$q$);
select public.expect_error($q$select private.apply_points(auth.uid(), null, 5, 'x', 'x', null)$q$);
select public.expect_error($q$select * from private.platform_tokens$q$);
select public.expect_error($q$insert into public.admin_roles values (auth.uid(), 'admin')$q$);
select public.expect_error($q$update public.subscriptions set tier = 'studio'$q$);
select public.expect_error($q$insert into public.entitlements (user_id, asset_id) values (auth.uid(), gen_random_uuid())$q$);
select public.expect_error($q$insert into public.marketplace_assets (category_id, title, storage_path, mime_type, size_bytes, licence) values ('panels','x','x','image/png',1,'x')$q$);
select public.expect('select count(*) from public.profiles', 1);
select public.expect('select count(*) from public.audit_logs', 0);
reset role;
select id as viewer_a from public.viewer_profiles \gset

-- Creator B cannot see or touch anything of A's
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select public.expect('select count(*) from public.overlays', 0);
select public.expect('select count(*) from public.viewer_profiles', 0);
select public.expect('select count(*) from public.points_transactions', 0);
select public.expect('with u as (update public.overlays set name = ''stolen'' returning 1) select count(*) from u', 0);
select public.expect('with d as (delete from public.overlays returning 1) select count(*) from d', 0);
select public.expect_error($q$insert into public.overlays (owner_id, name, document, token_hash) values ('00000000-0000-0000-0000-00000000000a', 'x', '{}', '\x02')$q$);
select public.expect_error(format($q$select public.adjust_points(%L, 1, 'x', 'b1')$q$, :'viewer_a'));
select public.expect_error($q$insert into public.stream_events (owner_id, session_id, platform_id, external_event_id, type, source, occurred_at, payload)
  values (auth.uid(), '20000000-0000-0000-0000-000000000001', 'twitch', 'e', 'follow', 'demo', now(), '{}')$q$);

-- Administrator
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000ad';
insert into public.marketplace_assets (id, category_id, title, storage_path, mime_type, size_bytes, licence, published, premium) values
  ('40000000-0000-0000-0000-000000000001','panels','Free','f','image/png',1,'CC0',true,false),
  ('40000000-0000-0000-0000-000000000002','panels','Paid','p','image/png',1,'Standard',true,true),
  ('40000000-0000-0000-0000-000000000003','panels','Draft','d','image/png',1,'Standard',false,false);
select public.expect('select count(*) from public.audit_logs where table_name = ''marketplace_assets''', 3);

-- Downloads respect entitlements
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
insert into public.downloads (user_id, asset_id) values (auth.uid(), '40000000-0000-0000-0000-000000000001');
select public.expect_error($q$insert into public.downloads (user_id, asset_id) values (auth.uid(), '40000000-0000-0000-0000-000000000002')$q$);
select public.expect_error($q$insert into public.downloads (user_id, asset_id) values (auth.uid(), '40000000-0000-0000-0000-000000000003')$q$);
select public.expect('select count(*) from public.marketplace_assets', 2);

-- Signed-out visitors
set role anon;
set request.jwt.claim.sub = '';
select public.expect('select count(*) from public.marketplace_assets', 2);
select public.expect_error('select * from public.overlays');
select public.expect_error('select * from public.profiles');
select public.expect_error($q$delete from public.marketplace_assets$q$);
select public.expect_error($q$select public.adjust_points(gen_random_uuid(), 1, 'x', 'x')$q$);
reset role;

-- Every public table has row level security switched on
select public.expect($q$select count(*) from pg_tables where schemaname = 'public' and not rowsecurity$q$, 0);
\echo 'DATABASE SECURITY TESTS PASSED'
