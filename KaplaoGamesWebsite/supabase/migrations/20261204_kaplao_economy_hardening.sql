-- Hardening migration for Kaplao Economy:
-- 1. Replace ON DELETE CASCADE with ON DELETE RESTRICT on kaplao_inventory_items(item_id)
--    so deleting a catalog item can never wipe owned items from player inventories.
-- 2. Revoke direct table and RPC function access from PUBLIC, anon, and authenticated,
--    allowing access strictly via service_role.
-- Safe to re-run (idempotent).

do $$
declare
  v_conname text;
  v_has_restrict boolean := false;
begin
  if to_regclass('kaplao_inventory_items') is null then
    return;
  end if;

  for v_conname in
    select c.conname
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any(c.conkey)
    where c.conrelid = 'kaplao_inventory_items'::regclass
      and c.contype = 'f'
      and a.attname = 'item_id'
      and c.confdeltype <> 'r'
  loop
    execute format('alter table kaplao_inventory_items drop constraint if exists %I', v_conname);
  end loop;

  select exists (
    select 1
    from pg_constraint c
    join pg_attribute a
      on a.attrelid = c.conrelid
     and a.attnum = any(c.conkey)
    where c.conrelid = 'kaplao_inventory_items'::regclass
      and c.contype = 'f'
      and a.attname = 'item_id'
      and c.confdeltype = 'r'
  )
  into v_has_restrict;

  if not v_has_restrict then
    alter table kaplao_inventory_items
      add constraint kaplao_inventory_items_item_id_fkey
      foreign key (item_id)
      references kaplao_item_catalog(id)
      on delete restrict;
  end if;
end
$$;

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
