package it.risto.cameriere;

import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.display.DisplayManager;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import rikka.shizuku.Shizuku;

/** Accende e spegne la schermata sul retro con i comandi di sistema (root, altrimenti Shizuku). */
final class Retro {
    private static final ExecutorService CODA = Executors.newSingleThreadExecutor();
    private static final String XIAOMI = "com.xiaomi.subscreencenter";

    private static volatile boolean avvisato;

    /** All'apertura dell'app: eventuali errori vanno segnalati di nuovo. */
    static void daCapo() {
        avvisato = false;
    }

    static void mostra(Context c) {
        Context app = c.getApplicationContext();
        int display = displayPosteriore(app);
        CODA.execute(() -> {
            // La schermata Xiaomi riparte da sola senza il suo launcher, e non ci copre più.
            String errore = esegui("am force-stop " + XIAOMI
                + " && sleep 0.3 && am start --display " + display + " -n " + app.getPackageName() + "/.RearActivity"
                + " && input -d " + display + " keyevent KEYCODE_WAKEUP");
            if (errore != null && !avvisato) {
                avvisato = true;
                avvisa(app, "Schermo dietro non avviato: " + errore);
            }
        });
    }

    static void nascondi(Context c) {
        int display = displayPosteriore(c.getApplicationContext());
        RearActivity.chiudi();
        CODA.execute(() -> esegui("am force-stop " + XIAOMI + "; sleep 0.3; "
            + "am start --display " + display + " -n " + XIAOMI + "/.SubScreenLauncher || "
            + "am start --display " + display + " -n " + XIAOMI + "/.subscreenlauncher.SubScreenLauncherActivity"));
    }

    static void sveglia(Context c) {
        int display = displayPosteriore(c.getApplicationContext());
        CODA.execute(() -> esegui("input -d " + display + " keyevent KEYCODE_WAKEUP"));
    }

    private static int displayPosteriore(Context c) {
        DisplayManager dm = c.getSystemService(DisplayManager.class);
        for (Display d : dm.getDisplays()) {
            if (d.getDisplayId() != Display.DEFAULT_DISPLAY) return d.getDisplayId();
        }
        return 1; // Xiaomi 17 Pro / Pro Max
    }

    /** null se riuscito, altrimenti il motivo. */
    private static String esegui(String comando) {
        String conRoot;
        try {
            conRoot = attendi(Runtime.getRuntime().exec(new String[]{"su", "-c", comando}));
        } catch (Exception e) {
            conRoot = "root non disponibile";
        }
        if (conRoot == null) return null;
        try {
            if (!Shizuku.pingBinder()) return conRoot + " (Shizuku non avviato)";
            if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
                Shizuku.requestPermission(1);
                return "consenti Girasole App in Shizuku, poi esci e rientra nell'app";
            }
            Method m = Shizuku.class.getDeclaredMethod("newProcess", String[].class, String[].class, String.class);
            m.setAccessible(true);
            return attendi((Process) m.invoke(null, new String[]{"sh", "-c", comando}, null, null));
        } catch (Exception e) {
            return "Shizuku: " + e.getMessage();
        }
    }

    private static String attendi(Process p) throws Exception {
        // Non waitFor(tempo): il processo di Shizuku risponde "process hasn't exited" invece di aspettare.
        Thread attesa = new Thread(() -> {
            try {
                p.waitFor();
            } catch (Exception ignorata) {
                // interrotta: scaduto il tempo
            }
        });
        attesa.start();
        attesa.join(TimeUnit.SECONDS.toMillis(20));
        if (attesa.isAlive()) {
            p.destroy();
            return "nessuna risposta (permesso non concesso?)";
        }
        if (p.exitValue() == 0) return null;
        InputStream in = p.getErrorStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[512];
        for (int n; out.size() < 2000 && (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        String testo = out.toString().trim();
        return testo.isEmpty() ? "errore " + p.exitValue() : testo;
    }

    private static void avvisa(Context c, String testo) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(c, testo, Toast.LENGTH_LONG).show());
    }
}
