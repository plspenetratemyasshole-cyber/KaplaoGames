-- Archive duel maps support (full world folder .zip bundles stored in Timeweb S3)
alter table if exists kaplao_duel_maps
  add column if not exists archive_key text;

alter table if exists kaplao_duel_maps
  add column if not exists payload_type text not null default 'json'
  check (payload_type in ('json', 'zip'));
