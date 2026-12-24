-- 08: bulk student accounts, password reset, per-department shift times
insert into settings(key,value) values ('dept_shifts','{}') on conflict (key) do nothing;

-- the 2-arg overload from 01_schema makes every 2-arg call ambiguous; the 3-arg version below replaces it
drop function if exists _shift_bounds(text, date);

create or replace function _shift_bounds(p_shift text, p_date date, p_dept int default null)
returns table(starts timestamptz, ends timestamptz) language plpgsql stable set search_path=public as $f$
declare s jsonb; ov jsonb; t0 time; t1 time;
begin
  select value into s from settings where key='shifts';
  if p_dept is not null then
    select value->(p_dept::text) into ov from settings where key='dept_shifts';
    if ov is not null and ov ? p_shift then s := jsonb_set(s, array[p_shift], ov->p_shift); end if;
  end if;
  t0 := (coalesce(s->p_shift->>'start','08:00'))::time;
  t1 := (coalesce(s->p_shift->>'end','20:00'))::time;
  starts := (p_date + t0) at time zone 'Africa/Cairo';
  if t1 > t0 then ends := (p_date + t1) at time zone 'Africa/Cairo';
  else ends := ((p_date + 1) + t1) at time zone 'Africa/Cairo'; end if;
  return next;
end $f$;

create or replace function admin_bulk_students(p_token text, p_names text[], p_dept int, p_password text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; nm text; sid uuid; code text; uname text; pw text; out jsonb:='[]'::jsonb; n int;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  if p_dept is null then return j_err('اختار القسم'); end if;
  pw := coalesce(nullif(trim(p_password),''),'1234');
  foreach nm in array p_names loop
    nm := trim(nm);
    if coalesce(nm,'') = '' then continue; end if;
    select id, students.code into sid, code from students where lower(trim(name))=lower(nm) limit 1;
    if sid is null then
      select coalesce(max(nullif(regexp_replace(code,'\D','','g'),'')::int),0)+1 into n from students where code ~ '^N-';
      code := 'N-'||lpad(n::text,3,'0');
      insert into students(name,code,department_id) values (nm,code,p_dept) returning id into sid;
    end if;
    uname := lower(regexp_replace(coalesce(code,'n'||substr(sid::text,1,6)),'[^A-Za-z0-9]','','g'));
    if exists(select 1 from users where student_id=sid) then
      out := out || jsonb_build_object('name',nm,'code',code,'username',
        (select username from users where student_id=sid limit 1),'password',null,'exists',true);
      continue;
    end if;
    insert into users(username,pw,role,name,student_id,department_id)
      values (uname, extensions.crypt(pw,extensions.gen_salt('bf')),'student',nm,sid,p_dept)
      on conflict (username) do nothing;
    out := out || jsonb_build_object('name',nm,'code',code,'username',uname,'password',pw,'exists',false);
  end loop;
  return j_ok(jsonb_build_object('accounts',out,'count',jsonb_array_length(out)));
end $f$;

create or replace function admin_reset_password(p_token text, p_student uuid, p_password text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; npw text;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  npw := coalesce(nullif(trim(p_password),''),
    'Med-' || translate(encode(extensions.gen_random_bytes(9),'base64'),'+/=',''));
  update users u set pw = extensions.crypt(npw, extensions.gen_salt('bf')) where u.student_id = p_student;
  if not found then return j_err('الطالب مالوش حساب'); end if;
  delete from sessions where user_id in (select id from users where student_id=p_student);
  return j_ok(jsonb_build_object('password',npw));
end $f$;

grant execute on function admin_bulk_students(text,text[],int,text) to anon, authenticated;
grant execute on function admin_reset_password(text,uuid,text) to anon, authenticated;
-- 09: shift bounds per department at every call site
create or replace function _current_shift(p_student uuid, p_at timestamptz default now())
returns table(work_date date, shift text, starts timestamptz, ends timestamptz)
language sql stable security definer set search_path=public as $f$
  select r.work_date, r.shift, b.starts, b.ends
  from (values (cairo_today()), (cairo_today() - 1)) v(d)
  join roster r on r.student_id = p_student and r.work_date = v.d and r.shift <> 'off'
  join students s on s.id = r.student_id
  join lateral _shift_bounds(r.shift, r.work_date, s.department_id) b on true
  where p_at between b.starts - interval '120 minutes' and b.ends
  order by b.starts desc
  limit 1
$f$;

create or replace function _next_shift(p_student uuid, p_at timestamptz default now())
returns table(work_date date, shift text, starts timestamptz, ends timestamptz)
language sql stable security definer set search_path=public as $f$
  select r.work_date, r.shift, b.starts, b.ends
  from roster r
  join students s on s.id = r.student_id
  join lateral _shift_bounds(r.shift, r.work_date, s.department_id) b on true
  where r.student_id = p_student and r.shift <> 'off' and b.starts > p_at
  order by b.starts asc
  limit 1
$f$;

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
      join students s on s.id=r.student_id
      join lateral _shift_bounds(r.shift,r.work_date,s.department_id) b on true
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
    left join lateral _shift_bounds(r.shift,r.work_date,s.department_id) b on true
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
    'departments',deps,'server_time',now(),'demo',(select value from settings where key='demo'),
    'dept_shifts',(select value from settings where key='dept_shifts')));
end $f$;
grant execute on function head_dashboard(text,date,int) to anon, authenticated;
-- 10: organisation name + keep the demo geofence honest
update settings set value = jsonb_build_object('name','مستشفى بيلا النموذجي') where key='org';
update settings set value = jsonb_set(value,'{name}',to_jsonb('موقع المستشفى (نقطة تجريبية)'::text)) where key='site';

create or replace function app_me(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  return j_ok(jsonb_build_object('role',v.role,'name',coalesce(v.name,v.username),
    'student_id',v.student_id,'department_id',v.department_id,
    'org',(select value->>'name' from settings where key='org'),
    'demo',(select value from settings where key='demo')));
end $f$;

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
    'org',(select value->>'name' from settings where key='org'),
    'demo',(select value from settings where key='demo')));
end $f$;
grant execute on function app_me(text) to anon, authenticated;
grant execute on function app_login(text,text) to anon, authenticated;
-- 11: fix ambiguous column names in bulk account creation
create or replace function admin_bulk_students(p_token text, p_names text[], p_dept int, p_password text)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; nm text; sid uuid; vcode text; uname text; pw text; out jsonb:='[]'::jsonb; n int;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  if p_dept is null then return j_err('اختار القسم'); end if;
  pw := coalesce(nullif(trim(p_password),''),'1234');
  foreach nm in array p_names loop
    nm := trim(nm);
    if coalesce(nm,'') = '' then continue; end if;
    select s.id, s.code into sid, vcode from students s where lower(trim(s.name))=lower(nm) limit 1;
    if sid is null then
      select coalesce(max(nullif(regexp_replace(s.code,'\D','','g'),'')::int),0)+1 into n
        from students s where s.code ~ '^N-';
      vcode := 'N-'||lpad(n::text,3,'0');
      insert into students(name,code,department_id) values (nm,vcode,p_dept) returning id into sid;
    end if;
    uname := lower(regexp_replace(coalesce(vcode,'n'||substr(sid::text,1,6)),'[^A-Za-z0-9]','','g'));
    if exists(select 1 from users u where u.student_id=sid) then
      out := out || jsonb_build_object('name',nm,'code',vcode,'username',
        (select u.username from users u where u.student_id=sid limit 1),'password',null,'exists',true);
      continue;
    end if;
    insert into users(username,pw,role,name,student_id,department_id)
      values (uname, extensions.crypt(pw,extensions.gen_salt('bf')),'student',nm,sid,p_dept)
      on conflict (username) do nothing;
    out := out || jsonb_build_object('name',nm,'code',vcode,'username',uname,'password',pw,'exists',false);
  end loop;
  return j_ok(jsonb_build_object('accounts',out,'count',jsonb_array_length(out)));
end $f$;
grant execute on function admin_bulk_students(text,text[],int,text) to anon, authenticated;
