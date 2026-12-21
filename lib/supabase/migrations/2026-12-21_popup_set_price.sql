-- ─────────────────────────────────────────────────────────────────────────────
-- 2026-12-21 · Pop-up · set price sessions (KINSHIP_POPUPS_BRIEF.md section 2)
--
-- One new column on sessions, `popup`. Empty (null) for every usual session,
-- which carry on exactly as before. For a pop-up it holds:
--   { "price": 30,                       set price per person, incl GST
--     "freeCancelHours": 24,             free to cancel up to this many hours before
--     "drink": "coffee, matcha or tea",  included in the ticket
--     "photo": "/images/marketing/kinship-popup.jpg",
--     "headline": "...", "intro": "...", session page words
--     "venueShort": "Kinship",           copy + who gets first names on the morning
--     "outdoors": true }                 adds the weather call
--
-- The price is kept right by the database itself: for a pop-up, the minimum
-- is set to the maximum and the session's totals to price × maximum, so every
-- price worked out anywhere (pages, emails, the charge 30 mins before) comes
-- to exactly the set price. Usual sessions are untouched.
-- Safe to run twice.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.sessions add column if not exists popup jsonb;

create or replace function public.sessions_popup_price()
returns trigger
language plpgsql
as $$
begin
  if new.popup is not null and (new.popup->>'price') is not null then
    new.min_attendees  := new.max_attendees;
    new.revenue_target := (new.popup->>'price')::numeric * new.max_attendees - coalesce(new.cost_base, 0);
  end if;
  return new;
end;
$$;

drop trigger if exists sessions_popup_price on public.sessions;
create trigger sessions_popup_price
  before insert or update on public.sessions
  for each row execute function public.sessions_popup_price();
