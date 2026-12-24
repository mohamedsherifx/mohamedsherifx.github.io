-- 09: lock the enrolled device to the student, admin-only reset with an audit trail
-- and a longer challenge so a slow student can finish enrolling.

create table if not exists audit_log(
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid,
  actor_name text,
  actor_role text,
  action text not null,
  student_id uuid,
  student_name text,
  detail jsonb default '{}'::jsonb
);
create index if not exists audit_log_at_idx on audit_log(at desc);
alter table audit_log enable row level security;

-- challenge valid 10 minutes (was 3) so a slow fingerprint step still completes
create or replace function wa_challenge(p_token text, p_kind text) returns jsonb
language plpgsql security definer set search_path=public, extensions as $f$
declare v users; c text;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  delete from challenges where user_id=v.id and kind=p_kind;
  c := translate(encode(extensions.gen_random_bytes(32),'base64'),'+/=','-_');
  insert into challenges(user_id,kind,challenge,expires_at)
    values (v.id,p_kind,c, now() + interval '10 minutes');
  return j_ok(jsonb_build_object('challenge',c,'rp_id','mohamedsherifx.github.io',
    'cred_ids',(select coalesce(jsonb_agg(cred_id),'[]'::jsonb) from credentials where student_id=v.student_id)));
end $f$;

-- the student can no longer remove his own device
create or replace function wa_forget(p_token text) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  return j_err('حذف البصمة من إدارة التمريض فقط');
end $f$;
revoke execute on function wa_forget(text) from anon, authenticated, public;

-- one device per student: registration is refused once a device exists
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
  if exists(select 1 from credentials where student_id=p_student and cred_id<>p_cred_id) then
    return j_err('الطالب عنده بصمة مسجلة بالفعل. تغييرها من إدارة التمريض فقط');
  end if;
  insert into credentials(student_id,cred_id,public_key,counter,label,transports)
  values (p_student,p_cred_id,p_public_key,p_counter,p_label,p_transports)
  on conflict (cred_id) do update set public_key=excluded.public_key, counter=excluded.counter,
    label=excluded.label, transports=excluded.transports;
  return j_ok(jsonb_build_object('cred_id',p_cred_id));
end $f$;
revoke execute on function svc_save_credential(uuid,text,text,bigint,text,text) from anon, authenticated, public;
grant execute on function svc_save_credential(uuid,text,text,bigint,text,text) to service_role;

-- head nurse / admin: reset a student's device, with a log line
create or replace function admin_reset_credential(p_token text, p_student uuid) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users; nm text; n int;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role not in ('head','admin') then return j_err('مش مسموح'); end if;
  select name into nm from students where id=p_student;
  if nm is null then return j_err('الطالب مش موجود'); end if;
  delete from credentials where student_id=p_student;
  get diagnostics n = row_count;
  if n = 0 then return j_err('مفيش بصمة مسجلة للطالب ده'); end if;
  insert into audit_log(actor_id,actor_name,actor_role,action,student_id,student_name)
    values (v.id, coalesce(v.name,v.username), v.role, 'credential_reset', p_student, nm);
  return j_ok(jsonb_build_object('student',nm,'at',now()));
end $f$;
grant execute on function admin_reset_credential(text,uuid) to anon, authenticated;

create or replace function admin_audit(p_token text, p_limit int) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null then return j_err('الجلسة انتهت'); end if;
  if v.role not in ('head','admin') then return j_err('مش مسموح'); end if;
  return j_ok(jsonb_build_object('rows',(
    select coalesce(jsonb_agg(jsonb_build_object('at',a.at,'actor',a.actor_name,'role',a.actor_role,
      'action',a.action,'student',a.student_name) order by a.at desc),'[]'::jsonb)
    from (select * from audit_log order by at desc limit coalesce(p_limit,30)) a)));
end $f$;
grant execute on function admin_audit(text,int) to anon, authenticated;

-- admin_data: show when the device was enrolled and who last reset it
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
        'enrolled',exists(select 1 from credentials c where c.student_id=s.id),
        'enrolled_at',(select c.created_at from credentials c where c.student_id=s.id limit 1),
        'last_reset_at',(select a.at from audit_log a where a.student_id=s.id and a.action='credential_reset' order by a.at desc limit 1),
        'last_reset_by',(select a.actor_name from audit_log a where a.student_id=s.id and a.action='credential_reset' order by a.at desc limit 1)
      ) order by s.name),'[]'::jsonb)
      from students s left join departments d on d.id=s.department_id),
    'staff',(select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'username',u.username,'name',u.name,
        'role',u.role,'department',(select name from departments where id=u.department_id)) order by u.role,u.username),'[]'::jsonb)
      from users u where u.role in ('head','admin')),
    'departments',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) order by sort),'[]'::jsonb) from departments),
    'settings',(select jsonb_object_agg(key,value) from settings),
    'audit',(select coalesce(jsonb_agg(jsonb_build_object('at',a.at,'actor',a.actor_name,'role',a.actor_role,
        'action',a.action,'student',a.student_name) order by a.at desc),'[]'::jsonb)
      from (select * from audit_log order by at desc limit 30) a),
    'demo',(select value from settings where key='demo')));
end $f$;
