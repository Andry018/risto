-- Conto pagato a pezzi: ogni pagamento (per piatto, alla romana, saldo) resta scritto sull'ordine aperto,
-- così un tablet spento a metà divisione non fa perdere chi ha già pagato.
-- Elemento: { id, importo, metodo: 'contanti'|'carta', at, righe?: [{ k, unita, quota? }], restanti? }
ALTER TABLE public.ordini ADD COLUMN IF NOT EXISTS pagamenti jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 'asporto' = ordine da ritirare. NULL = tavolo o conto con nome.
ALTER TABLE public.ordini ADD COLUMN IF NOT EXISTS tipo text;
ALTER TABLE public.ordini DROP CONSTRAINT IF EXISTS ordini_tipo_check;
ALTER TABLE public.ordini ADD CONSTRAINT ordini_tipo_check CHECK (tipo IS NULL OR tipo = 'asporto');

NOTIFY pgrst, 'reload schema';
