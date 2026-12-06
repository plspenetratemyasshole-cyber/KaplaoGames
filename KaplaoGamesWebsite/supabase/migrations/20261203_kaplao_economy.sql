-- Kaplao Economy (KapCoins, Catalog, UUID Inventory, Transactions, Rewards, Settings)
-- Safe to re-run in Supabase SQL Editor.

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

-- Atomic balance adjustment with row lock and audit ledger entry.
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

-- Atomic catalog purchase: locks wallet, checks shop availability & price, creates UUID inventory item.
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

-- Atomic daily bonus claim with 24h cooldown & up to 7-day streak.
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

-- Atomic one-time social subscription reward claim (discord | telegram | youtube).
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
