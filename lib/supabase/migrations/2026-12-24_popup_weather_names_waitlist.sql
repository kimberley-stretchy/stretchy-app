-- ─────────────────────────────────────────────────────────────────────────────
-- 2026-12-24 · Pop-ups: weather call, names list, waitlist
-- (KINSHIP_POPUPS_BRIEF.md sections 2 and 5)
--
-- sessions.weather_call   the last weather call HQ made: on / off / moved
-- sessions.names_sent_at  when the café was last sent the first-names list
-- session_waitlist        who's waiting for a place at a full session. Holds
--                         only who and which session; rows are deleted when
--                         they get a place, leave, or the session has been.
--                         Only the server (service role) can read or write it.
-- Nothing existing is changed or removed. Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.sessions add column if not exists weather_call jsonb;
alter table public.sessions add column if not exists names_sent_at timestamptz;

create table if not exists public.session_waitlist (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.sessions(id) on delete cascade,
  user_id      uuid not null,
  leave_token  uuid not null default gen_random_uuid(),
  notified_at  timestamptz,   -- told about the place that's open now; cleared when it fills again
  created_at   timestamptz not null default now(),
  unique (session_id, user_id)
);
create unique index if not exists session_waitlist_token_idx on public.session_waitlist (leave_token);

alter table public.session_waitlist enable row level security;
