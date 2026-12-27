-- Cassa e camerieri sullo stesso tavolo: prima ogni salvataggio riscriveva TUTTO il carrello e vinceva
-- l'ultimo, quindi i piatti aggiunti dall'altro dispositivo sparivano. Ora il client manda anche il conto da
-- cui era partito (p_base) e il server applica solo la differenza al conto attuale, una scrittura alla volta.

-- Una riga per ogni salvataggio già applicato: se la risposta si perde e il client riprova, non si applica due volte.
-- Ricorda anche dove è finito un ordine (richiesto -> vero) quando è stato unito a un conto già aperto.
CREATE TABLE IF NOT EXISTS public.ordini_operazioni (
  op_id            text PRIMARY KEY,
  ordine_richiesto uuid NOT NULL,
  ordine_id        uuid NOT NULL,
  risposta         jsonb NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ordini_operazioni_richiesto_idx ON public.ordini_operazioni (ordine_richiesto);
CREATE INDEX IF NOT EXISTS ordini_operazioni_created_idx ON public.ordini_operazioni (created_at);

ALTER TABLE public.ordini_operazioni ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ordini_operazioni FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.ordini_operazioni TO authenticated;
DROP POLICY IF EXISTS staff_all ON public.ordini_operazioni;
CREATE POLICY staff_all ON public.ordini_operazioni
  FOR ALL TO authenticated
  USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));

-- Stessa riga di comanda = stesso piatto, uscita, aggiunte, rimozioni e note (come getItemKey nel client)
CREATE OR REPLACE FUNCTION private.riga_chiave(r jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_array(
    r ->> 'nome',
    coalesce(r ->> 'portata', ''),
    coalesce((SELECT jsonb_agg(x ORDER BY x) FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(r #> '{modifiche,aggiunte}') = 'array' THEN r #> '{modifiche,aggiunte}' ELSE '[]' END) x), '[]'),
    coalesce((SELECT jsonb_agg(x ORDER BY x) FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(r #> '{modifiche,rimozioni}') = 'array' THEN r #> '{modifiche,rimozioni}' ELSE '[]' END) x), '[]'),
    coalesce(r #>> '{modifiche,note}', '')
  )::text
$$;

-- { chiave: quantità }
CREATE OR REPLACE FUNCTION private.carrello_quantita(c jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT coalesce(jsonb_object_agg(k, q), '{}') FROM (
    SELECT private.riga_chiave(r) AS k, sum(coalesce((r ->> 'quantity')::numeric, 1)) AS q
      FROM jsonb_array_elements(coalesce(c, '[]')) r GROUP BY 1
  ) t WHERE q <> 0
$$;

-- Applica al carrello del server la differenza tra quello di partenza e quello nuovo del client.
-- Il COPERTO non si somma: se il client l'ha cambiato vale il suo numero (due che scrivono "3" fanno 3, non 4).
CREATE OR REPLACE FUNCTION private.unisci_carrello(p_server jsonb, p_base jsonb, p_nuovo jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog AS $$
DECLARE
  v_out   jsonb := coalesce(p_server, '[]');
  v_base  jsonb := private.carrello_quantita(p_base);
  v_nuovo jsonb := private.carrello_quantita(p_nuovo);
  v_srv   jsonb := private.carrello_quantita(p_server);
  v_k     text;
  v_d     numeric;
  v_q     numeric;
  v_i     int;
  v_riga  jsonb;
BEGIN
  FOR v_k IN
    SELECT k FROM (
      SELECT private.riga_chiave(r) AS k, n FROM jsonb_array_elements(coalesce(p_nuovo, '[]')) WITH ORDINALITY t(r, n)
      UNION ALL
      SELECT jsonb_object_keys(v_base), 1000000
    ) u GROUP BY k ORDER BY min(n), k
  LOOP
    v_d := coalesce((v_nuovo ->> v_k)::numeric, 0) - coalesce((v_base ->> v_k)::numeric, 0);
    CONTINUE WHEN v_d = 0;
    IF v_k::jsonb ->> 0 = 'COPERTO' THEN
      v_d := coalesce((v_nuovo ->> v_k)::numeric, 0) - coalesce((v_srv ->> v_k)::numeric, 0);
    END IF;

    IF v_d > 0 THEN
      SELECT n - 1 INTO v_i FROM jsonb_array_elements(v_out) WITH ORDINALITY t(r, n)
       WHERE private.riga_chiave(r) = v_k ORDER BY n LIMIT 1;
      IF FOUND THEN
        v_out := jsonb_set(v_out, ARRAY[v_i::text, 'quantity'],
                           to_jsonb(coalesce((v_out -> v_i ->> 'quantity')::numeric, 1) + v_d));
      ELSE
        SELECT r INTO v_riga FROM jsonb_array_elements(p_nuovo) WITH ORDINALITY t(r, n)
         WHERE private.riga_chiave(r) = v_k ORDER BY n LIMIT 1;
        v_out := v_out || jsonb_build_array(v_riga || jsonb_build_object('quantity', v_d));
      END IF;
    ELSIF v_d < 0 THEN
      -- dal fondo, così togliere una riga non sposta quelle ancora da guardare
      FOR v_i IN REVERSE jsonb_array_length(v_out) - 1 .. 0 LOOP
        EXIT WHEN v_d >= 0;
        CONTINUE WHEN private.riga_chiave(v_out -> v_i) <> v_k;
        v_q := coalesce((v_out -> v_i ->> 'quantity')::numeric, 1);
        IF v_q + v_d > 0 THEN
          v_out := jsonb_set(v_out, ARRAY[v_i::text, 'quantity'], to_jsonb(v_q + v_d));
          v_d := 0;
        ELSE
          v_out := v_out - v_i;
          v_d := v_d + v_q;
        END IF;
      END LOOP;
    END IF;
  END LOOP;
  RETURN v_out;
END $$;

-- Come applySconto() nel client. NULL se una riga non ha prezzo (ordini vecchi): lì vale il totale del client.
CREATE OR REPLACE FUNCTION private.totale_conto(p_carrello jsonb, p_tipo text, p_valore numeric) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN bool_or(r ->> 'prezzo_unitario' IS NULL) THEN NULL
    ELSE round(greatest(0, CASE p_tipo
      WHEN 'percentuale' THEN round(coalesce(sum((r ->> 'prezzo_unitario')::numeric * coalesce((r ->> 'quantity')::numeric, 1)), 0), 2) * (1 - coalesce(p_valore, 0) / 100)
      WHEN 'fisso'       THEN round(coalesce(sum((r ->> 'prezzo_unitario')::numeric * coalesce((r ->> 'quantity')::numeric, 1)), 0), 2) - coalesce(p_valore, 0)
      ELSE coalesce(sum((r ->> 'prezzo_unitario')::numeric * coalesce((r ->> 'quantity')::numeric, 1)), 0) END), 2)
  END
  FROM jsonb_array_elements(coalesce(p_carrello, '[]')) r
$$;

-- p_op      id del salvataggio (lo stesso a ogni tentativo)
-- p_ordine  { id, ...campi da scrivere }
-- p_base    il conto da cui è partito il client: { carrello, nome_cliente, sconto_tipo, sconto_valore, status }
-- p_incasso { id, importo, metodo, at, ... } soldi presi adesso. Con solo_se_aperto si scrive solo se il conto non si chiude
-- p_nuovo   true = comanda nuova: se il tavolo ha già un conto aperto si unisce a quello
--
-- Risposta: { id, esito, nome, importo?, resta? }
--   ok            salvato
--   unito         il tavolo aveva già un conto: aggiunto lì
--   resta_aperto  soldi registrati, ma nel frattempo il conto era cresciuto: resta da pagare `resta`
--   resto         incassato più del dovuto (nel frattempo qualcuno ha tolto piatti o ha già pagato): `importo` da ridare
--   gia_chiuso    il conto era già chiuso o cancellato: niente da scrivere
--   dopo_chiusura come sopra, ma c'erano piatti nuovi: sono su un altro conto, `nome`
--                 (in questi due `importo` = soldi presi in più, da verificare)
CREATE OR REPLACE FUNCTION public.salva_comanda(
  p_op text, p_ordine jsonb, p_base jsonb DEFAULT NULL, p_incasso jsonb DEFAULT NULL, p_nuovo boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  v_id       uuid := (p_ordine ->> 'id')::uuid;
  v_base     jsonb := coalesce(p_base, '{}');
  v_risposta jsonb;
  o          ordini%ROWTYPE;
  a          ordini%ROWTYPE;
  v_trovato  boolean := false;
  v_aperto   boolean;
  v_esito    text := 'ok';
  v_nome     text := p_ordine ->> 'nome_cliente';
  v_carrello jsonb;
  v_uguale   boolean;
  v_tipo     text;
  v_valore   numeric;
  v_totale   numeric;
  v_pag      jsonb;
  v_status   text;
  v_resta    numeric;
  v_preso    numeric := coalesce((p_incasso ->> 'importo')::numeric, 0);
  v_solo_se  boolean := coalesce((p_incasso ->> 'solo_se_aperto')::boolean, false);
  v_extra    jsonb := '{}';
BEGIN
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Accesso riservato allo staff' USING ERRCODE = '42501';
  END IF;
  IF v_id IS NULL OR coalesce(p_op, '') = '' THEN
    RAISE EXCEPTION 'salva_comanda: id mancante' USING ERRCODE = '22023';
  END IF;

  -- Lo stesso salvataggio riprovato mentre il primo è ancora in corso aspetta, poi trova la risposta pronta
  PERFORM pg_advisory_xact_lock(hashtextextended('op:' || p_op, 0));
  SELECT risposta INTO v_risposta FROM ordini_operazioni WHERE op_id = p_op;
  IF FOUND THEN RETURN v_risposta; END IF;

  IF p_nuovo THEN
    IF EXISTS (SELECT 1 FROM tavoli WHERE nome = v_nome) THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('tavolo:' || v_nome, 0));
      SELECT * INTO o FROM ordini WHERE nome_cliente = v_nome AND status = 'IN_ATTESA'
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
      v_trovato := FOUND;
    END IF;
    IF NOT v_trovato THEN
      INSERT INTO ordini (id, nome_cliente, orario_ritiro, totale, status, carrello, sconto_tipo, sconto_valore)
      VALUES (v_id, v_nome, (p_ordine ->> 'orario_ritiro')::time, (p_ordine ->> 'totale')::numeric,
              coalesce(p_ordine ->> 'status', 'IN_ATTESA'), coalesce(p_ordine -> 'carrello', '[]'),
              p_ordine ->> 'sconto_tipo', (p_ordine ->> 'sconto_valore')::numeric)
      ON CONFLICT (id) DO NOTHING;
      v_risposta := jsonb_build_object('id', v_id, 'esito', 'ok', 'nome', v_nome);
      INSERT INTO ordini_operazioni (op_id, ordine_richiesto, ordine_id, risposta) VALUES (p_op, v_id, v_id, v_risposta);
      RETURN v_risposta;
    END IF;
    IF o.id <> v_id THEN v_esito := 'unito'; END IF;
    -- Tutto quello che arriva è nuovo, tranne il coperto se sul conto c'è già
    v_base := jsonb_build_object('nome_cliente', v_nome, 'carrello', coalesce((
      SELECT jsonb_agg(r) FROM jsonb_array_elements(p_ordine -> 'carrello') r
       WHERE r ->> 'nome' = 'COPERTO'
         AND EXISTS (SELECT 1 FROM jsonb_array_elements(o.carrello) s WHERE s ->> 'nome' = 'COPERTO')), '[]'));
  ELSE
    SELECT * INTO o FROM ordini WHERE id = v_id FOR UPDATE;
    v_trovato := FOUND;
    v_aperto := v_trovato AND (o.status = 'IN_ATTESA' OR coalesce(v_base ->> 'status', '') = 'COMPLETATO');
    IF NOT v_aperto THEN
      -- Forse quel conto prosegue su un altro ordine (unito all'apertura, o piatti arrivati dopo la chiusura)
      SELECT x.* INTO a FROM ordini x JOIN ordini_operazioni op ON op.ordine_id = x.id
       WHERE op.ordine_richiesto = v_id AND op.ordine_id <> v_id AND x.status = 'IN_ATTESA'
       ORDER BY op.created_at DESC LIMIT 1 FOR UPDATE OF x;
      IF FOUND THEN o := a; v_trovato := true; v_aperto := true; END IF;
    END IF;

    IF NOT v_aperto THEN
      -- Conto già chiuso o cancellato: si salvano solo i piatti nuovi, mai sul conto di chi è seduto adesso
      SELECT coalesce(jsonb_agg(r), '[]') INTO v_carrello
        FROM jsonb_array_elements(CASE WHEN p_ordine ? 'carrello'
          THEN private.unisci_carrello('[]', v_base -> 'carrello', p_ordine -> 'carrello') ELSE '[]' END) r
       WHERE r ->> 'nome' <> 'COPERTO';
      v_nome := CASE WHEN v_trovato AND (v_nome IS NULL OR v_nome = v_base ->> 'nome_cliente') THEN o.nome_cliente
                     ELSE coalesce(v_nome, v_base ->> 'nome_cliente', 'Conto') END;
      IF jsonb_array_length(v_carrello) = 0 THEN
        -- Soldi presi su un conto già chiuso: restano scritti lì e il client avvisa (forse hanno pagato due volte)
        IF v_preso > 0 THEN
          v_extra := jsonb_build_object('importo', v_preso);
          UPDATE ordini SET pagamenti = coalesce(pagamenti, '[]') || jsonb_build_array(p_incasso - 'solo_se_aperto')
           WHERE v_trovato AND id = o.id;
        END IF;
        v_risposta := jsonb_build_object('id', v_id, 'esito', 'gia_chiuso', 'nome', v_nome) || v_extra;
        INSERT INTO ordini_operazioni (op_id, ordine_richiesto, ordine_id, risposta) VALUES (p_op, v_id, v_id, v_risposta);
        RETURN v_risposta;
      END IF;
      v_status := coalesce(p_ordine ->> 'status', 'IN_ATTESA');
      IF v_status = 'IN_ATTESA' AND EXISTS (SELECT 1 FROM tavoli WHERE nome = v_nome) THEN
        PERFORM pg_advisory_xact_lock(hashtextextended('tavolo:' || v_nome, 0));
        IF EXISTS (SELECT 1 FROM ordini WHERE nome_cliente = v_nome AND status = 'IN_ATTESA') THEN
          v_nome := v_nome || ' (dopo la chiusura)';
        ELSE
          UPDATE tavoli SET status = 'OCCUPATO' WHERE nome = v_nome AND status IS DISTINCT FROM 'OCCUPATO';
        END IF;
      END IF;
      INSERT INTO ordini (nome_cliente, orario_ritiro, totale, status, carrello)
      VALUES (v_nome, coalesce((p_ordine ->> 'orario_ritiro')::time, o.orario_ritiro, localtime(0)),
              coalesce(private.totale_conto(v_carrello, NULL, NULL), 0), v_status, v_carrello)
      RETURNING * INTO a;
      IF v_preso > a.totale + 0.011 THEN
        v_extra := jsonb_build_object('importo', v_preso - a.totale);
        UPDATE ordini SET pagamenti = coalesce(pagamenti, '[]')
            || jsonb_build_array((p_incasso - 'solo_se_aperto') || jsonb_build_object('importo', v_preso - a.totale))
         WHERE v_trovato AND id = o.id;
      END IF;
      o := a;
      v_risposta := jsonb_build_object('id', o.id, 'esito', 'dopo_chiusura', 'nome', v_nome) || v_extra;
      INSERT INTO ordini_operazioni (op_id, ordine_richiesto, ordine_id, risposta) VALUES (p_op, v_id, o.id, v_risposta);
      RETURN v_risposta;
    END IF;
  END IF;

  -- Conto aperto: si applica la differenza
  v_uguale := private.carrello_quantita(o.carrello) = private.carrello_quantita(v_base -> 'carrello');
  v_carrello := CASE WHEN NOT p_ordine ? 'carrello' THEN o.carrello
                     WHEN v_uguale THEN p_ordine -> 'carrello'
                     ELSE private.unisci_carrello(o.carrello, v_base -> 'carrello', p_ordine -> 'carrello') END;

  v_tipo := o.sconto_tipo; v_valore := o.sconto_valore;
  IF p_ordine ? 'sconto_tipo' AND ((p_ordine ->> 'sconto_tipo') IS DISTINCT FROM (v_base ->> 'sconto_tipo')
     OR (p_ordine ->> 'sconto_valore')::numeric IS DISTINCT FROM (v_base ->> 'sconto_valore')::numeric) THEN
    v_tipo := p_ordine ->> 'sconto_tipo'; v_valore := (p_ordine ->> 'sconto_valore')::numeric;
  END IF;

  IF NOT (p_ordine ? 'carrello' OR p_ordine ? 'sconto_tipo') THEN
    v_totale := o.totale;
  ELSE
    -- Se nessun altro ha toccato il conto vale il totale già visto sullo schermo
    v_uguale := v_uguale AND p_ordine ? 'totale'
      AND v_tipo IS NOT DISTINCT FROM (CASE WHEN p_ordine ? 'sconto_tipo' THEN p_ordine ELSE v_base END) ->> 'sconto_tipo'
      AND v_valore IS NOT DISTINCT FROM ((CASE WHEN p_ordine ? 'sconto_tipo' THEN p_ordine ELSE v_base END) ->> 'sconto_valore')::numeric;
    v_totale := CASE WHEN v_uguale THEN (p_ordine ->> 'totale')::numeric
                     ELSE coalesce(private.totale_conto(v_carrello, v_tipo, v_valore), (p_ordine ->> 'totale')::numeric, o.totale) END;
  END IF;

  v_pag := coalesce(o.pagamenti, '[]');
  v_status := coalesce(p_ordine ->> 'status', o.status);
  SELECT v_totale - coalesce(sum((r ->> 'importo')::numeric), 0) INTO v_resta FROM jsonb_array_elements(v_pag) r;
  v_resta := v_resta - v_preso;
  IF p_incasso IS NOT NULL AND NOT v_solo_se THEN
    v_pag := v_pag || jsonb_build_array(p_incasso - 'solo_se_aperto');
  END IF;
  IF v_status = 'COMPLETATO' AND (p_incasso IS NOT NULL OR NOT p_ordine ? 'carrello') THEN
    IF v_resta > 0.011 THEN
      v_status := 'IN_ATTESA';
      v_esito := 'resta_aperto';
      v_extra := jsonb_build_object('importo', v_preso, 'resta', v_resta);
      IF v_solo_se THEN v_pag := v_pag || jsonb_build_array(p_incasso - 'solo_se_aperto'); END IF;
    END IF;
  END IF;
  IF p_incasso IS NOT NULL AND v_resta < -0.011 THEN
    v_esito := 'resto';
    v_extra := jsonb_build_object('importo', -v_resta);
  END IF;

  UPDATE ordini SET
    nome_cliente  = CASE WHEN p_ordine ? 'nome_cliente' AND v_nome IS DISTINCT FROM (v_base ->> 'nome_cliente') THEN v_nome ELSE nome_cliente END,
    orario_ritiro = CASE WHEN v_esito <> 'unito' THEN coalesce((p_ordine ->> 'orario_ritiro')::time, orario_ritiro) ELSE orario_ritiro END,
    totale = v_totale, status = v_status, carrello = v_carrello,
    sconto_tipo = v_tipo, sconto_valore = v_valore, pagamenti = v_pag
  WHERE id = o.id RETURNING * INTO o;

  v_risposta := jsonb_build_object('id', o.id, 'esito', v_esito, 'nome', o.nome_cliente) || v_extra;
  INSERT INTO ordini_operazioni (op_id, ordine_richiesto, ordine_id, risposta) VALUES (p_op, v_id, o.id, v_risposta);
  DELETE FROM ordini_operazioni WHERE created_at < now() - interval '30 days';
  RETURN v_risposta;
END $$;

REVOKE ALL ON FUNCTION private.riga_chiave(jsonb), private.carrello_quantita(jsonb),
  private.unisci_carrello(jsonb, jsonb, jsonb), private.totale_conto(jsonb, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.riga_chiave(jsonb), private.carrello_quantita(jsonb),
  private.unisci_carrello(jsonb, jsonb, jsonb), private.totale_conto(jsonb, text, numeric) TO authenticated;
REVOKE ALL ON FUNCTION public.salva_comanda(text, jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salva_comanda(text, jsonb, jsonb, jsonb, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
