-- attendance + dashboards + admin
create or replace function check_in(p_token text, p_cred_id text, p_client_data text, p_auth_data text,
  p_lat double precision, p_lng double precision, p_acc double precision)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; vv jsonb; d date; ro roster; sh text; b record; site jsonb; rules jsonb;
  d_m double precision; late_min int:=0; flags jsonb:='[]'::jsonb; st text:='present'; a attendance;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role<>'student' or v.student_id is null then return j_err('الحساب مش حساب طالب'); end if;
  d := cairo_today();
  select * into ro from roster where student_id=v.student_id and work_date=d;
  if ro.id is null then return j_err('مفيش شيفت ليك النهارده في الروستر'); end if;
  if ro.shift='off' then return j_err('النهارده راحة في الروستر'); end if;
  sh := ro.shift;
  select * into a from attendance where student_id=v.student_id and work_date=d and shift=sh;
  if a.check_in_at is not null then
    return j_err('سجلت حضور النهارده الساعة ' || to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'));
  end if;
  vv := _verify_assertion(p_token,'check_in',p_cred_id,p_client_data,p_auth_data);
  if not (vv->>'ok')::boolean then return vv; end if;
  select value into site from settings where key='site';
  select value into rules from settings where key='rules';
  if p_lat is null or p_lng is null then
    flags := flags || '"no_location"'::jsonb;
  else
    d_m := dist_m(p_lat,p_lng,(site->>'lat')::float8,(site->>'lng')::float8);
    if d_m > (site->>'radius')::float8 then flags := flags || '"outside_geofence"'::jsonb; end if;
    if p_acc > (rules->>'max_accuracy')::float8 then flags := flags || '"low_gps_accuracy"'::jsonb; end if;
  end if;
  select * into b from _shift_bounds(sh,d);
  late_min := greatest(0, floor(extract(epoch from (now()-b.starts))/60)::int);
  if late_min > (rules->>'grace_minutes')::int then flags := flags || '"late"'::jsonb; end if;
  st := case when flags <> '[]'::jsonb then 'flagged'
             when late_min > (rules->>'grace_minutes')::int then 'late' else 'present' end;
  insert into attendance(student_id,work_date,shift,check_in_at,in_lat,in_lng,in_acc,in_distance,status,flags,cred_id)
  values (v.student_id,d,sh,now(),p_lat,p_lng,p_acc,d_m,st,flags,p_cred_id)
  on conflict (student_id,work_date,shift) do update
    set check_in_at=now(), in_lat=excluded.in_lat, in_lng=excluded.in_lng, in_acc=excluded.in_acc,
        in_distance=excluded.in_distance, status=excluded.status, flags=excluded.flags, cred_id=excluded.cred_id;
  return j_ok(jsonb_build_object('status',st,'at',now(),'distance',round(coalesce(d_m,0)::numeric),
    'late_minutes',late_min,'flags',flags,'shift',sh,'starts',b.starts,'ends',b.ends));
end $f$;

create or replace function check_out(p_token text, p_cred_id text, p_client_data text, p_auth_data text,
  p_lat double precision, p_lng double precision, p_acc double precision)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare v users; vv jsonb; d date; a attendance; site jsonb; d_m double precision; flags jsonb:='[]'::jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role<>'student' or v.student_id is null then return j_err('الحساب مش حساب طالب'); end if;
  d := cairo_today();
  select * into a from attendance where student_id=v.student_id and work_date=d order by check_in_at desc limit 1;
  if a.id is null or a.check_in_at is null then return j_err('مسجلتش حضور النهارده'); end if;
  if a.check_out_at is not null then
    return j_err('سجلت انصراف الساعة ' || to_char(a.check_out_at at time zone 'Africa/Cairo','HH24:MI'));
  end if;
  vv := _verify_assertion(p_token,'check_out',p_cred_id,p_client_data,p_auth_data);
  if not (vv->>'ok')::boolean then return vv; end if;
  select value into site from settings where key='site';
  if p_lat is not null and p_lng is not null then
    d_m := dist_m(p_lat,p_lng,(site->>'lat')::float8,(site->>'lng')::float8);
    if d_m > (site->>'radius')::float8 then flags := flags || '"outside_geofence"'::jsonb; end if;
  end if;
  update attendance set check_out_at=now(), out_lat=p_lat, out_lng=p_lng, out_distance=d_m where id=a.id;
  update attendance set flags = attendance.flags || flags where id=a.id;
  return j_ok(jsonb_build_object('at',now(),'distance',round(coalesce(d_m,0)::numeric),'flags',flags));
end $f$;

create or replace function student_home(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; d date; s students; dep departments; ro roster; a attendance; b record;
  site jsonb; demo jsonb; up jsonb; hist jsonb; mon jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.student_id is null then return j_err('الحساب مش مربوط بطالب'); end if;
  select * into s from students where id=v.student_id;
  select * into dep from departments where id=s.department_id;
  d := cairo_today();
  select * into ro from roster where student_id=s.id and work_date=d;
  select * into a from attendance where student_id=s.id and work_date=d order by check_in_at desc limit 1;
  select value into site from settings where key='site';
  select value into demo from settings where key='demo';
  if ro.shift is not null then select * into b from _shift_bounds(ro.shift,d); end if;
  select coalesce(jsonb_agg(x order by x->>'date'),'[]'::jsonb) into up from (
    select jsonb_build_object('date',r.work_date,'shift',r.shift,'dow',to_char(r.work_date,'Dy')) x
    from roster r where r.student_id=s.id and r.work_date between d and d+13) q;
  select coalesce(jsonb_agg(x order by x->>'date' desc),'[]'::jsonb) into hist from (
    select jsonb_build_object('date',a2.work_date,'shift',a2.shift,'status',a2.status,
      'in',to_char(a2.check_in_at at time zone 'Africa/Cairo','HH24:MI'),
      'out',to_char(a2.check_out_at at time zone 'Africa/Cairo','HH24:MI'),
      'late',coalesce((select count(*) from jsonb_array_elements_text(a2.flags) f where f='late'),0)) x
    from attendance a2 where a2.student_id=s.id order by a2.work_date desc limit 20) q;
  select jsonb_build_object(
    'expected',count(*) filter (where r.shift<>'off'),
    'present',count(*) filter (where a3.status='present'),
    'late',count(*) filter (where a3.status='late'),
    'flagged',count(*) filter (where a3.status='flagged'),
    'absent',count(*) filter (where r.shift<>'off' and r.work_date<d and a3.check_in_at is null)
  ) into mon
  from roster r left join attendance a3 on a3.student_id=r.student_id and a3.work_date=r.work_date
  where r.student_id=s.id and date_trunc('month',r.work_date)=date_trunc('month',d);
  return j_ok(jsonb_build_object(
    'student',jsonb_build_object('id',s.id,'name',s.name,'code',s.code,'department',dep.name,'level',s.level),
    'today',jsonb_build_object('date',d,'shift',coalesce(ro.shift,'none'),
      'starts',b.starts,'ends',b.ends,
      'check_in_at',a.check_in_at,'check_out_at',a.check_out_at,'status',a.status,'flags',coalesce(a.flags,'[]'::jsonb),
      'in_distance',round(coalesce(a.in_distance,0)::numeric)),
    'enrolled',exists(select 1 from credentials where student_id=s.id),
    'site_name',site->>'name','demo',demo,'upcoming',up,'history',hist,'month',mon));
end $f$;

create or replace function head_dashboard(p_token text, p_date date, p_dept int) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; d date; rows jsonb; cnt jsonb; deps jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role not in ('head','admin') then return j_err('الحساب ده مش حساب رئيس تمريض'); end if;
  d := coalesce(p_date, cairo_today());
  if v.role='head' and v.department_id is not null then p_dept := v.department_id; end if;
  select coalesce(jsonb_agg(x order by x->>'name'),'[]'::jsonb) into rows from (
    select jsonb_build_object(
      'student_id',s.id,'name',s.name,'code',s.code,'department',dep.name,
      'shift',r.shift,'starts',b.starts,'ends',b.ends,
      'in',to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'),
      'out',to_char(a.check_out_at at time zone 'Africa/Cairo','HH24:MI'),
      'status',coalesce(a.status, case when r.shift='off' then 'off' else 'absent' end),
      'flags',coalesce(a.flags,'[]'::jsonb),
      'distance',round(coalesce(a.in_distance,0)::numeric),
      'minutes_late',case when a.check_in_at is null then null
        else greatest(0,floor(extract(epoch from (a.check_in_at-b.starts))/60)::int) end,
      'enrolled',exists(select 1 from credentials c where c.student_id=s.id),
      'in_now',(a.check_in_at is not null and a.check_out_at is null and now() < b.ends + interval '2 hours')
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
    'in_now',count(*) filter (where (x->>'in_now')::boolean)
  ) into cnt from jsonb_array_elements(rows) as e(x);
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by sort),'[]'::jsonb) into deps from departments;
  return j_ok(jsonb_build_object('date',d,'department',p_dept,'counts',cnt,'rows',rows,
    'departments',deps,'server_time',now(),'demo',(select value from settings where key='demo')));
end $f$;

create or replace function head_month(p_token text, p_from date, p_to date, p_dept int) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; summ jsonb; days jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role not in ('head','admin') then return j_err('الحساب ده مش حساب رئيس تمريض'); end if;
  if v.role='head' and v.department_id is not null then p_dept := v.department_id; end if;
  select coalesce(jsonb_agg(x order by x->>'name'),'[]'::jsonb) into summ from (
    select jsonb_build_object('name',s.name,'code',s.code,'department',dep.name,
      'expected',count(*) filter (where r.shift<>'off'),
      'present',count(*) filter (where a.status='present'),
      'late',count(*) filter (where a.status='late'),
      'flagged',count(*) filter (where a.status='flagged'),
      'absent',count(*) filter (where r.shift<>'off' and a.check_in_at is null and r.work_date<=cairo_today()),
      'hours',round(coalesce(sum(extract(epoch from (a.check_out_at-a.check_in_at))/3600),0)::numeric,1)
    ) x
    from students s
    left join departments dep on dep.id=s.department_id
    left join roster r on r.student_id=s.id and r.work_date between p_from and p_to
    left join attendance a on a.student_id=s.id and a.work_date=r.work_date and a.shift=r.shift
    where s.active and (p_dept is null or s.department_id=p_dept)
    group by s.id,s.name,s.code,dep.name
  ) q;
  select coalesce(jsonb_agg(x order by x->>'name', x->>'date'),'[]'::jsonb) into days from (
    select jsonb_build_object('name',s.name,'code',s.code,'department',dep.name,'date',r.work_date,
      'shift',r.shift,'status',coalesce(a.status,case when r.shift='off' then 'off' else 'absent' end),
      'in',to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'),
      'out',to_char(a.check_out_at at time zone 'Africa/Cairo','HH24:MI'),
      'distance',round(coalesce(a.in_distance,0)::numeric),
      'flags',coalesce(a.flags,'[]'::jsonb)) x
    from roster r join students s on s.id=r.student_id
    left join departments dep on dep.id=s.department_id
    left join attendance a on a.student_id=s.id and a.work_date=r.work_date and a.shift=r.shift
    where r.work_date between p_from and p_to and (p_dept is null or s.department_id=p_dept)
  ) q;
  return j_ok(jsonb_build_object('from',p_from,'to',p_to,'department',p_dept,'summary',summ,'days',days,
    'org',(select value->>'name' from settings where key='org'),
    'dept_name',(select name from departments where id=p_dept)));
end $f$;

-- ---------- admin ----------
create or replace function admin_data(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role<>'admin' then return j_err('الحساب ده مش حساب إدارة'); end if;
  return j_ok(jsonb_build_object(
    'students',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'code',s.code,
        'department_id',s.department_id,'department',d.name,'active',s.active,
        'username',(select username from users u where u.student_id=s.id limit 1),
        'enrolled',exists(select 1 from credentials c where c.student_id=s.id)) order by s.name),'[]'::jsonb)
      from students s left join departments d on d.id=s.department_id),
    'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'username',u.username,'name',u.name,
        'role',u.role,'department',(select name from departments where id=u.department_id)) order by u.role,u.username),'[]'::jsonb)
      from users u where u.role in ('head','admin')),
    'departments',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by sort),'[]'::jsonb) from departments),
    'settings',(select jsonb_object_agg(key,value) from settings),
    'demo',(select value from settings where key='demo')));
end $f$;

create or replace function admin_save_student(p_token text, p_id uuid, p_name text, p_code text,
  p_dept int, p_username text, p_password text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; sid uuid; uname text;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role<>'admin' then return j_err('الحساب ده مش حساب إدارة'); end if;
  if coalesce(trim(p_name),'')='' then return j_err('الاسم مطلوب'); end if;
  if p_id is null then
    insert into students(name,code,department_id) values (trim(p_name),nullif(trim(p_code),''),p_dept) returning id into sid;
    uname := coalesce(nullif(trim(p_username),''), 'st'||substr(sid::text,1,6));
    insert into users(username,pw,role,name,student_id,department_id)
      values (lower(uname), extensions.crypt(coalesce(nullif(p_password,''),'demo1234'),extensions.gen_salt('bf')),'student',trim(p_name),sid,p_dept);
  else
    sid := p_id;
    update students set name=trim(p_name), code=nullif(trim(p_code),''), department_id=p_dept where id=sid;
    update users set name=trim(p_name), department_id=p_dept where student_id=sid;
    if coalesce(p_password,'')<>'' then
      update users set pw=extensions.crypt(p_password,extensions.gen_salt('bf')) where student_id=sid;
    end if;
  end if;
  return j_ok(jsonb_build_object('student_id',sid));
end $f$;

create or replace function admin_delete_student(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  delete from students where id=p_id;
  return j_ok('{}'::jsonb);
end $f$;

create or replace function admin_save_staff(p_token text, p_id uuid, p_username text, p_name text,
  p_role text, p_dept int, p_password text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  if p_role not in ('head','admin') then return j_err('الدور غير صحيح'); end if;
  if p_id is null then
    insert into users(username,pw,role,name,department_id)
      values (lower(trim(p_username)), extensions.crypt(coalesce(nullif(p_password,''),'demo1234'),extensions.gen_salt('bf')),p_role,trim(p_name),p_dept);
  else
    update users set username=lower(trim(p_username)), name=trim(p_name), role=p_role, department_id=p_dept where id=p_id;
    if coalesce(p_password,'')<>'' then
      update users set pw=extensions.crypt(p_password,extensions.gen_salt('bf')) where id=p_id;
    end if;
  end if;
  return j_ok('{}'::jsonb);
end $f$;

create or replace function admin_save_settings(p_token text, p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  if p_key not in ('org','site','shifts','rules','demo') then return j_err('مفتاح غير معروف'); end if;
  insert into settings(key,value) values (p_key,p_value) on conflict (key) do update set value=excluded.value;
  return j_ok(jsonb_build_object('key',p_key,'value',p_value));
end $f$;

create or replace function admin_import_roster(p_token text, p_rows jsonb, p_dept int) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users; it jsonb; sid uuid; n int:=0; nm text; dt date; sh text;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  for it in select * from jsonb_array_elements(p_rows) loop
    nm := trim(it->>'name');
    if coalesce(nm,'')='' then continue; end if;
    dt := (it->>'date')::date;
    sh := case when it->>'shift' in ('long','night','off') then it->>'shift' else 'long' end;
    select id into sid from students where lower(trim(name))=lower(nm) limit 1;
    if sid is null then
      insert into students(name,code,department_id) values (nm,nullif(it->>'code',''),p_dept) returning id into sid;
    elsif p_dept is not null then
      update students set department_id=p_dept where id=sid and department_id is null;
    end if;
    insert into roster(student_id,work_date,shift,department_id) values (sid,dt,sh,p_dept)
    on conflict (student_id,work_date) do update set shift=excluded.shift, department_id=excluded.department_id;
    n := n+1;
  end loop;
  return j_ok(jsonb_build_object('rows',n));
end $f$;

create or replace function admin_set_attendance(p_token text, p_student uuid, p_date date, p_shift text,
  p_status text, p_note text) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null or v.role not in ('head','admin') then return j_err('مش مسموح'); end if;
  insert into attendance(student_id,work_date,shift,status,flags,source,check_in_at)
  values (p_student,p_date,p_shift,p_status,jsonb_build_array(coalesce(p_note,'تعديل يدوي')),'manual',now())
  on conflict (student_id,work_date,shift) do update
    set status=excluded.status, source='manual', flags=excluded.flags;
  return j_ok('{}'::jsonb);
end $f$;

-- ---------- demo seed ----------
create or replace function seed_demo(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; d0 date; m0 date; names text[]; nm text; i int:=0; sid uuid; dep int;
  deps text[]:=array['العناية المركزة','الاستقبال والطوارئ','الباطنة','الجراحة'];
  unames text[]:=array['ahmed','sara','mostafa','nour','mahmoud','hoda','karim','menna','omar','aya','youssef','dina','hassan','salma','tarek','mai','ramy','esraa'];
  day date; h int;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  delete from attendance where true; delete from roster where true; delete from credentials where true; delete from sessions where user_id<>v.id;
  delete from users where (role='student' or (role='head' and username<>'head')) and true; delete from students where true;
  delete from departments where name <> all(deps) and true;
  insert into departments(name,sort) select x.n, x.o from unnest(deps) with ordinality x(n,o) on conflict (name) do nothing;
  -- staff
  insert into users(username,pw,role,name,department_id) values
    ('head',extensions.crypt('demo1234',extensions.gen_salt('bf')),'head','أ. هدى عبد الرحمن',(select id from departments where name='العناية المركزة')),
    ('admin',extensions.crypt('demo1234',extensions.gen_salt('bf')),'admin','إدارة التمريض',null)
  on conflict (username) do update set pw=excluded.pw, name=excluded.name;
  -- students
  names := array['أحمد سامي','سارة عبد الله','مصطفى كامل','نور الهدى فتحي','محمود عزت','هدى رمضان','كريم الشاذلي','منة الله سيد','عمر فاروق','آية مصطفى','يوسف حمدي','دينا عادل','حسن صلاح','سلمى منير','طارق عبد العزيز','مي إبراهيم','رامي شوقي','إسراء جمال'];
  for i in 1..array_length(names,1) loop
    dep := (select id from departments order by sort offset ((i-1)%4) limit 1);
    insert into students(name,code,department_id) values (names[i], 'N-'||lpad(i::text,3,'0'), dep) returning id into sid;
    insert into users(username,pw,role,name,student_id,department_id)
      values (unames[i], extensions.crypt('demo1234',extensions.gen_salt('bf')),'student',names[i],sid,dep);
  end loop;
  -- roster for current month + next
  m0 := date_trunc('month',cairo_today())::date;
  for day in select generate_series(m0, (m0 + interval '2 month')::date - 1, interval '1 day')::date loop
    if extract(dow from day)=5 then continue; end if;
    for sid in select id from students loop
      h := abs(hashtext(sid::text || day::text)) % 10;
      if h < 8 then
        insert into roster(student_id,work_date,shift,department_id)
        select sid, day, case when h%3=0 then 'night' else 'long' end, s.department_id from students s where s.id=sid
        on conflict (student_id,work_date) do nothing;
      end if;
    end loop;
  end loop;
  -- today's demo attendance
  for sid in select r.student_id from roster r where r.work_date=cairo_today() and r.shift='long' order by r.student_id limit 5 loop
    i := i+1;
    insert into attendance(student_id,work_date,shift,check_in_at,in_distance,status,flags,source,cred_id)
    select sid, cairo_today(), 'long',
      case when i%5=0 then now() - interval '50 minutes' else now() - interval '25 minutes' end,
      42, case when i%5=0 then 'late' when i%7=0 then 'flagged' else 'present' end,
      case when i%7=0 then '["outside_geofence"]'::jsonb else '[]'::jsonb end, 'webauthn','demo-cred'
    on conflict (student_id,work_date,shift) do nothing;
  end loop;
  insert into settings(key,value) values ('demo','{"on":true}') on conflict (key) do update set value=excluded.value;
  return j_ok(jsonb_build_object('students',(select count(*) from students),'roster',(select count(*) from roster)));
end $f$;

grant execute on all functions in schema public to anon, authenticated;
