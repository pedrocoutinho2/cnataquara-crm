update public.crm_usuario_unidades uu set papel = 'observador'
  from public.crm_usuarios u
 where u.id = uu.usuario_id and u.nome in ('Gabriel Moreira','Lucas Oliveira') and uu.papel = 'coordenacao';
update public.crm_usuarios set papel = 'observador'
 where nome in ('Gabriel Moreira','Lucas Oliveira') and papel = 'coordenacao';
notify pgrst, 'reload schema';
