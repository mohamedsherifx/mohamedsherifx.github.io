-- 07: network allowlist settings + keep the QR secret out of the admin payload
create or replace function admin_save_settings(p_token text, p_key text, p_value jsonb) returns jsonb
language plpgsql security definer set search_path=public as $f$
declare v users;
begin
  v := auth_user(p_token);
  if v.id is null or v.role<>'admin' then return j_err('مش مسموح'); end if;
  if p_key not in ('org','site','shifts','rules','demo','ip','qr') then return j_err('مفتاح غير معروف'); end if;
  insert into settings(key,value) values (p_key,p_value) on conflict (key) do update set value=excluded.value;
  return j_ok(jsonb_build_object('key',p_key,'value',p_value));
end $f$;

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
    'settings',(select jsonb_object_agg(key,value) from settings where key <> 'qr_secret'),
    'demo',(select value from settings where key='demo')));
end $f$;
grant execute on function admin_save_settings(text,text,jsonb) to anon, authenticated;
grant execute on function admin_data(text) to anon, authenticated;
