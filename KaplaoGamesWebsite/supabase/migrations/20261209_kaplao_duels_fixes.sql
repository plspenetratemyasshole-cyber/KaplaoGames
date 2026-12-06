-- ============================================================================
-- Kaplao Duels Fixes (Idempotent)
-- 1. kaplao_duel_queue_sync: also auto-cancel zombie ready/in_progress matches (> 30m)
-- 2. kaplao_duel_record_result: validate winner email against player A or B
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

  -- 4. If p_join = false, remove caller from queue and return idle
  if not p_join then
    delete from kaplao_duel_queue where email = v_email;

    select count(*)::integer into v_searching_count
    from kaplao_duel_queue
    where status = 'searching';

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

  -- 5. Upsert caller into searching queue
  insert into kaplao_duel_queue (email, nickname, status, match_id, queued_at, last_heartbeat_at)
  values (v_email, v_nickname, 'searching', null, now(), now())
  on conflict (email) do update
  set nickname = excluded.nickname,
      status = 'searching',
      match_id = null,
      last_heartbeat_at = now();

  -- 6. Attempt atomic FIFO pairing of two oldest searching players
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
      v_secret := encode(gen_random_bytes(16), 'hex');

      insert into kaplao_duel_matches (
        status,
        player_a_email,
        player_a_nickname,
        player_b_email,
        player_b_nickname,
        match_secret
      )
      values (
        'allocating',
        v_p1.email,
        v_p1.nickname,
        v_p2.email,
        v_p2.nickname,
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

  -- 7. Return current status for caller
  select * into v_queue_row
  from kaplao_duel_queue
  where email = v_email;

  select count(*)::integer into v_searching_count
  from kaplao_duel_queue
  where status = 'searching';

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

  v_first := least(v_winner, v_loser);
  v_second := greatest(v_winner, v_loser);

  insert into kaplao_duel_stats (email, nickname)
  values
    (v_winner, case when v_winner = v_email_a then v_match.player_a_nickname else v_match.player_b_nickname end),
    (v_loser, case when v_loser = v_email_a then v_match.player_a_nickname else v_match.player_b_nickname end)
  on conflict (email) do nothing;

  perform 1 from kaplao_duel_stats where email = v_first for update;
  perform 1 from kaplao_duel_stats where email = v_second for update;

  update kaplao_duel_stats
  set nickname = case when v_winner = v_email_a then v_match.player_a_nickname else v_match.player_b_nickname end,
      matches_played = matches_played + 1,
      wins = wins + 1,
      rounds_won = rounds_won + v_winner_score,
      rounds_lost = rounds_lost + v_loser_score,
      current_win_streak = current_win_streak + 1,
      best_win_streak = greatest(best_win_streak, current_win_streak + 1),
      updated_at = now()
  where email = v_winner;

  update kaplao_duel_stats
  set nickname = case when v_loser = v_email_a then v_match.player_a_nickname else v_match.player_b_nickname end,
      matches_played = matches_played + 1,
      losses = losses + 1,
      rounds_won = rounds_won + v_loser_score,
      rounds_lost = rounds_lost + v_winner_score,
      current_win_streak = 0,
      updated_at = now()
  where email = v_loser;

  delete from kaplao_duel_queue
  where match_id = p_match_id;

  return query select true, null::text;
end;
$$;
