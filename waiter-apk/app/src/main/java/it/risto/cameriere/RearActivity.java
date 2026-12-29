package it.risto.cameriere;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * Carrello sullo schermo posteriore (976×596; i primi 296 px a sinistra sono coperti dalle fotocamere).
 * Le misure sono in pixel di quel pannello, scalate sullo schermo reale.
 */
public class RearActivity extends Activity {
    private static final int ORO = Color.rgb(0xCF, 0xA0, 0x55);
    private static final int VERDE = Color.rgb(0x34, 0xD3, 0x99);
    private static final int GRIGIO = Color.rgb(0x9C, 0xA3, 0xAF);
    private static final int ROSSO = Color.rgb(0xF8, 0x71, 0x71);

    private static WeakReference<RearActivity> aperta = new WeakReference<>(null);

    private float scala = 1;
    private LinearLayout testa;
    private LinearLayout lista;
    private ScrollView scorri;
    private String ultimo;

    private static volatile boolean visibile;

    static boolean visibile() {
        return visibile;
    }

    @Override
    protected void onStart() {
        super.onStart();
        visibile = true;
    }

    @Override
    protected void onStop() {
        visibile = false;
        super.onStop();
    }

    static void chiudi() {
        RearActivity a = aperta.get();
        if (a != null) a.finish();
    }

    @Override
    protected void onCreate(Bundle stato) {
        super.onCreate(stato);
        aperta = new WeakReference<>(this);
        setShowWhenLocked(true);
        setTurnScreenOn(true);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setDecorFitsSystemWindows(false);
        getWindow().getAttributes().layoutInDisplayCutoutMode =
            WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;

        Rect r = getWindowManager().getCurrentWindowMetrics().getBounds();
        scala = r.height() / 596f;

        LinearLayout radice = new LinearLayout(this);
        radice.setOrientation(LinearLayout.VERTICAL);
        radice.setBackgroundColor(Color.BLACK);
        radice.setPadding(Math.round(r.width() * 312f / 976f), px(28), px(36), px(20));

        testa = new LinearLayout(this);
        testa.setOrientation(LinearLayout.VERTICAL);
        lista = new LinearLayout(this);
        lista.setOrientation(LinearLayout.VERTICAL);
        scorri = new ScrollView(this);
        scorri.setVerticalScrollBarEnabled(false);
        scorri.addView(lista);

        radice.addView(testa);
        radice.addView(scorri, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(radice);
    }

    @Override
    protected void onResume() {
        super.onResume();
        Stato.ascolta(this::disegna);
        ultimo = null;
        disegna();
    }

    @Override
    protected void onDestroy() {
        if (aperta.get() == this) {
            Stato.ascolta(null);
            aperta.clear();
        }
        super.onDestroy();
    }

    private void disegna() {
        String carrello = Stato.carrello;
        String dati = carrello != null ? carrello : Stato.riassunto;
        if (dati != null && dati.equals(ultimo)) return;
        ultimo = dati;
        testa.removeAllViews();
        lista.removeAllViews();
        try {
            if (carrello != null) disegnaCarrello(new JSONObject(carrello));
            else if (dati != null) disegnaRiassunto(new JSONObject(dati));
            else attesa();
        } catch (Exception e) {
            attesa();
        }
    }

    private void attesa() {
        testa.addView(testo("Il Girasole", 64, ORO, true));
        testa.addView(testo("Scegli un tavolo", 34, GRIGIO, false));
    }

    private void disegnaRiassunto(JSONObject o) {
        if ("idle".equals(o.optString("kind"))) {
            attesa();
            return;
        }
        testa.addView(testo(o.optString("top"), 52, ORO, true));
        testa.addView(testo(o.optString("main"), 84, Color.WHITE, true));
        testa.addView(testo(o.optString("bottom"), 34, GRIGIO, false));
    }

    private void disegnaCarrello(JSONObject o) throws Exception {
        if (o.isNull("tavolo")) {
            attesa();
            return;
        }
        testa.addView(riga(testo(o.optString("tavolo"), 46, ORO, true), testo(o.optString("totale"), 52, Color.WHITE, true)));
        int daInviare = o.optInt("daInviare");
        testa.addView(testo(o.optInt("coperti") + " coperti" + (daInviare > 0 ? " · " + daInviare + " da inviare" : ""),
            27, daInviare > 0 ? VERDE : GRIGIO, false));
        String allergie = o.optString("allergie");
        if (!allergie.isEmpty()) testa.addView(testo("Allergie: " + allergie, 29, ROSSO, true));
        View linea = new View(this);
        linea.setBackgroundColor(Color.DKGRAY);
        LinearLayout.LayoutParams l = new LinearLayout.LayoutParams(-1, Math.max(1, px(2)));
        l.setMargins(0, px(10), 0, px(6));
        testa.addView(linea, l);

        JSONArray righe = o.getJSONArray("righe");
        String uscita = "";
        boolean piuUscite = o.optBoolean("piuUscite");
        for (int i = 0; i < righe.length(); i++) {
            JSONObject x = righe.getJSONObject(i);
            String u = x.optString("uscita");
            if (piuUscite && !u.isEmpty() && !u.equals(uscita)) {
                uscita = u;
                lista.addView(testo(u + "ª uscita", 26, ORO, true));
            }
            int colore = x.optBoolean("nuovo") ? VERDE : Color.WHITE;
            lista.addView(riga(testo(x.optInt("qta") + "× " + x.optString("nome"), 34, colore, false),
                testo(x.optString("prezzo"), 30, GRIGIO, false)));
            String dettagli = x.optString("dettagli");
            if (!dettagli.isEmpty()) lista.addView(testo(dettagli, 25, GRIGIO, false));
        }
        if (righe.length() == 0) lista.addView(testo("Ancora niente", 30, GRIGIO, false));
        scorri.post(() -> scorri.fullScroll(View.FOCUS_DOWN));
    }

    private View riga(TextView sinistra, TextView destra) {
        LinearLayout r = new LinearLayout(this);
        r.addView(sinistra, new LinearLayout.LayoutParams(0, -2, 1));
        destra.setGravity(Gravity.END);
        destra.setPadding(px(12), 0, 0, 0);
        r.addView(destra);
        return r;
    }

    private TextView testo(String s, int misura, int colore, boolean grassetto) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(colore);
        t.setTextSize(TypedValue.COMPLEX_UNIT_PX, misura * scala);
        if (grassetto) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private int px(int v) {
        return Math.round(v * scala);
    }
}
