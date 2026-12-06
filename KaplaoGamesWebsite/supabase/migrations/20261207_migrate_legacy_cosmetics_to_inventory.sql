-- Unify Cosmetics Ownership into Inventory (Idempotent Migration)
-- Migrates legacy kaplao_player_skins and kaplao_player_roles.nickname_preset grants
-- into kaplao_inventory_items, ensures catalog entries exist, clears kaplao_player_skins,
-- and removes the admin bypass from kaplao_auto_unequip_preset_if_unowned.
-- Safe to re-run in Supabase SQL Editor.

-- 1. Ensure the 3 monster skins exist in kaplao_item_catalog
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

-- 1b. Ensure catalog entries exist for all existing nickname presets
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

-- 2. Migrate legacy kaplao_player_skins -> kaplao_inventory_items and clear legacy table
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

-- 3. Migrate legacy kaplao_player_roles.nickname_preset -> kaplao_inventory_items
do $$
declare
  v_rec record;
  v_email text;
  v_preset text;
  v_item_id text;
begin
  if to_regclass('public.kaplao_player_roles') is not null then
    -- Normalize blank / 'own' values to 'none'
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
        -- Orphaned/deleted preset: reset equipped slot to 'none'
        update kaplao_player_roles
        set nickname_preset = 'none',
            updated_at = now()
        where email = v_rec.email;
      end if;
    end loop;
  end if;
end $$;

-- 4. Update kaplao_auto_unequip_preset_if_unowned without admin bypass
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

revoke all on function kaplao_auto_unequip_preset_if_unowned(text, text) from public, anon, authenticated;
grant execute on function kaplao_auto_unequip_preset_if_unowned(text, text) to service_role;
