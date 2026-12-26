-- Nota allergie sul tavolo: prima restava solo sul telefono del cameriere (persa ricaricando la
-- pagina, invisibile alla cassa e a volte ancora presente per i clienti successivi).
ALTER TABLE public.tavoli ADD COLUMN IF NOT EXISTS allergie text NOT NULL DEFAULT '';

-- Quando il tavolo viene liberato la nota si azzera, da qualunque punto avvenga
-- (cameriere, cassa, chiusura giornata, bot Telegram).
CREATE OR REPLACE FUNCTION public.tavoli_azzera_allergie() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = public
    AS $$
BEGIN
  IF NEW.status = 'LIBERO' AND OLD.status IS DISTINCT FROM 'LIBERO' THEN
    NEW.allergie := '';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tavoli_azzera_allergie() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_tavoli_azzera_allergie ON public.tavoli;
CREATE TRIGGER trg_tavoli_azzera_allergie
    BEFORE UPDATE ON public.tavoli
    FOR EACH ROW EXECUTE FUNCTION public.tavoli_azzera_allergie();
