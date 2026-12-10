-- LiveLoom 0002: account levels, overlays stored in the account, and one workspace per account.
--
-- A signed-in account is "basic" (email and password only) or "connected" (it has signed in with, or
-- linked, Twitch, Google/YouTube or TikTok). Connected accounts get higher limits and custom CSS.
-- The limits are enforced here, in the database, so no browser can skip them.

create function private.account_level(p_user uuid) returns text language sql stable security definer set search_path = '' as
$$ select case when exists (
     select 1 from auth.identities where user_id = p_user and provider in ('twitch', 'google', 'custom:tiktok')
   ) then 'connected' else 'basic' end $$;

create function private.overlay_limit(p_user uuid) returns int language sql stable set search_path = '' as
$$ select case when private.account_level(p_user) = 'connected' then 25 else 3 end $$;

create function private.rule_limit(p_user uuid) returns int language sql stable set search_path = '' as
$$ select case when private.account_level(p_user) = 'connected' then 100 else 10 end $$;

-- Overlays: the link carries only the overlay id and a secret key; the design is read from here.
alter table public.overlays
  add column link_key text check (link_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  add column bundle jsonb not null default '{}' check (jsonb_typeof(bundle) = 'object' and pg_column_size(bundle) < 2000000);

create function private.overlays_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.link_key is not null then
    new.token_hash := sha256(convert_to(new.link_key, 'UTF8'));
  end if;
  new.updated_at := now();
  -- An upsert of an overlay that already exists reaches this trigger as an INSERT, so only count new ones.
  if tg_op = 'INSERT' and not exists (select 1 from public.overlays where id = new.id)
     and (select count(*) from public.overlays where owner_id = new.owner_id) >= private.overlay_limit(new.owner_id) then
    raise exception 'overlay limit reached for this account level' using errcode = 'P0001';
  end if;
  if coalesce(new.document ->> 'css', '') <> '' and private.account_level(new.owner_id) <> 'connected' then
    raise exception 'custom CSS needs a connected account' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger overlays_guard before insert or update on public.overlays for each row execute function private.overlays_guard();

-- Anyone holding the link can read that one design. Nothing else is readable without signing in.
create function public.get_overlay(p_id uuid, p_key text) returns jsonb language sql stable security definer set search_path = '' as
$$ select jsonb_build_object('document', o.document, 'bundle', o.bundle, 'updatedAt', o.updated_at)
   from public.overlays o
   where o.id = p_id and p_key ~ '^[A-Za-z0-9_-]{16,64}$' and o.token_hash = sha256(convert_to(p_key, 'UTF8')) $$;

-- Workspace: rules, commands, wheel, rewards, chat safety and gear, one row per account.
create table public.workspaces (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 2000000),
  updated_at timestamptz not null default now()
);
create function private.workspaces_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if jsonb_typeof(new.data -> 'rules') = 'array' and jsonb_array_length(new.data -> 'rules') > private.rule_limit(new.owner_id) then
    raise exception 'rule limit reached for this account level' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger workspaces_guard before insert or update on public.workspaces for each row execute function private.workspaces_guard();

-- What the signed-in person sees about their own level.
create function public.my_level() returns jsonb language sql stable security definer set search_path = '' as
$$ select jsonb_build_object(
     'level', private.account_level(auth.uid()),
     'overlays', (select count(*) from public.overlays where owner_id = auth.uid()),
     'overlayLimit', private.overlay_limit(auth.uid()),
     'ruleLimit', private.rule_limit(auth.uid()),
     'customCss', private.account_level(auth.uid()) = 'connected') $$;

-- Privileges and policies for the new pieces --------------------------------------------------
alter table public.workspaces enable row level security;
revoke all on public.workspaces from anon, authenticated;
grant select, insert, update, delete on public.workspaces to authenticated;
create policy owner_all on public.workspaces for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.adjust_points(uuid, int, text, text), public.redeem_reward(uuid, uuid, text) to authenticated;
grant execute on function public.get_overlay(uuid, text) to anon, authenticated;
grant execute on function public.my_level() to authenticated;
