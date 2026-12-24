  // =========================================================================
  // DER MOTORENKATALOG: EIN DATENBLATT JE MOTOR (v2.0.12)
  // =========================================================================
  // BESTELLT (23.12.2026): "baue die motorsound engine auch so, dass ich einfach neue sounds hinzufügen kann wenn neue autos
  // dazukommen".
  //
  // SO KOMMT EIN NEUER MOTOR DAZU: eine Zeile in MOTOR_SYNTH, sonst nichts. Beispiel:
  //
  //     meinauto: { name: 'Musterwagen GT (3,8 l V8)', bau: 'V8', liter: 3.8, leerlauf: 1000, begrenzer: 7500, autos: ['meinauto_id'] },
  //
  // Vier Angaben genuegen (bau, liter, leerlauf, begrenzer), alles Weitere wird daraus abgeleitet. Der Motor erscheint von selbst
  // in jeder Motorauswahl (mit `name`), und jedes virtuelle Auto unter `autos` faehrt mit ihm. Dieselben Angaben lassen sich in der
  // App ausprobieren: Optionen > Ton > Motorwerkstatt > "Motor aus Datenblatt", dort gibt es die fertige Zeile zum Kopieren.
  // Der Selbsttest "Motorenkatalog" prueft jedes Datenblatt und meldet, wenn zwei Motoren verwechselbar klingen.
  //
  //   bau         R3 R4 R4-421 R5 R6 V4 B4 B4-gleich V6 V6-90 B6 V8 (Cross-Plane) V8-X V8-flach V10 V12   (MOTOR_BAUARTEN, 80f)
  //   liter       Hubraum. Mehr Hubraum je Zylinder = tiefer und wuchtiger
  //   leerlauf / begrenzer   Drehzahlband; Anzeige und Klang laufen genau darin
  //   -- freiwillig --
  //   lader       Ladedruck in bar (0 = Sauger). Daempft und verdichtet den Klang; kompressor: true laesst die Pulse stehen
  //   auspuff     offen renn kurz sport kernig serie dumpf topf   (MOTOR_AUSPUFF, 80f). Vorgabe: sport
  //   rohr        Endrohrlaenge in m          groesse   Topf groesser (1.2) oder kleiner (0.85) = tiefer oder heller
  //   nocken      zahm strasse sport renn     kruemmer  Laenge der Kruemmerrohre in m     ungleich   wie verschieden lang sie sind (0 bis 0.6)
  //   bohrung, hub (mm), verdichtung          knallen   Schubknallen 0 bis 1              ansaugen   hoerbare Trichter 0 bis 1
  //   mechanik    Ventiltrieb 0 bis 1         unrund    Streuung im Leerlauf 0 bis 1      rau        Stroemungsrauschen (1 = normal, bis 10)
  //   farbe       DIE STIMME, sie macht den groessten Unterschied: neutral dunkel rund hohl nasal blechern heiser scharf voll
  //               (MOTOR_STIMMEN, 80f) oder zwoelf eigene dB-Werte bei 50 80 125 200 315 500 800 1250 2000 3150 5000 8000 Hz.
  //               Ohne Angabe sucht der Name des Motors eine aus, immer dieselbe.
  //   hoehen, bass, laut   Feinabgleich in dB
  //   anstieg     wieviel dB er von unten bis zum Begrenzer lauter wird      schub, leer   wieviel dB leiser er im Schub und im Leerlauf ist
  //   bankweg     um wieviel ms das zweite Endrohr spaeter ankommt (0 bis 6): mehr Blubbern, vor allem bei V8
  //   fern        wieviel jedes Rohr aufs andere Ohr kommt (0 bis 1)         bank2         Lautstaerke des zweiten Rohrs
  //   sammel      Laengen der Sammelrohre in m, z. B. [0.3, 0.7]             saugrohr      Laenge der Ansaugrohre in m
  //
  // Hubraum, Bohrung, Hub, Bauart und Drehzahlen sind die des Vorbilds, soweit bekannt. Auspuff und Feinabgleich sind gewaehlt.
  const MOTOR_SYNTH = {
    // GT3 und GT-Rennmotoren
    p992gt3r:  { bau: 'B6', liter: 4.2, bohrung: 102, hub: 85.5, leerlauf: 1200, begrenzer: 8800, auspuff: 'offen', knallen: 0.55, ansaugen: 0.5, kruemmer: 0.52, rohr: 0.8, ungleich: 0.3, bankweg: 0.9, rau: 3.7, schub: 8, anstieg: 8, leer: 16, farbe: [-9, -9, -9, -9, -8.5, -1.5, 6.5, -3.5, -9, -3, -6, -18] },
    m4gt3:     { bau: 'R6', liter: 3.0, bohrung: 84, hub: 90, leerlauf: 1300, begrenzer: 7200, lader: 1.1, auspuff: 'renn', knallen: 0.61, rohr: 1.6, groesse: 1.08, ungleich: 0.3, sammel: [0.32, 0.72], rau: 10, schub: 11, anstieg: 5, farbe: [-9, -9, -3, 6.5, 6, -8.5, -9.5, -6.5, -16, -18, -18, -18], autos: ['bmwm4gt3'] },
    mustang:   { bau: 'V8', liter: 5.4, bohrung: 94, hub: 97.4, leerlauf: 1200, begrenzer: 7000, auspuff: 'kernig', knallen: 0.57, rohr: 1.5, enden: 2, farbe: 'voll' },
    mustang2v: { bau: 'V8', liter: 5.4, bohrung: 94, hub: 97.4, leerlauf: 1200, begrenzer: 8340, auspuff: 'kurz', knallen: 0.55, ansaugen: 0.35, rohr: 0.9, groesse: 1.12, ungleich: 0.175, bankweg: 1.2, rau: 10, schub: 9, anstieg: 5, leer: 14, farbe: [9, 9, 9, 2.5, -11, 3.5, -4, -9.5, -9.5, -10, -13, -18] },
    c6r:       { bau: 'V8', liter: 7.0, bohrung: 104.8, hub: 101.6, leerlauf: 1100, begrenzer: 7200, auspuff: 'kurz', knallen: 0.57, mechanik: 0.2, rohr: 0.7, groesse: 1.25, farbe: 'heiser', autos: ['corvettec6r'] },
    c5r:       { bau: 'V8', liter: 7.0, bohrung: 104.8, hub: 101.6, leerlauf: 1050, begrenzer: 6800, auspuff: 'offen', knallen: 0.59, mechanik: 0.2, rohr: 1.7, groesse: 1.15, ungleich: 0.3, bankweg: 2.4, rau: 3.3, schub: 6, anstieg: 4, leer: 13, farbe: [-0.5, 0, 1.5, -3.5, 2.5, 1.5, -0.5, -9, -10.5, -10.5, -10.5, -10.5] },
    z06gt3r:   { bau: 'V8-flach', liter: 5.5, bohrung: 104.3, hub: 80, leerlauf: 1300, begrenzer: 8600, auspuff: 'renn', knallen: 0.67, ansaugen: 0.3, rohr: 1.2, farbe: 'scharf' },
    amggt3:    { bau: 'V8', folge: 'ABAABABB', liter: 6.2, bohrung: 102.2, hub: 94.6, leerlauf: 1200, begrenzer: 7700, auspuff: 'renn', knallen: 0.6, rohr: 1.1, groesse: 1.15, farbe: 'rund' },
    amg_gt3:   { bau: 'V8', folge: 'ABAABABB', liter: 6.2, bohrung: 102.2, hub: 94.6, leerlauf: 1200, begrenzer: 7600, auspuff: 'offen', knallen: 0.55, ansaugen: 0.2, rohr: 1.4, groesse: 1.05, ungleich: 0.282, bankweg: 2, rau: 2.8, schub: 9, anstieg: 4, leer: 13, farbe: [9, 9, 1, -4, -9.5, 2, -3.5, -9.5, -14, -18, -18, -18] },
    amg_gt3_dunkel: { bau: 'V8', folge: 'ABAABABB', liter: 6.2, bohrung: 102.2, hub: 94.6, leerlauf: 1200, begrenzer: 7600, auspuff: 'dumpf', knallen: 0.75, rohr: 1.9, groesse: 1.2, bass: 2, ungleich: 0.13, bankweg: 2.8, rau: 1.7, schub: 6, anstieg: 3, leer: 13, farbe: [9, 9, 3, -6, -10.5, -10, -10.5, -10.5, -10.5, -10.5, -10.5, -10.5] },
    f296gt3:   { bau: 'V6', liter: 3.0, bohrung: 88, hub: 82, leerlauf: 1400, begrenzer: 8000, lader: 1.3, auspuff: 'offen', knallen: 0.63, rohr: 0.6, groesse: 0.9, ungleich: 0.004, rau: 0.4, schub: 13, anstieg: 6, leer: 19, farbe: [-9, -9, -9, -9, -5, 6.5, 3.5, -6, -12, -18, -18, -18], fern: 0.85, autos: ['ferrari296gt3'] },
    huracan:   { bau: 'V10', liter: 5.2, bohrung: 84.5, hub: 92.8, leerlauf: 1400, begrenzer: 8700, auspuff: 'offen', knallen: 0.59, ansaugen: 0.4, rohr: 0.7, groesse: 0.92, farbe: 'blechern' },
    huracan_gt3_evo: { bau: 'V10', liter: 5.2, bohrung: 84.5, hub: 92.8, leerlauf: 1400, begrenzer: 8600, auspuff: 'renn', knallen: 0.45, ansaugen: 0.6, rohr: 1.0, groesse: 1.05, farbe: 'scharf' },
    vantagegt3: { bau: 'V8-X', folge: 'ABAABABB', liter: 4.0, bohrung: 83, hub: 92, leerlauf: 1200, begrenzer: 7200, lader: 1.2, auspuff: 'kernig', knallen: 0.65, rohr: 1.4, farbe: 'hohl' },
    f1_2026:   { bau: 'V6', liter: 1.6, bohrung: 80, hub: 53, leerlauf: 4200, begrenzer: 12500, lader: 2.6, auspuff: 'offen', knallen: 0.37, enden: 1, vereint: true, rohr: 0.9, groesse: 0.85, rau: 1.2, ungleich: 0.004, sammel: [0.3, 0.55], schub: 14, anstieg: 4, leer: 12, farbe: [-9, -9, -9, -9, -8.5, -0.5, 5.5, -5.5, -10.5, -18, -18, -18], autos: ['formel26', 'ferrarisf26'] },
    rs5dtm:    { bau: 'R4', liter: 2.0, bohrung: 87.5, hub: 83, leerlauf: 1600, begrenzer: 9500, lader: 2.5, auspuff: 'renn', knallen: 0.75, rohr: 1.0, rau: 5, ungleich: 0.119, schub: 10, anstieg: 5, farbe: [-9, -9, -9, -3, 9, -15, -14, 5.5, -9, -18, -17.5, -18] },
    impalanascar: { bau: 'V8-X', liter: 5.86, bohrung: 106.3, hub: 82.5, leerlauf: 1000, begrenzer: 9800, auspuff: 'offen', knallen: 0.63, nocken: 'renn', ansaugen: 0.3, mechanik: 0.2, rohr: 1.8, groesse: 1.0, unrund: 0.6, farbe: 'voll' },
    // Historische Rennwagen
    gt40:      { bau: 'V8', folge: 'ABABABAB', liter: 4.7, bohrung: 101.6, hub: 72.9, leerlauf: 900, begrenzer: 6500, auspuff: 'offen', knallen: 0.54, ansaugen: 0.4, mechanik: 0.4, rohr: 0.9, kruemmer: 0.95, ungleich: 0.006, unrund: 0.7, groesse: 1.1, bankweg: 0.3, rau: 4.1, schub: 6, anstieg: 7, leer: 14, farbe: [-6, -6, -6, 4.5, -10.5, 9, 2, -1, -1.5, -3, 0.5, -10.5] },   // ueber Kreuz gefuehrte Kruemmer
    lolat70:   { bau: 'V8', folge: 'ABBABAAB', liter: 5.0, bohrung: 101.6, hub: 76.2, leerlauf: 1000, begrenzer: 7000, auspuff: 'kurz', knallen: 0.59, ansaugen: 0.5, mechanik: 0.4, rohr: 0.6, unrund: 0.7, farbe: 'nasal', autos: ['lolat70'] },
    porsche917k: { name: 'Porsche 917K (4,5 l B12)', bau: 'V12', liter: 4.5, bohrung: 85, hub: 66, leerlauf: 1800, begrenzer: 8600, auspuff: 'offen', knallen: 0.65, ansaugen: 0.55, mechanik: 0.9, rohr: 0.55, groesse: 0.86, unrund: 0.55, rau: 3.8, farbe: 'heiser', autos: ['porsche917k'] },
    ferrari512bb: { name: 'Ferrari 512 BB LM (4,9 l B12)', bau: 'V12', liter: 4.94, bohrung: 82, hub: 78, leerlauf: 1400, begrenzer: 7400, auspuff: 'renn', knallen: 0.58, ansaugen: 0.5, mechanik: 0.45, rohr: 1.35, groesse: 1.04, unrund: 0.45, rau: 2.2, farbe: 'voll', autos: ['ferrari512bb'] },
    f330p4:    { bau: 'V12', liter: 4.0, bohrung: 77, hub: 71, leerlauf: 1400, begrenzer: 8200, auspuff: 'offen', knallen: 0.6, ansaugen: 0.6, mechanik: 0.3, rohr: 0.9, groesse: 0.88, farbe: 'scharf' },
    mc12:      { bau: 'V12', liter: 6.0, bohrung: 92, hub: 75.2, leerlauf: 1300, begrenzer: 7800, auspuff: 'renn', knallen: 0.56, ansaugen: 0.3, rohr: 1.2, groesse: 1.02, farbe: 'nasal' },
    listerstorm: { bau: 'V12', liter: 7.0, bohrung: 94, hub: 84, leerlauf: 1100, begrenzer: 8000, auspuff: 'kurz', knallen: 0.6, rohr: 1.3, groesse: 1.2, ungleich: 0.054, bankweg: 1.2, rau: 0.7, schub: 9, anstieg: 6, farbe: [9, 9, 9, 0.5, -7.5, -10.5, -10.5, -10.5, -10.5, -10.5, -10.5, -10.5] },
    p935k4:    { bau: 'B6', liter: 3.2, bohrung: 95, hub: 74.4, leerlauf: 1200, begrenzer: 8500, lader: 1.6, auspuff: 'kurz', knallen: 0.51, enden: 1, vereint: true, rohr: 0.7, groesse: 1.1, mechanik: 0.3, rau: 1.4, farbe: 'heiser' },
    capri_zakspeed: { bau: 'R4', liter: 1.7, bohrung: 86, hub: 73, leerlauf: 1800, begrenzer: 9500, lader: 1.6, auspuff: 'kurz', knallen: 0.48, rohr: 1.1, groesse: 0.95, mechanik: 0.2, rau: 7, ungleich: 0.3, schub: 9, anstieg: 5, farbe: [-6, 2, 9, 1, 1, -9.5, 6.5, -2, -7, -10.5, -10.5, -10.5] },
    // Strassenwagen
    countach:  { bau: 'V12', liter: 5.0, bohrung: 85.5, hub: 73, leerlauf: 900, begrenzer: 7500, auspuff: 'sport', knallen: 0.54, ansaugen: 0.7, mechanik: 0.4, rohr: 1.3, unrund: 0.6, farbe: 'hohl' },
    demon:     { bau: 'V8-X', folge: 'ABBABAAB', liter: 6.2, bohrung: 103.9, hub: 90.9, leerlauf: 750, begrenzer: 6500, lader: 1.0, kompressor: true, auspuff: 'kernig', knallen: 0.48, rohr: 3.2, groesse: 1.15, bass: 1, farbe: 'voll' },
    mustang68: { bau: 'V8', folge: 'ABAABABB', liter: 6.4, bohrung: 102.9, hub: 96, leerlauf: 700, begrenzer: 6000, auspuff: 'dumpf', knallen: 0.47, rohr: 3.0, ungleich: 0.18, unrund: 0.75, mechanik: 0.3, groesse: 1.05, farbe: 'rund' },
    blazer90:  { bau: 'V8', folge: 'ABBABAAB', liter: 5.7, bohrung: 101.6, hub: 88.4, leerlauf: 650, begrenzer: 5000, auspuff: 'serie', knallen: 0.39, enden: 1, vereint: true, rohr: 3.6, ungleich: 0.2, unrund: 0.6, mechanik: 0.3, groesse: 1.2, farbe: 'dunkel' },
    fordtudor37: { bau: 'V8', liter: 3.6, bohrung: 77.8, hub: 95.3, verdichtung: 6.3, leerlauf: 550, begrenzer: 3800, auspuff: 'serie', knallen: 0.3, enden: 1, vereint: true, rohr: 3.0, ungleich: 0.25, unrund: 0.9, mechanik: 0.7, farbe: 'nasal' },
    impreza99: { bau: 'B4', liter: 2.0, bohrung: 92, hub: 75, leerlauf: 850, begrenzer: 7500, lader: 1.0, auspuff: 'sport', knallen: 0.63, rohr: 2.6, groesse: 1.12, farbe: 'rund' },
    kaefer1300: { bau: 'B4-gleich', liter: 1.3, bohrung: 77, hub: 69, verdichtung: 7.3, leerlauf: 850, begrenzer: 4200, auspuff: 'topf', knallen: 0.25, rohr: 0.6, unrund: 0.8, mechanik: 1.0, ungleich: 0.14, farbe: 'blechern' },
    fusca1500: { bau: 'B4-gleich', liter: 1.5, bohrung: 83, hub: 69, leerlauf: 850, begrenzer: 7500, auspuff: 'topf', knallen: 0.12, rohr: 0.9, unrund: 0.7, mechanik: 0.5, ansaugen: 0.4, groesse: 1.15, ungleich: 0.033, rau: 3.6, schub: 7, leer: 12, anstieg: 5, farbe: [-6, -6, -6, -6, -7, 4, 4, -4, 1.5, 4, -9.5, -10.5] },
    boxster986: { bau: 'B6', liter: 2.5, bohrung: 85.5, hub: 72, leerlauf: 850, begrenzer: 6900, auspuff: 'serie', knallen: 0.34, rohr: 1.4, groesse: 0.92, ansaugen: 0.2, enden: 1, vereint: true, rau: 0.3, schub: 12, anstieg: 9, leer: 19, laut: -2, farbe: [8.5, 9, 9, 8.5, -6.5, -7.5, -10.5, -14, -18, -18, -18, -18], ungleich: 0.004 },
    // Die Autos aus Speed Dreams (nur die Namen; auch ihr Klang ist gerechnet)
    sd_v8gt:    { bau: 'V8-flach', liter: 3.4, bohrung: 93, hub: 62.6, leerlauf: 1300, begrenzer: 9000, auspuff: 'offen', knallen: 0.45, rohr: 1.5, groesse: 0.9, ansaugen: 0.2, farbe: 'scharf' },
    sd_v10:     { bau: 'V10', liter: 5.2, bohrung: 84.5, hub: 92.8, leerlauf: 1200, begrenzer: 8500, auspuff: 'sport', knallen: 0.35, ansaugen: 0.3, rohr: 1.3, farbe: 'nasal' },
    sd_v8muscle: { bau: 'V8', liter: 5.0, bohrung: 102.7, hub: 75.7, leerlauf: 1100, begrenzer: 7500, auspuff: 'offen', knallen: 0.7, rohr: 2.3, groesse: 1.22, mechanik: 0.2, ungleich: 0.3, bankweg: 3, rau: 7, schub: 8, anstieg: 4, leer: 14, farbe: [-6, -6, -6, -6, -3.5, 9, -2, -5, -10.5, -10.5, -10.5, -10.5] },
    sd_v8alt:   { bau: 'V8', liter: 4.7, bohrung: 101.6, hub: 72.9, leerlauf: 800, begrenzer: 6500, auspuff: 'sport', knallen: 0.6, rohr: 1.7, ungleich: 0.18, unrund: 0.8, mechanik: 0.5, ansaugen: 0.3, farbe: 'hohl' },
    sd_v12:     { bau: 'V12', liter: 6.0, bohrung: 89, hub: 80, leerlauf: 1000, begrenzer: 8000, auspuff: 'renn', knallen: 0.35, ansaugen: 0.4, rohr: 1.7, groesse: 0.92, farbe: 'blechern' },
    sd_v12weich: { bau: 'V12', liter: 6.0, bohrung: 92, hub: 75.2, leerlauf: 900, begrenzer: 8400, auspuff: 'serie', knallen: 0.25, rohr: 2.4, groesse: 0.92, ansaugen: 0.2, enden: 2, farbe: 'rund' },
    sd_toro:    { bau: 'V12', liter: 6.0, bohrung: 87, hub: 84, leerlauf: 1100, begrenzer: 8000, auspuff: 'kernig', knallen: 0.4, rohr: 1.0, ansaugen: 0.3, farbe: 'heiser' },
    sd_v5r:     { bau: 'V8', liter: 7.0, bohrung: 104.8, hub: 101.6, leerlauf: 1000, begrenzer: 6750, auspuff: 'kernig', knallen: 0.5, rohr: 0.8, groesse: 1.2, mechanik: 0.2, ansaugen: 0.2, farbe: 'dunkel' },
    sd_lynx:    { bau: 'V6', liter: 3.5, bohrung: 94, hub: 84, leerlauf: 1000, begrenzer: 7200, lader: 1.0, auspuff: 'sport', knallen: 0.4, rohr: 1.8, groesse: 1.15, ungleich: 0.088, bankweg: 1.8, rau: 7, schub: 11, anstieg: 5, farbe: [-4, 3.5, -0.5, 9, 9, 0, 1.5, -2, -10.5, -10.5, -10.5, -10.5], autos: ['lynx220'] },
    sd_fmc:     { bau: 'V8', folge: 'ABABABAB', liter: 4.7, bohrung: 101.6, hub: 72.9, leerlauf: 900, begrenzer: 7000, auspuff: 'renn', knallen: 0.45, ansaugen: 0.5, mechanik: 0.5, rohr: 1.0, kruemmer: 0.95, ungleich: 0.16, unrund: 0.8, groesse: 1.15, farbe: 'blechern' },
    sd_boxer:   { bau: 'B6', liter: 3.6, bohrung: 100, hub: 76.4, leerlauf: 1000, begrenzer: 8500, auspuff: 'renn', knallen: 0.4, ansaugen: 0.5, rohr: 1.1, groesse: 1.05, farbe: 'nasal' },
    sd_boxer_dunkel: { bau: 'B6', liter: 3.6, bohrung: 100, hub: 76.4, leerlauf: 1000, begrenzer: 8500, auspuff: 'kernig', knallen: 0.4, rohr: 1.6, groesse: 1.2, hoehen: -3, bass: 1, ungleich: 0.3, bankweg: 1.5, rau: 7, schub: 8, anstieg: 6, farbe: [9, 9, 9, -4.5, 7.5, -10.5, -10.5, -1.5, -7, -10.5, -10.5, -10.5] },
    sd_carson:  { bau: 'B6', liter: 3.6, bohrung: 100, hub: 76.4, leerlauf: 900, begrenzer: 8500, auspuff: 'kurz', knallen: 0.4, ansaugen: 0.4, rohr: 0.5, ungleich: 0.004, groesse: 1.05, rau: 2.3, schub: 9, anstieg: 8, farbe: [-9, -9, -9, -4, -2.5, -7.5, 7.5, -0.5, 1, 3, 3, 9], fern: 0.8 },
    sd_cavallo: { bau: 'V8-flach', liter: 3.6, bohrung: 85, hub: 79, leerlauf: 900, begrenzer: 8500, auspuff: 'sport', knallen: 0.45, ansaugen: 0.4, rohr: 1.2, groesse: 0.9, ungleich: 0.004, rau: 4.4, schub: 10, anstieg: 8, farbe: [-9, -9, -9, -9, 9, -0.5, -8, 4.5, -0.5, -10.5, -10.5, -18], fern: 0.85 },
    sd_nsx:     { bau: 'V6', liter: 3.0, bohrung: 90, hub: 78, leerlauf: 900, begrenzer: 8500, auspuff: 'sport', knallen: 0.35, ansaugen: 0.7, rohr: 1.5, groesse: 0.85, ungleich: 0.004, rau: 1.1, schub: 9, anstieg: 9, farbe: [-9, -9, -9, -9, -7, -5.5, -4, 8, 2.5, -10.5, -10.5, -10.5], fern: 0.8 },
    sd_spirit:  { bau: 'V6', liter: 3.0, bohrung: 87, hub: 84, leerlauf: 900, begrenzer: 8500, auspuff: 'renn', knallen: 0.35, rohr: 1.9, groesse: 1.0, ansaugen: 0.2, enden: 1, vereint: true, ungleich: 0.247, sammel: [0.35, 0.7], rau: 7, schub: 7, farbe: [-6, 5.5, 7.5, 0.5, 6, -4, -3, 7, -10, -10.5, -10.5, -10.5] },
    sd_archer:  { bau: 'V12', liter: 6.0, bohrung: 89, hub: 79.5, leerlauf: 900, begrenzer: 9000, auspuff: 'offen', knallen: 0.35, rohr: 1.6, groesse: 1.12, ansaugen: 0.2, ungleich: 0.015, rau: 6.6, schub: 9, anstieg: 9, farbe: [-6, -6, -6, -2.5, -7.5, 8, 4.5, -8.5, -10.5, -10.5, -7.5, 1] },
    sd_vortex:  { bau: 'V6', liter: 3.2, bohrung: 89.9, hub: 84, leerlauf: 900, begrenzer: 7000, auspuff: 'serie', knallen: 0.4, rohr: 2.6, groesse: 1.05, ansaugen: 0.2, ungleich: 0.004, bankweg: 1, rau: 3.3, schub: 9, anstieg: 6, farbe: [-6, -2.5, -2, 9, -3.5, -6, -6, -7, -7, -9.5, -10.5, -10.5] },
    sd_kongei:  { bau: 'V8', liter: 4.7, bohrung: 90.6, hub: 94.6, leerlauf: 900, begrenzer: 7300, lader: 0.9, kompressor: true, auspuff: 'renn', knallen: 0.5, rohr: 1.4, groesse: 1.1, ungleich: 0.004, bankweg: 0.5, rau: 2, schub: 13, anstieg: 7, farbe: [-9, -9, -9, -9, -8, -5, -0.5, 9, -5, -10.5, -8, 5] },
    // Weitere virtuelle Autos mit eigenem Motor
    mustanggt3_v: { bau: 'V8', liter: 5.4, bohrung: 94, hub: 97.4, leerlauf: 1200, begrenzer: 8000, auspuff: 'offen', knallen: 0.6, ansaugen: 0.25, rohr: 1.2, groesse: 1.12, ungleich: 0.029, bankweg: 1.6, rau: 7, schub: 6, anstieg: 5, leer: 14, farbe: [-1.5, 9, 8, 4, -4, -1.5, -1, -3.5, -6, -9, -9, -10.5], autos: ['mustanggt3'] },
    mc12gt1_v: { bau: 'V12', liter: 6.0, bohrung: 92, hub: 75.2, leerlauf: 1300, begrenzer: 7800, auspuff: 'offen', knallen: 0.56, ansaugen: 0.35, rohr: 1.1, groesse: 0.98, ungleich: 0.004, rau: 0.3, schub: 10, anstieg: 10, farbe: [-9, -9, -9, -6.5, -2, -1, 5, -1.5, 0, 0.5, 4.5, -10.5], fern: 0.85, autos: ['mc12gt1'] },
    // Rallye: Leerlauf und Drehzahlende wie in der Fahrphysik (60d4-rallye.js), die Anzeige zeigt damit genau deren Drehzahl.
    ral_yaris:   { bau: 'R4', liter: 1.6, bohrung: 83.8, hub: 72.5, leerlauf: 1750, begrenzer: 8500, lader: 1.6, auspuff: 'offen', knallen: 0.85, rohr: 2.2, groesse: 0.92, rau: 1.4, farbe: 'neutral', autos: ['rally_yaris'] },       // Umluft-Knallen
    ral_s1:      { bau: 'R5', liter: 2.1, bohrung: 79.3, hub: 85.9, leerlauf: 1600, begrenzer: 8200, lader: 1.9, auspuff: 'kurz', knallen: 0.8, rohr: 1.4, groesse: 1.05, kruemmer: 0.42, ungleich: 0.3, ansaugen: 0.2, farbe: 'neutral', autos: ['rally_quattro'] },   // Reihen-5
    ral_s4:      { bau: 'R4', liter: 1.76, bohrung: 88.5, hub: 71.5, leerlauf: 1600, begrenzer: 8500, lader: 2.0, auspuff: 'kurz', knallen: 0.8, rohr: 0.6, groesse: 0.9, ansaugen: 0.3, rau: 1.5, farbe: 'neutral', autos: ['rally_s4'] },   // Kompressor und Turbo
    ral_rs200:   { bau: 'R4-421', liter: 1.8, bohrung: 86, hub: 77.6, leerlauf: 1600, begrenzer: 8400, lader: 1.8, auspuff: 'renn', knallen: 0.75, rohr: 0.9, farbe: 'neutral', autos: ['rally_rs200'] },
    ral_205:     { bau: 'R4', liter: 1.78, bohrung: 83, hub: 82, leerlauf: 1600, begrenzer: 8300, lader: 1.9, auspuff: 'offen', knallen: 0.8, rohr: 0.8, groesse: 1.05, farbe: 'neutral', autos: ['rally_205t16'] },
    ral_delta:   { bau: 'R4-421', liter: 2.0, bohrung: 84, hub: 90, leerlauf: 1450, begrenzer: 7600, lader: 1.5, auspuff: 'sport', knallen: 0.7, rohr: 2.6, groesse: 1.05, farbe: 'neutral', autos: ['rally_delta'] },
    ral_impreza: { bau: 'B4', liter: 2.0, bohrung: 92, hub: 75, leerlauf: 1450, begrenzer: 7800, lader: 1.8, auspuff: 'renn', knallen: 0.7, rohr: 2.4, groesse: 1.2, farbe: 'neutral', autos: ['rally_impreza'] },
    ral_evo6:    { bau: 'R4', liter: 2.0, bohrung: 85, hub: 88, leerlauf: 1450, begrenzer: 7800, lader: 1.9, auspuff: 'renn', knallen: 0.85, rohr: 2.6, groesse: 1.12, rau: 1.3, farbe: 'neutral', autos: ['rally_evo6'] },
    ral_celica:  { bau: 'R4-421', liter: 2.0, bohrung: 86, hub: 86, leerlauf: 1450, begrenzer: 7600, lader: 1.5, auspuff: 'kernig', knallen: 0.65, rohr: 2.3, farbe: 'neutral', autos: ['rally_celica'] },
    ral_cosworth: { bau: 'R4', liter: 2.0, bohrung: 90.8, hub: 77, leerlauf: 1450, begrenzer: 7700, lader: 1.7, auspuff: 'dumpf', knallen: 0.7, rohr: 2.8, groesse: 0.95, hoehen: 4, rau: 1.3, farbe: 'neutral', autos: ['rally_cosworth'] },
    ral_wrc:     { bau: 'R4', liter: 2.0, bohrung: 86, hub: 86, leerlauf: 1450, begrenzer: 7600, lader: 1.7, auspuff: 'sport', knallen: 0.75, rohr: 1.9, groesse: 0.92, farbe: 'neutral', autos: ['fmccentre04', 'saxxon'] },
    ral_stratos: { bau: 'V6', liter: 2.4, bohrung: 92.5, hub: 60, leerlauf: 1300, begrenzer: 8200, auspuff: 'kurz', knallen: 0.5, ansaugen: 0.8, mechanik: 0.5, rohr: 0.7, groesse: 0.95, ungleich: 0.12, unrund: 0.7, farbe: 'neutral', autos: ['rally_stratos'] },
    ral_bda:     { bau: 'R4', liter: 2.0, bohrung: 90, hub: 78, leerlauf: 1300, begrenzer: 8400, auspuff: 'offen', knallen: 0.5, ansaugen: 0.9, mechanik: 0.5, rohr: 2.4, groesse: 0.95, unrund: 0.8, farbe: 'neutral', autos: ['rally_escort1800'] },   // offene Vergaser
    ral_131:     { bau: 'R4-421', liter: 2.0, bohrung: 84, hub: 90, leerlauf: 1300, begrenzer: 8000, auspuff: 'sport', knallen: 0.5, ansaugen: 0.7, mechanik: 0.5, rohr: 2.5, unrund: 0.8, farbe: 'neutral', autos: ['rally_fiat131'] },
    ral_e30:     { bau: 'R4', liter: 2.3, bohrung: 93.4, hub: 84, leerlauf: 1300, begrenzer: 8600, auspuff: 'renn', knallen: 0.5, ansaugen: 0.8, mechanik: 0.3, rohr: 2.5, groesse: 0.9, farbe: 'neutral', autos: ['rally_e30'] },
    ral_911:     { bau: 'B6', liter: 3.0, bohrung: 95, hub: 70.4, leerlauf: 1300, begrenzer: 8000, auspuff: 'topf', knallen: 0.55, ansaugen: 0.5, mechanik: 0.9, rohr: 0.6, groesse: 1.1, ungleich: 0.1, unrund: 0.7, farbe: 'neutral', autos: ['rally_porsche911'] },   // luftgekuehlt
    ral_r5:      { bau: 'R4', liter: 1.4, bohrung: 76, hub: 77, leerlauf: 1300, begrenzer: 7800, lader: 1.3, auspuff: 'kernig', knallen: 0.7, rohr: 0.7, groesse: 0.88, mechanik: 0.3, ungleich: 0.12, farbe: 'neutral', autos: ['rally_r5turbo'] },
    ral_alpine:  { bau: 'R4-421', liter: 1.6, bohrung: 77.8, hub: 84, leerlauf: 1300, begrenzer: 7800, auspuff: 'kurz', knallen: 0.4, ansaugen: 0.6, mechanik: 0.6, rohr: 0.8, groesse: 0.88, unrund: 0.8, farbe: 'neutral', autos: ['rally_alpine'] },
    ral_fulvia:  { bau: 'V4', liter: 1.6, bohrung: 82, hub: 75, leerlauf: 1300, begrenzer: 8000, auspuff: 'kernig', knallen: 0.4, ansaugen: 0.5, mechanik: 0.6, rohr: 2.6, groesse: 0.92, unrund: 0.8, farbe: 'neutral', autos: ['rally_fulvia'] },
    ral_mini:    { bau: 'R4', folge: 'ABBA', vereint: true, liter: 1.28, bohrung: 70.6, hub: 81.3, leerlauf: 1300, begrenzer: 7800, auspuff: 'topf', knallen: 0.45, ansaugen: 0.5, mechanik: 0.9, rohr: 1.8, groesse: 0.95, ungleich: 0.3, unrund: 0.9, farbe: 'neutral', autos: ['rally_mini'] },   // zwei Zylinder teilen einen Kanal
  };
  // Welches virtuelle Auto welchen Motor bekommt, gesammelt aus `autos`. Geht vor VF_MOTOR_FEST (60d-virtuell.js) und
  // VF_RALLYE_MOTOR (60d4-rallye.js); die gelten weiter fuer die alten Schleifen.
  const MOTOR_SYNTH_AUTO = {};
  for (const k of Object.keys(MOTOR_SYNTH)) for (const id of MOTOR_SYNTH[k].autos || []) MOTOR_SYNTH_AUTO[id] = k;
  // Eine neue Auspuffantwort (tools/auspuff_ir.py <datei.wav> <name>) ist ohne weiteres als `auspuff: '<name>'` waehlbar.
  for (const n of Object.keys(AUSPUFF_IR)) if (!MOTOR_AUSPUFF[n] && !Object.keys(MOTOR_AUSPUFF).some((k) => MOTOR_AUSPUFF[k].ir === n)) MOTOR_AUSPUFF[n] = { ir: n, groesse: 1, rohr: 1.6, hoehen: -2, bass: 2, zurueck: 0.76, dumpf: 0.45 };
