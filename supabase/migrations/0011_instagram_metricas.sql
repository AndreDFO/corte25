-- Métricas do Instagram do Corte25 (17/12/2026), para o agente analista achar os melhores dias e horários.
-- ig_metrics: uma linha por post ou story, atualizada a cada hora (stories só têm dados por 24 h).
-- ig_account_daily: seguidores por dia.
create table if not exists public.ig_metrics (
  media_id text primary key,
  product text,                -- FEED, REELS ou STORY
  media_type text,
  posted_at timestamptz,
  permalink text,
  caption text,
  reach int,
  views int,
  likes int,
  comments int,
  saved int,
  shares int,
  replies int,
  follows int,
  profile_visits int,
  total_interactions int,
  raw jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists ig_metrics_posted on public.ig_metrics (posted_at desc);
alter table public.ig_metrics enable row level security;

create table if not exists public.ig_account_daily (
  day date primary key,
  followers int,
  media_count int,
  updated_at timestamptz not null default now()
);
alter table public.ig_account_daily enable row level security;
