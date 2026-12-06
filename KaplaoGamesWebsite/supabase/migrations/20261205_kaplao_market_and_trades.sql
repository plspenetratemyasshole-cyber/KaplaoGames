-- Kaplao Stage 3 (Player Marketplace) & Stage 4 (Server-Authoritative P2P Trading)
-- Safe to re-run (idempotent).

-- 1.1 Schema additions
alter table if exists kaplao_economy_settings
  add column if not exists market_fee_percent integer not null default 5 check (market_fee_percent >= 0 and market_fee_percent <= 50),
  add column if not exists market_min_price integer not null default 10 check (market_min_price >= 1),
  add column if not exists market_max_listings_per_player integer not null default 20 check (market_max_listings_per_player >= 1);

create table if not exists kaplao_market_listings (
  id uuid primary key default gen_random_uuid(),
  inventory_item_id uuid not null references kaplao_inventory_items(id) on delete restrict,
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

create unique index if not exists kaplao_market_active_inv_uidx
  on kaplao_market_listings (inventory_item_id)
  where status = 'active';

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

-- Hardening: disable RLS and restrict tables strictly to service_role.
alter table if exists kaplao_market_listings disable row level security;
alter table if exists kaplao_trade_history disable row level security;

revoke all on table kaplao_market_listings, kaplao_trade_history from public, anon, authenticated;
grant all on table kaplao_market_listings, kaplao_trade_history to service_role;

-- 1.2 Shared internal helper for auto-unequipping a nickname preset if player no longer owns any copy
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
  v_is_admin boolean := false;
  v_has_remaining boolean := false;
  v_rows integer := 0;
begin
  if v_email = '' or v_key = '' or v_key = 'none' then
    return false;
  end if;

  v_is_admin := (
    v_email = 'asmoloff55@gmail.com'
    or exists (select 1 from kaplao_admins a where lower(a.email) = v_email)
    or exists (
      select 1
      from kaplao_player_roles r
      where lower(r.email) = v_email
        and (
          lower(coalesce(r.permission, '')) = 'admin'
          or coalesce(r.rights, '[]'::jsonb) ? 'game_host'
        )
    )
  );

  if v_is_admin then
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

-- Atomic marketplace listing creation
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

  -- Lock seller wallet first (deterministic lock hierarchy: listings -> wallets(email) -> inventory(id))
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

-- Atomic marketplace listing cancellation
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

-- Atomic marketplace purchase with deterministic wallet locking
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

-- Atomic server-authoritative P2P trade execution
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

  if cardinality(v_items_a) > 8 or cardinality(v_items_b) > 8 then
    return query select false, 0::bigint, 0::bigint, null::uuid, 'Maximum 8 items per side allowed.'::text;
    return;
  end if;

  if (cardinality(v_items_a) + cardinality(v_items_b) + v_coins_a + v_coins_b) <= 0 then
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

-- Hardening: restrict all new RPC functions exclusively to service_role.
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
