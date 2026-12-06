-- Run once in Supabase → SQL Editor → New query → Run
-- https://supabase.com/dashboard

create table if not exists kaplao_users (
  id uuid primary key,
  nickname text not null,
  email text not null,
  password_hash text not null,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create unique index if not exists kaplao_users_nickname_lower
  on kaplao_users (lower(nickname));

create unique index if not exists kaplao_users_email_lower
  on kaplao_users (lower(email));

create table if not exists kaplao_verification_codes (
  email text primary key,
  code text not null,
  expires_at timestamptz not null,
  purpose text not null default 'verify_email'
);

alter table if exists kaplao_verification_codes
  add column if not exists purpose text not null default 'verify_email';


create table if not exists kaplao_device_sessions (
  code text primary key,
  status text not null,
  expires_at timestamptz not null,
  token text,
  nickname text,
  email text
);

-- IMPORTANT: service writes must stick. Disable RLS on auth helper tables.
alter table if exists kaplao_device_sessions disable row level security;
alter table if exists kaplao_verification_codes disable row level security;
-- users table: keep writable for service role; disable RLS if login/register fails oddly
alter table if exists kaplao_users disable row level security;

-- Game admins (server-verified privileges). Super-admin panel owner is hardcoded in app code.
create table if not exists kaplao_admins (
  email text primary key,
  created_at timestamptz not null default now(),
  created_by text
);

create unique index if not exists kaplao_admins_email_lower
  on kaplao_admins (lower(email));

alter table if exists kaplao_admins disable row level security;

-- Per-player rights + nickname preset (style JSON lives in kaplao_nickname_presets).
create table if not exists kaplao_player_roles (
  email text primary key,
  permission text not null default 'none',
  rights jsonb not null default '[]'::jsonb,
  nickname_preset text not null default 'none',
  updated_at timestamptz not null default now(),
  updated_by text
);

create unique index if not exists kaplao_player_roles_email_lower
  on kaplao_player_roles (lower(email));

alter table if exists kaplao_player_roles disable row level security;

alter table if exists kaplao_player_roles
  add column if not exists rights jsonb not null default '[]'::jsonb;

-- Custom nickname presets with full Easy Text Effects style JSON (built-in: none).
create table if not exists kaplao_nickname_presets (
  name text primary key,
  created_at timestamptz not null default now(),
  created_by text,
  style jsonb not null default '{}'::jsonb
);

create unique index if not exists kaplao_nickname_presets_name_lower
  on kaplao_nickname_presets (lower(name));

alter table if exists kaplao_nickname_presets disable row level security;

alter table if exists kaplao_nickname_presets
  add column if not exists style jsonb not null default '{}'::jsonb;

-- Player action logs for admin panel (stored in Supabase; file fallback in data/player-logs.json).
create table if not exists kaplao_player_logs (
  id uuid primary key,
  action text not null,
  created_at timestamptz not null default now(),
  nickname text not null default '',
  email text not null default '',
  level_title text,
  actor_nickname text,
  actor_email text,
  metadata jsonb
);

create index if not exists kaplao_player_logs_created_at
  on kaplao_player_logs (created_at desc);

alter table if exists kaplao_player_logs disable row level security;

create table if not exists kaplao_player_log_settings (
  id text primary key,
  auto_delete text not null default 'none',
  updated_at timestamptz not null default now(),
  updated_by text
);

insert into kaplao_player_log_settings (id, auto_delete)
values ('default', 'none')
on conflict (id) do nothing;

alter table if exists kaplao_player_log_settings disable row level security;

-- Admin-granted runner skins (per player, independent of admin/mod role).
create table if not exists kaplao_player_skins (
  email text not null,
  skin_id text not null,
  granted_at timestamptz not null default now(),
  granted_by text,
  primary key (email, skin_id)
);

create index if not exists kaplao_player_skins_email_lower
  on kaplao_player_skins (lower(email));

alter table if exists kaplao_player_skins disable row level security;

-- One-time migration helper (safe to re-run):
insert into kaplao_player_roles (email, permission, nickname_preset)
select email, 'admin', 'none'
from kaplao_admins
on conflict (email) do update
  set permission = excluded.permission,
      nickname_preset = coalesce(kaplao_player_roles.nickname_preset, excluded.nickname_preset);

-- Gazyava web game global leaderboard (best score per player per mode)
create table if not exists kaplao_gazyava_scores (
  id uuid primary key,
  mode text not null check (mode in ('classic', 'hardcore')),
  player_key text not null,
  nickname text not null,
  email text,
  is_verified_account boolean not null default false,
  score integer not null,
  rank text not null default 'C',
  ending_id text not null default 'dawn_win',
  ending_title text not null default '',
  duration_sec integer not null default 0,
  golden_sips integer not null default 0,
  combos integer not null default 0,
  max_noise integer not null default 0,
  shop_purchases integer not null default 0,
  unflushed_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists kaplao_gazyava_scores_mode_player
  on kaplao_gazyava_scores (mode, player_key);

create index if not exists kaplao_gazyava_scores_mode_score
  on kaplao_gazyava_scores (mode, score desc, updated_at asc);

alter table if exists kaplao_gazyava_scores disable row level security;

-- Gazyava audit summary columns on scores + isolated admin-only detailed run logs
alter table if exists kaplao_gazyava_scores
  add column if not exists audit_status text not null default 'clean',
  add column if not exists audit_flags jsonb not null default '[]'::jsonb,
  add column if not exists recomputed_score integer;

create table if not exists kaplao_gazyava_run_logs (
  score_id uuid primary key references kaplao_gazyava_scores(id) on delete cascade,
  mode text not null check (mode in ('classic', 'hardcore')),
  player_key text not null,
  nickname text not null,
  email text,
  claimed_score integer not null,
  recomputed_score integer not null,
  audit_status text not null default 'clean',
  audit_flags jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table if exists kaplao_gazyava_run_logs disable row level security;

alter table if exists kaplao_gazyava_scores
  add column if not exists best_run_id uuid;

create table if not exists kaplao_gazyava_runs (
  id uuid primary key,
  mode text not null check (mode in ('classic', 'hardcore', 'tutorial')),
  player_key text not null,
  nickname text not null,
  email text,
  is_verified_account boolean not null default false,
  score integer not null,
  rank text not null default 'C',
  ending_id text not null default 'dawn_win',
  ending_title text not null default '',
  duration_sec integer not null default 0,
  golden_sips integer not null default 0,
  combos integer not null default 0,
  max_noise integer not null default 0,
  shop_purchases integer not null default 0,
  unflushed_count integer not null default 0,
  score_id uuid references kaplao_gazyava_scores(id) on delete set null,
  placed_on_board boolean not null default false,
  achieved_position integer,
  audit_status text not null default 'clean',
  audit_flags jsonb not null default '[]'::jsonb,
  recomputed_score integer,
  summary jsonb not null default '{}'::jsonb,
  events jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists kaplao_gazyava_runs_created_at_idx
  on kaplao_gazyava_runs (created_at desc);

create index if not exists kaplao_gazyava_runs_mode_created_idx
  on kaplao_gazyava_runs (mode, created_at desc);

alter table if exists kaplao_gazyava_runs disable row level security;

-- Kaplao Economy (KapCoins, Catalog, UUID Inventory, Transactions, Rewards, Settings)
create table if not exists kaplao_wallets (
  email text primary key,
  balance bigint not null default 0 check (balance >= 0),
  total_earned bigint not null default 0,
  total_spent bigint not null default 0,
  updated_at timestamptz not null default now()
);

create unique index if not exists kaplao_wallets_email_lower
  on kaplao_wallets (lower(email));

alter table if exists kaplao_wallets disable row level security;

create table if not exists kaplao_item_catalog (
  id text primary key,
  item_type text not null check (item_type in ('skin', 'nickname_preset')),
  target_key text not null,
  display_name text not null,
  description text not null default '',
  rarity text not null default 'common' check (rarity in ('common', 'rare', 'epic', 'legendary', 'mythic')),
  shop_price bigint,
  is_available_in_shop boolean not null default false,
  is_tradeable boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists kaplao_item_catalog_type_sort_idx
  on kaplao_item_catalog (item_type, sort_order, created_at);

alter table if exists kaplao_item_catalog disable row level security;

insert into kaplao_item_catalog (
  id,
  item_type,
  target_key,
  display_name,
  description,
  rarity,
  shop_price,
  is_available_in_shop,
  is_tradeable,
  sort_order
)
values
  (
    'skin:admin_dude_monster',
    'skin',
    'admin_dude_monster',
    'Dude Monster',
    'Exclusive blue runner monster skin.',
    'epic',
    500,
    false,
    true,
    10
  ),
  (
    'skin:admin_owlet_monster',
    'skin',
    'admin_owlet_monster',
    'Owlet Monster',
    'Exclusive owlet runner monster skin.',
    'epic',
    500,
    false,
    true,
    20
  ),
  (
    'skin:admin_pink_monster',
    'skin',
    'admin_pink_monster',
    'Pink Monster',
    'Exclusive pink runner monster skin.',
    'epic',
    500,
    false,
    true,
    30
  )
on conflict (id) do nothing;

create table if not exists kaplao_inventory_items (
  id uuid primary key default gen_random_uuid(),
  owner_email text not null,
  item_id text not null references kaplao_item_catalog(id) on delete restrict,
  status text not null default 'owned' check (status in ('owned', 'listed', 'in_trade')),
  is_tradeable boolean not null default true,
  acquired_via text not null default 'shop' check (acquired_via in ('shop', 'admin', 'market', 'trade', 'reward')),
  acquired_at timestamptz not null default now()
);

create index if not exists kaplao_inventory_owner_status_idx
  on kaplao_inventory_items (lower(owner_email), status);

create index if not exists kaplao_inventory_item_id_idx
  on kaplao_inventory_items (item_id);

alter table if exists kaplao_inventory_items disable row level security;

create table if not exists kaplao_economy_transactions (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  amount bigint not null,
  balance_after bigint not null,
  tx_type text not null check (
    tx_type in (
      'daily',
      'social',
      'playtime',
      'script_reward',
      'shop_buy',
      'admin_grant',
      'admin_deduct',
      'market_buy',
      'market_sell',
      'trade'
    )
  ),
  reference_id text,
  description text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists kaplao_economy_tx_email_created_idx
  on kaplao_economy_transactions (lower(email), created_at desc);

create index if not exists kaplao_economy_tx_created_idx
  on kaplao_economy_transactions (created_at desc);

alter table if exists kaplao_economy_transactions disable row level security;

create table if not exists kaplao_reward_claims (
  email text not null,
  claim_key text not null,
  last_claimed_at timestamptz not null default now(),
  streak_count integer not null default 1,
  claim_count integer not null default 1,
  primary key (email, claim_key)
);

create index if not exists kaplao_reward_claims_email_lower
  on kaplao_reward_claims (lower(email));

alter table if exists kaplao_reward_claims disable row level security;

create table if not exists kaplao_economy_settings (
  id text primary key,
  daily_base_reward integer not null default 50,
  daily_streak_bonus integer not null default 15,
  discord_url text not null default '',
  discord_reward integer not null default 150,
  telegram_url text not null default '',
  telegram_reward integer not null default 150,
  youtube_url text not null default '',
  youtube_reward integer not null default 150,
  updated_at timestamptz not null default now()
);

insert into kaplao_economy_settings (id)
values ('default')
on conflict (id) do nothing;

alter table if exists kaplao_economy_settings disable row level security;

create or replace function kaplao_adjust_balance(
  p_email text,
  p_amount bigint,
  p_tx_type text,
  p_ref text default null,
  p_desc text default ''
)
returns table (
  ok boolean,
  new_balance bigint,
  error_msg text
)
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_now timestamptz := now();
  v_balance bigint := 0;
  v_next_balance bigint := 0;
  v_tx_type text := lower(trim(coalesce(p_tx_type, '')));
begin
  if v_email = '' then
    return query select false, 0::bigint, 'Email is required.'::text;
    return;
  end if;

  if p_amount is null or p_amount = 0 then
    return query select false, 0::bigint, 'Amount must be non-zero.'::text;
    return;
  end if;

  if v_tx_type = '' then
    v_tx_type := case when p_amount > 0 then 'admin_grant' else 'admin_deduct' end;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email, 0, 0, 0, v_now)
  on conflict (email) do nothing;

  select w.balance
  into v_balance
  from kaplao_wallets w
  where w.email = v_email
  for update;

  if v_balance + p_amount < 0 then
    return query select false, v_balance, 'Insufficient KapCoins balance.'::text;
    return;
  end if;

  v_next_balance := v_balance + p_amount;

  update kaplao_wallets
  set balance = v_next_balance,
      total_earned = total_earned + case when p_amount > 0 then p_amount else 0 end,
      total_spent = total_spent + case when p_amount < 0 then abs(p_amount) else 0 end,
      updated_at = v_now
  where email = v_email;

  insert into kaplao_economy_transactions (
    email,
    amount,
    balance_after,
    tx_type,
    reference_id,
    description,
    created_at
  )
  values (
    v_email,
    p_amount,
    v_next_balance,
    v_tx_type,
    nullif(trim(coalesce(p_ref, '')), ''),
    coalesce(p_desc, ''),
    v_now
  );

  return query select true, v_next_balance, null::text;
end;
$$;

create or replace function kaplao_buy_catalog_item(
  p_email text,
  p_item_id text
)
returns table (
  ok boolean,
  new_balance bigint,
  inventory_id uuid,
  error_msg text
)
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_item_id text := trim(coalesce(p_item_id, ''));
  v_now timestamptz := now();
  v_balance bigint := 0;
  v_next_balance bigint := 0;
  v_item kaplao_item_catalog%rowtype;
  v_inv_id uuid;
begin
  if v_email = '' then
    return query select false, 0::bigint, null::uuid, 'Email is required.'::text;
    return;
  end if;

  if v_item_id = '' then
    return query select false, 0::bigint, null::uuid, 'Item ID is required.'::text;
    return;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email, 0, 0, 0, v_now)
  on conflict (email) do nothing;

  select w.balance
  into v_balance
  from kaplao_wallets w
  where w.email = v_email
  for update;

  select *
  into v_item
  from kaplao_item_catalog c
  where c.id = v_item_id;

  if not found then
    return query select false, v_balance, null::uuid, 'Item not found in catalog.'::text;
    return;
  end if;

  if not v_item.is_available_in_shop or v_item.shop_price is null or v_item.shop_price < 0 then
    return query select false, v_balance, null::uuid, 'Item is not available for purchase in the shop.'::text;
    return;
  end if;

  if v_balance < v_item.shop_price then
    return query select false, v_balance, null::uuid, 'Not enough KapCoins.'::text;
    return;
  end if;

  v_next_balance := v_balance - v_item.shop_price;

  update kaplao_wallets
  set balance = v_next_balance,
      total_spent = total_spent + v_item.shop_price,
      updated_at = v_now
  where email = v_email;

  insert into kaplao_inventory_items (
    owner_email,
    item_id,
    status,
    is_tradeable,
    acquired_via,
    acquired_at
  )
  values (
    v_email,
    v_item.id,
    'owned',
    v_item.is_tradeable,
    'shop',
    v_now
  )
  returning id into v_inv_id;

  insert into kaplao_economy_transactions (
    email,
    amount,
    balance_after,
    tx_type,
    reference_id,
    description,
    created_at
  )
  values (
    v_email,
    -v_item.shop_price,
    v_next_balance,
    'shop_buy',
    v_inv_id::text,
    'Purchased ' || v_item.display_name,
    v_now
  );

  return query select true, v_next_balance, v_inv_id, null::text;
end;
$$;

create or replace function kaplao_claim_daily_reward(
  p_email text
)
returns table (
  ok boolean,
  reward_amount bigint,
  new_balance bigint,
  streak integer,
  next_claim_at timestamptz,
  error_msg text
)
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_now timestamptz := now();
  v_balance bigint := 0;
  v_next_balance bigint := 0;
  v_settings kaplao_economy_settings%rowtype;
  v_claim kaplao_reward_claims%rowtype;
  v_streak integer := 1;
  v_reward bigint := 0;
  v_next_claim timestamptz;
begin
  if v_email = '' then
    return query select false, 0::bigint, 0::bigint, 0, null::timestamptz, 'Email is required.'::text;
    return;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email, 0, 0, 0, v_now)
  on conflict (email) do nothing;

  select w.balance
  into v_balance
  from kaplao_wallets w
  where w.email = v_email
  for update;

  insert into kaplao_economy_settings (id)
  values ('default')
  on conflict (id) do nothing;

  select *
  into v_settings
  from kaplao_economy_settings s
  where s.id = 'default';

  select *
  into v_claim
  from kaplao_reward_claims rc
  where rc.email = v_email and rc.claim_key = 'daily'
  for update;

  if found then
    if (v_now - v_claim.last_claimed_at) < interval '24 hours' then
      v_next_claim := v_claim.last_claimed_at + interval '24 hours';
      return query select false, 0::bigint, v_balance, v_claim.streak_count, v_next_claim, 'Daily reward is on cooldown.'::text;
      return;
    end if;

    if (v_now - v_claim.last_claimed_at) < interval '48 hours' then
      v_streak := least(v_claim.streak_count + 1, 7);
    else
      v_streak := 1;
    end if;

    update kaplao_reward_claims
    set last_claimed_at = v_now,
        streak_count = v_streak,
        claim_count = claim_count + 1
    where email = v_email and claim_key = 'daily';
  else
    v_streak := 1;
    insert into kaplao_reward_claims (email, claim_key, last_claimed_at, streak_count, claim_count)
    values (v_email, 'daily', v_now, 1, 1);
  end if;

  v_reward := greatest(0, coalesce(v_settings.daily_base_reward, 50) + (v_streak - 1) * coalesce(v_settings.daily_streak_bonus, 15))::bigint;
  v_next_balance := v_balance + v_reward;
  v_next_claim := v_now + interval '24 hours';

  update kaplao_wallets
  set balance = v_next_balance,
      total_earned = total_earned + v_reward,
      updated_at = v_now
  where email = v_email;

  insert into kaplao_economy_transactions (
    email,
    amount,
    balance_after,
    tx_type,
    reference_id,
    description,
    created_at
  )
  values (
    v_email,
    v_reward,
    v_next_balance,
    'daily',
    'daily_streak_' || v_streak,
    'Daily bonus (Day ' || v_streak || '/7)',
    v_now
  );

  return query select true, v_reward, v_next_balance, v_streak, v_next_claim, null::text;
end;
$$;

create or replace function kaplao_claim_social_reward(
  p_email text,
  p_platform text
)
returns table (
  ok boolean,
  reward_amount bigint,
  new_balance bigint,
  error_msg text
)
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_platform text := lower(trim(coalesce(p_platform, '')));
  v_claim_key text;
  v_now timestamptz := now();
  v_balance bigint := 0;
  v_next_balance bigint := 0;
  v_settings kaplao_economy_settings%rowtype;
  v_url text := '';
  v_reward_int integer := 0;
  v_reward bigint := 0;
  v_inserted_key text;
begin
  if v_email = '' then
    return query select false, 0::bigint, 0::bigint, 'Email is required.'::text;
    return;
  end if;

  if v_platform not in ('discord', 'telegram', 'youtube') then
    return query select false, 0::bigint, 0::bigint, 'Unsupported social platform.'::text;
    return;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email, 0, 0, 0, v_now)
  on conflict (email) do nothing;

  select w.balance
  into v_balance
  from kaplao_wallets w
  where w.email = v_email
  for update;

  insert into kaplao_economy_settings (id)
  values ('default')
  on conflict (id) do nothing;

  select *
  into v_settings
  from kaplao_economy_settings s
  where s.id = 'default';

  if v_platform = 'discord' then
    v_url := coalesce(v_settings.discord_url, '');
    v_reward_int := coalesce(v_settings.discord_reward, 150);
  elsif v_platform = 'telegram' then
    v_url := coalesce(v_settings.telegram_url, '');
    v_reward_int := coalesce(v_settings.telegram_reward, 150);
  else
    v_url := coalesce(v_settings.youtube_url, '');
    v_reward_int := coalesce(v_settings.youtube_reward, 150);
  end if;

  if trim(v_url) = '' then
    return query select false, 0::bigint, v_balance, 'This social quest is not configured.'::text;
    return;
  end if;

  v_claim_key := 'social_' || v_platform;

  insert into kaplao_reward_claims (email, claim_key, last_claimed_at, streak_count, claim_count)
  values (v_email, v_claim_key, v_now, 1, 1)
  on conflict (email, claim_key) do nothing
  returning claim_key into v_inserted_key;

  if v_inserted_key is null then
    return query select false, 0::bigint, v_balance, 'Social reward already claimed.'::text;
    return;
  end if;

  v_reward := greatest(0, v_reward_int)::bigint;
  v_next_balance := v_balance + v_reward;

  update kaplao_wallets
  set balance = v_next_balance,
      total_earned = total_earned + v_reward,
      updated_at = v_now
  where email = v_email;

  insert into kaplao_economy_transactions (
    email,
    amount,
    balance_after,
    tx_type,
    reference_id,
    description,
    created_at
  )
  values (
    v_email,
    v_reward,
    v_next_balance,
    'social',
    v_claim_key,
    'Social reward: ' || initcap(v_platform),
    v_now
  );

  return query select true, v_reward, v_next_balance, null::text;
end;
$$;

-- Hardening: restrict economy tables and RPCs exclusively to service_role.
revoke all on table kaplao_wallets from public, anon, authenticated;
revoke all on table kaplao_item_catalog from public, anon, authenticated;
revoke all on table kaplao_inventory_items from public, anon, authenticated;
revoke all on table kaplao_economy_transactions from public, anon, authenticated;
revoke all on table kaplao_reward_claims from public, anon, authenticated;
revoke all on table kaplao_economy_settings from public, anon, authenticated;

grant all on table kaplao_wallets to service_role;
grant all on table kaplao_item_catalog to service_role;
grant all on table kaplao_inventory_items to service_role;
grant all on table kaplao_economy_transactions to service_role;
grant all on table kaplao_reward_claims to service_role;
grant all on table kaplao_economy_settings to service_role;

revoke all on function kaplao_adjust_balance(text, bigint, text, text, text) from public, anon, authenticated;
revoke all on function kaplao_buy_catalog_item(text, text) from public, anon, authenticated;
revoke all on function kaplao_claim_daily_reward(text) from public, anon, authenticated;
revoke all on function kaplao_claim_social_reward(text, text) from public, anon, authenticated;

grant execute on function kaplao_adjust_balance(text, bigint, text, text, text) to service_role;
grant execute on function kaplao_buy_catalog_item(text, text) to service_role;
grant execute on function kaplao_claim_daily_reward(text) to service_role;
grant execute on function kaplao_claim_social_reward(text, text) to service_role;

-- Kaplao Stage 3 (Player Marketplace) & Stage 4 (Server-Authoritative P2P Trading)
alter table if exists kaplao_economy_settings
  add column if not exists market_fee_percent integer not null default 5 check (market_fee_percent >= 0 and market_fee_percent <= 50),
  add column if not exists market_min_price integer not null default 10 check (market_min_price >= 1),
  add column if not exists market_max_listings_per_player integer not null default 20 check (market_max_listings_per_player >= 1);

create table if not exists kaplao_market_listings (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid references kaplao_inventory_items(id) on delete set null,
  item_id text not null references kaplao_item_catalog(id) on delete restrict,
  seller_email text not null,
  seller_nickname text not null default '',
  price bigint not null check (price >= 1 and price <= 10000000),
  fee_percent integer not null default 5,
  fee_amount bigint not null default 0,
  seller_payout bigint not null default 0,
  status text not null default 'active' check (status in ('active', 'sold', 'cancelled')),
  buyer_email text,
  buyer_nickname text,
  created_at timestamptz not null default now(),
  sold_at timestamptz,
  cancelled_at timestamptz
);

alter table if exists kaplao_market_listings
  alter column inventory_item_id drop not null;

do $$
declare
  v_con_name text;
begin
  if to_regclass('public.kaplao_market_listings') is not null then
    for v_con_name in
      select c.conname
      from pg_constraint c
      join pg_attribute a
        on a.attrelid = c.conrelid
       and a.attnum = any(c.conkey)
      where c.conrelid = 'public.kaplao_market_listings'::regclass
        and c.contype = 'f'
        and a.attname = 'inventory_item_id'
    loop
      execute format('alter table public.kaplao_market_listings drop constraint if exists %I', v_con_name);
    end loop;

    alter table public.kaplao_market_listings
      add constraint kaplao_market_listings_inventory_item_id_fkey
      foreign key (inventory_item_id)
      references public.kaplao_inventory_items(id)
      on delete set null;
  end if;
end $$;

drop index if exists kaplao_market_active_inv_uidx;
create unique index if not exists kaplao_market_active_inv_uidx
  on kaplao_market_listings (inventory_item_id)
  where status = 'active' and inventory_item_id is not null;

create index if not exists kaplao_market_status_created_idx
  on kaplao_market_listings (status, created_at desc);

create index if not exists kaplao_market_item_status_price_idx
  on kaplao_market_listings (item_id, status, price asc);

create index if not exists kaplao_market_seller_status_idx
  on kaplao_market_listings (lower(seller_email), status);

create table if not exists kaplao_trade_history (
  id uuid primary key default gen_random_uuid(),
  player_a_email text not null,
  player_a_nickname text not null default '',
  player_b_email text not null,
  player_b_nickname text not null default '',
  player_a_coins bigint not null default 0,
  player_b_coins bigint not null default 0,
  player_a_item_ids jsonb not null default '[]'::jsonb,
  player_b_item_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists kaplao_trade_history_created_idx
  on kaplao_trade_history (created_at desc);

alter table if exists kaplao_market_listings disable row level security;
alter table if exists kaplao_trade_history disable row level security;

revoke all on table kaplao_market_listings, kaplao_trade_history from public, anon, authenticated;
grant all on table kaplao_market_listings, kaplao_trade_history to service_role;

create or replace function kaplao_auto_unequip_preset_if_unowned(
  p_email text,
  p_target_key text
)
returns boolean
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_key text := lower(trim(coalesce(p_target_key, '')));
  v_has_remaining boolean := false;
  v_rows integer := 0;
begin
  if v_email = '' or v_key = '' or v_key = 'none' then
    return false;
  end if;

  select exists (
    select 1
    from kaplao_inventory_items i
    join kaplao_item_catalog c on c.id = i.item_id
    where lower(i.owner_email) = v_email
      and i.status = 'owned'
      and c.item_type = 'nickname_preset'
      and lower(c.target_key) = v_key
  )
  into v_has_remaining;

  if v_has_remaining then
    return false;
  end if;

  update kaplao_player_roles
  set nickname_preset = 'none',
      updated_at = now()
  where lower(email) = v_email
    and lower(coalesce(nickname_preset, 'none')) = v_key;

  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

create or replace function kaplao_create_market_listing(
  p_seller_email text,
  p_seller_nickname text,
  p_inventory_item_id uuid,
  p_price bigint
)
returns table (
  ok boolean,
  listing_id uuid,
  unequipped_preset boolean,
  error_msg text
)
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_seller_email, '')));
  v_now timestamptz := now();
  v_settings kaplao_economy_settings%rowtype;
  v_inv kaplao_inventory_items%rowtype;
  v_cat kaplao_item_catalog%rowtype;
  v_active_count integer := 0;
  v_fee_percent integer := 5;
  v_fee_amount bigint := 0;
  v_seller_payout bigint := 0;
  v_listing_id uuid;
  v_nick text;
  v_unequipped boolean := false;
begin
  if v_email = '' then
    return query select false, null::uuid, false, 'Seller email is required.'::text;
    return;
  end if;

  if p_inventory_item_id is null then
    return query select false, null::uuid, false, 'Inventory item ID is required.'::text;
    return;
  end if;

  if p_price is null or p_price < 1 or p_price > 10000000 then
    return query select false, null::uuid, false, 'Price must be between 1 and 10,000,000 KC.'::text;
    return;
  end if;

  insert into kaplao_economy_settings (id)
  values ('default')
  on conflict (id) do nothing;

  select *
  into v_settings
  from kaplao_economy_settings s
  where s.id = 'default';

  if p_price < coalesce(v_settings.market_min_price, 10) then
    return query select false, null::uuid, false, ('Minimum listing price is ' || coalesce(v_settings.market_min_price, 10) || ' KC.')::text;
    return;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email, 0, 0, 0, v_now)
  on conflict do nothing;

  perform 1
  from kaplao_wallets w
  where lower(w.email) = v_email
  for update;

  select count(*)
  into v_active_count
  from kaplao_market_listings l
  where lower(l.seller_email) = v_email
    and l.status = 'active';

  if v_active_count >= coalesce(v_settings.market_max_listings_per_player, 20) then
    return query select false, null::uuid, false, ('Maximum active listings limit reached (' || coalesce(v_settings.market_max_listings_per_player, 20) || ').')::text;
    return;
  end if;

  select *
  into v_inv
  from kaplao_inventory_items i
  where i.id = p_inventory_item_id
  for update;

  if not found then
    return query select false, null::uuid, false, 'Inventory item not found.'::text;
    return;
  end if;

  if lower(v_inv.owner_email) <> v_email then
    return query select false, null::uuid, false, 'You do not own this inventory item.'::text;
    return;
  end if;

  if v_inv.status <> 'owned' then
    return query select false, null::uuid, false, ('Item cannot be listed (status: ' || v_inv.status || ').')::text;
    return;
  end if;

  if not v_inv.is_tradeable then
    return query select false, null::uuid, false, 'This item is not tradeable.'::text;
    return;
  end if;

  select *
  into v_cat
  from kaplao_item_catalog c
  where c.id = v_inv.item_id;

  if not found or not v_cat.is_tradeable then
    return query select false, null::uuid, false, 'This item cannot be sold on the marketplace.'::text;
    return;
  end if;

  if exists (
    select 1 from kaplao_market_listings l
    where l.inventory_item_id = p_inventory_item_id and l.status = 'active'
  ) then
    return query select false, null::uuid, false, 'This item is already listed.'::text;
    return;
  end if;

  v_fee_percent := greatest(0, least(50, coalesce(v_settings.market_fee_percent, 5)));
  v_fee_amount := floor((p_price::numeric * v_fee_percent::numeric) / 100.0)::bigint;
  v_seller_payout := p_price - v_fee_amount;

  v_nick := coalesce(
    nullif(trim(coalesce(p_seller_nickname, '')), ''),
    (select u.nickname from kaplao_users u where lower(u.email) = v_email limit 1),
    ''
  );

  update kaplao_inventory_items
  set status = 'listed'
  where id = p_inventory_item_id;

  insert into kaplao_market_listings (
    inventory_item_id,
    item_id,
    seller_email,
    seller_nickname,
    price,
    fee_percent,
    fee_amount,
    seller_payout,
    status,
    created_at
  )
  values (
    p_inventory_item_id,
    v_inv.item_id,
    v_email,
    v_nick,
    p_price,
    v_fee_percent,
    v_fee_amount,
    v_seller_payout,
    'active',
    v_now
  )
  returning id into v_listing_id;

  if v_cat.item_type = 'nickname_preset' then
    v_unequipped := kaplao_auto_unequip_preset_if_unowned(v_email, v_cat.target_key);
  end if;

  return query select true, v_listing_id, v_unequipped, null::text;
end;
$$;

create or replace function kaplao_cancel_market_listing(
  p_seller_email text,
  p_listing_id uuid,
  p_is_admin boolean default false
)
returns table (
  ok boolean,
  error_msg text
)
language plpgsql
as $$
declare
  v_email text := lower(trim(coalesce(p_seller_email, '')));
  v_now timestamptz := now();
  v_listing kaplao_market_listings%rowtype;
  v_inv kaplao_inventory_items%rowtype;
begin
  if p_listing_id is null then
    return query select false, 'Listing ID is required.'::text;
    return;
  end if;

  if not coalesce(p_is_admin, false) and v_email = '' then
    return query select false, 'Unauthorized.'::text;
    return;
  end if;

  select *
  into v_listing
  from kaplao_market_listings l
  where l.id = p_listing_id
  for update;

  if not found then
    return query select false, 'Listing not found.'::text;
    return;
  end if;

  if v_listing.status <> 'active' then
    return query select false, 'Listing is no longer active.'::text;
    return;
  end if;

  if not coalesce(p_is_admin, false) and lower(v_listing.seller_email) <> v_email then
    return query select false, 'Only the seller can cancel this listing.'::text;
    return;
  end if;

  select *
  into v_inv
  from kaplao_inventory_items i
  where i.id = v_listing.inventory_item_id
  for update;

  update kaplao_market_listings
  set status = 'cancelled',
      cancelled_at = v_now
  where id = p_listing_id;

  if found and v_inv.id is not null and v_inv.status = 'listed' then
    update kaplao_inventory_items
    set status = 'owned'
    where id = v_listing.inventory_item_id;
  end if;

  return query select true, null::text;
end;
$$;

create or replace function kaplao_buy_market_listing(
  p_buyer_email text,
  p_buyer_nickname text,
  p_listing_id uuid
)
returns table (
  ok boolean,
  buyer_new_balance bigint,
  seller_new_balance bigint,
  inventory_item_id uuid,
  error_msg text
)
language plpgsql
as $$
declare
  v_buyer text := lower(trim(coalesce(p_buyer_email, '')));
  v_seller text;
  v_first text;
  v_second text;
  v_now timestamptz := now();
  v_listing kaplao_market_listings%rowtype;
  v_inv kaplao_inventory_items%rowtype;
  v_buyer_bal bigint := 0;
  v_seller_bal bigint := 0;
  v_buyer_next bigint := 0;
  v_seller_next bigint := 0;
  v_item_name text := '';
  v_buyer_nick text;
begin
  if v_buyer = '' then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Buyer email is required.'::text;
    return;
  end if;

  if p_listing_id is null then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Listing ID is required.'::text;
    return;
  end if;

  select *
  into v_listing
  from kaplao_market_listings l
  where l.id = p_listing_id
  for update;

  if not found then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Listing not found.'::text;
    return;
  end if;

  if v_listing.status <> 'active' then
    return query select false, 0::bigint, 0::bigint, v_listing.inventory_item_id, 'Listing is no longer active.'::text;
    return;
  end if;

  v_seller := lower(trim(v_listing.seller_email));
  if v_seller = v_buyer then
    return query select false, 0::bigint, 0::bigint, v_listing.inventory_item_id, 'You cannot buy your own listing.'::text;
    return;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_buyer, 0, 0, 0, v_now)
  on conflict do nothing;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_seller, 0, 0, 0, v_now)
  on conflict do nothing;

  v_first := least(v_buyer, v_seller);
  v_second := greatest(v_buyer, v_seller);

  perform 1 from kaplao_wallets w where lower(w.email) = v_first for update;
  perform 1 from kaplao_wallets w where lower(w.email) = v_second for update;

  select w.balance into v_buyer_bal from kaplao_wallets w where lower(w.email) = v_buyer;
  select w.balance into v_seller_bal from kaplao_wallets w where lower(w.email) = v_seller;

  select *
  into v_inv
  from kaplao_inventory_items i
  where i.id = v_listing.inventory_item_id
  for update;

  if not found or v_inv.status <> 'listed' or lower(v_inv.owner_email) <> v_seller then
    return query select false, v_buyer_bal, v_seller_bal, v_listing.inventory_item_id, 'Listed item is unavailable.'::text;
    return;
  end if;

  if v_buyer_bal < v_listing.price then
    return query select false, v_buyer_bal, v_seller_bal, v_listing.inventory_item_id, 'Not enough KapCoins.'::text;
    return;
  end if;

  select c.display_name
  into v_item_name
  from kaplao_item_catalog c
  where c.id = v_listing.item_id;

  v_buyer_next := v_buyer_bal - v_listing.price;
  v_seller_next := v_seller_bal + v_listing.seller_payout;

  update kaplao_wallets
  set balance = v_buyer_next,
      total_spent = total_spent + v_listing.price,
      updated_at = v_now
  where lower(email) = v_buyer;

  update kaplao_wallets
  set balance = v_seller_next,
      total_earned = total_earned + v_listing.seller_payout,
      updated_at = v_now
  where lower(email) = v_seller;

  update kaplao_inventory_items
  set owner_email = v_buyer,
      status = 'owned',
      acquired_via = 'market',
      acquired_at = v_now
  where id = v_listing.inventory_item_id;

  v_buyer_nick := coalesce(
    nullif(trim(coalesce(p_buyer_nickname, '')), ''),
    (select u.nickname from kaplao_users u where lower(u.email) = v_buyer limit 1),
    ''
  );

  update kaplao_market_listings
  set status = 'sold',
      buyer_email = v_buyer,
      buyer_nickname = v_buyer_nick,
      sold_at = v_now
  where id = p_listing_id;

  insert into kaplao_economy_transactions (
    email, amount, balance_after, tx_type, reference_id, description, created_at
  )
  values (
    v_buyer,
    -v_listing.price,
    v_buyer_next,
    'market_buy',
    p_listing_id::text,
    'Market purchase: ' || coalesce(nullif(v_item_name, ''), v_listing.item_id),
    v_now
  );

  insert into kaplao_economy_transactions (
    email, amount, balance_after, tx_type, reference_id, description, created_at
  )
  values (
    v_seller,
    v_listing.seller_payout,
    v_seller_next,
    'market_sell',
    p_listing_id::text,
    'Market sale: ' || coalesce(nullif(v_item_name, ''), v_listing.item_id) ||
      ' (fee ' || v_listing.fee_percent || '%: ' || v_listing.fee_amount || ' KC)',
    v_now
  );

  return query select true, v_buyer_next, v_seller_next, v_listing.inventory_item_id, null::text;
end;
$$;

create or replace function kaplao_execute_trade(
  p_email_a text,
  p_nick_a text,
  p_items_a uuid[],
  p_coins_a bigint,
  p_email_b text,
  p_nick_b text,
  p_items_b uuid[],
  p_coins_b bigint
)
returns table (
  ok boolean,
  balance_a bigint,
  balance_b bigint,
  trade_id uuid,
  error_msg text
)
language plpgsql
as $$
declare
  v_email_a text := lower(trim(coalesce(p_email_a, '')));
  v_email_b text := lower(trim(coalesce(p_email_b, '')));
  v_items_a uuid[] := coalesce(p_items_a, '{}'::uuid[]);
  v_items_b uuid[] := coalesce(p_items_b, '{}'::uuid[]);
  v_coins_a bigint := coalesce(p_coins_a, 0);
  v_coins_b bigint := coalesce(p_coins_b, 0);
  v_all_items uuid[];
  v_total_cnt integer := 0;
  v_distinct_cnt integer := 0;
  v_locked_cnt integer := 0;
  v_now timestamptz := now();
  v_first text;
  v_second text;
  v_bal_a bigint := 0;
  v_bal_b bigint := 0;
  v_net_a bigint := 0;
  v_net_b bigint := 0;
  v_next_a bigint := 0;
  v_next_b bigint := 0;
  v_nick_a text;
  v_nick_b text;
  v_trade_id uuid;
  v_presets_a text[] := '{}'::text[];
  v_presets_b text[] := '{}'::text[];
  v_preset_key text;
  v_rec record;
begin
  if v_email_a = '' or v_email_b = '' then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Both player emails are required.'::text;
    return;
  end if;

  if v_email_a = v_email_b then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Cannot trade with yourself.'::text;
    return;
  end if;

  if v_coins_a < 0 or v_coins_b < 0 then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Coin offers cannot be negative.'::text;
    return;
  end if;

  if v_coins_a > 10000000 or v_coins_b > 10000000 then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Coin offer cannot exceed 10,000,000 KC.'::text;
    return;
  end if;

  if cardinality(v_items_a) > 8 or cardinality(v_items_b) > 8 then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Maximum 8 items per side allowed.'::text;
    return;
  end if;

  if cardinality(v_items_a) = 0 and cardinality(v_items_b) = 0 and v_coins_a = 0 and v_coins_b = 0 then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'At least one item or KapCoin must be offered.'::text;
    return;
  end if;

  v_all_items := v_items_a || v_items_b;
  if exists (select 1 from unnest(v_all_items) as x where x is null) then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Null item UUID in trade offer.'::text;
    return;
  end if;

  select count(*), count(distinct x)
  into v_total_cnt, v_distinct_cnt
  from unnest(v_all_items) as x;

  if v_total_cnt <> v_distinct_cnt then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Duplicate items detected in trade offer.'::text;
    return;
  end if;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email_a, 0, 0, 0, v_now)
  on conflict do nothing;

  insert into kaplao_wallets (email, balance, total_earned, total_spent, updated_at)
  values (v_email_b, 0, 0, 0, v_now)
  on conflict do nothing;

  v_first := least(v_email_a, v_email_b);
  v_second := greatest(v_email_a, v_email_b);

  perform 1 from kaplao_wallets w where lower(w.email) = v_first for update;
  perform 1 from kaplao_wallets w where lower(w.email) = v_second for update;

  select w.balance into v_bal_a from kaplao_wallets w where lower(w.email) = v_email_a;
  select w.balance into v_bal_b from kaplao_wallets w where lower(w.email) = v_email_b;

  if v_bal_a < v_coins_a then
    return query select false, v_bal_a, v_bal_b, null::uuid, 'Player A does not have enough KapCoins.'::text;
    return;
  end if;

  if v_bal_b < v_coins_b then
    return query select false, v_bal_a, v_bal_b, null::uuid, 'Player B does not have enough KapCoins.'::text;
    return;
  end if;

  if v_total_cnt > 0 then
    for v_rec in
      select i.id, i.owner_email, i.status, i.is_tradeable,
             c.is_tradeable as cat_tradeable, c.item_type as cat_item_type, c.target_key as cat_target_key
      from kaplao_inventory_items i
      join kaplao_item_catalog c on c.id = i.item_id
      where i.id = any(v_all_items)
      order by i.id asc
      for update of i
    loop
      v_locked_cnt := v_locked_cnt + 1;
      if v_rec.id = any(v_items_a) then
        if lower(v_rec.owner_email) <> v_email_a or v_rec.status <> 'owned' or not v_rec.is_tradeable or not v_rec.cat_tradeable then
          return query select false, v_bal_a, v_bal_b, null::uuid, 'One or more offered items from Player A are unavailable.'::text;
          return;
        end if;
        if v_rec.cat_item_type = 'nickname_preset' and not (lower(v_rec.cat_target_key) = any(v_presets_a)) then
          v_presets_a := array_append(v_presets_a, lower(v_rec.cat_target_key));
        end if;
      elsif v_rec.id = any(v_items_b) then
        if lower(v_rec.owner_email) <> v_email_b or v_rec.status <> 'owned' or not v_rec.is_tradeable or not v_rec.cat_tradeable then
          return query select false, v_bal_a, v_bal_b, null::uuid, 'One or more offered items from Player B are unavailable.'::text;
          return;
        end if;
        if v_rec.cat_item_type = 'nickname_preset' and not (lower(v_rec.cat_target_key) = any(v_presets_b)) then
          v_presets_b := array_append(v_presets_b, lower(v_rec.cat_target_key));
        end if;
      end if;
    end loop;

    if v_locked_cnt <> v_total_cnt then
      return query select false, v_bal_a, v_bal_b, null::uuid, 'One or more offered items do not exist.'::text;
      return;
    end if;
  end if;

  v_net_a := v_coins_b - v_coins_a;
  v_net_b := v_coins_a - v_coins_b;
  v_next_a := v_bal_a + v_net_a;
  v_next_b := v_bal_b + v_net_b;

  if v_net_a <> 0 then
    update kaplao_wallets
    set balance = v_next_a,
        total_earned = total_earned + case when v_net_a > 0 then v_net_a else 0 end,
        total_spent = total_spent + case when v_net_a < 0 then abs(v_net_a) else 0 end,
        updated_at = v_now
    where lower(email) = v_email_a;
  end if;

  if v_net_b <> 0 then
    update kaplao_wallets
    set balance = v_next_b,
        total_earned = total_earned + case when v_net_b > 0 then v_net_b else 0 end,
        total_spent = total_spent + case when v_net_b < 0 then abs(v_net_b) else 0 end,
        updated_at = v_now
    where lower(email) = v_email_b;
  end if;

  if cardinality(v_items_a) > 0 then
    update kaplao_inventory_items
    set owner_email = v_email_b,
        status = 'owned',
        acquired_via = 'trade',
        acquired_at = v_now
    where id = any(v_items_a);
  end if;

  if cardinality(v_items_b) > 0 then
    update kaplao_inventory_items
    set owner_email = v_email_a,
        status = 'owned',
        acquired_via = 'trade',
        acquired_at = v_now
    where id = any(v_items_b);
  end if;

  foreach v_preset_key in array v_presets_a loop
    perform kaplao_auto_unequip_preset_if_unowned(v_email_a, v_preset_key);
  end loop;

  foreach v_preset_key in array v_presets_b loop
    perform kaplao_auto_unequip_preset_if_unowned(v_email_b, v_preset_key);
  end loop;

  v_nick_a := coalesce(
    nullif(trim(coalesce(p_nick_a, '')), ''),
    (select u.nickname from kaplao_users u where lower(u.email) = v_email_a limit 1),
    v_email_a
  );
  v_nick_b := coalesce(
    nullif(trim(coalesce(p_nick_b, '')), ''),
    (select u.nickname from kaplao_users u where lower(u.email) = v_email_b limit 1),
    v_email_b
  );

  insert into kaplao_trade_history (
    player_a_email,
    player_a_nickname,
    player_b_email,
    player_b_nickname,
    player_a_coins,
    player_b_coins,
    player_a_item_ids,
    player_b_item_ids,
    created_at
  )
  values (
    v_email_a,
    v_nick_a,
    v_email_b,
    v_nick_b,
    v_coins_a,
    v_coins_b,
    to_jsonb(v_items_a),
    to_jsonb(v_items_b),
    v_now
  )
  returning id into v_trade_id;

  if v_net_a <> 0 then
    insert into kaplao_economy_transactions (
      email, amount, balance_after, tx_type, reference_id, description, created_at
    )
    values (
      v_email_a,
      v_net_a,
      v_next_a,
      'trade',
      v_trade_id::text,
      'P2P trade with ' || v_nick_b,
      v_now
    );
  end if;

  if v_net_b <> 0 then
    insert into kaplao_economy_transactions (
      email, amount, balance_after, tx_type, reference_id, description, created_at
    )
    values (
      v_email_b,
      v_net_b,
      v_next_b,
      'trade',
      v_trade_id::text,
      'P2P trade with ' || v_nick_a,
      v_now
    );
  end if;

  return query select true, v_next_a, v_next_b, v_trade_id, null::text;
end;
$$;

revoke all on function kaplao_auto_unequip_preset_if_unowned(text, text) from public, anon, authenticated;
revoke all on function kaplao_create_market_listing(text, text, uuid, bigint) from public, anon, authenticated;
revoke all on function kaplao_cancel_market_listing(text, uuid, boolean) from public, anon, authenticated;
revoke all on function kaplao_buy_market_listing(text, text, uuid) from public, anon, authenticated;
revoke all on function kaplao_execute_trade(text, text, uuid[], bigint, text, text, uuid[], bigint) from public, anon, authenticated;

grant execute on function kaplao_auto_unequip_preset_if_unowned(text, text) to service_role;
grant execute on function kaplao_create_market_listing(text, text, uuid, bigint) to service_role;
grant execute on function kaplao_cancel_market_listing(text, uuid, boolean) to service_role;
grant execute on function kaplao_buy_market_listing(text, text, uuid) to service_role;
grant execute on function kaplao_execute_trade(text, text, uuid[], bigint, text, text, uuid[], bigint) to service_role;

-- Unify legacy cosmetics ownership into kaplao_inventory_items (safe to re-run)
do $$
begin
  if to_regclass('public.kaplao_nickname_presets') is not null then
    insert into kaplao_item_catalog (
      id,
      item_type,
      target_key,
      display_name,
      description,
      rarity,
      shop_price,
      is_available_in_shop,
      is_tradeable,
      sort_order
    )
    select distinct
      'preset:' || p_key as id,
      'nickname_preset' as item_type,
      p_key as target_key,
      initcap(replace(p_key, '_', ' ')) as display_name,
      '' as description,
      'epic' as rarity,
      null::bigint as shop_price,
      false as is_available_in_shop,
      true as is_tradeable,
      100 as sort_order
    from (
      select lower(trim(np.name)) as p_key
      from kaplao_nickname_presets np
      where lower(trim(coalesce(np.name, ''))) not in ('', 'none', 'own')

      union

      select distinct lower(trim(pr.nickname_preset)) as p_key
      from kaplao_player_roles pr
      join kaplao_nickname_presets np
        on lower(trim(np.name)) = lower(trim(pr.nickname_preset))
      where lower(trim(coalesce(pr.nickname_preset, ''))) not in ('', 'none', 'own')
    ) presets
    on conflict (id) do nothing;
  end if;
end $$;

do $$
declare
  v_rec record;
  v_email text;
  v_item_id text;
begin
  if to_regclass('public.kaplao_player_skins') is not null then
    for v_rec in
      select distinct on (lower(trim(s.email)), lower(trim(s.skin_id)))
        lower(trim(s.email)) as norm_email,
        lower(trim(s.skin_id)) as norm_skin_id,
        coalesce(s.granted_at, now()) as granted_at
      from kaplao_player_skins s
      where trim(coalesce(s.email, '')) <> ''
        and trim(coalesce(s.skin_id, '')) <> ''
      order by lower(trim(s.email)), lower(trim(s.skin_id)), s.granted_at asc nulls last
    loop
      v_email := v_rec.norm_email;
      v_item_id := 'skin:' || v_rec.norm_skin_id;

      if exists (select 1 from kaplao_item_catalog c where c.id = v_item_id)
         and not exists (
           select 1
           from kaplao_inventory_items i
           where lower(i.owner_email) = v_email
             and i.item_id = v_item_id
         ) then
        insert into kaplao_inventory_items (
          owner_email,
          item_id,
          status,
          is_tradeable,
          acquired_via,
          acquired_at
        )
        values (
          v_email,
          v_item_id,
          'owned',
          true,
          'admin',
          v_rec.granted_at
        );
      end if;
    end loop;

    delete from kaplao_player_skins;
  end if;
end $$;

do $$
declare
  v_rec record;
  v_email text;
  v_preset text;
  v_item_id text;
begin
  if to_regclass('public.kaplao_player_roles') is not null then
    update kaplao_player_roles
    set nickname_preset = 'none',
        updated_at = now()
    where lower(trim(coalesce(nickname_preset, ''))) in ('', 'own');

    for v_rec in
      select
        email,
        lower(trim(email)) as norm_email,
        lower(trim(coalesce(nickname_preset, 'none'))) as norm_preset,
        coalesce(updated_at, now()) as updated_at
      from kaplao_player_roles
      where lower(trim(coalesce(nickname_preset, 'none'))) not in ('', 'none', 'own')
    loop
      v_email := v_rec.norm_email;
      v_preset := v_rec.norm_preset;
      v_item_id := 'preset:' || v_preset;

      if exists (select 1 from kaplao_item_catalog c where c.id = v_item_id) then
        if v_email <> '' and not exists (
          select 1
          from kaplao_inventory_items i
          where lower(i.owner_email) = v_email
            and i.item_id = v_item_id
        ) then
          insert into kaplao_inventory_items (
            owner_email,
            item_id,
            status,
            is_tradeable,
            acquired_via,
            acquired_at
          )
          values (
            v_email,
            v_item_id,
            'owned',
            true,
            'admin',
            v_rec.updated_at
          );
        end if;
      else
        update kaplao_player_roles
        set nickname_preset = 'none',
            updated_at = now()
        where email = v_rec.email;
      end if;
    end loop;
  end if;
end $$;



-- ============================================================================
-- Kaplao Duels (Part 1): Tables, Indexes, Hardening, and Atomic RPC Functions
-- ============================================================================

-- 1. kaplao_duel_maps
create table if not exists kaplao_duel_maps (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  rank text not null default 'C' check (rank in ('F','E','D','C','B','A','S')),
  rank_order smallint not null default 3 check (rank_order >= 0 and rank_order <= 6),
  is_active boolean not null default true,
  source_level_id text,
  archive_key text,
  payload_type text not null default 'json' check (payload_type in ('json', 'zip')),
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_kaplao_duel_maps_active_rank_title
  on kaplao_duel_maps (is_active, rank_order asc, title asc);

-- 2. kaplao_duel_map_payloads
create table if not exists kaplao_duel_map_payloads (
  map_id uuid primary key references kaplao_duel_maps(id) on delete cascade,
  level_json text not null,
  updated_at timestamptz not null default now()
);

-- 3. kaplao_duel_hosts
create table if not exists kaplao_duel_hosts (
  host_id text primary key,
  public_ip text not null,
  available_slots integer not null default 0,
  active_matches integer not null default 0,
  last_seen_at timestamptz not null default now()
);

-- 4. kaplao_duel_matches
create table if not exists kaplao_duel_matches (
  id uuid primary key default gen_random_uuid(),
  player_a_email text not null,
  player_a_nickname text not null default '',
  player_b_email text not null,
  player_b_nickname text not null default '',
  status text not null default 'allocating' check (status in ('allocating','ready','in_progress','completed','cancelled')),
  host_id text,
  host_ip text,
  host_port integer,
  match_secret text not null,
  score_a smallint not null default 0,
  score_b smallint not null default 0,
  winner_email text,
  finish_reason text,
  rounds_log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz
);

create index if not exists idx_kaplao_duel_matches_status_created
  on kaplao_duel_matches (status, created_at asc);

create index if not exists idx_kaplao_duel_matches_player_a_created
  on kaplao_duel_matches (lower(player_a_email), created_at desc);

create index if not exists idx_kaplao_duel_matches_player_b_created
  on kaplao_duel_matches (lower(player_b_email), created_at desc);

-- 5. kaplao_duel_queue
create table if not exists kaplao_duel_queue (
  email text primary key,
  nickname text not null default '',
  status text not null default 'searching' check (status in ('searching','matched')),
  match_id uuid references kaplao_duel_matches(id) on delete set null,
  queued_at timestamptz not null default now(),
  last_heartbeat_at timestamptz not null default now()
);

create index if not exists idx_kaplao_duel_queue_status_queued
  on kaplao_duel_queue (status, queued_at asc);

-- 6. kaplao_duel_stats
create table if not exists kaplao_duel_stats (
  email text primary key,
  nickname text not null default '',
  matches_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  rounds_won integer not null default 0,
  rounds_lost integer not null default 0,
  current_win_streak integer not null default 0,
  best_win_streak integer not null default 0,
  elo integer not null default 1000,
  updated_at timestamptz not null default now()
);

-- ============================================================================
-- Hardening: Disable RLS and restrict to service_role only
-- ============================================================================
alter table kaplao_duel_maps disable row level security;
alter table kaplao_duel_map_payloads disable row level security;
alter table kaplao_duel_hosts disable row level security;
alter table kaplao_duel_matches disable row level security;
alter table kaplao_duel_queue disable row level security;
alter table kaplao_duel_stats disable row level security;

revoke all on table
  kaplao_duel_maps,
  kaplao_duel_map_payloads,
  kaplao_duel_hosts,
  kaplao_duel_matches,
  kaplao_duel_queue,
  kaplao_duel_stats
from public, anon, authenticated;

grant all on table
  kaplao_duel_maps,
  kaplao_duel_map_payloads,
  kaplao_duel_hosts,
  kaplao_duel_matches,
  kaplao_duel_queue,
  kaplao_duel_stats
to service_role;

-- ============================================================================
-- Atomic RPC 1: kaplao_duel_queue_sync
-- ============================================================================
create or replace function kaplao_duel_queue_sync(
  p_email text,
  p_nickname text,
  p_join boolean
)
returns table (
  queue_status text,
  match_id uuid,
  match_status text,
  host_ip text,
  host_port integer,
  opponent_nickname text,
  match_secret text,
  searching_count integer
)
language plpgsql
security definer
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_nickname text := trim(coalesce(p_nickname, ''));
  v_existing_match kaplao_duel_matches%rowtype;
  v_p1 kaplao_duel_queue%rowtype;
  v_p2 kaplao_duel_queue%rowtype;
  v_new_match_id uuid;
  v_secret text;
  v_searching_count integer;
  v_queue_row kaplao_duel_queue%rowtype;
begin
  -- 1. Purge stale searching players (> 15s without heartbeat)
  delete from kaplao_duel_queue
  where status = 'searching'
    and last_heartbeat_at < now() - interval '15 seconds';

  -- 2. Cancel stale unallocated matches (> 45s in allocating)
  --    and zombie ready/in_progress matches (> 30 minutes)
  update kaplao_duel_matches
  set status = 'cancelled',
      finish_reason = 'timeout',
      ended_at = now()
  where (status = 'allocating' and created_at < now() - interval '45 seconds')
     or (status in ('ready', 'in_progress') and created_at < now() - interval '30 minutes');

  delete from kaplao_duel_queue q
  where q.match_id is not null
    and exists (
      select 1 from kaplao_duel_matches m
      where m.id = q.match_id
        and m.status in ('cancelled', 'completed')
    );

  -- 3. Check if caller is already matched to an active match
  select m.* into v_existing_match
  from kaplao_duel_queue q
  join kaplao_duel_matches m on m.id = q.match_id
  where q.email = v_email
    and q.status = 'matched'
    and m.status in ('allocating', 'ready', 'in_progress')
  limit 1;

  if found then
    update kaplao_duel_queue
    set last_heartbeat_at = now()
    where email = v_email;

    select count(*)::integer into v_searching_count
    from kaplao_duel_queue
    where status = 'searching';

    return query select
      'matched'::text,
      v_existing_match.id,
      v_existing_match.status,
      v_existing_match.host_ip,
      v_existing_match.host_port,
      case
        when lower(v_existing_match.player_a_email) = v_email then v_existing_match.player_b_nickname
        else v_existing_match.player_a_nickname
      end,
      v_existing_match.match_secret,
      v_searching_count;
    return;
  end if;

  -- 4. Upsert or refresh caller in queue
  if p_join then
    insert into kaplao_duel_queue (email, nickname, status, match_id, queued_at, last_heartbeat_at)
    values (v_email, v_nickname, 'searching', null, now(), now())
    on conflict (email) do update
      set nickname = excluded.nickname,
          status = 'searching',
          match_id = null,
          queued_at = case
            when kaplao_duel_queue.status = 'searching' then kaplao_duel_queue.queued_at
            else now()
          end,
          last_heartbeat_at = now();
  else
    update kaplao_duel_queue
    set last_heartbeat_at = now(),
        nickname = case when v_nickname <> '' then v_nickname else nickname end
    where email = v_email
      and status = 'searching';
  end if;

  -- 5. Try to pair 2 oldest searching players atomically
  select * into v_p1
  from kaplao_duel_queue
  where status = 'searching'
  order by queued_at asc
  limit 1
  for update skip locked;

  if found then
    select * into v_p2
    from kaplao_duel_queue
    where status = 'searching'
      and email <> v_p1.email
    order by queued_at asc
    limit 1
    for update skip locked;

    if found then
      v_secret := replace(gen_random_uuid()::text, '-', '');

      insert into kaplao_duel_matches (
        player_a_email,
        player_a_nickname,
        player_b_email,
        player_b_nickname,
        status,
        match_secret
      )
      values (
        v_p1.email,
        v_p1.nickname,
        v_p2.email,
        v_p2.nickname,
        'allocating',
        v_secret
      )
      returning id into v_new_match_id;

      update kaplao_duel_queue
      set status = 'matched',
          match_id = v_new_match_id,
          last_heartbeat_at = now()
      where email in (v_p1.email, v_p2.email);
    end if;
  end if;

  -- 6. Compute searching_count & return caller's resulting state
  select count(*)::integer into v_searching_count
  from kaplao_duel_queue
  where status = 'searching';

  select * into v_queue_row
  from kaplao_duel_queue
  where email = v_email;

  if not found then
    return query select
      'idle'::text,
      null::uuid,
      null::text,
      null::text,
      null::integer,
      null::text,
      null::text,
      v_searching_count;
    return;
  end if;

  if v_queue_row.status = 'matched' and v_queue_row.match_id is not null then
    select * into v_existing_match
    from kaplao_duel_matches
    where id = v_queue_row.match_id;

    return query select
      'matched'::text,
      v_existing_match.id,
      v_existing_match.status,
      v_existing_match.host_ip,
      v_existing_match.host_port,
      case
        when lower(v_existing_match.player_a_email) = v_email then v_existing_match.player_b_nickname
        else v_existing_match.player_a_nickname
      end,
      v_existing_match.match_secret,
      v_searching_count;
    return;
  end if;

  return query select
    'searching'::text,
    null::uuid,
    null::text,
    null::text,
    null::integer,
    null::text,
    null::text,
    v_searching_count;
end;
$$;

-- ============================================================================
-- Atomic RPC 2: kaplao_duel_claim_matches
-- ============================================================================
create or replace function kaplao_duel_claim_matches(
  p_host_id text,
  p_public_ip text,
  p_available_slots integer,
  p_active_matches integer
)
returns table (
  match_id uuid,
  player_a_email text,
  player_a_nickname text,
  player_b_email text,
  player_b_nickname text,
  match_secret text
)
language plpgsql
security definer
as $$
declare
  v_limit integer := least(greatest(coalesce(p_available_slots, 0), 0), 4);
begin
  insert into kaplao_duel_hosts (host_id, public_ip, available_slots, active_matches, last_seen_at)
  values (p_host_id, p_public_ip, greatest(coalesce(p_available_slots, 0), 0), greatest(coalesce(p_active_matches, 0), 0), now())
  on conflict (host_id) do update
    set public_ip = excluded.public_ip,
        available_slots = excluded.available_slots,
        active_matches = excluded.active_matches,
        last_seen_at = now();

  if v_limit <= 0 then
    return;
  end if;

  return query
  with claimed as (
    select m.id
    from kaplao_duel_matches m
    where m.status = 'allocating'
      and m.host_id is null
    order by m.created_at asc
    limit v_limit
    for update skip locked
  ),
  updated as (
    update kaplao_duel_matches m
    set host_id = p_host_id,
        host_ip = p_public_ip
    from claimed c
    where m.id = c.id
    returning m.id, m.player_a_email, m.player_a_nickname, m.player_b_email, m.player_b_nickname, m.match_secret
  )
  select
    u.id,
    u.player_a_email,
    u.player_a_nickname,
    u.player_b_email,
    u.player_b_nickname,
    u.match_secret
  from updated u;
end;
$$;

-- ============================================================================
-- Atomic RPC 3: kaplao_duel_record_result
-- ============================================================================
create or replace function kaplao_duel_record_result(
  p_match_id uuid,
  p_winner_email text,
  p_score_a integer,
  p_score_b integer,
  p_finish_reason text,
  p_rounds_log jsonb
)
returns table (
  ok boolean,
  error_msg text
)
language plpgsql
security definer
as $$
declare
  v_match kaplao_duel_matches%rowtype;
  v_email_a text;
  v_email_b text;
  v_winner text := lower(trim(coalesce(p_winner_email, '')));
  v_loser text;
  v_winner_score integer;
  v_loser_score integer;
  v_first text;
  v_second text;
begin
  select * into v_match
  from kaplao_duel_matches
  where id = p_match_id
  for update;

  if not found then
    return query select false, 'Match not found.'::text;
    return;
  end if;

  if v_match.status in ('completed', 'cancelled') then
    return query select true, null::text;
    return;
  end if;

  v_email_a := lower(trim(v_match.player_a_email));
  v_email_b := lower(trim(v_match.player_b_email));

  if v_winner <> v_email_a and v_winner <> v_email_b then
    return query select false, 'Invalid winner email.'::text;
    return;
  end if;

  if v_winner = v_email_a then
    v_loser := v_email_b;
    v_winner_score := coalesce(p_score_a, 0);
    v_loser_score := coalesce(p_score_b, 0);
  else
    v_winner := v_email_b;
    v_loser := v_email_a;
    v_winner_score := coalesce(p_score_b, 0);
    v_loser_score := coalesce(p_score_a, 0);
  end if;

  update kaplao_duel_matches
  set status = 'completed',
      winner_email = v_winner,
      score_a = coalesce(p_score_a, 0),
      score_b = coalesce(p_score_b, 0),
      finish_reason = coalesce(nullif(trim(p_finish_reason), ''), 'normal'),
      rounds_log = coalesce(p_rounds_log, '[]'::jsonb),
      ended_at = now()
  where id = p_match_id;

  -- Ensure stats rows exist for both players
  insert into kaplao_duel_stats (email, nickname)
  values
    (v_email_a, v_match.player_a_nickname),
    (v_email_b, v_match.player_b_nickname)
  on conflict (email) do update
    set nickname = case when excluded.nickname <> '' then excluded.nickname else kaplao_duel_stats.nickname end;

  -- Lock both rows in deterministic alphabetical order
  v_first := least(v_email_a, v_email_b);
  v_second := greatest(v_email_a, v_email_b);
  perform 1 from kaplao_duel_stats where email = v_first for update;
  if v_second <> v_first then
    perform 1 from kaplao_duel_stats where email = v_second for update;
  end if;

  -- Update Winner stats
  update kaplao_duel_stats
  set matches_played = matches_played + 1,
      wins = wins + 1,
      rounds_won = rounds_won + v_winner_score,
      rounds_lost = rounds_lost + v_loser_score,
      current_win_streak = current_win_streak + 1,
      best_win_streak = greatest(best_win_streak, current_win_streak + 1),
      updated_at = now()
  where email = v_winner;

  -- Update Loser stats
  if v_loser <> v_winner then
    update kaplao_duel_stats
    set matches_played = matches_played + 1,
        losses = losses + 1,
        rounds_won = rounds_won + v_loser_score,
        rounds_lost = rounds_lost + v_winner_score,
        current_win_streak = 0,
        updated_at = now()
    where email = v_loser;
  end if;

  -- Clean up queue rows for this match
  delete from kaplao_duel_queue where match_id = p_match_id;

  return query select true, null::text;
end;
$$;

revoke all on function kaplao_duel_queue_sync(text, text, boolean) from public, anon, authenticated;
grant execute on function kaplao_duel_queue_sync(text, text, boolean) to service_role;

revoke all on function kaplao_duel_claim_matches(text, text, integer, integer) from public, anon, authenticated;
grant execute on function kaplao_duel_claim_matches(text, text, integer, integer) to service_role;

revoke all on function kaplao_duel_record_result(uuid, text, integer, integer, text, jsonb) from public, anon, authenticated;
grant execute on function kaplao_duel_record_result(uuid, text, integer, integer, text, jsonb) to service_role;
