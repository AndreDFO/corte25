-- E-mails de recuperação (17/12/2026): quem criou conta e ainda não comprou recebe 3 e-mails (1, 3 e 7 dias).
create table if not exists public.email_log (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null,
  sent_at timestamptz not null default now(),
  unique (user_id, kind)
);
alter table public.email_log enable row level security;
alter table public.profiles add column if not exists email_opt_out boolean not null default false;

-- Atendente do Instagram (17/12/2026): respostas automáticas a comentários e DMs.
create table if not exists public.ig_replies (
  item_id text primary key,       -- id do comentário ou da mensagem
  kind text not null,             -- comentario ou dm
  media_id text,
  from_user text,
  text text,
  reply text,                     -- vazio quando o agente decidiu não responder
  status text not null default 'respondido',
  created_at timestamptz not null default now()
);
alter table public.ig_replies enable row level security;
