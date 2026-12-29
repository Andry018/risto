package it.risto.cameriere;

import android.os.Handler;
import android.os.Looper;

/** Ultimo stato ricevuto dalla pagina, in memoria: lo legge la schermata sul retro. */
final class Stato {
    /** Carrello completo (JSON da lib/schermoDietro.ts); null se il gestionale online non lo manda. */
    static volatile String carrello;
    /** Riassunto (tavolo, totale, ultima aggiunta) usato finché non arriva il carrello completo. */
    static volatile String riassunto;

    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static Runnable ascoltatore;

    static void ascolta(Runnable r) {
        ascoltatore = r;
    }

    static void cambiato() {
        MAIN.post(() -> {
            if (ascoltatore != null) ascoltatore.run();
        });
    }
}
