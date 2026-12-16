-- Publicação automática no Instagram do Corte25 (16/12/2026).
-- social_posts: fila de posts agendados (Reels, stories e fotos). O servidor publica os que vencem.
-- app_secrets: token da página guardado pelo servidor (só a chave de serviço lê; sem políticas de RLS).
create table if not exists public.social_posts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  scheduled_at timestamptz not null,
  kind text not null check (kind in ('reel', 'story', 'image')),
  drive_id text not null,
  caption text,
  status text not null default 'agendado' check (status in ('agendado', 'processando', 'publicado', 'erro', 'cancelado')),
  container_id text,
  media_id text,
  permalink text,
  error text,
  attempts int not null default 0,
  updated_at timestamptz not null default now()
);
create index if not exists social_posts_due on public.social_posts (status, scheduled_at);
alter table public.social_posts enable row level security;

create table if not exists public.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table public.app_secrets enable row level security;
