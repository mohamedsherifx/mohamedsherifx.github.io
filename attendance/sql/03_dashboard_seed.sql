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
declare v users; m0 date; day date; i int; sid uuid; dep int; sh text; h int; b record;
  names text[] := array['محمد شريف','حسن أبوغنام','هشام غالي','محمد الجمل','هيثم سعد'];
  deps  text[] := array['العناية المركزة','الاستقبال','الجراحة','الباطنة','الأطفال'];
begin
  v := auth_user(p_token);
  if v.id is null or v.role <> 'admin' then return j_err('مش مسموح'); end if;
  delete from attendance where true;
  delete from roster where true;
  delete from credentials where true;
  delete from sessions where user_id <> v.id;
  delete from users where role = 'student';
  delete from students where true;

  insert into users(username,pw,role,name,department_id) values
    ('head',extensions.crypt('demo1234',extensions.gen_salt('bf')),'head','أ. هدى عبد الرحمن',(select id from departments where name='العناية المركزة')),
    ('admin',extensions.crypt('demo1234',extensions.gen_salt('bf')),'admin','إدارة التمريض',null)
  on conflict (username) do update set pw=excluded.pw, name=excluded.name;

  for i in 1..array_length(names,1) loop
    select id into dep from departments where name = deps[i];
    if dep is null then select id into dep from departments order by sort limit 1; end if;
    insert into students(name,code,department_id) values (names[i],'N-'||lpad(i::text,3,'0'),dep) returning id into sid;
    insert into users(username,pw,role,name,student_id,department_id)
      values ('n'||lpad(i::text,3,'0'), extensions.crypt('1234',extensions.gen_salt('bf')),'student',names[i],sid,dep);
  end loop;

  m0 := date_trunc('month',cairo_today())::date;
  for day in select generate_series(m0, (m0 + interval '2 month')::date - 1, interval '1 day')::date loop
    if extract(dow from day) = 5 then continue; end if;
    for i in 1..array_length(names,1) loop
      select id into sid from students where code = 'N-'||lpad(i::text,3,'0');
      sh := case when extract(day from day)::int % 3 = 0 then 'night' else 'long' end;
      insert into roster(student_id,work_date,shift,department_id)
        select sid, day, sh, s.department_id from students s where s.id = sid
        on conflict (student_id,work_date) do update set shift=excluded.shift, department_id=excluded.department_id;
    end loop;
  end loop;

  -- make sure a shift is running right now, with nothing recorded, so the fingerprint can be tried
  for i in 1..array_length(names,1) loop
    select id into sid from students where code = 'N-'||lpad(i::text,3,'0');
    insert into roster(student_id,work_date,shift,department_id)
      select sid, cairo_today()-1, 'night', s.department_id from students s where s.id = sid
      on conflict (student_id,work_date) do update set shift='night';
    insert into roster(student_id,work_date,shift,department_id)
      select sid, cairo_today(), 'long', s.department_id from students s where s.id = sid
      on conflict (student_id,work_date) do update set shift='long';
  end loop;

  -- demo attendance for earlier days this month (today's live shift stays empty)
  for day in select generate_series(m0, cairo_today()-2, interval '1 day')::date loop
    if extract(dow from day) = 5 then continue; end if;
    for i in 1..array_length(names,1) loop
      select id into sid from students where code = 'N-'||lpad(i::text,3,'0');
      sh := case when extract(day from day)::int % 3 = 0 then 'night' else 'long' end;
      h := abs(hashtext(sid::text || day::text)) % 100;
      select * into b from _shift_bounds(sh, day, (select department_id from students where id = sid));
      insert into attendance(student_id,work_date,shift,status,flags,source,check_in_at)
      values (sid, day, sh,
        case when h < 78 then 'present' when h < 92 then 'late' else 'absent' end,
        jsonb_build_array('تجريبي'), 'demo',
        case when h < 92 then b.starts + (case when h < 78 then (h % 25) else (35 + h % 40) end) * interval '1 minute' else null end)
      on conflict (student_id,work_date,shift) do nothing;
    end loop;
  end loop;

  insert into settings(key,value) values ('demo','{"on":true}') on conflict (key) do update set value=excluded.value;
  return j_ok(jsonb_build_object('students',array_length(names,1),'demo',true));
end $f$;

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
