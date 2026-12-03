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
