  // ============================== VOREINSTELLUNGEN ==============================
  // presetControls() sucht NUR in #tab-options. Die Karte verspricht "nicht die
  // Rennlaenge, nicht das Wetter, nicht die Strecke", und dieses Versprechen hing einmal
  // daran, dass es ausserhalb der Optionen zufaellig keine .opt-row gab.
  // At the end of the IIFE for the same reason as the two blocks above: it reads the
  // controls at load time to fill the exchange field.

  // Only the sliders that decide how the car FEELS. Race length, weather, track and the
  // ghost settings are deliberately absent: those describe the race, not the car, and a
  // preset that silently changed the race length would be a trap rather than a convenience.
  // Jede Voreinstellung traegt ihren eigenen Erklaertext, und der Text steht HIER und
  // nicht im Markup: er beschreibt die Werte darunter, und zwei Orte fuer eine Aussage
  // laufen auseinander, sobald jemand einen Wert nachzieht.
  //
  // Die drei Kernwerte in jedem Text sind mit Absicht immer dieselben - Schaltung,
  // Beschleunigung, Reifenverschleiß - damit man die fuenf nebeneinander lesen kann.
  const PRESETS = {
    arcade: {
      label: 'Arcade',
      kurz: 'Der ursprüngliche Sim-Modus',
      text: 'Automatik, 1,6 s auf 100, voller Grip, kein Reifenverschleiß und kein '
          + 'Tankgewicht. Das Tempo ist gedrosselt, die Bremse dafür die kräftigste von allen, '
          + 'also der kürzeste Bremsweg, und die Lenkkalibrierung auf 300 Prozent: der volle '
          + 'Einschlag liegt schon bei einem Drittel Stick an. Crashs bremsen, machen aber '
          + 'keinen Schaden. Zum Fahren ohne Nachdenken.',
      // BESTELLT: "bei arcade die bremskraft verstaerken um 50%" - von 1.5 (dem alten
      // Deckel des Reglers) auf 2.25. Der Regler selbst hat jetzt Platz bis 2.5, siehe
      // #setting-brakepower im Markup.
      // BESTELLT (v0.9.21): "Hoechstgeschwindigkeit drosseln, dafuer Bremsstaerke sehr stark".
      // v1.0.44 BESTELLT: "mach die bremse bei arcade staerker (kuerzerer Weg)". Der Regler
      // reicht jetzt bis 3.0, Arcade geht auf 2.8 - die kraeftigste Bremse von allen.
      // v1.1.3 BESTELLT (Arcade): "Bremsweg kuerzer, Beschleunigung staerker, Effekte vom Bremsen
      // und Beschleunigen auf das Lenken weg (lenkKopplungAus, siehe setzeBrakeStealLast). Max
      // Lenkwinkel generell staerker." Bremse 2,8 -> 4,0, 0-Top 2,0 -> 1,6 s, phys-accel 1,2 -> 1,5,
      // Lenk-Kalibrierung 2,5 -> 3,0.
      v: { 'setting-grip': 1.0, 'setting-brakepower': 4.0, 'setting-autoshift': true,
           'setting-zero-to-top': 1.6, 'setting-coast-drag': 0.4, 'setting-fuelweight': 0,
           'setting-tyres': 0, 'phys-steerresp': 3.4, 'setting-brakebias': 56,
           // Die engste Lenkung von allen: bei 250 Prozent liegt der volle Anschlag schon
           // bei einem Viertel Stick an. Weiter als 45 Grad kommt auch das nicht - das ist
           // die Mechanik des Autos.
           'setting-steer-calib': 3.0,
           // Reibkreis schwach: Arcade soll nicht dafuer bestraft werden, dass man bremst und
           // lenkt gleichzeitig.
           'setting-brake-steal': 0.4,
           // Waermer an: das ist die nachsichtigste Abstimmung, und kalte Reifen in den ersten
           // Runden sind genau die Sorte Huerde, die Arcade nicht haben soll.
           'setting-tyre-blankets': true,
           'phys-accel': 1.5,
           // crash-count ist ein INDEX in [1,2,3,4,5,10,20,50]: 7 = fuenfzig Crashs.
           'setting-fuel-drain': 0, 'setting-crash-count': 7,
           // v0.9.21: Crash-Erkennung AN (gebremst wird), aber kein Schaden.
           'setting-crash-damage': true, 'setting-crash-schaden': false,
           'setting-crash-bremse': true, 'setting-crash-auffahr': true,
           // Hoehere Schwelle heisst NACHSICHTIGER: gemeldet wird erst ueber ihr.
           'setting-crash-threshold': 60,
           'setting-repair-time': 2,
           // Block 4: Bremsfading, Windschatten, Reifenasymmetrie und -druck.
           'setting-brake-fade': false,
           'setting-brake-fade-strength': 1.0,
           'setting-dirtyair': false,
           'setting-dirtyair-strength': 1.0,
           'setting-tyre-asym': false,
           'setting-tyre-pressure': 1.8,
           // Gasfaktor: wie frueh das Auto volle Motorleistung bekommt. 1,0 ist
           // das Byte genau proportional zum Tacho, also die kalibrierte Fassung.
           'setting-topspeed': 1.1 },
    },
    // ---- GT7 / SPORT WURDE ENTFERNT ---------------------------------------------------
    //
    // War hier: ein "Sport"-Preset (Objektschluessel gt7), das mehr Gewichtsverlagerung
    // (phys-transfer-k 30->40 %) und traegeres Einschwingen (phys-load-tau 80->160 ms)
    // simulierte. BESTELLT (diese Runde): "sport modus wieder raus (seit dem ist die
    // lenkung auch so extrem schwach beim gas geben)" - genau die zwei erhoehten Werte
    // verstaerken den Lastwechsel unter Gas (st.loadFront faellt staerker und traeger, siehe
    // 40-physics.js), und darueber haengt exakt derselbe Reibkreis-Mechanismus, der schon
    // einmal (steerExpo) als "Lenkung schwach beim Gas geben" gemeldet wurde. Die zwei
    // Regler phys-transfer-k/phys-load-tau bleiben im Markup (ihre Vorgabewerte entsprechen
    // dem Basismodell, 30 %/80 ms, und beeinflussen nichts, solange niemand sie von Hand
    // hochstellt) - nur das Preset, das sie automatisch hochzog, ist weg.
    pro: {
      label: 'Pro',
      kurz: 'Halb so weit zwischen Arcade und Realismus GT3',
      text: 'Automatik, 2,6 s auf 100, voller Grip, Reifenmodell und Tankgewicht an. '
          + 'Lenkkalibrierung 250 Prozent, damit auch enge Strecken gehen '
          + '– der volle Einschlag liegt bei zwei Fünfteln Stick an. Fading und '
          + 'Windschatten sind aus; sie stehen ab GT3 zur Verfügung.',
      // AUTOMATIK, obwohl Pro sonst die Zwischenstufe zu GT3 ist. Pro ist seit v0.5 die
      // Vorgabe, und wer beim ersten Start von Hand schalten muss und es nicht weiss, bleibt
      // im 1. Gang haengen - dann ist das Auto genau so traege, wie gemeldet wurde. Von Hand
      // schalten steht ab GT3 zur Verfuegung, und der Knopf RB schaltet es jederzeit um.
      // Der Steuerungsmodus gehoert ausdruecklich zu Pro: es ist die Pro-Abstimmung im
      // normalen Modell. Ohne diese Zeile bleibt beim Wechsel von Pro-Pacejka zurueck auf
      // Pro der alte Modus "pacejka" stehen, und die Anzeige erkennt dann Pro-Pacejka
      // (die spezifischere Tabelle) statt Pro - die Kachel zeigt "6/6" statt "2/6".
      v: { 'phys-mode': 'physik', 'setting-grip': 1.0, 'setting-brakepower': 1.4,
           'setting-autoshift': true,
           // 2,6 statt 3,2 s: gemessen brauchte das Motorbyte mit den alten Werten 24,9 s
           // Vollgas bis 90 %. Pro ist die Vorgabe und muss sich wie ein Auto anfuehlen,
           // nicht wie ein Anfahrversuch.
           'setting-zero-to-top': 2.6, 'setting-coast-drag': 0.6, 'setting-fuelweight': 1,
           // REIFENMODELL AN, seit v0.5.18. Pro ist die Vorgabe, und mit 0 waeren die
           // vier Mischungen ab Werk wirkungslos - ein Merkmal, das man erst durch einen
           // Regler freischalten muss, ist nicht geliefert. 1,0 ist das volle Modell und
           // nicht die doppelte Rate; der Kommentar bei tyreEffect nennt 2,0 selbst eine
           // Uebertreibung.
           // 62 UND NICHT 58, und das aendert nichts am Fahren - es macht die Anzeige
           // wahr. Gefunden vom Spiegeltest fuer Regler: der Regler stand auf 58, das
           // Modell auf 0,62, und GEFAHREN wurde 62, bis jemand den Regler einmal
           // anfasste. 0,62 ist ausserdem der Bezugswert der Kalibrierung
           // (brakeBiasRef): bei genau diesem Wert ist der Regler ein Nichts-Tun,
           // und ein kalibriertes Modell soll in seiner Vorgabe auf seiner
           // Kalibrierung stehen. Die anderen Voreinstellungen behalten ihre Werte -
           // dort ist die Abweichung eine Abstimmung und keine Unstimmigkeit.
           'setting-tyres': 1, 'phys-steerresp': 3, 'setting-brakebias': 62,
           // Lenkkalibrierung 200 Prozent: der Reibkreis beschneidet den Einschlag beim
           // Anbremsen auf etwa 60 Prozent, und das holt ihn zurueck. Gemessen bei 60 km/h
           // unter Bremsen: 35 Grad ohne, volle 45 Grad ab einem Drittel Stick mit.
           'setting-steer-calib': 2.5,
           // Reibkreis 1,15, GEMESSEN. Bei Kalibrierung 200 Prozent waren 0,85 und 1,00 beide
           // unsichtbar (45 Grad rollend wie bremsend); 1,15 nimmt bei 80 km/h und
           // darueber 45 auf 26 Grad und laesst 40 bis 60 km/h unberuehrt. Ueber
           // 1,15 faellt es auf den Notboden von 11 Grad, und dann lenkt das Auto
           // unter Bremsen gar nicht mehr.
           // v1.0.43 BESTELLT: "Bremsen nimmt Lenkung auf 95 %". Mit dem schnellen Bremsaufbau
            // (0,12 s) schlugen 115 % voll durch: bei einer Vollbremsung aus hohem Tempo lag die
            // Lenkung nach einer halben Sekunde auf dem Notboden. Sim+ erbt den Wert; Pacejka
            // ueberschreibt ihn (v1.2.47, 0,75); Omega behaelt 1,15 (eingefroren).
            'setting-brake-steal': 0.95,
           // Waermer an, weil Pro die Vorgabe ist: wer zum ersten Mal faehrt, soll nicht drei
           // Runden auf Grip warten und das fuer das Fahrverhalten halten.
           'setting-tyre-blankets': false,
           'phys-accel': 1.0,
           'setting-fuel-drain': 1, 'setting-crash-count': 4,
           'setting-crash-damage': true, 'setting-crash-schaden': true,
           'setting-crash-bremse': true, 'setting-crash-auffahr': true,
           'setting-crash-threshold': 40,
           'setting-repair-time': 4,
           // Block 4: Windschatten, Reifenasymmetrie und -druck bleiben bei Pro AUS - sie
           // gehoeren zu den Klassen, die sich ausdruecklich schwerer fahren.
           //
           // BREMSFADING NICHT MEHR. Es ist seit v0.5.15 die Vorgabe, auf Bitte des
           // Nutzers - und Pro IST die Vorgabe: ein Selbsttest prueft, dass jedes
           // Markup-Kaestchen genau das sagt, was Pro sagt. Zwei Wahrheiten ueber einen
           // Anfangswert waeren die naechste stille Abweichung.
           //
           // Es kostet auch wenig: eine Einzelbremsung fadet gemessen nicht (241 Grad,
           // Fading beginnt bei 520), erst mehrere Bremszonen hintereinander kommen hinein.
           'setting-brake-fade': true,
           'setting-brake-fade-strength': 1.5,
           'setting-dirtyair': false,
           'setting-dirtyair-strength': 1.0,
           'setting-tyre-asym': true,   // Vorgabe im Markup seit v0.4.55, und die Vorgabe IST Pro
           'setting-tyre-pressure': 1.8,
           // Gasfaktor: wie frueh das Auto volle Motorleistung bekommt. 1,0 ist
           // das Byte genau proportional zum Tacho, also die kalibrierte Fassung.
           'setting-topspeed': 1.8 },
    },
    gt3: {
      label: 'GT3',
      kurz: 'Sportlich, mit Simulationstiefe',
      text: 'Von Hand schalten, 2,9 s auf 100, Reifenverschleiß und Tankgewicht knapp zur Hälfte. Bremsfading, Windschatten und ungleicher Verschleiß sind voll an. Die harte, gegen echte Werte kalibrierte Fassung steht daneben als Realismus GT3.',
      v: { 'setting-grip': 0.87, 'setting-brakepower': 1.15, 'setting-autoshift': false,
           'setting-zero-to-top': 2.9, 'setting-coast-drag': 0.9, 'setting-fuelweight': 0.45,
           // v0.9.42 GEMELDET: "Realismus GT3 laesst sich nicht fahren, weil das Auto kaum lenkt -
           // auch wenn es fast nicht faehrt." Seit dem neuen Lenkweg (v0.8.40, steerVoll) ist
           // phys-steerresp eine TRIMMUNG mit Bezug 3,0: der groesste Einschlag ist resp/3. 1,3
           // hiess also hoechstens 43 % - gemessen 19 von 45 Grad bei 10 km/h, mit kalten Reifen
           // 11. Die Werte stammten aus dem alten Weg, in dem resp x Kalibrierung bei 1 gedeckelt
           // wurde. 3,0: voller Einschlag bei vollem Stick, wie an einem echten Auto im Stand.
           'setting-tyres': 0.9, 'phys-steerresp': 3.2, 'setting-brakebias': 60,
           // Lenkkalibrierung 1,0 heisst: der uebertragene Winkel ist genau der gerechnete.
           // Die Klassen ab GT3 sind gegen gemessenes Verhalten abgestimmt, und eine
           // Kalibrierung darauf waere ein Aufschlag auf eine Messung.
           'setting-steer-calib': 2.0,
           'phys-accel': 1.0,
           'setting-crash-threshold': 35,
           // Bei Kalibrierung 1,0 wirkt schon 1,0 deutlich: 25 Grad statt 41 bei 100 km/h.
           'setting-brake-steal': 1.1,
           // Waermer AUS. Im GT-Sport sind Waermedecken meist untersagt, und die ersten Runden
           // auf kalten Reifen sind ein Teil dessen, was diese Klasse ausmacht.
           'setting-tyre-blankets': false,
           'setting-fuel-drain': 1.3, 'setting-crash-count': 4,
           'setting-crash-damage': true, 'setting-crash-schaden': true,
           'setting-crash-bremse': true, 'setting-crash-auffahr': true,
           'setting-repair-time': 11,
           // Block 4: Bremsfading, Windschatten, Reifenasymmetrie und -druck.
           'setting-brake-fade': true,
           'setting-brake-fade-strength': 1.0,
           'setting-dirtyair': true,
           'setting-dirtyair-strength': 1.0,
           'setting-tyre-asym': true,
           'setting-tyre-pressure': 1.8,
           // Gasfaktor: wie frueh das Auto volle Motorleistung bekommt. 1,0 ist
           // das Byte genau proportional zum Tacho, also die kalibrierte Fassung.
           'setting-topspeed': 1.45 },
    },
    f1: {
      label: 'F1',
      kurz: 'Das schärfste der fahrbaren',
      text: 'Von Hand schalten, 2,5 s auf 100, stärkster Reifenverschleiß der drei Klassen und die kürzeste Bremse. Die am feinsten dosierbare Lenkung, langes Ausrollen, und Windschatten wirkt am stärksten. Reifenwärmer an.',
      v: { 'setting-grip': 0.97, 'setting-brakepower': 1.45, 'setting-autoshift': false,
           'setting-zero-to-top': 2.5, 'setting-coast-drag': 1.2, 'setting-fuelweight': 0.6,
           // v0.9.42: Lenkansprechen 3,0 statt 1,6 - Begruendung bei GT3.
           'setting-tyres': 1.2, 'phys-steerresp': 3.2, 'setting-brakebias': 63,
           // Lenkkalibrierung 1,0 heisst: der uebertragene Winkel ist genau der gerechnete.
           // Die Klassen ab GT3 sind gegen gemessenes Verhalten abgestimmt, und eine
           // Kalibrierung darauf waere ein Aufschlag auf eine Messung.
           'setting-steer-calib': 2.0,
           'phys-accel': 1.0,
           'setting-crash-threshold': 30,
           // Der schaerfste Reibkreis, aber nicht am Notboden: bei Kalibrierung 1,0 gibt 1,15
           // schon 13 Grad, und das ist kein Fahren mehr.
           'setting-brake-steal': 1.1,
           // Waermer an. In der Formel 1 waren Waermedecken bis 2024 erlaubt und sind seit 2025
           // verboten - hier ist es die Einstellung, die zur schaerfsten Klasse passt.
           'setting-tyre-blankets': true,
           'setting-fuel-drain': 2.7, 'setting-crash-count': 3,
           'setting-crash-damage': true, 'setting-crash-schaden': true,
           'setting-crash-bremse': true, 'setting-crash-auffahr': true,
           'setting-repair-time': 16,
           // Block 4: Bremsfading, Windschatten, Reifenasymmetrie und -druck.
           'setting-brake-fade': true,
           'setting-brake-fade-strength': 1.25,
           'setting-dirtyair': true,
           'setting-dirtyair-strength': 1.35,
           'setting-tyre-asym': true,
           'setting-tyre-pressure': 1.75,
           // Gasfaktor: wie frueh das Auto volle Motorleistung bekommt. 1,0 ist
           // das Byte genau proportional zum Tacho, also die kalibrierte Fassung.
           'setting-topspeed': 1.6 },
    },
    // DIE KALIBRIERTE FASSUNG, und sie steht hier, damit sie nicht verlorengeht.
    //
    // Das ist das GT3 aus v0.4 Wort fuer Wort: 3,2 s auf 100 ist die gemessene Reihe, gegen
    // die die Physik gefittet ist (RMSE 7,3 %), und die uebrigen Werte gehoeren dazu. Als die
    // drei Klassen an Pro gerueckt sind, waere diese Abstimmung sonst mitgewandert - und mit
    // ihr die einzige, deren Zahlen aus Messungen kommen und nicht aus einer Anpassung.
    realgt3: {
      label: 'Realismus GT3',
      kurz: 'Gegen echte Werte kalibriert',
      text: 'Von Hand schalten, 3,2 s auf 100 – die gemessene Reihe, gegen die die Physik gefittet ist –, voller Reifenverschleiß und volles Tankgewicht. Wenig Grip, schwache Bremse, langes Ausrollen, keine Reifenwärmer. Das ist die haerteste der sechs Abstimmungen und die einzige, deren Zahlen aus Messungen kommen und nicht aus einer Anpassung. Ein Fahrfehler kostet hier Zeit.',
      v: { 'setting-grip': 0.72, 'setting-brakepower': 0.85, 'setting-autoshift': false,
           'setting-zero-to-top': 3.2, 'setting-coast-drag': 1.25, 'setting-fuelweight': 1.0,
           // v0.9.42: Lenkansprechen 3,0 statt 1,3 - Begruendung bei GT3.
           'setting-tyres': 2.0, 'phys-steerresp': 3.0, 'setting-brakebias': 62,
           // v0.9.42: 1,6 statt 1,0. Kalte Reifen (jeder Start, keine Waermer) greifen zu 58 %,
           // und steerGrip wirkt auch im Schritttempo - mit 1,0 kamen dort 11 Grad an. 1,6 gibt
           // kalt im Langsamen ~42 Grad, beim Anbremsen aus 120 km/h bleibt Untersteuern.
           // Lenkkalibrierung 1,0 heisst: der uebertragene Winkel ist genau der gerechnete.
           // Die Klassen ab GT3 sind gegen gemessenes Verhalten abgestimmt, und eine
           // Kalibrierung darauf waere ein Aufschlag auf eine Messung.
           'setting-steer-calib': 1.6,
           'phys-accel': 1.0,
           'setting-crash-threshold': 30,
           // Bei Kalibrierung 1,0 wirkt schon 1,0 deutlich: 25 Grad statt 41 bei 100 km/h.
           'setting-brake-steal': 1.0,
           // Waermer AUS. Im GT-Sport sind Waermedecken meist untersagt, und die ersten Runden
           // auf kalten Reifen sind ein Teil dessen, was diese Klasse ausmacht.
           'setting-tyre-blankets': false,
           'setting-fuel-drain': 3.0, 'setting-crash-count': 5,
           'setting-crash-damage': true, 'setting-crash-schaden': true,
           'setting-crash-bremse': true, 'setting-crash-auffahr': true,
           'setting-repair-time': 20,
           // Block 4: Bremsfading, Windschatten, Reifenasymmetrie und -druck.
           'setting-brake-fade': true,
           'setting-brake-fade-strength': 1.0,
           'setting-dirtyair': true,
           'setting-dirtyair-strength': 1.0,
           'setting-tyre-asym': true,
           'setting-tyre-pressure': 1.8,
           // Gasfaktor: wie frueh das Auto volle Motorleistung bekommt. 1,0 ist
           // das Byte genau proportional zum Tacho, also die kalibrierte Fassung.
           'setting-topspeed': 1.0 },
    },
  };
  // v0.9.64: Pro-Pacejka - die Pro-Abstimmung, aber mit dem Pacejka-Lenkmodell. Es ist
  // dieselbe Tabelle wie Pro plus der Steuerungsmodus "pacejka", damit man die Magic
  // Formula als EINEN Namen anwaehlen kann, statt zwei Stellen zu bedienen.
  // v1.2.48: Pacejka-EIGENE Abstimmung (nur hier, nicht in Pro): schnellerer Anzug, etwas
  // mehr Lenkwinkel und weniger Bremsen-Lenkungs-Kopplung. Bewusst als Override statt im
  // Pro-Table, damit Pro unveraendert bleibt - und NUR hier, nicht im Markup (Korrektur nach
  // 1.2.66: 1.2.48 hatte die drei Werte auch als Vorgabe ins Markup geschrieben, damit galten
  // sie global). Der erste Start bekommt das Preset ausdruecklich (98b-sicherung.js), und der
  // Selbsttest "Markup-Vorgaben sind die Pacejka-Grundlage" liest diese Liste.
  // v2.1.35 BESTELLT: Beschleunigung im Sport-Modus (ehem. Pacejka) auf 100 % zurueck (3,2 s von 0 auf 100, phys-accel 1.0 wie Pro).
  const PACEJKA_EIGEN = { 'setting-zero-to-top': 3.2, 'setting-steer-calib': 2.8, 'setting-brake-steal': 0.75 };
  PRESETS.propacejka = {
    label: 'Sport',
    kurz: 'Dynamisch mit Pacejka-Lenkmodell',
    text: 'Automatik, 3,2 s auf 100, voller Grip, Reifenmodell und Tankgewicht an, mit '
        + 'Pacejka-Lenkmodell: unterhalb der Haftgrenze f\u00e4hrt es sich wie Physik, dar\u00fcber '
        + 'sp\u00fcrbar \u00dcber- und Untersteuern mit Quietschen und Vibration. Standard-Fahrgef\u00fchl.',
    v: Object.assign({}, PRESETS.pro.v, { 'phys-mode': 'pacejka' }, PACEJKA_EIGEN),
  };
  // ---- GRAN HYBRISMO UND ASSETTO CARRERA (v1.2.62 als "Gran Accelerato", zwei Modi seit v1.3.5) ----
  // BESTELLT (v1.2.62): "Fuege einen neuen Fahrgefuehl Modus ein, den ich auch im Garagenmenue
  // auswaehlen kann. Name 'Gran Accelerato'. Baue dabei alle Vorschlaege ein." Das Pacejka-
  // Lenkmodell mit Abtrieb, Tempo-Lenkung, Selbstzentrierung und dynamischer Gierregelung.
  // BESTELLT (v1.3.5): "Soll sich anfuehlen wie eine Kombination aus Gran Turismo Sport und Assetto
  // Corsa Competizione. Wenn noetig, mach 2 Modi draus (Gran Hybrismo und Assetto Carrera), die
  // sich jeweils staerker wie die Benchmarks anfuehlen." Der Schluessel 'gran' bleibt (gespeicherte
  // Spieler-Presets, Sicherungen, Profile), der alte Name laedt ueber PRESET_ALIAS. Die gran*-Werte
  // haengen am Modus (GRAN_WERTE, 50-drive.js), hier stehen nur die Regler.
  // v1.5.25: Gran Hybrismo und Assetto Carrera sind ENTFERNT (BESTELLT: "Entferne die Gran-Hybrismo- und
  // Assetto-Carrera-Modi"). Ihre Schluessel laden ueber PRESET_ALIAS als LibreCorsa.
  // ---- LIBRECORSA (v1.5.25 / v2.0.52, WIP) --------------------------------------------------------
  // BESTELLT: "Kannst du die Skalierung vom librecorsa Fahrmodus im echten fahren an das virtuelle fahren
  // anpassen? Also die rundenzeiten im virtuellen librecorsa sind ja ziemlich realistisch. Nun sollten die
  // echten librecorsa zeiten und das fahrverhalten exakt wie bei librecorsa sein. Hier duerfen sich die
  // autos auch unterscheiden." Physikmodus 'librecorsa' (GRAN_WERTE + lcEchtSchritt in 60d5-librecorsa.js):
  // 1:1-Bahnskalierung (setting-topspeed 1.0, motorPWM = st.speedKmh / 5.45), exakt dasselbe 4-Rad-Modell
  // wie im virtuellen LibreCorsa inkl. modellspezifischer Fahrzeugprofile (CAR_MODELLE -> VF_LP_AUTOS).
  // Uebersteuern aus (Schalter bleibt bedienbar).
  PRESETS.librecorsa = {
    label: 'Simulation',
    kurz: '100 % echte 4-Rad-Fahrzeugphysik (Echt & Virtuell)',
    text: 'Automatik, Reifenmodell und Tankgewicht an, ohne Reifenwärmer. Fährt echt und virtuell 100 % nach '
        + 'echter Fahrzeugphysik (Lenkung, Beschleunigung, Bremse, Abtrieb, ABS/TC je Modell, Reifenfenster) '
        + 'ohne künstliche Zuschläge. Einzige technische Grenzen am echten Auto: maximal 45° Lenkeinschlag und '
        + 'Hardware-Höchstgeschwindigkeit (272,5 km/h im Maßstab 1:50). Jedes zugeordnete Modell fährt mit '
        + 'eigenem Profil; das Heck kommt nur mit dem Schalter „Übersteuern“ (Vorgabe aus).',
    v: Object.assign({}, PRESETS.pro.v, { 'phys-mode': 'librecorsa',
      'setting-topspeed': 1.0, 'phys-accel': 1.0, 'setting-brakepower': 1.0,
      'setting-brakebias': 62, 'phys-steerresp': 3.0, 'setting-steer-calib': 2.5, 'setting-brake-steal': 0.85,
      'setting-tyre-blankets': false, 'setting-pac-ueber': false }),
  };
  // ---- OMEGA (v1.0.36): Pro, EINGEFROREN -------------------------------------------------
  // BESTELLT: "'Omega'-Fahrgefuehlmodus ergaenzen: so wie das Pro, was so lange bitgleich
  // bleiben sollte (z. B. v0.9.x), nach Pacejka in den Presets einordnen." Die Werte sind die
  // von Pro in v0.9.50, Wert fuer Wert (aus der damaligen APK gelesen; seitdem kam nur der
  // Steuerungsmodus "physik" ausdruecklich dazu). ABSICHTLICH als Abschrift und nicht als
  // Object.assign(PRESETS.pro.v): wird Pro spaeter verstellt, bleibt Omega stehen. Der
  // Selbsttest "Omega bleibt bitgleich" haelt dieselbe Liste noch einmal fest.
  PRESETS.omega = {
    label: 'Omega',
    kurz: 'Pro, wie es in v0.9 war - eingefroren',
    text: 'Die Pro-Abstimmung aus v0.9 (Automatik, 2,6 s auf 100, voller Grip, Reifenmodell '
        + 'und Tankgewicht an, Lenkkalibrierung 250 Prozent) und bleibt so: wird Pro '
        + 'künftig angepasst, ändert sich Omega nicht.',
    v: { 'phys-mode': 'physik', 'setting-grip': 1, 'setting-brakepower': 1.4, 'setting-autoshift': true,
         'setting-zero-to-top': 2.6, 'setting-coast-drag': 0.6, 'setting-fuelweight': 1, 'setting-tyres': 1,
         'phys-steerresp': 3, 'setting-brakebias': 62, 'setting-steer-calib': 2.5, 'setting-brake-steal': 1.15,
         'setting-tyre-blankets': false, 'phys-accel': 1, 'setting-fuel-drain': 1, 'setting-crash-count': 4,
         'setting-crash-damage': true, 'setting-crash-schaden': true, 'setting-crash-bremse': true,
         'setting-crash-auffahr': true, 'setting-crash-threshold': 40, 'setting-repair-time': 4,
         'setting-brake-fade': true, 'setting-brake-fade-strength': 1.5, 'setting-dirtyair': false,
         'setting-dirtyair-strength': 1, 'setting-tyre-asym': true, 'setting-tyre-pressure': 1.8,
         'setting-topspeed': 1.8,
         // v1.0.42: der Bremsaufbau kam als eigener Wert dazu - Omega behaelt den alten (0,45 s).
         'phys-brake-tau': 0.45 },
  };
  // ---- SIM+ (v0.10.5) ---------------------------------------------------------------
  // BESTELLT: "Sim+ (so wie Pro, aber mit etwas staerkerer Lenkung, staerkerer Beschleunigung,
  // viel staerkerer Bremse)". Und: "Ueberall ausser bei GT3 Realismus den maximalen Lenkwinkel
  // erhoehen" - der Servo erreicht den vollen Einschlag, solange Lenkansprechen >= 3 und
  // Lenkkalibrierung x Griff >= 1; Arcade stand mit 2,6 darunter (nie voller Einschlag), GT3
  // und F1 verloren ihn mit 1,55/1,4 schon bei leicht kalten Reifen. Pro bleibt, wie bestellt.
  PRESETS.simplus = {
    label: 'Sim+',
    kurz: 'Pro mit mehr Lenkung, Beschleunigung und Bremse',
    text: 'Wie Pro (Automatik, voller Grip, Reifenmodell an), aber mit direkterer Lenkung, '
        + '2,3 s auf 100 und einer deutlich kr\u00e4ftigeren Bremse. F\u00fcr alle, denen Pro '
        + 'etwas zu tr\u00e4ge ist, ohne in Arcade zu wechseln.',
    v: Object.assign({}, PRESETS.pro.v, { 'phys-steerresp': 3.3, 'phys-accel': 1.15,
                                          'setting-zero-to-top': 2.3, 'setting-brakepower': 2.2 }),
  };
  // ---- RC (v1.0.22) -----------------------------------------------------------------
  // BESTELLT: "Hatte ich nicht auch mal einen RC Fahrgefuehl-Modus gewuenscht? Der soll so wie
  // Arcade sein, nur viel extremer und 'RC' heissen und auch fuer Spielerautos anwaehlbar sein.
  // Da Pacejka ja auch inzwischen in die Fahrgefuehl-Optionen integriert ist, wuerde das die
  // Steuerungsmodus-Einstellung unnoetig machen." Also: Arcade mit allen Reglern am Anschlag
  // (Lenkung, Bremse, Anzug) und dem Steuerungsmodus RC - Stick direkt wie bei einer
  // Fernsteuerung, Gas weg laeuft in 2 s aus, Bremse sofort, zweiter Bremsdruck im Stand
  // rueckwaerts. Der Steuerungsmodus haengt damit nur noch am Fahrgefuehl.
  PRESETS.rc = {
    label: 'RC-Direkt',
    kurz: 'Arcade, nur viel extremer: wie ein Fernsteuerungsauto',
    text: 'Der Stick geht direkt ans Auto wie bei einer Fernsteuerung, ohne G\u00e4nge: Gas weg '
        + 'l\u00e4uft in zwei Sekunden aus, die Bremse greift sofort, ein zweiter Bremsdruck im '
        + 'Stand f\u00e4hrt r\u00fcckw\u00e4rts. Lenkung, Bremse und Anzug stehen am Anschlag, kein '
        + 'Reifenverschlei\u00df, kein Tankgewicht, Crashs ohne Schaden.',
    v: Object.assign({}, PRESETS.arcade.v, { 'phys-mode': 'aus', 'phys-steerresp': 4,
      'setting-steer-calib': 3, 'setting-brakepower': 2.5, 'setting-zero-to-top': 1.5,
      'phys-accel': 1.6, 'setting-topspeed': 1.5, 'setting-coast-drag': 0.3, 'setting-brake-steal': 0.2 }),
  };
  // ---- ANTS (WIP) (v2.1.73, Entdeckung von antsinmypants) ----------------------------
  // BESTELLT: "Baue mal einen weiteren Handling-Modus, in dem du beim Uebersteuern einen
  // Gasschub und Lenkschub gibst. Nenne ihn 'Ants (WIP)'."
  // "Den fahrmodus mit uebersteuern bitte nur im optionen - fahrgefuehl modus anzeigen"
  // Byte 8 = 0xFF hebt die geschwindigkeitsabhaengige Lenkwinkelbegrenzung der Fahrzeugfirmware
  // auf; beim Uebersteuern gibt pacejkaStep() einen kurzen Gas- und Lenkschub (bricht bei
  // Gegenlenken oder Bremsen sofort ab). Bewusst nurOptionen: true -> NICHT in PRESETS_FAHREN.
  PRESETS.ants = {
    label: 'Ants (WIP)',
    nurOptionen: true,
    kurz: 'Mechanisches \u00dcbersteuern mit Gas- und Lenkschub (Byte 8 = 0xFF)',
    text: 'Wie Sport (Pacejka), setzt aber im Bluetooth-Paket Byte 8 auf 0xFF (hebt die geschwindigkeitsabh\u00e4ngige '
        + 'Lenkwinkelbegrenzung der Fahrzeugfirmware auf) und gibt beim \u00dcbersteuern gezielt einen kurzen Gas- und '
        + 'Lenkschub f\u00fcr echtes mechanisches Ausbrechen. Gegenlenken oder Bremsen f\u00e4ngt das Auto sofort wieder ab.',
    v: Object.assign({}, PRESETS.propacejka.v, { 'phys-mode': 'ants', 'setting-pac-ueber': true }),
  };
  // Jedes Fahrgefuehl setzt seinen Steuerungsmodus SELBST: die Einstellung dafuer ist seit
  // v1.0.22 ausgeblendet, und wer von RC oder Pacejka wechselt, muss wieder in "Physik" landen.
  Object.keys(PRESETS).forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(PRESETS[k].v, 'phys-mode')) PRESETS[k].v['phys-mode'] = 'physik';
    // v1.0.42 BESTELLT: eigener Bremsaufbau, auch fuer Pro (0,12 s). Ausser Omega (0,45 s) setzt
    // jedes Fahrgefuehl ihn, damit ein Wechsel von Omega den alten Wert nicht stehen laesst.
    if (!Object.prototype.hasOwnProperty.call(PRESETS[k].v, 'phys-brake-tau')) PRESETS[k].v['phys-brake-tau'] = 0.12;
  });
  // v2.1.24: Im Cockpit, FAHREN-Menue und in der Garage nur die 3 Hauptmodi: Arcade, Sport, Simulation.
  // Die 4 Hauptmodi stehen oben im Optionen-/Fahrgefuehl-Menue, alle aelteren Modi bleiben darunter erhalten.
  const PRESETS_FAHREN = ['arcade', 'propacejka', 'librecorsa'];
  const PRESETS_REIHENFOLGE = ['arcade', 'propacejka', 'librecorsa', 'rc',
                               'simplus', 'pro', 'gt3', 'f1', 'realgt3', 'omega', 'ants'];
  // Bis v0.4 hiess GT3 "real". Aeltere exportierte Abstimmungen und der Knopf im
  // Garagenschirm duerfen den alten Namen weiter benutzen.
  // v1.3.5: "Gran Accelerato" heisst jetzt Gran Hybrismo (Schluessel 'gran' unveraendert); der alte
  // Name und die Schreibweisen ohne Leerzeichen laden weiter.
  // v1.5.25: die entfernten Modi Gran Hybrismo ('gran') und Assetto Carrera ('acc') laden als LibreCorsa.
  // v2.1.24: neue Hauptnamen Sport ('propacejka'), Simulation ('librecorsa'), RC-Direkt ('rc') + alte Namen als Alias.
  const PRESET_ALIAS = { real: 'gt3', realismus: 'gt3', 'Gran Accelerato': 'librecorsa', granaccelerato: 'librecorsa',
                         'gran accelerato': 'librecorsa', granhybrismo: 'librecorsa', 'Gran Hybrismo': 'librecorsa',
                         assettocarrera: 'librecorsa', 'Assetto Carrera': 'librecorsa', gran: 'librecorsa', acc: 'librecorsa',
                         Pacejka: 'propacejka', pacejka: 'propacejka', Sport: 'propacejka', sport: 'propacejka',
                         LibreCorsa: 'librecorsa', Simulation: 'librecorsa', simulation: 'librecorsa',
                         'RC (WIP)': 'rc', 'RC-Direkt': 'rc', rcdirekt: 'rc',
                         'Ants (WIP)': 'ants', Ants: 'ants' };

  // Every control in an option row, found by walking the DOM rather than from a list. A
  // hand-kept list would silently omit whatever gets added next, and the omission would only
  // show up as a preset string that quietly drops a setting.
  function presetControls() {
    // NUR im Optionen-Tab suchen, nicht im ganzen Dokument.
    //
    // Die Karte verspricht ausdruecklich: "nicht die Rennlaenge, nicht das Wetter, nicht die
    // Strecke, denn die gehoeren zum Rennen und nicht zum Auto." Dieses Versprechen hing
    // vorher daran, dass es ausserhalb der Optionen zufaellig keine .opt-row gab. Sobald die
    // Renneinstellungen dieselbe Zeilenform bekamen, zog eine Voreinstellung Rennlaenge,
    // Wetter und Pflichtstopps mit - messbar daran, dass der Ausgabetext von 861 auf 1015
    // Zeichen wuchs. Jetzt steht das Versprechen im Selektor und nicht im Zufall.
    // data-preset-skip nimmt einzelne Bedienelemente aus, und es gibt genau einen Grund
    // dafuer: der Layout-Waehler beschreibt, WELCHES Auto man hat, und die Voreinstellungen
    // beschreiben, WIE es abgestimmt ist. Zwei Achsen. Ohne die Ausnahme wuerde ein Klick auf
    // "GT3" das Auto wechseln - und das ist keine Abstimmung, sondern ein anderer Wagen.
    //
    // Dasselbe Muster wie data-i18n-skip in der Uebersetzung: ein Attribut am Element, damit
    // die Ausnahme dort steht, wo sie gilt, und nicht in einer Liste woanders.
    return [...document.querySelectorAll(
      '#tab-options .opt-row input[id]:not([data-preset-skip]), '
      + '#tab-options .opt-row select[id]:not([data-preset-skip])')];
  }

  function presetRead() {
    const out = {};
    for (const el of presetControls()) {
      out[el.id] = el.type === 'checkbox' ? el.checked
                 : el.type === 'range' ? +el.value : el.value;
    }
    return out;
  }

  // Setting .value does not run the app's handlers, so both events are dispatched: 'input'
  // for the live readouts and 'change' for the ones that only commit on release. Sending
  // both to everything is harmless and beats guessing which control listens for which.
  function presetSet(id, val) {
    const el = document.getElementById(id);
    if (!el) return false;
    // v1.3.5: alte Namen des Steuerungsmodus ("Gran Accelerato") auf den Wert umstellen.
    if (id === 'phys-mode' && typeof physModusNormal === 'function') val = physModusNormal(val);
    if (el.type === 'checkbox') {
      if (el.checked === !!val) return true;
      el.checked = !!val;
    } else {
      if (String(el.value) === String(val)) return true;
      el.value = val;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function presetSay(t) { $('preset-status').textContent = t; }

  // v1.0.44: Der gewichtsverlagerungs-gekoppelte Bremssteal (brakeStealLast in
  // 40-physics.js) haengt an der VOREINSTELLUNG, nicht an einem Regler. Er wird aus dem
  // AKTIVEN Preset abgeleitet und nicht aus einem Merker - so stimmt er auch nach einem
  // Neuladen, wenn die Selbstsicherung die Regler zurueckholt. presetAktiv() misst die
  // Regler, also steht die Antwort nach einem applyPreset() oder nach autoSicherungLaden()
  // beide Male richtig.
  //
  // BESTELLT (v1.0.44): "verbessere bei Pro und den Realismus presets die Physik." Die
  // Realismus-Presets sind die, die das Reifenmodell und einen echten Reibkreis fahren:
  // Pro, Sim+, Pacejka, GT3, F1 und Realismus GT3. Omega ist eingefroren (bleibt beim
  // flachen Faktor), und Arcade/RC fahren absichtlich den einfachen Reibkreis.
  // Korrektur nach 1.2.66: Gran Accelerato gehoert dazu - es ist Pro-Pacejka (Pro-Tabelle mit
  // Reifenmodell und echtem Reibkreis) plus Gierregelung, kein vereinfachtes Preset. v1.3.5: beide
  // Nachfolger (Gran Hybrismo 'gran', Assetto Carrera 'acc').
  const PRESETS_BREMSSTEAL_LAST = ['pro', 'simplus', 'propacejka', 'gran', 'acc', 'librecorsa', 'gt3', 'f1', 'realgt3', 'ants'];
  function setzeBrakeStealLast() {
    if (typeof physEngine !== 'undefined' && physEngine.config) {
      physEngine.config.brakeStealLast = PRESETS_BREMSSTEAL_LAST.includes(presetAktiv()) ? 1 : 0;
      // v1.1.3: Omega rechnet die Lenkung wieder wie 1.0.42; Arcade ohne Gas/Bremse an der Lenkung.
      physEngine.config.lenkAlt = presetAktiv() === 'omega' ? 1 : 0;
      physEngine.config.lenkKopplungAus = presetAktiv() === 'arcade' ? 1 : 0;
    }
  }
  // v1.2.62: Gran Accelerato - die gran*-Stellschrauben (config, kein DOM-Regler).
  // Seit der Korrektur nach 1.2.66 haengen sie am MODUS (phys-mode = 'gran', seit v1.3.5 auch
  // 'acc'), nicht an
  // presetAktiv(): Werte und Begruendung bei granWerteSetzen() in 50-drive.js. Diese Funktion
  // bleibt als Aufruf an den alten Stellen (applyPreset, Schnappschuss, Laden), damit die
  // Werte auch dann stimmen, wenn das Auswahlfeld schon auf dem Modus stand und deshalb kein
  // 'change' feuerte.
  function setzeGran() {
    if (typeof physEngine !== 'undefined' && physEngine.config) {
      granWerteSetzen(physEngine.config, ($('phys-mode') || {}).value || '');
    }
  }

  // v1.0.36: welches Preset zuletzt gesetzt wurde. Omega und Pro haben (noch) dieselben Werte -
  // gemessen allein waere die Anzeige dann immer "Pro". Bei Gleichstand gewinnt das gewaehlte.
  const PRESET_ZULETZT_STORE = 'omegasim-preset-zuletzt';
  let presetZuletzt = null;
  try { presetZuletzt = localStorage.getItem(PRESET_ZULETZT_STORE); } catch (e) { /* privat */ }
  function applyPreset(key) {
    const p = PRESETS[key] || PRESETS[PRESET_ALIAS[key]];
    if (!p) return;
    presetZuletzt = PRESETS[key] ? key : PRESET_ALIAS[key];
    try { localStorage.setItem(PRESET_ZULETZT_STORE, presetZuletzt); } catch (e) { /* privat */ }
    let n = 0;
    const missing = [];
    for (const [id, val] of Object.entries(p.v)) {
      if (presetSet(id, val)) n++; else missing.push(id);
    }
    setzeBrakeStealLast();
    setzeGran();
    presetSay(p.label + ': ' + n + ' Regler gesetzt'
              + (missing.length ? ', nicht gefunden: ' + missing.join(', ') : ''));
    $('preset-json').value = JSON.stringify(presetRead());
  }

  // ---- WERKSEINSTELLUNG, ohne eigenen Eintrag in PRESETS ---------------------------
  //
  // BESTELLT: "in garage weiterer button zum 'standard wiederherstellen' fuer die
  // Einstellungen". Es gibt fuenf kuratierte Abstimmungen (Arcade..Realismus GT3), aber
  // keine neutrale "Standard"-Abstimmung, und eine von Hand gepflegte sechste waere eine
  // zweite Quelle fuer Zahlen, die bereits an EINER Stelle stehen: den Attributen im
  // Markup. defaultValue/defaultChecked lesen genau die Werte, mit denen jeder Regler
  // ausgeliefert wird - das ist die Werkseinstellung per Definition, nicht per Abschrift.
  //
  // Die Rueckmeldung bleibt unuebersetzt wie alle presetSay()-Meldungen (variable Zahl):
  // "was hier fehlt, bleibt deutsch stehen", siehe die Begruendung ueber I18N_EN.
  function restoreFactoryDefaults() {
    let n = 0;
    for (const el of presetControls()) {
      const val = el.type === 'checkbox' ? el.defaultChecked : el.defaultValue;
      if (presetSet(el.id, val)) n++;
    }
    presetSay('Werkseinstellung: ' + n + ' Regler zur\u00fcckgesetzt.');
    $('preset-json').value = JSON.stringify(presetRead());
  }
  if ($('gar-restore-defaults')) {
    $('gar-restore-defaults').addEventListener('click', restoreFactoryDefaults);
  }

  // Die Knoepfe werden aus PRESETS GEBAUT statt einzeln gebunden. Vorher standen drei
  // Zeilen im Markup und drei im Skript, und ein vierter Eintrag haette an beiden Stellen
  // nachgetragen werden muessen - genau die Art Doppelpflege, die man beim fuenften
  // vergisst.
  function renderPresetButtons(host, klein) {
    if (!host) return;
    host.innerHTML = '';
    // klein = die Leiste in der Garage: dort sind seit der Reduzierung nur die drei
    // Fahren-Abstimmungen zu sehen (BESTELLT: "blende sie in der garagenwahl aus"). Das
    // Optionen-Menue zeigt alle, aber in PRESETS_REIHENFOLGE - die drei gebraeuchlichen
    // zuerst, der Rest darunter.
    const keys = (klein ? PRESETS_FAHREN : PRESETS_REIHENFOLGE).filter((k) => PRESETS[k]);
    for (const key of keys) {
      const p = PRESETS[key];
      const b = document.createElement('button');
      b.type = 'button';
      b.id = klein ? '' : 'preset-' + key;
      b.textContent = p.label;
      if (p.wip) b.insertAdjacentHTML('beforeend', ' <span class="wip-tag">WIP</span>');
      b.title = p.kurz + ' \u2013 ' + p.text;
      b.addEventListener('click', () => applyPreset(key));
      host.appendChild(b);
    }
  }
  renderPresetButtons($('preset-buttons'), false);

  // Fuer den Fahrmodus-Knopf im Cockpit. Ueber das Fenster, weil 50-drive.js VOR dieser
  // Datei gebaut wird und applyPreset dort zur Deklarationszeit noch nicht existiert - zur
  // Laufzeit schon. Genau dieser Unterschied hat in dieser Datei fuenf Ladeabbrueche
  // gekostet, deshalb steht er als Kommentar an beiden Enden.
  window.__applyPreset = applyPreset;
  window.__presetKeys = () => Object.keys(PRESETS);
  window.__presetKeysFahren = () => PRESETS_FAHREN.filter((k) => PRESETS[k]);
  // Fuer den Cockpit-Knopf: er soll ab der EINGESTELLTEN Variante weiterschalten und nicht
  // immer bei der ersten anfangen. Ein Knopf, der aus "GT3" ein "Arcade" macht, wirkt wie
  // ein Ruecksprung. Als Funktion und nicht als Wert, weil sich die Antwort mit jedem
  // Reglerzug aendert.
  window.__presetActive = () => presetAktiv();
  // Die Sollwerte, fuer die Rasterpruefung im Selbsttest. Als Kopie hinausgegeben, damit
  // ein Test die Tabelle nicht versehentlich veraendert.
  window.__presetValues = (k) => (PRESETS[k] ? Object.assign({}, PRESETS[k].v) : null);
  // Die drei Texte je Voreinstellung, fuer die Sprachpruefung. Sie kann nicht ueber das
  // Dokument gehen: die Legende zeigt nur die EINGESTELLTE Variante, vier von fuenf Texten
  // stehen beim Pruefen also gar nicht da.
  window.__presetTexts = (k) => (PRESETS[k]
    ? { label: PRESETS[k].label, kurz: PRESETS[k].kurz, text: PRESETS[k].text } : null);
  window.__presetLabel = (k) => (PRESETS[k] || {}).label || k;
  window.__pacejkaEigen = () => Object.assign({}, PACEJKA_EIGEN);

  // ---- FAHRGEFUEHL JE SPIELER (v1.2.4) -----------------------------------------------------
  // BESTELLT: "Ich moechte fuer verschiedene Spieler verschiedene Schwierigkeitsstufen zulassen (z. B. Spieler 1
  // Pacejka, Spieler 2 Arcade). Aktuell schaltet ein Knopf auch den anderen um." Die Regler unter Optionen gelten
  // fuer Spieler 1; Spieler 2 und 3 uebernahmen sie (physEngine2Abgleichen). Jetzt kann jeder Zusatzspieler ein
  // EIGENES Preset haben. Seine Abstimmung entsteht, indem das Preset kurz auf die Regler gelegt, die entstandene
  // Konfiguration abgeschrieben und Spieler 1s Stand sofort zurueckgelegt wird (presetSchnappschuss) - so rechnet
  // jedes Preset durch dieselben Handler wie sonst, ohne eine zweite Umrechnung von Regler auf Physikwert.
  const SPIELER_PRESET_STORE = 'omegasim-preset-spieler-';
  const presetSchnappCache = {};
  let presetSchnappLaeuft = false;
  function presetSchnappschuss(key) {
    if (presetSchnappCache[key]) return presetSchnappCache[key];
    const p = PRESETS[key];
    if (!p || presetSchnappLaeuft) return null;
    const vorher = presetRead();
    const merkZuletzt = presetZuletzt;
    presetSchnappLaeuft = true;
    try {
      for (const [id, val] of Object.entries(p.v)) presetSet(id, val);
      setzeBrakeStealLast();
      setzeGran();
      const snap = { config: JSON.parse(JSON.stringify(physEngine.config)),
                     modus: $('phys-mode') ? $('phys-mode').value : 'physik' };
      presetSchnappCache[key] = snap;
      return snap;
    } finally {
      for (const [id, val] of Object.entries(vorher)) presetSet(id, val);
      setzeBrakeStealLast();
      setzeGran();
      presetZuletzt = merkZuletzt;
      presetSchnappLaeuft = false;
    }
  }
  function spielerPreset(nr) {
    try { const k = localStorage.getItem(SPIELER_PRESET_STORE + nr); return k && PRESETS[k] ? k : null; }
    catch (e) { return null; }
  }
  function spielerPresetSetzen(nr, key) {
    try {
      if (key && PRESETS[key]) localStorage.setItem(SPIELER_PRESET_STORE + nr, key);
      else localStorage.removeItem(SPIELER_PRESET_STORE + nr);
    } catch (e) { /* privat */ }
    if (typeof physEngine2Abgleichen === 'function') physEngine2Abgleichen();
  }
  window.__presetSchnappschuss = presetSchnappschuss;
  window.__presetSchnappLaeuft = () => presetSchnappLaeuft;
  window.__presetSchnappLeeren = () => { for (const k of Object.keys(presetSchnappCache)) delete presetSchnappCache[k]; };
  window.__spielerPreset = spielerPreset;
  window.__spielerPresetSetzen = spielerPresetSetzen;

  // Der Erklaertext der EINGESTELLTEN Variante, aus demselben Objekt. Bis v0.5 standen alle
  // fuenf untereinander; das war eine Wand aus Text, in der man den eigenen Zustand nicht
  // fand.
  //
  // Der Punkt, an dem es interessant wird, ist nicht das Reduzieren, sondern der Fall
  // danach: wer nach einem Klick EINEN Regler verstellt, hat keine Variante mehr. Stuende
  // dann weiter der Text der letzten, waere er ab diesem Moment falsch - und unsichtbar
  // falsch, denn die Anzeige behauptet "GT3", das Auto faehrt etwas anderes.
  //
  // Deshalb wird nicht GEMERKT, was geklickt wurde, sondern GEMESSEN, was eingestellt ist.
  // Ein gemerkter Zustand kann auseinanderlaufen, ein gemessener nicht.
  function presetGleich(a, b) {
    // Toleranz statt ===: presetRead() wandelt nur range-Elemente in Zahlen, und eine
    // Schrittweite von 0.05 trifft 0.85 nicht zwangslaeufig exakt. 1e-6 ist enger als jede
    // Schrittweite und weiter als jeder Gleitkommafehler.
    if (typeof a === 'boolean' || typeof b === 'boolean') return !!a === !!b;
    const za = +a, zb = +b;
    if (isFinite(za) && isFinite(zb)) return Math.abs(za - zb) < 1e-6;
    return String(a) === String(b);
  }

  function presetAktiv() {
    const ist = presetRead();
    // Nicht die ERSTE passende Variante, sondern die SPEZIFISCHSTE. Pro-Pacejka ist Pro
    // plus der Steuerungsmodus "pacejka", und seit Pro den Modus ausdruecklich auf "physik"
    // setzt, schliessen sich die beiden aus: wer Pro-Pacejka eingestellt hat, erfuellt den
    // Pro-Satz nicht mehr (der Modus weicht ab). Der erste Treffer waere sonst trotzdem
    // "Pro", wenn beide passen wuerden; bei gleicher Erfuellung gewinnt die mit der
    // groesseren Tabelle (die spezifischere).
    let bester = null, besteN = -1;
    for (const [key, p] of Object.entries(PRESETS)) {
      let passt = true, n = 0;
      for (const [id, soll] of Object.entries(p.v)) {
        // Ein Schluessel, dessen Element es nicht (mehr) gibt, darf die Variante nicht
        // stillschweigend passend machen: dann waere jede Voreinstellung "aktiv", sobald
        // genug Regler fehlen.
        if (!(id in ist) || !presetGleich(ist[id], soll)) { passt = false; break; }
        n++;
      }
      if (passt && (n > besteN || (n === besteN && key === presetZuletzt))) { bester = key; besteN = n; }
    }
    return bester;
  }

  function renderPresetLegende() {
    const key = presetAktiv();
    // Der Fahrmodus-Knopf im Cockpit zeigt dieselbe Auskunft und wird deshalb HIER
    // mitgeschrieben, aus derselben Rechnung. Er stand vorher fest auf "GT3" und log damit
    // beim Laden: die Markup-Vorgaben entsprechen keiner Variante, GT3 am naechsten mit
    // 6 von 13 abweichenden Reglern. Zwei Anzeigen derselben Sache, und eine davon falsch.
    const knopf = $('race-act-mode-txt');
    if (knopf) knopf.textContent = key ? PRESETS[key].label : 'Eigen';
    const host = $('preset-legend');
    if (!host) return;
    if (!key) {
      host.innerHTML = '<div class="preset-leg"><b>Eigene Abstimmung</b> <span class="muted">'
        + 'kein fertiger Satz</span><small>Mindestens ein Regler weicht von allen sechs '
        + 'Voreinstellungen ab. Ein Klick oben setzt wieder einen ganzen Satz.</small></div>';
      return;
    }
    const p = PRESETS[key];
    host.innerHTML = '<div class="preset-leg"><b>' + p.label + '</b> <span class="muted">'
      + p.kurz + '</span><small>' + p.text + '</small></div>';
  }

  $('preset-export').addEventListener('click', () => {
    $('preset-json').value = JSON.stringify(presetRead());
    presetSay(presetControls().length + ' Regler hineingeschrieben, jetzt kopieren.');
  });

  // ---- DIE PRUEFUNG EINGEHENDER REGLERWERTE, FUER ALLE AUFRUFER ------------------
  //
  // Herausgezogen, weil die Sicherung in 98b-sicherung.js dieselbe Pruefung braucht. Sie
  // NACHZUBAUEN waere der schlechtere Weg: dann gibt es zwei Vorstellungen davon, was ein
  // brauchbarer Wert ist, und die eine erfaehrt nicht, wenn die andere sich aendert.
  //
  // GEPRUEFT UND NICHT GEGLAUBT: die Werte kommen aus einer Datei oder aus der
  // Zwischenablage, und ein Wert ausserhalb des Reglerbereichs setzt den Regler still auf
  // seine Grenze - was sich wie "hat geklappt" liest, obwohl es das nicht hat.
  //
  // Unbekannte Kennungen sind KEIN Fehler, sondern eine Meldung: phys-trailbrake gab es bis
  // v0.3. Es wird bewusst NICHT auf setting-brakebias umgerechnet - ein Bonus auf die
  // Lenkgrenze und ein Anteil der Bremskraft sind verschiedene Groessen, und eine erfundene
  // Umrechnung waere schlimmer als ein ehrliches "uebergangen".
  function presetPruefen(cfg) {
    const bad = [], unknown = [];
    for (const [id, val] of Object.entries(cfg)) {
      const el = document.getElementById(id);
      if (!el) { unknown.push(id); continue; }
      if (el.type === 'checkbox') continue;
      if (el.tagName === 'SELECT') {
        const w = id === 'phys-mode' && typeof physModusNormal === 'function' ? physModusNormal(val) : val;
        if (![].some.call(el.options, o => o.value === w)) bad.push(id + '=' + val);
      } else if (el.type === 'range' || el.type === 'number') {
        const v = +val;
        if (!isFinite(v) || v < +el.min || v > +el.max) bad.push(id + '=' + val);
      } else {
        if (typeof val !== 'string') bad.push(id + '=' + val);
      }
    }
    return { bad, unknown };
  }

  $('preset-import').addEventListener('click', () => {
    const raw = $('preset-json').value.trim();
    if (!raw) { presetSay('Da steht nichts.'); return; }
    let cfg;
    try { cfg = JSON.parse(raw); } catch (e) { presetSay('Das ist kein JSON.'); return; }
    if (!cfg || typeof cfg !== 'object') { presetSay('Das ist keine Abstimmung.'); return; }
    const { bad, unknown } = presetPruefen(cfg);
    if (bad.length) { presetSay('Unbrauchbare Werte: ' + bad.join(', ')); return; }
    let n = 0;
    for (const [id, val] of Object.entries(cfg)) if (presetSet(id, val)) n++;
    presetSay(n + ' Regler gesetzt'
              + (unknown.length ? ', ' + unknown.length + ' unbekannt \u00fcbergangen' : ''));
  });

  $('preset-json').value = JSON.stringify(presetRead());
  renderPresetLegende();
  // Einmal beim Laden, aus der LETZTEN Quelldatei: hier sind alle let initialisiert.
  // In 50-drive.js gerufen war es die temporale Todeszone - currentTrackTiles steht in
  // 60-track.js, und typeof schuetzt dort nicht (bei einem let wirft schon typeof).
  if (window.__dirtyAirVerfuegbar) window.__dirtyAirVerfuegbar();

  // ---- Eigene Abstimmungen auf diesem Geraet ------------------------------------------
  // Strecken und Motoren haben ihre eigene Ablage schon (carrera-hybrid-tracks,
  // chc.motorwerkstatt.v1); die Abstimmung war das einzige, was nur ueber den Textkasten
  // ging - also kopieren, irgendwo hinlegen, wiederfinden.
  const PRESET_STORE = 'chc.presets.v1';

  function presetStoreRead() {
    try { return JSON.parse(localStorage.getItem(PRESET_STORE) || '{}') || {}; }
    catch { return {}; }
  }
  function presetStoreWrite(o) {
    try { localStorage.setItem(PRESET_STORE, JSON.stringify(o)); }
    catch (e) { presetSay('Konnte nicht ablegen: ' + e.message); }
  }
  // MEHRERE BEDIENSTELLEN, EIN SPEICHER: BESTELLT: "auch in garage erlauben,
  // standardeinstellungen zu machen" - die Ablage gibt es seit v0.7.x nur in den
  // Optionen. presetStoreList() fuellt jetzt ALLE registrierten Auswahllisten
  // (PRESET_STORE_SELECTS), und wirePresetStore() haengt dieselben drei Handlungen
  // (ablegen/laden/loeschen) an ein beliebiges Set von Bedienelementen - beide Stellen
  // lesen/schreiben denselben Schluessel PRESET_STORE, eine hier abgelegte Abstimmung
  // erscheint also sofort auch drueben.
  const PRESET_STORE_SELECTS = [];

  function presetStoreList() {
    const namen = Object.keys(presetStoreRead()).sort();
    const optionsHtml = '<option value="">\u2013 abgelegt \u2013</option>'
      + namen.map(n => '<option>' + n.replace(/</g, '&lt;') + '</option>').join('');
    for (const selId of PRESET_STORE_SELECTS) {
      const sel = $(selId);
      if (sel) sel.innerHTML = optionsHtml;
    }
  }

  function wirePresetStore(nameId, saveId, listId, loadId, delId) {
    if (!$(saveId)) return;
    PRESET_STORE_SELECTS.push(listId);

    $(saveId).addEventListener('click', () => {
      const name = $(nameId).value.trim();
      if (!name) { presetSay('Erst einen Namen eingeben.'); return; }
      const o = presetStoreRead();
      const neu = !(name in o);
      o[name] = presetRead();
      presetStoreWrite(o);
      presetStoreList();
      $(listId).value = name;
      presetSay('"' + name + '" ' + (neu ? 'abgelegt' : 'überschrieben')
                + ', ' + Object.keys(o[name]).length + ' Regler.');
    });

    $(loadId).addEventListener('click', () => {
      const name = $(listId).value;
      if (!name) { presetSay('Nichts ausgewählt.'); return; }
      const cfg = presetStoreRead()[name];
      if (!cfg) { presetSay('"' + name + '" ist nicht mehr da.'); return; }
      // Ueber den Textkasten und den vorhandenen Uebernehmen-Knopf: dessen Pruefung faengt
      // Werte ab, die es in dieser Fassung nicht mehr gibt oder die ausserhalb eines
      // Reglerbereichs liegen. Ein Speicherstand aus einer aelteren Fassung ist genau der
      // Fall, fuer den die Pruefung gebaut wurde - sie hier zu umgehen waere absurd.
      $('preset-json').value = JSON.stringify(cfg);
      $('preset-import').click();
      $(nameId).value = name;
    });

    $(delId).addEventListener('click', () => {
      const name = $(listId).value;
      if (!name) { presetSay('Nichts ausgewählt.'); return; }
      const o = presetStoreRead();
      delete o[name];
      presetStoreWrite(o);
      presetStoreList();
      presetSay('"' + name + '" gelöscht.');
    });
  }

  wirePresetStore('preset-store-name', 'preset-store-save', 'preset-store-list',
                   'preset-store-load', 'preset-store-del');
  wirePresetStore('gar-preset-store-name', 'gar-preset-store-save', 'gar-preset-store-list',
                   'gar-preset-store-load', 'gar-preset-store-del');
  presetStoreList();

  // ---- Die Knopfleiste in der Garage --------------------------------------------------
  // Sie ruft applyPreset(), also DIESELBE Funktion wie in den Optionen. presetSet() feuert
  // 'input' und 'change' mit bubbles, damit ziehen die Regler drueben von selbst nach -
  // es gibt keinen zweiten Zustand, der auseinanderlaufen koennte.
  renderPresetButtons($('gar-preset-buttons'), true);

  // Sichtbar nur, wenn ein Auto gesteuert wird. renderGarage() ruft das mit; ausserdem
  // einmal beim Laden, damit die Leiste nicht sichtbar startet.
  // v1.1.11 BESTELLT: "im Garagenmenue sind jetzt 3 scrollbare Fenster. Das untere soll weg." Die
  // Abstimmung steht seit v0.10.5 rechts beim gesteuerten Auto (garageAufZeile); die Leiste darunter
  // bleibt im Dokument (die Optionen ziehen ueber sie mit), wird aber nicht mehr gezeigt.
  function updateGaragePresetRow() {
    const host = $('gar-preset');
    if (host) host.style.display = 'none';
  }
  window.__updateGaragePresetRow = updateGaragePresetRow;
  updateGaragePresetRow();


  // EIN Zuhoerer am Tab statt einer je Regler: presetControls() findet 45 Elemente, und
  // 45 Zuhoerer waeren 45 Stellen, an denen einer fehlen kann. Ueber die Blasenphase ist
  // auch ein Regler abgedeckt, der erst nach dem Laden dazukommt - und applyPreset()
  // feuert dieselben Ereignisse, also braucht es dort keinen zweiten Aufruf.
  if ($('tab-options')) {
    for (const ev of ['input', 'change']) {
      $('tab-options').addEventListener(ev, (e) => {
        if (e.target && e.target.closest && e.target.closest('.opt-row')) {
          renderPresetLegende();
        }
      });
    }
  }
