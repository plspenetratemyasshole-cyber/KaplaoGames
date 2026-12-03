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
