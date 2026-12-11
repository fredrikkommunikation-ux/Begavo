ALTER TABLE public.annonser
  ADD COLUMN country_code text NOT NULL DEFAULT 'SE';

ALTER TABLE public.annonser
  ADD CONSTRAINT annonser_country_code_format
  CHECK (country_code ~ '^[A-Z]{2}$');

CREATE INDEX annonser_country_status_created_at_idx
  ON public.annonser (country_code, status, created_at DESC);

COMMENT ON COLUMN public.annonser.country_code IS
  'ISO 3166-1 alpha-2 country code for the local BEGAVO marketplace. Existing ads default to SE.';
