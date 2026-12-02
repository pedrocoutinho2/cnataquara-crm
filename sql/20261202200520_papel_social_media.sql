alter table public.crm_usuarios drop constraint crm_usuarios_papel_ck;
alter table public.crm_usuarios add constraint crm_usuarios_papel_ck check (papel = any (array['secretaria','comercial','pedagogico','coordenacao','admin','social_media']));
alter table public.crm_papel_permissoes drop constraint crm_papel_permissoes_papel_check;
alter table public.crm_papel_permissoes add constraint crm_papel_permissoes_papel_check check (papel = any (array['secretaria','comercial','pedagogico','coordenacao','admin','social_media']));
insert into public.crm_papel_permissoes (papel, modulo, nivel)
select 'social_media', modulo, nivel from public.crm_papel_permissoes c
 where c.papel = 'comercial'
   and not exists (select 1 from public.crm_papel_permissoes x where x.papel = 'social_media' and x.modulo = c.modulo);
notify pgrst, 'reload schema';