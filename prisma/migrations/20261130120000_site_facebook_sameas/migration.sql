-- Organization şemasındaki sameAs listesine ajansın resmî Facebook sayfasını ekler.
-- Yalnız facebook alanı boşsa yazar; yönetim panelinde girilmiş bir değeri ezmez.
UPDATE "Setting"
SET "value" = jsonb_set(
      CASE WHEN jsonb_typeof("value"->'social') = 'object' THEN "value"
           ELSE jsonb_set("value", '{social}', '{}'::jsonb) END,
      '{social,facebook}',
      to_jsonb('https://www.facebook.com/mchttasarim.reklam.ajansi/'::text)
    ),
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "key" = 'site'
  AND COALESCE("value"->'social'->>'facebook', '') = '';
