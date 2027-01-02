package de.lroeseler.omegasim;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.plugin.WebView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * SELBSTAKTUALISIERUNG DER WEB-APP, ohne die APK neu zu installieren.
 *
 * BESTELLT: "Ich will, dass ich die App einfach updaten kann ohne die APK neu installieren zu
 * muessen." Die APK bringt eine Fassung von index.html mit (assets/public). Neuere Fassungen
 * kommen von GitHub Pages: app-update.json nennt Version, Dateien und SHA-256. Geladen wird nur,
 * was sich geaendert hat; alles andere wird aus der laufenden Fassung kopiert. Danach zeigt die
 * WebView auf den neuen Ordner - ueber genau den Weg, den Capacitor dafuer hat
 * (CapWebViewSettings/serverBasePath, beim Start von Bridge gelesen).
 *
 * DIE HERKUNFT BLEIBT https://localhost. Damit bleiben localStorage, gemerkte Autos, Rekorde
 * und alle Einstellungen ueber jede Aktualisierung erhalten.
 *
 * DER RUECKFALL ist der wichtigste Teil. Die neue Fassung muss sich binnen WACHHUND_MS mit
 * bestaetigen() melden. Tut sie das nicht (Syntaxfehler, weisser Schirm), schaltet der Wachhund
 * zurueck; und wurde die App vorher beendet, macht es beimStart() beim naechsten Oeffnen.
 * Ohne das waere ein einziger kaputter Push eine App, die man neu installieren muss - genau das,
 * was vermieden werden sollte.
 *
 * Eine neue APK setzt das alles von selbst zurueck: Bridge.isNewBinary() leert den Pfad, und
 * die mitgelieferte Fassung gilt wieder, bis die naechste Aktualisierung kommt.
 */
@CapacitorPlugin(name = "OmegaUpdate")
public class OmegaUpdatePlugin extends Plugin {

    /** Muss zu APK_STUFE in tools/app_update.py passen. Hochzaehlen, wenn index.html neue
     *  native Faehigkeiten braucht - dann meldet pruefen() "neue APK noetig". */
    static final int APK_STUFE = 2;

    static final String QUELLE = "https://luuke42.github.io/omegasim/";
    static final String QUELLE_ERSATZ = "https://raw.githubusercontent.com/Luuke42/omegasim/main/";
    static final int MAX_DATEI_VERSUCHE = 6;
    static final String PREFS = "OmegaUpdate";
    static final String K_OFFEN = "offen";            // umgeschaltet, noch nicht bestaetigt
    static final String K_OFFEN_VERSION = "offenVersion";
    static final String K_VORHER = "vorher";          // Pfad davor, "" = mitgeliefert
    static final String K_ZURUECK = "zurueckgerollt"; // Version, die verworfen wurde
    static final long WACHHUND_MS = 25000;

    private volatile boolean laeuft = false;
    private volatile boolean abbruch = false;
    private final Handler haupt = new Handler(Looper.getMainLooper());

    // ---- Beim Start, VOR Bridge ----------------------------------------------------------

    static void beimStart(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String offen = p.getString(K_OFFEN, "");
        if (!offen.isEmpty()) {
            // Der letzte Lauf hat umgeschaltet und nie bestaetigt: verwerfen.
            setzePfad(ctx, p.getString(K_VORHER, ""));
            p.edit().putString(K_OFFEN, "").putString(K_ZURUECK, p.getString(K_OFFEN_VERSION, "?")).apply();
        }
    }

    static void setzePfad(Context ctx, String pfad) {
        ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE)
            .edit().putString(WebView.CAP_SERVER_PATH, pfad == null ? "" : pfad).apply();
    }

    /** Der Ordner, aus dem die WebView gerade liest; "" heisst: mitgeliefert (assets/public). */
    static String aktiverPfad(Context ctx) {
        String p = ctx.getSharedPreferences(WebView.WEBVIEW_PREFS_NAME, Context.MODE_PRIVATE)
            .getString(WebView.CAP_SERVER_PATH, "");
        if (p == null || p.isEmpty() || !new File(p).isDirectory()) return "";
        return p;
    }

    /** Eine Datei der laufenden Fassung lesen, egal ob mitgeliefert oder geladen. */
    static InputStream oeffneAktiv(Context ctx, String rel) throws IOException {
        String pfad = aktiverPfad(ctx);
        if (pfad.isEmpty()) return ctx.getAssets().open("public/" + rel);
        return new FileInputStream(new File(pfad, rel));
    }

    static JSONObject aktivesVerzeichnis(Context ctx) {
        try (InputStream in = oeffneAktiv(ctx, "app-update.json")) {
            return new JSONObject(new String(lies(in), StandardCharsets.UTF_8));
        } catch (Exception e) {
            return null;
        }
    }

    // ---- Methoden fuer die Web-App -----------------------------------------------------

    @PluginMethod
    public void stand(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSObject r = new JSObject();
        r.put("apkStufe", APK_STUFE);
        r.put("quelle", QUELLE);
        try {
            PackageInfo pi = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            r.put("apkVersion", pi.versionName);
            r.put("apkCode", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
        } catch (Exception e) {
            r.put("apkVersion", "?");
        }
        String pfad = aktiverPfad(ctx);
        r.put("eingebaut", pfad.isEmpty());
        JSONObject v = aktivesVerzeichnis(ctx);
        r.put("aktiv", v == null ? "" : v.optString("version", ""));
        r.put("offen", p.getString(K_OFFEN, ""));
        r.put("zurueckgerollt", p.getString(K_ZURUECK, ""));
        call.resolve(r);
    }

    /** Fragt die Quelle ab und sagt, ob und wie viel zu laden waere. Laedt nichts. */
    @PluginMethod
    public void pruefen(PluginCall call) {
        final String quelle = quelle(call);
        new Thread(() -> {
            try {
                JSONObject neu = holeVerzeichnisMitErsatz(quelle);
                Map<String, String> alt = hashes(aktivesVerzeichnis(getContext()));
                JSONArray d = neu.getJSONArray("dateien");
                java.util.Set<String> perfAutos = perfAutoSatz(d);
                long bytes = 0;
                int n = 0;
                for (int i = 0; i < d.length(); i++) {
                    JSONObject e = d.getJSONObject(i);
                    String rel = e.getString("p");
                    if (ueberspringeDesktopAuto(rel, perfAutos)) continue;
                    if (!e.getString("h").equals(alt.get(rel))) {
                        bytes += e.optLong("g", 0);
                        n++;
                    }
                }
                JSObject r = new JSObject();
                r.put("version", neu.optString("version", ""));
                r.put("apk", neu.optInt("apk", 1));
                r.put("apkNoetig", neu.optInt("apk", 1) > APK_STUFE);
                r.put("dateien", n);
                r.put("bytes", bytes);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Keine Verbindung zur Update-Quelle: " + e.getMessage());
            }
        }, "OmegaUpdate-pruefen").start();
    }

    /** Laedt die neue Fassung, prueft jede Datei und schaltet um. Die Seite laedt danach neu. */
    @PluginMethod
    public void laden(PluginCall call) {
        if (laeuft) {
            call.reject("Es laeuft schon eine Aktualisierung.");
            return;
        }
        laeuft = true;
        abbruch = false;
        final String quelle = quelle(call);
        new Thread(() -> {
            File staging = null;
            wachHalten(true);
            try {
                Context ctx = getContext();
                JSONObject neu = holeVerzeichnisMitErsatz(quelle);
                if (neu.optInt("apk", 1) > APK_STUFE) {
                    throw new IOException("Diese Fassung braucht eine neuere APK.");
                }
                String version = neu.getString("version");
                String vSauber = version.replaceAll("[^0-9A-Za-z._-]", "_");
                Map<String, String> alt = hashes(aktivesVerzeichnis(ctx));
                File wurzel = new File(ctx.getFilesDir(), "www");
                // v2.1.46: Fortsetzbarer Staging-Ordner statt bei jedem DNS-/WLAN-Aussetzer alles zu loeschen.
                staging = new File(wurzel, ".staging-" + vSauber);
                if (!staging.isDirectory() && !staging.mkdirs()) throw new IOException("Ordner nicht anlegbar: " + staging);
                JSONArray d = neu.getJSONArray("dateien");
                java.util.Set<String> perfAutos = perfAutoSatz(d);
                long gesamt = 0, fertig = 0;
                for (int i = 0; i < d.length(); i++) {
                    JSONObject e = d.getJSONObject(i);
                    if (!ueberspringeDesktopAuto(e.getString("p"), perfAutos)) gesamt += e.optLong("g", 0);
                }
                for (int i = 0; i < d.length(); i++) {
                    if (abbruch) throw new IOException("Vom Nutzer abgebrochen.");
                    JSONObject e = d.getJSONObject(i);
                    String rel = e.getString("p");
                    if (ueberspringeDesktopAuto(rel, perfAutos)) continue;
                    if (rel.contains("..") || rel.startsWith("/")) throw new IOException("Unzulaessiger Pfad: " + rel);
                    String soll = e.getString("h");
                    File f = new File(staging, rel);
                    File eltern = f.getParentFile();
                    if (eltern != null && !eltern.isDirectory() && !eltern.mkdirs()) throw new IOException("Ordner: " + eltern);
                    boolean ok = false;
                    // 1. Bereits im Staging vollstaendig mit passender SHA-256 vorhanden (Resume nach Unterbrechung!)
                    if (f.isFile() && f.length() == e.optLong("g", -1)) {
                        try { ok = soll.equals(sha256Datei(f)); } catch (IOException ign) { ok = false; }
                    }
                    // 2. Unveraendert: aus der laufenden Fassung kopieren statt laden.
                    if (!ok && soll.equals(alt.get(rel))) {
                        try (InputStream in = oeffneAktiv(ctx, rel)) {
                            ok = soll.equals(schreibe(in, f));
                        } catch (IOException ignoriert) {
                            ok = false;
                        }
                    }
                    // 3. Herunterladen mit bis zu 4 Versuchen, Backoff und automatischem Spiegel-Wechsel.
                    if (!ok) {
                        ladeDateiMitWiederholung(quelle, rel, version, soll, f);
                    }
                    fertig += e.optLong("g", 0);
                    JSObject fo = new JSObject();
                    fo.put("fertig", fertig);
                    fo.put("gesamt", gesamt);
                    fo.put("datei", rel);
                    notifyListeners("fortschritt", fo);
                }
                try (OutputStream out = new FileOutputStream(new File(staging, "app-update.json"))) {
                    out.write(neu.toString().getBytes(StandardCharsets.UTF_8));
                }
                File ziel = new File(wurzel, vSauber + "-" + System.currentTimeMillis());
                if (!staging.renameTo(ziel)) throw new IOException("Staging nicht umbenennbar: " + ziel);
                final String neuPfad = ziel.getAbsolutePath();
                SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                p.edit()
                    .putString(K_VORHER, aktiverPfad(ctx))
                    .putString(K_OFFEN, neuPfad)
                    .putString(K_OFFEN_VERSION, version)
                    .putString(K_ZURUECK, "")
                    .apply();
                setzePfad(ctx, neuPfad);
                JSObject r = new JSObject();
                r.put("version", version);
                call.resolve(r);
                // Kurz warten, damit die Antwort noch ankommt, dann umschalten.
                haupt.postDelayed(() -> getBridge().setServerBasePath(neuPfad), 400);
                haupt.postDelayed(() -> wachhund(neuPfad), WACHHUND_MS);
            } catch (Exception e) {
                // Staging nur bei manuellem Abbruch aufraeumen; bei Netzfehlern fuer sofortiges Resume behalten.
                if (abbruch && staging != null) loesche(staging);
                call.reject("Aktualisierung abgebrochen: " + e.getMessage());
            } finally {
                wachHalten(false);
                laeuft = false;
            }
        }, "OmegaUpdate-laden").start();
    }

    private void wachhund(String pfad) {
        Context ctx = getContext();
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!pfad.equals(p.getString(K_OFFEN, ""))) return;  // bestaetigt
        String vorher = p.getString(K_VORHER, "");
        p.edit().putString(K_OFFEN, "").putString(K_ZURUECK, p.getString(K_OFFEN_VERSION, "?")).apply();
        setzePfad(ctx, vorher);
        if (vorher.isEmpty()) getBridge().setServerAssetPath("public");
        else getBridge().setServerBasePath(vorher);
    }

    /** Die neue Fassung ist hochgekommen. Aufgeraeumt wird alles ausser ihr und der davor. */
    @PluginMethod
    public void bestaetigen(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        p.edit().putString(K_OFFEN, "").apply();
        String aktiv = aktiverPfad(ctx), vorher = p.getString(K_VORHER, "");
        File[] alle = new File(ctx.getFilesDir(), "www").listFiles();
        if (alle != null) {
            for (File f : alle) {
                String a = f.getAbsolutePath();
                if (!a.equals(aktiv) && !a.equals(vorher)) loesche(f);
            }
        }
        call.resolve();
    }

    /** Zurueck zur Fassung, die in der APK steckt. */
    @PluginMethod
    public void eingebaut(PluginCall call) {
        Context ctx = getContext();
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(K_OFFEN, "").putString(K_VORHER, "").apply();
        setzePfad(ctx, "");
        call.resolve();
        haupt.postDelayed(() -> getBridge().setServerAssetPath("public"), 300);
    }

    /** Bricht einen laufenden Download ab; der Thread sieht das Flag und raeumt auf. */
    @PluginMethod
    public void abbrechen(PluginCall call) {
        abbruch = true;
        call.resolve();
    }

    @PluginMethod
    public void vergessen(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(K_ZURUECK, "").apply();
        call.resolve();
    }

    // ---- Hilfen ------------------------------------------------------------------------

    private static String quelle(PluginCall call) {
        String q = call.getString("quelle", QUELLE);
        if (q == null || !q.startsWith("https://")) q = QUELLE;
        return q.endsWith("/") ? q : q + "/";
    }

    private void wachHalten(final boolean an) {
        haupt.post(() -> {
            Activity act = getActivity();
            if (act == null || act.getWindow() == null) return;
            if (an) act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    private static java.util.Set<String> perfAutoSatz(JSONArray d) {
        java.util.Set<String> s = new java.util.HashSet<>();
        for (int i = 0; i < d.length(); i++) {
            JSONObject e = d.optJSONObject(i);
            if (e == null) continue;
            String p = e.optString("p", "");
            if (p.startsWith("img/autos/") && p.endsWith("/auto_perf.bin")) {
                String[] teile = p.split("/");
                if (teile.length == 4) s.add(teile[2]);
            }
        }
        return s;
    }

    private static boolean ueberspringeDesktopAuto(String rel, java.util.Set<String> perfAutos) {
        if (!rel.startsWith("img/autos/") || !rel.endsWith("/auto.bin")) return false;
        String[] teile = rel.split("/");
        return teile.length == 4 && perfAutos.contains(teile[2]);
    }

    private static String gegenQuelle(String q) {
        return QUELLE.equals(q) ? QUELLE_ERSATZ : QUELLE;
    }

    private static JSONObject holeVerzeichnisMitErsatz(String quelle) throws Exception {
        try {
            return holeVerzeichnis(quelle);
        } catch (Exception e1) {
            return holeVerzeichnis(gegenQuelle(quelle));
        }
    }

    private void ladeDateiMitWiederholung(String quelle, String rel, String version, String soll, File f) throws IOException {
        IOException letzter = null;
        String enc = encodePfad(rel) + "?v=" + version;
        for (int versuch = 0; versuch < MAX_DATEI_VERSUCHE; versuch++) {
            if (abbruch) throw new IOException("Vom Nutzer abgebrochen.");
            String basis = (versuch % 2 == 0) ? quelle : gegenQuelle(quelle);
            try (InputStream in = oeffneUrl(basis + enc)) {
                String ist = schreibe(in, f);
                if (soll.equals(ist)) return;
                letzter = new IOException("Pruefsumme falsch: " + rel);
            } catch (IOException e) {
                letzter = e;
            }
            if (versuch + 1 < MAX_DATEI_VERSUCHE) {
                try { Thread.sleep(Math.min(8000L, 1000L * (1 << Math.min(3, versuch)))); } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    throw new IOException("Unterbrochen", ie);
                }
            }
        }
        throw letzter != null ? letzter : new IOException("Download fehlgeschlagen: " + rel);
    }

    private static String sha256Datei(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] puffer = new byte[65536];
            int n;
            while ((n = in.read(puffer)) > 0) md.update(puffer, 0, n);
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    private static JSONObject holeVerzeichnis(String quelle) throws Exception {
        try (InputStream in = oeffneUrl(quelle + "app-update.json?t=" + System.currentTimeMillis())) {
            return new JSONObject(new String(lies(in), StandardCharsets.UTF_8));
        }
    }

    private static Map<String, String> hashes(JSONObject v) {
        Map<String, String> m = new HashMap<>();
        if (v == null) return m;
        JSONArray d = v.optJSONArray("dateien");
        if (d == null) return m;
        for (int i = 0; i < d.length(); i++) {
            JSONObject e = d.optJSONObject(i);
            if (e != null) m.put(e.optString("p"), e.optString("h"));
        }
        return m;
    }

    private static InputStream oeffneUrl(String url) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        c.setRequestProperty("Cache-Control", "no-cache");
        c.setRequestProperty("Connection", "keep-alive");
        int code = c.getResponseCode();
        if (code != 200) throw new IOException("HTTP " + code + " fuer " + url);
        return c.getInputStream();
    }

    private static String encodePfad(String rel) {
        StringBuilder sb = new StringBuilder();
        for (String teil : rel.split("/")) {
            if (sb.length() > 0) sb.append('/');
            try {
                sb.append(java.net.URLEncoder.encode(teil, "UTF-8").replace("+", "%20"));
            } catch (Exception e) {
                sb.append(teil);
            }
        }
        return sb.toString();
    }

    /** Schreibt den Strom in die Datei und gibt die SHA-256 der geschriebenen Bytes zurueck. */
    private static String schreibe(InputStream in, File f) throws IOException {
        try (OutputStream out = new FileOutputStream(f)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] puffer = new byte[65536];
            int n;
            while ((n = in.read(puffer)) > 0) {
                md.update(puffer, 0, n);
                out.write(puffer, 0, n);
            }
            StringBuilder sb = new StringBuilder();
            for (byte b : md.digest()) sb.append(String.format("%02x", b));
            return sb.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
    }

    static byte[] lies(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] puffer = new byte[65536];
        int n;
        while ((n = in.read(puffer)) > 0) out.write(puffer, 0, n);
        return out.toByteArray();
    }

    private static void loesche(File f) {
        File[] kinder = f.listFiles();
        if (kinder != null) for (File k : kinder) loesche(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
