package it.risto.cameriere;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Dove la fotocamera scrive la foto scattata dalla pagina: un file nella cache, non finisce in galleria. */
public class FotoProvider extends ContentProvider {
    /** Cancella le foto di prima e prepara l'indirizzo di una nuova. */
    static Uri nuova(Context c) {
        File[] vecchie = cartella(c).listFiles();
        if (vecchie != null) for (File f : vecchie) f.delete();
        return Uri.parse("content://" + c.getPackageName() + ".foto/foto_" + System.currentTimeMillis() + ".jpg");
    }

    static boolean scattata(Context c, Uri u) {
        return new File(cartella(c), String.valueOf(u.getLastPathSegment())).length() > 0;
    }

    private static File cartella(Context c) {
        File d = new File(c.getCacheDir(), "foto");
        d.mkdirs();
        return d;
    }

    private File file(Uri u) throws FileNotFoundException {
        String nome = u.getLastPathSegment();
        if (nome == null || !nome.matches("foto_\\d+\\.jpg")) throw new FileNotFoundException();
        return new File(cartella(getContext()), nome);
    }

    @Override
    public ParcelFileDescriptor openFile(Uri u, String modo) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.parseMode(modo));
    }

    @Override
    public Cursor query(Uri u, String[] colonne, String s, String[] a, String o) {
        String[] c = colonne != null ? colonne : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor righe = new MatrixCursor(c, 1);
        try {
            File f = file(u);
            Object[] r = new Object[c.length];
            for (int i = 0; i < c.length; i++) {
                if (OpenableColumns.DISPLAY_NAME.equals(c[i])) r[i] = f.getName();
                else if (OpenableColumns.SIZE.equals(c[i])) r[i] = f.length();
            }
            righe.addRow(r);
        } catch (FileNotFoundException e) { /* nessuna riga */ }
        return righe;
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "image/jpeg"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
