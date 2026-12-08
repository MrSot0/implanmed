-- Roles ------------------------------------------------------------------
create type public.app_role as enum ('admin', 'soporte', 'usuario');
create type public.order_status as enum ('recibido', 'cotizado', 'aprobado', 'programado', 'entregado', 'cancelado');

-- Funciones auxiliares fuera del esquema expuesto por la API
create schema if not exists private;
grant usage on schema private to authenticated, anon;

-- Perfiles ---------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  nombre text not null default '',
  doc text not null default '',
  telefono text not null default '',
  perfil text not null default 'Paciente o familiar'
    check (perfil in ('Médico / Cirujano', 'Institución de salud', 'Paciente o familiar')),
  institucion text,
  ciudad text,
  role public.app_role not null default 'usuario',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

create or replace function private.role_of(uid uuid)
returns public.app_role
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = uid $$;

create or replace function private.has_role(variadic roles public.app_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.role_of((select auth.uid())) = any (roles), false) $$;

revoke all on function private.role_of(uuid) from public;
revoke all on function private.has_role(public.app_role[]) from public;
grant execute on function private.has_role(public.app_role[]) to authenticated, anon;

-- Perfil automático al registrarse. El rol nunca viene de los metadatos del cliente.
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, nombre, doc, telefono, perfil, institucion, ciudad)
  values (
    new.id,
    new.email,
    coalesce(m->>'nombre', ''),
    coalesce(m->>'doc', ''),
    coalesce(m->>'telefono', ''),
    case when m->>'perfil' in ('Médico / Cirujano', 'Institución de salud', 'Paciente o familiar')
         then m->>'perfil' else 'Paciente o familiar' end,
    nullif(m->>'institucion', ''),
    nullif(m->>'ciudad', '')
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Mantener el correo sincronizado si el usuario lo cambia en Auth
create or replace function private.handle_user_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email();

create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at = now(); return new; end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

alter table public.profiles enable row level security;

create policy "perfil: leer el propio o ser soporte/admin"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.has_role('admin', 'soporte')));

create policy "perfil: editar el propio"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "perfil: admin edita cualquiera"
  on public.profiles for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));

-- Nadie cambia rol ni correo con un UPDATE directo: solo columnas de datos personales.
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (nombre, doc, telefono, perfil, institucion, ciudad) on public.profiles to authenticated;

-- Cambio de rol: solo administradores, y sin quitarse el rol a sí mismos.
create or replace function public.set_user_role(target uuid, new_role public.app_role)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'Solo un administrador puede cambiar roles' using errcode = '42501';
  end if;
  if target = (select auth.uid()) and new_role <> 'admin' then
    raise exception 'No puedes quitarte el rol de administrador' using errcode = '42501';
  end if;
  update public.profiles set role = new_role where id = target;
end $$;

revoke all on function public.set_user_role(uuid, public.app_role) from public, anon;
grant execute on function public.set_user_role(uuid, public.app_role) to authenticated;

-- Solicitudes de pedido -----------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^IMP-[0-9]{8}-[A-Z0-9]{4}$'),
  user_id uuid references public.profiles (id) on delete set null default auth.uid(),
  customer jsonb not null default '{}'::jsonb,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 100),
  status public.order_status not null default 'recibido',
  notas_internas text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_user_idx on public.orders (user_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);

create trigger orders_touch before update on public.orders
  for each row execute function private.touch_updated_at();

alter table public.orders enable row level security;

create policy "pedido: ver los propios o ser soporte/admin"
  on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('admin', 'soporte')));

create policy "pedido: crear a nombre propio"
  on public.orders for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'recibido' and notas_internas is null);

create policy "pedido: soporte/admin actualizan"
  on public.orders for update to authenticated
  using ((select private.has_role('admin', 'soporte')))
  with check ((select private.has_role('admin', 'soporte')));

create policy "pedido: admin elimina"
  on public.orders for delete to authenticated
  using ((select private.has_role('admin')));

revoke all on public.orders from anon;
revoke insert, update, delete on public.orders from authenticated;
grant select, delete on public.orders to authenticated;
grant insert (code, customer, items) on public.orders to authenticated;
grant update (status, notas_internas) on public.orders to authenticated;
