-- 05: shift window — a check-in belongs to the shift running now (night shifts cross midnight)
create or replace function _current_shift(p_student uuid, p_at timestamptz default now())
returns table(work_date date, shift text, starts timestamptz, ends timestamptz)
language sql stable security definer set search_path=public as $f$
  select r.work_date, r.shift, b.starts, b.ends
  from (values (cairo_today()), (cairo_today() - 1)) v(d)
  join roster r on r.student_id = p_student and r.work_date = v.d and r.shift <> 'off'
  join lateral _shift_bounds(r.shift, r.work_date) b on true
  where p_at between b.starts - interval '120 minutes' and b.ends
  order by b.starts desc
  limit 1
$f$;

create or replace function _next_shift(p_student uuid, p_at timestamptz default now())
returns table(work_date date, shift text, starts timestamptz, ends timestamptz)
language sql stable security definer set search_path=public as $f$
  select r.work_date, r.shift, b.starts, b.ends
  from roster r
  join lateral _shift_bounds(r.shift, r.work_date) b on true
  where r.student_id = p_student and r.shift <> 'off' and b.starts > p_at
  order by b.starts asc
  limit 1
$f$;

create or replace function svc_record_attendance(p_student uuid, p_kind text, p_cred_id text,
  p_lat double precision, p_lng double precision, p_acc double precision) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare site jsonb; rules jsonb; d_m double precision; late_min int:=0; flags jsonb:='[]'::jsonb;
  st text:='present'; a attendance; s students; cur record; nxt record;
begin
  select * into s from students where id=p_student and active;
  if s.id is null then return j_err('الطالب مش موجود'); end if;
  if not exists(select 1 from credentials where cred_id=p_cred_id and student_id=p_student) then
    return j_err('الجهاز ده مش متسجل للطالب');
  end if;
  select value into site from settings where key='site';
  select value into rules from settings where key='rules';

  if p_kind = 'check_out' then
    select * into a from attendance where student_id=p_student and check_out_at is null and check_in_at is not null
      order by check_in_at desc limit 1;
    if a.id is null then return j_err('مسجلتش حضور النهارده'); end if;
    if p_lat is not null and p_lng is not null then
      d_m := dist_m(p_lat,p_lng,(site->>'lat')::float8,(site->>'lng')::float8);
      if d_m > (site->>'radius')::float8 then flags := flags || '"outside_geofence"'::jsonb; end if;
    end if;
    update attendance set check_out_at=now(), out_lat=p_lat, out_lng=p_lng, out_distance=d_m where id=a.id;
    update attendance set flags = attendance.flags || flags where id=a.id;
    return j_ok(jsonb_build_object('at',now(),'distance',round(coalesce(d_m,0)::numeric),'flags',flags));
  end if;

  select * into cur from _current_shift(p_student, now());
  if cur.work_date is null then
    select * into nxt from _next_shift(p_student, now());
    if nxt.work_date is null then
      return j_err('مفيش شيفت ليك دلوقتي ولا جاي في الروستر');
    end if;
    return j_err('مفيش شيفت جاري دلوقتي. شيفتك الجاي ' ||
      to_char(nxt.starts at time zone 'Africa/Cairo','DD/MM HH24:MI'));
  end if;

  select * into a from attendance where student_id=p_student and work_date=cur.work_date and shift=cur.shift;
  if a.check_in_at is not null then
    return j_err('سجلت حضور الشيفت ده الساعة ' || to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'));
  end if;

  if p_lat is null or p_lng is null then
    flags := flags || '"no_location"'::jsonb;
  else
    d_m := dist_m(p_lat,p_lng,(site->>'lat')::float8,(site->>'lng')::float8);
    if d_m > (site->>'radius')::float8 then flags := flags || '"outside_geofence"'::jsonb; end if;
    if p_acc > (rules->>'max_accuracy')::float8 then flags := flags || '"low_gps_accuracy"'::jsonb; end if;
  end if;
  late_min := greatest(0, floor(extract(epoch from (now()-cur.starts))/60)::int);
  if late_min > (rules->>'grace_minutes')::int then flags := flags || '"late"'::jsonb; end if;
  st := case when (flags - 'late') <> '[]'::jsonb then 'flagged'
             when late_min > (rules->>'grace_minutes')::int then 'late' else 'present' end;
  insert into attendance(student_id,work_date,shift,check_in_at,in_lat,in_lng,in_acc,in_distance,status,flags,source,cred_id)
  values (p_student,cur.work_date,cur.shift,now(),p_lat,p_lng,p_acc,d_m,st,flags,'webauthn',p_cred_id)
  on conflict (student_id,work_date,shift) do update
    set check_in_at=now(), in_lat=excluded.in_lat, in_lng=excluded.in_lng, in_acc=excluded.in_acc,
        in_distance=excluded.in_distance, status=excluded.status, flags=excluded.flags,
        source='webauthn', cred_id=excluded.cred_id;
  return j_ok(jsonb_build_object('status',st,'at',now(),'distance',round(coalesce(d_m,0)::numeric),
    'late_minutes',late_min,'flags',flags,'shift',cur.shift,'date',cur.work_date,
    'starts',cur.starts,'ends',cur.ends));
end $f$;

create or replace function student_home(p_token text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; d date; s students; dep departments; cur record; nxt record; a attendance;
  site jsonb; demo jsonb; up jsonb; hist jsonb; mon jsonb; t jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.student_id is null then return j_err('الحساب مش مربوط بطالب'); end if;
  select * into s from students where id=v.student_id;
  select * into dep from departments where id=s.department_id;
  d := cairo_today();
  select value into site from settings where key='site';
  select value into demo from settings where key='demo';
  select * into cur from _current_shift(s.id, now());
  select * into nxt from _next_shift(s.id, now());

  if cur.work_date is not null then
    select * into a from attendance where student_id=s.id and work_date=cur.work_date and shift=cur.shift;
    t := jsonb_build_object('date',cur.work_date,'shift',cur.shift,'starts',cur.starts,'ends',cur.ends,
      'active',true,
      'check_in_at',a.check_in_at,'check_out_at',a.check_out_at,'status',a.status,
      'flags',coalesce(a.flags,'[]'::jsonb),'in_distance',round(coalesce(a.in_distance,0)::numeric));
  elsif nxt.work_date is not null then
    t := jsonb_build_object('date',nxt.work_date,'shift',nxt.shift,'starts',nxt.starts,'ends',nxt.ends,
      'active',false,'check_in_at',null,'check_out_at',null,'status',null,'flags','[]'::jsonb,'in_distance',0);
  else
    t := jsonb_build_object('date',d,'shift','none','active',false,'check_in_at',null,'check_out_at',null,
      'status',null,'flags','[]'::jsonb,'in_distance',0);
  end if;

  select coalesce(jsonb_agg(x order by x->>'date'),'[]'::jsonb) into up from (
    select jsonb_build_object('date',r.work_date,'shift',r.shift) x
    from roster r where r.student_id=s.id and r.work_date between d and d+13) q;
  select coalesce(jsonb_agg(x order by x->>'date' desc),'[]'::jsonb) into hist from (
    select jsonb_build_object('date',a2.work_date,'shift',a2.shift,'status',a2.status,
      'in',to_char(a2.check_in_at at time zone 'Africa/Cairo','HH24:MI'),
      'out',to_char(a2.check_out_at at time zone 'Africa/Cairo','HH24:MI')) x
    from attendance a2 where a2.student_id=s.id order by a2.work_date desc limit 20) q;
  select jsonb_build_object(
    'expected',count(*) filter (where r.shift<>'off'),
    'present',count(*) filter (where a3.status='present'),
    'late',count(*) filter (where a3.status='late'),
    'flagged',count(*) filter (where a3.status='flagged'),
    'absent',count(*) filter (where r.shift<>'off' and r.work_date<d and a3.check_in_at is null)
  ) into mon
  from roster r left join attendance a3 on a3.student_id=r.student_id and a3.work_date=r.work_date and a3.shift=r.shift
  where r.student_id=s.id and date_trunc('month',r.work_date)=date_trunc('month',d);

  return j_ok(jsonb_build_object(
    'student',jsonb_build_object('id',s.id,'name',s.name,'code',s.code,'department',dep.name,'level',s.level),
    'today',t,
    'enrolled',exists(select 1 from credentials where student_id=s.id),
    'site_name',site->>'name','demo',demo,'upcoming',up,'history',hist,'month',mon));
end $f$;

grant execute on function student_home(text) to anon, authenticated;
