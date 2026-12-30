  // =====================================================================================
  // ECHTE NPCs: UEBERHOLEN NACH PLATZ STATT NACH WUERFEL (v2.1.35)
  // =====================================================================================
  // BESTELLT (29.12., Vorschlag 2.4 der Liste, freigegeben mit "sonst dort auch alles umsetzen"): "Ueberholen nach
  // Platz statt nach Wuerfel. Heute wird alle 1,2 Sekunden gewuerfelt, nach 5 Sekunden wird abgebrochen. Besser: aus
  // dem Tempounterschied ausrechnen, ob das Manoever vor der naechsten Haarnadel fertig wird, und nur dann ansetzen.
  // Das vermeidet Abbrueche neben dem anderen Auto, und genau dort beruehren sie sich."
  //
  // GEMESSEN in der Rennsimulation (npc_ueberholen.py, vier Autos, drei Strecken, je vier Laeufe von 180 s): von 310
  // gewuerfelten Versuchen kamen 16 vorbei, also 5 Prozent. Der Rest fuhr fuenf Sekunden nebenher und gab auf.
  //
  // WAS DIE APP DAFUER WEISS, und es ist alles gemessen: wie lange jedes Auto in der letzten Runde auf jedem Teil
  // war. Das melden die Autos selbst (Teilwechsel), auch die der Spieler. Die Summe ueber mehrere Teile hat nur zwei
  // Messfehler, den am Anfang und den am Ende, deshalb reicht eine Runde.
  //
  //   kachelDauer[i]  Sekunden auf Teil i in der letzten Runde, umgerechnet auf die Bahnmitte
  //   kachelFrei[i]   dieselbe Zeit ohne das, was das Auto dort gebremst oder geschoben hat (Abstand halten,
  //                   Verbremser, blaue Flagge, Windschatten, Angriff): gemessene Dauer mal mittlerer Tempofaktor
  //   kachelQuer[i]   mittlere Querlage auf dem Teil, -1 links bis +1 rechts
  //
  // DIE KURVE ZAEHLT MIT. Ein Auto auf der Innenseite faehrt den kuerzeren Weg: in einer 60-Grad-Kurve sind das bei
  // 13 cm Abstand der beiden Autos knapp 14 cm, ein Drittel eines Teils. Wer aussen angreift, verliert genau das.
  // Deshalb wird fuer beide Seiten getrennt gerechnet, und die schnellere gewinnt. Und deshalb stehen die Zeiten auf
  // der Bahnmitte: wer letzte Runde innen fuhr und jetzt aussen, ist sonst scheinbar langsamer geworden.
  const UEB_HUB = 6;                 // Zeichnungseinheiten (6,5 cm): so weit neben der Mitte rechnet der Plan ein Auto
                                     // mit vollem Versatz. Platz waere fuer 10,6 cm; gerechnet wird vorsichtig.
  const UEB_MAX_S = 9;               // laenger darf ein Manoever nicht geplant sein
  const UEB_VERSUCH_MIN_MS = 3000, UEB_VERSUCH_MAX_MS = 10000;   // und so lange darf es hoechstens dauern
  const UEB_RESERVE = 1.15;          // so viel mehr Gewinn als noetig muss die Rechnung zeigen (mittlerer Fahrer)
  const UEB_DANEBEN_S = 0.3;         // naeher als das: er ist schon daneben, dann wird durchgezogen
  const UEB_HAARNADEL_ENDE = 2;      // so viele Teile vor der Haarnadel ist Schluss, wenn er noch hinten liegt

  // Anteil der Mittellinie, den ein Auto mit Querlage q auf diesem Teil faehrt: innen kuerzer, aussen laenger.
  function spurWeg(typ, q, hub) {
    const dir = ghostTurnOf(typ);
    if (!dir) return 1;
    return Math.max(0.55, 1 - dir * Math.max(-1, Math.min(1, q || 0)) * hub / tileRadius(typ));
  }

  // Je Takt: was hat das Auto gerade gebremst oder geschoben? hebel = gefahrenes Zieltempo geteilt durch das Ziel ohne
  // Stoerung. Der Fahrboden zaehlt mit: wer ohnehin am Mindesttempo faehrt, wird vom Abstandhalter nicht langsamer.
  function ghostHebelNotieren(car, ziel, stoer, dt) {
    const g = car && car.ghost;
    if (!g) return;
    const boden = Math.min(GHOST_FAHR_MIN, ghostCfg.speed || GHOST_FAHR_MIN);
    const hebel = stoer > 0 ? Math.max(boden, ziel) / Math.max(boden, ziel / stoer) : 1;
    g.hebelSumme = (g.hebelSumme || 0) + hebel * dt;
    g.querSumme = (g.querSumme || 0) + (g.querSoll || 0) * dt;
    g.hebelZeit = (g.hebelZeit || 0) + dt;
  }

  // Beim Teilwechsel, fuer NPCs (ghostTick) und Spielerautos (spielerOrtTick) gleich.
  function ghostDauerNotieren(car, now) {
    const g = car && car.ghost, tiles = currentTrackTiles, n = tiles ? tiles.length : 0;
    if (!g) return;
    const t = g.tileIndex, alt = g.dauerTeil;
    if (t === alt && g.dauerBahn === tiles) return;          // zweite Haelfte des Boxenteils: noch dasselbe Teil
    const d = g.dauerSeit ? (now - g.dauerSeit) / 1000 : 0, mitte = g.hebelZeit > 0;
    const hebel = mitte ? g.hebelSumme / g.hebelZeit : 1, quer = mitte ? g.querSumme / g.hebelZeit : (g.querSoll || 0);
    g.hebelSumme = 0; g.querSumme = 0; g.hebelZeit = 0; g.dauerTeil = t; g.dauerSeit = now;
    if (g.dauerBahn !== tiles) {                             // andere Strecke: die alten Zeiten gelten nicht mehr
      g.dauerBahn = tiles; g.kachelDauer = []; g.kachelFrei = []; g.kachelQuer = []; g.tempoVerh = 1; g.dauerRing = null;
      return;
    }
    if (n < 3 || !Number.isInteger(t) || !Number.isInteger(alt) || t !== (alt + 1) % n) return;   // Ortung nachgestellt
    if (!(d > 0.08 && d < 8) || flagState !== 'green' || raceFormationLap || g.pit) { g.tempoVerh = 1; g.dauerRing = null; return; }
    const dm = d / spurWeg(tiles[alt].type, quer, UEB_HUB);  // auf der Bahnmitte
    const vor = g.kachelDauer[alt], soll = vor || (g.tileMs ? g.tileMs / 1000 * ghostTileLenFactor(alt) : dm);
    if (dm > 2.5 * soll) { g.tempoVerh = Math.min(3, dm / soll); g.dauerRing = null; return; }   // gestanden, gepittet oder abgeflogen: keine Rundenzeit
    // Tempo gegen die Vorrunde aus der SUMME der letzten drei Teile: ein einzelnes Teil hat zwei Messfehler von einem
    // Funktakt (45 ms auf 0,8 s), drei zusammen auch nur zwei. Was darunter bleibt, ist Rauschen und zaehlt als gleich.
    if (vor) {
      g.dauerRing = g.dauerRing || []; g.dauerRing.push([dm, vor]); if (g.dauerRing.length > 3) g.dauerRing.shift();
      const v = g.dauerRing.reduce((s, x) => s + x[0], 0) / g.dauerRing.reduce((s, x) => s + x[1], 0) - 1;
      g.tempoVerh = g.dauerRing.length < 3 ? 1 : 1 + Math.sign(v) * Math.max(0, Math.min(2, Math.abs(v)) - 0.07);
    }
    g.kachelDauer[alt] = dm; g.kachelFrei[alt] = dm * hebel; g.kachelQuer[alt] = quer;
  }

  // Wie schnell ist der Vordermann JETZT, gemessen an seiner letzten Runde? faktor gilt fuer seine naechsten Teile,
  // verlust sind Sekunden, die er gerade liegen laesst: ein stehendes Auto meldet kein neues Teil mehr, und ein
  // Verbremser ist die beste Gelegenheit, die es gibt.
  function ghostZielTempo(z, now) {
    const f = Math.max(0.8, Math.min(3, z.tempoVerh || 1)), tiles = currentTrackTiles, t = z.tileIndex;
    const soll = z.kachelDauer && tiles && tiles[t] ? (z.kachelDauer[t] || 0) * spurWeg(tiles[t].type, z.querSoll, UEB_HUB) : 0;
    const da = z.dauerSeit ? (now - z.dauerSeit) / 1000 : 0, steht = soll > 0 ? Math.max(0, da - soll * f - 0.15) : 0;
    const fehler = z.mistakeUntil > now ? (z.mistakeUntil - now) / 1000 * SPICE_MISTAKE_CUT : 0;
    return { faktor: steht > 0 ? Math.min(6, Math.max(f, da / soll)) : f, verlust: steht + fehler };
  }

  // Teile bis zur naechsten Haarnadel oder Engstelle, 0 = darauf, Infinity = keine auf der Strecke.
  function ghostBisHaarnadel(i) {
    const tiles = currentTrackTiles, n = tiles ? tiles.length : 0;
    if (!n || !Number.isInteger(i)) return Infinity;
    for (let k = 0; k < n; k++) if (tileTightness(tiles[(i + k) % n].type) >= 2) return k;
    return Infinity;
  }

  // ---- DER PLAN ---------------------------------------------------------------------------
  // Rueckgabe: { seite, zeit, teile } wenn es aufgeht, false wenn nicht, null wenn die App es nicht wissen kann (keine
  // Strecke gebaut oder gescannt, oder noch keine einzige Teilzeit). Bei null gilt die alte Regel mit dem Wuerfel.
  // laeuft: der Angriff laeuft schon, also ohne Anlauf (Lichthupe und Ausscheren) rechnen.
  function ghostUeberPlan(car, ziel, seiten, reserve, laeuft) {
    const tiles = currentTrackTiles, n = tiles ? tiles.length : 0, g = car && car.ghost, z = ziel && ziel.ghost;
    if (!g || !z || n < 3 || !Number.isInteger(g.tileIndex) || !g.kachelFrei || !z.kachelDauer) return null;
    const luecke = ghostZeitLuecke(car, { car: ziel });
    if (luecke === null) return false;
    const now = rennZeitJetzt(), jetzt = ghostZielTempo(z, now), bis = ghostBisHaarnadel(g.tileIndex), weicht = !z.nurOrt;
    const anlauf = laeuft ? 0 : (SPICE_ANSAGE_MS + SPICE_ATTACK_SIDE_MS) / 1000;
    // Der Rest des laufenden Teils kostet Zeit, zaehlt aber nicht als Gewinn.
    const rest0 = Math.max(0, (g.kachelFrei[g.tileIndex] || 0.7) - (g.dauerSeit ? (now - g.dauerSeit) / 1000 : 0));
    let best = null;
    for (const s of [-1, 1]) {
      if (!seiten[String(s)]) continue;
      let gewinn = jetzt.verlust, zeit = rest0;
      for (let k = 1; k < n && k < bis; k++) {               // ab dem naechsten Teil, bis vor die Haarnadel
        const i = (g.tileIndex + k) % n, typ = tiles[i].type, rest = bis - k;
        let ta = g.kachelFrei[i], tb = z.kachelDauer[i];
        if (!(ta > 0) || !(tb > 0)) break;                   // dieses Teil ist er noch nicht gefahren
        if (rest <= UEB_HAARNADEL_ENDE) ta = tb;             // vor der Haarnadel fahren alle gleich langsam
        else if (rest > SPICE_PASS_KEIN_HAARNADEL_VORAUS && zeit >= anlauf) ta /= 1 + SPICE_ATTACK_GAIN;
        ta *= spurWeg(typ, s, UEB_HUB);
        tb *= jetzt.faktor * spurWeg(typ, weicht ? -s : z.kachelQuer[i], UEB_HUB);
        gewinn += tb - ta; zeit += ta;
        if (zeit > UEB_MAX_S) break;
        if (gewinn >= (luecke + SPICE_PASS_CLEAR * tb) * reserve) {
          if (!best || zeit < best.zeit) best = { seite: s, zeit, teile: k };
          break;
        }
      }
    }
    return best || false;
  }

  // Wie viel Sicherheit dieser Fahrer verlangt: Rennhaerte (50 % = 1) mal seine Angriffslust. Mutige setzen knapper an
  // und liegen dafuer auch einmal daneben. Rennhaerte 0 heisst: nie.
  function ghostUeberReserve(car) {
    const mut = Math.max(0, Math.min(2, SPICE_ATTACK_P / 0.45 * ghostCharakter(car).angriff));
    return Math.max(0.9, UEB_RESERVE + 0.35 * (1 - mut));
  }

  // Waehrend des Angriffs: lohnt es sich noch? '' = weiter, sonst der Grund fuer den Abbruch. Abgebrochen wird, solange
  // er noch HINTEN liegt; wer schon daneben ist, zieht durch - dort stehen zu bleiben ist genau das, was weg soll.
  function ghostUeberAbbruch(car, ziel) {
    const g = car.ghost, z = ziel && ziel.ghost;
    if (!g.passPlan || !z) return '';
    if (ghostProgress(car) > ghostProgress(ziel)) return '';
    if (ghostBisHaarnadel(g.tileIndex) <= UEB_HAARNADEL_ENDE) return 'die Haarnadel kommt';
    if (g.planTeil === g.tileIndex) return '';               // einmal je Teil
    g.planTeil = g.tileIndex;
    const l = ghostZeitLuecke(car, { car: ziel });
    if (l === null || l < UEB_DANEBEN_S) { g.planFehl = 0; return ''; }
    g.planFehl = ghostUeberPlan(car, ziel, { [String(g.attackSide)]: true }, 0.85, true) === false ? (g.planFehl || 0) + 1 : 0;
    return g.planFehl >= 2 ? 'es reicht nicht' : '';
  }
