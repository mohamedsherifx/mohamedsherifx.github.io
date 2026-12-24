-- applied last: dashboard v2 + demo seed
create or replace function head_dashboard(p_token text, p_date date, p_dept int) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; d date; rows jsonb; cnt jsonb; deps jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role not in ('head','admin') then return j_err('الحساب ده مش حساب رئيس تمريض'); end if;
  if p_date is null then
    select max(x.work_date) into d from (
      select distinct r.work_date from roster r
      join lateral _shift_bounds(r.shift,r.work_date) b on true
      where r.shift<>'off' and now() between b.starts and b.ends) x;
  end if;
  d := coalesce(p_date, d, cairo_today());
  if v.role='head' and v.department_id is not null then p_dept := v.department_id; end if;
  select coalesce(jsonb_agg(x order by x->>'department', x->>'name'),'[]'::jsonb) into rows from (
    select jsonb_build_object(
      'student_id',s.id,'name',s.name,'code',s.code,'department',dep.name,
      'shift',r.shift,'starts',b.starts,'ends',b.ends,
      'in',to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'),
      'out',to_char(a.check_out_at at time zone 'Africa/Cairo','HH24:MI'),
      'status',coalesce(a.status, case when r.shift='off' then 'off'
                                     when now() < b.starts then 'upcoming' else 'absent' end),
      'flags',coalesce(a.flags,'[]'::jsonb),
      'distance',round(coalesce(a.in_distance,0)::numeric),
      'minutes_late',case when a.check_in_at is null then null
        else greatest(0,floor(extract(epoch from (a.check_in_at-b.starts))/60)::int) end,
      'enrolled',exists(select 1 from credentials c where c.student_id=s.id),
      'in_now',(a.check_in_at is not null and a.check_out_at is null),
      'overdue_out',(a.check_in_at is not null and a.check_out_at is null and now() > b.ends)
    ) x
    from roster r join students s on s.id=r.student_id
    left join departments dep on dep.id=s.department_id
    left join attendance a on a.student_id=s.id and a.work_date=r.work_date and a.shift=r.shift
    left join lateral _shift_bounds(r.shift,r.work_date) b on true
    where r.work_date=d and (p_dept is null or s.department_id=p_dept)
  ) q;
  select jsonb_build_object(
    'expected',count(*) filter (where x->>'shift'<>'off'),
    'present',count(*) filter (where x->>'status'='present'),
    'late',count(*) filter (where x->>'status'='late'),
    'flagged',count(*) filter (where x->>'status'='flagged'),
    'absent',count(*) filter (where x->>'status'='absent'),
    'upcoming',count(*) filter (where x->>'status'='upcoming'),
    'in_now',count(*) filter (where (x->>'in_now')::boolean)
  ) into cnt from jsonb_array_elements(rows) as e(x);
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by sort),'[]'::jsonb) into deps from departments;
  return j_ok(jsonb_build_object('date',d,'department',p_dept,'counts',cnt,'rows',rows,
    'departments',deps,'server_time',now(),'demo',(select value from settings where key='demo')));
end $f$;

create or replace function seed_demo(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; names text[]; unames text[]; i int:=0; sid uuid; dep int;
  deps text[]:=array['العناية المركزة','الاستقبال والطوارئ','الباطنة','الجراحة'];
  day date; m0 date; first_id uuid;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  delete from attendance where true; delete from roster where true; delete from credentials where true;
  delete from challenges where true; delete from sessions where user_id<>v.id;
  delete from users where (role='student' or (role='head' and username<>'head')) and true;
  delete from students where true;
  delete from departments where name <> all(deps) and true;
  insert into departments(name,sort) select x.n, x.o from unnest(deps) with ordinality x(n,o) on conflict (name) do nothing;
  insert into users(username,pw,role,name,department_id) values
    ('head',extensions.crypt('demo1234',extensions.gen_salt('bf')),'head','أ. هدى عبد الرحمن',null)
  on conflict (username) do update set pw=excluded.pw, name=excluded.name, department_id=null;
  names := array['أحمد سامي','سارة عبد الله','مصطفى كامل','نور الهدى فتحي','محمود عزت','هدى رمضان','كريم الشاذلي','منة الله سيد','عمر فاروق','آية مصطفى','يوسف حمدي','دينا عادل','حسن صلاح','سلمى منير','طارق عبد العزيز','مي إبراهيم','رامي شوقي','إسراء جمال'];
  unames := array['ahmed','sara','mostafa','nour','mahmoud','hoda','karim','menna','omar','aya','youssef','dina','hassan','salma','tarek','mai','ramy','esraa'];
  for i in 1..array_length(names,1) loop
    dep := (select id from departments order by sort offset ((i-1)%4) limit 1);
    insert into students(name,code,department_id) values (names[i], 'N-'||lpad(i::text,3,'0'), dep) returning id into sid;
    if i=1 then first_id := sid; end if;
    insert into users(username,pw,role,name,student_id,department_id)
      values (unames[i], extensions.crypt('demo1234',extensions.gen_salt('bf')),'student',names[i],sid,dep);
  end loop;
  m0 := date_trunc('month',cairo_today())::date;
  for day in select generate_series(m0, (m0 + interval '2 month')::date - 1, interval '1 day')::date loop
    for sid in select id from students loop
      if abs(hashtext(sid::text || day::text)) % 10 < 8 then
        insert into roster(student_id,work_date,shift,department_id)
        select sid, day, case when abs(hashtext(sid::text||day::text))%3=0 then 'night' else 'long' end,
               s.department_id from students s where s.id=sid
        on conflict (student_id,work_date) do nothing;
      end if;
    end loop;
  end loop;
  -- first demo student always on a night shift today, so check-in can be tried live
  -- the first demo student always has a shift running right now, so check-in can be tried immediately
  insert into roster(student_id,work_date,shift,department_id)
  select first_id,
    case when extract(hour from (now() at time zone 'Africa/Cairo')) between 0 and 7 then cairo_today()-1 else cairo_today() end,
    case when extract(hour from (now() at time zone 'Africa/Cairo')) between 8 and 19 then 'long' else 'night' end,
    department_id
  from students where id=first_id
  on conflict (student_id,work_date) do update set shift=excluded.shift;
  -- realistic history for this month
  insert into attendance(student_id,work_date,shift,check_in_at,check_out_at,in_distance,status,flags,source,cred_id)
  select r.student_id, r.work_date, r.shift,
    case when h%13=0 then null else c.base_in + make_interval(mins => (h%45)::int) end,
    case when h%13=0 then null
         when c.base_out + make_interval(mins => (h%25)::int) > now() then null
         else c.base_out + make_interval(mins => (h%25)::int) end,
    25 + (h%110),
    case when h%13=0 then 'absent' when h%9=0 then 'late' when h%17=0 then 'flagged' else 'present' end,
    case when h%17=0 then '["outside_geofence"]'::jsonb when h%9=0 then '["late"]'::jsonb else '[]'::jsonb end,
    'webauthn','demo-cred'
  from roster r
  cross join lateral (
    select abs(hashtext(r.student_id::text || r.work_date::text)) h,
      case when r.shift='long' then (r.work_date + time '08:00') at time zone 'Africa/Cairo'
           else (r.work_date + time '20:00') at time zone 'Africa/Cairo' end base_in,
      case when r.shift='long' then (r.work_date + time '20:00') at time zone 'Africa/Cairo'
           else ((r.work_date + 1) + time '08:00') at time zone 'Africa/Cairo' end base_out
  ) c
  where r.shift<>'off' and r.work_date < cairo_today()
    and date_trunc('month',r.work_date)=date_trunc('month',cairo_today())
  on conflict (student_id,work_date,shift) do nothing;
  -- today: day shifts finished, night shifts on the floor now
  insert into attendance(student_id,work_date,shift,check_in_at,check_out_at,in_distance,status,flags,source,cred_id)
  select r.student_id, r.work_date, r.shift,
    c.base_in + make_interval(mins => (h%35)::int),
    case when r.shift='long' then c.base_out + make_interval(mins => (h%20)::int) else null end,
    30 + (h%90),
    case when h%11=0 then 'flagged' else 'present' end,
    case when h%11=0 then '["outside_geofence"]'::jsonb else '[]'::jsonb end,
    'webauthn','demo-cred'
  from roster r
  cross join lateral (
    select abs(hashtext(r.student_id::text || r.work_date::text || 'x')) h,
      case when r.shift='long' then (r.work_date + time '08:00') at time zone 'Africa/Cairo'
           else (r.work_date + time '20:00') at time zone 'Africa/Cairo' end base_in,
      case when r.shift='long' then (r.work_date + time '20:00') at time zone 'Africa/Cairo'
           else ((r.work_date + 1) + time '08:00') at time zone 'Africa/Cairo' end base_out
  ) c
  where r.work_date=cairo_today() and r.shift<>'off' and r.student_id<>first_id
    and c.base_in <= now()
    and abs(hashtext(r.student_id::text))%5 <> 0
  on conflict (student_id,work_date,shift) do nothing;
  -- the first demo student starts with no attendance on the running shift, so the fingerprint can be tried live
  delete from attendance where student_id=first_id and work_date >= cairo_today()-1;
  insert into settings(key,value) values ('demo','{"on":true}') on conflict (key) do update set value=excluded.value;
  return j_ok(jsonb_build_object('students',(select count(*) from students),'roster',(select count(*) from roster),
    'attendance',(select count(*) from attendance)));
end $f$;

-- keep the unverified write paths closed (04 revokes these; re-stated here because this file is applied last)
revoke execute on function check_in(text,text,text,text,double precision,double precision,double precision) from anon, authenticated, public;
revoke execute on function check_out(text,text,text,text,double precision,double precision,double precision) from anon, authenticated, public;
revoke execute on function _verify_assertion(text,text,text,text,text) from anon, authenticated, public;
revoke execute on function wa_enroll(text,text,text) from anon, authenticated, public;
revoke execute on function svc_save_credential(uuid,text,text,bigint,text,text) from anon, authenticated, public;
revoke execute on function svc_touch_credential(text,bigint) from anon, authenticated, public;
revoke execute on function svc_record_attendance(uuid,text,text,double precision,double precision,double precision) from anon, authenticated, public;
grant execute on function svc_save_credential(uuid,text,text,bigint,text,text) to service_role;
grant execute on function svc_touch_credential(text,bigint) to service_role;
grant execute on function svc_record_attendance(uuid,text,text,double precision,double precision,double precision) to service_role;
create or replace function demo_clear(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  delete from attendance where true; delete from roster where true; delete from credentials where true;
  delete from challenges where true; delete from sessions where user_id<>v.id;
  delete from users where role='student' and true; delete from students where true;
  insert into settings(key,value) values ('demo','{"on":false}') on conflict (key) do update set value=excluded.value;
  return j_ok('{}'::jsonb);
end $f$;
-- keep the unverified write paths closed (04 revokes these; re-stated here because this file is applied last)
revoke execute on function check_in(text,text,text,text,double precision,double precision,double precision) from anon, authenticated, public;
revoke execute on function check_out(text,text,text,text,double precision,double precision,double precision) from anon, authenticated, public;
revoke execute on function _verify_assertion(text,text,text,text,text) from anon, authenticated, public;
revoke execute on function wa_enroll(text,text,text) from anon, authenticated, public;
revoke execute on function svc_save_credential(uuid,text,text,bigint,text,text) from anon, authenticated, public;
revoke execute on function svc_touch_credential(text,bigint) from anon, authenticated, public;
revoke execute on function svc_record_attendance(uuid,text,text,double precision,double precision,double precision) from anon, authenticated, public;
grant execute on function svc_save_credential(uuid,text,text,bigint,text,text) to service_role;
grant execute on function svc_touch_credential(text,bigint) to service_role;
grant execute on function svc_record_attendance(uuid,text,text,double precision,double precision,double precision) to service_role;
