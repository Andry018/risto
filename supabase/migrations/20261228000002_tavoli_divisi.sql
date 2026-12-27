-- Tavoli grandi divisi in due: "Tavolo 6" diventa "Tavolo 6A" e gli nasce accanto "Tavolo 6B".
-- La riga del tavolo grande resta e cambia nome, così prenotazioni, conti e stampe continuano a funzionare
-- come per ogni altro tavolo. Riunendoli la metà B sparisce e la A riprende nome e forma di prima.

-- Nome del tavolo intero: presente su tutte e due le metà, vuoto sui tavoli non divisi
ALTER TABLE public.tavoli ADD COLUMN IF NOT EXISTS nome_intero text;
-- Solo sulla metà B: l'altra metà
ALTER TABLE public.tavoli ADD COLUMN IF NOT EXISTS diviso_da uuid REFERENCES public.tavoli(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS tavoli_diviso_da_idx ON public.tavoli (diviso_da) WHERE diviso_da IS NOT NULL;

-- Un tavolo è in uso se è occupato o se ha una comanda aperta (gli ordini si legano al tavolo col nome)
CREATE OR REPLACE FUNCTION private.tavolo_in_uso(t public.tavoli) RETURNS boolean
LANGUAGE sql STABLE SET search_path = public, pg_catalog AS $$
  SELECT t.status = 'OCCUPATO' OR EXISTS (SELECT 1 FROM ordini WHERE nome_cliente = t.nome AND status = 'IN_ATTESA')
$$;

-- Esiti: ok | non_trovato | gia_diviso | piccolo | occupato | nome_usato
CREATE OR REPLACE FUNCTION public.dividi_tavolo(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_catalog AS $$
DECLARE
  t      tavoli;
  v_base text;
  v_b    uuid;
BEGIN
  SELECT * INTO t FROM tavoli WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('esito', 'non_trovato'); END IF;
  IF t.nome_intero IS NOT NULL THEN RETURN jsonb_build_object('esito', 'gia_diviso'); END IF;
  IF t.shape IS DISTINCT FROM 'RECTANGLE' THEN RETURN jsonb_build_object('esito', 'piccolo'); END IF;
  IF private.tavolo_in_uso(t) THEN RETURN jsonb_build_object('esito', 'occupato', 'nome', t.nome); END IF;

  -- "Tavolo 6" -> 6A e 6B; un nome senza numero ("Sala feste") -> "Sala feste A"
  v_base := trim(t.nome) || CASE WHEN trim(t.nome) ~ '[0-9]$' THEN '' ELSE ' ' END;
  IF EXISTS (SELECT 1 FROM tavoli WHERE id <> t.id AND lower(trim(nome)) IN (lower(v_base || 'A'), lower(v_base || 'B'))) THEN
    RETURN jsonb_build_object('esito', 'nome_usato');
  END IF;

  UPDATE tavoli SET nome = v_base || 'A', shape = 'SQUARE', nome_intero = t.nome WHERE id = t.id;
  -- Sulla mappa un quadrato è largo metà di un rettangolo (8,7%): i due stanno dove c'era il tavolo grande
  INSERT INTO tavoli (nome, x, y, clienti, status, shape, sala, nome_intero, diviso_da)
  VALUES (v_base || 'B', t.x + 9, t.y, 0, 'LIBERO', 'SQUARE', t.sala, t.nome, t.id)
  RETURNING id INTO v_b;
  RETURN jsonb_build_object('esito', 'ok', 'id', t.id, 'altro', v_b);
END $$;

-- Si può chiamare con l'una o l'altra metà. Esiti: ok | non_trovato | non_diviso | occupato | nome_usato
CREATE OR REPLACE FUNCTION public.riunisci_tavolo(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_catalog AS $$
DECLARE
  a tavoli;
  b tavoli;
BEGIN
  -- Prima sempre la A, poi la B: due dispositivi insieme non si bloccano a vicenda
  SELECT * INTO a FROM tavoli WHERE id = coalesce((SELECT diviso_da FROM tavoli WHERE id = p_id), p_id) FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('esito', 'non_trovato'); END IF;
  SELECT * INTO b FROM tavoli WHERE diviso_da = a.id FOR UPDATE;
  IF NOT FOUND OR a.nome_intero IS NULL THEN RETURN jsonb_build_object('esito', 'non_diviso'); END IF;
  IF private.tavolo_in_uso(a) THEN RETURN jsonb_build_object('esito', 'occupato', 'nome', a.nome); END IF;
  IF private.tavolo_in_uso(b) THEN RETURN jsonb_build_object('esito', 'occupato', 'nome', b.nome); END IF;
  IF EXISTS (SELECT 1 FROM tavoli WHERE id NOT IN (a.id, b.id) AND lower(trim(nome)) = lower(trim(a.nome_intero))) THEN
    RETURN jsonb_build_object('esito', 'nome_usato');
  END IF;

  -- Le prenotazioni della B passano al tavolo intero, altrimenti resterebbero senza tavolo
  UPDATE prenotazioni SET tavolo_id = a.id WHERE tavolo_id = b.id;
  DELETE FROM tavoli WHERE id = b.id;
  UPDATE tavoli SET nome = a.nome_intero, shape = 'RECTANGLE', nome_intero = NULL WHERE id = a.id;
  RETURN jsonb_build_object('esito', 'ok', 'id', a.id);
END $$;

REVOKE ALL ON FUNCTION private.tavolo_in_uso(public.tavoli) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.tavolo_in_uso(public.tavoli) TO authenticated;
REVOKE ALL ON FUNCTION public.dividi_tavolo(uuid), public.riunisci_tavolo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dividi_tavolo(uuid), public.riunisci_tavolo(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
