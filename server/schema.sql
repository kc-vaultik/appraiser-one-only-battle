-- Desk credits for The Appraiser. Run once in the project that will hold them.
-- Nothing here is readable or writable from the browser: RLS is on with no
-- policies, and only the edge function (service role) touches these tables.

create table if not exists appraiser_rounds (
  rid uuid primary key,                 -- from the signed round token: one claim per round
  identity text not null,               -- account id, or 'email:<address>'
  device text not null,
  partner text not null default 'vaultik',
  day date not null default (now() at time zone 'utc')::date,
  credits int not null check (credits between 0 and 50),
  score int not null,
  authentic int not null,
  fakes int not null,
  charges int not null,
  ip inet,
  created_at timestamptz not null default now()
);
create index if not exists appraiser_rounds_identity_day on appraiser_rounds (identity, day);
create index if not exists appraiser_rounds_ip_day on appraiser_rounds (ip, day);

create table if not exists appraiser_leads (
  email text primary key,
  partner text not null default 'vaultik',
  device text,
  referred_by text,                     -- the ?from= on a shared link
  consent_text text not null,           -- the exact line shown when the email was given
  consent_at timestamptz not null default now(),
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create or replace view appraiser_balances as
  select identity, partner, sum(credits)::int as balance, max(created_at) as last_round
  from appraiser_rounds group by identity, partner;

alter table appraiser_rounds enable row level security;
alter table appraiser_leads enable row level security;
revoke all on appraiser_rounds, appraiser_leads from anon, authenticated;
revoke all on appraiser_balances from anon, authenticated;
