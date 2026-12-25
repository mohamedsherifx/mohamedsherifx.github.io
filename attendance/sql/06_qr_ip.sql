-- 06: rotating check-in QR + optional IP allowlist
insert into settings(key,value) values
  ('qr_secret', jsonb_build_object('k', encode(extensions.gen_random_bytes(32),'hex'))),
  ('qr', '{"mode":"required"}'),
  ('ip', '{"mode":"off","ranges":[]}')
on conflict (key) do nothing;

create table if not exists qr_uses(
  student_id uuid not null references students(id) on delete cascade,
  win bigint not null,
  dept int,
  shift text,
  used_at timestamptz default now(),
  primary key (student_id, win, dept)
);
alter table qr_uses enable row level security;
revoke all on table qr_uses from anon, authenticated;

create or replace function _qr_sig(p_dept int, p_shift text, p_win bigint) returns text
language sql stable security definer set search_path=public, extensions as $f$
  select substr(encode(extensions.hmac(convert_to(coalesce(p_dept::text,'')||'|'||coalesce(p_shift,'')||'|'||p_win::text,'UTF8'),
    convert_to((select value->>'k' from settings where key='qr_secret'),'UTF8'), 'sha256'),'hex'),1,20)
$f$;

create or replace function _qr_now() returns bigint language sql stable as $f$
  select floor(extract(epoch from now())/60)::bigint
$f$;

-- head nurse / station screen asks for the current code
create or replace function qr_current(p_token text, p_dept int) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; d int; sh text; w bigint; sec int; demo jsonb;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role not in ('head','admin') then return j_err('الكود بيتعرض من حساب رئيس التمريض'); end if;
  d := coalesce(p_dept, v.department_id, (select id from departments order by sort limit 1));
  select max(x.shift) into sh from (
    select distinct r.shift from roster r
    join lateral _shift_bounds(r.shift,r.work_date,d) b on true
    where r.shift<>'off' and now() between b.starts and b.ends) x;
  sh := coalesce(sh,'long');
  w := _qr_now();
  sec := 60 - (extract(epoch from now())::int % 60);
  return j_ok(jsonb_build_object('dept',d,
    'dept_name',(select name from departments where id=d),
    'shift',sh,'window',w,'code','ATT1.'||d||'.'||sh||'.'||w||'.'||_qr_sig(d,sh,w),
    'seconds_left',sec));
end $f$;

-- called by the edge function only: is this code real, current, and unused?
create or replace function svc_check_qr(p_student uuid, p_code text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare parts text[]; d int; sh text; w bigint; sig text; s students; cur record; wnow bigint; secs int; a attendance;
begin
  if coalesce(p_code,'') = '' then return j_err('لازم تمسح كود الشيفت اللي على شاشة القسم'); end if;
  parts := string_to_array(trim(p_code), '.');
  if array_length(parts,1) <> 5 or parts[1] <> 'ATT1' then return j_err('الكود ده مش كود حضور'); end if;
  begin
    d := parts[2]::int; sh := parts[3]; w := parts[4]::bigint; sig := parts[5];
  exception when others then return j_err('الكود مش مقروء'); end;
  wnow := _qr_now();
  secs := extract(epoch from now())::int % 60;
  if w <> wnow and not (w = wnow-1 and secs < 20) then
    return j_err('الكود انتهت صلاحيته، امسح الكود اللي على الشاشة دلوقتي');
  end if;
  if sig <> _qr_sig(d, sh, w) then return j_err('الكود مش صحيح'); end if;
  select * into s from students where id=p_student;
  if s.department_id is distinct from d then return j_err('الكود ده لقسم تاني'); end if;
  select * into cur from _current_shift(p_student, now());
  if cur.work_date is null then return j_err('مفيش شيفت جاري دلوقتي'); end if;
  if cur.shift <> sh then return j_err('الكود ده لشيفت تاني (' || sh || ')'); end if;
  if exists(select 1 from qr_uses where student_id=p_student and win=w and dept=d) then
    -- he already used this code: say where he actually stands, not "code already used"
    select * into cur from _current_shift(p_student, now());
    if cur.work_date is not null then
      select * into a from attendance where student_id=p_student and work_date=cur.work_date and shift=cur.shift;
      if a.check_in_at is not null then
        return j_err('سجلت حضور الشيفت ده الساعة ' || to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'));
      end if;
    end if;
    return j_err('الكود ده اتستخدم قبل كده');
  end if;
  insert into qr_uses(student_id,win,dept,shift) values (p_student,w,d,sh);
  return j_ok(jsonb_build_object('window',w,'dept',d,'shift',sh));
end $f$;

-- caller IP allowlist (flag, never block)
create or replace function svc_record_attendance(p_student uuid, p_kind text, p_cred_id text,
  p_lat double precision, p_lng double precision, p_acc double precision, p_ip text default null)
returns jsonb language plpgsql security definer set search_path=public, extensions as $f$
declare site jsonb; rules jsonb; ipc jsonb; d_m double precision; late_min int:=0; flags jsonb:='[]'::jsonb;
  st text:='present'; a attendance; s students; cur record; nxt record; ipok boolean:=true;
begin
  select * into s from students where id=p_student and active;
  if s.id is null then return j_err('الطالب مش موجود'); end if;
  if not exists(select 1 from credentials where cred_id=p_cred_id and student_id=p_student) then
    return j_err('الجهاز ده مش متسجل للطالب');
  end if;
  select value into site from settings where key='site';
  select value into rules from settings where key='rules';
  select value into ipc from settings where key='ip';

  if p_ip is not null then
    update settings set value = jsonb_set(value,'{last_ip}',to_jsonb(p_ip)) where key='ip';
    if coalesce(ipc->>'mode','off') = 'on' and jsonb_array_length(coalesce(ipc->'ranges','[]'::jsonb)) > 0 then
      begin
        select exists(select 1 from jsonb_array_elements_text(ipc->'ranges') r
          where p_ip::inet <<= r::cidr) into ipok;
      exception when others then ipok := true; end;
    end if;
  end if;

  if p_kind = 'check_out' then
    select * into a from attendance where student_id=p_student and check_out_at is null and check_in_at is not null
      order by check_in_at desc limit 1;
    if a.id is null then return j_err('مسجلتش حضور النهارده'); end if;
    if p_lat is not null and p_lng is not null then
      d_m := dist_m(p_lat,p_lng,(site->>'lat')::float8,(site->>'lng')::float8);
      if d_m > (site->>'radius')::float8 then flags := flags || '"outside_geofence"'::jsonb; end if;
    end if;
    if not ipok then flags := flags || '"outside_ip"'::jsonb; end if;
    update attendance set check_out_at=now(), out_lat=p_lat, out_lng=p_lng, out_distance=d_m where id=a.id;
    update attendance set flags = attendance.flags || flags where id=a.id;
    return j_ok(jsonb_build_object('at',now(),'distance',round(coalesce(d_m,0)::numeric),'flags',flags));
  end if;

  select * into cur from _current_shift(p_student, now());
  if cur.work_date is null then
    select * into nxt from _next_shift(p_student, now());
    if nxt.work_date is null then return j_err('مفيش شيفت ليك دلوقتي ولا جاي في الروستر'); end if;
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
  if not ipok then flags := flags || '"outside_ip"'::jsonb; end if;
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

revoke execute on function svc_check_qr(uuid,text) from anon, authenticated, public;
grant execute on function svc_check_qr(uuid,text) to service_role;
revoke execute on function svc_record_attendance(uuid,text,text,double precision,double precision,double precision,text) from anon, authenticated, public;
grant execute on function svc_record_attendance(uuid,text,text,double precision,double precision,double precision,text) to service_role;
grant execute on function qr_current(text,int) to anon, authenticated;
grant execute on function _qr_sig(int,text,bigint) to anon, authenticated;
grant execute on function _qr_now() to anon, authenticated;
