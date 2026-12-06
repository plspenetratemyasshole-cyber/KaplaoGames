-- Bugfix & Hardening Patch for Stage 3 (Marketplace) & Stage 4 (P2P Trading)
-- Safe to re-run (idempotent).

-- 1. Allow safe account deletion by making kaplao_market_listings.inventory_item_id nullable
--    with ON DELETE SET NULL (preserving market price history when inventory rows are deleted).
--    kaplao_inventory_items.item_id and kaplao_market_listings.item_id remain ON DELETE RESTRICT.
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

-- 2. Prevent bigint overflow in kaplao_execute_trade by enforcing an upper coin cap
--    and using separate zero checks instead of summing v_coins_a + v_coins_b.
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

revoke all on function kaplao_execute_trade(text, text, uuid[], bigint, text, text, uuid[], bigint) from public, anon, authenticated;
grant execute on function kaplao_execute_trade(text, text, uuid[], bigint, text, text, uuid[], bigint) to service_role;
