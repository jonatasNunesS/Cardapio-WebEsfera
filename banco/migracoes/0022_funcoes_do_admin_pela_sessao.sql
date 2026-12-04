SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- O id do administrador não é segredo: as funções passam a exigir o resumo do cookie da sessão: docs/adr/0018-tempo-real-fila-e-admin.md
DROP FUNCTION app.admin_listar_restaurantes(uuid);
DROP FUNCTION app.admin_resolver_restaurante(uuid, text);
DROP FUNCTION app.admin_criar_restaurante(uuid, text, text, timestamptz, text, text, text);
DROP FUNCTION app.admin_indicadores(uuid, timestamptz);
DROP FUNCTION app.admin_dono_do_restaurante(uuid);
DROP FUNCTION app.admin_listar_mesas(uuid, text);
DROP FUNCTION app.admin_valido(uuid);
DROP FUNCTION app.buscar_segundo_fator_admin(uuid);
DROP FUNCTION app.iniciar_cadastro_segundo_fator(uuid, text);
DROP FUNCTION app.concluir_cadastro_segundo_fator(uuid, bigint, text, text[], timestamptz);
DROP FUNCTION app.usar_passo_totp(uuid, bigint);
DROP FUNCTION app.usar_codigo_recuperacao(uuid, text, timestamptz);

-- Sem SECURITY DEFINER e sem EXECUTE para a aplicação: só as funções privilegiadas abaixo a chamam.
CREATE FUNCTION app.admin_da_sessao(p_hash_sessao text, p_niveis text[])
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT a.id
    FROM public.sessoes s
    JOIN public.administradores a ON a.id = s.administrador_id
   WHERE s.hash_id = p_hash_sessao
     AND s.publico = 'admin'
     AND s.revogada_em IS NULL
     AND s.nivel = ANY (p_niveis)
     AND a.ativo
$$;
REVOKE ALL ON FUNCTION app.admin_da_sessao(text, text[]) FROM PUBLIC;
ALTER FUNCTION app.admin_da_sessao(text, text[]) OWNER TO funcoes_privilegiadas;

CREATE FUNCTION app.admin_completo(p_hash_sessao text)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT a.id FROM public.administradores a
   WHERE a.id = app.admin_da_sessao(p_hash_sessao, ARRAY['completa']) AND a.segredo_totp_cifrado IS NOT NULL
$$;
REVOKE ALL ON FUNCTION app.admin_completo(text) FROM PUBLIC;
ALTER FUNCTION app.admin_completo(text) OWNER TO funcoes_privilegiadas;

CREATE FUNCTION app.admin_listar_restaurantes(p_hash_sessao text)
RETURNS TABLE (
  restaurante_id uuid,
  nome text,
  slug text,
  situacao text,
  teste_termina_em timestamptz,
  suspenso boolean,
  criado_em timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.id, r.nome, r.slug, r.situacao, r.teste_termina_em,
         EXISTS (SELECT 1 FROM public.suspensoes_restaurante s
                  WHERE s.restaurante_id = r.id AND s.reativada_em IS NULL),
         r.criado_em
    FROM public.restaurantes r
   WHERE app.admin_completo(p_hash_sessao) IS NOT NULL
   ORDER BY r.criado_em DESC
   LIMIT 500
$$;

CREATE FUNCTION app.admin_resolver_restaurante(p_hash_sessao text, p_slug text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.id FROM public.restaurantes r
   WHERE r.slug = p_slug AND app.admin_completo(p_hash_sessao) IS NOT NULL
$$;

CREATE FUNCTION app.admin_criar_restaurante(
  p_hash_sessao text,
  p_nome text,
  p_slug text,
  p_teste_termina_em timestamptz,
  p_dono_nome text,
  p_dono_email text,
  p_hash_senha_inutil text
)
RETURNS TABLE (desfecho text, usuario_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_restaurante_id uuid := app.restaurante_atual();
  v_administrador_id uuid := app.admin_completo(p_hash_sessao);
  v_usuario_id uuid;
BEGIN
  IF v_administrador_id IS NULL OR v_restaurante_id IS NULL THEN
    RETURN QUERY SELECT 'proibido'::text, NULL::uuid;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.historico_slugs h WHERE h.slug = p_slug) THEN
    RETURN QUERY SELECT 'slug-ocupado'::text, NULL::uuid;
    RETURN;
  END IF;
  INSERT INTO public.usuarios (nome, email, hash_senha)
  VALUES (p_dono_nome, p_dono_email, p_hash_senha_inutil)
  ON CONFLICT (email) DO NOTHING
  RETURNING id INTO v_usuario_id;
  IF v_usuario_id IS NULL THEN
    RETURN QUERY SELECT 'email-ocupado'::text, NULL::uuid;
    RETURN;
  END IF;
  INSERT INTO public.restaurantes (id, slug, nome, situacao, teste_termina_em)
  VALUES (v_restaurante_id, p_slug, p_nome, 'teste', p_teste_termina_em);
  INSERT INTO public.historico_slugs (restaurante_id, slug) VALUES (v_restaurante_id, p_slug);
  INSERT INTO public.vinculos (restaurante_id, usuario_id, papel) VALUES (v_restaurante_id, v_usuario_id, 'dono');
  INSERT INTO public.auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id, depois)
  VALUES (v_restaurante_id, 'administrador', v_administrador_id, 'restaurante.criar', 'restaurante',
          v_restaurante_id, jsonb_build_object('slug', p_slug, 'donoId', v_usuario_id));
  RETURN QUERY SELECT 'criado'::text, v_usuario_id;
END
$$;

CREATE FUNCTION app.admin_indicadores(p_hash_sessao text, p_agora timestamptz)
RETURNS TABLE (chave text, total integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH situacoes AS (
    SELECT CASE WHEN EXISTS (SELECT 1 FROM public.suspensoes_restaurante s
                              WHERE s.restaurante_id = r.id AND s.reativada_em IS NULL)
                THEN 'suspenso' ELSE r.situacao END AS chave
      FROM public.restaurantes r
  )
  SELECT 'situacao:' || chave, count(*)::integer FROM situacoes
   WHERE app.admin_completo(p_hash_sessao) IS NOT NULL GROUP BY chave
  UNION ALL
  SELECT 'pedidos_24h', count(*)::integer FROM public.pedidos p
   WHERE p.criado_em > p_agora - interval '24 hours'
  HAVING app.admin_completo(p_hash_sessao) IS NOT NULL
$$;

CREATE FUNCTION app.admin_dono_do_restaurante(p_hash_sessao text)
RETURNS TABLE (nome text, email text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT u.nome, u.email
    FROM public.vinculos v JOIN public.usuarios u ON u.id = v.usuario_id
   WHERE v.restaurante_id = app.restaurante_atual() AND v.papel = 'dono'
     AND app.admin_completo(p_hash_sessao) IS NOT NULL
   ORDER BY v.criado_em
   LIMIT 1
$$;

CREATE FUNCTION app.admin_listar_mesas(p_hash_sessao text, p_slug text)
RETURNS TABLE (
  restaurante_id uuid,
  restaurante_nome text,
  slug text,
  mesa_id uuid,
  numero integer,
  nome text,
  area text,
  codigo text,
  ativa boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_administrador_id uuid := app.admin_completo(p_hash_sessao);
  restaurante record;
BEGIN
  IF v_administrador_id IS NULL THEN
    RETURN;
  END IF;
  SELECT r.id AS id, r.nome AS nome, r.slug AS slug INTO restaurante
    FROM public.restaurantes r WHERE r.slug = p_slug;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  INSERT INTO public.auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade)
  VALUES (restaurante.id, 'administrador', v_administrador_id, 'consultar', 'mesas');
  RETURN QUERY
    SELECT restaurante.id, restaurante.nome, restaurante.slug, m.id, m.numero, m.nome, m.area, m.codigo, m.ativa
      FROM (SELECT 1) AS sempre
      LEFT JOIN public.mesas m ON m.restaurante_id = restaurante.id
     ORDER BY m.numero;
END
$$;

CREATE FUNCTION app.buscar_segundo_fator_admin(p_hash_sessao text)
RETURNS TABLE (segredo_cifrado text, segredo_pendente_cifrado text, ultimo_passo bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT a.segredo_totp_cifrado, a.segredo_totp_pendente_cifrado, a.ultimo_passo_totp
    FROM public.administradores a
   WHERE a.id = app.admin_da_sessao(p_hash_sessao, ARRAY['segundo_fator', 'cadastro'])
$$;

CREATE FUNCTION app.iniciar_cadastro_segundo_fator(p_hash_sessao text, p_segredo_pendente_cifrado text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH alterado AS (
    UPDATE public.administradores SET segredo_totp_pendente_cifrado = p_segredo_pendente_cifrado
     WHERE id = app.admin_da_sessao(p_hash_sessao, ARRAY['cadastro']) AND ativo AND troca_de_senha_obrigatoria
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM alterado)
$$;

CREATE FUNCTION app.concluir_cadastro_segundo_fator(
  p_hash_sessao text,
  p_passo bigint,
  p_hash_senha text,
  p_hashes_recuperacao text[],
  p_agora timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_administrador_id uuid := app.admin_da_sessao(p_hash_sessao, ARRAY['cadastro']);
BEGIN
  IF v_administrador_id IS NULL THEN
    RETURN false;
  END IF;
  UPDATE public.administradores
     SET segredo_totp_cifrado = segredo_totp_pendente_cifrado,
         segredo_totp_pendente_cifrado = NULL,
         ultimo_passo_totp = p_passo,
         hash_senha = p_hash_senha,
         troca_de_senha_obrigatoria = false,
         atualizado_em = p_agora
   WHERE id = v_administrador_id
     AND ativo
     AND troca_de_senha_obrigatoria
     AND segredo_totp_pendente_cifrado IS NOT NULL
     AND ultimo_passo_totp < p_passo;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM public.codigos_recuperacao_admin WHERE administrador_id = v_administrador_id;
  INSERT INTO public.codigos_recuperacao_admin (administrador_id, hash_codigo)
  SELECT v_administrador_id, h FROM unnest(p_hashes_recuperacao) AS h;
  UPDATE public.sessoes SET revogada_em = p_agora
   WHERE administrador_id = v_administrador_id AND revogada_em IS NULL;
  RETURN true;
END
$$;

CREATE FUNCTION app.usar_passo_totp(p_hash_sessao text, p_passo bigint)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH alterado AS (
    UPDATE public.administradores SET ultimo_passo_totp = p_passo
     WHERE id = app.admin_da_sessao(p_hash_sessao, ARRAY['segundo_fator'])
       AND ativo AND segredo_totp_cifrado IS NOT NULL AND ultimo_passo_totp < p_passo
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM alterado)
$$;

CREATE FUNCTION app.usar_codigo_recuperacao(p_hash_sessao text, p_hash_codigo text, p_agora timestamptz)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  WITH usado AS (
    UPDATE public.codigos_recuperacao_admin SET usado_em = p_agora
     WHERE administrador_id = app.admin_da_sessao(p_hash_sessao, ARRAY['segundo_fator'])
       AND hash_codigo = p_hash_codigo AND usado_em IS NULL
    RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM usado)
$$;

DO $$
DECLARE
  assinatura text;
BEGIN
  FOREACH assinatura IN ARRAY ARRAY[
    'app.admin_listar_restaurantes(text)',
    'app.admin_resolver_restaurante(text, text)',
    'app.admin_criar_restaurante(text, text, text, timestamptz, text, text, text)',
    'app.admin_indicadores(text, timestamptz)',
    'app.admin_dono_do_restaurante(text)',
    'app.admin_listar_mesas(text, text)',
    'app.buscar_segundo_fator_admin(text)',
    'app.iniciar_cadastro_segundo_fator(text, text)',
    'app.concluir_cadastro_segundo_fator(text, bigint, text, text[], timestamptz)',
    'app.usar_passo_totp(text, bigint)',
    'app.usar_codigo_recuperacao(text, text, timestamptz)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', assinatura);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_runtime', assinatura);
    EXECUTE format('ALTER FUNCTION %s OWNER TO funcoes_privilegiadas', assinatura);
  END LOOP;
END
$$;
