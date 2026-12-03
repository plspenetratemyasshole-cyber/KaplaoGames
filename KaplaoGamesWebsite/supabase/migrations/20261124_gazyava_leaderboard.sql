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
