  // ============================== INTERNET-RAUM AUF AUSDRUCK (v1.9.31, WIP) ==============================
  //
  // BESTELLT: "Mach es so, dass ich auch einen Raum für ein echtes Rennen mit Ausdruck anlegen kann. Ich will dann dort den
  // Namen der Ausdruckstrecke und (falls es ohne Probleme möglich ist auch ein Foto von meinem Handy) angeben können, den
  // die anderen Mitspieler sehen."
  //
  // Eine ausgedruckte Strecke hat keinen Streckencode (das Auto liest nur Muster), also auch kein virtuelles Modell und
  // keine Orte auf der Karte. Im Rennplan steht sie deshalb nur mit Namen: st = { m: 'r', c: '', f: '', g: 0, n: <Name>,
  // d: 1, ft: 1 wenn es ein Foto gibt }. Das Feld st.n kennt der Server schon seit 1.8.162 (Raumliste), der Name reist
  // also auch ueber einen alten Worker und ueber Apps Script; alte Apps sehen ihn ueber info.sn.
  // Schluessel der Strecke: 'druck:<name>'. Wer echt faehrt und auf Ausdruck steht, wird damit gemeinsam gewertet.
  //
  // FOTO: im Browser neu kodiert (Canvas, also ohne EXIF und Aufnahmeort), hoechstens 640 px und unter 60 KB. Es geht
  // nie mit dem Raum, der Raumliste oder den Positionen mit: der Raum nennt nur eine Nummer (raum.foto), und jedes Geraet
  // holt das Bild dann einmal (POST /rooms/<CODE>/foto, nur Mitglieder). Der Server haelt es im Arbeitsspeicher, es
  // verschwindet mit dem Raum. Ueber Apps Script gibt es nur den Namen.
  const IM_DRUCK_STORE = 'omegasim-im-druckname';   // zuletzt benutzter Name (Vorschlag beim naechsten Raum)
  const IM_DRUCK_NAME_MAX = 40;
  var IM_FOTO_ERLAUBT = false;
  const IM_FOTO_SEITE = 640, IM_FOTO_MAX = 58000;   // laengste Seite in px, Zeichen der Daten-URL (Server: 64000)
  const IM_FOTO_RE = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/;

  function imDruckNameNorm(x) {
    return String(x === undefined || x === null ? '' : x).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
      .slice(0, IM_DRUCK_NAME_MAX).replace(/[\ud800-\udbff]$/, '').trim();
  }
  // Der Server streicht < und >, deshalb zaehlen sie im Schluessel nicht (sonst passten Host und Gast nicht zusammen).
  function imDruckSk(name) {
    const k = imDruckNameNorm(name).replace(/[<>]/g, '').trim().toLowerCase();
    return k ? 'druck:' + k : '';
  }
  // Echtes Fahren in der Stellung Ausdruck.
  function imIstEchtAusdruck() {
    return !imVirtuell() && !!$('setting-ontrack') && !$('setting-ontrack').checked;
  }
  // Name der Ausdruckstrecke dieses Raums oder '': beim Host aus im.druck, beim Gast aus dem Plan.
  function imDruckRaumName() {
    if (im.druck) return im.druck.name;
    if (!im.an || !im.raum) return '';
    const st = imPlanSt(im.raum.plan);
    return st && st.d ? imDruckNameNorm(st.n) : '';
  }
  // Raumliste: neuer Worker nennt dr, sonst am Namen ohne Streckencode bei echter Fahrt zu erkennen (alter Worker, Apps Script).
  function imListeIstDruck(r) {
    return !!r && !r.fest && (!!r.dr || (r.m === 'r' && !!r.track && !r.tc && !r.tf));
  }
  // Die App auf echtes Fahren und Ausdruck stellen. true = es hat sich etwas geaendert.
  function imAufAusdruckStellen() {
    let neu = false;
    if (typeof vfAktiv === 'function' && vfAktiv() && typeof virtuellBeenden === 'function') { try { virtuellBeenden(); } catch (e) { /* egal */ } }
    if (typeof fahrModusVirtuell === 'function' && fahrModusVirtuell()) { fahrModusSetzen('echt'); neu = true; }
    const el = $('setting-ontrack');
    if (el && el.checked) { el.checked = false; el.dispatchEvent(new Event('change', { bubbles: true })); neu = true; }
    return neu;
  }

  // ---- Felder vor dem Erstellen ------------------------------------------------------------------------------------
  // Der Haken ist vorgewaehlt, wenn die App gerade echt und auf Ausdruck steht; von Hand gesetzt bleibt er, bis die
  // Stellung wechselt.
  function imDruckVorwahl() {
    const el = $('im-druck-an');
    if (!el) return false;
    const lage = imIstEchtAusdruck() ? 'druck' : 'sonst';
    if (el.dataset.hand !== lage) { el.checked = lage === 'druck'; delete el.dataset.hand; }
    return el.checked;
  }
  // { name, foto } fuer den neuen Raum, null ohne Ausdruck, false wenn der Name fehlt.
  function imDruckVorLesen() {
    const el = $('im-druck-an');
    if (!el || !el.checked) return null;
    const name = imDruckNameNorm(($('im-druck-name') || {}).value);
    return imDruckSk(name) ? { name, foto: IM_FOTO_ERLAUBT ? (im.fotoVor || '') : '' } : false;
  }
  function imDruckNameFehlt() {
    imStatus(t('Bitte zuerst den Namen der Ausdruckstrecke eingeben.'), true);
    const a = $('im-aussen'), n = $('im-druck-name');
    if (a) imOptKlappen(true);
    if (n) { try { n.focus(); } catch (e) { /* egal */ } }
  }
  // Raumoptionen auf- und zuklappen (nur im Querformat auf dem Handy eingeklappt, siehe CSS in 97c-internet.js).
  function imOptKlappen(auf) {
    const a = $('im-aussen'), k = $('im-opt-knopf');
    if (!a) return;
    a.classList.toggle('im-opt-auf', auf);
    if (k) k.setAttribute('aria-expanded', auf ? 'true' : 'false');
  }
  function imDruckVorZeichnen() {
    const an = imDruckVorwahl(), box = $('im-druck-box');
    if (box) box.classList.toggle('an', an);
    if ($('im-druck-felder')) $('im-druck-felder').hidden = !an;
    const foto = IM_FOTO_ERLAUBT ? (im.fotoVor || '') : '';
    if ($('im-foto-knopf')) $('im-foto-knopf').hidden = !IM_FOTO_ERLAUBT;
    imFotoInKnopf($('im-foto-mini'), foto);
    if ($('im-foto-weg')) $('im-foto-weg').hidden = !foto;
    if ($('im-foto-info')) {
      $('im-foto-info').hidden = !IM_FOTO_ERLAUBT;
      $('im-foto-info').textContent = foto ? Math.max(1, Math.round(foto.length / 1000)) + ' KB · ' + t('alle im Raum sehen das Foto') : (im.fotoVorText || '');
    }
    return an;
  }

  // ---- Foto --------------------------------------------------------------------------------------------------------
  function imFotoOk(x) { return typeof x === 'string' && x.length <= 64000 && IM_FOTO_RE.test(x); }
  function imFotoInKnopf(knopf, daten) {
    if (!knopf) return;
    const ok = imFotoOk(daten), bild = knopf.querySelector('img');
    knopf.hidden = !ok;
    if (!bild) return;
    if (ok) { if (bild._foto !== daten) { bild._foto = daten; bild.src = daten; } }
    else if (bild._foto) { bild._foto = ''; bild.removeAttribute('src'); }
  }
  // Bilddatei -> JPEG-Daten-URL, hoechstens IM_FOTO_SEITE px und IM_FOTO_MAX Zeichen. Das neue Bild enthaelt nur die
  // Bildpunkte: Aufnahmeort, Zeit und Kamera der Datei fallen dabei weg.
  function imFotoKodieren(datei) {
    return new Promise((ok, nein) => {
      const url = URL.createObjectURL(datei), img = new Image();
      img.onload = () => {
        try {
          const gross = Math.max(img.naturalWidth, img.naturalHeight);
          if (!(gross > 0)) throw new Error('kein Bild');
          const c = document.createElement('canvas'), g = c.getContext('2d');
          let aus = '';
          for (const seite of [IM_FOTO_SEITE, 560, 480, 400, 320, 240]) {
            const f = Math.min(1, seite / gross);
            c.width = Math.max(1, Math.round(img.naturalWidth * f));
            c.height = Math.max(1, Math.round(img.naturalHeight * f));
            g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
            g.drawImage(img, 0, 0, c.width, c.height);
            for (const q of [0.8, 0.7, 0.6, 0.5, 0.4]) {
              aus = c.toDataURL('image/jpeg', q);
              if (aus.length <= IM_FOTO_MAX) break;
            }
            if (aus.length <= IM_FOTO_MAX) break;
          }
          if (aus.length > IM_FOTO_MAX || !imFotoOk(aus)) throw new Error('kein JPEG');
          ok(aus);
        } catch (e) { nein(e); } finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); nein(new Error('kein Bild')); };
      img.src = url;
    });
  }
  function imFotoNeu() { return { ver: 0, daten: '', sendet: false, laedt: false, fehler: '', wartenBis: 0 }; }
  async function imFotoGewaehlt(datei) {
    if (!IM_FOTO_ERLAUBT || !datei) return;
    let daten = '';
    try { daten = await imFotoKodieren(datei); } catch (e) { showHudToast(t('Diese Datei ließ sich nicht als Bild lesen.')); return; }
    imFotoSetzen(daten);
  }
  // Foto setzen ('' = entfernen): deaktiviert, solange IM_FOTO_ERLAUBT false ist.
  function imFotoSetzen(daten) {
    if (!IM_FOTO_ERLAUBT) return;
    if (im.an) {
      if (!imIstHost() || !im.druck) return;
      im.druck.foto = daten;
      im.foto.wartenBis = 0;
      im.foto.offen = true;
      imFotoSenden();
      imPlanGeaendert();
    } else im.fotoVor = daten;
    imZeichnen();
  }
  function imFotoAnfrage(daten) {
    const d = { pid: im.pid, tok: im.tok };
    if (daten !== undefined) d.foto = daten;
    return imCfFetch(imCf.url, '/rooms/' + encodeURIComponent(im.code) + '/foto', { method: 'POST', body: JSON.stringify(d), timeoutMs: 15000 });
  }
  // Host -> Server. Ein alter Worker kennt den Weg nicht ('nicht gefunden'): dann bleibt es beim Namen.
  async function imFotoSenden() {
    const F = im.foto;
    if (!im.an || !imCf.aktiv || !imIstHost() || !im.druck || typeof im.druck.foto !== 'string' || F.sendet) return;
    if (!im.raum || im.raum.foto === undefined) return;
    const daten = im.druck.foto;
    F.sendet = true;
    try {
      const j = await imFotoAnfrage(daten);
      if (im.foto !== F) return;   // inzwischen ein anderer Raum
      if (j && j.ok) {
        F.ver = j.ver || 0; F.daten = daten; F.fehler = '';
        F.offen = !!im.druck && im.druck.foto !== daten;
        F.wartenBis = Date.now() + 2000;
      } else if (j && j.fehler === 'zu schnell') F.wartenBis = Date.now() + 1600;
      else { F.fehler = 'nein'; F.offen = false; F.wartenBis = Date.now() + 60000; }
    } catch (e) { if (im.foto === F) F.wartenBis = Date.now() + 5000; }
    finally { F.sendet = false; }
    if (im.foto === F) imZeichnen();
  }
  async function imFotoHolen(ver) {
    const F = im.foto;
    if (F.laedt) return;
    F.laedt = true;
    try {
      const j = await imFotoAnfrage();
      if (im.foto !== F) return;
      if (j && j.ok && (!j.ver || imFotoOk(j.foto))) {
        F.ver = j.ver || 0; F.daten = j.ver ? j.foto : ''; F.fehler = '';
        // Host nach dem Neuladen: sein eigenes Foto wieder uebernehmen.
        if (imIstHost() && im.druck && im.druck.foto === undefined) im.druck.foto = F.daten;
      } else { F.fehler = 'nein'; F.wartenBis = Date.now() + 30000; }
    } catch (e) { if (im.foto === F) F.wartenBis = Date.now() + 5000; }
    finally { F.laedt = false; }
    if (im.foto === F) imZeichnen();
  }
  // Nach jedem Raumstand und im Sekundentakt: fehlt das Foto auf dem Server (neu, oder er hat seinen Arbeitsspeicher
  // verloren), schickt der Host es; nennt der Raum eine andere Nummer als die eigene, holt das Geraet es einmal.
  function imFotoPruefen(raum) {
    if (!raum) return;
    const st = imPlanSt(raum.plan), F = im.foto;
    if (imIstHost() && !im.druck && st && st.d) im.druck = { name: imDruckNameNorm(st.n), foto: undefined, ft: st.ft ? 1 : 0 };
    if (!imCf.aktiv || raum.foto === undefined) return;
    const ver = Number(raum.foto) || 0;
    const bereit = Date.now() >= (F.wartenBis || 0);
    if (imIstHost() && im.druck && typeof im.druck.foto === 'string') {
      if (bereit && (F.offen || (im.druck.foto && !ver))) imFotoSenden();
      return;
    }
    if (!ver) { if (F.daten || F.ver) { F.ver = 0; F.daten = ''; } return; }
    if (ver !== F.ver && bereit) imFotoHolen(ver);
  }
  // Was neben dem Namen steht, solange kein Bild da ist.
  function imFotoLage(st, raum) {
    if (!st || !st.d) return '';
    const F = im.foto;
    const soll = !!st.ft || Number(raum && raum.foto) > 0;
    if (!soll || F.daten) return '';
    if (!imCf.aktiv) return t('Foto nur über den EU-Server');
    if (!raum || raum.foto === undefined) return t('Der EU-Server kann noch keine Fotos');
    if (F.fehler) return t('Foto nicht verfügbar');
    return t('Foto wird geladen …');
  }
  // Foto gross: derselbe Rahmen wie das Streckenbild (60c-streckenbild.js), also auch mit Kreis, Esc und Zurueck zu.
  function imFotoGross(daten, name) {
    if (!imFotoOk(daten)) return false;
    streckenbildZu();
    const o = document.createElement('div');
    o.className = 'sb-schau';
    o.id = 'im-foto-gross';
    o.setAttribute('role', 'dialog');
    o.setAttribute('aria-modal', 'true');
    o.innerHTML = '<p class="sb-hinweis" data-i18n-skip></p><img class="sb-bild" alt="">'
      + '<div class="sb-knoepfe"><button type="button" class="primary">' + imEsc(t('Schließen')) + '</button></div>';
    o.querySelector('p').textContent = name || '';
    o.querySelector('img').alt = t('Foto der Strecke');
    o.querySelector('img').src = daten;
    o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('button')) streckenbildZu(); });
    document.body.appendChild(o);
    return true;
  }

  // ---- Im Raum: Karte "Strecke" und Hinweiszeile -------------------------------------------------------------------
  function imDruckRaumZeichnen(raum) {
    const st = imPlanSt(raum.plan), druck = !!(st && st.d), host = imIstHost();
    const eigen = IM_FOTO_ERLAUBT && host && im.druck && im.druck.foto;
    imFotoInKnopf($('im-ov-foto'), IM_FOTO_ERLAUBT && druck ? (eigen || im.foto.daten) : '');
    const lage = $('im-ov-foto-info');
    if (lage) {
      // Der Host sieht sein Bild immer selbst: ihm sagt die Zeile, ob die anderen es auch sehen.
      const txt = (!IM_FOTO_ERLAUBT || !druck) ? '' : eigen && (!imCf.aktiv || raum.foto === undefined || im.foto.fehler)
        ? (!imCf.aktiv ? t('Foto nur über den EU-Server') : raum.foto === undefined ? t('Der EU-Server kann noch keine Fotos') : t('Foto nicht verfügbar'))
        : eigen ? '' : imFotoLage(st, raum);
      lage.textContent = txt;
      lage.hidden = !txt;
    }
    const zeile = $('im-druck-zeile');
    if (!zeile) return;
    zeile.hidden = !druck;
    if (!druck) return;
    const passt = imIstEchtAusdruck();
    const txt = host ? t('Mitspieler brauchen dieselbe ausgedruckte Strecke.')
      : imVirtuell() ? t('Von einer ausgedruckten Strecke gibt es kein virtuelles Modell: virtuell kannst du hier nicht mitfahren. Mit echtem Auto und derselben ausgedruckten Strecke geht es.')
        : t('Du brauchst dieselbe ausgedruckte Strecke wie der Host.') + (passt ? '' : ' ' + t('Deine App steht auf Bahn.'));
    if ($('im-druck-text').textContent !== txt) $('im-druck-text').textContent = txt;
    const um = $('im-druck-um');
    um.hidden = host || passt;
    const umTxt = t('Auf echtes Fahren mit Ausdruck umstellen');
    if (um.textContent !== umTxt) um.textContent = umTxt;
    $('im-in-foto').hidden = !IM_FOTO_ERLAUBT || !host || !im.druck;
    const fTxt = eigen ? t('Foto ändern') : t('Foto der Strecke');
    if ($('im-in-foto').textContent !== fTxt) $('im-in-foto').textContent = fTxt;
    $('im-in-foto-weg').hidden = !IM_FOTO_ERLAUBT || !eigen;
    const wTxt = t('Foto entfernen');
    if ($('im-in-foto-weg').textContent !== wTxt) $('im-in-foto-weg').textContent = wTxt;
  }
  function imDruckEinrichten() {
    const kn = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', fn); };
    const an = $('im-druck-an'), nameEl = $('im-druck-name'), datei = $('im-foto-datei');
    if (nameEl) { try { nameEl.value = imDruckNameNorm(localStorage.getItem(IM_DRUCK_STORE)); } catch (e) { /* privat */ } }
    if (an) an.addEventListener('change', () => { an.dataset.hand = imIstEchtAusdruck() ? 'druck' : 'sonst'; imZeichnen(); });
    if ($('setting-ontrack')) $('setting-ontrack').addEventListener('change', () => { if (im.an) imInfoLokalNachziehen(); imZeichnen(); });
    const waehlen = () => { if (datei) { datei.value = ''; datei.click(); } };
    kn('im-foto-knopf', waehlen);
    kn('im-in-foto', waehlen);
    kn('im-foto-weg', () => imFotoSetzen(''));
    kn('im-in-foto-weg', () => imFotoSetzen(''));
    kn('im-foto-mini', () => imFotoGross(im.fotoVor, imDruckNameNorm(nameEl && nameEl.value)));
    kn('im-ov-foto', () => imFotoGross((imIstHost() && im.druck && im.druck.foto) || im.foto.daten, imDruckRaumName()));
    kn('im-druck-um', () => { if (imAufAusdruckStellen()) { imInfoLokalNachziehen(); imZeichnen(); } });
    kn('im-opt-knopf', () => imOptKlappen(!$('im-aussen').classList.contains('im-opt-auf')));
    if (datei) datei.addEventListener('change', () => imFotoGewaehlt(datei.files && datei.files[0]));
  }
