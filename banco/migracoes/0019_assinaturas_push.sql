SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE public.assinaturas_push (
  restaurante_id uuid NOT NULL REFERENCES public.restaurantes (id),
  id uuid NOT NULL DEFAULT uuidv7(),
  usuario_id uuid NOT NULL REFERENCES public.usuarios (id),
  endpoint text NOT NULL CHECK (endpoint ~ '^https://' AND char_length(endpoint) <= 2048),
  chave_p256dh text NOT NULL CHECK (char_length(chave_p256dh) BETWEEN 1 AND 200),
  chave_auth text NOT NULL CHECK (char_length(chave_auth) BETWEEN 1 AND 100),
  criada_em timestamptz NOT NULL,
  ultimo_envio_em timestamptz,
  PRIMARY KEY (restaurante_id, id),
  UNIQUE (restaurante_id, endpoint)
);

ALTER TABLE public.assinaturas_push ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assinaturas_push FORCE ROW LEVEL SECURITY;

CREATE POLICY assinaturas_push_isolamento ON public.assinaturas_push
  FOR ALL TO app_runtime
  USING (restaurante_id = app.restaurante_atual())
  WITH CHECK (restaurante_id = app.restaurante_atual());

GRANT SELECT, INSERT, DELETE, UPDATE (usuario_id, chave_p256dh, chave_auth, ultimo_envio_em)
  ON public.assinaturas_push TO app_runtime;
