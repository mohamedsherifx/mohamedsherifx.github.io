-- 04: server-side WebAuthn verification via Edge Function
alter table credentials add column if not exists public_key text;
alter table credentials add column if not exists counter bigint default 0;
alter table credentials add column if not exists transports text;

-- called only by the edge function (service_role): store a verified registration
create or replace function svc_save_credential(p_student uuid, p_cred_id text, p_public_key text,
  p_counter bigint, p_label text, p_transports text) returns jsonb
language plpgsql security definer set search_path=public as $f$
begin
  if p_student is null or coalesce(p_cred_id,'')='' or coalesce(p_public_key,'')='' then
    return j_err('بيانات الجهاز ناقصة');
  end if;
  if exists(select 1 from credentials where cred_id=p_cred_id and student_id<>p_student) then
    return j_err('الجهاز ده متسجل لطالب تاني');
  end if;
  delete from credentials where student_id=p_student and cred_id<>p_cred_id;
  insert into credentials(student_id,cred_id,public_key,counter,label,transports)
  values (p_student,p_cred_id,p_public_key,p_counter,p_label,p_transports)
  on conflict (cred_id) do update set public_key=excluded.public_key, counter=excluded.counter,
    label=excluded.label, transports=excluded.transports;
  return j_ok(jsonb_build_object('cred_id',p_cred_id));
end $f$;

create or replace function svc_touch_credential(p_cred_id text, p_counter bigint) returns jsonb
language plpgsql security definer set search_path=public as $f$
begin
  update credentials set counter=greatest(counter,coalesce(p_counter,0)), last_used_at=now() where cred_id=p_cred_id;
  return j_ok('{}'::jsonb);
end $f$;

-- attendance write path, only after the edge function verified the signature
create or replace function svc_record_attendance(p_student uuid, p_kind text, p_cred_id text,
  p_lat double precision, p_lng double precision, p_acc double precision) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare d date; ro roster; sh text; b record; site jsonb; rules jsonb; d_m double precision;
  late_min int:=0; flags jsonb:='[]'::jsonb; st text:='present'; a attendance; s students;
begin
  select * into s from students where id=p_student and active;
  if s.id is null then return j_err('الطالب مش موجود'); end if;
  if not exists(select 1 from credentials where cred_id=p_cred_id and student_id=p_student) then
    return j_err('الجهاز ده مش متسجل للطالب');
  end if;
  d := cairo_today();
  select value into site from settings where key='site';
  select value into rules from settings where key='rules';

  if p_kind = 'check_out' then
    select * into a from attendance where student_id=p_student and work_date=d order by check_in_at desc limit 1;
    if a.id is null or a.check_in_at is null then return j_err('مسجلتش حضور النهارده'); end if;
    if a.check_out_at is not null then
      return j_err('سجلت انصراف الساعة ' || to_char(a.check_out_at at time zone 'Africa/Cairo','HH24:MI'));
    end if;
    if p_lat is not null and p_lng is not null then
      d_m := dist_m(p_lat,p_lng,(site->>'lat')::float8,(site->>'lng')::float8);
      if d_m > (site->>'radius')::float8 then flags := flags || '"outside_geofence"'::jsonb; end if;
    end if;
    update attendance set check_out_at=now(), out_lat=p_lat, out_lng=p_lng, out_distance=d_m where id=a.id;
    update attendance set flags = attendance.flags || flags where id=a.id;
    return j_ok(jsonb_build_object('at',now(),'distance',round(coalesce(d_m,0)::numeric),'flags',flags));
  end if;

  select * into ro from roster where student_id=p_student and work_date=d;
  if ro.id is null then return j_err('مفيش شيفت ليك النهارده في الروستر'); end if;
  if ro.shift='off' then return j_err('النهارده راحة في الروستر'); end if;
  sh := ro.shift;
  select * into a from attendance where student_id=p_student and work_date=d and shift=sh;
  if a.check_in_at is not null then
    return j_err('سجلت حضور النهارده الساعة ' || to_char(a.check_in_at at time zone 'Africa/Cairo','HH24:MI'));
  end if;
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
  st := case when (flags - 'late') <> '[]'::jsonb then 'flagged'
             when late_min > (rules->>'grace_minutes')::int then 'late' else 'present' end;
  insert into attendance(student_id,work_date,shift,check_in_at,in_lat,in_lng,in_acc,in_distance,status,flags,source,cred_id)
  values (p_student,d,sh,now(),p_lat,p_lng,p_acc,d_m,st,flags,'webauthn',p_cred_id)
  on conflict (student_id,work_date,shift) do update
    set check_in_at=now(), in_lat=excluded.in_lat, in_lng=excluded.in_lng, in_acc=excluded.in_acc,
        in_distance=excluded.in_distance, status=excluded.status, flags=excluded.flags,
        source='webauthn', cred_id=excluded.cred_id;
  return j_ok(jsonb_build_object('status',st,'at',now(),'distance',round(coalesce(d_m,0)::numeric),
    'late_minutes',late_min,'flags',flags,'shift',sh,'starts',b.starts,'ends',b.ends));
end $f$;

-- the old unverified write paths are closed: only the edge function (service_role) may write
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
