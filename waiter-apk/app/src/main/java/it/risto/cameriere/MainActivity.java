package it.risto.cameriere;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/** Il telefono del cameriere: la stessa pagina /waiter della web app, più il carrello sul retro. */
public class MainActivity extends Activity {
    private static final String HOST = "gestionale.90-minuti.it";
    private static final String INIZIO = "https://" + HOST + "/waiter";

    /**
     * Accende nella pagina il canale "schermo posteriore" già esistente e ne intercetta l'invio,
     * così il retro mostra tavolo e totale anche se il gestionale online non manda il carrello completo.
     */
    private static final String AGGANCIO =
        "(function(){if(location.hostname!=='" + HOST + "')return;"
        + "try{localStorage.setItem('risto_rear_screen','outerview')}catch(e){}"
        + "if(window.__retro)return;window.__retro=1;var f=window.fetch;"
        + "window.fetch=function(u,o){if(String(u).indexOf('127.0.0.1:8790')>-1){"
        + "if(o&&o.body)RistoNativo.riassunto(String(o.body));"
        + "return Promise.resolve(new Response('{}',{status:200}))}"
        + "return f.apply(window,arguments)}})()";

    private static final long CONTROLLO_MS = 6000;

    private static final int SCELTA_FOTO = 1;

    private WebView web;
    /** La pagina aspetta una foto: va sempre risposto, anche se si annulla, sennò il pulsante resta morto. */
    private ValueCallback<Uri[]> attesaFoto;
    private Uri fotoScattata;
    private final Handler orologio = new Handler(Looper.getMainLooper());
    /** Se lo sfondo Xiaomi si riprende il retro mentre l'app è aperta, lo rimette il carrello. */
    private final Runnable controllo = new Runnable() {
        @Override
        public void run() {
            if (!RearActivity.visibile()) Retro.mostra(MainActivity.this);
            orologio.postDelayed(this, CONTROLLO_MS);
        }
    };

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle stato) {
        super.onCreate(stato);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout radice = new FrameLayout(this);
        radice.setOnApplyWindowInsetsListener((View v, WindowInsets w) -> {
            Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        });
        setContentView(radice);
        creaPagina(radice);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void creaPagina(FrameLayout radice) {
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Ponte(), "RistoNativo");
        web.setWebChromeClient(new WebChromeClient() {
            private long ultimoAvviso;

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> risposta, FileChooserParams p) {
                rispondiFoto(null);
                attesaFoto = risposta;
                try {
                    if (p.isCaptureEnabled()) {
                        fotoScattata = FotoProvider.nuova(MainActivity.this);
                        startActivityForResult(new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                            .putExtra(MediaStore.EXTRA_OUTPUT, fotoScattata)
                            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION), SCELTA_FOTO);
                    } else {
                        startActivityForResult(p.createIntent(), SCELTA_FOTO);
                    }
                } catch (Exception e) {
                    rispondiFoto(null);
                    Toast.makeText(MainActivity.this, "Impossibile aprire " + (p.isCaptureEnabled() ? "la fotocamera" : "le foto"), Toast.LENGTH_LONG).show();
                }
                return true;
            }

            /** Gli errori di rete della pagina a schermo: senza PC è l'unico modo di leggerli. */
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                String t = m.message();
                long ora = System.currentTimeMillis();
                if (m.messageLevel() == ConsoleMessage.MessageLevel.ERROR && ora - ultimoAvviso > 8000
                        && t.matches("(?is).*(fetch|network|timeout|timed out|websocket|ERR_|CORS).*")) {
                    ultimoAvviso = ora;
                    Toast.makeText(MainActivity.this, "Errore di rete: " + t.substring(0, Math.min(t.length(), 200)), Toast.LENGTH_LONG).show();
                }
                return false;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView v, String url, Bitmap icona) {
                v.evaluateJavascript(AGGANCIO, null);
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                v.evaluateJavascript(AGGANCIO, null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Impossibile aprire il collegamento", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                v.loadDataWithBaseURL(null, "<body style='background:#000;color:#fff;font:20px sans-serif;text-align:center;padding-top:40%'>"
                    + "Gestionale non raggiungibile<br><small>" + TextUtils.htmlEncode(e.getDescription() + " (" + e.getErrorCode() + ")")
                    + "</small><br><br><a style='color:#CFA055' href='" + INIZIO + "'>Riprova</a></body>",
                    "text/html", "utf-8", null);
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                radice.removeView(v);
                v.destroy();
                creaPagina(radice);
                return true;
            }
        });
        radice.addView(web);
        web.loadUrl(INIZIO);
    }

    private void rispondiFoto(Uri[] foto) {
        ValueCallback<Uri[]> r = attesaFoto;
        attesaFoto = null;
        fotoScattata = null;
        if (r != null) r.onReceiveValue(foto);
    }

    @Override
    protected void onActivityResult(int richiesta, int esito, Intent dati) {
        if (richiesta != SCELTA_FOTO) {
            super.onActivityResult(richiesta, esito, dati);
            return;
        }
        if (fotoScattata == null) rispondiFoto(WebChromeClient.FileChooserParams.parseResult(esito, dati));
        else rispondiFoto(esito == RESULT_OK && FotoProvider.scattata(this, fotoScattata) ? new Uri[]{fotoScattata} : null);
    }

    private final class Ponte {
        private int pezzi;

        @JavascriptInterface
        public void carrello(String json) {
            boolean nuovo = !json.equals(Stato.carrello);
            Stato.carrello = json;
            Stato.cambiato();
            if (nuovo) Retro.sveglia(MainActivity.this);
        }

        @JavascriptInterface
        public void riassunto(String json) {
            boolean nuovo = !json.equals(Stato.riassunto);
            Stato.riassunto = json;
            Stato.cambiato();
            if (nuovo && Stato.carrello == null) Retro.sveglia(MainActivity.this);
        }
    }

    @Override
    protected void onStart() {
        super.onStart();
        Retro.daCapo();
        Retro.mostra(this);
        orologio.postDelayed(controllo, CONTROLLO_MS);
    }

    @Override
    protected void onStop() {
        super.onStop();
        orologio.removeCallbacks(controllo);
        if (!isChangingConfigurations()) Retro.nascondi(this);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);
    }
}
