-- Myエール 本番用データベース
-- Supabase の SQL Editor に貼って Run してください（何度実行しても大丈夫です）

create extension if not exists pgcrypto;

create table if not exists agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contact text default '',
  sheet_url text default '',          -- チケットを書き込むスプレッドシート（Apps Script）のURL
  login_id text unique,               -- 事務所ログインID（運営が発行）
  pass_hash text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists trainees (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id) on delete cascade,
  name text not null,
  debut date,
  pr text default '',
  photo_url text default '',
  color text default '#E8487D',
  public boolean not null default false,  -- true でファンに表示
  sort int not null default 0,
  oshi_seq int not null default 0,         -- これまでの推し登録の通し番号
  login_id text unique,
  pass_hash text,
  created_at timestamptz not null default now()
);

create table if not exists fans (
  id uuid primary key default gen_random_uuid(),
  line_user_id text not null unique,
  name text default '',
  invite_code text not null unique,
  invited_by uuid references fans(id),
  invited_count int not null default 0,
  bonus_spins int not null default 0,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);

create table if not exists oshi (
  fan_id uuid not null references fans(id) on delete cascade,
  trainee_id uuid not null references trainees(id) on delete cascade,
  since date not null,
  oshi_no int not null,
  created_at timestamptz not null default now(),
  primary key (fan_id, trainee_id)
);

create table if not exists diaries (
  id uuid primary key default gen_random_uuid(),
  trainee_id uuid not null references trainees(id) on delete cascade,
  body text not null,
  photo_url text default '',
  hidden boolean not null default false,
  written_by text not null default 'trainee',  -- trainee / agency / ops
  created_at timestamptz not null default now()
);
create index if not exists diaries_trainee_idx on diaries(trainee_id, created_at desc);

create table if not exists yells (
  id bigserial primary key,
  diary_id uuid not null references diaries(id) on delete cascade,
  fan_id uuid references fans(id) on delete cascade,
  staff_key text,                                -- 裏方エール（事務所ログインごと）
  created_at timestamptz not null default now(),
  check (fan_id is not null or staff_key is not null)
);
create unique index if not exists yells_fan_uq on yells(diary_id, fan_id) where fan_id is not null;
create unique index if not exists yells_staff_uq on yells(diary_id, staff_key) where staff_key is not null;

create table if not exists hitokoto (
  id uuid primary key default gen_random_uuid(),
  trainee_id uuid not null references trainees(id) on delete cascade,
  body text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists prizes (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id) on delete cascade,
  trainee_id uuid references trainees(id) on delete set null,  -- 空なら事務所全体の景品
  name text not null,
  stock int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists spins (
  fan_id uuid not null references fans(id) on delete cascade,
  day date not null,
  used int not null default 0,
  primary key (fan_id, day)
);

create table if not exists collection (
  id bigserial primary key,
  fan_id uuid not null references fans(id) on delete cascade,
  trainee_id uuid references trainees(id) on delete set null,
  hitokoto_id uuid references hitokoto(id) on delete set null,
  body text default '',
  ticket_no text,
  created_at timestamptz not null default now()
);

create table if not exists tickets (
  no text primary key,
  fan_id uuid references fans(id) on delete set null,
  fan_name text default '',
  agency_id uuid references agencies(id) on delete set null,
  trainee_id uuid references trainees(id) on delete set null,
  prize text not null,
  won_at timestamptz not null default now(),
  expires date not null,
  used_at timestamptz
);

create table if not exists settings (
  key text primary key,
  value text not null
);
insert into settings(key,value) values ('win_rate','0.05') on conflict do nothing;

-- 1日1回＋ボーナスのガチャ回数を、取り合いが起きないように1回分使う
create or replace function use_spin(p_fan uuid, p_day date) returns boolean
language plpgsql as $$
declare v_used int; v_bonus int;
begin
  insert into spins(fan_id, day, used) values (p_fan, p_day, 0) on conflict do nothing;
  select used into v_used from spins where fan_id = p_fan and day = p_day for update;
  select bonus_spins into v_bonus from fans where id = p_fan for update;
  if v_used < 1 then
    update spins set used = used + 1 where fan_id = p_fan and day = p_day;
    return true;
  elsif v_bonus > 0 then
    update fans set bonus_spins = bonus_spins - 1 where id = p_fan;
    update spins set used = used + 1 where fan_id = p_fan and day = p_day;
    return true;
  end if;
  return false;
end $$;

-- 景品の在庫を1つ減らす（在庫があったときだけ true）
create or replace function take_prize(p_prize uuid) returns boolean
language plpgsql as $$
begin
  update prizes set stock = stock - 1 where id = p_prize and stock > 0 and active;
  return found;
end $$;

-- ファンのニックネームとキャラ（おたらんのキャラ 1〜10）
alter table fans add column if not exists nickname text;
-- 景品の受け取り開始日（候補生のデビュー日）
alter table tickets add column if not exists usable_from date;
alter table fans add column if not exists chara int;

-- 分析用（ひとことの保存数）
alter table hitokoto add column if not exists saves int not null default 0;
alter table collection add column if not exists saved boolean not null default false;

-- ブラウザから直接は読み書きさせない（すべて Edge Function 経由）
alter table agencies enable row level security;
alter table trainees enable row level security;
alter table fans enable row level security;
alter table oshi enable row level security;
alter table diaries enable row level security;
alter table yells enable row level security;
alter table hitokoto enable row level security;
alter table prizes enable row level security;
alter table spins enable row level security;
alter table collection enable row level security;
alter table tickets enable row level security;
alter table settings enable row level security;

-- 写真置き場（だれでも見られる・アップロードは Edge Function のみ）
insert into storage.buckets (id, name, public) values ('photos', 'photos', true) on conflict (id) do nothing;

-- 候補生の状態（候補生・デビュー済み・辞めた）。辞めてもデータは消さずに分析に残す
alter table trainees add column if not exists stage text not null default 'trainee';
do $$ begin
  alter table trainees add constraint trainees_stage_chk check (stage in ('trainee','debuted','left'));
exception when duplicate_object then null; end $$;

-- 景品の種類（normal＝ふだんのガチャ／owabi＝推しが辞めたときの「お詫びガチャ」）
alter table prizes add column if not exists kind text not null default 'normal';
-- お詫びガチャの権利（辞めた推し1人につき、推していたファンに1回）
create table if not exists owabi (
  fan_id uuid not null references fans(id) on delete cascade,
  trainee_id uuid not null references trainees(id) on delete cascade,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  ticket_no text,
  primary key (fan_id, trainee_id)
);
alter table owabi enable row level security;

-- ===== 1社ずつ独立（サーバーは1つ。公式LINE・ファン・データは事務所ごと） =====
alter table agencies add column if not exists slug text unique;                 -- アプリのURL名（例：hikarize）
alter table agencies add column if not exists liff_id text not null default '';  -- 事務所の公式LINEのミニアプリID
alter table agencies add column if not exists line_channel_id text not null default '';  -- LINEログインのチャネルID
alter table agencies add column if not exists line_token text not null default '';       -- 配信用トークン（画面には出さない）
alter table agencies add column if not exists maintenance boolean not null default false;
alter table agencies add column if not exists maint_msg text not null default '';
alter table agencies add column if not exists win_rate numeric;                  -- 事務所ごとの当たる確率（空なら全体）
alter table fans add column if not exists agency_id uuid references agencies(id) on delete cascade;
alter table fans drop constraint if exists fans_line_user_id_key;
create unique index if not exists fans_agency_line on fans(agency_id, line_user_id);
insert into settings(key,value) values ('maintenance','0') on conflict do nothing;
insert into settings(key,value) values ('maint_msg','') on conflict do nothing;

-- 問い合わせ窓口（事務所 → BizLab）
create table if not exists inquiries (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references agencies(id) on delete cascade,
  kind text not null default 'other',      -- trouble / question / request / other
  title text not null,
  body text not null,
  status text not null default 'open',     -- open / doing / done
  reply text not null default '',
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table inquiries enable row level security;
alter table agencies add column if not exists line_add_url text not null default '';  -- 公式LINEの友だち追加URL（QRにする）
