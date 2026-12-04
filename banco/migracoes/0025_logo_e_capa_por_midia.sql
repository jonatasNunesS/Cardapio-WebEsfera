SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE public.midias
  ADD COLUMN finalidade text NOT NULL DEFAULT 'prato' CHECK (finalidade IN ('prato', 'logo', 'capa')),
  ALTER COLUMN prato_id DROP NOT NULL,
  ADD CONSTRAINT midias_prato_conforme_finalidade CHECK ((finalidade = 'prato') = (prato_id IS NOT NULL)),
  ADD CONSTRAINT midias_identidade_so_foto CHECK (finalidade = 'prato' OR tipo = 'foto');

CREATE INDEX midias_identidade_idx
  ON public.midias (restaurante_id, finalidade, criado_em DESC)
  WHERE finalidade <> 'prato' AND descartada_em IS NULL;

ALTER TABLE public.personalizacoes
  ADD COLUMN logo_midia_id uuid,
  ADD COLUMN capa_midia_id uuid,
  ADD CONSTRAINT personalizacoes_logo_fk
    FOREIGN KEY (restaurante_id, logo_midia_id) REFERENCES public.midias (restaurante_id, id),
  ADD CONSTRAINT personalizacoes_capa_fk
    FOREIGN KEY (restaurante_id, capa_midia_id) REFERENCES public.midias (restaurante_id, id);
