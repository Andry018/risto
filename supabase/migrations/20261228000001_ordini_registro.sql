-- Chi ha fatto cosa sui conti: aperture, piatti aggiunti o tolti, sconti, pagamenti, spostamenti, chiusure e
-- "Libera tavolo". Lo scrive il database (l'operatore è quello del token PIN), così vale per ogni dispositivo.
-- È solo un registro: le comande cancellate con "Libera tavolo" restano fuori da report e storico.
CREATE TABLE IF NOT EXISTS public.ordini_registro (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  ordine_id    uuid NOT NULL,
  nome         text NOT NULL,
  azione       text NOT NULL,
  dettaglio    text NOT NULL DEFAULT '',
  importo      numeric(10,2),
  operatore_id uuid,
  operatore    text NOT NULL
);
CREATE INDEX IF NOT EXISTS ordini_registro_created_idx ON public.ordini_registro (created_at DESC);

-- Vero se il token è di un operatore admin che esiste ancora
CREATE OR REPLACE FUNCTION private.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM staff_users WHERE id = private.staff_id() AND role = 'admin')
$$;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated;

-- Eccezione voluta a staff_all: il registro lo legge solo l'admin e nessuno lo può scrivere o cancellare dall'app
ALTER TABLE public.ordini_registro ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ordini_registro FROM anon, authenticated;
GRANT SELECT ON TABLE public.ordini_registro TO authenticated;
DROP POLICY IF EXISTS admin_legge ON public.ordini_registro;
CREATE POLICY admin_legge ON public.ordini_registro FOR SELECT TO authenticated USING ((SELECT private.is_admin()));

-- "+2 MARGHERITA, −1 BIRRA": differenza tra due carrelli
CREATE OR REPLACE FUNCTION private.piatti_cambiati(p_prima jsonb, p_dopo jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT string_agg((CASE WHEN d > 0 THEN '+' ELSE '−' END) || trim_scale(abs(d)) || ' ' || nome, ', ' ORDER BY d < 0, nome)
  FROM (
    SELECT nome, sum(q) AS d FROM (
      SELECT r ->> 'nome' AS nome, coalesce((r ->> 'quantity')::numeric, 1) AS q FROM jsonb_array_elements(coalesce(p_dopo, '[]')) r
      UNION ALL
      SELECT r ->> 'nome', -coalesce((r ->> 'quantity')::numeric, 1) FROM jsonb_array_elements(coalesce(p_prima, '[]')) r
    ) t GROUP BY nome
  ) u WHERE d <> 0
$$;

CREATE OR REPLACE FUNCTION public.ordini_scrivi_registro() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id   uuid;
  v_chi  text;
  v_txt  text;
  v_pag  jsonb;
BEGIN
  -- Il registro non deve mai impedire di salvare una comanda
  BEGIN
    v_id := private.staff_id();
    SELECT name INTO v_chi FROM staff_users WHERE id = v_id;
    v_chi := coalesce(v_chi, 'sistema');

    IF TG_OP = 'INSERT' THEN
      INSERT INTO ordini_registro (ordine_id, nome, azione, dettaglio, importo, operatore_id, operatore)
      VALUES (NEW.id, NEW.nome_cliente, CASE WHEN NEW.status = 'COMPLETATO' THEN 'venduto' ELSE 'aperto' END,
              coalesce(private.piatti_cambiati('[]', NEW.carrello), ''), NEW.totale, v_id, v_chi);
    ELSIF TG_OP = 'DELETE' THEN
      INSERT INTO ordini_registro (ordine_id, nome, azione, dettaglio, importo, operatore_id, operatore)
      VALUES (OLD.id, OLD.nome_cliente, 'cancellato', coalesce(private.piatti_cambiati('[]', OLD.carrello), ''), OLD.totale, v_id, v_chi);
    ELSE
      IF NEW.nome_cliente IS DISTINCT FROM OLD.nome_cliente THEN
        INSERT INTO ordini_registro (ordine_id, nome, azione, dettaglio, operatore_id, operatore)
        VALUES (NEW.id, NEW.nome_cliente, 'spostato', OLD.nome_cliente || ' → ' || NEW.nome_cliente, v_id, v_chi);
      END IF;
      v_txt := private.piatti_cambiati(OLD.carrello, NEW.carrello);
      IF v_txt IS NOT NULL THEN
        INSERT INTO ordini_registro (ordine_id, nome, azione, dettaglio, importo, operatore_id, operatore)
        VALUES (NEW.id, NEW.nome_cliente, 'piatti', v_txt, NEW.totale, v_id, v_chi);
      END IF;
      IF NEW.sconto_tipo IS DISTINCT FROM OLD.sconto_tipo OR NEW.sconto_valore IS DISTINCT FROM OLD.sconto_valore THEN
        INSERT INTO ordini_registro (ordine_id, nome, azione, dettaglio, importo, operatore_id, operatore)
        VALUES (NEW.id, NEW.nome_cliente, 'sconto',
                CASE NEW.sconto_tipo WHEN 'percentuale' THEN trim_scale(NEW.sconto_valore) || '%'
                                     WHEN 'fisso' THEN '€' || NEW.sconto_valore ELSE 'tolto' END, NEW.totale, v_id, v_chi);
      END IF;
      FOR v_pag IN
        SELECT n FROM jsonb_array_elements(coalesce(NEW.pagamenti, '[]')) n
         WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(OLD.pagamenti, '[]')) o WHERE o ->> 'id' = n ->> 'id')
      LOOP
        INSERT INTO ordini_registro (ordine_id, nome, azione, dettaglio, importo, operatore_id, operatore)
        VALUES (NEW.id, NEW.nome_cliente, 'pagamento', coalesce(v_pag ->> 'metodo', ''), (v_pag ->> 'importo')::numeric, v_id, v_chi);
      END LOOP;
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO ordini_registro (ordine_id, nome, azione, importo, operatore_id, operatore)
        VALUES (NEW.id, NEW.nome_cliente, CASE WHEN NEW.status = 'COMPLETATO' THEN 'chiuso' ELSE 'riaperto' END, NEW.totale, v_id, v_chi);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'ordini_registro: %', SQLERRM;
  END;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION private.piatti_cambiati(jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.ordini_scrivi_registro() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_ordini_registro ON public.ordini;
CREATE TRIGGER trg_ordini_registro
  AFTER INSERT OR UPDATE OR DELETE ON public.ordini
  FOR EACH ROW EXECUTE FUNCTION public.ordini_scrivi_registro();

NOTIFY pgrst, 'reload schema';
