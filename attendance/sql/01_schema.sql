-- حضور امتياز التمريض — schema v1
create extension if not exists pgcrypto with schema extensions;

create table if not exists departments(
  id serial primary key,
  name text unique not null,
  sort int default 0
);

create table if not exists students(
  id uuid primary key default gen_random_uuid(),
  code text unique,
  name text not null,
  department_id int references departments(id),
  level text default 'امتياز',
  active boolean default true,
  created_at timestamptz default now()
);

create table if not exists users(
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  pw text not null,
  role text not null check (role in ('student','head','admin')),
  name text,
  student_id uuid references students(id) on delete cascade,
  department_id int references departments(id),
  active boolean default true,
  created_at timestamptz default now()
);

create table if not exists sessions(
  token text primary key,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz default now(),
  expires_at timestamptz default now() + interval '60 days'
);

create table if not exists credentials(
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  cred_id text unique not null,
  label text,
  created_at timestamptz default now(),
  last_used_at timestamptz
);

create table if not exists challenges(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  kind text not null,
  challenge text not null,
  created_at timestamptz default now(),
  expires_at timestamptz default now() + interval '3 minutes'
);

create table if not exists roster(
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  work_date date not null,
  shift text not null check (shift in ('long','night','off')),
  department_id int references departments(id),
  note text,
  unique(student_id, work_date)
);

create table if not exists attendance(
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  work_date date not null,
  shift text not null,
  check_in_at timestamptz,
  check_out_at timestamptz,
  in_lat double precision, in_lng double precision, in_acc double precision, in_distance double precision,
  out_lat double precision, out_lng double precision, out_distance double precision,
  status text default 'present',
  flags jsonb default '[]'::jsonb,
  source text default 'webauthn',
  cred_id text,
  unique(student_id, work_date, shift)
);

create table if not exists settings(
  key text primary key,
  value jsonb not null
);

insert into settings(key,value) values
 ('org','{"name":"إدارة التمريض — تدريب الامتياز"}'),
 ('site','{"lat":31.20010,"lng":29.91870,"radius":300,"name":"موقع المستشفى (تجريبي)"}'),
 ('shifts','{"long":{"start":"08:00","end":"20:00"},"night":{"start":"20:00","end":"08:00"}}'),
 ('rules','{"grace_minutes":15,"max_accuracy":150}'),
 ('demo','{"on":true}')
on conflict (key) do nothing;

-- deny all direct table access; every read/write goes through RPC
alter table departments enable row level security;
alter table students enable row level security;
alter table users enable row level security;
alter table sessions enable row level security;
alter table credentials enable row level security;
alter table challenges enable row level security;
alter table roster enable row level security;
alter table attendance enable row level security;
alter table settings enable row level security;
revoke all on all tables in schema public from anon, authenticated;

create or replace function b64url_dec(p text) returns bytea language sql immutable as $f$
  select decode(rpad(translate(p,'-_','+/'), ((length(p)+3)/4)*4, '='), 'base64')
$f$;

create or replace function auth_user(p_token text) returns users
language sql security definer set search_path=public, extensions as $f$
  select u.* from sessions s join users u on u.id=s.user_id
  where s.token=p_token and s.expires_at>now() and u.active
$f$;

create or replace function j_ok(p jsonb) returns jsonb language sql immutable as $f$
  select jsonb_build_object('ok',true) || coalesce(p,'{}'::jsonb)
$f$;
create or replace function j_err(p text) returns jsonb language sql immutable as $f$
  select jsonb_build_object('ok',false,'error',p)
$f$;

create or replace function cairo_today() returns date language sql stable as $f$
  select (now() at time zone 'Africa/Cairo')::date
$f$;

create or replace function dist_m(p_lat1 double precision, p_lng1 double precision, p_lat2 double precision, p_lng2 double precision)
returns double precision language sql immutable as $f$
  select 6371000 * 2 * asin(sqrt(
    power(sin(radians(p_lat2-p_lat1)/2),2) +
    cos(radians(p_lat1))*cos(radians(p_lat2))*power(sin(radians(p_lng2-p_lng1)/2),2)
  ))
$f$;

create or replace function app_login(p_username text, p_password text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; t text;
begin
  select * into v from users where lower(username)=lower(trim(p_username)) and active;
  if v.id is null or v.pw is distinct from extensions.crypt(p_password, v.pw) then
    return j_err('اسم المستخدم أو كلمة المرور غير صحيحة');
  end if;
  t := encode(extensions.gen_random_bytes(32),'hex');
  insert into sessions(token,user_id) values (t, v.id);
  return j_ok(jsonb_build_object('token',t,'role',v.role,'name',coalesce(v.name,v.username),
    'student_id',v.student_id,'department_id',v.department_id,
    'demo',(select value from settings where key='demo')));
end $f$;

create or replace function app_me(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  return j_ok(jsonb_build_object('role',v.role,'name',coalesce(v.name,v.username),
    'student_id',v.student_id,'department_id',v.department_id,
    'demo',(select value from settings where key='demo')));
end $f$;

create or replace function app_logout(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $f$
begin
  delete from sessions where token=p_token;
  return j_ok('{}'::jsonb);
end $f$;

-- ---------- webauthn challenges ----------
create or replace function wa_challenge(p_token text, p_kind text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; c text;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  delete from challenges where user_id=v.id and kind=p_kind;
  c := translate(encode(extensions.gen_random_bytes(32),'base64'),'+/=','-_');
  insert into challenges(user_id,kind,challenge) values (v.id,p_kind,c);
  return j_ok(jsonb_build_object('challenge',c,'rp_id','mohamedsherifx.github.io',
    'cred_ids',(select coalesce(jsonb_agg(cred_id),'[]'::jsonb) from credentials where student_id=v.student_id)));
end $f$;

create or replace function wa_enroll(p_token text, p_cred_id text, p_label text)
returns jsonb language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role<>'student' or v.student_id is null then return j_err('الحساب مش حساب طالب'); end if;
  if exists(select 1 from credentials where cred_id=p_cred_id and student_id<>v.student_id) then
    return j_err('الجهاز ده متسجل لطالب تاني');
  end if;
  insert into credentials(student_id,cred_id,label) values (v.student_id,p_cred_id,p_label)
  on conflict (cred_id) do update set label=excluded.label;
  delete from challenges where user_id=v.id;
  return j_ok(jsonb_build_object('cred_id',p_cred_id));
end $f$;

create or replace function wa_forget(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  delete from credentials where student_id=v.student_id;
  return j_ok('{}'::jsonb);
end $f$;

-- ---------- attendance ----------
create or replace function _shift_bounds(p_shift text, p_date date)
returns table(starts timestamptz, ends timestamptz) language plpgsql stable set search_path=public as $f$
declare s jsonb; t0 time; t1 time;
begin
  select value into s from settings where key='shifts';
  t0 := (coalesce(s->p_shift->>'start','08:00'))::time;
  t1 := (coalesce(s->p_shift->>'end','20:00'))::time;
  starts := (p_date + t0) at time zone 'Africa/Cairo';
  if t1 > t0 then
    ends := (p_date + t1) at time zone 'Africa/Cairo';
  else
    ends := ((p_date + 1) + t1) at time zone 'Africa/Cairo';
  end if;
  return next;
end $f$;

create or replace function _verify_assertion(p_token text, p_kind text, p_cred_id text, p_client_data text, p_auth_data text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; ch challenges; cd jsonb; fl int; n int;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  select * into ch from challenges where user_id=v.id and kind=p_kind and expires_at>now()
    order by created_at desc limit 1;
  if ch.id is null then return j_err('الطلب انتهت صلاحيته، جرّب تاني'); end if;
  begin
    cd := convert_from(b64url_dec(p_client_data),'UTF8')::jsonb;
  exception when others then return j_err('قراءة بيانات البصمة فشلت'); end;
  if coalesce(cd->>'type','') <> 'webauthn.get' then return j_err('نوع الطلب غير صحيح'); end if;
  if coalesce(cd->>'challenge','') <> ch.challenge then return j_err('الطلب مش متطابق، جرّب تاني'); end if;
  if coalesce(cd->>'origin','') not in ('https://mohamedsherifx.github.io') then
    return j_err('الطلب جاي من مصدر غير معروف');
  end if;
  begin
    n := octet_length(b64url_dec(p_auth_data));
  exception when others then return j_err('بيانات المصادقة غير صحيحة'); end;
  if n < 37 then return j_err('بيانات المصادقة غير مكتملة'); end if;
  fl := get_byte(b64url_dec(p_auth_data), 32);
  if (fl & 1) = 0 then return j_err('المصادقة لم تكتمل'); end if;
  if (fl & 4) = 0 then return j_err('لازم تأكيد بالبصمة أو الوش'); end if;
  if not exists(select 1 from credentials where cred_id=p_cred_id and student_id=v.student_id) then
    return j_err('الجهاز ده مش متسجل للطالب');
  end if;
  delete from challenges where id=ch.id;
  update credentials set last_used_at=now() where cred_id=p_cred_id;
  return j_ok(jsonb_build_object('user_id',v.id,'student_id',v.student_id));
end $f$;

