-- LiveLoom initial schema. Written for Supabase (PostgreSQL 15+).
-- Rule of thumb: every table has row level security, and clients receive only the privileges listed here.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text check (username ~ '^[A-Za-z0-9_]{3,30}$'),
  display_name text check (char_length(display_name) <= 80),
  avatar_path text,
  notification_prefs jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index profiles_username_key on public.profiles (lower(username));

create table public.admin_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'moderator')),
  granted_at timestamptz not null default now()
);

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admin_roles where user_id = auth.uid() and role = 'admin') $$;

create function private.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as
$$ begin insert into public.profiles (id) values (new.id); return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

-- Platforms ------------------------------------------------------------------------------
create table public.platforms (
  id text primary key,
  name text not null,
  status text not null default 'active' check (status in ('active', 'closed', 'destination')),
  capabilities jsonb not null default '{}'
);
create table public.platform_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  external_account_id text not null,
  scopes text[] not null default '{}',
  status text not null default 'disconnected' check (status in ('connected', 'disconnected', 'error')),
  created_at timestamptz not null default now(),
  unique (owner_id, platform_id, external_account_id)
);
-- OAuth tokens are never reachable by browser clients. Encrypt before storing.
create table private.platform_tokens (
  connection_id uuid primary key references public.platform_connections (id) on delete cascade,
  access_token_encrypted bytea not null,
  refresh_token_encrypted bytea,
  expires_at timestamptz
);

-- Streams and events ---------------------------------------------------------------------
create table public.stream_sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('demo', 'live')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (id, owner_id),
  check (ended_at is null or ended_at >= started_at)
);
create table public.stream_events (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null,
  platform_id text not null references public.platforms (id),
  external_event_id text not null,
  type text not null check (type in ('comment','gift','like','follow','share','subscription','viewer_join','viewer_count','raid','custom')),
  source text not null check (source in ('demo', 'live')),
  occurred_at timestamptz not null,
  payload jsonb not null,
  -- The composite key stops an event being attached to somebody else's session.
  foreign key (session_id, owner_id) references public.stream_sessions (id, owner_id) on delete cascade,
  unique (owner_id, platform_id, source, external_event_id)
);
create index stream_events_session_idx on public.stream_events (session_id, occurred_at);

-- Creator configuration ------------------------------------------------------------------
create table public.automations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  enabled boolean not null default true,
  priority int not null default 50 check (priority between 0 and 100),
  definition jsonb not null check (jsonb_typeof(definition) = 'object'),
  updated_at timestamptz not null default now()
);
create table public.overlays (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  document jsonb not null check (jsonb_typeof(document) = 'object' and pg_column_size(document) < 8000000),
  token_hash bytea not null unique,
  updated_at timestamptz not null default now()
);
create table public.overlay_templates (
  id text primary key,
  name text not null,
  document jsonb not null,
  published boolean not null default false
);
create table public.games (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('wheel', 'giveaway', 'subathon', 'likeathon', 'points_drop', 'challenge')),
  config jsonb not null default '{}',
  state jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create table public.chat_commands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  command text not null check (command ~ '^![A-Za-z0-9_-]{1,30}$'),
  response text not null check (char_length(response) between 1 and 300),
  cooldown_seconds int not null default 0 check (cooldown_seconds between 0 and 3600),
  enabled boolean not null default true
);
create unique index chat_commands_owner_command_key on public.chat_commands (owner_id, lower(command));
create table public.tts_settings (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  settings jsonb not null default '{}'
);

-- Loyalty: balances change only through the functions below -------------------------------
create table public.viewer_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  external_viewer_id text not null,
  display_name text not null,
  balance bigint not null default 0 check (balance >= 0),
  unique (owner_id, platform_id, external_viewer_id),
  unique (id, owner_id)
);
create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  cost int not null check (cost > 0),
  active boolean not null default true
);
create table public.points_transactions (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  viewer_id uuid not null,
  amount int not null check (amount <> 0),
  reason text not null check (char_length(reason) between 1 and 120),
  reward_id uuid references public.rewards (id) on delete set null,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  created_at timestamptz not null default now(),
  foreign key (viewer_id, owner_id) references public.viewer_profiles (id, owner_id) on delete cascade,
  unique (owner_id, idempotency_key)
);
create index points_transactions_viewer_idx on public.points_transactions (viewer_id, created_at desc);

create function private.apply_points(p_owner uuid, p_viewer uuid, p_amount int, p_reason text, p_key text, p_reward uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_balance bigint;
begin
  if p_owner is null then raise exception 'not signed in' using errcode = '42501'; end if;
  select balance into v_balance from public.viewer_profiles where id = p_viewer and owner_id = p_owner for update;
  if not found then raise exception 'viewer not found' using errcode = '42501'; end if;
  -- A repeated key (retry or duplicate event) changes nothing.
  if exists (select 1 from public.points_transactions where owner_id = p_owner and idempotency_key = p_key) then return v_balance; end if;
  if v_balance + p_amount < 0 then raise exception 'not enough points' using errcode = '23514'; end if;
  insert into public.points_transactions (owner_id, viewer_id, amount, reason, reward_id, idempotency_key)
  values (p_owner, p_viewer, p_amount, p_reason, p_reward, p_key);
  update public.viewer_profiles set balance = balance + p_amount where id = p_viewer returning balance into v_balance;
  return v_balance;
end $$;

create function public.adjust_points(p_viewer uuid, p_amount int, p_reason text, p_key text)
returns bigint language sql security definer set search_path = '' as
$$ select private.apply_points(auth.uid(), p_viewer, p_amount, p_reason, 'adjust:' || p_key, null) $$;

create function public.redeem_reward(p_viewer uuid, p_reward uuid, p_key text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare r public.rewards;
begin
  select * into r from public.rewards where id = p_reward and owner_id = auth.uid() and active;
  if not found then raise exception 'reward not available' using errcode = '42501'; end if;
  return private.apply_points(auth.uid(), p_viewer, -r.cost, 'Redeemed ' || left(r.name, 80), 'redeem:' || p_key, r.id);
end $$;

-- Marketplace ----------------------------------------------------------------------------
create table public.asset_categories (id text primary key, name text not null, featured boolean not null default false);
create table public.marketplace_assets (
  id uuid primary key default gen_random_uuid(),
  category_id text not null references public.asset_categories (id),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '',
  theme text,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/png','image/jpeg','image/webp','image/gif','video/webm','video/mp4')),
  size_bytes bigint not null check (size_bytes between 1 and 104857600),
  licence text not null,
  premium boolean not null default false,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create index marketplace_assets_category_idx on public.marketplace_assets (category_id) where published;
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  asset_id uuid not null references public.marketplace_assets (id),
  provider_reference text not null unique,
  created_at timestamptz not null default now()
);
create table public.entitlements (
  user_id uuid not null references auth.users (id) on delete cascade,
  asset_id uuid not null references public.marketplace_assets (id) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (user_id, asset_id)
);
create table public.downloads (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  asset_id uuid not null references public.marketplace_assets (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table public.favourites (
  user_id uuid not null references auth.users (id) on delete cascade,
  asset_id uuid not null references public.marketplace_assets (id) on delete cascade,
  primary key (user_id, asset_id)
);
create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80)
);
create table public.collection_items (
  collection_id uuid not null references public.collections (id) on delete cascade,
  asset_id uuid not null references public.marketplace_assets (id) on delete cascade,
  primary key (collection_id, asset_id)
);

-- Commerce, notices and administration ---------------------------------------------------
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tier text not null default 'free' check (tier in ('free', 'pro', 'studio')),
  status text not null default 'active',
  provider_reference text,
  current_period_end timestamptz
);
create table public.gear_listings (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  name text not null,
  description text not null default '',
  retailer text,
  url text check (url is null or url ~ '^https://'),
  image_path text,
  price_cents int check (price_cents >= 0),
  currency text check (currency ~ '^[A-Z]{3}$'),
  specifications jsonb not null default '{}',
  is_sample boolean not null default true,
  published boolean not null default false,
  check ((price_cents is null) = (currency is null))
);
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  table_name text not null,
  record_id text,
  created_at timestamptz not null default now()
);
create function private.audit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (actor_id, action, table_name, record_id)
  values (auth.uid(), tg_op, tg_table_name, coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id', to_jsonb(new) ->> 'user_id', to_jsonb(old) ->> 'user_id'));
  return null;
end $$;
create trigger audit_assets after insert or update or delete on public.marketplace_assets for each row execute function private.audit();
create trigger audit_gear after insert or update or delete on public.gear_listings for each row execute function private.audit();
create trigger audit_roles after insert or update or delete on public.admin_roles for each row execute function private.audit();

-- Privileges: start from nothing, then grant what each role needs --------------------------
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.adjust_points(uuid, int, text, text), public.redeem_reward(uuid, uuid, text) to authenticated;

grant select on public.platforms, public.asset_categories, public.marketplace_assets, public.gear_listings, public.overlay_templates to anon, authenticated;
grant insert, update, delete on public.platforms, public.asset_categories, public.marketplace_assets, public.gear_listings, public.overlay_templates to authenticated;

grant select on public.profiles, public.admin_roles, public.platform_connections, public.viewer_profiles, public.points_transactions,
  public.purchases, public.entitlements, public.downloads, public.subscriptions, public.notifications, public.audit_logs to authenticated;
grant update (username, display_name, avatar_path, notification_prefs) on public.profiles to authenticated;
grant delete on public.platform_connections to authenticated;
grant insert (owner_id, platform_id, external_viewer_id, display_name), update (display_name), delete on public.viewer_profiles to authenticated;
grant insert on public.downloads to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.stream_sessions, public.stream_events, public.automations, public.overlays, public.games,
  public.chat_commands, public.tts_settings, public.rewards, public.favourites, public.collections, public.collection_items to authenticated;

-- Policies ---------------------------------------------------------------------------------
create policy own_read on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy own_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy own_read on public.admin_roles for select to authenticated using (user_id = auth.uid() or public.is_admin());

do $$ declare t text; begin
  foreach t in array array['platform_connections','stream_sessions','stream_events','automations','overlays','games','chat_commands','tts_settings','rewards','viewer_profiles'] loop
    execute format('create policy owner_all on public.%I for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t);
  end loop;
  foreach t in array array['favourites','collections'] loop
    execute format('create policy owner_all on public.%I for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
  foreach t in array array['purchases','entitlements','subscriptions','notifications','downloads'] loop
    execute format('create policy own_read on public.%I for select to authenticated using (user_id = auth.uid())', t);
  end loop;
  foreach t in array array['platforms','asset_categories','marketplace_assets','gear_listings','overlay_templates'] loop
    execute format('create policy admin_write on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
create policy owner_read on public.points_transactions for select to authenticated using (owner_id = auth.uid());
create policy own_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy admin_read on public.audit_logs for select to authenticated using (public.is_admin());
create policy everyone_read on public.platforms for select to anon, authenticated using (true);
create policy everyone_read on public.asset_categories for select to anon, authenticated using (true);
create policy published_read on public.marketplace_assets for select to anon, authenticated using (published);
create policy published_read on public.gear_listings for select to anon, authenticated using (published);
create policy published_read on public.overlay_templates for select to anon, authenticated using (published);
create policy entitled_download on public.downloads for insert to authenticated with check (
  user_id = auth.uid() and exists (
    select 1 from public.marketplace_assets a where a.id = asset_id and a.published
      and (not a.premium or exists (select 1 from public.entitlements e where e.asset_id = a.id and e.user_id = auth.uid()))));
create policy owner_items on public.collection_items for all to authenticated
  using (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.collections c where c.id = collection_id and c.user_id = auth.uid()));
