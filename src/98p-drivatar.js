  // ============================== DRIVATARE (v1.7.78, WIP) ==============================
  //
  // v1.7.78 BESTELLT: "zeiten lassen sich pro bahnteil messen, richtig? Kannst du das fuer einen Drivatar benutzen? Ich
  // moechte, dass drivatars automatisch erstellt werden, wenn leute online zeiten speichern (ergaenze das in dem menue)
  // und vor allem fuer echte autos als NPC Persoenlichkeit (zB dort im Menue Drivatar auswaehlen) baue das ein".
  //
  // Ein Drivatar ist die schnellste Runde einer Person mit ihren Teilzeiten (Spur, 70b-telemetrie.js: teile[k] = ms seit
  // Rundenstart beim Erreichen von Teil k). Er entsteht von selbst:
  //   - beim Hochladen einer eigenen Zeit mit Spur (Challenges, Community-Strecken, Streckenzeiten);
  //   - beim Laden fremder Spuren (Telemetrie der Bestenlisten, Knopf "Online-Drivatare laden" im KI-Fenster).
  // Schalter: Optionen > Online > "Drivatare aus Online-Zeiten" (ab Werk an).
  //
  // Am NPC (KI-Fenster je echtem NPC-Auto, 98j-ki-persoenlichkeit.js): Zeile "Drivatar". Der NPC misst seine eigenen
  // Kachelzeiten und vergleicht sie mit denen der Person: wo die Person im Verhaeltnis schneller war, faehrt er schneller,
  // wo sie vorsichtig war, langsamer. v1.8.151: er regelt sich je Teil auf ihre Zeit (dvKachelLernen), bis zur Grenze des
  // Autos (MAX-Profil); nicht unter Gelb, in der Box und in der Startrunde (kiLage).

  const DV_STORE = 'omegasim-drivatar.v1';
  const DV_MAX = 60;
  let dvDaten = null;
  let dvTeleGeprueft = false;
  function dvLesen() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DV_STORE) || 'null'); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') d = {};
    if (!Array.isArray(d.liste)) d.liste = [];
    if (!d.wahl || typeof d.wahl !== 'object') d.wahl = {};
    if (d.auto === undefined) d.auto = true;
    return d;
  }
  function dvD() { if (!dvDaten) dvDaten = dvLesen(); return dvDaten; }
  function dvSichern() { try { localStorage.setItem(DV_STORE, JSON.stringify(dvD())); } catch (e) { /* voll */ } }
  function dvAutoAn() { return dvD().auto !== false; }
  // v2.0.55: Bereits lokal gespeicherte eigene Telemetrie-Spuren (omegasim-telemetrie) einmalig als eigene
  // Drivatare uebernehmen, damit schon vor v2.0.55 gefahrene Runden sofort als Drivatar erscheinen.
  function dvAusTelemetrieNachladen() {
    if (dvTeleGeprueft || !dvAutoAn()) return 0;
    dvTeleGeprueft = true;
    if (typeof teleLesen !== 'function') return 0;
    let neu = 0;
    try {
      const td = teleLesen();
      if (!td || typeof td !== 'object') return 0;
      const oCh = typeof chOnline === 'function' ? chOnline() : null;
      const dGer = typeof chGeraet === 'function' ? chGeraet() : 'lokal';
      const vorher = dvD().liste.length;
      Object.keys(td).forEach((sk) => {
        const fahrerMap = td[sk] && td[sk].fahrer;
        if (!fahrerMap || typeof fahrerMap !== 'object') return;
        Object.keys(fahrerMap).forEach((fk) => {
          if (fk.indexOf('fremd:') === 0) return;
          const sp = fahrerMap[fk] && fahrerMap[fk].beste;
          if (!sp || sp.fremd || !Array.isArray(sp.teile)) return;
          const name = (oCh && oCh.fahrer) ? oCh.fahrer : (sp.auto || (typeof t === 'function' ? t('Ich') : 'Ich'));
          const fahrtR = fahrerMap[fk].fahrt && Array.isArray(fahrerMap[fk].fahrt.runden)
            ? fahrerMap[fk].fahrt.runden.map((x) => x.ms) : null;
          dvAusSpur(sp, name, dGer, 'eigen', { liste: 'lokal|' + sk, runden: fahrtR });
        });
      });
      neu = Math.max(0, dvD().liste.length - vorher);
    } catch (e) { /* egal */ }
    return neu;
  }

  // Eine Spur pruefen und als Drivatar merken (je Person und Strecke die schnellste). Rueckgabe: der Eintrag oder null.
  // v1.9.14 BESTELLT: "Verbessere die Drivatars." info (optional) = { liste, runden }: die Bestenliste, aus der die Spur
  // kommt (Herkunft: Challenge, Community, Streckenzeiten), und die Rundenzeiten des Laufs (fuer die Streuung je Runde).
  // Aus den Proben der Spur entsteht der Fahrcharakter (dvCharakter): Bremsen und Beschleunigen je Teil, Streuung.
  function dvAusSpur(spur, fahrer, geraet, quelle, info) {
    if (!dvAutoAn() || !spur || !Array.isArray(spur.teile)) return null;
    const n = +spur.n, ms = +spur.ms, teile = spur.teile.map(Number);
    if (!(n >= 3) || teile.length !== n || !(ms > 1000) || teile[0] !== 0) return null;
    for (let k = 1; k < n; k++) if (!(teile[k] > teile[k - 1]) || teile[k] >= ms) return null;
    let p = null;
    try { p = codeToTrack(String(spur.code || '')); } catch (e) { p = null; }
    if (!p || !p.tiles || p.tiles.length !== n) return null;
    const strecke = typeof skSchluessel === 'function' ? skSchluessel(p.tiles) : String(spur.code);
    const name = String(fahrer || '').slice(0, 16) || t('Unbekannt');
    const id = (quelle === 'eigen' ? 'eigen' : 'on') + '|' + String(geraet || name).slice(0, 40) + '|' + strecke;
    const liste = info && info.liste ? String(info.liste).slice(0, 80) : '';
    const ch = dvCharakter(spur, info && info.runden);
    const d = dvD();
    const alt = d.liste.find((x) => x.id === id);
    if (alt && alt.ms <= ms) {
      alt.fahrer = name;
      // v1.9.14: aeltere Eintraege bekommen Herkunft und Charakter nach, wenn dieselbe Runde noch einmal kommt.
      if (liste && !alt.liste) alt.liste = liste;
      if (ch && !alt.ch && Math.abs(alt.ms - ms) < 1) alt.ch = ch;
      dvSichern(); return alt;
    }
    const e = { id, fahrer: name, geraet: String(geraet || ''), quelle: quelle === 'eigen' ? 'eigen' : 'online', strecke,
      code: String(spur.code), n, ms: Math.round(ms), teile: teile.map(Math.round), datum: Date.now() };
    if (liste) e.liste = liste;
    if (ch) e.ch = ch;
    d.liste = d.liste.filter((x) => x.id !== id).concat([e]);
    if (d.liste.length > DV_MAX) {
      const benutzt = new Set(Object.values(d.wahl));
      const weg = d.liste.filter((x) => !benutzt.has(x.id)).sort((a, b) => a.datum - b.datum).slice(0, d.liste.length - DV_MAX).map((x) => x.id);
      d.liste = d.liste.filter((x) => weg.indexOf(x.id) < 0);
    }
    dvSichern();
    return e;
  }
  // ---- v2.1.40: Streckenuebergreifende Drivatare (Transfer-Modell je Kacheltyp & Kontext) ----
  //
  // Ein Drivatar, der bisher nur auf anderen Strecken gefahren ist, wird ueber ein physikalisches
  // Referenzmodell auf jede beliebige gebaute/gescannte Strecke uebertragen:
  //   1. Referenzzeit je Kachel (dvRefZeiten): reale Bogenlaenge je Carrera-Hybrid-Bauteil (Gerade 43 cm,
  //      Box 86 cm, 60°-Kurve 38,7 cm, 30°-Kurve eng 19,4 cm, 30°-R2 weit 58,6 cm, Haarnadel ~80,0 cm)
  //      geteilt durch Referenztempo je Typ inkl. Anbrems- und Beschleunigungskontext der Nachbarkacheln.
  //   2. Fahrer-Fingerabdruck (dvProfilBauen): aus allen gespeicherten Strecken einer Person wird das
  //      Verhaeltnis gemessen/Referenz je Gesamt, Gruppe (Gerade/Kurve/Haarnadel), Feintyp und Kontext
  //      (Bremszone, Kurvenausgang, Vollgasgerade) gebildet und per Empirical-Bayes-Shrinkage (Vorwissen w0)
  //      stabilisiert, damit auch wenige oder kurze Strecken nicht ueberanpassen. Tempoform (Brems-/Gaspunkte)
  //      und Rundenstreuung werden ebenso uebertragen.
  //   3. Projektion (dvUebertragen): synthetisiert Zielzeiten je Kachel, geschaetzte Rundenzeit und Charakter
  //      fuer die Zielstrecke; echte & virtuelle NPCs nutzen sie direkt wie eine gemessene Runde.
  const DV_REF_BASIS_CMS = 66;
  const DV_REF_SPEED = { gerade: 1.00, enge: 0.86, kurve30w: 0.85, kurve30k: 0.72, kurve60: 0.67, haarnadel: 0.45 };
  function dvKachelKat(tp) {
    if (typeof TILE_TYPE === 'undefined') return 'gerade';
    if (tp === TILE_TYPE.HAIRPIN || tp === TILE_TYPE.HAIRPIN_LEFT) return 'haarnadel';
    if (tp === TILE_TYPE.CURVE_LEFT || tp === TILE_TYPE.CURVE_RIGHT) return 'kurve60';
    if (tp === TILE_TYPE.KLEIN_LEFT || tp === TILE_TYPE.KLEIN_RIGHT) return 'kurve30k';
    if (tp === TILE_TYPE.WEIT_LEFT || tp === TILE_TYPE.WEIT_RIGHT) return 'kurve30w';
    if (tp === TILE_TYPE.ENGE) return 'enge';
    return 'gerade';
  }
  function dvKachelGruppe(kat) {
    if (kat === 'haarnadel') return 'haarnadel';
    if (kat === 'kurve60' || kat === 'kurve30k' || kat === 'kurve30w') return 'kurve';
    return 'gerade';
  }
  function dvKachelLaengeCm(tp) {
    const L = typeof TRACK_TILE_CM === 'number' ? TRACK_TILE_CM : 43;
    const R = typeof TRACK_RADIUS_CM === 'number' ? TRACK_RADIUS_CM : 37;
    const R2 = typeof TRACK_R2_CM === 'number' ? TRACK_R2_CM : 112;
    const RH = typeof TRACK_HAIRPIN_RADIUS_CM === 'number' ? TRACK_HAIRPIN_RADIUS_CM : R / 2;
    const lead = typeof TRACK_HAIRPIN_LEAD_CM === 'number' ? TRACK_HAIRPIN_LEAD_CM : 2 * (L - R * Math.cos(Math.PI / 6));
    if (typeof TILE_TYPE === 'undefined') return L;
    if (tp === TILE_TYPE.PIT) return L * 2;
    if (tp === TILE_TYPE.CURVE_LEFT || tp === TILE_TYPE.CURVE_RIGHT) return R * Math.PI / 3;
    if (tp === TILE_TYPE.KLEIN_LEFT || tp === TILE_TYPE.KLEIN_RIGHT) return R * Math.PI / 6;
    if (tp === TILE_TYPE.WEIT_LEFT || tp === TILE_TYPE.WEIT_RIGHT) return R2 * Math.PI / 6;
    if (tp === TILE_TYPE.HAIRPIN || tp === TILE_TYPE.HAIRPIN_LEFT) return RH * Math.PI + lead;
    return L;
  }
  function dvRefZeiten(tiles) {
    const n = tiles.length;
    const kats = tiles.map((tl) => dvKachelKat(tl && tl.type));
    const v0 = kats.map((k) => DV_REF_SPEED[k] || 1);
    const ref = new Array(n);
    const ctx = new Array(n);
    for (let k = 0; k < n; k++) {
      const vp = v0[(k - 1 + n) % n], vn = v0[(k + 1) % n], vk = v0[k];
      const vIn = Math.min(vk, 0.65 * vk + 0.35 * vp);
      const vOut = Math.min(vk, 0.65 * vk + 0.35 * vn);
      const vEff = 0.50 * vk + 0.25 * vIn + 0.25 * vOut;
      ref[k] = (dvKachelLaengeCm(tiles[k] && tiles[k].type) / (vEff * DV_REF_BASIS_CMS)) * 1000;
      if (kats[k] === 'gerade') {
        const pSlow = vp < 0.80, nSlow = vn < 0.80;
        ctx[k] = (nSlow && !pSlow) ? 'brems' : (pSlow && !nSlow) ? 'ausgang' : (pSlow && nSlow) ? 'kurz' : 'vollgas';
      } else {
        ctx[k] = kats[k];
      }
    }
    return { ref, kats, ctx };
  }
  function dvPersonKey(x) {
    if (!x) return '';
    if (x.personKey) return x.personKey;
    const q = x.quelle === 'eigen' ? 'eigen' : 'on';
    const id = x.geraet ? String(x.geraet) : String(x.fahrer || '').trim().toLowerCase();
    return q + '|' + id;
  }
  function dvPersonKeyAusId(id) {
    if (!id) return '';
    const s = String(id);
    const teile = s.split('|');
    if (teile[0] === 'ueber' && teile.length >= 3) return teile[1] + '|' + teile[2];
    if (teile.length >= 2) return (teile[0] === 'eigen' ? 'eigen' : 'on') + '|' + teile[1];
    return '';
  }
  function dvProfilBauen(eintraege) {
    const klemme = (v, a, b) => Math.max(a, Math.min(b, v));
    const acc = () => ({ dt: 0, ref: 0, n: 0 });
    const gesamt = acc(), grp = {}, kat = {}, ctx = {}, formS = {};
    let streuSum = 0, streuN = 0;
    const streckenSet = new Set();
    const add = (map, key, dt, rf) => {
      const m = map[key] || (map[key] = acc());
      m.dt += dt; m.ref += rf; m.n++;
    };
    eintraege.forEach((x) => {
      if (!x || !Array.isArray(x.teile) || x.teile.length < 3 || !(x.ms > 1000)) return;
      let p = null;
      try { p = codeToTrack(String(x.code || '')); } catch (e) { p = null; }
      if (!p || !p.tiles || p.tiles.length !== x.teile.length) return;
      const src = p.tiles, n = src.length;
      const rz = dvRefZeiten(src);
      let okKacheln = 0;
      for (let k = 0; k < n; k++) {
        const dt = (k + 1 < n ? x.teile[k + 1] : x.ms) - x.teile[k];
        const rf = rz.ref[k];
        if (!(dt > 50) || !(rf > 50)) continue;
        const ratio = dt / rf;
        if (!(ratio > 0.25 && ratio < 4.0)) continue;
        okKacheln++;
        gesamt.dt += dt; gesamt.ref += rf; gesamt.n++;
        const kt = rz.kats[k], gr = dvKachelGruppe(kt), cx = rz.ctx[k];
        add(grp, gr, dt, rf);
        add(kat, kt, dt, rf);
        add(ctx, cx, dt, rf);
        if (x.ch && Array.isArray(x.ch.form) && x.ch.form[k] && x.ch.form[k].length === 3) {
          const fs = formS[cx] || (formS[cx] = { s: [0, 0, 0], n: 0 });
          fs.s[0] += x.ch.form[k][0]; fs.s[1] += x.ch.form[k][1]; fs.s[2] += x.ch.form[k][2]; fs.n++;
        }
      }
      if (okKacheln > 0) {
        streckenSet.add(x.strecke || x.code || x.id);
        if (x.ch && x.ch.streu > 0) { streuSum += x.ch.streu; streuN++; }
      }
    });
    if (!(gesamt.n >= 3 && gesamt.ref > 0)) return null;
    const gesamtRatio = klemme(gesamt.dt / gesamt.ref, 0.35, 2.5);
    const shrink = (m, basis, w0, loF, hiF) => {
      if (!m || !(m.n > 0) || !(m.ref > 0)) return basis;
      const roh = m.dt / m.ref;
      const gemischt = (m.n * roh + w0 * basis) / (m.n + w0);
      return klemme(gemischt, basis * loF, basis * hiF);
    };
    const rGrp = {
      gerade: shrink(grp.gerade, gesamtRatio, 2.0, 0.75, 1.30),
      kurve: shrink(grp.kurve, gesamtRatio, 2.0, 0.75, 1.30),
      haarnadel: shrink(grp.haarnadel, gesamtRatio, 2.0, 0.75, 1.30),
    };
    const rKat = {};
    ['gerade', 'enge', 'kurve60', 'kurve30k', 'kurve30w', 'haarnadel'].forEach((k) => {
      const b = rGrp[dvKachelGruppe(k)] || gesamtRatio;
      rKat[k] = shrink(kat[k], b, 2.0, 0.78, 1.28);
    });
    const rCtx = {};
    ['brems', 'ausgang', 'kurz', 'vollgas'].forEach((c) => {
      rCtx[c] = shrink(ctx[c], rKat.gerade, 3.0, 0.82, 1.22);
    });
    const formCtx = {};
    Object.keys(formS).forEach((c) => {
      const fs = formS[c];
      if (!fs || fs.n < 1) return;
      let f = fs.s.map((v) => klemme(v / fs.n, DV_FORM_GRENZE[0], DV_FORM_GRENZE[1]));
      const mw = (f[0] + f[1] + f[2]) / 3 || 1;
      f = f.map((v) => Math.round(klemme(v / mw, DV_FORM_GRENZE[0], DV_FORM_GRENZE[1]) * 100) / 100);
      if (Math.max(...f) - Math.min(...f) > 0.04) formCtx[c] = f;
    });
    return {
      gesamt: gesamtRatio,
      rGrp, rKat, rCtx,
      beobachtet: { gerade: !!(grp.gerade && grp.gerade.n), kurve: !!(grp.kurve && grp.kurve.n), haarnadel: !!(grp.haarnadel && grp.haarnadel.n) },
      formCtx,
      streu: streuN ? Math.round(klemme(streuSum / streuN, DV_STREU_GRENZE[0], DV_STREU_GRENZE[1]) * 10000) / 10000 : 0,
      strecken: streckenSet.size,
      kacheln: gesamt.n,
    };
  }
  function dvUebertragen(eintraege, dstTiles) {
    if (!Array.isArray(eintraege) || !eintraege.length || !dstTiles || dstTiles.length < 3) return null;
    const profil = dvProfilBauen(eintraege);
    if (!profil) return null;
    const rz = dvRefZeiten(dstTiles), n = dstTiles.length;
    const h = new Array(n);
    const form = new Array(n);
    let hatForm = false;
    for (let k = 0; k < n; k++) {
      const kt = rz.kats[k], cx = rz.ctx[k];
      const fak = kt === 'gerade' ? (profil.rCtx[cx] || profil.rKat.gerade) : (profil.rKat[kt] || profil.gesamt);
      h[k] = Math.max(80, Math.round(rz.ref[k] * fak));
      if (profil.formCtx[cx]) { form[k] = profil.formCtx[cx]; hatForm = true; }
      else form[k] = [1, 1, 1];
    }
    const teile = [0];
    for (let k = 1; k < n; k++) teile.push(teile[k - 1] + h[k - 1]);
    const ms = teile[n - 1] + h[n - 1];
    const neuester = eintraege.slice().sort((a, b) => (b.datum || 0) - (a.datum || 0))[0];
    const pKey = dvPersonKey(neuester);
    const skDst = typeof skSchluessel === 'function' ? skSchluessel(dstTiles) : trackToCode(dstTiles, 0);
    const ch = (hatForm || profil.streu > 0) ? { streu: profil.streu, sq: 'uebertrag' } : null;
    if (ch && hatForm) ch.form = form;
    const out = {
      id: 'ueber|' + pKey + '|' + skDst,
      personKey: pKey,
      fahrer: neuester.fahrer,
      geraet: neuester.geraet || '',
      quelle: neuester.quelle || 'online',
      strecke: skDst,
      code: trackToCode(dstTiles, 0),
      n, ms, teile,
      datum: neuester.datum || Date.now(),
      liste: neuester.liste || '',
      geschaetzt: true,
      quellStrecken: profil.strecken,
      quellKacheln: profil.kacheln,
      profil,
    };
    if (ch) out.ch = ch;
    return out;
  }
  // Drivatare, die auf die Strecke im Editor passen (gleich, gespiegelt oder B<->G2-aequivalent), schnellste zuerst.
  function dvFuerStrecke(tiles) {
    dvAusTelemetrieNachladen();
    tiles = tiles || currentTrackTiles;
    if (!tiles || tiles.length < 3) return [];
    const skJetzt = typeof skSchluessel === 'function' ? skSchluessel(tiles) : '';
    return dvD().liste.filter((x) => {
      if (x.n === tiles.length && dvTeile(x, tiles)) return true;
      return !!(skJetzt && x.strecke && x.strecke === skJetzt && dvTeile(x, tiles));
    }).sort((a, b) => a.ms - b.ms);
  }
  // v2.1.40: Alle verfuegbaren Drivatare fuer eine Strecke: erst exakt gemessene (schnellste zuerst),
  // danach alle von anderen Strecken uebertragenen Fahrer (je Person zusammengefuehrt, schnellste geschaetzte zuerst).
  function dvAlleFuerStrecke(tiles) {
    dvAusTelemetrieNachladen();
    tiles = tiles || currentTrackTiles;
    if (!tiles || tiles.length < 3) return [];
    const exakt = dvFuerStrecke(tiles);
    const gesehen = new Set(exakt.map(dvPersonKey));
    const gruppen = {};
    dvD().liste.forEach((x) => {
      const pk = dvPersonKey(x);
      if (!pk || gesehen.has(pk)) return;
      (gruppen[pk] || (gruppen[pk] = [])).push(x);
    });
    const ueber = [];
    Object.keys(gruppen).forEach((pk) => {
      const p = dvUebertragen(gruppen[pk], tiles);
      if (p) ueber.push(p);
    });
    ueber.sort((a, b) => a.ms - b.ms);
    return exakt.concat(ueber);
  }
  function dvTeile(x, tiles) {
    try {
      const exakt = typeof teleAusrichten === 'function' ? teleAusrichten(x, tiles) : (x.code === trackToCode(tiles, 0) ? x.teile.slice() : null);
      if (exakt) return exakt;
      // v2.0.55: Boxengasse (B = 86 cm) vs zwei Geraden (G2 = 2x43 cm) ueber gemeinsamen Streckenschluessel angleichen.
      if (x && Array.isArray(x.teile) && x.teile.length >= 3 && tiles && tiles.length >= 3
          && typeof skSchluessel === 'function' && x.strecke && x.strecke === skSchluessel(tiles)) {
        const altN = x.teile.length, neuN = tiles.length, ms = +x.ms || 0;
        if (!(ms > 0)) return null;
        const out = [0];
        for (let k = 1; k < neuN; k++) {
          const pos = k * (altN / neuN);
          const i0 = Math.floor(pos), frac = pos - i0;
          const t0 = i0 < altN ? x.teile[i0] : ms;
          const t1 = (i0 + 1) < altN ? x.teile[i0 + 1] : ms;
          const val = Math.round(t0 + (t1 - t0) * frac);
          out.push(Math.max(out[k - 1] + 1, Math.min(ms - (neuN - k), val)));
        }
        return out;
      }
      return null;
    } catch (e) { return null; }
  }

  // ---- v1.9.14: Fahrcharakter aus der Spur ----
  // BESTELLT: "Verbessere die Drivatars." Bisher fuhr ein Drivatar nur die Zeit je Teil. Die Spur hat aber etwa 10 Proben
  // je Sekunde [t, v %, Gas, Bremse, Gang, Lenkung]. Daraus:
  //   form[k] = [Anfang, Mitte, Ende]: das Tempo der Person in den drei Zeitdritteln von Teil k, relativ zu ihrem Mittel auf
  //     dem Teil (0,85 bis 1,15). Spaet bremsen = schneller Anfang, langsames Ende; frueh Gas = schnelles Ende.
  //   streu: Streuung je Runde (Anteil, 0,3 bis 2,5 %): aus ihren Rundenzeiten, wenn der Lauf mindestens drei hatte (die
  //     langsamste faellt weg, sie hat oft den Boxenstopp), sonst aus der Unruhe am Gas (mittlere Aenderung je Probe).
  //     Ohne Proben und Runden 0: dann faehrt er wie bisher jede Runde gleich.
  // Wirkt auf echte NPCs (dvTempo, Deckel weiter das MAX-Profil) und virtuelle (vfDvFaktor, Grenze 50 bis 200 %).
  const DV_FORM_GRENZE = [0.85, 1.15];
  const DV_STREU_GRENZE = [0.003, 0.025];
  function dvCharakter(spur, runden) {
    const n = +spur.n, teile = spur.teile.map(Number), ms = +spur.ms;
    const pr = Array.isArray(spur.proben) ? spur.proben.filter((p) => Array.isArray(p) && isFinite(+p[0]) && isFinite(+p[1])) : [];
    let form = null, streu = 0, quelle = '';
    if (pr.length >= n * 2) {
      form = [];
      let auffaellig = 0;
      for (let k = 0; k < n; k++) {
        const a = teile[k], b = k + 1 < n ? teile[k + 1] : ms, L = b - a, s = [0, 0, 0], z = [0, 0, 0];
        for (const p of pr) {
          const tt = +p[0];
          if (tt < a || tt >= b) continue;
          const j = Math.min(2, Math.floor((tt - a) / L * 3));
          s[j] += Math.max(0, +p[1]); z[j]++;
        }
        const v = s.map((x, j) => (z[j] ? x / z[j] : null));
        const da = v.filter((x) => x !== null);
        const mittel = da.length ? da.reduce((q, x) => q + x, 0) / da.length : 0;
        if (da.length < 2 || !(mittel > 1)) { form.push([1, 1, 1]); continue; }
        let f = v.map((x) => Math.max(DV_FORM_GRENZE[0], Math.min(DV_FORM_GRENZE[1], (x === null ? mittel : x) / mittel)));
        const m = (f[0] + f[1] + f[2]) / 3;
        f = f.map((x) => Math.round(Math.max(DV_FORM_GRENZE[0], Math.min(DV_FORM_GRENZE[1], x / m)) * 100) / 100);
        if (Math.max(...f) - Math.min(...f) > 0.06) auffaellig++;
        form.push(f);
      }
      if (!auffaellig) form = null;
    }
    const r = Array.isArray(runden) ? runden.map(Number).filter((x) => x > 1000 && isFinite(x)) : [];
    if (r.length >= 3) {
      const o = r.slice().sort((x, y) => x - y).slice(0, r.length - 1);
      const mw = o.reduce((q, x) => q + x, 0) / o.length;
      const sd = Math.sqrt(o.reduce((q, x) => q + (x - mw) * (x - mw), 0) / o.length);
      streu = sd / mw; quelle = 'runden';
    } else if (pr.length >= 20 && pr.every((p) => isFinite(+p[2]))) {
      let su = 0, an = 0;
      for (let i = 1; i < pr.length; i++) { if (+pr[i][2] > 5 || +pr[i - 1][2] > 5) { su += Math.abs(+pr[i][2] - +pr[i - 1][2]); an++; } }
      if (an >= 10) { streu = 0.004 + (su / an) * 0.0006; quelle = 'gas'; }
    }
    if (streu > 0) streu = Math.round(Math.max(DV_STREU_GRENZE[0], Math.min(DV_STREU_GRENZE[1], streu)) * 10000) / 10000;
    if (!form && !streu) return null;
    const ch = { streu };
    if (form) ch.form = form;
    if (quelle) ch.sq = quelle;
    return ch;
  }
  // Charakter fuer eine Strecke ausgerichtet: in Fahrtrichtung der Person je Teil wie gespeichert. Auf der gespiegelten
  // Strecke (andersherum gefahren) passen ihre Brems- und Gaspunkte nicht, dort gilt nur die Streuung.
  function dvCharakterFuer(x, tiles) {
    const ch = x && x.ch;
    if (!ch) return { form: null, streu: 0 };
    let gleich = false;
    try { gleich = x.code === trackToCode(tiles, 0); } catch (e) { gleich = false; }
    const form = gleich && Array.isArray(ch.form) && ch.form.length === tiles.length ? ch.form : null;
    return { form, streu: Math.max(0, Math.min(DV_STREU_GRENZE[1], +ch.streu || 0)) };
  }
  // Tempoform an der Stelle p (0 bis 1) im Teil: linear zwischen den Mitten der Drittel.
  function dvFormWert(f, p) {
    if (!f) return 1;
    const q = Math.max(0, Math.min(1, p)) * 3 - 0.5;
    if (q <= 0) return f[0];
    if (q >= 2) return f[2];
    const i = Math.floor(q), r = q - i;
    return f[i] + (f[i + 1] - f[i]) * r;
  }
  // Abweichung einer Runde: normalverteilt mit der Streuung, hoechstens 2,5-fach.
  function dvRundenStreuung(streu) {
    if (!(streu > 0)) return 0;
    const u = Math.max(1e-9, Math.random()), v = Math.random();
    const g = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    return Math.max(-2.5, Math.min(2.5, g)) * streu;
  }
  // Herkunft aus der Liste der Spur: 'lokal', 'challenge', 'community', 'strecke' (Streckenzeiten) oder '' (unbekannt).
  function dvHerkunft(x) {
    const l = x && x.liste ? String(x.liste) : '';
    if (!l) return '';
    if (l.indexOf('lokal|') === 0) return 'lokal';
    if (l.indexOf('community|') === 0) return 'community';
    if (l.indexOf('strecke|') === 0) return 'strecke';
    return 'challenge';
  }
  function dvHerkunftText(x) {
    const h = dvHerkunft(x);
    const txt = h === 'lokal' ? '' : h === 'community' ? t('Community') : h === 'strecke' ? t('Streckenzeiten') : h === 'challenge' ? t('Challenge') : '';
    return x && x.quelle === 'eigen' ? (txt ? txt + ', ' : '') + t('eigene Zeit') : txt;
  }
  // v1.7.95 BESTELLT: "For NPCs with a drivatar, add a pictogram label (maybe a helmet?) next to their names in fitting places
  // (eg the results screen?)". Ein kleiner Helm (SVG, Farbe des Texts) mit dem Namen der Person, deren Runde der NPC faehrt;
  // mit kurz = true nur der Helm (Zeittafel), der Name steht dann im Tooltip.
  const DV_HELM_SVG = '<svg class="dv-helm-bild" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 15.2C3.2 8.9 7.6 4.5 13.4 4.5c4.6 0 7.6 3 7.6 7.1v3.1c0 .9-.7 1.6-1.6 1.6h-6.6l-1.3 2.6H5.3c-1.2 0-2.1-1-2.1-2.1z" fill="currentColor"/><path d="M12.6 9.2h7.9c.3.8.5 1.6.5 2.4v1.3h-6.9c-.9 0-1.5-.7-1.5-1.5z" fill="#0b0d12" opacity=".75"/><path d="M5.2 13.6c1.9-.2 3.6.4 4.9 1.6" stroke="#0b0d12" stroke-width="1.1" fill="none" opacity=".55"/></svg>';
  // v1.9.14 BESTELLT: "Verbessere die Drivatars." herkunft (optional, schon uebersetzt) steht im Tooltip, mit
  // mitHerkunft = true auch sichtbar hinter dem Namen (Startaufstellung). kurz = 'name': Helm mit Namen (Rennstand im HUD,
  // vorher nur der Helm, der Name stand im Tooltip und war am Handy nicht zu sehen).
  function dvHelmHtml(fahrer, kurz, herkunft, mitHerkunft) {
    const e = (x) => String(x || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const titel = t('Drivatar') + ': ' + (fahrer || '?') + (herkunft ? ' (' + herkunft + ')' : '');
    return '<span class="dv-helm" title="' + e(titel) + '" aria-label="' + e(titel) + '" data-i18n-skip>' + DV_HELM_SVG
      + (kurz === true ? '' : '<span class="dv-helm-name">' + e(fahrer) + '</span>')
      + (mitHerkunft && herkunft ? '<small class="dv-helm-herkunft">' + e(herkunft) + '</small>' : '') + '</span>';
  }
  // Helm fuer ein echtes NPC-Auto (Rolle ghost) mit gewaehltem Drivatar, sonst ''.
  function dvHelmFuerAuto(car, kurz, mitHerkunft) {
    try { const x = car && car.role === 'ghost' ? dvWahl(car) : null; return x ? dvHelmHtml(x.fahrer, kurz, dvHerkunftText(x), mitHerkunft) : ''; } catch (e) { return ''; }
  }
  function dvName(x) { return x ? x.fahrer + ' · ' + (x.geschaetzt ? '~' : '') + dvZeitText(x.ms) : t('Aus'); }
  function dvZeitText(ms) { return (ms / 1000).toFixed(2).replace('.', lang === 'en' ? '.' : ',') + ' s'; }
  function dvWahl(car, tiles) {
    const id = typeof kiAutoId === 'function' ? kiAutoId(car) : null;
    if (!id) return null;
    const w = dvD().wahl[id];
    if (!w) return null;
    const alle = dvAlleFuerStrecke(tiles);
    const direkt = alle.find((x) => x.id === w);
    if (direkt) return direkt;
    // v2.1.40: Wechselt die Strecke, bleibt die gewaehlte Person ueber ihren Personenschluessel aktiv
    // (exakt falls dort schon gefahren, sonst geschaetzt uebertragen).
    const pk = dvPersonKeyAusId(w);
    return pk ? (alle.find((x) => dvPersonKey(x) === pk) || null) : null;
  }
  function dvWahlSetzen(car, dvId) {
    const id = kiAutoId(car);
    if (!id) return;
    const d = dvD();
    if (dvId) d.wahl[id] = dvId; else delete d.wahl[id];
    dvSichern();
    car.dvZ = null;
    car.dvWahlMerk = null;
  }
  // Fremde Spuren dieser Strecke holen (Streckenzeiten, passende Community-Strecken und Challenges) und merken.
  // v1.9.14 BESTELLT: "Verbessere die Drivatars." Der Community-Zweig fragte `typeof communityStrecken` ab, eine Funktion,
  // die es im Client nie gab: Community- und Challenge-Listen kamen also nie dazu, nur die Streckenzeiten. Die echten
  // Quellen: communityOnline (zuletzt geladene Community-Liste, 72-challenges.js) und communityLesen() (lokal), beide
  // { tracks: [{ id, code }] }, Liste 'community|<id>' (virtuell '|v'); die Challenges CH_ALLE mit ihrem Code, Liste
  // chSchluessel(id, modus, preset, virtuell) = '<id>|<modus>|<preset>' (virtuell '|v'), Modi hotlap und rennen, Preset
  // propacejka (seit 1.7.76) und pro (die alten Listen). Gleich heisst: derselbe Code (vor einem '@') oder gespiegelt.
  function dvListenFuerStrecke(tiles) {
    const listen = [];
    const dazu = (l) => { if (l && listen.indexOf(l) < 0) listen.push(l); };
    if (!tiles || tiles.length < 3) return listen;
    try { dazu('strecke|' + skSchluessel(tiles)); } catch (e) { /* egal */ }
    // v1.8.105: Spuren von vor dem neuen Schluessel (Boxengasse = zwei Geraden) liegen unter dem alten.
    try { dazu('strecke|' + skSchluesselAlt(tiles)); } catch (e) { /* egal */ }
    let codes = [];
    try { codes = [trackToCode(tiles, 0), trackToCode(chSpiegelTiles(tiles), 0)]; } catch (e) { codes = []; }
    // Gespeicherte Codes sind nicht immer in Kurzform (Challenges etwa 'SGGRR' statt 'SG2R2'): erst ueber codeToTrack
    // normalisieren, wie communityFinde.
    const passt = (c) => {
      let k = String(c || '').split('@')[0];
      try { const p = codeToTrack(k); if (p && p.tiles) k = trackToCode(p.tiles, 0); } catch (e) { /* roh vergleichen */ }
      return codes.indexOf(k) >= 0;
    };
    try {
      const tracks = [];
      if (typeof communityOnline !== 'undefined' && communityOnline && Array.isArray(communityOnline.tracks)) tracks.push(...communityOnline.tracks);
      if (typeof communityLesen === 'function') { const lo = communityLesen(); if (lo && Array.isArray(lo.tracks)) tracks.push(...lo.tracks); }
      tracks.forEach((s) => { if (s && s.id && passt(s.code)) { dazu('community|' + s.id); dazu('community|' + s.id + '|v'); } });
    } catch (e) { /* egal */ }
    try {
      if (typeof CH_ALLE !== 'undefined' && typeof chSchluessel === 'function') {
        const presets = [typeof chPreset !== 'undefined' ? chPreset : 'propacejka', 'pro'];
        CH_ALLE.forEach((c) => {
          if (!c || !c.id || c.studie || !passt(c.code)) return;
          for (const modus of ['hotlap', 'rennen']) for (const pr of presets) { dazu(chSchluessel(c.id, modus, pr, false)); dazu(chSchluessel(c.id, modus, pr, true)); }
        });
      }
    } catch (e) { /* egal */ }
    return listen;
  }
  // Je Liste die sechs schnellsten Geraete; mit dem neuen Apps Script (?spurstrecke, v1.9.14) alles in einer Abfrage.
  function dvOnlineLaden() {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3 || typeof spurListeHolen !== 'function') return Promise.resolve(0);
    const listen = dvListenFuerStrecke(tiles);
    const vorher = dvD().liste.length;
    const merken = (r, l) => { if (r && r.spur) dvAusSpur(r.spur, r.fahrer, r.geraet, r.geraet === chGeraet() ? 'eigen' : 'online', { liste: l || r.liste }); };
    const einzeln = () => Promise.all(listen.map((l) => spurListeHolen(l).then((m) => {
      if (!m) return null;
      const g = Object.keys(m).sort((a, b) => m[a].zeit_ms - m[b].zeit_ms).slice(0, 6);
      return Promise.all(g.map((ge) => spurHolen(l, ge).then((r) => merken(r, l))));
    }).catch(() => null)));
    return dvSpurStreckeHolen(tiles).then((alle) => {
      if (alle) { alle.forEach((r) => merken(r, r.liste)); return null; }
      return einzeln();
    }).then(() => dvD().liste.length - vorher);
  }
  // v1.9.14: ?spurstrecke=<code>,<gespiegelt> (neues Apps Script): je Geraet die schnellste Spur dieser Strecke ueber alle
  // Listen. Ein altes Skript kennt die Abfrage nicht (Antwort ohne 'spuren'): dann null, und es geht Liste fuer Liste.
  function dvSpurStreckeHolen(tiles) {
    const url = typeof spurUrl === 'function' ? spurUrl() : '';
    if (!url) return Promise.resolve(null);
    let codes = [];
    try { codes = [trackToCode(tiles, 0), trackToCode(chSpiegelTiles(tiles), 0)]; } catch (e) { return Promise.resolve(null); }
    const q = 'spurstrecke=' + encodeURIComponent(codes.filter((c, i) => codes.indexOf(c) === i).join(','));
    return fetch(spurAbfrage(url, q)).then((r) => r.json())
      .then((j) => (j && j.ok && j.spurstrecke && Array.isArray(j.spuren) ? j.spuren.filter((s) => s && s.spur) : null))
      .catch(() => null);
  }

  // ---- Der Haken: Faktor auf das Zieltempo (ghostTick, 90-ghosts.js) ----
  // v1.8.151 BESTELLT: "drivatare: npcs schaffen nicht die zielzeiten, bitte pruefen". Gemessen in der Rennsimulation
  // (ein NPC Mittel, SR3G2R3G, Runden 8,2 bis 8,5 s): Drivatar 7,0 s -> unveraendert 8,2 bis 8,5 s (Faktor 1,04 ohne
  // Wirkung), Drivatar 9,5 s -> 8,7 bis 9,0 s. Drei Ursachen: (1) der Faktor war auf 85 bis 104 % geklemmt, und das
  // Rundentempo zog nur mit der Wurzel (R^0,5) zur Person hin, die Runde kam ihrer Zeit also nie nahe; (2) nach dem Faktor
  // deckelten Kurvenboden, R2-Deckel und Haarnadel-Deckel auf das Mittel-Tempo, schneller ging es nur auf Geraden;
  // (3) die Teilzeiten liefen auf der Wanduhr (performance.now) statt auf der Renn-Uhr (eine Pause zaehlte mit).
  // Jetzt eine Regelung je Teil: der NPC misst seine echte Zeit auf Teil k und stellt dort seinen Faktor m[k] so nach,
  // dass er die Zeit der Person faehrt (m neu = m alt * gemessen / Ziel, je Messung hoechstens -20 / +25 %). So bleibt ihr
  // Rhythmus je Teil, und die Runde stimmt. Der Faktor wirkt am Ende der Tempokette (dvZielTempo), bis zur Grenze des
  // Autos: schneller als das MAX-Profil (ghostMaxTempo: Gerade, Kurve, R2, Haarnadel, Bremsrampe) geht es nicht, langsamer
  // als der Fahrboden (Leseschwelle) auch nicht. Haengt ein Teil an der Grenze, waechst sein Faktor nicht weiter, und die
  // fehlende Zeit holen die freien Teile (ihr Ziel mal s). Schafft das Auto die Runde gar nicht, faehrt es am Limit, und
  // das KI-Fenster sagt es. Nichts davon kostet im Takt mehr als ein paar Vergleiche: gerechnet wird je Teilwechsel.
  const DV_M_GRENZE = [0.5, 2.0];        // Faktor je Teil
  const DV_SCHRITT = [0.8, 1.25];        // Aenderung je Messung
  const DV_S_GRENZE = [0.6, 1.4];        // Ausgleich der freien Teile fuer Teile an der Grenze
  function dvZustand(car, x) {
    const n = currentTrackTiles.length;
    if (!car.dvZ || car.dvZ.id !== x.id || car.dvZ.n !== n || car.dvZ.tiles !== currentTrackTiles) {
      const ziel = dvTeile(x, currentTrackTiles), h = [];
      if (ziel) for (let k = 0; k < n; k++) h.push((k + 1 < n ? ziel[k + 1] : x.ms) - ziel[k]);
      // v1.9.14: Charakter (Tempoform je Teil, Streuung je Runde; eps = Abweichung der laufenden Runde).
      const ch = dvCharakterFuer(x, currentTrackTiles);
      car.dvZ = { id: x.id, tiles: currentTrackTiles, n, h, H: h.reduce((a, b) => a + b, 0), a: new Array(n).fill(0), m: new Array(n).fill(0),
        grenze: new Array(n).fill(false), kachel: null, seit: 0, fSum: 0, fN: 0, capN: 0, skip: 2, s: 1, faktor: 1, mMittel: 1,
        form: ch.form, streu: ch.streu, eps: 0, basis: 1 };
    }
    return car.dvZ;
  }
  // Teil k fertig: dauer = gemessene Zeit (ms), fAvg = mittlerer Faktor darauf, gedeckelt = er hing meist an der Grenze.
  function dvKachelLernen(st, k, dauer, fAvg, gedeckelt) {
    const n = st.n, ziel = st.h[k] * (st.grenze[k] ? 1 : st.s);
    if (!(dauer > 60 && dauer < 20000) || !(ziel > 0)) return;
    const alt = st.a[k];
    // Ausreisser (Stau hinter einem anderen Auto, Abflug): mehr als doppelt oder weniger als halb so lang wie zuletzt.
    if (alt && (dauer > alt * 2 || dauer < alt / 2)) return;
    st.a[k] = dauer;
    // Bezug ist der Faktor, der auf dem Teil galt (bei einem noch ungeregelten Teil das Mittel der anderen).
    const mAlt = st.m[k] || (fAvg > 0 ? fAvg : 0) || st.mMittel || 1;
    let mNeu = (fAvg > 0 ? fAvg : mAlt) * dauer / ziel;
    mNeu = Math.max(mAlt * DV_SCHRITT[0], Math.min(mAlt * DV_SCHRITT[1], mNeu));
    // An der Grenze nicht weiter in die Richtung drehen, die nichts mehr bringt (kein Aufwickeln).
    st.grenze[k] = !!gedeckelt && ((mNeu > mAlt && dauer > ziel) || (mNeu < mAlt && dauer < ziel));
    if (st.grenze[k]) mNeu = mAlt;
    st.m[k] = Math.max(DV_M_GRENZE[0], Math.min(DV_M_GRENZE[1], mNeu));
    // Mittel der geregelten Teile (gilt fuer die noch ungemessenen) und Ausgleich s fuer die Teile an der Grenze.
    let mS = 0, mN = 0, festA = 0, freiH = 0;
    for (let i = 0; i < n; i++) {
      if (st.m[i]) { mS += st.m[i]; mN++; }
      if (st.grenze[i]) festA += st.a[i] || st.h[i]; else freiH += st.h[i];
    }
    st.mMittel = mN ? mS / mN : 1;
    st.s = freiH > 0 ? Math.max(DV_S_GRENZE[0], Math.min(DV_S_GRENZE[1], (st.H - festA) / freiH)) : 1;
  }
  // Gemessene Runde (Summe der letzten Teilzeiten) oder 0, solange nicht jedes Teil gemessen ist.
  function dvRundeGemessen(st) {
    let A = 0;
    for (let i = 0; i < st.n; i++) { if (!(st.a[i] > 0)) return 0; A += st.a[i]; }
    return A;
  }
  // Am Limit: Teile haengen an der Grenze, und die Runde bleibt mehr als 3 % neben dem Ziel (zu langsam: schneller als das
  // MAX-Profil geht nicht; zu schnell: langsamer als der Fahrboden auch nicht, sonst liest das Auto die Bahn nicht mehr).
  function dvAmLimit(st) {
    const A = dvRundeGemessen(st);
    return A > 0 && Math.abs(A / st.H - 1) > 0.03 && st.grenze.some(Boolean);
  }
  // v1.8.151: die Wahl im Takt nur nachschlagen, nicht jedes Mal alle Drivatare filtern und ausrichten (dvFuerStrecke
  // legt Felder an); neu gesucht wird erst, wenn sich Wahl, Strecke oder Liste aendern.
  function dvWahlImTakt(car) {
    const id = kiAutoId(car), d = dvD();
    const w = id ? d.wahl[id] : null;
    if (!w) return null;
    const c = car.dvWahlMerk;
    if (c && c.w === w && c.tiles === currentTrackTiles && c.liste === d.liste) return c.x;
    const x = dvWahl(car);
    car.dvWahlMerk = { w, tiles: currentTrackTiles, liste: d.liste, x };
    return x;
  }
  function dvTempo(car) {
    if (!car || car.role !== 'ghost' || !car.ghost) return 1;
    // Nicht unter Gelb, in der Box, in der Startrunde: das angefangene Teil zaehlt nicht, und nach dem Wiederanfahren
    // wird ein Teil uebersprungen (es enthaelt das Beschleunigen).
    if (typeof kiLage !== 'function' || !kiLage(car)) { if (car.dvZ && car.dvZ.kachel !== null) { car.dvZ.kachel = null; car.dvZ.skip = Math.max(car.dvZ.skip, 1); } return 1; }
    const x = dvWahlImTakt(car);
    if (!x) return 1;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const ti = car.ghost.tileIndex;
    if (!n || ti === null || ti === undefined) return 1;
    const st = dvZustand(car, x);
    if (st.h.length !== n) return 1;
    const now = rennZeitJetzt(), k = ((ti % n) + n) % n;
    if (st.kachel !== k) {
      if (st.kachel !== null && (st.kachel + 1) % n === k && st.seit) {
        if (st.skip > 0) st.skip--;
        // v1.9.14: die Rundenabweichung eps herausrechnen, sonst lernt m[k] sie mit und die naechste Runde legt eine neue
        // obendrauf (Streuung schaukelt sich auf das Drei- bis Vierfache der Person auf).
        else dvKachelLernen(st, st.kachel, now - st.seit, (st.fN ? st.fSum / st.fN : st.faktor) / (1 + (st.eps || 0)), st.fN > 0 && st.capN * 2 > st.fN);
      }
      // v1.9.14: neue Runde = neue Abweichung (Streuung der Person); ohne Streuung 0 wie bisher.
      if (k === 0 && st.kachel !== null) st.eps = dvRundenStreuung(st.streu);
      st.kachel = k; st.seit = now; st.fSum = 0; st.fN = 0; st.capN = 0;
      st.basis = (st.m[k] || st.mMittel || 1) * (1 + st.eps);
      st.faktor = st.basis;
    }
    // v1.9.14: Brems- und Gaspunkte der Person: die Tempoform des Teils ueber den Zeitanteil (erwartet: die zuletzt
    // gemessene Zeit, sonst ihre). Der Faktor samt Form und Streuung geht in fSum ein, damit das Lernen je Teil (mNeu = fAvg
    // * gemessen / Ziel) den reinen Teilfaktor findet; die Form hat das Mittel 1, die Runde bleibt also gleich lang.
    // Schneller als das MAX-Profil wird es dadurch nirgends (dvZielTempo deckelt), also nicht abflug-gefaehrlicher.
    if (st.form) {
      const erw = st.a[k] || st.h[k] * st.s || 1;
      st.faktor = st.basis * dvFormWert(st.form[k], (now - st.seit) / erw);
    }
    st.fSum += st.faktor; st.fN++;
    return st.faktor;
  }
  // Am Ende der Tempokette in ghostTick: das fertige Ziel mal Faktor, hoechstens bis zum MAX-Profil an dieser Stelle,
  // hoechstens bis zum Fahrboden hinunter. Zaehlt mit, wie oft die Grenze griff (dvTempo wertet es je Teil aus).
  function dvZielTempo(car, target, f) {
    if (!(target > 0.05) || f === 1) return target;
    let t = target * f;
    if (f > 1) {
      const g = typeof ghostMaxTempo === 'function' ? ghostMaxTempo(car) : 1;
      if (t > g) t = Math.max(target, g);
    } else {
      const boden = Math.min(target, GHOST_FAHR_MIN);
      if (t < boden) t = boden;
    }
    if (car.dvZ && t !== target * f) car.dvZ.capN++;
    return t;
  }

  // ---- Fenster: Zeile im KI-Fenster, Auswahl-Popup mit geschaetzter Zeit und Knopf zum Laden ----
  function dvProfilKurzText(x) {
    const teile = [];
    if (x && x.geschaetzt) {
      const s = x.quellStrecken || 1;
      teile.push(s === 1 ? t('Geschätzt aus 1 Strecke') : t('Geschätzt aus {s} Strecken').replace('{s}', s));
      if (x.profil && x.profil.rGrp && x.profil.gesamt) {
        const g = x.profil.gesamt, b = x.profil.beobachtet || {};
        const diff = (r) => Math.round((g / r - 1) * 100);   // positiv = hier staerker als im eigenen Schnitt
        const fmt = (lbl, r) => {
          const d = diff(r);
          return lbl + ' ' + (d >= 0 ? '+' : '') + d + ' %';
        };
        const werte = [];
        if (b.gerade) werte.push(fmt(t('Gerade'), x.profil.rGrp.gerade));
        if (b.kurve) werte.push(fmt(t('Kurve'), x.profil.rGrp.kurve));
        if (b.haarnadel) werte.push(fmt(t('Haarnadel'), x.profil.rGrp.haarnadel));
        if (werte.length) teile.push(werte.join(' · '));
      }
    }
    return teile.join(' · ');
  }
  const dvWahlStil = document.createElement('style');
  dvWahlStil.textContent = `
    .dv-wahl-popup .k-pause-dialog { width: min(640px, 95vw); max-height: 92vh; max-height: 92dvh;
      display: flex; flex-direction: column; gap: 8px; overflow: hidden; box-sizing: border-box; }
    .dv-wahl-popup h2 { display: flex; align-items: center; gap: 6px; margin: 0; font-size: 16px; flex: 0 0 auto; }
    .dv-wahl-unter { margin: -4px 0 0; font-size: 12.5px; color: var(--muted); flex: 0 0 auto; }
    .dv-wahl-liste { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; padding: 2px; }
    .dv-wahl-kat { margin: 6px 0 2px; padding: 4px 10px; border-radius: 6px; font-size: 11.5px; font-weight: 700;
      letter-spacing: .08em; text-transform: uppercase; color: #f3f4f6;
      background: linear-gradient(90deg, rgba(0,163,224,.18), rgba(255,255,255,.03)); border-left: 3px solid var(--k-blau); }
    .dv-wahl-kat:first-child { margin-top: 0; }
    .dv-wahl-popup .k-pause-dialog .dv-wahl-eintrag { display: flex; flex-direction: column; align-items: stretch; gap: 3px;
      padding: 9px 12px; border-radius: 8px; border: 2px solid rgba(255,255,255,.08); background: #191d25; color: #fff;
      text-align: left; text-transform: none; letter-spacing: 0; min-height: 0; cursor: pointer; }
    .dv-wahl-popup .k-pause-dialog .dv-wahl-eintrag:hover,
    .dv-wahl-popup .k-pause-dialog .dv-wahl-eintrag.menu-nav-sel { background: #242a36; border-color: #fff; color: #fff; outline: 0; }
    .dv-wahl-popup .k-pause-dialog .dv-wahl-eintrag.aktuell { border-color: var(--k-blau); background: rgba(0,163,224,.14); }
    .dv-wahl-zeile-kopf { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .dv-wahl-links { display: inline-flex; align-items: center; gap: 7px; min-width: 0; font-weight: 700; font-size: 14px; }
    .dv-wahl-links .dv-helm-bild { width: 16px; height: 16px; flex: 0 0 auto; color: var(--k-blau); }
    .dv-wahl-rechts { display: inline-flex; align-items: center; gap: 7px; flex: 0 0 auto; }
    .dv-wahl-zeit { font-weight: 800; font-size: 14.5px; font-variant-numeric: tabular-nums; color: #fff; }
    .dv-wahl-eintrag.geschaetzt .dv-wahl-zeit { color: #ffd166; }
    .dv-wahl-badge { padding: 1px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700; letter-spacing: .04em;
      text-transform: uppercase; background: rgba(61,220,132,.18); border: 1px solid rgba(61,220,132,.45); color: #9cf5c3; }
    .dv-wahl-eintrag.geschaetzt .dv-wahl-badge { background: rgba(255,209,102,.16); border-color: rgba(255,209,102,.45); color: #ffe399; }
    .dv-wahl-sub { font-size: 11.5px; color: var(--muted, #9aa4b1); line-height: 1.3; }
    .dv-wahl-fuss { display: flex; gap: 8px; flex: 0 0 auto; }
    .dv-wahl-fuss button { flex: 1 1 auto; min-height: 38px; text-align: center; }
    .dv-wahl-leer { padding: 12px; font-size: 13px; color: var(--muted); text-align: center; }
    .ki-dv .gk-w > b, [data-feld="npc-drivatar"] .gk-w > b { cursor: pointer; }
    .ki-dv .gk-w > b::after, [data-feld="npc-drivatar"] .gk-w > b::after { content: ' \\25BE'; opacity: .65; }
  `;
  document.head.appendChild(dvWahlStil);
  let dvAuswahlAuto = null;
  let dvAuswahlModus = 'echt';
  function dvAuswahlOffen() { const f = document.getElementById('dv-wahl-popup'); return !!(f && !f.hidden); }
  function dvAuswahlSchliessen() {
    const f = document.getElementById('dv-wahl-popup');
    if (!f || f.hidden) return false;
    f.hidden = true;
    dvAuswahlAuto = null;
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    return true;
  }
  function dvAuswahlZeichnen() {
    const f = document.getElementById('dv-wahl-popup');
    if (!f || f.hidden) return;
    const dlg = f.querySelector('.k-pause-dialog');
    if (!dlg) return;
    const tiles = currentTrackTiles;
    const alle = dvAlleFuerStrecke(tiles);
    const exakt = alle.filter((x) => !x.geschaetzt);
    const ueber = alle.filter((x) => x.geschaetzt);
    const istVirt = dvAuswahlModus === 'virtuell';
    const aktivEcht = !istVirt && dvAuswahlAuto ? dvWahl(dvAuswahlAuto, tiles) : null;
    const virtAn = istVirt && typeof vfDvAn === 'function' ? vfDvAn() : false;
    const virtWahl = istVirt && typeof vfDvGepinnt === 'function' ? vfDvGepinnt() : [];
    const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    dlg.innerHTML = '';
    const h = document.createElement('h2');
    h.innerHTML = esc(t('Drivatar wählen')) + ' <span class="wip-tag">WIP</span>';
    dlg.appendChild(h);
    const u = document.createElement('div');
    u.className = 'dv-wahl-unter';
    const nTeile = tiles && tiles.length ? tiles.length : 0;
    u.textContent = nTeile >= 3
      ? t('Aktuelle Strecke ({n} Teile) · gemessene und geschätzte Rundenzeiten').replace('{n}', nTeile)
      : t('Keine Strecke im Editor.');
    dlg.appendChild(u);
    const liste = document.createElement('div');
    liste.className = 'dv-wahl-liste';
    const zeileKnopf = (opts) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'k-knopf dv-wahl-eintrag' + (opts.aktuell ? ' aktuell' : '') + (opts.geschaetzt ? ' geschaetzt' : '');
      if (opts.id !== undefined) b.dataset.dvId = opts.id;
      if (opts.pk) b.dataset.dvPk = opts.pk;
      if (opts.ms) b.dataset.dvMs = String(opts.ms);
      b.innerHTML = '<div class="dv-wahl-zeile-kopf"><span class="dv-wahl-links">' + opts.linksHtml + '</span>'
        + '<span class="dv-wahl-rechts">' + (opts.rechtsHtml || '') + '</span></div>'
        + (opts.sub ? '<div class="dv-wahl-sub">' + esc(opts.sub) + '</div>' : '');
      b.onclick = (e) => { e.stopPropagation(); opts.onClick(); };
      liste.appendChild(b);
      return b;
    };
    if (istVirt) {
      zeileKnopf({
        id: 'aus',
        aktuell: !virtAn,
        linksHtml: esc(t('Aus')),
        rechtsHtml: !virtAn ? '<span class="dv-wahl-badge">' + esc(t('Aktiv')) + '</span>' : '',
        sub: t('Virtuelle NPCs fahren ohne Drivatar nach eingestellter NPC-Stärke.'),
        onClick: () => {
          try { localStorage.setItem(VF_DV_STORE, 'aus'); } catch (e) { /* egal */ }
          dvAuswahlSchliessen();
          if (typeof vfGarageNeu === 'function') vfGarageNeu();
        },
      });
      zeileKnopf({
        id: 'auto',
        aktuell: virtAn && !virtWahl.length,
        linksHtml: esc(t('Automatisch (schnellste)')),
        rechtsHtml: virtAn && !virtWahl.length ? '<span class="dv-wahl-badge">' + esc(t('Aktiv')) + '</span>' : '',
        sub: t('Wählt automatisch die schnellsten verfügbaren Drivatare (zuerst gemessene, dann geschätzte).'),
        onClick: () => {
          try { localStorage.setItem(VF_DV_STORE, 'an'); } catch (e) { /* egal */ }
          if (typeof vfDvGepinntSetzen === 'function') vfDvGepinntSetzen([]);
          dvAuswahlSchliessen();
          if (typeof vfGarageNeu === 'function') vfGarageNeu();
        },
      });
    } else {
      zeileKnopf({
        id: '',
        aktuell: !aktivEcht,
        linksHtml: esc(t('Aus (kein Drivatar)')),
        rechtsHtml: !aktivEcht ? '<span class="dv-wahl-badge">' + esc(t('Aktiv')) + '</span>' : '',
        sub: t('NPC fährt mit seiner normalen Geschwindigkeitsstufe und KI-Persönlichkeit.'),
        onClick: () => {
          if (dvAuswahlAuto) dvWahlSetzen(dvAuswahlAuto, null);
          dvAuswahlSchliessen();
          if (typeof kiZeichnen === 'function' && kiFensterOffen()) kiZeichnen();
        },
      });
    }
    const eintragBau = (x) => {
      const pk = dvPersonKey(x);
      const aktiv = istVirt ? (virtAn && virtWahl.indexOf(pk) >= 0) : !!(aktivEcht && (aktivEcht.id === x.id || dvPersonKey(aktivEcht) === pk));
      const hTxt = dvHerkunftText(x);
      const subTeile = [];
      if (x.geschaetzt) {
        const pkTxt = dvProfilKurzText(x);
        if (pkTxt) subTeile.push(pkTxt);
      } else if (hTxt) {
        subTeile.push(hTxt);
      }
      const ch = dvCharakterFuer(x, tiles || []);
      if (ch.streu > 0) subTeile.push(t('Streuung je Runde ±{s} %').replace('{s}', (ch.streu * 100).toFixed(1).replace('.', lang === 'en' ? '.' : ',')));
      if (x.geschaetzt && hTxt) subTeile.push(hTxt);
      const zeitStr = (x.geschaetzt ? '~' : '') + dvZeitText(x.ms);
      const badge = x.geschaetzt ? t('Geschätzt') : t('Gemessen');
      zeileKnopf({
        id: x.id,
        pk,
        ms: x.ms,
        aktuell: aktiv,
        geschaetzt: !!x.geschaetzt,
        linksHtml: DV_HELM_SVG + '<span>' + esc(x.fahrer) + '</span>' + (aktiv ? ' <span>✓</span>' : ''),
        rechtsHtml: '<span class="dv-wahl-zeit">' + esc(zeitStr) + '</span><span class="dv-wahl-badge">' + esc(badge) + '</span>',
        sub: subTeile.join(' · '),
        onClick: () => {
          if (istVirt) {
            try { localStorage.setItem(VF_DV_STORE, 'an'); } catch (e) { /* egal */ }
            if (typeof vfDvGepinntUmschalten === 'function') vfDvGepinntUmschalten(pk);
            if (typeof vfGarageNeu === 'function') vfGarageNeu();
            dvAuswahlZeichnen();
          } else {
            if (dvAuswahlAuto) dvWahlSetzen(dvAuswahlAuto, x.id);
            dvAuswahlSchliessen();
            if (typeof kiZeichnen === 'function' && kiFensterOffen()) kiZeichnen();
          }
        },
      });
    };
    if (exakt.length) {
      const k1 = document.createElement('div');
      k1.className = 'dv-wahl-kat';
      k1.textContent = t('Auf dieser Strecke gefahren');
      liste.appendChild(k1);
      exakt.forEach(eintragBau);
    }
    if (ueber.length) {
      const k2 = document.createElement('div');
      k2.className = 'dv-wahl-kat';
      k2.textContent = t('Von anderen Strecken übertragen');
      liste.appendChild(k2);
      ueber.forEach(eintragBau);
    }
    if (!alle.length) {
      const leer = document.createElement('div');
      leer.className = 'dv-wahl-leer';
      leer.textContent = t('Noch keine Drivatare vorhanden. Fahre eine Runde oder lade Online-Drivatare.');
      liste.appendChild(leer);
    }
    dlg.appendChild(liste);
    const fuss = document.createElement('div');
    fuss.className = 'dv-wahl-fuss';
    const bLaden = document.createElement('button');
    bLaden.type = 'button';
    bLaden.className = 'k-knopf';
    bLaden.dataset.act = 'dv-popup-laden';
    bLaden.textContent = t('Online-Drivatare laden');
    bLaden.onclick = (e) => {
      e.stopPropagation();
      if (typeof spurUrl !== 'function' || !spurUrl()) { showHudToast(t('Erst unter Optionen > Online eine Adresse eintragen')); return; }
      showHudToast(t('Drivatare werden geladen …'));
      dvOnlineLaden().then((neu) => {
        showHudToast(neu > 0 ? t('{n} neue Drivatare').replace('{n}', neu) : t('Keine neuen Drivatare für diese Strecke'));
        dvAuswahlZeichnen();
        if (typeof kiZeichnen === 'function' && kiFensterOffen()) kiZeichnen();
      });
    };
    const bZu = document.createElement('button');
    bZu.type = 'button';
    bZu.className = 'k-knopf';
    bZu.dataset.act = 'dv-popup-zu';
    bZu.textContent = t('Schließen');
    bZu.onclick = (e) => { e.stopPropagation(); dvAuswahlSchliessen(); };
    fuss.appendChild(bLaden);
    fuss.appendChild(bZu);
    dlg.appendChild(fuss);
    if (typeof menuNavEnsureContext === 'function') {
      menuNavEnsureContext();
      const rows = typeof menuNavRows === 'function' ? menuNavRows() : [];
      const iAkt = rows.findIndex((r) => r.el && r.el.classList && r.el.classList.contains('aktuell'));
      if (iAkt >= 0) menuNavIndex = iAkt;
      menuNavGezeigt = true; menuNavArmed = false;
      menuNavRender();
    }
  }
  function dvAuswahlOeffnen(car) {
    let f = document.getElementById('dv-wahl-popup');
    if (!f) {
      f = document.createElement('div');
      f.className = 'k-pause dv-wahl-popup';
      f.id = 'dv-wahl-popup';
      f.hidden = true;
      f.setAttribute('data-i18n-skip', '');
      f.setAttribute('role', 'dialog');
      f.setAttribute('aria-modal', 'true');
      f.innerHTML = '<div class="k-pause-dialog"></div>';
      f.addEventListener('click', (e) => { if (e.target === f) dvAuswahlSchliessen(); });
      document.body.appendChild(f);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && dvAuswahlOffen()) { e.preventDefault(); e.stopImmediatePropagation(); dvAuswahlSchliessen(); }
      }, true);
      if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { if (dvAuswahlOffen()) dvAuswahlZeichnen(); });
    }
    dvAuswahlAuto = car || null;
    dvAuswahlModus = car ? 'echt' : 'virtuell';
    f.hidden = false;
    dvAuswahlZeichnen();
    return true;
  }
  function dvKiZeilen(car, d, esc) {
    const liste = dvAlleFuerStrecke(), x = dvWahl(car);
    const weiter = (r) => {
      const i = x ? liste.findIndex((y) => y.id === x.id || dvPersonKey(y) === dvPersonKey(x)) : -1;
      const j = i + r < -1 ? liste.length - 1 : i + r >= liste.length ? -1 : i + r;
      dvWahlSetzen(car, j < 0 ? null : liste[j].id);
      kiZeichnen();
    };
    const z = kiWertZeile('ki-dv', t('Drivatar'),
      t('Fährt im Rhythmus einer echten Person: auf bekannten Strecken direkt nach ihrer schnellsten Runde, auf neuen Strecken übertragen mit geschätzter Zeit je Kacheltyp. Tipp auf den Namen öffnet die Auswahl mit geschätzter Rundenzeit. Gilt auch ohne „Menschliche KI“.'),
      esc(x ? dvName(x) : (liste.length ? t('Aus') : t('keiner für diese Strecke'))), () => weiter(-1), () => weiter(1));
    z.dataset.feld = 'drivatar';
    const bVal = z.querySelector('b');
    if (bVal) bVal.onclick = (e) => { e.stopPropagation(); dvAuswahlOeffnen(car); };
    z.onclick = (e) => { if (!e.target.closest('button')) dvAuswahlOeffnen(car); };
    z._bestaetigen = () => dvAuswahlOeffnen(car);
    const w = document.createElement('span');
    w.className = 'wip-tag';
    w.textContent = 'WIP';
    z.querySelector('.gk-l').insertBefore(w, z.querySelector('.gk-l small'));
    d.appendChild(z);
    // v1.9.14 / v2.1.40: Herkunft, Uebertragung und Fahrcharakter des gewaehlten Drivatars.
    if (x) {
      const q = document.createElement('div');
      q.className = 'ki-wissen ki-dv-charakter';
      q.textContent = dvCharakterText(x, currentTrackTiles);
      d.appendChild(q);
    }
    if (x && car.dvZ && car.dvZ.id === x.id) {
      const st = car.dvZ, gemessen = st.a.filter((v) => v > 0).length, A = dvRundeGemessen(st);
      const p = document.createElement('div');
      p.className = 'ki-wissen ki-dv-stand';
      const zielTxt = (x.geschaetzt ? '~' : '') + dvZeitText(x.ms);
      // v1.8.151: Ziel und gefahrene Runde; am Limit sagt es, dass dieses Auto die Zeit nicht schafft.
      p.textContent = gemessen < st.n ? t('Drivatar lernt: {k} von {n} Teilen gemessen').replace('{k}', gemessen).replace('{n}', st.n)
        : dvAmLimit(st) ? t('Drivatar am Limit: Ziel {z}, dieses Auto schafft hier etwa {a}').replace('{z}', zielTxt).replace('{a}', dvZeitText(A))
          : t('Drivatar aktiv: Ziel {z}, gefahren {a}').replace('{z}', zielTxt).replace('{a}', dvZeitText(A));
      d.appendChild(p);
    }
  }
  // v1.9.14 / v2.1.40: eine Zeile zum Charakter: Herkunft, Uebertragung (falls geschaetzt), Brems-/Gaspunkte, Streuung je Runde.
  function dvCharakterText(x, tiles) {
    const teile = [];
    if (x && x.geschaetzt) {
      const pTxt = dvProfilKurzText(x);
      if (pTxt) teile.push(pTxt);
    }
    const h = dvHerkunftText(x);
    if (h) teile.push(t('Herkunft') + ': ' + h);
    const ch = dvCharakterFuer(x, tiles || currentTrackTiles || []);
    if (ch.form) {
      const b = ch.form.filter((f) => f[0] - f[2] > 0.06).length, g = ch.form.filter((f) => f[2] - f[0] > 0.06).length;
      teile.push(t('Bremspunkte in {b} Teilen, früh am Gas in {g}').replace('{b}', b).replace('{g}', g));
    } else if (x.ch && x.ch.form) teile.push(t('Brems- und Gaspunkte nur in ihrer Fahrtrichtung'));
    teile.push(ch.streu > 0 ? t('Streuung je Runde ±{s} %').replace('{s}', (ch.streu * 100).toFixed(1).replace('.', lang === 'en' ? '.' : ','))
      : t('ohne Proben: jede Runde gleich'));
    return teile.join(' · ');
  }
  function dvLadenKnopf(knopf) {
    knopf('dv-laden', t('Online-Drivatare laden'), () => {
      if (!spurUrl()) { showHudToast(t('Erst unter Optionen > Online eine Adresse eintragen')); return; }
      showHudToast(t('Drivatare werden geladen …'));
      dvOnlineLaden().then((neu) => { showHudToast(neu > 0 ? t('{n} neue Drivatare').replace('{n}', neu) : t('Keine neuen Drivatare für diese Strecke')); if (kiFensterOffen()) kiZeichnen(); });
    }, !(currentTrackTiles && currentTrackTiles.length >= 3));
  }

  // ---- Optionen > Online: Schalter ----
  (function dvOption() {
    const el = document.getElementById('on-drivatar');
    if (!el) return;
    el.checked = dvAutoAn();
    el.addEventListener('change', () => { dvD().auto = !!el.checked; dvSichern(); });
  })();

  // ---- Selbsttest: Zeile im KI-Fenster, Wahl, Faktor im Rennen ----
  stAdd('Drivatar v1.7.78: Zeile im KI-Fenster (WIP), Wahl je NPC, wirkt ohne Menschliche KI und nur bei Gruen', () => {
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const f = kiTestRahmen((f, car) => {
      localStorage.removeItem(DV_STORE); dvDaten = null;
      currentTrackTiles = codeToTrack('SG2RLGR3LGHLGLJR4G3R2').tiles;
      const n = currentTrackTiles.length, code = trackToCode(currentTrackTiles, 0), teile = [0];
      for (let k = 1; k < n; k++) teile.push(teile[k - 1] + (k % 3 ? 400 : 900));
      const x = dvAusSpur({ v: 1, code, n, ms: teile[n - 1] + 500, teile }, 'Probe', 'gProbe', 'online');
      kiOeffnen(car);
      const z = $('ki-dialog').querySelector('[data-feld="drivatar"]');
      if (!z) { f.push('keine Drivatar-Zeile'); return; }
      if (!z.querySelector('.wip-tag')) f.push('Zeile ohne WIP');
      if (!$('ki-dialog').querySelector('[data-act="dv-laden"]')) f.push('kein Knopf Online-Drivatare laden');
      z.querySelector('[data-d="1"]') ? z.querySelector('[data-d="1"]').click() : dvWahlSetzen(car, x.id);
      if (!dvWahl(car) || dvWahl(car).id !== x.id) f.push('Wahl greift nicht');
      if (kiStaerkeEigen(car) !== null) f.push('Menschliche KI wurde verstellt');
      // Unter Gelb / ausserhalb des Rennens: 1. v1.8.151: der Drivatar steckt nicht mehr in kiTempo, sondern in dvTempo
      // (ghostTick wendet ihn am Ende der Tempokette an); kiTempo bleibt ohne Menschliche KI 1.
      raceState = 'idle';
      if (dvTempo(car) !== 1 || kiTempo(car) !== 1) f.push('wirkt ausserhalb des Rennens');
      raceState = 'racing'; flagState = 'green';
      try { raceFormationLap = false; } catch (e) { /* egal */ }
      // Zwei Runden mit gleichen Kachelzeiten (Renn-Uhr gestellt): danach ist der Faktor je Teil verschieden.
      // v1.8.151: Grenzen jetzt 50 bis 200 % je Teil (vorher 85 bis 104 % fuer alles).
      const merkNow = Date.now; let uhr = merkNow.call(Date);
      Date.now = () => uhr;
      try {
        for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; dvTempo(car); uhr += 600; }
        if (kiTempo(car) !== 1) f.push('kiTempo enthaelt den Drivatar noch');
        const werte = new Set();
        for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; uhr += 600; werte.add(Math.round(dvTempo(car) * 1000)); }
        if (werte.size < 2) f.push('Faktor je Teil gleich (' + [...werte].join(',') + ')');
        if ([...werte].some((w) => w < 500 || w > 2000)) f.push('ausserhalb 50-200 %: ' + [...werte].join(','));
      } finally { Date.now = merkNow; }
      flagState = 'yellow';
      if (dvTempo(car) !== 1) f.push('wirkt unter Gelb');
    });
    try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
    dvDaten = null;
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Zeile mit WIP und Ladeknopf, Wahl je NPC, nach zwei Runden Faktor je Teil verschieden (50-200 %), nicht ausserhalb des Rennens und nicht unter Gelb' };
  });

  // v1.8.151 BESTELLT: "drivatare: npcs schaffen nicht die zielzeiten, bitte pruefen". Echter NPC in der Rennsimulation
  // (feste Schritte, gesaeter Zufall): zwei Runden ohne Drivatar messen seine Teilzeiten, dann faehrt er einen Drivatar mit
  // 88 % davon (schneller als seine Stufe, im MAX-Profil machbar). Nach einer Lernrunde muss jede Runde auf 3 % genau
  // sein, die Teile im Rhythmus der Person. Ein zweiter Lauf mit 60 % (unmoeglich): am Limit, und das KI-Fenster sagt es.
  stAdd('Drivatar v1.8.151: echter NPC faehrt die Zielzeit (Rennsimulation, nach einer Lernrunde auf 3 %), unmoeglich: am Limit mit Hinweis im KI-Fenster', () => {
    const f = [], m = [];
    const saat = (s) => () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const merk = { t: currentTrackTiles, rs: raceState, fs: flagState, r: Math.random, n: ($('sim-ghosts') || {}).value, l: ($('sim-laps') || {}).value };
    let merkFl = false;
    try { merkFl = raceFormationLap; } catch (e) { merkFl = false; }
    const lauf = (anteil) => {
      Math.random = saat(7);
      currentTrackTiles = codeToTrack('SR3G2R3G').tiles; lineCache = null;
      const n = currentTrackTiles.length;
      $('sim-ghosts').value = '2'; $('sim-laps').value = '10';
      localStorage.removeItem(DV_STORE); dvDaten = null;
      raceState = 'idle';
      simStart();
      const st = simState;
      if (!st) return null;
      while (st.autos.length > 1) { const b = st.autos.pop(); stopGhost(b.car); }
      const a = st.autos[0];
      raceState = 'racing'; flagState = 'green'; raceFormationLap = false;
      let kv = null, t0 = 0, runde = [], x = null, ab = 0, letzte = null;
      for (let i = 0; i < 2400 && simAn(); i++) {
        simSchritt(45);
        if (a.kachel === kv) continue;
        if (kv !== null) {
          runde[kv] = st.uhr - t0;
          if (a.kachel === 0) {
            if (!x && a.zeiten.length >= 2) {
              const h = runde.map((v) => Math.round(v * anteil)), teile = [0];
              for (let k = 1; k < n; k++) teile.push(teile[k - 1] + h[k - 1]);
              x = dvAusSpur({ v: 1, code: trackToCode(currentTrackTiles, 0), n, ms: teile[n - 1] + h[n - 1], teile }, 'Probe', 'gProbe', 'online');
              dvD().wahl[kiAutoId(a.car)] = x.id;
              ab = a.zeiten.length;
            } else if (x) letzte = runde.slice();
            runde = [];
          }
        }
        kv = a.kachel; t0 = st.uhr;
        if (x && a.zeiten.length >= ab + 4) break;
      }
      return { a, x, z: x ? a.zeiten.slice(ab) : [], letzte };
    };
    try {
      // 1. Machbar: 88 % seiner eigenen Zeiten.
      const r1 = lauf(0.88);
      if (!r1 || !r1.x) f.push('Lauf 1 ohne Drivatar');
      else {
        const ziel = r1.x.ms, z = r1.z.slice(1);
        m.push('Ziel ' + ziel + ' ms, Runden ' + r1.z.map(Math.round).join('/'));
        if (z.length < 3) f.push('zu wenige Runden: ' + r1.z.length);
        if (z.some((v) => Math.abs(v / ziel - 1) > 0.03)) f.push('Runden nicht auf 3 %');
        if (r1.letzte && r1.a.car.dvZ) {
          const h = r1.a.car.dvZ.h, abw = r1.letzte.reduce((s, v, k) => s + Math.abs(v / h[k] - 1), 0) / h.length;
          m.push('Teile im Mittel ' + (abw * 100).toFixed(1) + ' % daneben');
          if (!(abw < 0.1)) f.push('Rhythmus je Teil daneben');
        }
        if (r1.a.car.dvZ && dvAmLimit(r1.a.car.dvZ)) f.push('machbares Ziel als Limit gemeldet');
      }
      if (simAn()) simStop('Selbsttest');
      // 2. Unmoeglich: 60 %. Am Limit (MAX-Profil), und das KI-Fenster sagt es.
      const r2 = lauf(0.6);
      if (!r2 || !r2.x) f.push('Lauf 2 ohne Drivatar');
      else {
        m.push('unmoeglich ' + r2.x.ms + ' ms: ' + r2.z.slice(1).map(Math.round).join('/'));
        if (!r2.a.car.dvZ || !dvAmLimit(r2.a.car.dvZ)) f.push('unmoegliches Ziel nicht als Limit erkannt');
        kiOeffnen(r2.a.car);
        const p = $('ki-dialog').querySelector('.ki-dv-stand');
        const soll = t('Drivatar am Limit: Ziel {z}, dieses Auto schafft hier etwa {a}').split('{z}')[0];
        if (!p || p.textContent.indexOf(soll) !== 0) f.push('KI-Fenster: ' + (p ? p.textContent : 'keine Zeile'));
        kiFenster.hidden = true; kiFensterAuto = null;
      }
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      if (simAn()) simStop('Selbsttest');
      Math.random = merk.r; raceState = merk.rs; flagState = merk.fs;
      try { raceFormationLap = merkFl; } catch (e) { /* egal */ }
      currentTrackTiles = merk.t; lineCache = null;
      if ($('sim-ghosts') && merk.n !== undefined) $('sim-ghosts').value = merk.n;
      if ($('sim-laps') && merk.l !== undefined) $('sim-laps').value = merk.l;
      try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
      dvDaten = null;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });

  // v1.8.151: virtueller NPC mit dem echten Schritt (vfNpcSteuern, Motor, 60 Bilder/s): drei Runden ohne Drivatar messen
  // seine Teilzeiten, dann ein Drivatar mit 85 % davon. Die erste Runde ist die Startrunde, ab der zweiten auf 3 % genau.
  stAdd('Drivatar v1.8.151: virtueller NPC faehrt die Zielzeit (vfNpcSteuern mit Motor, ab der zweiten Runde auf 3 %)', () => {
    const f = [], m = [];
    const merkFlag = flagState;
    let merkFl = false;
    try { merkFl = raceFormationLap; } catch (e) { merkFl = false; }
    const fahre = (tiles, x, runden) => {
      const pts = trackCenterline(tiles), nrm = trackNormals(pts);
      const npc = { auto: 0, modell: null, P: null, idx: 0, s: null, kmh: 0, motor: vfNpcMotor(), bahn: null, offset: 0, faktor: 1,
        x: 0, y: 0, h: 0, raddreh: 0, lenkWinkel: 0, ay: 0, ax: 0, feder: { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 } };
      if (x) npc.dv = vfDvZustand(x, tiles);
      vfNpcSteuern(npc, 0, pts, nrm);
      const erg = { zeiten: [], teile: [] };
      let uhr = 0, kv = pts[npc.idx].tile, t0 = 0, rs = -1, runde = [];
      for (let i = 0; i < 60000 && erg.zeiten.length < runden; i++) {
        vfNpcSteuern(npc, 1 / 60, pts, nrm); uhr += 1 / 60;
        const k = pts[npc.idx].tile;
        if (!(k >= 0) || k === kv) continue;
        if (kv >= 0) runde[kv] = (uhr - t0) * 1000;
        t0 = uhr;
        if (k === 0) { if (rs >= 0) { erg.zeiten.push((uhr - rs) * 1000); erg.teile.push(runde); } rs = uhr; runde = []; }
        kv = k;
      }
      return erg;
    };
    try {
      flagState = 'green'; try { raceFormationLap = false; } catch (e) { /* egal */ }
      const tiles = codeToTrack('SR3G2R3G').tiles, n = tiles.length;
      const b = fahre(tiles, null, 3);
      const basis = b.teile[b.teile.length - 1] || [];
      if (basis.length !== n || basis.some((v) => !(v > 0))) f.push('Grundfahrt ohne Teilzeiten');
      else {
        const h = basis.map((v) => Math.round(v * 0.85)), teile = [0];
        for (let k = 1; k < n; k++) teile.push(teile[k - 1] + h[k - 1]);
        const x = { id: 'probe', fahrer: 'Probe', code: trackToCode(tiles, 0), n, ms: teile[n - 1] + h[n - 1], teile };
        const r = fahre(tiles, x, 4);
        m.push('Ziel ' + x.ms + ' ms, Runden ' + r.zeiten.map(Math.round).join('/'));
        const z = r.zeiten.slice(1);
        if (z.length < 3) f.push('zu wenige Runden');
        if (z.some((v) => Math.abs(v / x.ms - 1) > 0.03)) f.push('Runden nicht auf 3 %');
      }
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      flagState = merkFlag;
      try { raceFormationLap = merkFl; } catch (e) { /* egal */ }
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });

  // ---- v1.9.14 Selbsttests: Laden ueber alle Listen, Charakter, Anzeige, Zielzeit mit Charakter ----
  // Proben fuer eine kuenstliche Spur: auf geraden Teilnummern spaet bremsen (schnell rein, langsam raus), auf ungeraden
  // frueh am Gas (langsam rein, schnell raus), Amplitude amp; Gas mit Unruhe unruhe (Prozentpunkte je Probe).
  function dvTestProben(teile, ms, amp, unruhe) {
    const n = teile.length, pr = [];
    for (let t0 = 0; t0 < ms; t0 += 100) {
      let k = 0;
      while (k + 1 < n && teile[k + 1] <= t0) k++;
      const a = teile[k], b = k + 1 < n ? teile[k + 1] : ms, p = (t0 - a) / (b - a);
      const v = 60 * (k % 2 === 0 ? 1 + amp - 2 * amp * p : 1 - amp + 2 * amp * p);
      pr.push([t0, Math.round(v * 10) / 10, 50 + ((t0 / 100) % 2 ? unruhe / 2 : -unruhe / 2), 0, 3, 0]);
    }
    return pr;
  }

  // v1.9.14 BESTELLT: "Verbessere die Drivatars." (1) "Online-Drivatare laden" fragt jetzt auch die Community-Listen
  // (communityOnline/communityLesen) und Challenge-Listen (CH_ALLE, chSchluessel) der gelegten Strecke ab, auch wenn sie
  // gespiegelt liegt; (2) mit dem neuen Apps Script eine Abfrage (?spurstrecke), mit dem alten Liste fuer Liste.
  stAdd('Drivatar v1.9.14: Online-Laden findet Community- und Challenge-Listen der Strecke (auch gespiegelt), neues Apps Script mit einer Abfrage', async () => {
    const f = [], m = [];
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const merk = { t: currentTrackTiles, co: communityOnline, sl: spurListeHolen, sh: spurHolen, ss: dvSpurStreckeHolen, fe: window.fetch, su: spurUrl };
    try {
      localStorage.removeItem(DV_STORE); dvDaten = null;
      const c = CH_ALLE.find((x) => x && !x.studie && chTiles(x).length >= 3);
      const code = trackToCode(chTiles(c), 0);
      currentTrackTiles = chSpiegelTiles(chTiles(c));   // gespiegelt gelegt
      communityOnline = { ok: true, tracks: [{ id: 'cTest', code: code + '@90' }, { id: 'cFremd', code: 'SGRGR' }], zeiten: {} };
      const L = dvListenFuerStrecke(currentTrackTiles);
      for (const soll of [chSchluessel(c.id, 'hotlap', chPreset, false), chSchluessel(c.id, 'rennen', chPreset, true), c.id + '|hotlap|pro', 'community|cTest', 'community|cTest|v']) {
        if (L.indexOf(soll) < 0) f.push('fehlt: ' + soll);
      }
      if (L.indexOf('community|cFremd') >= 0) f.push('fremde Community-Strecke dabei');
      if (!L.some((l) => l.indexOf('strecke|') === 0)) f.push('Streckenzeiten fehlen');
      m.push(L.length + ' Listen');
      // Altes Skript: Liste fuer Liste.
      const n = currentTrackTiles.length, teile = [0];
      for (let k = 1; k < n; k++) teile.push(teile[k - 1] + 500);
      const spur = { v: 1, code, n, ms: teile[n - 1] + 500, teile };
      const gefragt = [];
      dvSpurStreckeHolen = () => Promise.resolve(null);
      spurListeHolen = (l) => {
        gefragt.push(l);
        return Promise.resolve(l === 'community|cTest' || l === chSchluessel(c.id, 'hotlap', chPreset, false) ? { ['g' + gefragt.length]: { zeit_ms: spur.ms } } : null);
      };
      spurHolen = (l, g) => Promise.resolve({ spur, fahrer: l.indexOf('community|') === 0 ? 'Cora' : 'Chris', geraet: g });
      const neu = await dvOnlineLaden();
      const fs = dvFuerStrecke(currentTrackTiles);
      const cora = fs.find((x) => x.fahrer === 'Cora'), chris = fs.find((x) => x.fahrer === 'Chris');
      if (neu !== 2 || !cora || !chris) f.push('Liste fuer Liste: ' + neu + ' neu, ' + fs.map((x) => x.fahrer).join(','));
      else if (dvHerkunft(cora) !== 'community' || dvHerkunft(chris) !== 'challenge') f.push('Herkunft ' + dvHerkunft(cora) + '/' + dvHerkunft(chris));
      // Neues Skript: eine Abfrage, keine Einzellisten.
      localStorage.removeItem(DV_STORE); dvDaten = null; gefragt.length = 0;
      dvSpurStreckeHolen = () => Promise.resolve([{ liste: 'strecke|abc', geraet: 'gS', fahrer: 'Sven', zeit_ms: spur.ms, spur }]);
      const neu2 = await dvOnlineLaden();
      const sven = dvFuerStrecke(currentTrackTiles).find((x) => x.fahrer === 'Sven');
      if (neu2 !== 1 || gefragt.length || !sven || dvHerkunft(sven) !== 'strecke') f.push('eine Abfrage: ' + neu2 + ' neu, ' + gefragt.length + ' Einzellisten');
      // dvSpurStreckeHolen selbst: altes Skript (Antwort ohne spuren) -> null, neues -> die Spuren.
      spurUrl = () => 'https://beispiel.invalid/exec';
      let url = '';
      window.fetch = (u) => { url = String(u); return Promise.resolve({ json: () => Promise.resolve({ ok: true, anzahl: 0, zeiten: [] }) }); };
      if ((await merk.ss(currentTrackTiles)) !== null) f.push('altes Skript nicht erkannt');
      if (url.indexOf('spurstrecke=') < 0 || url.indexOf(encodeURIComponent(code)) < 0) f.push('Abfrage ' + url.slice(-60));
      window.fetch = () => Promise.resolve({ json: () => Promise.resolve({ ok: true, spurstrecke: code, spuren: [{ liste: 'x', geraet: 'g', fahrer: 'F', zeit_ms: 1, spur }] }) });
      const r = await merk.ss(currentTrackTiles);
      if (!r || r.length !== 1) f.push('neues Skript nicht gelesen');
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      currentTrackTiles = merk.t; communityOnline = merk.co;
      spurListeHolen = merk.sl; spurHolen = merk.sh; dvSpurStreckeHolen = merk.ss; window.fetch = merk.fe; spurUrl = merk.su;
      try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
      dvDaten = null;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });

  // v1.9.14: Charakter aus den Proben (Form je Teil, Streuung aus Runden oder Gas-Unruhe), Herkunft, Anzeige.
  stAdd('Drivatar v1.9.14: Fahrcharakter aus der Spur (Brems-/Gaspunkte je Teil, Streuung je Runde), Herkunft, Helm mit Name im Rennstand, Startaufstellung, virtuelles HUD', () => {
    const f = [], m = [];
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const merk = { t: currentTrackTiles, r: Math.random, vf: { npcs: VF.npcs, weg: VF.weg, npcRunde: VF.npcRunde, modus: VF.modus } };
    try {
      localStorage.removeItem(DV_STORE); dvDaten = null;
      currentTrackTiles = codeToTrack('SR3G2R3G').tiles;
      const n = currentTrackTiles.length, code = trackToCode(currentTrackTiles, 0), teile = [0];
      for (let k = 1; k < n; k++) teile.push(teile[k - 1] + 800);
      const ms = teile[n - 1] + 800;
      const sp = { v: 1, code, n, ms, teile, proben: dvTestProben(teile, ms, 0.2, 20) };
      const ch = dvCharakter(sp, null);
      if (!ch || !ch.form || ch.form.length !== n) f.push('keine Form');
      else {
        const spaet = ch.form.filter((x, k) => k % 2 === 0 && x[0] > x[2] + 0.1).length, frueh = ch.form.filter((x, k) => k % 2 === 1 && x[2] > x[0] + 0.1).length;
        if (spaet + frueh < n - 1) f.push('Brems-/Gaspunkte nicht erkannt (' + spaet + '+' + frueh + ' von ' + n + ')');
        if (ch.form.some((x) => x.some((v) => v < DV_FORM_GRENZE[0] || v > DV_FORM_GRENZE[1]))) f.push('Form ausserhalb der Grenzen');
        if (ch.form.some((x) => Math.abs((x[0] + x[1] + x[2]) / 3 - 1) > 0.02)) f.push('Form nicht im Mittel 1');
        m.push('Form Teil 0 ' + ch.form[0].join('/') + ', Teil 1 ' + ch.form[1].join('/'));
      }
      if (!ch || ch.sq !== 'gas' || !(ch.streu >= 0.004 && ch.streu <= DV_STREU_GRENZE[1])) f.push('Streuung aus Gas ' + JSON.stringify(ch && [ch.sq, ch.streu]));
      const ch2 = dvCharakter(sp, [10000, 10150, 9900, 10050, 12000]);
      if (!ch2 || ch2.sq !== 'runden' || Math.abs(ch2.streu - 0.009) > 0.001) f.push('Streuung aus Runden ' + JSON.stringify(ch2 && [ch2.sq, ch2.streu]));
      else m.push('Streuung aus Runden ' + (ch2.streu * 100).toFixed(2) + ' %');
      if (dvCharakter(Object.assign({}, sp, { proben: [] }), null) !== null) f.push('ohne Proben und Runden nicht neutral');
      // Speichern mit Herkunft; gespiegelt nur Streuung.
      const x = dvAusSpur(sp, 'Anna', 'gAnna', 'online', { liste: 'community|c9', runden: [10000, 10150, 9900, 10050] });
      if (!x || !x.ch || !x.ch.form || x.liste !== 'community|c9' || dvHerkunft(x) !== 'community') f.push('Eintrag ohne Charakter/Herkunft');
      else {
        if (!dvCharakterFuer(x, currentTrackTiles).form) f.push('Form fehlt auf der Strecke');
        const gsp = dvCharakterFuer(x, chSpiegelTiles(currentTrackTiles));
        if (gsp.form || !(gsp.streu > 0)) f.push('gespiegelt: Form ' + !!gsp.form + ', Streuung ' + gsp.streu);
        const txt = dvCharakterText(x, currentTrackTiles);
        if (txt.indexOf(t('Herkunft')) < 0 || txt.indexOf(t('Community')) < 0) f.push('Text ' + txt);
        m.push('"' + txt + '"');
      }
      if (dvFormWert([1.1, 1, 0.9], 0) !== 1.1 || dvFormWert([1.1, 1, 0.9], 0.5) !== 1 || dvFormWert([1.1, 1, 0.9], 1) !== 0.9) f.push('dvFormWert');
      // Streuung je Runde: Mittel 0, Breite wie verlangt, hoechstens 2,5-fach.
      let s = 0x2545F491;
      Math.random = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
      const z = Array.from({ length: 2000 }, () => dvRundenStreuung(0.01));
      const mw = z.reduce((a, b) => a + b, 0) / z.length, sd = Math.sqrt(z.reduce((a, b) => a + (b - mw) * (b - mw), 0) / z.length);
      if (Math.abs(mw) > 0.001 || sd < 0.008 || sd > 0.012 || z.some((v) => Math.abs(v) > 0.025 + 1e-12)) f.push('Streuung mw ' + mw.toFixed(4) + ' sd ' + sd.toFixed(4));
      if (dvRundenStreuung(0) !== 0) f.push('Streuung 0 wuerfelt');
      Math.random = merk.r;
      // Anzeige: Helm mit Name (Rennstand), mit Herkunft (Startaufstellung), Quellen an den Stellen.
      const hn = dvHelmHtml('Anna', 'name', 'Community');
      if (hn.indexOf('dv-helm-name') < 0 || hn.indexOf('(Community)') < 0 || hn.indexOf('dv-helm-herkunft') >= 0) f.push('Helm Rennstand ' + hn.slice(-120));
      if (dvHelmHtml('Anna', false, 'Community', true).indexOf('dv-helm-herkunft') < 0) f.push('Helm ohne Herkunft in der Startaufstellung');
      const quelle = [...document.scripts].map((q) => q.textContent).join('\n');
      for (const k of ["dvHelmFuerAuto(car, false, true)", "dvHelmFuerAuto(x.c, 'name')", 'const dvVor = vfDvVorDirText();']) if (quelle.indexOf(k) < 0) f.push('fehlt in der Anzeige: ' + k);
      Object.assign(VF, { npcs: [{ auto: 'corvettec8r', weg: 140, dv: { x } }, { auto: 'corvettec8r', weg: 60, dv: { x: Object.assign({}, x, { fahrer: 'Bea', liste: 'oval|hotlap|propacejka' }) } }], weg: 50, npcRunde: 100, modus: 'laps' });
      const vor = vfDvVorDirText();
      if (vor.indexOf('Bea') < 0 || vor.indexOf(t('Challenge')) < 0) f.push('virtuelles HUD: "' + vor + '"');
      VF.weg = 150;
      if (vfDvVorDirText() !== '') f.push('virtuelles HUD ohne Drivatar vor dir nicht leer');
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      Math.random = merk.r; currentTrackTiles = merk.t;
      Object.assign(VF, merk.vf);
      try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
      dvDaten = null;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });

  // v1.9.14: mit Charakter (Form +-15 %, Streuung) fahren echte und virtuelle NPCs im Mittel ihre Zielzeit (3 %), die Runden
  // streuen, und ein echter NPC wird dadurch nirgends schneller als das MAX-Profil (nicht abflug-gefaehrlicher).
  stAdd('Drivatar v1.9.14: mit Fahrcharakter Zielzeit im Mittel auf 3 % (echt in der Rennsimulation, virtuell mit vfNpcSteuern), Runden streuen, nie ueber dem MAX-Profil', () => {
    const f = [], m = [];
    const saat = (s) => () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const merk = { t: currentTrackTiles, rs: raceState, fs: flagState, r: Math.random, n: ($('sim-ghosts') || {}).value, l: ($('sim-laps') || {}).value, zt: dvZielTempo };
    let merkFl = false;
    try { merkFl = raceFormationLap; } catch (e) { merkFl = false; }
    const runden = [10000, 10180, 9890, 10060, 10110];   // Streuung etwa 1,1 %
    const auswerten = (name, ziel, z) => {
      const mw = z.reduce((a, b) => a + b, 0) / z.length, sd = Math.sqrt(z.reduce((a, b) => a + (b - mw) * (b - mw), 0) / z.length);
      m.push(name + ': Ziel ' + ziel + ' ms, Runden ' + z.map(Math.round).join('/') + ' (Mittel ' + ((mw / ziel - 1) * 100).toFixed(1) + ' %, Streuung ' + (sd / mw * 100).toFixed(2) + ' %)');
      if (z.length < 4) f.push(name + ': zu wenige Runden');
      if (Math.abs(mw / ziel - 1) > 0.03) f.push(name + ': Mittel nicht auf 3 %');
      if (z.some((v) => Math.abs(v / ziel - 1) > 0.07)) f.push(name + ': eine Runde mehr als 7 % daneben');
      if (!(sd / mw > 0.001)) f.push(name + ': Runden streuen nicht');
    };
    try {
      // 1. Echter NPC (Rennsimulation wie v1.8.151): zwei Runden messen, dann Drivatar mit 90 % davon samt Charakter.
      let ueber = 0, dvAufrufe = 0;
      dvZielTempo = (car, target, fk) => {
        const r = merk.zt(car, target, fk);
        if (fk !== 1) dvAufrufe++;
        if (fk > 1 && r > Math.max(target, ghostMaxTempo(car)) + 1e-9) ueber++;
        return r;
      };
      Math.random = saat(11);
      currentTrackTiles = codeToTrack('SR3G2R3G').tiles; lineCache = null;
      const n = currentTrackTiles.length;
      $('sim-ghosts').value = '2'; $('sim-laps').value = '12';
      localStorage.removeItem(DV_STORE); dvDaten = null;
      raceState = 'idle';
      simStart();
      const st = simState;
      if (!st) f.push('keine Simulation');
      else {
        while (st.autos.length > 1) { const b = st.autos.pop(); stopGhost(b.car); }
        const a = st.autos[0];
        raceState = 'racing'; flagState = 'green'; raceFormationLap = false;
        let kv = null, t0 = 0, runde = [], x = null, ab = 0;
        for (let i = 0; i < 4000 && simAn(); i++) {
          simSchritt(45);
          if (a.kachel === kv) continue;
          if (kv !== null) {
            runde[kv] = st.uhr - t0;
            if (a.kachel === 0) {
              if (!x && a.zeiten.length >= 2) {
                const h = runde.map((v) => Math.round(v * 0.9)), teile = [0];
                for (let k = 1; k < n; k++) teile.push(teile[k - 1] + h[k - 1]);
                const ms = teile[n - 1] + h[n - 1];
                x = dvAusSpur({ v: 1, code: trackToCode(currentTrackTiles, 0), n, ms, teile, proben: dvTestProben(teile, ms, 0.15, 10) }, 'Probe', 'gProbe', 'online', { liste: 'strecke|t', runden });
                dvD().wahl[kiAutoId(a.car)] = x.id;
                ab = a.zeiten.length;
              }
              runde = [];
            }
          }
          kv = a.kachel; t0 = st.uhr;
          if (x && a.zeiten.length >= ab + 6) break;
        }
        if (!x || !x.ch || !x.ch.form) f.push('echt: Drivatar ohne Charakter');
        else {
          if (!a.car.dvZ || !a.car.dvZ.form || !(a.car.dvZ.streu > 0)) f.push('echt: Charakter nicht im Zustand');
          auswerten('echt', x.ms, a.zeiten.slice(ab + 1));
        }
        if (!dvAufrufe) f.push('echt: Drivatar wirkte nicht');
        if (ueber) f.push('echt: ' + ueber + ' Mal ueber dem MAX-Profil');
      }
      if (simAn()) simStop('Selbsttest');
      dvZielTempo = merk.zt;
      // 2. Virtuell (wie v1.8.151): drei Runden ohne Drivatar, dann 85 % davon samt Charakter.
      Math.random = saat(5);
      const tiles = codeToTrack('SR3G2R3G').tiles, nv = tiles.length;
      const fahre = (x, anz) => {
        const pts = trackCenterline(tiles), nrm = trackNormals(pts);
        const npc = { auto: 0, modell: null, P: null, idx: 0, s: null, kmh: 0, motor: vfNpcMotor(), bahn: null, offset: 0, faktor: 1,
          x: 0, y: 0, h: 0, raddreh: 0, lenkWinkel: 0, ay: 0, ax: 0, feder: { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 } };
        if (x) npc.dv = vfDvZustand(x, tiles);
        vfNpcSteuern(npc, 0, pts, nrm);
        const erg = { zeiten: [], teile: [], npc };
        let uhr = 0, kv = pts[npc.idx].tile, t1 = 0, rs = -1, rd = [];
        for (let i = 0; i < 90000 && erg.zeiten.length < anz; i++) {
          vfNpcSteuern(npc, 1 / 60, pts, nrm); uhr += 1 / 60;
          const k = pts[npc.idx].tile;
          if (!(k >= 0) || k === kv) continue;
          if (kv >= 0) rd[kv] = (uhr - t1) * 1000;
          t1 = uhr;
          if (k === 0) { if (rs >= 0) { erg.zeiten.push((uhr - rs) * 1000); erg.teile.push(rd); } rs = uhr; rd = []; }
          kv = k;
        }
        return erg;
      };
      flagState = 'green'; raceFormationLap = false;
      const b = fahre(null, 3), basis = b.teile[b.teile.length - 1] || [];
      if (basis.length !== nv || basis.some((v) => !(v > 0))) f.push('virtuell: Grundfahrt ohne Teilzeiten');
      else {
        const h = basis.map((v) => Math.round(v * 0.85)), teile = [0];
        for (let k = 1; k < nv; k++) teile.push(teile[k - 1] + h[k - 1]);
        const ms = teile[nv - 1] + h[nv - 1];
        const x = { id: 'probe', fahrer: 'Probe', code: trackToCode(tiles, 0), n: nv, ms, teile,
          ch: dvCharakter({ v: 1, code: trackToCode(tiles, 0), n: nv, ms, teile, proben: dvTestProben(teile, ms, 0.15, 10) }, runden) };
        const r = fahre(x, 6);
        if (!r.npc.dv || !r.npc.dv.form || !(r.npc.dv.streu > 0)) f.push('virtuell: Charakter nicht im Zustand');
        auswerten('virtuell', ms, r.zeiten.slice(1));
      }
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      if (simAn()) simStop('Selbsttest');
      dvZielTempo = merk.zt;
      Math.random = merk.r; raceState = merk.rs; flagState = merk.fs;
      try { raceFormationLap = merkFl; } catch (e) { /* egal */ }
      currentTrackTiles = merk.t; lineCache = null;
      if ($('sim-ghosts') && merk.n !== undefined) $('sim-ghosts').value = merk.n;
      if ($('sim-laps') && merk.l !== undefined) $('sim-laps').value = merk.l;
      try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
      dvDaten = null;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });
