alter table public.crm_usuarios drop constraint crm_usuarios_papel_ck;
alter table public.crm_usuarios add constraint crm_usuarios_papel_ck check (papel = any (array['secretaria','comercial','pedagogico','coordenacao','admin','social_media','observador']));
alter table public.crm_papel_permissoes drop constraint crm_papel_permissoes_papel_check;
alter table public.crm_papel_permissoes add constraint crm_papel_permissoes_papel_check check (papel = any (array['secretaria','comercial','pedagogico','coordenacao','admin','social_media','observador']));
-- observador: ve tudo, nao edita nada; fila (CNA Box) fica de fora
insert into public.crm_papel_permissoes (papel, modulo, nivel)
select 'observador', m.modulo, case when m.modulo = 'fila' then 'nenhum' else 'ver' end
  from public.crm_modulos m
 where not exists (select 1 from public.crm_papel_permissoes x where x.papel = 'observador' and x.modulo = m.modulo);
notify pgrst, 'reload schema';
