drop policy "perfil: editar el propio" on public.profiles;
drop policy "perfil: admin edita cualquiera" on public.profiles;
create policy "perfil: editar el propio o ser admin"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) or (select private.has_role('admin')))
  with check (id = (select auth.uid()) or (select private.has_role('admin')));
