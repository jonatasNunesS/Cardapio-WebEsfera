SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- A 0024 termina com RESET ROLE de sessão; sem isto, a tabela nasce com o dono errado: docs/adr/0020-admin-da-plataforma.md
SET LOCAL ROLE cardapio_dono;

CREATE TABLE public.acessos_suporte (
  restaurante_id uuid NOT NULL REFERENCES public.restaurantes (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  administrador_id uuid NOT NULL REFERENCES public.administradores (id),
  motivo text NOT NULL CHECK (char_length(motivo) BETWEEN 3 AND 500),
  iniciado_em timestamptz NOT NULL,
  expira_em timestamptz NOT NULL,
  encerrado_em timestamptz,
  PRIMARY KEY (restaurante_id, id),
  CHECK (expira_em > iniciado_em),
  CHECK (encerrado_em IS NULL OR encerrado_em >= iniciado_em)
);

CREATE INDEX acessos_suporte_restaurante_iniciado_idx ON public.acessos_suporte (restaurante_id, iniciado_em DESC);

ALTER TABLE public.acessos_suporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.acessos_suporte FORCE ROW LEVEL SECURITY;

CREATE POLICY acessos_suporte_isolamento ON public.acessos_suporte
  FOR ALL TO app_runtime
  USING (restaurante_id = app.restaurante_atual())
  WITH CHECK (restaurante_id = app.restaurante_atual());

GRANT SELECT, INSERT, UPDATE (encerrado_em) ON public.acessos_suporte TO app_runtime;

GRANT SELECT ON public.cobrancas TO funcoes_privilegiadas;

CREATE FUNCTION app.admin_listar_cobrancas(p_hash_sessao text)
RETURNS TABLE (
  restaurante_nome text,
  slug text,
  situacao text,
  valor_centavos integer,
  vence_em timestamptz,
  paga_em timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT r.nome, r.slug, c.situacao, c.valor_centavos, c.vence_em, c.paga_em
    FROM public.cobrancas c
    JOIN public.restaurantes r ON r.id = c.restaurante_id
   WHERE app.admin_completo(p_hash_sessao) IS NOT NULL
   ORDER BY c.vence_em DESC, c.id
   LIMIT 300
$$;

-- Ações do admin que não pertencem a um restaurante: docs/adr/0020-admin-da-plataforma.md
CREATE FUNCTION app.admin_auditar_plataforma(
  p_hash_sessao text,
  p_acao text,
  p_entidade text,
  p_depois jsonb,
  p_motivo text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_administrador_id uuid := app.admin_completo(p_hash_sessao);
BEGIN
  IF v_administrador_id IS NULL OR p_acao NOT IN ('job.reprocessar') THEN
    RETURN false;
  END IF;
  INSERT INTO public.auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, depois, motivo)
  VALUES (NULL, 'administrador', v_administrador_id, p_acao, p_entidade, p_depois, p_motivo);
  RETURN true;
END
$$;

-- Só o script de emergência chama, com a credencial das migrações: docs/runbooks/admin.md
CREATE FUNCTION app.zerar_segundo_fator_admin(
  p_email text,
  p_hash_senha text,
  p_motivo text,
  p_executado_por text,
  p_agora timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_administrador_id uuid;
BEGIN
  IF char_length(btrim(coalesce(p_motivo, ''))) < 3 OR char_length(btrim(coalesce(p_executado_por, ''))) < 2 THEN
    RAISE EXCEPTION 'Motivo e responsável são obrigatórios' USING ERRCODE = '22023';
  END IF;
  UPDATE public.administradores
     SET segredo_totp_cifrado = NULL,
         segredo_totp_pendente_cifrado = NULL,
         ultimo_passo_totp = 0,
         troca_de_senha_obrigatoria = true,
         hash_senha = p_hash_senha,
         atualizado_em = p_agora
   WHERE email = lower(btrim(p_email)) AND ativo
  RETURNING id INTO v_administrador_id;
  IF v_administrador_id IS NULL THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.codigos_recuperacao_admin WHERE administrador_id = v_administrador_id;
  UPDATE public.sessoes SET revogada_em = p_agora
   WHERE administrador_id = v_administrador_id AND revogada_em IS NULL;
  INSERT INTO public.auditoria (restaurante_id, autor_tipo, autor_id, acao, entidade, entidade_id, depois, motivo)
  VALUES (NULL, 'sistema', NULL, 'admin.segundo_fator.zerar', 'administrador', v_administrador_id,
          jsonb_build_object('executadoPor', btrim(p_executado_por)), btrim(p_motivo));
  RETURN v_administrador_id;
END
$$;

DO $$
DECLARE
  assinatura text;
BEGIN
  FOREACH assinatura IN ARRAY ARRAY[
    'app.admin_listar_cobrancas(text)',
    'app.admin_auditar_plataforma(text, text, text, jsonb, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', assinatura);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_runtime', assinatura);
    EXECUTE format('ALTER FUNCTION %s OWNER TO funcoes_privilegiadas', assinatura);
  END LOOP;
END
$$;

REVOKE ALL ON FUNCTION app.zerar_segundo_fator_admin(text, text, text, text, timestamptz) FROM PUBLIC;
ALTER FUNCTION app.zerar_segundo_fator_admin(text, text, text, text, timestamptz) OWNER TO funcoes_privilegiadas;
SET LOCAL ROLE funcoes_privilegiadas;
GRANT EXECUTE ON FUNCTION app.zerar_segundo_fator_admin(text, text, text, text, timestamptz) TO cardapio_dono;
SET LOCAL ROLE cardapio_dono;
