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
