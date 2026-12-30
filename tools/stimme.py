# -*- coding: utf-8 -*-
"""Spricht alles, was die App sagt, und packt es in audio/stimme_*.ogg.

    python tools/stimme.py --modell <Ordner von supertonic-3> --werk <Arbeitsordner> sprechen [funk_de ...]
    python tools/stimme.py --werk ... hoeren   [funk_de ...]      faster-whisper hoert jeden Satz nach
    python tools/stimme.py --werk ... packen   [funk_de ...]      auswaehlen, abmischen: audio/stimme_<paket>.ogg und .json
    python tools/stimme.py --modell ... --werk ... tutorial       audio/tutorial_*.ogg, Dauern in audio/tutorial.json

STIMME: Supertonic 3 (Supertone Inc., https://huggingface.co/Supertone/supertonic-3, Lizenz OpenRAIL-M), feste Stimmen M1, M3, F2, F4.
Gerechnet wird nur auf diesem PC; das Modell liegt nicht in der App. Die Stimmen sind Computerstimmen und werden so benannt.

WIE: tools/stimme_texte.py zerlegt jeden moeglichen Satz in Bausteine und gibt zu jedem einen Traegersatz. Der wird am Stueck
gesprochen (drei Versuche) und danach zerschnitten. Wo geschnitten wird, sagt das Modell selbst: seine Aufmerksamkeit zeigt, welcher
Zeitschritt zu welchem Buchstaben gehoert; genau geschnitten wird an der leisesten Stelle daneben. So behalten "vierundzwanzig Komma"
und "drei" ihre Betonung aus dem ganzen Satz, statt wie einzeln vorgelesen zu klingen.

PAKET: eine Datei je Sprecher und Sprache, alle Bausteine als kleine Ogg-Opus-Dateien hintereinander (zusammen selbst eine gueltige
Ogg-Datei), dazu ein Verzeichnis {Schluessel: [Anfang, Laenge]} in Bytes. Die App laedt eine Datei und dekodiert nur, was sie braucht.

NEUER SATZ in der App? In tools/stimme_texte.py eintragen, sprechen, hoeren, packen. Es wird nur gerechnet, was im Arbeitsordner fehlt;
der Selbsttest "Stimmen: jeder Satz der App hat Aufnahmen" sagt, was fehlt.

Braucht Python 3.10+, numpy, scipy, onnxruntime, fuer 'hoeren' und 'tutorial' faster-whisper, fuer 'packen' ffmpeg mit libopus.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile, time, unicodedata
import numpy as np
HIER = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HIER)
import stimme_texte as T
AUS = os.path.join(HIER, '..', 'audio')
SR = 44100
VERSUCHE = 3
PAKETE = [w + '_' + s for w in ('funk', 'sprecher', 'beifahrer') for s in ('de', 'en')]
KBPS = {'funk': 20, 'beifahrer': 20, 'sprecher': 24, 'tutorial': 24}


# ---- Das Modell -------------------------------------------------------------------------------------------------------------------
def _varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 127) << s; s += 7
        if c < 128: return r, i


def _felder(b, a, e):
    i = a
    while i < e:
        t, i = _varint(b, i); f, w = t >> 3, t & 7
        if w == 0: v, i = _varint(b, i); yield f, w, v, None
        elif w == 2: n, i = _varint(b, i); yield f, w, i, i + n; i += n
        else: i += 4 if w == 5 else 8


def _aufmerksamkeit(b):
    """Namen der Zwischenwerte 'Softmax' der Textbloecke (Protobuf von Hand gelesen, damit kein onnx-Paket noetig ist)."""
    aus = []
    for f, w, x, y in _felder(b, 0, len(b)):
        if f != 7 or w != 2: continue
        for g, h, p, q in _felder(b, x, y):
            if g != 1: continue
            d = {}
            for k, l, u, v in _felder(b, p, q):
                if k in (2, 3, 4): d.setdefault(k, bytes(b[u:v]).decode('utf-8', 'replace'))
            if d.get(4) == 'Softmax' and '/attn/' in d.get(3, ''): aus.append(d[2])
    return aus


def _als_ausgang(namen):
    """Hinter die Modelldatei gehaengt, werden Zwischenwerte zu Ausgaengen (Protobuf fuegt gleiche Felder zusammen)."""
    def vi(n):
        r = bytearray()
        while True:
            r.append((n & 127) | (128 if n > 127 else 0)); n >>= 7
            if not n: return bytes(r)
    g = b''
    for n in namen: s = n.encode(); v = b'\x0a' + vi(len(s)) + s; g += vi(12 << 3 | 2) + vi(len(v)) + v
    return vi(7 << 3 | 2) + vi(len(g)) + g


ERSATZ = {'–': '-', '‑': '-', '—': '-', '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'"}


class Modell:
    def __init__(self, ordner, faeden=4):
        import onnxruntime as ort
        o = ort.SessionOptions(); o.intra_op_num_threads = faeden; o.inter_op_num_threads = 1; o.log_severity_level = 3
        P = lambda n: os.path.join(ordner, 'onnx', n); L = lambda x: ort.InferenceSession(x, o, providers=['CPUExecutionProvider'])
        self.dp, self.te, self.vo = L(P('duration_predictor.onnx')), L(P('text_encoder.onnx')), L(P('vocoder.onnx'))
        with open(P('vector_estimator.onnx'), 'rb') as f: b = f.read()
        self.ve = L(b + _als_ausgang(_aufmerksamkeit(memoryview(b)))); c = json.load(open(P('tts.json'), encoding='utf-8'))
        assert c['ae']['sample_rate'] == SR
        self.stueck = c['ae']['base_chunk_size'] * c['ttl']['chunk_compress_factor']; self.dim = c['ttl']['latent_dim'] * c['ttl']['chunk_compress_factor']
        self.index = json.load(open(P('unicode_indexer.json'), encoding='utf-8')); self.ordner = ordner; self.stile = {}

    def stil(self, name):
        if name not in self.stile:
            v = json.load(open(os.path.join(self.ordner, 'voice_styles', name + '.json'), encoding='utf-8'))
            self.stile[name] = [np.array(v[k]['data'], dtype=np.float32).reshape(v[k]['dims']) for k in ('style_ttl', 'style_dp')]
        return self.stile[name]

    @staticmethod
    def text(s, spr):
        s = unicodedata.normalize('NFKD', s)
        for a, b in ERSATZ.items(): s = s.replace(a, b)
        s = re.sub(r'\s+', ' ', s).strip()
        return '<%s>%s</%s>' % (spr, s if re.search(r'[.!?;:,\'")]$', s) else s + '.', spr)

    def satz(self, s, spr, name, samen, tempo, schritte=10):
        """-> Ton, Zeitpunkt je Zeichen (s), Text wie gesprochen, Guete der Ausrichtung (0 = eindeutig)"""
        f4 = lambda *x: np.array(x, dtype=np.float32); ttl, dps = self.stil(name); z = self.text(s, spr)
        ids = np.array([[self.index[ord(c)] for c in z]], dtype=np.int64); assert (ids >= 0).all(), z
        tm = np.ones((1, 1, ids.shape[1]), dtype=np.float32)
        d = float(self.dp.run(None, {'text_ids': ids, 'style_dp': dps, 'text_mask': tm})[0].reshape(-1)[0]) / tempo
        emb = self.te.run(None, {'text_ids': ids, 'style_ttl': ttl, 'text_mask': tm})[0]
        n = int(np.ceil(d * SR / self.stueck)); x = np.random.RandomState(samen).randn(1, self.dim, n).astype(np.float32); lm = np.ones((1, 1, n), dtype=np.float32); A = 0
        for k in range(schritte):
            a = self.ve.run(None, {'noisy_latent': x, 'text_emb': emb, 'style_ttl': ttl, 'latent_mask': lm, 'text_mask': tm, 'current_step': f4(k), 'total_step': f4(schritte)}); x = a[0]
            if k >= schritte // 2: A = A + sum(y[:, 0].mean(axis=0) for y in a[2:])
        w = self.vo.run(None, {'latent': x})[0].reshape(-1)[:int(d * SR)].astype(np.float32)
        t, g = weg(A, z, n); return w, t * self.stueck / SR, z, g


def weg(A, z, n):
    """Einbahnweg durch die Aufmerksamkeit [Zeit, Zeichen]: ein Buchstabe nach dem anderen. Leer- und Satzzeichen zaehlen nicht."""
    lo, hi = z.index('>') + 1, z.rindex('</'); wort = np.array([lo <= i < hi and c.isalnum() for i, c in enumerate(z)])
    B = A[:, wort].astype(np.float64); B = B / (B.sum(axis=0, keepdims=True) + 1e-9); m = B.shape[1]; L = np.log(B / B.max() + 1e-4); still = np.log(0.06)
    D = np.full((n + 1, m + 1), -1e9); W = np.zeros((n + 1, m + 1), dtype=int); D[0, 0] = 0
    for i in range(1, n + 1):
        for j in range(m + 1):
            b, wo = D[i - 1, j] + (still if j == 0 else max(still, L[i - 1, j - 1]) if j == m else L[i - 1, j - 1]), 0
            for q in range(1, min(4, j) + 1):
                v = D[i - 1, j - q] + L[i - 1, j - q:j].mean()
                if v > b: b, wo = v, q
            D[i, j] = b; W[i, j] = wo
    j = m; t = np.zeros(m); g = []
    for i in range(n, 0, -1):
        q = W[i, j]
        for k in range(q): t[j - 1 - k] = i - 1 + (q - k - 0.5) / q
        if q: g.append(L[i - 1, j - q:j].mean()); j -= q
    alle = np.full(len(z), np.nan); alle[wort] = t; return alle, float(np.mean(g)) if g and j == 0 else -9.0


# ---- Sprechen -------------------------------------------------------------------------------------------------------------------
def traeger(paket):
    """Alle Traegersaetze eines Pakets: (Name, Teile, Stimme, Tempo, Sprache)"""
    wer, spr = paket.rsplit('_', 1); st, tempo = T.STIMMEN.get(paket) or T.STIMMEN[wer]; gesehen = set(); aus = []
    for s in T.saetze(wer, spr):
        k = [x for x, _ in s if x]
        if any(x in gesehen for x in k): continue
        gesehen.update(k); name = hashlib.sha1(repr((s, st, tempo, spr)).encode()).hexdigest()[:12]; en = s[0][1].startswith('[en]')
        aus.append((name, [(q, x[4:].strip()) for q, x in s] if en else s, st, tempo, 'en' if en else spr))
    return aus


def datei(werk, name, samen): return os.path.join(werk, 'roh', '%s_%d.npz' % (name, samen))


def sprechen(M, werk, S, versuche=VERSUCHE):
    os.makedirs(os.path.join(werk, 'roh'), exist_ok=True); t0 = time.time(); neu = 0
    for i, (name, teile, st, tempo, spr) in enumerate(S):
        for k in range(1, versuche + 1):
            p = datei(werk, name, k)
            if os.path.exists(p): continue
            w, t, z, g = M.satz(' '.join(x for _, x in teile), spr, st, 1000 * k + 7, tempo); neu += 1
            np.savez(p + '.teil.npz', w=(np.clip(w, -1, 1) * 32767).astype(np.int16), t=t.astype(np.float32), z=np.array(z), g=np.float32(g)); os.replace(p + '.teil.npz', p)
        if i % 50 == 49: print('  %d/%d Saetze, %d neu, %.0f s' % (i + 1, len(S), neu, time.time() - t0), flush=True)
    print('  gesprochen: %d neu in %.0f s' % (neu, time.time() - t0), flush=True)


# ---- Schneiden ------------------------------------------------------------------------------------------------------------------
def huelle(w, ms=7):
    n = int(SR * ms / 1000); return 10 * np.log10(np.convolve(w.astype(np.float64) ** 2, np.ones(n) / n, 'same') + 1e-9)


def schneiden(w, t, z, teile):
    """-> je Teil (Anfang, Ende) in Werten. Grenze: leiseste Stelle zwischen letztem und erstem Buchstaben, Pausen gehoeren niemandem."""
    h = huelle(w); laut = np.percentile(h, 97); da = np.flatnonzero(h > laut - 38)
    i = z.index('>') + 1; rand = []
    for _, text in teile:   # Buchstaben jedes Teils im aufbereiteten Text wiederfinden (Umlaute sind dort zerlegt)
        b = [c for c in unicodedata.normalize('NFKD', text) if c.isalnum()]; idx = []
        for c in b:
            while z[i] != c: i += 1
            idx.append(i); i += 1
        rand.append((t[idx[0]], t[idx[-1]]))
    aus = []; a = max(0, da[0] - int(0.012 * SR))
    for k in range(len(teile)):
        if k == len(teile) - 1: aus.append((a, min(len(w), da[-1] + int(0.05 * SR)))); break
        lo, hi = int((rand[k][1] + 0.005) * SR), int((rand[k + 1][0] + 0.035) * SR); hi = max(hi, lo + int(0.03 * SR)); lo = max(a + 200, lo); hi = min(len(w) - 1, max(hi, lo + 300))
        m = lo + int(np.argmin(h[lo:hi])); e = b = m; leise = max(laut - 34, h[m] + 2.5)
        while e > lo and h[e - 1] < leise: e -= 1
        while b < hi and h[b + 1] < leise: b += 1
        aus.append((a, min(m, e + int(0.022 * SR)) if e < m else m)); a = max(m, b - int(0.010 * SR))
    return aus


def grundton(x):
    """Grundton (Hz) in einem kurzen Stueck, 0 = stimmlos"""
    n = int(0.045 * SR)
    if len(x) < n: return 0
    best = []
    for i in range(0, len(x) - n + 1, n // 3):
        s = x[i:i + n].astype(np.float64); s = s - s.mean(); e = (s * s).sum()
        if e < 1e-4: continue
        F = np.fft.rfft(s, 4096); r = np.fft.irfft(np.abs(F) ** 2)[:n]; a, b = SR // 400, SR // 60; k = a + int(np.argmax(r[a:b]))
        if r[k] > 0.45 * r[0]: best.append(SR / k)
    return float(np.median(best)) if best else 0


# ---- Nachhoeren -----------------------------------------------------------------------------------------------------------------
def kanon(s, spr):
    """Geschriebenes und Gehoertes vergleichbar machen: Zahlen als Ziffern, keine Satzzeichen, uebliche Schreibweisen gleich."""
    s = unicodedata.normalize('NFKC', s.lower()).replace('-', ' ').replace('ß', 'ss').replace('%', ' prozent' if spr == 'de' else ' percent'); s = re.sub(r'(\d)[.,](\d)', r'\1 komma \2' if spr == 'de' else r'\1 point \2', s); w = re.findall(r'[^\W_]+', s)
    Z = {T.zahl(n, spr).replace('ß', 'ss').replace(' ', ''): str(n) for n in range(400)}; aus = []; i = 0
    while i < len(w):
        for k in (5, 4, 3, 2, 1):   # "twenty four" = 24
            q = ''.join(w[i:i + k])
            if i + k <= len(w) and q in Z: aus.append(Z[q]); i += k; break
        else: aus.append(w[i]); i += 1
    s = ' '.join(aus)
    for a, b in (GLEICH_DE if spr == 'de' else GLEICH_EN): s = re.sub(a, b, s)
    return s


GLEICH_DE = [(r'\b9 11\b', '911'), (r'\b13 0 3\b', '1303'), (r'\bkavallo\b', 'cavallo'), (r'\bmerkora\b', 'mercora'), (r'\bhanser\b', 'hansa'), (r'\bvolkswagen\b', 'vw'), (r'\bein(e|en|er|em)?\b', '1'), (r'\borange?ne?r?\b', 'orange'), (r'\bboxenstop\b', 'boxenstopp'), (r'\bpflicht boxenstopps\b', 'pflichtboxenstopps'), (r'\bmc laren\b', 'mclaren'), (r'\bredbull\b', 'red bull'),
             (r'\bknock out\b', 'knockout'), (r'\btimeattack\b', 'time attack'), (r'\bboxbox\b', 'box box'), (r'\büber kuppe\b', 'überkuppe'), (r'\bkomma\b', ',')]
GLEICH_EN = [(r'\b9 11\b', '911'), (r'\b13 oh 3\b', '1303'), (r'\bcavalo\b', 'cavallo'), (r'\bvector\b', 'vektor'), (r'\btires\b', 'tyres'), (r'\bliters\b', 'litres'), (r'\bmulti ?colou?red\b', 'multicoloured'), (r'\bcolored\b', 'coloured'), (r'\bmc laren\b', 'mclaren'), (r'\bredbull\b', 'red bull'), (r'\bkilos\b', 'kg'), (r'\bkilograms\b', 'kg'), (r'\bcurb\b', 'kerb'), (r'\bpoint\b', ','), (r'\ba\b', '1')]


def aehnlich(a, b):
    """1 = gleich; Buchstabenabstand ohne Leerzeichen, damit 'schaden kritisch' = 'schadenkritisch'"""
    a, b = a.replace(' ', ''), b.replace(' ', ''); D = np.arange(len(b) + 1)
    for i in range(1, len(a) + 1):
        v = D.copy(); D[0] = i
        for j in range(1, len(b) + 1): D[j] = min(v[j] + 1, D[j - 1] + 1, v[j - 1] + (a[i - 1] != b[j - 1]))
    return 1 - D[-1] / max(1, len(a), len(b))


def hoeren(werk, paket, faeden=4, fenster=27.0, pause=0.9):
    """Whisper hoert nach, was gesprochen wurde: erst je Satz den Versuch, der nach Laenge und Tonhoehe der beste ist, mehrere Saetze in
    einem 30-s-Fenster; wer durchfaellt, noch einmal allein; dann der naechste Versuch, bis einer stimmt."""
    from faster_whisper import WhisperModel
    from scipy.signal import resample_poly
    p = os.path.join(werk, 'gehoert.json'); G = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    W = None; t0 = time.time(); S = {n: (s, sp) for n, s, st, te, sp in traeger(paket)}
    ton = lambda n, k: resample_poly(np.load(datei(werk, n, k))['w'] / 32768.0, 160, 441).astype(np.float32)
    def merken(id_, soll, h, sicher, spr): G[id_] = [round(aehnlich(kanon(soll, spr), kanon(h, spr)), 3), round(sicher, 2), h]
    for runde in range(VERSUCHE):
        B = auswaehlen(paket, werk, G=G); offen = sorted({(x['name'], x['k']) for x in B.values() if x['name'] + '_%d' % x['k'] not in G}); print('  Runde %d: %d Saetze' % (runde + 1, len(offen)), flush=True)
        if not offen: break
        W = W or WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=faeden); allein = []
        for spr in ('de', 'en'):
            L = [(n, k) for n, k in offen if S[n][1] == spr]; i = 0
            while i < len(L):
                w = [np.zeros(3200, np.float32)]; t = 0.2; wo = []
                while i < len(L):
                    y = ton(*L[i]); d = len(y) / 16000
                    if wo and t + d + pause > fenster: break
                    y = y / max(1e-3, np.abs(y).max()) * 0.8; wo.append((t - pause / 2, t + d + pause / 2, L[i])); w += [y, np.zeros(int(pause * 16000), np.float32)]; t += d + pause; i += 1
                seg, _ = W.transcribe(np.concatenate(w), language=spr, beam_size=1, best_of=1, temperature=0, condition_on_previous_text=False, word_timestamps=True)
                worte = [(0.5 * (x.start + x.end), x.word, x.probability) for q in seg for x in (q.words or [])]
                for a, b, (n, k) in wo:
                    d = [x for x in worte if a <= x[0] < b]; merken(n + '_%d' % k, ' '.join(x for _, x in S[n][0]), ''.join(x[1] for x in d).strip(), float(np.mean(np.log([max(1e-3, x[2]) for x in d]))) if d else -9, spr)
                    if G[n + '_%d' % k][0] < 0.97: allein.append((n, k))
        print('    im Fenster richtig: %d, einzeln nachhoeren: %d, %.0f s' % (len(offen) - len(allein), len(allein), time.time() - t0), flush=True)
        for n, k in allein:
            s, spr = S[n]; y = ton(n, k); y = np.concatenate([np.zeros(3200, np.float32), y / max(1e-3, np.abs(y).max()) * 0.8, np.zeros(8000, np.float32)])
            seg, _ = W.transcribe(y, language=spr, beam_size=1, best_of=1, temperature=0, condition_on_previous_text=False, without_timestamps=True); seg = list(seg); alt = G[n + '_%d' % k]
            merken(n + '_%d' % k, ' '.join(x for _, x in s), ' '.join(x.text.strip() for x in seg), float(np.mean([x.avg_logprob for x in seg])) if seg else -9, spr)
            if G[n + '_%d' % k][0] < alt[0]: G[n + '_%d' % k] = alt
        json.dump(G, open(p, 'w', encoding='utf-8'), ensure_ascii=False)
    B = auswaehlen(paket, werk, G=G); schlecht = [x for x in B.values() if x['hoer'][0] < 0.9]; print('  gehoert in %.0f s, %d von %d unsicher' % (time.time() - t0, len(schlecht), len(B)), flush=True)


# ---- Abmischen ------------------------------------------------------------------------------------------------------------------
def biquad(art, f, q, g=0.0):
    A = 10 ** (g / 40); w = 2 * np.pi * f / SR; c, s = np.cos(w), np.sin(w); al = s / (2 * q)
    if art == 'hp': b, a = [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + al, -2 * c, 1 - al]
    elif art == 'peak': b, a = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    else:   # hohe Kuhschwanzstufe
        r = 2 * np.sqrt(A) * al; b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]; a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    return np.array(b) / a[0], np.array(a) / a[0]


# Klangregler je Sprecher: Tiefen weg, Verstaendlichkeit (2 bis 4 kHz) hoch; Ziel ist der gehoerte Pegel waehrend gesprochen wird
KLANG = {'funk': ([('hp', 85, 0.7), ('peak', 2800, 0.8, 3.0), ('peak', 350, 0.9, -1.5)], -15.5), 'beifahrer': ([('hp', 120, 0.7), ('peak', 2600, 0.8, 2.5), ('peak', 400, 0.9, -1.5)], -15.5),
         'sprecher': ([('hp', 70, 0.7), ('peak', 180, 0.8, 1.5), ('peak', 3200, 0.8, 2.5)], -16.0), 'tutorial': ([('hp', 90, 0.7), ('peak', 3000, 0.8, 1.5)], -17.0)}


def a_gewicht(x):
    n = len(x); f = np.fft.rfftfreq(n, 1 / SR); f2 = f * f; g = 148693636 * f2 * f2 / ((f2 + 424.36) * np.sqrt((f2 + 11599.29) * (f2 + 544496.41)) * (f2 + 148693636) + 1e-9) * 1.2589
    return np.fft.irfft(np.fft.rfft(x) * g, n)


def abmischen(w, wer):
    from scipy.signal import lfilter
    from scipy.ndimage import maximum_filter1d
    regler, ziel = KLANG[wer]; x = w.astype(np.float64)
    for r in regler: b, a = biquad(*r); x = lfilter(b, a, x)
    # Zischlaute zaehmen: ueber 5,5 kHz nie lauter als 9 dB unter dem Rest dieses Satzes
    b, a = biquad('hp', 5500, 0.7); hoch = lfilter(b, a, x); n = int(0.006 * SR); eh = np.sqrt(np.convolve(hoch ** 2, np.ones(n) / n, 'same') + 1e-12); grenze = np.sqrt(np.mean(x[np.abs(x) > 0.02 * np.abs(x).max()] ** 2)) * 10 ** (-3 / 20)
    x = x - hoch * (1 - np.minimum(1, grenze / eh) ** 0.7)
    # Dichte: sanfter Kompressor (2,5:1), damit leise Silben im Motorlaerm nicht untergehen
    n = int(0.012 * SR); e = 10 * np.log10(np.convolve(x ** 2, np.ones(n) / n, 'same') + 1e-10); s = np.percentile(e, 95) - 14; g = -np.maximum(0, e - s) * 0.6; g = -maximum_filter1d(-g, int(0.01 * SR)); a = np.exp(-1 / (0.05 * SR)); g = lfilter([1 - a], [1, -a], g - g[0]) + g[0]
    x = x * 10 ** (g / 20)
    y = a_gewicht(x); n = int(0.03 * SR); e = np.convolve(y ** 2, np.ones(n) / n, 'same'); x = x * 10 ** (ziel / 20) / np.sqrt(e[e > e.max() * 0.03].mean() + 1e-12)
    # Spitzen weich begrenzen
    k = np.abs(x) > 0.7; x[k] = np.sign(x[k]) * (0.7 + 0.25 * np.tanh((np.abs(x[k]) - 0.7) / 0.25)); return x


def opus(x, kbps):
    """-> Bytes einer kleinen Ogg-Opus-Datei (mono)"""
    with tempfile.TemporaryDirectory() as d:
        r, o = os.path.join(d, 'a.raw'), os.path.join(d, 'a.ogg'); (np.clip(x, -1, 1) * 32767).astype('<i2').tofile(r)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', r, '-c:a', 'libopus', '-b:a', '%dk' % kbps, '-vbr', 'on', '-compression_level', '10', '-frame_duration', '20', '-application', 'audio',
                        '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', o], check=True)
        with open(o, 'rb') as f: return f.read()


def rand_weich(x, ein=0.004, aus=0.010):
    a, b = min(len(x) // 2, int(ein * SR)), min(len(x) // 2, int(aus * SR)); x = x.copy(); x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2; x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2; return x


def klasse(k):
    """Bausteine, die an derselben Stelle stehen, sollen gleich klingen: 'n komma', 'n.', 'n', 'platz n' ..."""
    k = k.split('#')[0]; return re.sub(r'\d+', 'n', k) if re.search(r'\d', k) else ('auto.' if re.match(r'(der|the) ', k) else '')


def auswaehlen(paket, werk, versuche=VERSUCHE, G=None):
    """Je Traegersatz der beste Versuch: richtig verstanden, uebliche Laenge, an den Schnittstellen gleiche Tonhoehe wie die Geschwister."""
    p = os.path.join(werk, 'gehoert.json'); K = []
    if G is None: G = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
    for name, teile, st, tempo, spr in traeger(paket):
        for k in range(1, versuche + 1):
            f = datei(werk, name, k)
            if not os.path.exists(f): continue
            d = np.load(f); w = d['w'] / 32768.0; z = str(d['z']); grenzen = schneiden(w, d['t'], z, teile); hoer = G.get(name + '_%d' % k, [1, -0.3, '(ungehoert)'])
            for (a, b), (key, text) in zip(grenzen, teile):
                if not key: continue
                x = w[a:b]; n = int(0.09 * SR); h = huelle(x) if len(x) > 400 else np.zeros(1)
                K.append(dict(name=name, k=k, key=key, a=a, b=b, dauer=(b - a) / SR, f0a=grundton(x[:n]), f0e=grundton(x[-n:]), ende=float(h[-int(0.03 * SR)] - h.max()) if len(h) > 2000 else 0, guete=float(d['g']), hoer=hoer, teile=teile, spr=spr))
    st = lambda f, r: 12 * abs(np.log2(f / r)) if f and r else 1.5
    for c in {klasse(x['key']) for x in K}:
        M = [x for x in K if klasse(x['key']) == c]; ra = np.median([x['f0a'] for x in M if x['f0a']] or [0]); re_ = np.median([x['f0e'] for x in M if x['f0e']] or [0])
        for x in M: x['kante'] = min(6, st(x['f0a'], ra)) + min(6, st(x['f0e'], re_)) if c else 0
    B = {}
    for key in dict.fromkeys(x['key'] for x in K):
        M = [x for x in K if x['key'] == key]; d = np.median([x['dauer'] for x in M])
        for x in M: x['kosten'] = 25 * (1 - x['hoer'][0]) + 1.5 * max(0, -x['hoer'][1] - 0.3) + 6 * abs(np.log(x['dauer'] / d)) + 0.35 * x['kante'] + 2 * max(0, -x['guete'] - 0.6) + (3 if key[-1:] == '.' and x['ende'] > -14 else 0)
        B[key] = min(M, key=lambda x: x['kosten'])
    return B


def packen(paket, werk, kbps=0, aus=AUS):
    wer = paket.rsplit('_', 1)[0]; kbps = kbps or KBPS[wer]; B = auswaehlen(paket, werk); os.makedirs(aus, exist_ok=True); ton = {}; daten = b''; K = {}
    for key, x in B.items():
        if x['name'] + str(x['k']) not in ton: ton[x['name'] + str(x['k'])] = abmischen(np.load(datei(werk, x['name'], x['k']))['w'] / 32768.0, wer)
        o = opus(rand_weich(ton[x['name'] + str(x['k'])][x['a']:x['b']]), kbps); K[key] = [len(daten), len(o)]; daten += o
    with open(os.path.join(aus, 'stimme_' + paket + '.ogg'), 'wb') as f: f.write(daten)
    with open(os.path.join(aus, 'stimme_' + paket + '.json'), 'w', encoding='utf-8', newline='\n') as f: f.write('{"stimme":"Supertonic 3, ' + T.STIMMEN[wer][0] + '","k":{\n' + ',\n'.join(json.dumps(k, ensure_ascii=False) + ':[%d,%d]' % tuple(v) for k, v in K.items()) + '\n}}\n')
    schlecht = [(k, x['hoer'][2], x['hoer'][0]) for k, x in B.items() if x['hoer'][0] < 0.9]
    print('%s: %d Bausteine, %.1f s, %d KB; %d nicht sicher verstanden' % (paket, len(K), sum(x['dauer'] for x in B.values()), len(daten) // 1024, len(schlecht)))
    for k, h, g in schlecht: print('   %.2f  %s  <-  %s' % (g, k, h))


def tutorial(M, werk, faeden=4, aus=AUS):
    """Die Einfuehrung (51b-tutorial.js): ganze Clips, je Eintrag in tutorial.json. Gesprochen wird "sprech", verglichen mit "text"."""
    from faster_whisper import WhisperModel
    from scipy.signal import resample_poly
    p = os.path.join(aus, 'tutorial.json'); D = json.load(open(p, encoding='utf-8')); st, tempo = T.STIMMEN['tutorial']; H = None
    q = os.path.join(werk, 'gehoert_tutorial.json'); G = json.load(open(q, encoding='utf-8')) if os.path.exists(q) else {}
    for spr in ('de', 'en'):
        S = [(k, hashlib.sha1(repr((e['sprech'], st, tempo, spr)).encode()).hexdigest()[:12]) for k, e in D[spr].items()]
        sprechen(M, werk, [(n, [('', D[spr][k]['sprech'])], st, tempo, spr) for k, n in S])
        for k, n in S:
            e = D[spr][k]; best = None
            for v in range(1, VERSUCHE + 1):
                w = np.load(datei(werk, n, v))['w'] / 32768.0; i = n + '_%d' % v
                if i not in G:
                    H = H or WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=faeden)
                    y = resample_poly(w, 160, 441).astype(np.float32); seg = list(H.transcribe(np.concatenate([y / max(1e-3, np.abs(y).max()) * 0.8, np.zeros(8000, np.float32)]), language=spr, beam_size=1, best_of=1, temperature=0)[0])
                    G[i] = [' '.join(x.text.strip() for x in seg), round(float(np.mean([x.avg_logprob for x in seg])) if seg else -9, 2)]
                g = max(aehnlich(kanon(G[i][0], spr), kanon(e[x], spr)) for x in ('text', 'sprech')); c = 25 * (1 - g) + 1.5 * max(0, -G[i][1] - 0.3)
                if best is None or c < best[0]: best = (c, w, g, G[i][0])
            h = huelle(best[1]); da = np.flatnonzero(h > np.percentile(h, 97) - 38); x = rand_weich(abmischen(best[1], 'tutorial')[max(0, da[0] - 500):da[-1] + 3000], aus=0.03); e['dauer'] = round(len(x) / SR, 2)
            with open(os.path.join(aus, e['datei']), 'wb') as f: f.write(opus(x, KBPS['tutorial']))
            if best[2] < 0.93: print('   %.2f  %s_%s: %s  <-  %s' % (best[2], k, spr, best[3], e['text']))
        json.dump(G, open(q, 'w', encoding='utf-8'), ensure_ascii=False); print('tutorial', spr, '%.1f s' % sum(e['dauer'] for e in D[spr].values()), flush=True)
    D['stimme'] = D['en_stimme'] = 'Supertonic 3, ' + st
    with open(p, 'w', encoding='utf-8', newline='\n') as f: json.dump(D, f, ensure_ascii=False, indent=2); f.write('\n')


def main():
    sys.stdout.reconfigure(encoding='utf-8'); a = argparse.ArgumentParser(); a.add_argument('was', choices=['sprechen', 'hoeren', 'packen', 'tutorial']); a.add_argument('pakete', nargs='*')
    a.add_argument('--modell'); a.add_argument('--werk', required=True); a.add_argument('--faeden', type=int, default=4); a.add_argument('--kbps', type=int, default=0); a.add_argument('--aus', default=AUS); a.add_argument('--nur', type=int, default=0, help='nur jeden n-ten Satz (Probe)'); o = a.parse_args()
    if os.name == 'nt':   # der PC soll nebenher benutzbar bleiben
        import ctypes; ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
    P = o.pakete or PAKETE; M = Modell(o.modell, o.faeden) if o.was in ('sprechen', 'tutorial') else None
    if o.was == 'tutorial': return tutorial(M, o.werk, o.faeden, o.aus)
    for p in P:
        S = traeger(p); S = S[::o.nur] if o.nur else S; print(p, len(S), 'Saetze', flush=True)
        if o.was == 'sprechen': sprechen(M, o.werk, S)
        elif o.was == 'hoeren': hoeren(o.werk, p, faeden=o.faeden)
        else: packen(p, o.werk, o.kbps, o.aus)


if __name__ == '__main__': main()
