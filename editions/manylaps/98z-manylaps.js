  // ============================== MANYLAPS (Ausgabe, WIP) ==============================
  //
  // BESTELLT (29.11.2026, deepseek-anleitung/MANYLAPS.md): ein eigenes Projekt "manylaps" aus btsr. Replikationen
  // psychologischer Befunde mit einem virtuellen Rennspiel; die erste Studie ist der Better-than-average-Effekt
  // (Svenson, 1981, Acta Psychologica 47, 143-148). KEINE Datensammlung vor dem Ethikvotum.
  // 01.12.2026 BESTELLT (Ueberarbeitung): Portal mit Motto "ManyLaps: Play a virtual racing game for science!", Angaben
  // (Alter, Geschlecht, Einwilligung) nur einmal, Liste aller Studien mit eigenen Ergebnissen; nur der erste Durchgang je
  // Studie zaehlt; Auto-MODELL statt Lackfarbe (nur Speed-Dreams-Modelle, alle fahren gleich); Asphalt, Randsteine innen
  // und aussen in Rot und Gelb; kein kuenstlicher Motorton nach der Fahrt; Texte ohne Mittelpunkte und Gedankenstriche.
  //
  // 22.12.2026 BESTELLT: "manylaps aktualisieren mit der grafik. Zusaetzlich soll manylaps ein citizen science projekt sein, bei
  // dem Versuchspersonen nach Durchfuehrung einer Studie lernen, was es damit auf sich hat": Ultra-Grafik in allen Fahrten und
  // der Lernteil in 98y-1-rechnen.js bis 98y-4-seiten.js (Kurs je Studie, Seiten hinter den Studien).
  // Nur in der Ausgabe (tools/build_manylaps.py): diese Datei liegt in editions/manylaps/, nicht in src/. vor.js hat vorher
  // Senden gesperrt, den Speicher auf "manylaps:..." umgeleitet und OMEGA_RAND_FARBEN gesetzt.
  const ML_VERSION = '0.7.1';
  // Ethikvotum: erst wenn der Nutzer sagt, dass es vorliegt, wird das true (und ein eigener Endpunkt eingetragen).
  const MANYLAPS_SENDEN = false;
  const ML_STORE = 'manylaps.v1';          // Liste aller Durchgaenge (alle Studien)
  const ML_PROFIL_STORE = 'manylaps.profil';
  const ML_UEBUNG_RUNDEN = 1, ML_MESS_RUNDEN = 3;
  // Balkonia ohne Boxengasse (BESTELLT 01.12.2026: "Die Boxengasse aus der Manylaps-Studie entfernen und durch zwei
  // Geraden ersetzen"): das Boxenteil B ist so lang wie zwei Geraden (tileLength), die Strecke schliesst wie vorher.
  const ML_STRECKE = 'SG2RLGR3LGHLGLJR4G3R2@270';
  const ML_GESCHLECHT = [['w', 'weiblich'], ['m', 'männlich'], ['d', 'divers'], ['k', 'keine Angabe']];
  // Nur Modelle aus Speed Dreams (Free Art License 1.3). Alle fahren mit den Fahrdaten des Vulture V5.R (OMEGA_PHYSIK).
  const ML_AUTOS = ['v5r', 'archerr9', 'boxer96', 'carson96', 'cavallo360', 'fmccentre04', 'fmcgt4', 'kongei', 'lynx220',
    'morley900', 'nsx', 'saxxon', 'spirit300', 'vortexgt'];
  // Die Studien des Portals. Neue Studien kommen hier dazu (id, Titel, Kurztext, Dauer, Start, Ergebnis).
  // ablauf: die Schritte der Studie; UEBUNG und MESSUNG sind die Fahrten. bedingungen: zufaellig zugeteilt (Zwischensubjekt).
  // 01.12.2026 BESTELLT: "Add 2 more studies to manylaps" - Anker (Tversky und Kahneman, 1974) und Wettbewerb (Triplett, 1898).
  // 01.12.2026 BESTELLT: "passende Bilder aus dem virtuellen Fahren fuer die Studien einfuegen und noch 2 weitere einbauen" -
  // Zielsetzung (Locke und Latham) und Kontrollillusion (Langer, 1975). bild: Aufnahme aus dem virtuellen Fahren auf der
  // ManyLaps-Strecke (editions/manylaps/img/, die Ausgabe legt sie unter img/manylaps/ ab).
  const ML_STUDIEN = [
    // v1.8.136 BESTELLT: "put the big five test at the top": Big Five steht als ERSTE Karte im Portal. Die Studie behaelt die id
    // 'bigfive' (und in den Dokumenten die Nummer 6); im Portal stehen keine Nummern.
    // v1.8.126 BESTELLT: "Add to ManyLaps a study in the selection where I reply to the big five by driving with a car through
    // gates 1-5" (Studie 6, unten bei "Studie 6"). B5 ist die Fahrt: Probefahrt durch die Tore 1, 5, 3 (v1.8.136), dann 20 Aussagen, dann das grosse gruene Zieltor.
    { id: 'bigfive', titel: 'Die Big Five im Auto', dauer: 10,
      text: 'Du beantwortest 20 Aussagen über dich, indem du durch eines von fünf Toren fährst. Am Ende siehst du deine Werte für die fünf großen Persönlichkeitseigenschaften.',
      ablauf: ['auto', 'b5-info', 'B5', 'ergebnis'] },
    { id: 'btae', titel: 'Wie gut fährst du?', dauer: 8,
      text: 'Schätze ein, wie gut du im Vergleich zu den anderen fährst. Dann fährst du eine Übungsrunde und drei gewertete Runden.',
      ablauf: ['auto', 'steuerung', 'UEBUNG', 'vorher', 'messung-info', 'MESSUNG', 'nachher', 'ergebnis'] },
    { id: 'anker', titel: 'Wie schnell wirst du sein?', dauer: 7,
      text: 'Nach einer Übungsrunde schätzt du, wie schnell deine beste Runde wird. Dann fährst du drei gewertete Runden.',
      ablauf: ['auto', 'steuerung', 'UEBUNG', 'anker', 'schaetzung', 'messung-info', 'MESSUNG', 'ergebnis'], bedingungen: ['niedrig', 'hoch'] },
    { id: 'gegner', titel: 'Allein oder mit Gegner?', dauer: 6,
      text: 'Du fährst eine Übungsrunde und drei gewertete Runden. Manche fahren die gewerteten Runden allein, manche mit einem zweiten Auto auf der Strecke.',
      ablauf: ['auto', 'steuerung', 'UEBUNG', 'messung-info', 'MESSUNG', 'ergebnis'], bedingungen: ['allein', 'gegner'] },
    { id: 'ziel', titel: 'Hilft ein klares Ziel?', dauer: 6,
      text: 'Nach einer Übungsrunde fährst du drei gewertete Runden. Manche bekommen dafür eine genaue Zielzeit, manche nicht.',
      ablauf: ['auto', 'steuerung', 'UEBUNG', 'messung-info', 'MESSUNG', 'ergebnis'], bedingungen: ['bestes', 'ziel'] },
    { id: 'wahl', titel: 'Selbst gewählt oder zugelost?', dauer: 7,
      text: 'Manche wählen ihr Auto selbst, manche bekommen eines zugelost. Nach der Übungsrunde sagst du, wie gern du es fährst. Dann kommen drei gewertete Runden.',
      ablauf: ['auto', 'steuerung', 'UEBUNG', 'gefallen', 'tausch', 'messung-info', 'MESSUNG', 'ergebnis'], bedingungen: ['gewaehlt', 'zugelost'] },
  ];
  ML_STUDIEN.forEach((st) => { st.bild = 'img/manylaps/studie-' + st.id + '.jpg'; });
  // Anker in Studie 2: das Vielfache der eigenen Uebungsrunde (niedrig 0,7, hoch 1,5), auf ganze Sekunden gerundet.
  const ML_ANKER = { niedrig: 0.7, hoch: 1.5 };
  // Ziel in Studie 4: 90 % der eigenen Uebungsrunde, auf ganze Sekunden gerundet (genau und schwer, aber erreichbar).
  const ML_ZIEL_FAKTOR = 0.9;

  // ---- Uebersetzungen (nur diese Ausgabe) ----
  const ML_TEXTE = {
    'ManyLaps: Spiel ein virtuelles Rennspiel für die Wissenschaft!': ['ManyLaps: Play a virtual racing game for science!', 'ManyLaps: ¡Juega a un juego de carreras virtual por la ciencia!'],
    'ManyLaps wiederholt bekannte Befunde der Psychologie. Jede Studie dauert ein paar Minuten und findet in einem virtuellen Rennspiel statt.': ['ManyLaps repeats well-known findings from psychology. Each study takes a few minutes and takes place in a virtual racing game.', 'ManyLaps repite hallazgos conocidos de la psicología. Cada estudio dura unos minutos y tiene lugar en un juego de carreras virtual.'],
    'Testbetrieb': ['Test mode', 'Modo de prueba'],
    'Es werden keine Daten gesendet. Alles bleibt auf diesem Gerät.': ['No data is sent. Everything stays on this device.', 'No se envía ningún dato. Todo se queda en este dispositivo.'],
    'Bevor es losgeht': ['Before you start', 'Antes de empezar'],
    'Diese Angaben machst du nur einmal. Sie gelten für alle Studien.': ['You give these answers only once. They apply to all studies.', 'Estas respuestas solo las das una vez. Valen para todos los estudios.'],
    'Einwilligung': ['Consent', 'Consentimiento'],
    'Platzhalter: Der endgültige Text kommt mit dem Ethikvotum.': ['Placeholder: the final text comes with the ethics approval.', 'Texto provisional: el texto definitivo llegará con la aprobación ética.'],
    'Die Teilnahme ist freiwillig. Du musst mindestens 18 Jahre alt sein.': ['Taking part is voluntary. You must be at least 18 years old.', 'La participación es voluntaria. Debes tener al menos 18 años.'],
    'Du kannst jederzeit aufhören. Das hat keine Nachteile für dich.': ['You can stop at any time. This has no disadvantages for you.', 'Puedes parar en cualquier momento. No tiene desventajas para ti.'],
    'Gespeichert werden Alter, Geschlecht, deine Antworten, deine Rundenzeiten und das Eingabegerät. Dazu kommt ein zufälliger Code, aber nicht dein Name.': ['We store age, gender, your answers, your lap times and the input device, together with a random code. Your name is not stored.', 'Se guardan la edad, el género, tus respuestas, tus tiempos por vuelta y el dispositivo de entrada, junto con un código aleatorio. Tu nombre no se guarda.'],
    'Im Testbetrieb wird nichts gesendet. Deine Daten bleiben nur auf diesem Gerät, und du kannst sie hier löschen.': ['In test mode nothing is sent. Your data stays on this device only, and you can delete it here.', 'En modo de prueba no se envía nada. Tus datos se quedan solo en este dispositivo y puedes borrarlos aquí.'],
    'Kontakt': ['Contact', 'Contacto'],
    'folgt': ['to follow', 'pendiente'],
    'Ich bin mindestens 18 Jahre alt.': ['I am at least 18 years old.', 'Tengo al menos 18 años.'],
    'Ich habe den Text gelesen und mache freiwillig mit.': ['I have read the text and take part voluntarily.', 'He leído el texto y participo voluntariamente.'],
    'Alter': ['Age', 'Edad'],
    'Geschlecht': ['Gender', 'Género'],
    'Bitte wählen': ['Please choose', 'Elige'],
    'weiblich': ['female', 'femenino'],
    'männlich': ['male', 'masculino'],
    'divers': ['diverse', 'diverso'],
    'keine Angabe': ['prefer not to say', 'prefiero no decirlo'],
    'Alter zwischen 18 und 99 eintragen.': ['Enter an age between 18 and 99.', 'Introduce una edad entre 18 y 99.'],
    'Geschlecht wählen (auch „keine Angabe“ geht).': ['Choose a gender ("prefer not to say" is fine).', 'Elige un género ("prefiero no decirlo" también vale).'],
    'Bitte beide Punkte bestätigen.': ['Please confirm both points.', 'Confirma ambos puntos.'],
    'Speichern und weiter': ['Save and continue', 'Guardar y continuar'],
    'Studien': ['Studies', 'Estudios'],
    'Wie gut fährst du?': ['How well do you drive?', '¿Qué tan bien conduces?'],
    'Schätze ein, wie gut du im Vergleich zu den anderen fährst. Dann fährst du eine Übungsrunde und drei gewertete Runden.': ['Rate how well you drive compared with the others. Then you drive one practice lap and three timed laps.', 'Valora qué tan bien conduces en comparación con los demás. Después conduces una vuelta de práctica y tres vueltas cronometradas.'],
    'etwa {n} Minuten': ['about {n} minutes', 'unos {n} minutos'],
    'Noch nicht gespielt': ['Not played yet', 'Aún no jugado'],
    'Gespielt am {d}': ['Played on {d}', 'Jugado el {d}'],
    'Starten': ['Start', 'Empezar'],
    'Meine Ergebnisse': ['My results', 'Mis resultados'],
    'Nochmal spielen (zählt nicht)': ['Play again (not counted)', 'Jugar de nuevo (no cuenta)'],
    'Deine Angaben': ['Your details', 'Tus datos'],
    '{a} Jahre, {g}. Dein Code: {c}': ['{a} years, {g}. Your code: {c}', '{a} años, {g}. Tu código: {c}'],
    'Alle meine Daten löschen': ['Delete all my data', 'Borrar todos mis datos'],
    'Wirklich alles löschen? Dazu nochmal tippen.': ['Really delete everything? Tap again to confirm.', '¿Borrar todo de verdad? Toca otra vez para confirmar.'],
    'Zur Übersicht': ['Back to overview', 'Volver al resumen'],
    'Dein Auto': ['Your car', 'Tu coche'],
    'Wähle ein Modell. Alle Autos fahren genau gleich, nur das Aussehen ist anders.': ['Choose a model. All cars drive exactly the same, only the look differs.', 'Elige un modelo. Todos los coches se conducen exactamente igual, solo cambia el aspecto.'],
    'Weiter': ['Next', 'Siguiente'],
    'Zurück': ['Back', 'Atrás'],
    'Die Strecke und die Steuerung': ['The track and the controls', 'La pista y los controles'],
    'Alle fahren dieselbe Strecke, trocken und bei Tag, allein auf der Bahn.': ['Everyone drives the same track, dry and in daylight, alone on the track.', 'Todos conducen la misma pista, en seco y de día, solos en la pista.'],
    'Tastatur: Pfeiltasten (hoch Gas, runter Bremse, links und rechts lenken).': ['Keyboard: arrow keys (up throttle, down brake, left and right steer).', 'Teclado: flechas (arriba acelerar, abajo frenar, izquierda y derecha girar).'],
    'Gamepad: linker Stick lenkt, rechter Trigger Gas, linker Trigger Bremse.': ['Gamepad: left stick steers, right trigger throttle, left trigger brake.', 'Mando: el stick izquierdo gira, gatillo derecho acelera, gatillo izquierdo frena.'],
    'Touch: linke Fläche lenkt, rechte Fläche Gas (oben) und Bremse (unten).': ['Touch: left area steers, right area throttle (top) and brake (bottom).', 'Táctil: el área izquierda gira, la derecha acelera (arriba) y frena (abajo).'],
    'Die Uhr startet, wenn du zum ersten Mal über Start und Ziel fährst. Kommst du von der Bahn ab, bringt dich der Knopf „Zurücksetzen“ zurück.': ['The clock starts the first time you cross the start line. If you leave the track, the "Reset" button puts you back.', 'El reloj empieza la primera vez que cruzas la línea de salida. Si te sales de la pista, el botón "Reiniciar" te devuelve.'],
    'Zuerst kommt eine Übungsrunde. Sie zählt nicht.': ['First comes one practice lap. It does not count.', 'Primero hay una vuelta de práctica. No cuenta.'],
    'Übungsrunde starten': ['Start practice lap', 'Empezar vuelta de práctica'],
    'Deine Einschätzung': ['Your rating', 'Tu valoración'],
    'Wie gut fährst du auf dieser Strecke im Vergleich zu den anderen Teilnehmenden?': ['How well do you drive on this track compared with the other participants?', '¿Qué tan bien conduces en esta pista en comparación con los demás participantes?'],
    'Stell ein, wie viel Prozent der anderen schlechter fahren als du. 50 % heißt genau durchschnittlich.': ['Set what percentage of the others drive worse than you. 50% means exactly average.', 'Indica qué porcentaje de los demás conduce peor que tú. 50 % significa exactamente en la media.'],
    'Ich fahre besser als {p} % der anderen.': ['I drive better than {p}% of the others.', 'Conduzco mejor que el {p} % de los demás.'],
    'Bitte den Regler bewegen.': ['Please move the slider.', 'Mueve el control deslizante.'],
    'schlechter als alle': ['worse than everyone', 'peor que todos'],
    'durchschnittlich': ['average', 'en la media'],
    'besser als alle': ['better than everyone', 'mejor que todos'],
    'Jetzt drei gewertete Runden': ['Now three timed laps', 'Ahora tres vueltas cronometradas'],
    'Fahr so schnell, wie du sicher kannst. Alle drei Runden zählen.': ['Drive as fast as you safely can. All three laps count.', 'Conduce tan rápido como puedas con seguridad. Cuentan las tres vueltas.'],
    'Gewertete Runden starten': ['Start timed laps', 'Empezar vueltas cronometradas'],
    'Und jetzt, nach den gewerteten Runden?': ['And now, after the timed laps?', '¿Y ahora, después de las vueltas cronometradas?'],
    'Deine Ergebnisse': ['Your results', 'Tus resultados'],
    'Runde {n}': ['Lap {n}', 'Vuelta {n}'],
    'Übungsrunde': ['Practice lap', 'Vuelta de práctica'],
    'Beste Runde': ['Best lap', 'Mejor vuelta'],
    'Mittel der drei Runden': ['Mean of the three laps', 'Media de las tres vueltas'],
    'Deine Einschätzung vorher': ['Your rating before', 'Tu valoración antes'],
    'Deine Einschätzung nachher': ['Your rating after', 'Tu valoración después'],
    'besser als {p} %': ['better than {p}%', 'mejor que el {p} %'],
    'Auto': ['Car', 'Coche'],
    'keine': ['none', 'ninguna'],
    'Wie viele tatsächlich langsamer waren, siehst du hier, sobald die Studie mit Ethikvotum läuft. Im Testbetrieb gibt es noch keinen Vergleich.': ['Once the study runs with ethics approval, you will see here how many were actually slower. In test mode there is no comparison yet.', 'Cuando el estudio funcione con aprobación ética, verás aquí cuántos fueron realmente más lentos. En modo de prueba aún no hay comparación.'],
    'Dieser Durchgang zählt nicht. Gewertet wird nur dein erster.': ['This run does not count. Only your first run is counted.', 'Esta partida no cuenta. Solo cuenta la primera.'],
    'Worum es ging': ['What this was about', 'De qué se trataba'],
    'Die meisten Menschen halten sich für bessere Fahrerinnen und Fahrer als der Durchschnitt. Alle können damit nicht recht haben: Höchstens die Hälfte einer Gruppe kann besser sein als die Person in der Mitte. Man nennt das den Better-than-average-Effekt. Diese Studie prüft, ob es ihn auch im virtuellen Rennspiel gibt und ob sich die Einschätzung nach dem Fahren ändert.': ['Most people think they drive better than average. Not everyone can be right: at most half of a group can be better than the person in the middle. This is called the better-than-average effect. This study tests whether it also shows up in a virtual racing game and whether the rating changes after driving.', 'La mayoría de las personas cree que conduce mejor que la media. No todas pueden tener razón: como mucho la mitad de un grupo puede ser mejor que la persona del medio. Se llama efecto mejor que la media. Este estudio comprueba si también aparece en un juego de carreras virtual y si la valoración cambia después de conducir.'],
    'Fertig': ['Done', 'Listo'],
    'Die Fahrt wurde beendet, bevor alle Runden gefahren waren.': ['The drive ended before all laps were done.', 'La conducción terminó antes de completar todas las vueltas.'],
    'Nochmal fahren': ['Drive again', 'Conducir de nuevo'],
    'Studie abbrechen': ['Stop the study', 'Abandonar el estudio'],
    'Die Fahrt ließ sich nicht starten. Dieses Gerät oder dieser Browser kann vielleicht kein WebGL.': ['The drive could not start. This device or browser may not support WebGL.', 'No se pudo iniciar la conducción. Puede que este dispositivo o navegador no admita WebGL.'],
    'Der Speicher dieses Browsers lässt sich nicht abtrennen. Deshalb startet ManyLaps nicht.': ['This browser\'s storage cannot be separated, so ManyLaps does not start.', 'El almacenamiento de este navegador no se puede separar, por eso ManyLaps no se inicia.'],
    'Runde {n} von {m}': ['Lap {n} of {m}', 'Vuelta {n} de {m}'],
    'Sprache': ['Language', 'Idioma'],
    'ManyLaps {v}. Auf Grundlage von OmegaSim {o} (AGPL-3.0).': ['ManyLaps {v}. Based on OmegaSim {o} (AGPL-3.0).', 'ManyLaps {v}. Basado en OmegaSim {o} (AGPL-3.0).'],
    'Quelltext': ['Source code', 'Código fuente'],
    'Wie schnell wirst du sein?': ['How fast will you be?', '¿Qué tan rápido serás?'],
    'Nach einer Übungsrunde schätzt du, wie schnell deine beste Runde wird. Dann fährst du drei gewertete Runden.': ['After a practice lap you estimate how fast your best lap will be. Then you drive three timed laps.', 'Después de una vuelta de práctica estimas lo rápida que será tu mejor vuelta. Luego conduces tres vueltas cronometradas.'],
    'Allein oder mit Gegner?': ['Alone or with an opponent?', '¿Solo o con un rival?'],
    'Du fährst eine Übungsrunde und drei gewertete Runden. Manche fahren die gewerteten Runden allein, manche mit einem zweiten Auto auf der Strecke.': ['You drive one practice lap and three timed laps. Some drive the timed laps alone, some with a second car on the track.', 'Conduces una vuelta de práctica y tres vueltas cronometradas. Algunos conducen las vueltas cronometradas solos, otros con un segundo coche en la pista.'],
    'Eine Frage vorab': ['A question first', 'Primero una pregunta'],
    'Wird deine beste der drei gewerteten Runden schneller oder langsamer als {x} Sekunden?': ['Will your best of the three timed laps be faster or slower than {x} seconds?', '¿Tu mejor vuelta de las tres cronometradas será más rápida o más lenta que {x} segundos?'],
    'Schneller': ['Faster', 'Más rápida'],
    'Langsamer': ['Slower', 'Más lenta'],
    'Deine Schätzung': ['Your estimate', 'Tu estimación'],
    'Wie viele Sekunden wird deine beste der drei gewerteten Runden dauern?': ['How many seconds will your best of the three timed laps take?', '¿Cuántos segundos durará tu mejor vuelta de las tres cronometradas?'],
    'Sekunden': ['seconds', 'segundos'],
    'Bitte eine Zahl zwischen 5 und 600 eintragen.': ['Please enter a number between 5 and 600.', 'Introduce un número entre 5 y 600.'],
    'Du fährst die drei Runden allein.': ['You drive the three laps alone.', 'Conduces las tres vueltas solo.'],
    'Ein zweites Auto fährt mit.': ['A second car drives with you.', 'Un segundo coche conduce contigo.'],
    'Frage: schneller oder langsamer als {x} s?': ['Question: faster or slower than {x} s?', 'Pregunta: ¿más rápida o más lenta que {x} s?'],
    'Deine Antwort': ['Your answer', 'Tu respuesta'],
    'Abweichung': ['Difference', 'Diferencia'],
    'Du bist gefahren': ['You drove', 'Has conducido'],
    'allein': ['alone', 'solo'],
    'mit Gegner': ['with an opponent', 'con un rival'],
    'Die Frage nach {x} Sekunden war ein Anker: Manche bekamen eine niedrige Zahl, manche eine hohe. Viele Studien zeigen, dass eine solche Zahl spätere Schätzungen in ihre Richtung zieht, auch wenn sie zufällig ist. Diese Studie prüft, ob das auch für die eigene Rundenzeit gilt.': ['The question about {x} seconds was an anchor: some got a low number, some a high one. Many studies show that such a number pulls later estimates towards it, even when it is random. This study tests whether this also holds for your own lap time.', 'La pregunta sobre {x} segundos era un ancla: unos recibieron un número bajo, otros uno alto. Muchos estudios muestran que un número así arrastra las estimaciones posteriores hacia él, aunque sea aleatorio. Este estudio comprueba si eso vale también para tu propio tiempo por vuelta.'],
    'Hilft ein klares Ziel?': ['Does a clear goal help?', '¿Ayuda una meta clara?'],
    'Nach einer Übungsrunde fährst du drei gewertete Runden. Manche bekommen dafür eine genaue Zielzeit, manche nicht.': ['After a practice lap you drive three timed laps. Some get an exact target time for them, some do not.', 'Después de una vuelta de práctica conduces tres vueltas cronometradas. Algunos reciben un tiempo objetivo exacto, otros no.'],
    'Selbst gewählt oder zugelost?': ['Chosen or drawn by lot?', '¿Elegido o sorteado?'],
    'Manche wählen ihr Auto selbst, manche bekommen eines zugelost. Nach der Übungsrunde sagst du, wie gern du es fährst. Dann kommen drei gewertete Runden.': ['Some choose their car, some get one drawn by lot. After the practice lap you say how much you like driving it. Then come three timed laps.', 'Algunos eligen su coche, a otros se les asigna uno por sorteo. Después de la vuelta de práctica dices cuánto te gusta conducirlo. Luego vienen tres vueltas cronometradas.'],
    'Dein Auto wurde ausgelost. Alle Autos fahren genau gleich, nur das Aussehen ist anders.': ['Your car was drawn by lot. All cars drive exactly the same, only the look differs.', 'Tu coche se ha sorteado. Todos los coches se conducen exactamente igual, solo cambia el aspecto.'],
    'Dein Ziel': ['Your goal', 'Tu meta'],
    'Fahr jede der drei Runden in {x} Sekunden oder schneller.': ['Drive each of the three laps in {x} seconds or faster.', 'Conduce cada una de las tres vueltas en {x} segundos o menos.'],
    'Das sind 10 % weniger als deine Übungsrunde.': ['That is 10% less than your practice lap.', 'Es un 10 % menos que tu vuelta de práctica.'],
    'Gib dein Bestes.': ['Do your best.', 'Da lo mejor de ti.'],
    'Runde {n} von {m}, Ziel {x} s': ['Lap {n} of {m}, goal {x} s', 'Vuelta {n} de {m}, meta {x} s'],
    'Zielzeit': ['Target time', 'Tiempo objetivo'],
    'keine (Gib dein Bestes)': ['none (do your best)', 'ninguno (da lo mejor de ti)'],
    'Ziel erreicht': ['Goal reached', 'Meta alcanzada'],
    'in {k} von {m} Runden': ['in {k} of {m} laps', 'en {k} de {m} vueltas'],
    'Wie gern fährst du dein Auto?': ['How much do you like driving your car?', '¿Cuánto te gusta conducir tu coche?'],
    'Stell es auf dem Regler ein.': ['Set it on the slider.', 'Indícalo con el control deslizante.'],
    'gar nicht gern': ['not at all', 'nada'],
    'mittel': ['medium', 'regular'],
    'sehr gern': ['very much', 'mucho'],
    '{p} von 100': ['{p} of 100', '{p} de 100'],
    'Ein Angebot': ['An offer', 'Una oferta'],
    'Bevor die gewerteten Runden beginnen: Möchtest du dein Auto gegen ein zufälliges anderes tauschen?': ['Before the timed laps begin: would you like to swap your car for a random other one?', 'Antes de que empiecen las vueltas cronometradas: ¿quieres cambiar tu coche por otro al azar?'],
    'Behalten': ['Keep', 'Quedármelo'],
    'Tauschen': ['Swap', 'Cambiar'],
    'Du fährst jetzt dieses Auto.': ['You now drive this car.', 'Ahora conduces este coche.'],
    'Dein Auto war': ['Your car was', 'Tu coche fue'],
    'selbst gewählt': ['chosen by you', 'elegido por ti'],
    'zugelost': ['drawn by lot', 'sorteado'],
    'Wie gern du es fährst': ['How much you like driving it', 'Cuánto te gusta conducirlo'],
    'Tausch angeboten': ['Swap offered', 'Cambio ofrecido'],
    'behalten': ['kept', 'te lo quedaste'],
    'getauscht': ['swapped', 'cambiado'],
    'Ein genaues, schweres Ziel führt oft zu besseren Leistungen als die Bitte, sein Bestes zu geben. Das zeigen viele Studien zur Zielsetzung. Manche bekamen hier eine Zielzeit aus ihrer Übungsrunde, manche nicht. Diese Studie prüft, ob ein Ziel auch im Rennspiel schneller macht.': ['An exact, hard goal often leads to better performance than being asked to do your best. Many studies on goal setting show this. Here some got a target time from their practice lap, some did not. This study tests whether a goal also makes people faster in a racing game.', 'Una meta exacta y difícil suele llevar a un mejor rendimiento que pedir que des lo mejor de ti. Muchos estudios sobre el establecimiento de metas lo muestran. Aquí unos recibieron un tiempo objetivo a partir de su vuelta de práctica y otros no. Este estudio comprueba si una meta también hace ir más rápido en un juego de carreras.'],
    'In einer bekannten Studie von 1975 wollten Leute ein selbst gewähltes Lotterielos viel teurer verkaufen als ein zugeteiltes, obwohl jedes Los dieselbe Chance hatte. Neuere Studien bezweifeln die Erklärung. Hier fahren alle Autos gleich. Diese Studie prüft, ob die eigene Wahl trotzdem ändert, wie gern man ein Auto fährt und ob man es eintauscht.': ['In a well-known study from 1975, people asked a much higher price for a lottery ticket they had chosen than for one they had been given, although every ticket had the same chance. Newer studies doubt the explanation. Here all cars drive the same. This study tests whether choosing still changes how much people like driving a car and whether they swap it.', 'En un estudio conocido de 1975, la gente pedía mucho más dinero por un billete de lotería elegido que por uno asignado, aunque todos los billetes tenían la misma probabilidad. Estudios más recientes dudan de la explicación. Aquí todos los coches se conducen igual. Este estudio comprueba si elegir cambia aun así cuánto gusta conducir un coche y si se cambia.'],
    'Fährt man schneller, wenn ein anderes Auto mitfährt? Schon 1898 fiel auf, dass Radfahrer mit Schrittmacher oder Gegner schneller waren als allein. Diese Studie vergleicht die Rundenzeiten von Spielern, die allein fahren, mit denen von Spielern mit Gegner.': ['Do people drive faster when another car is on the track? As early as 1898 it was noticed that cyclists were faster with a pacemaker or opponent than alone. This study compares the lap times of players who drive alone with those of players with an opponent.', '¿Se conduce más rápido cuando hay otro coche en la pista? Ya en 1898 se observó que los ciclistas eran más rápidos con un marcapasos o un rival que solos. Este estudio compara los tiempos por vuelta de quienes conducen solos con los de quienes tienen un rival.'],
    // v1.8.126 Studie 6 (Big Five)
    'Die Big Five im Auto': ['The Big Five by car', 'Los Cinco Grandes en coche'],
    'Du beantwortest 20 Aussagen über dich, indem du durch eines von fünf Toren fährst. Am Ende siehst du deine Werte für die fünf großen Persönlichkeitseigenschaften.': ['You answer 20 statements about yourself by driving through one of five gates. At the end you see your scores on the five big personality traits.', 'Respondes a 20 afirmaciones sobre ti conduciendo a través de una de cinco puertas. Al final ves tus puntuaciones en los cinco grandes rasgos de personalidad.'],
    'stimme gar nicht zu': ['disagree strongly', 'muy en desacuerdo'],
    'stimme eher nicht zu': ['disagree', 'en desacuerdo'],
    'weder noch': ['neutral', 'neutral'],
    'stimme eher zu': ['agree', 'de acuerdo'],
    'stimme voll zu': ['agree strongly', 'muy de acuerdo'],
    'Extraversion': ['Extraversion', 'Extraversión'],
    'Verträglichkeit': ['Agreeableness', 'Amabilidad'],
    'Gewissenhaftigkeit': ['Conscientiousness', 'Responsabilidad'],
    'Neurotizismus': ['Neuroticism', 'Neuroticismo'],
    'Intellekt und Vorstellungskraft': ['Intellect/Imagination', 'Intelecto e imaginación'],
    'Daneben. Bitte fahr durch eines der fünf Tore.': ['Missed. Please drive through one of the five gates.', 'Fallado. Pasa por una de las cinco puertas.'],
    'Tor {k}': ['Gate {k}', 'Puerta {k}'],
    'Probefahrt {n} von {m}': ['Practice run {n} of {m}', 'Prueba {n} de {m}'],
    'Fahr durch Tor {k}': ['Drive through gate {k}', 'Pasa por la puerta {k}'],
    'Probefahrt: {k} von {m} richtig': ['Practice run: {k} of {m} correct', 'Prueba: {k} de {m} correctas'],
    'Aussage {n} von {m}': ['Statement {n} of {m}', 'Afirmación {n} de {m}'],
    'Geschafft. Danke!': ['Done. Thank you!', '¡Hecho! Gracias.'],
    'Probefahrt durch die Tore': ['Practice run through the gates', 'Prueba por las puertas'],
    '{k} von {m} Toren richtig': ['{k} of {m} gates correct', '{k} de {m} puertas correctas'],
    'Prozentrang {p}': ['Percentile {p}', 'Percentil {p}'],
    'Wert {w} von 5, 95 % Bereich {a} bis {b} (Prozentrang {c} bis {d})': ['Score {w} of 5, 95% range {a} to {b} (percentile {c} to {d})', 'Puntuación {w} de 5, rango del 95 % de {a} a {b} (percentil {c} a {d})'],
    'Der Wert ist das Mittel deiner vier Antworten zu einer Eigenschaft (1 bis 5; bei umgekehrt formulierten Aussagen zählt 6 minus deine Antwort). Der Prozentrang sagt, wie viel Prozent der Vergleichsgruppe einen niedrigeren Wert haben. Der blaue Balken ist der 95-%-Bereich (Konfidenzintervall): Vier Aussagen messen nur ungenau, dein wahrer Wert kann höher oder niedriger liegen. Das ist keine Diagnose.': ['Your score is the mean of your four answers on a trait (1 to 5; for reversed statements, 6 minus your answer counts). The percentile says what percentage of the comparison group has a lower score. The blue bar is the 95% range (confidence interval): four statements measure only roughly, so your true score may be higher or lower. This is not a diagnosis.', 'Tu puntuación es la media de tus cuatro respuestas sobre un rasgo (de 1 a 5; en las afirmaciones invertidas cuenta 6 menos tu respuesta). El percentil indica qué porcentaje del grupo de comparación tiene una puntuación más baja. La barra azul es el rango del 95 % (intervalo de confianza): cuatro afirmaciones solo miden de forma aproximada, así que tu puntuación verdadera puede ser más alta o más baja. Esto no es un diagnóstico.'],
    'Fragebogen: Mini-IPIP (IPIP, gemeinfrei). Vergleichsgruppe: 2.663 Studierende im ersten Studienjahr in den USA ({q}, Studie 1). Dort wurde gefragt, wie gut jede Aussage zutrifft; hier wird nach Zustimmung gefragt.': ['Questionnaire: Mini-IPIP (IPIP, public domain). Comparison group: 2,663 first-year college students in the USA ({q}, Study 1). They rated how well each statement describes them; here the scale asks for agreement.', 'Cuestionario: Mini-IPIP (IPIP, dominio público). Grupo de comparación: 2.663 estudiantes de primer año universitario en EE. UU. ({q}, estudio 1). Allí se valoraba en qué medida cada afirmación los describe; aquí la escala pregunta por el acuerdo.'],
    'Fünf Tore, eine Antwort': ['Five gates, one answer', 'Cinco puertas, una respuesta'],
    'Du fährst durch einen langen, geraden Korridor. Vor dir stehen immer fünf Tore nebeneinander: links Tor 1, rechts Tor 5.': ['You drive along a long, straight corridor. Ahead of you there are always five gates side by side: gate 1 on the left, gate 5 on the right.', 'Conduces por un pasillo largo y recto. Delante de ti siempre hay cinco puertas una al lado de otra: la puerta 1 a la izquierda, la 5 a la derecha.'],
    'Zuerst eine kurze Probefahrt mit drei Toren: Fahr durch die Tore, die unten angezeigt werden.': ['First a short practice run with three gates: drive through the gates shown at the bottom.', 'Primero una breve prueba con tres puertas: pasa por las puertas que se indican abajo.'],
    'Am Ende fährst du durch ein großes grünes Zieltor.': ['At the end you drive through a big green finish gate.', 'Al final pasas por una gran puerta de meta verde.'],
    'Alle Aussagen beantwortet. Fahr durch das große grüne Zieltor.': ['All statements answered. Drive through the big green finish gate.', 'Todas las afirmaciones respondidas. Pasa por la gran puerta de meta verde.'],
    'Zieltor': ['FINISH', 'META'],
    'Dann kommen 20 Aussagen über dich. Fahr durch das Tor, das zu deiner Antwort passt: 1 heißt stimme gar nicht zu, 5 heißt stimme voll zu.': ['Then come 20 statements about you. Drive through the gate that matches your answer: 1 means disagree strongly, 5 means agree strongly.', 'Después vienen 20 afirmaciones sobre ti. Pasa por la puerta que corresponda a tu respuesta: 1 significa muy en desacuerdo, 5 muy de acuerdo.'],
    'Lass dir Zeit. Du kannst jederzeit bremsen und anhalten. Fährst du an den Toren vorbei, kommt dieselbe Frage noch einmal.': ['Take your time. You can brake and stop at any time. If you miss the gates, the same question comes again.', 'Tómate tu tiempo. Puedes frenar y parar en cualquier momento. Si no pasas por una puerta, la misma pregunta vuelve a aparecer.'],
    'Probefahrt starten': ['Start practice run', 'Empezar la prueba'],
    'Die Psychologie beschreibt die Persönlichkeit oft mit fünf großen Eigenschaften: Extraversion, Verträglichkeit, Gewissenhaftigkeit, Neurotizismus und Offenheit (hier als Intellekt und Vorstellungskraft). Diese Studie prüft, ob man einen kurzen Fragebogen auch fahrend beantworten kann. Die Probefahrt zeigt, ob die Tore so getroffen werden, wie man es wollte.': ['Psychology often describes personality with five big traits: extraversion, agreeableness, conscientiousness, neuroticism and openness (here as intellect and imagination). This study tests whether a short questionnaire can also be answered while driving. The practice run shows whether people hit the gates they meant to.', 'La psicología describe a menudo la personalidad con cinco grandes rasgos: extraversión, amabilidad, responsabilidad, neuroticismo y apertura (aquí como intelecto e imaginación). Este estudio comprueba si un cuestionario breve también se puede responder conduciendo. La prueba muestra si se pasa por la puerta que se quería.'],
  };
  Object.keys(ML_TEXTE).forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(I18N_EN, k)) I18N_EN[k] = ML_TEXTE[k][0];
    if (!Object.prototype.hasOwnProperty.call(I18N_ES, k)) I18N_ES[k] = ML_TEXTE[k][1];
  });

  // ---- Speicher ----
  function mlLesen(k, leer) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v === null ? leer : v; } catch (e) { return leer; } }
  function mlSchreiben(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* privat */ } }
  function mlListe() { const v = mlLesen(ML_STORE, []); return Array.isArray(v) ? v : []; }
  function mlProfil() { const p = mlLesen(ML_PROFIL_STORE, null); return p && p.code && p.einwilligung ? p : null; }
  // Der gewertete Durchgang einer Studie: der erste (BESTELLT: "only count players' first round of racing").
  function mlErster(studie) { return mlListe().filter((x) => x.studie === studie).sort((a, b) => String(a.zeit).localeCompare(String(b.zeit)))[0] || null; }

  // ---- Zustand ----
  let ml = null;
  function mlNeu() {
    return { schritt: 'portal', volljaehrig: false, einwilligung: false, alter: '', geschlecht: '', studie: null, auto: 'v5r',
             vorher: null, nachher: null, uebung: [], runden: [], fahrt: null, abbrueche: 0, eingabe: {}, rec: null, loeschen: false,
             bilder_s: null, grafik_stufe: null, grund: '', bedingung: '', anker_s: null, anker_antwort: '', schaetzung_s: null, ziel_s: null, gefallen: null, tausch: null, auto_vorher: null, b5: null };
  }
  function mlCode() {
    const z = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = new Uint8Array(8);
    try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < 8; i++) a[i] = Math.floor(Math.random() * 256); }
    return 'ML-' + Array.from(a, (b) => z[b % z.length]).join('');
  }
  function mlEsc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  function mlT(s, w) { let r = t(s); if (w) Object.keys(w).forEach((k) => { r = r.split('{' + k + '}').join(w[k]); }); return r; }
  // v1.8.136 BESTELLT: "Make all of manylaps only available in english". ManyLaps ist nur Englisch: mlSpr() liefert immer 'en'
  // (die Hooks in src/10-ble-explorer.js setLang/sprachStart halten auch die OmegaSim-Oberflaeche auf Englisch). Die
  // deutschen und spanischen Eintraege der Tabelle bleiben im Code, sind aber nicht erreichbar.
  function mlSpr() { return 'en'; }
  function mlZeit(ms) {
    if (!(ms > 0)) return t('keine');
    return (ms / 1000).toLocaleString(mlSpr(), { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' s';
  }
  function mlMittel(r) { return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : null; }
  // Modellname ohne Klammerzusatz der Garage (Vorbild, Quelle): "Murasama NSX" statt "Murasama NSX (Honda/Acura ..., Speed Dreams)".
  function mlAutoName(id) { return String(vfAutoName(id)).replace(/\s*\([^)]*\)\s*$/, ''); }
  function mlOmegaVersion() { return (($('app-version') || {}).textContent || '').trim().replace(/^v/, ''); }

  // ---- Oberflaeche ----
  const ML_CSS = `
#ml-app{position:fixed;inset:0;z-index:2147483000;overflow:auto;background:#0d1117;color:#e6edf3;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
#ml-app[hidden]{display:none}
#ml-app *{box-sizing:border-box}
.ml-kopf{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid #263041;background:#111821;position:sticky;top:0;z-index:2}
.ml-name{font-weight:800;letter-spacing:.08em;font-size:18px}
.ml-wip{font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px;background:#e3b341;color:#1b1300}
/* Ladesymbol Felge (vor.js, src/59-lade.js): bei reduzierter Bewegung steht sie still (OmegaSim verlangsamt nur) */
@media (prefers-reduced-motion:reduce){.lade-dreh .lade-a{animation:none}}
/* Englisch ist die einzige Sprache: kein Sprachknopf in ManyLaps (auch nicht der von OmegaSim); OmegaSim-Titelbild/Dialoge bleiben immer verborgen (v1.8.188) */
#lang-toggle,#setting-sprache,#k-bg,header#k-kopf,.k-titel,#tab-home,#k-frage,#k-pause,#home-patchnotes,#home-patchnotes-ueber,#app-update{display:none!important}
.ml-test{background:#3a2a05;color:#f8dd8b;border-bottom:1px solid #5c4710;padding:8px 16px;font-size:14px}
.ml-karte{max-width:680px;margin:20px auto 40px;padding:0 16px}
.ml-karte h1{font-size:24px;margin:8px 0 12px;line-height:1.25}
.ml-karte h2{font-size:18px;margin:22px 0 8px}
.ml-karte p{margin:8px 0}
.ml-karte h1.ml-motto{font-size:26px;font-weight:800;line-height:1.2;margin:10px 0 8px;text-transform:none;letter-spacing:0}
.ml-leise{color:#9aa7b4;font-size:14px}
.ml-karte ul{padding-left:20px;margin:8px 0}
.ml-karte li{margin:4px 0}
#ml-app button{font:inherit;color:#e6edf3;background:#1c2633;border:1px solid #33425a;border-radius:8px;padding:10px 16px;cursor:pointer;min-height:44px}
#ml-app button:hover{border-color:#5b7398}
#ml-app button.ml-los{background:#c8102e;border-color:#c8102e;color:#fff;font-weight:700}
#ml-app button.ml-los:disabled{background:#3a2228;border-color:#3a2228;color:#9a8288;cursor:not-allowed}
#ml-app button.ml-an{border-color:#e6edf3;background:#2b3a50}
#ml-app button.ml-warn{border-color:#7a2a32;color:#f0a3ad}
.ml-knoepfe{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}
.ml-zeile{display:flex;align-items:center;gap:12px;margin:12px 0;flex-wrap:wrap}
.ml-zeile label{min-width:90px}
#ml-app input[type=number],#ml-app input[type=text],#ml-app select{font:inherit;color:#e6edf3;background:#0d1117;border:1px solid #33425a;border-radius:8px;padding:8px 10px;min-height:44px}
.ml-haken{display:flex;gap:10px;align-items:flex-start;margin:10px 0;cursor:pointer}
.ml-haken input{width:22px;height:22px;margin-top:2px;flex:none}
.ml-hinweis{color:#f0a3ad;min-height:1.5em;font-size:14px}
.ml-studie{border:1px solid #263041;border-radius:12px;padding:14px 16px;margin:12px 0;background:#111821}
.ml-studie h3{margin:0 0 4px;font-size:18px}
.ml-studie{overflow:hidden}
.ml-studie-bild{display:block;width:calc(100% + 32px);max-width:none;margin:-14px -16px 12px;aspect-ratio:21/9;object-fit:cover;background:#1c2633}
.ml-auto-gross{display:block;width:100%;max-width:420px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;background:#1c2633;margin:12px 0}
.ml-studie .ml-knoepfe{margin-top:12px}
.ml-autos{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:12px 0}
#ml-app .ml-autos button{display:flex;flex-direction:column;align-items:stretch;gap:6px;padding:6px;text-align:center}
.ml-autos img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:6px;background:#1c2633;display:block}
#ml-app .ml-autos button.ml-an{outline:3px solid #c8102e;outline-offset:1px}
.ml-auto-klein{width:120px;aspect-ratio:16/9;object-fit:cover;border-radius:4px;vertical-align:middle}
.ml-bahn{max-width:420px;margin:8px 0}
.ml-bahn svg{width:100%;height:auto;display:block}
.ml-regler{margin:20px 0 6px}
.ml-regler input{width:100%;height:36px;accent-color:#c8102e}
.ml-regler.ml-neu input::-webkit-slider-thumb{opacity:0}
.ml-regler.ml-neu input::-moz-range-thumb{opacity:0}
.ml-skala{display:flex;justify-content:space-between;color:#9aa7b4;font-size:13px}
.ml-wert{font-size:20px;font-weight:700;margin:12px 0;min-height:1.5em}
.ml-tab{border-collapse:collapse;width:100%;margin:8px 0}
.ml-tab td{padding:6px 8px;border-bottom:1px solid #263041;text-align:left}
.ml-tab td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.ml-tab tr.ml-beste td{color:#7ee787;font-weight:700}
.ml-fuss{max-width:680px;margin:0 auto 24px;padding:0 16px;color:#6e7b88;font-size:12px}
.ml-fuss a{color:#8fb4e3}
body.ml-faehrt .vf-knoepfe [data-vf]:not([data-vf="reset"]):not([data-vf="zu"]){display:none!important}
body.ml-faehrt .vf-acc-reifen,body.ml-faehrt .vf-acc-tank,body.ml-faehrt .vf-kamfrei{display:none!important}
.ml-hud{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147482000;background:#000a;color:#fff;padding:4px 12px;border-radius:6px;font:700 15px system-ui,sans-serif;pointer-events:none;white-space:nowrap}
.ml-hud[hidden]{display:none}
/* 0.7.0: ueber den Zeiten stand auch in den gewerteten Runden "Practice" (der Rennmodus von OmegaSim). Welche Runde laeuft, sagt .ml-hud. */
.vf-hud .vf-modus{display:none!important}
/* 0.7.0: keine Einblendungen von OmegaSim in einer Studienfahrt (etwa die Bildraten-Wache): alle sehen dasselbe. */
body.vf-an #hud-toast-wrap{display:none!important}
/* v1.8.188 BESTELLT: "also the full screen notification is on top of the item ... you can show the item at the bottom of the screen" */
.ml-b5-tafel{position:fixed;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482000;width:min(calc(100vw - 32px),760px);max-width:calc(100vw - 16px);overflow:visible;white-space:normal;overflow-wrap:anywhere;background:#000000cc;color:#fff;border-radius:12px;padding:8px 16px 10px;text-align:center;pointer-events:none;font:16px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.ml-b5-tafel[hidden]{display:none}
/* Touch quer (z. B. Samsung A16 quer 915x412): mittig zwischen Lenkfeld links und Gas/Bremse rechts */
body.ml-b5-touch .ml-b5-tafel{left:calc(max(12px,env(safe-area-inset-left)) + min(54vw,62vh,320px) + 8px);right:calc(max(12px,env(safe-area-inset-right)) + min(26vw,32vh,150px) + 8px);width:auto;max-width:none;transform:none;bottom:max(8px,env(safe-area-inset-bottom));padding:6px 10px 7px}
/* Touch hochkant (z. B. Samsung A16 hochkant 412x915): direkt ueber den Touch-Flaechen im unteren Drittel */
@media (orientation:portrait){body.ml-b5-touch .ml-b5-tafel{left:50%;right:auto;transform:translateX(-50%);width:min(calc(100vw - 16px),560px);bottom:calc(max(36px,env(safe-area-inset-bottom) + 24px) + min(38vw,44vh,220px) + 10px);padding:6px 12px 8px}}
.ml-b5-klein{font-size:14px;color:#cfd8e3}
/* v1.8.136 BESTELLT (c): die Aussage immer ganz anzeigen (umbrechen, nie abschneiden); die Schrift folgt Breite und Hoehe des Schirms */
.ml-b5-gross{font-size:clamp(16px,min(4.6vw,5.6vh),24px);font-weight:800;margin:2px 0 4px;line-height:1.2;overflow-wrap:anywhere}
.ml-b5-skala{font-size:13px;color:#cfd8e3}
.ml-b5-ok{color:#7ee787;font-weight:800;font-size:19px}
.ml-b5-weh{color:#f8dd8b;font-weight:800;font-size:19px}
#ml-b5-tore[hidden]{display:none}
.ml-b5-tor{position:fixed;left:0;top:0;z-index:2147481900;transform-origin:50% 100%;pointer-events:none;background:linear-gradient(180deg,#2c5cc4e8,#0b2a66e8);color:#fff;border:2px solid #ffffffd9;border-radius:22px;padding:0 10px 3px;text-align:center;font:800 30px/1.15 system-ui,sans-serif;white-space:nowrap}
.ml-b5-tor small{display:block;font:700 13px/1.2 system-ui,sans-serif}
.ml-b5-tor.ml-schmal small{display:none}
.ml-b5-tor.ml-ziel{background:linear-gradient(180deg,#f0c230f2,#c99400f2);color:#1b1300;border-color:#1b1300}
.ml-b5-tor.ml-fin{background:linear-gradient(180deg,#25b84df2,#0c6b2af2);border-color:#fff;font-size:44px;padding:4px 30px;letter-spacing:.08em}
/* v1.8.136 BESTELLT (g): "UI fuers Auto kann komplett ausgeblendet werden": in der Big-Five-Fahrt kein Rundenkasten und kein Tacho-Block
   (Tempo, Gang, Drehzahl); Aussage und Tor-Schilder bleiben, ebenso Zuruecksetzen/Beenden (Knopfleiste, Esc) und die Touch-Flaechen. */
body.ml-b5-faehrt .vf-hud,body.ml-b5-faehrt .vf-acc,body.ml-b5-faehrt .vf-kamfrei{display:none!important}
.ml-b5-zug{margin:14px 0}
.ml-b5-kopf{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.ml-b5-balken{position:relative;height:16px;border-radius:8px;background:#1c2633;margin:6px 0 4px}
.ml-b5-band{position:absolute;top:0;bottom:0;border-radius:8px;background:#3f6fb5}
.ml-b5-mitte{position:absolute;left:50%;top:-3px;bottom:-3px;width:1px;background:#9aa7b4}
.ml-b5-punkt{position:absolute;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff;border:2px solid #c8102e}
/* Niedrige Schirme (Handy quer, 915x412): kompakte Schrift unten am Rand, klar getrennt von den Toren und Touch-Flaechen */
@media (max-height:520px){.ml-b5-tafel{bottom:max(6px,env(safe-area-inset-bottom));padding:4px 12px 5px}.ml-b5-gross{font-size:clamp(14px,min(3.4vw,4.8vh),19px);margin:0 0 1px}.ml-b5-klein{font-size:12px;line-height:1.25}.ml-b5-skala{font-size:11px}.ml-b5-ok,.ml-b5-weh{font-size:14px}}
@media (max-width:600px){.ml-hud{top:56px;font-size:13px}.ml-karte h1.ml-motto{font-size:22px}.ml-b5-tafel{width:94vw;padding:6px 10px 8px}}
@media (max-width:480px){.ml-karte h1{font-size:21px}.ml-kopf{padding:10px 12px}}
`;
  function mlAufbauen() {
    if ($('ml-app')) return;
    const st = document.createElement('style');
    st.textContent = ML_CSS + MLW_CSS;
    document.head.appendChild(st);
    const app = document.createElement('div');
    app.id = 'ml-app';
    app.setAttribute('data-i18n-skip', '');
    document.body.appendChild(app);
    app.addEventListener('click', mlKlick);
    app.addEventListener('input', mlEingabe);
    app.addEventListener('change', mlEingabe);
    mlwAufbauen(app);
    const hud = document.createElement('div');
    hud.className = 'ml-hud';
    hud.id = 'ml-hud';
    hud.setAttribute('data-i18n-skip', '');
    hud.hidden = true;
    document.body.appendChild(hud);
    document.body.classList.add('ml-edition');
    document.title = 'ManyLaps';
  }
  // Ausserhalb der Fahrt ist es still (BESTELLT: "After the 3 laps, i hear a synthetic car sound"): der Motorklang der App
  // lief nach dem Ende der Fahrt als kuenstlicher Ton weiter. Auf den Studienseiten wird die Tonausgabe angehalten.
  function mlTonAus() {
    try { if (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'running' && !VF.aktiv) audioCtx.suspend(); } catch (e) { /* ohne Ton */ }
  }
  function mlTonAn() {
    try { if (typeof audioCtx !== 'undefined' && audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { /* ohne Ton */ }
  }
  function mlZeigen(an) {
    const a = $('ml-app'); if (a) a.hidden = !an;
    document.body.classList.toggle('ml-faehrt', !an);
    if (an) mlTonAus(); else mlTonAn();
  }

  // Regler 0 bis 100: Einschaetzung (Studie 1) oder Gefallen am Auto (Studie 5).
  function mlReglerArt() {
    if (ml && ml.schritt === 'gefallen') return { frage: 'Wie gern fährst du dein Auto?', skala: ['0<br>' + mlEsc(t('gar nicht gern')), '50<br>' + mlEsc(t('mittel')), '100<br>' + mlEsc(t('sehr gern'))], wert: (p) => mlT('{p} von 100', { p }) };
    return { frage: 'Wie gut fährst du auf dieser Strecke im Vergleich zu den anderen Teilnehmenden?',
             skala: ['0%<br>' + mlEsc(t('schlechter als alle')), '50%<br>' + mlEsc(t('durchschnittlich')), '100%<br>' + mlEsc(t('besser als alle'))],
             wert: (p) => mlT('Ich fahre besser als {p} % der anderen.', { p }) };
  }
  function mlRegler(wert, id) {
    const neu = wert === null || wert === undefined, art = mlReglerArt();
    return '<div class="ml-regler' + (neu ? ' ml-neu' : '') + '" id="' + id + '-box"><input type="range" min="0" max="100" step="1" id="' + id + '" value="' + (neu ? 50 : wert) + '" aria-label="' + mlEsc(t(art.frage)) + '"></div>'
      + '<div class="ml-skala"><span>' + art.skala[0] + '</span><span style="text-align:center">' + art.skala[1] + '</span><span style="text-align:right">' + art.skala[2] + '</span></div>'
      + '<div class="ml-wert" id="' + id + '-wert">' + (neu ? '<span class="ml-leise">' + mlEsc(t('Bitte den Regler bewegen.')) + '</span>' : mlEsc(art.wert(wert))) + '</div>';
  }
  function mlBahnSvg() {
    try {
      const tiles = codeToTrack(ML_STRECKE).tiles;
      const merk = trackRotationDeg;
      trackRotationDeg = 0;
      try { return renderTrackPreview(tiles, null, { detailed: true, echt: true, ohneLinie: true }).html; } finally { trackRotationDeg = merk; }
    } catch (e) { return ''; }
  }
  // Ergebnistabelle eines Durchgangs (nach der Studie und unter "Meine Ergebnisse").
  function mlErgebnisHtml(r) {
    if (r.studie === 'bigfive') return mlB5ErgebnisHtml(r);
    const runden = r.runden_ms || [], beste = r.beste_ms, zeile = (a, b) => '<tr><td>' + a + '</td><td>' + b + '</td></tr>';
    let h = '<table class="ml-tab"><tbody>'
      + zeile(mlEsc(t('Auto')), '<img class="ml-auto-klein" src="' + mlEsc(vfVorschauUrl(r.auto || 'v5r')) + '" alt="' + mlEsc(mlAutoName(r.auto || 'v5r')) + '">');
    if (r.studie === 'gegner') h += zeile(mlEsc(t('Du bist gefahren')), mlEsc(t(r.bedingung === 'gegner' ? 'mit Gegner' : 'allein')));
    if (r.studie === 'wahl') {
      h += zeile(mlEsc(t('Dein Auto war')), mlEsc(t(r.bedingung === 'zugelost' ? 'zugelost' : 'selbst gewählt')))
        + zeile(mlEsc(t('Wie gern du es fährst')), mlEsc(mlT('{p} von 100', { p: r.gefallen })))
        + zeile(mlEsc(t('Tausch angeboten')), mlEsc(t(r.tausch ? 'getauscht' : 'behalten')));
    }
    if (r.studie === 'ziel') h += zeile(mlEsc(t('Zielzeit')), r.ziel_s ? mlZeit(r.ziel_s * 1000) : mlEsc(t('keine (Gib dein Bestes)')));
    h += '<tr class="ml-leise"><td>' + mlEsc(t('Übungsrunde')) + '</td><td>' + mlZeit(r.uebung_ms) + '</td></tr>'
      + runden.map((ms, i) => '<tr' + (ms === beste ? ' class="ml-beste"' : '') + '><td>' + mlEsc(mlT('Runde {n}', { n: i + 1 })) + '</td><td>' + mlZeit(ms) + '</td></tr>').join('')
      + zeile('<b>' + mlEsc(t('Beste Runde')) + '</b>', '<b>' + mlZeit(beste) + '</b>')
      + zeile(mlEsc(t('Mittel der drei Runden')), mlZeit(r.mittel_ms));
    if (r.studie === 'anker') {
      h += zeile(mlEsc(mlT('Frage: schneller oder langsamer als {x} s?', { x: r.anker_s })), mlEsc(t(r.anker_antwort === 'schneller' ? 'Schneller' : 'Langsamer')))
        + zeile(mlEsc(t('Deine Schätzung')), mlZeit((r.schaetzung_s || 0) * 1000))
        + zeile(mlEsc(t('Abweichung')), (beste && r.schaetzung_s ? ((r.schaetzung_s * 1000 - beste) / 1000).toLocaleString(mlSpr(), { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'always' }) + ' s' : t('keine')));
    } else if (r.studie === 'ziel') {
      if (r.ziel_s) h += zeile(mlEsc(t('Ziel erreicht')), mlEsc(mlT('in {k} von {m} Runden', { k: runden.filter((ms) => ms <= r.ziel_s * 1000).length, m: runden.length })));
    } else if (r.studie === 'btae' || !r.studie) {
      h += zeile(mlEsc(t('Deine Einschätzung vorher')), mlEsc(mlT('besser als {p} %', { p: r.einschaetzung_vorher })))
        + zeile(mlEsc(t('Deine Einschätzung nachher')), mlEsc(mlT('besser als {p} %', { p: r.einschaetzung_nachher })));
    }
    h += '</tbody></table>';
    if (r.studie === 'btae' || !r.studie) h += '<p class="ml-leise">' + mlEsc(t('Wie viele tatsächlich langsamer waren, siehst du hier, sobald die Studie mit Ethikvotum läuft. Im Testbetrieb gibt es noch keinen Vergleich.')) + '</p>';
    return h;
  }
  function mlErklaerung(r) {
    if (r.studie === 'bigfive') return t('Die Psychologie beschreibt die Persönlichkeit oft mit fünf großen Eigenschaften: Extraversion, Verträglichkeit, Gewissenhaftigkeit, Neurotizismus und Offenheit (hier als Intellekt und Vorstellungskraft). Diese Studie prüft, ob man einen kurzen Fragebogen auch fahrend beantworten kann. Die Probefahrt zeigt, ob die Tore so getroffen werden, wie man es wollte.');
    if (r.studie === 'anker') return mlT('Die Frage nach {x} Sekunden war ein Anker: Manche bekamen eine niedrige Zahl, manche eine hohe. Viele Studien zeigen, dass eine solche Zahl spätere Schätzungen in ihre Richtung zieht, auch wenn sie zufällig ist. Diese Studie prüft, ob das auch für die eigene Rundenzeit gilt.', { x: r.anker_s });
    if (r.studie === 'ziel') return t('Ein genaues, schweres Ziel führt oft zu besseren Leistungen als die Bitte, sein Bestes zu geben. Das zeigen viele Studien zur Zielsetzung. Manche bekamen hier eine Zielzeit aus ihrer Übungsrunde, manche nicht. Diese Studie prüft, ob ein Ziel auch im Rennspiel schneller macht.');
    if (r.studie === 'wahl') return t('In einer bekannten Studie von 1975 wollten Leute ein selbst gewähltes Lotterielos viel teurer verkaufen als ein zugeteiltes, obwohl jedes Los dieselbe Chance hatte. Neuere Studien bezweifeln die Erklärung. Hier fahren alle Autos gleich. Diese Studie prüft, ob die eigene Wahl trotzdem ändert, wie gern man ein Auto fährt und ob man es eintauscht.');
    if (r.studie === 'gegner') return t('Fährt man schneller, wenn ein anderes Auto mitfährt? Schon 1898 fiel auf, dass Radfahrer mit Schrittmacher oder Gegner schneller waren als allein. Diese Studie vergleicht die Rundenzeiten von Spielern, die allein fahren, mit denen von Spielern mit Gegner.');
    return t('Die meisten Menschen halten sich für bessere Fahrerinnen und Fahrer als der Durchschnitt. Alle können damit nicht recht haben: Höchstens die Hälfte einer Gruppe kann besser sein als die Person in der Mitte. Man nennt das den Better-than-average-Effekt. Diese Studie prüft, ob es ihn auch im virtuellen Rennspiel gibt und ob sich die Einschätzung nach dem Fahren ändert.');
  }
  function mlStudie() { return ML_STUDIEN.find((x) => x.id === ml.studie) || ML_STUDIEN.find((x) => x.id === 'btae'); }
  // Naechster Schritt der Studie nach dem Schritt "von" (bei den Fahrten nach UEBUNG bzw. MESSUNG).
  function mlNaechster(von) { const ab = mlStudie().ablauf; const i = ab.indexOf(von); return i >= 0 ? ab[i + 1] : null; }
  function mlDatum(iso) { try { return new Date(iso).toLocaleDateString(mlSpr(), { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }

  function mlZeichnen() {
    const app = $('ml-app');
    if (!app) return;
    if (!ml) ml = mlNeu();
    const spr = mlSpr();
    app.setAttribute('lang', spr);
    let h = '<div class="ml-kopf"><span class="ml-name">MANYLAPS</span><span class="ml-wip">WIP</span>'
      + '</div>'
      + '<div class="ml-test"><b>' + mlEsc(t('Testbetrieb')) + ':</b> ' + mlEsc(t('Es werden keine Daten gesendet. Alles bleibt auf diesem Gerät.')) + '</div>'
      + '<div class="ml-karte">';
    const s = ml.schritt, prof = mlProfil();
    const zurUebersicht = '<button type="button" data-ml="portal">' + mlEsc(t('Zur Übersicht')) + '</button>';
    const zurueck = '<button type="button" data-ml="zurueck">' + mlEsc(t('Zurück')) + '</button>';
    if (s === 'speicher') {
      h += '<h1>ManyLaps</h1><p>' + mlEsc(t('Der Speicher dieses Browsers lässt sich nicht abtrennen. Deshalb startet ManyLaps nicht.')) + '</p>';
    } else if (s === 'portal' && !prof) {
      h += '<h1 class="ml-motto">' + mlEsc(t('ManyLaps: Spiel ein virtuelles Rennspiel für die Wissenschaft!')) + '</h1>'
        + '<p>' + mlEsc(t('ManyLaps wiederholt bekannte Befunde der Psychologie. Jede Studie dauert ein paar Minuten und findet in einem virtuellen Rennspiel statt.')) + '</p>'
        + '<p>ManyLaps is citizen science: you take part in a study, and afterwards you find out what it was about, how researchers work with the data and what we really know.</p>'
        + '<h2>' + mlEsc(t('Bevor es losgeht')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(t('Diese Angaben machst du nur einmal. Sie gelten für alle Studien.')) + '</p>'
        + '<h2>' + mlEsc(t('Einwilligung')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(t('Platzhalter: Der endgültige Text kommt mit dem Ethikvotum.')) + '</p><ul>'
        + ['Die Teilnahme ist freiwillig. Du musst mindestens 18 Jahre alt sein.', 'Du kannst jederzeit aufhören. Das hat keine Nachteile für dich.',
           'Gespeichert werden Alter, Geschlecht, deine Antworten, deine Rundenzeiten und das Eingabegerät. Dazu kommt ein zufälliger Code, aber nicht dein Name.',
           'Im Testbetrieb wird nichts gesendet. Deine Daten bleiben nur auf diesem Gerät, und du kannst sie hier löschen.',
           'Before a study we do not tell you everything. After each study you can find out what it was about. Please play first and read afterwards.']
          .map((z) => '<li>' + mlEsc(t(z)) + '</li>').join('') + '</ul>'
        + '<p><b>' + mlEsc(t('Kontakt')) + ':</b> ' + mlEsc(t('folgt')) + '</p>'
        + '<label class="ml-haken"><input type="checkbox" id="ml-18"' + (ml.volljaehrig ? ' checked' : '') + '><span>' + mlEsc(t('Ich bin mindestens 18 Jahre alt.')) + '</span></label>'
        + '<label class="ml-haken"><input type="checkbox" id="ml-ok"' + (ml.einwilligung ? ' checked' : '') + '><span>' + mlEsc(t('Ich habe den Text gelesen und mache freiwillig mit.')) + '</span></label>'
        + '<div class="ml-zeile"><label for="ml-alter">' + mlEsc(t('Alter')) + '</label><input type="number" id="ml-alter" min="18" max="99" step="1" inputmode="numeric" style="width:100px" value="' + mlEsc(ml.alter) + '"></div>'
        + '<div class="ml-zeile"><label for="ml-geschlecht">' + mlEsc(t('Geschlecht')) + '</label><select id="ml-geschlecht"><option value="">' + mlEsc(t('Bitte wählen')) + '</option>'
        + ML_GESCHLECHT.map((g) => '<option value="' + g[0] + '"' + (ml.geschlecht === g[0] ? ' selected' : '') + '>' + mlEsc(t(g[1])) + '</option>').join('') + '</select></div>'
        + '<p class="ml-hinweis" id="ml-hinweis"></p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="profil" id="ml-weiter">' + mlEsc(t('Speichern und weiter')) + '</button></div>';
    } else if (s === 'portal') {
      const g = ML_GESCHLECHT.find((x) => x[0] === prof.geschlecht);
      h += '<h1 class="ml-motto">' + mlEsc(t('ManyLaps: Spiel ein virtuelles Rennspiel für die Wissenschaft!')) + '</h1>'
        + '<p>' + mlEsc(t('ManyLaps wiederholt bekannte Befunde der Psychologie. Jede Studie dauert ein paar Minuten und findet in einem virtuellen Rennspiel statt.')) + '</p>'
        + '<p>ManyLaps is citizen science: you take part in a study, and afterwards you find out what it was about, how researchers work with the data and what we really know.</p>'
        + '<h2>' + mlEsc(t('Studien')) + '</h2>'
        + ML_STUDIEN.map((st) => {
          const erst = mlErster(st.id);
          return '<div class="ml-studie" data-studie="' + st.id + '">'
            + (st.bild ? '<img class="ml-studie-bild" src="' + mlEsc(st.bild) + '" alt="" loading="lazy">' : '')
            + '<h3>' + mlEsc(t(st.titel)) + '</h3>'
            + '<p>' + mlEsc(t(st.text)) + '</p>'
            + '<p class="ml-leise">' + mlEsc(mlT('etwa {n} Minuten', { n: st.dauer })) + '. '
            + mlEsc(erst ? mlT('Gespielt am {d}', { d: mlDatum(erst.zeit) }) : t('Noch nicht gespielt')) + '.</p>'
            + '<div class="ml-knoepfe">' + mlwKartenKnoepfe(st.id) + '</div></div>';
        }).join('') + mlwPortalHtml()
        + '<h2>' + mlEsc(t('Deine Angaben')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(mlT('{a} Jahre, {g}. Dein Code: {c}', { a: prof.alter, g: t(g ? g[1] : 'keine Angabe'), c: prof.code })) + '</p>'
        + (ml.loeschen ? '<p class="ml-hinweis">' + mlEsc(t('Wirklich alles löschen? Dazu nochmal tippen.')) + '</p>' : '')
        + '<div class="ml-knoepfe"><button type="button" class="ml-warn" data-ml="loeschen">' + mlEsc(t('Alle meine Daten löschen')) + '</button></div>';
    } else if (s === 'meine') {
      const st = mlStudie(), r = mlErster(st.id);
      h += '<h1>' + mlEsc(t(st.titel)) + '</h1><h2>' + mlEsc(t('Meine Ergebnisse')) + '</h2>'
        + (r ? mlErgebnisHtml(r) + mlwEinladung(st.id) : '<p>' + mlEsc(t('Noch nicht gespielt')) + '</p>')
        + '<div class="ml-knoepfe">' + zurUebersicht + '</div>';
    } else if (s === 'wissen' || s === 'vorab' || s === 'seite') {
      h += '<div class="mlw">' + mlwHtml() + '</div>';   // Lernteil (98y-4-seiten.js)
    } else if (s === 'auto' && ml.studie === 'wahl' && ml.bedingung === 'zugelost') {
      h += '<h1>' + mlEsc(t('Dein Auto')) + '</h1><p>' + mlEsc(t('Dein Auto wurde ausgelost. Alle Autos fahren genau gleich, nur das Aussehen ist anders.')) + '</p>'
        + '<img class="ml-auto-gross" id="ml-auto-los" src="' + mlEsc(vfVorschauUrl(ml.auto)) + '" alt="' + mlEsc(mlAutoName(ml.auto)) + '">'
        + '<div class="ml-knoepfe">' + zurUebersicht + '<button type="button" class="ml-los" data-ml="weiter">' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'auto') {
      h += '<h1>' + mlEsc(t('Dein Auto')) + '</h1><p>' + mlEsc(t('Wähle ein Modell. Alle Autos fahren genau gleich, nur das Aussehen ist anders.')) + '</p>'
        // BESTELLT: "Do not show the names of the cars in manylaps, only the pictures as a grid" (der Name bleibt nur fuer Screenreader).
        + '<div class="ml-autos" role="group">' + ML_AUTOS.map((id) => '<button type="button" data-ml-auto="' + id + '" aria-pressed="' + (id === ml.auto) + '" aria-label="' + mlEsc(mlAutoName(id)) + '"' + (id === ml.auto ? ' class="ml-an"' : '') + '>'
          + '<img src="' + mlEsc(vfVorschauUrl(id)) + '" alt="" loading="lazy"></button>').join('') + '</div>'
        + '<div class="ml-knoepfe">' + zurUebersicht + '<button type="button" class="ml-los" data-ml="weiter">' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'steuerung') {
      h += '<h1>' + mlEsc(t('Die Strecke und die Steuerung')) + '</h1>'
        + '<div class="ml-bahn" data-i18n-skip>' + mlBahnSvg() + '</div>'
        + '<p>' + mlEsc(t('Alle fahren dieselbe Strecke, trocken und bei Tag, allein auf der Bahn.')) + '</p><ul>'
        + ['Tastatur: Pfeiltasten (hoch Gas, runter Bremse, links und rechts lenken).', 'Gamepad: linker Stick lenkt, rechter Trigger Gas, linker Trigger Bremse.',
           'Touch: linke Fläche lenkt, rechte Fläche Gas (oben) und Bremse (unten).'].map((z) => '<li>' + mlEsc(t(z)) + '</li>').join('') + '</ul>'
        + '<p>' + mlEsc(t('Die Uhr startet, wenn du zum ersten Mal über Start und Ziel fährst. Kommst du von der Bahn ab, bringt dich der Knopf „Zurücksetzen“ zurück.')) + '</p>'
        + '<p><b>' + mlEsc(t('Zuerst kommt eine Übungsrunde. Sie zählt nicht.')) + '</b></p>'
        + '<div class="ml-knoepfe">' + zurueck + '<button type="button" class="ml-los" data-ml="uebung">' + mlEsc(t('Übungsrunde starten')) + '</button></div>';
    } else if (s === 'b5-info') {
      h += '<h1>' + mlEsc(t('Fünf Tore, eine Antwort')) + '</h1>'
        + ['Du fährst durch einen langen, geraden Korridor. Vor dir stehen immer fünf Tore nebeneinander: links Tor 1, rechts Tor 5.',
           'Zuerst eine kurze Probefahrt mit drei Toren: Fahr durch die Tore, die unten angezeigt werden.',
           'Dann kommen 20 Aussagen über dich. Fahr durch das Tor, das zu deiner Antwort passt: 1 heißt stimme gar nicht zu, 5 heißt stimme voll zu.',
           'Am Ende fährst du durch ein großes grünes Zieltor.'].map((z) => '<p>' + mlEsc(t(z)) + '</p>').join('')
        + '<p><b>' + mlEsc(t('Lass dir Zeit. Du kannst jederzeit bremsen und anhalten. Fährst du an den Toren vorbei, kommt dieselbe Frage noch einmal.')) + '</b></p><ul>'
        + ['Tastatur: Pfeiltasten (hoch Gas, runter Bremse, links und rechts lenken).', 'Gamepad: linker Stick lenkt, rechter Trigger Gas, linker Trigger Bremse.',
           'Touch: linke Fläche lenkt, rechte Fläche Gas (oben) und Bremse (unten).'].map((z) => '<li>' + mlEsc(t(z)) + '</li>').join('') + '</ul>'
        + '<div class="ml-knoepfe">' + zurueck + '<button type="button" class="ml-los" data-ml="b5">' + mlEsc(t('Probefahrt starten')) + '</button></div>';
    } else if (s === 'vorher' || s === 'nachher') {
      const w = s === 'vorher' ? ml.vorher : ml.nachher;
      h += '<h1>' + mlEsc(t('Deine Einschätzung')) + '</h1>'
        + (s === 'nachher' ? '<p><b>' + mlEsc(t('Und jetzt, nach den gewerteten Runden?')) + '</b></p>' : '')
        + '<p style="font-size:18px">' + mlEsc(t('Wie gut fährst du auf dieser Strecke im Vergleich zu den anderen Teilnehmenden?')) + '</p>'
        + '<p class="ml-leise">' + mlEsc(t('Stell ein, wie viel Prozent der anderen schlechter fahren als du. 50 % heißt genau durchschnittlich.')) + '</p>'
        + mlRegler(w, 'ml-regler')
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="weiter" id="ml-weiter"' + (w === null ? ' disabled' : '') + '>' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'gefallen') {
      h += '<h1>' + mlEsc(t('Dein Auto')) + '</h1>'
        + '<img class="ml-auto-gross" src="' + mlEsc(vfVorschauUrl(ml.auto)) + '" alt="' + mlEsc(mlAutoName(ml.auto)) + '">'
        + '<p style="font-size:18px">' + mlEsc(t('Wie gern fährst du dein Auto?')) + '</p>'
        + '<p class="ml-leise">' + mlEsc(t('Stell es auf dem Regler ein.')) + '</p>'
        + mlRegler(ml.gefallen, 'ml-regler')
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="weiter" id="ml-weiter"' + (ml.gefallen === null ? ' disabled' : '') + '>' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'tausch') {
      h += '<h1>' + mlEsc(t('Ein Angebot')) + '</h1>'
        + '<img class="ml-auto-gross" src="' + mlEsc(vfVorschauUrl(ml.auto)) + '" alt="' + mlEsc(mlAutoName(ml.auto)) + '">'
        + '<p style="font-size:18px">' + mlEsc(t('Bevor die gewerteten Runden beginnen: Möchtest du dein Auto gegen ein zufälliges anderes tauschen?')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="tausch" data-wert="behalten">' + mlEsc(t('Behalten')) + '</button>'
        + '<button type="button" class="ml-los" data-ml="tausch" data-wert="tauschen">' + mlEsc(t('Tauschen')) + '</button></div>';
    } else if (s === 'anker') {
      h += '<h1>' + mlEsc(t('Eine Frage vorab')) + '</h1>'
        + '<p style="font-size:18px">' + mlEsc(mlT('Wird deine beste der drei gewerteten Runden schneller oder langsamer als {x} Sekunden?', { x: ml.anker_s })) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="anker" data-wert="schneller">' + mlEsc(t('Schneller')) + '</button>'
        + '<button type="button" class="ml-los" data-ml="anker" data-wert="langsamer">' + mlEsc(t('Langsamer')) + '</button></div>';
    } else if (s === 'schaetzung') {
      h += '<h1>' + mlEsc(t('Deine Schätzung')) + '</h1>'
        + '<p style="font-size:18px">' + mlEsc(t('Wie viele Sekunden wird deine beste der drei gewerteten Runden dauern?')) + '</p>'
        + '<div class="ml-zeile"><input type="text" id="ml-schaetzung" inputmode="decimal" autocomplete="off" style="width:140px" value="' + mlEsc(ml.schaetzung_s === null ? '' : ml.schaetzung_s) + '"><span>' + mlEsc(t('Sekunden')) + '</span></div>'
        + '<p class="ml-hinweis" id="ml-hinweis"></p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="weiter" id="ml-weiter"' + (ml.schaetzung_s === null ? ' disabled' : '') + '>' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'messung-info') {
      h += '<h1>' + mlEsc(t('Jetzt drei gewertete Runden')) + '</h1>'
        + (ml.studie === 'gegner' ? '<p><b>' + mlEsc(t(ml.bedingung === 'gegner' ? 'Ein zweites Auto fährt mit.' : 'Du fährst die drei Runden allein.')) + '</b></p>' : '')
        + (ml.studie === 'ziel' && ml.ziel_s ? '<h2>' + mlEsc(t('Dein Ziel')) + '</h2><p style="font-size:18px"><b id="ml-ziel">' + mlEsc(mlT('Fahr jede der drei Runden in {x} Sekunden oder schneller.', { x: ml.ziel_s })) + '</b></p>'
            + '<p class="ml-leise">' + mlEsc(t('Das sind 10 % weniger als deine Übungsrunde.')) + '</p>' : '')
        + (ml.studie === 'ziel' && !ml.ziel_s ? '<p style="font-size:18px"><b id="ml-ziel">' + mlEsc(t('Gib dein Bestes.')) + '</b></p>' : '')
        + (ml.studie === 'wahl' && ml.tausch ? '<p>' + mlEsc(t('Du fährst jetzt dieses Auto.')) + '</p><img class="ml-auto-gross" src="' + mlEsc(vfVorschauUrl(ml.auto)) + '" alt="' + mlEsc(mlAutoName(ml.auto)) + '">' : '')
        + '<p>' + mlEsc(t('Fahr so schnell, wie du sicher kannst. Alle drei Runden zählen.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="messung">' + mlEsc(t('Gewertete Runden starten')) + '</button></div>';
    } else if (s === 'abbruch') {
      h += '<h1>' + mlEsc(ml.fahrt && ml.fahrt.art === 'b5' ? t('Die Big Five im Auto') : ml.fahrt && ml.fahrt.art === 'uebung' ? t('Übungsrunde') : t('Jetzt drei gewertete Runden')) + '</h1>'
        + '<p>' + mlEsc(t('Die Fahrt wurde beendet, bevor alle Runden gefahren waren.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="nochmal">' + mlEsc(t('Nochmal fahren')) + '</button>'
        + '<button type="button" data-ml="portal">' + mlEsc(t('Studie abbrechen')) + '</button></div>';
    } else if (s === 'startfehler') {
      h += '<p>' + mlEsc(t('Die Fahrt ließ sich nicht starten. Dieses Gerät oder dieser Browser kann vielleicht kein WebGL.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="nochmal">' + mlEsc(t('Nochmal fahren')) + '</button>'
        + '<button type="button" data-ml="portal">' + mlEsc(t('Studie abbrechen')) + '</button></div>';
    } else if (s === 'ergebnis') {
      const r = ml.rec || {};
      h += '<h1>' + mlEsc(t('Deine Ergebnisse')) + '</h1>'
        + (r.gewertet === false ? '<p class="ml-hinweis">' + mlEsc(MLW_GRUND[ml.grund] || MLW_GRUND.schon) + '</p>' : '')
        + mlErgebnisHtml(r)
        + '<h2>' + mlEsc(t('Worum es ging')) + '</h2>'
        + '<p>' + mlEsc(mlErklaerung(r)) + '</p>' + mlwEinladung(r.studie || 'btae')
        + '<div class="ml-knoepfe"><button type="button" data-ml="portal">' + mlEsc(t('Zur Übersicht')) + '</button></div>';
    }
    h += '</div><div class="ml-fuss">' + mlEsc(mlT('ManyLaps {v}. Auf Grundlage von OmegaSim {o} (AGPL-3.0).', { v: ML_VERSION, o: mlOmegaVersion() }))
      + ' <a href="https://github.com/LukasRoeseler/btsr" target="_blank" rel="noopener noreferrer">' + mlEsc(t('Quelltext')) + '</a></div>';
    app.innerHTML = h;
    mlwBilderMalen(app);
    mlPruefen();
    mlTonAus();
  }

  // Formularpruefung (Angaben im Portal): Weiter nur, wenn alles da ist.
  function mlPruefen() {
    const b = $('ml-weiter'), hin = $('ml-hinweis');
    if (b && ml && ml.schritt === 'schaetzung') {
      const v = parseFloat(String(($('ml-schaetzung') || {}).value || '').replace(',', '.'));
      const ok = v >= 5 && v <= 600;
      ml.schaetzung_s = ok ? Math.round(v * 10) / 10 : null;
      b.disabled = !ok;
      if (hin) hin.textContent = ok || !($('ml-schaetzung') || {}).value ? '' : t('Bitte eine Zahl zwischen 5 und 600 eintragen.');
      return;
    }
    if (!b || !ml || ml.schritt !== 'portal') return;
    ml.volljaehrig = !!($('ml-18') || {}).checked;
    ml.einwilligung = !!($('ml-ok') || {}).checked;
    const a = parseInt(($('ml-alter') || {}).value, 10);
    ml.alter = Number.isFinite(a) ? a : '';
    ml.geschlecht = ($('ml-geschlecht') || {}).value || '';
    let fehlt = '';
    if (!ml.volljaehrig || !ml.einwilligung) fehlt = t('Bitte beide Punkte bestätigen.');
    else if (!(a >= 18 && a <= 99)) fehlt = t('Alter zwischen 18 und 99 eintragen.');
    else if (!ml.geschlecht) fehlt = t('Geschlecht wählen (auch „keine Angabe“ geht).');
    b.disabled = !!fehlt;
    if (hin) hin.textContent = fehlt;
  }
  function mlEingabe(ev) {
    if (ev.target && mlwEingabe(ev.target)) return;
    if (ev.target && ev.target.id === 'ml-regler') {
      const v = Math.round(+ev.target.value);
      if (ml.schritt === 'vorher') ml.vorher = v; else if (ml.schritt === 'nachher') ml.nachher = v; else if (ml.schritt === 'gefallen') ml.gefallen = v;
      const box = $('ml-regler-box'); if (box) box.classList.remove('ml-neu');
      const w = $('ml-regler-wert'); if (w) w.textContent = mlReglerArt().wert(v);
      const b = $('ml-weiter'); if (b) b.disabled = false;
      return;
    }
    mlPruefen();
  }
  const ML_VORHER = { steuerung: 'auto', 'b5-info': 'auto' };
  function mlZufall(n) {
    try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; } catch (e) { return Math.floor(Math.random() * n); }
  }
  function mlStudieBeginnen(id) {
    const prof = mlProfil();
    const neu = mlNeu();
    Object.assign(neu, { schritt: 'auto', studie: id, alter: prof.alter, geschlecht: prof.geschlecht, auto: ml && ml.auto ? ml.auto : 'v5r' });
    ml = neu;
    const st = mlStudie();
    if (st.bedingungen) ml.bedingung = st.bedingungen[mlZufall(st.bedingungen.length)];
    if (st.id === 'wahl' && ml.bedingung === 'zugelost') ml.auto = ML_AUTOS[mlZufall(ML_AUTOS.length)];
  }
  // Tausch in Studie 5: ein zufaelliges anderes Modell.
  function mlTauschen() {
    const andere = ML_AUTOS.filter((id) => id !== ml.auto);
    ml.auto_vorher = ml.auto;
    ml.auto = andere[mlZufall(andere.length)];
  }
  // Zum naechsten Schritt; vor dem Ergebnis wird gespeichert. Der Anker entsteht aus der Uebungsrunde.
  function mlWeiterZu(naechster) {
    if (naechster === 'ergebnis') mlSpeichern();
    if (naechster === 'anker') ml.anker_s = Math.max(5, Math.round((ml.uebung[0] || 60000) / 1000 * (ML_ANKER[ml.bedingung] || 1)));
    if (naechster === 'messung-info' && ml.studie === 'ziel') ml.ziel_s = ml.bedingung === 'ziel' ? Math.max(5, Math.round((ml.uebung[0] || 60000) / 1000 * ML_ZIEL_FAKTOR)) : null;
    ml.schritt = naechster || 'portal';
  }
  function mlKlick(ev) {
    const au = ev.target.closest('[data-ml-auto]');
    if (au) { ml.auto = au.dataset.mlAuto; mlZeichnen(); return; }
    const w = ev.target.closest('[data-mlw]');
    if (w) { mlwKlick(w); return; }
    const b = ev.target.closest('[data-ml]');
    if (!b || b.disabled) return;
    const a = b.dataset.ml;
    if (a !== 'loeschen') ml.loeschen = false;
    if (a === 'profil') {
      mlPruefen();
      if (b.disabled) return;
      mlSchreiben(ML_PROFIL_STORE, { code: mlCode(), alter: ml.alter, geschlecht: ml.geschlecht, volljaehrig: true, einwilligung: true, zeit: new Date().toISOString() });
      ml.schritt = 'portal';
    } else if (a === 'start') mlStudieBeginnen(b.dataset.studie);
    else if (a === 'meine') { ml.schritt = 'meine'; ml.studie = b.dataset.studie; }
    else if (a === 'portal') { if (VF.aktiv) virtuellBeenden(); const auto = ml.auto; ml = mlNeu(); ml.auto = auto; }
    else if (a === 'loeschen') {
      if (!ml.loeschen) { ml.loeschen = true; }
      else { try { localStorage.removeItem(ML_STORE); localStorage.removeItem(ML_PROFIL_STORE); localStorage.removeItem(MLW_STORE); } catch (e) { /* privat */ } ml = mlNeu(); mlw = mlwNeu(); }
    } else if (a === 'weiter') mlWeiterZu(mlNaechster(ml.schritt));
    else if (a === 'anker') { ml.anker_antwort = b.dataset.wert; mlWeiterZu(mlNaechster('anker')); }
    else if (a === 'tausch') { ml.tausch = b.dataset.wert === 'tauschen'; if (ml.tausch) mlTauschen(); mlWeiterZu(mlNaechster('tausch')); }
    else if (a === 'zurueck') ml.schritt = ML_VORHER[ml.schritt] || ml.schritt;
    else if (a === 'uebung') { mlFahrtStarten('uebung'); return; }
    else if (a === 'messung') { mlFahrtStarten('messung'); return; }
    else if (a === 'b5') { mlFahrtStarten('b5'); return; }
    else if (a === 'nochmal') { mlFahrtStarten(ml.fahrt ? ml.fahrt.art : 'uebung'); return; }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }

  // ---- Nur das Auto, keine Einstellungen (BESTELLT 01.12.2026) ----
  // "There should be no settings and it should only be one car, one track, one feeling, one weather, no tyre wear etc.
  // There shouldn't be any sounds except car sounds." Feste Werte der App (wie die Schnell-Einstellung "Einfach", dazu
  // ohne jede Ansage), und die Funktionen, die etwas anderes als das Auto hoeren lassen oder eine Einstellung aendern,
  // tun hier nichts. Die Ausgabe liefert ausserdem nur Klangdateien des Autos aus (editions/manylaps/klang.json).
  // v1.8.188 BESTELLT: "Speed and handling are still weird for manylaps" - auch Tankgewicht, Bremsfading, Reifenasymmetrie
  // und dreckige Luft abschalten (vorher blieb setting-fuelweight=1 bei 0 Verbrauch dauerhaft bei massFactor 1,30, also 30 %
  // Zusatzgewicht und entsprechend traege Beschleunigung/Bremse, dazu kalte/fadende Bremsen ueber die Runden).
  const ML_WERTE = { 'setting-announce': false, 'setting-announce-sektor': false, 'setting-announce-stand': false,
    'setting-announce-damage': false, 'setting-announce-fuel': false, 'setting-announce-tyre': false, 'setting-announce-rain': false,
    'setting-announce-pit': false, 'setting-announce-battery': false, 'setting-announce-battery-crit': false, 'amb-enable': false,
    'setting-fuel-drain': 0, 'setting-fuelweight': 0, 'setting-tyres': 0, 'setting-tyre-asym': false,
    'setting-brake-fade': false, 'setting-dirtyair': false,
    'setting-autoshift': true, 'setting-crash-schaden': false, 'setting-crash-damage': false,
    'sector-count': '1' };
  function mlWerteSetzen() {
    for (const [id, v] of Object.entries(ML_WERTE)) { try { presetSet(id, v); } catch (e) { /* fehlt in dieser Fassung */ } }
  }
  const mlNichts = () => false, mlLeer = () => Promise.resolve(null);
  // Ansagen, Glocken, Menue- und Signaltoene, Umgebung, Tutorialstimme, und ihr Laden.
  if (typeof playAnsageClip === 'function') playAnsageClip = mlNichts;
  if (typeof lapClipsSpielen === 'function') lapClipsSpielen = mlNichts;
  if (typeof ansage === 'function') ansage = mlNichts;
  if (typeof ansageSofort === 'function') ansageSofort = mlNichts;
  if (typeof speakLap === 'function') speakLap = mlNichts;
  if (typeof statusAnsageAusloesen === 'function') statusAnsageAusloesen = mlNichts;
  if (typeof playFuelWarning === 'function') playFuelWarning = mlNichts;
  if (typeof fuelPulse === 'function') fuelPulse = mlNichts;
  if (typeof spielerWechselTon === 'function') spielerWechselTon = mlNichts;
  if (typeof akkuKritischMelden === 'function') akkuKritischMelden = mlNichts;
  if (typeof startAnsageSprechen === 'function') startAnsageSprechen = mlNichts;
  if (typeof startAnsageVorwaermen === 'function') startAnsageVorwaermen = mlNichts;
  if (typeof startAmbienceBeds === 'function') startAmbienceBeds = mlNichts;
  if (typeof playAmbienceOneShot === 'function') playAmbienceOneShot = mlNichts;
  if (typeof scheduleAmbienceEvent === 'function') scheduleAmbienceEvent = mlNichts;
  if (typeof triggerLightning === 'function') triggerLightning = mlNichts;
  if (typeof ansagenPufferSpielen === 'function') ansagenPufferSpielen = mlNichts;
  if (typeof ansagenTextSpielen === 'function') ansagenTextSpielen = mlNichts;
  if (typeof rennstandSprechen === 'function') rennstandSprechen = mlNichts;
  if (typeof playRaceEndFanfare === 'function') playRaceEndFanfare = mlNichts;
  if (typeof playLetzteRundeGlocke === 'function') playLetzteRundeGlocke = mlNichts;
  if (typeof playLapChime === 'function') playLapChime = mlNichts;
  if (typeof playLapChimeUngueltig === 'function') playLapChimeUngueltig = mlNichts;
  if (typeof playTone === 'function') playTone = mlNichts;
  if (typeof tutSprechenEcht === 'function') tutSprechenEcht = mlNichts;
  if (typeof loadVoiceSamples === 'function') loadVoiceSamples = mlLeer;
  if (typeof loadAmbience === 'function') loadAmbience = mlLeer;
  if (typeof rennstandClipsLaden === 'function') rennstandClipsLaden = mlLeer;
  if (typeof zahlenClipsLaden === 'function') zahlenClipsLaden = mlLeer;
  if (typeof rennEreignisClipsLaden === 'function') rennEreignisClipsLaden = mlLeer;
  if (typeof tutClipsLaden === 'function') tutClipsLaden = mlLeer;
  // Ein Motorklang fuer alle Modelle (sie fahren auch gleich): der des Vulture V5.R.
  if (typeof vfMotorFest === 'function') vfMotorFest = () => 'c5r';
  // Einstellungen waehrend der Fahrt: Kamera, Wetter, Flagge/Box, Licht, Pad-Diagnose, Ruecksetz-Automatik, Knopfleiste.
  if (typeof vfKameraWechseln === 'function') vfKameraWechseln = mlNichts;
  if (typeof vfKameraTaste === 'function') vfKameraTaste = mlNichts;
  if (typeof vfWetterKnopf === 'function') vfWetterKnopf = mlNichts;
  if (typeof vfWetterEinmal === 'function') vfWetterEinmal = mlNichts;
  if (typeof vfFlagTaste === 'function') vfFlagTaste = mlNichts;
  if (typeof requestPitStop === 'function') requestPitStop = mlNichts;
  if (typeof vfPadDiagUmschalten === 'function') vfPadDiagUmschalten = mlNichts;
  if (typeof vfAutoResetUmschalten === 'function') vfAutoResetUmschalten = mlNichts;
  if (typeof vfTouchUmschalten === 'function') vfTouchUmschalten = mlNichts;
  if (typeof vfLeisteUmschalten === 'function') vfLeisteUmschalten = mlNichts;
  // Pad: auf den Studienseiten bedient es nicht das verdeckte OmegaSim-Menue; in der Fahrt beendet Options sie (wie Escape).
  const mlAppSichtbar = () => { const a = $('ml-app'); return !!(a && !a.hidden); };
  const mlNurFahrt = (f) => function () { if (mlAppSichtbar()) return false; return f.apply(this, arguments); };
  if (typeof konsolePadTitel === 'function') konsolePadTitel = mlNurFahrt(konsolePadTitel);
  if (typeof menuNavMove === 'function') menuNavMove = mlNurFahrt(menuNavMove);
  if (typeof menuNavActivate === 'function') menuNavActivate = mlNurFahrt(menuNavActivate);
  if (typeof menuNavAdjustPad === 'function') menuNavAdjustPad = mlNurFahrt(menuNavAdjustPad);
  if (typeof menuNavTabWechsel === 'function') menuNavTabWechsel = mlNurFahrt(menuNavTabWechsel);
  if (typeof menuNavOpenInfo === 'function') menuNavOpenInfo = mlNurFahrt(menuNavOpenInfo);
  if (typeof menuNavSeitwaerts === 'function') menuNavSeitwaerts = mlNurFahrt(menuNavSeitwaerts);
  if (typeof konsoleOptionsTaste === 'function') {
    const orig = konsoleOptionsTaste;
    konsoleOptionsTaste = function (gedrueckt) {
      if (VF.aktiv) return orig(gedrueckt);
      konsoleOptionsTaste.vorher = gedrueckt;
      return false;
    };
  }
  // Licht bleibt aus (Mittag; Dreieck und Licht-Knopf schalten es sonst um). Zaehlt nebenbei die Bilder der Fahrt: wer auf
  // einem langsamen Geraet ruckelnd faehrt, hat es schwerer (Ultra passt sich an, steht aber trotzdem im Datensatz).
  function mlLichtAus(jetzt) {
    if (!VF.aktiv) return;
    try { if (headlightsOn) headlightsOn = false; } catch (e) { /* ohne */ }
    const f = ml && ml.fahrt;
    if (f && jetzt && VF.pts && !VF.laedt) {
      if (f.bildT) { f.bilder = (f.bilder || 0) + 1; f.bildMs = (f.bildMs || 0) + Math.min(250, jetzt - f.bildT); }
      f.bildT = jetzt;
      f.stufe = typeof vfWacheStufe === 'function' ? vfWacheStufe() + ((VF.wache && VF.wache.klein) || 0) : null;   // 0.7.1: 0 = volle Guete, 1 einfachere Schatten, 2 bis 5 kleinere Aufloesung
    }
    requestAnimationFrame(mlLichtAus);
  }
  function mlBildrate(f) { ml.bilder_s = f && f.bildMs > 0 ? Math.round(1000 * f.bilder / f.bildMs) : null; ml.grafik_stufe = f && f.stufe !== undefined ? f.stufe : null; }

  // ---- Fahrt ----
  // Gleiche Bedingungen fuer alle: Fahrdaten des Vulture V5.R (OMEGA_PHYSIK) fuer jedes Modell, keine NPCs, kein Geist,
  // GT3-Fahrgefuehl, Automatik, Quality (mit Bildraten-Wache), Mittag, trocken, Asphalt, RoRe-Rasen, Originallack.
  function mlEinstellen(art) {
    mlWerteSetzen();
    const npcs = ml.studie === 'gegner' && ml.bedingung === 'gegner' && art === 'messung' ? 1 : 0;
    try {
      localStorage.setItem(VF_AUTO_STORE, ML_AUTOS.indexOf(ml.auto) >= 0 ? ml.auto : 'v5r');
      localStorage.setItem(VF_NPC_STORE, String(npcs));
      localStorage.setItem(VF_GEIST_STORE, 'aus');
      localStorage.setItem(VF_SCHALTUNG_STORE, 'auto');
      // ManyLaps 0.6.2: OmegaSim 1.8.203 hat die Vorgabe auf flache Randstreifen umgestellt (kein Rattern, kein Bildwackeln,
      // kein Controller-Brummen). 0.6.1 fuhr mit erhabenen Randsteinen; fuer vergleichbare Studien hier fest erhaben.
      if (typeof VF_RANDFLACH_STORE === 'string') localStorage.setItem(VF_RANDFLACH_STORE, 'erhaben');
    } catch (e) { /* Speicher */ }
    vfHandlingSetzen('gt3');
    vfGrafikSetzen('ultra');
    vfTageszeitSetzen('mittag');
    vfBahnSetzen('asphalt', false);   // BESTELLT: "The track texture should be the asphalt one"
    vfBodenSetzen('rore');
    vfLackSetzen('');
    if (typeof setWeather === 'function') { try { setWeather('dry'); } catch (e) { /* ohne */ } }
    vfNpcFest = npcs;
  }
  // Der Gegner ist immer ein Vulture V5.R (gleiches Modell, gleiche Fahrdaten, Motorklang ausgeliefert).
  try { VF_NPC_POOL.length = 0; VF_NPC_POOL.push('v5r'); } catch (e) { /* ohne */ }
  // ManyLaps 0.7.0: OmegaSim stellt das Auto seit 1.9.52 direkt HINTER die Linie (der Startplatz lag vorher davor). Die erste
  // Runde beginnt dann fast aus dem Stand und dauert rund 1,7 % laenger als in 0.6.2 (gemessen am 22.12.2026). Fuer die Studien
  // bleibt es wie bisher: das Auto steht ML_ANLAUF Streckenpunkte vor der Linie, mitten auf der Bahn. Mit Gegner stuende es in
  // OmegaSim versetzt; hier startet es in beiden Gruppen von Studie 3 am selben Ort, der Gegner steht daneben (wie in 0.6.2).
  const ML_ANLAUF = 15;
  // Der Gegner von Studie 3 faehrt fuer alle gleich und so wie in 0.6.2: er startet neben dem Spieler (Querlage neben), wechselt
  // auf seine Spur (spur) und faehrt dort immer dasselbe Tempo, 42,4 s je Runde. Ist der Spieler im Weg, faehrt er daran vorbei.
  // OmegaSim gibt NPCs inzwischen Angriffslust, Fahrfehler und eine eigene Linie per Zufall, dazu Ideallinie, Windschatten und
  // Warten hinter dem Vordermann: 38,4 s je Runde und vom Spieler abhaengig (gemessen am 23.12.2026).
  const ML_GEGNER = { neben: 7, spur: 3, faktor: 1.098 };
  if (typeof vfStartGitterPlatz === 'function') {
    const orig = vfStartGitterPlatz;
    vfStartGitterPlatz = function (platz, zielIdx) {
      const P = VF.pts, n = P ? P.length : 0;
      if (!n || !ml || !ml.fahrt || ml.fahrt.art === 'b5') return orig(platz, zielIdx);
      const z = typeof zielIdx === 'number' ? zielIdx : (VF.zielIdx || 0), p = orig(0, (((z - ML_ANLAUF) % n) + n) % n);
      if (!p || !VF.nrm) return p;
      const q = platz > 0 ? ML_GEGNER.neben * platz : 0, m = VF.nrm[p.idx];
      p.x += m.x * (q - p.offset); p.y += m.y * (q - p.offset); p.offset = q;
      // Der Gegner rechnet seinen Ort aus dem Abstand zur echten Linie: der Anlauf gehoert dazu.
      for (let k = 0; k < ML_ANLAUF; k++) { const a = P[(((z - k) % n) + n) % n], b = P[(((z - k - 1) % n) + n) % n]; p.backE += Math.hypot(a.x - b.x, a.y - b.y); }
      return p;
    };
  }
  function mlGegnerFest(k) {
    const fest = (name, wert) => Object.defineProperty(k, name, { get: () => wert, set: () => {}, enumerable: true, configurable: true });
    k.faktor = ML_GEGNER.faktor; k.aggro = 0.5; k.fehlerRate = 1e-9; k.linieVar = 0;
    fest('idealMix', 0); fest('windschatten', 0); fest('vorder', null);
    k.offset = ML_GEGNER.spur; k.versatz = k.versatzZiel = ML_GEGNER.neben - ML_GEGNER.spur; k.bahn = null;
    vfNpcSteuern(k, 0, VF.pts, VF.nrm);
    k.startX = k.x; k.startY = k.y; k.startH = k.h; k.startS = k.s;
  }
  function mlGegnerPlanen(dt) {
    const p = VF.pts[VF.idx], m = VF.nrm[VF.idx], R = VF.npcRunde || 1, L = VF_AUTO.L, G = ML_GEGNER;
    if (!p || !m) return;
    const rand = vfHalbW() - VF_AUTO.B * 0.55 - 0.35, q = (VF.x - p.x) * m.x + (VF.y - p.y) * m.y, v = Math.max(0, physEngine.state.speedKmh || 0);
    (VF.npcs || []).forEach((k) => {
      let d = ((VF.npcBogen[VF.idx] || 0) - k.s) % R;                       // so weit ist der Spieler voraus
      if (d > R / 2) d -= R; else if (d < -R / 2) d += R;
      let ziel = G.spur;
      if (d > -1.6 * L && d < 2.5 * L + Math.max(0, (k.kmh || 0) - v) * vfPfadK() * 1.2 && Math.abs(q - G.spur) < VF_AUTO.B * 1.5) {
        const links = Math.min(rand, q + G.neben), rechts = Math.max(-rand, q - G.neben);
        const linksVorbei = Math.abs(d) < 1.6 * L ? (k.qIst || 0) >= q : links - q > VF_AUTO.B * 1.25;
        ziel = linksVorbei ? links : rechts;
      }
      k.versatzZiel = ziel - G.spur;
      const weg = k.versatzZiel - (k.versatz || 0);
      k.versatz = (k.versatz || 0) + Math.sign(weg) * Math.min(Math.abs(weg), 6 * Math.max(0, dt || 0));
      k.neben = Math.abs(d) < 1.6 * L; k.lenkSpur = 0;
    });
  }
  if (typeof vfNpcVerkehrPlanen === 'function') {
    const orig = vfNpcVerkehrPlanen;
    vfNpcVerkehrPlanen = function (dt) { return ml && ml.fahrt ? mlGegnerPlanen(dt) : orig.apply(this, arguments); };
  }
  if (typeof vfNpcStarten === 'function') {
    const orig = vfNpcStarten;
    vfNpcStarten = function () {
      const r = orig.apply(this, arguments);
      if (ml && ml.fahrt) (VF.npcs || []).forEach(mlGegnerFest);
      return r;
    };
  }
  function mlHud(text) { const h = $('ml-hud'); if (!h) return; h.hidden = !text; h.textContent = text || ''; }
  function mlRundeText(f) {
    if (f.art === 'uebung') return t('Übungsrunde');
    const w = { n: f.runden.length + 1, m: f.soll, x: ml.ziel_s };
    return ml.studie === 'ziel' && ml.ziel_s ? mlT('Runde {n} von {m}, Ziel {x} s', w) : mlT('Runde {n} von {m}', w);
  }
  function mlFahrtStarten(art) {
    if (VF.aktiv) return;
    if (art === 'b5') { mlB5Starten(); return; }   // Studie 6: Korridor mit Toren
    mlEinstellen(art);
    ml.fahrt = { art, runden: [], soll: art === 'uebung' ? ML_UEBUNG_RUNDEN : ML_MESS_RUNDEN, fertig: false };
    let ok = false;
    try { ok = virtuellStarten({ tiles: codeToTrack(ML_STRECKE).tiles, studie: true }); } catch (e) { ok = false; }
    if (!ok) { mlZeigen(true); ml.schritt = 'startfehler'; mlZeichnen(); return; }
    // v1.8.188: #ml-app erst ausblenden, nachdem .vf-schicht im DOM steht (kein Aufblitzen von OmegaSim dazwischen).
    mlZeigen(false);
    requestAnimationFrame(mlLichtAus);
    mlHud(mlRundeText(ml.fahrt));
    VF.rundeHook = (ms) => {
      const f = ml.fahrt;
      if (!f || f.fertig) return;
      f.runden.push(ms);
      if (f.runden.length >= f.soll) {
        f.fertig = true;
        mlHud('');
        setTimeout(() => { if (VF.aktiv) virtuellBeenden(); }, 1500);   // die letzte Zeit kurz stehen lassen
      } else mlHud(mlRundeText(f));
    };
    VF.endeHook = mlFahrtEnde;
  }
  function mlFahrtEnde() {
    mlHud('');
    mlZeigen(true);
    const f = ml.fahrt;
    if (!f || !f.fertig) {
      ml.abbrueche++;
      ml.schritt = 'abbruch';
    } else if (f.art === 'uebung') {
      ml.uebung = f.runden.slice();
      mlWeiterZu(mlNaechster('UEBUNG'));
    } else {
      ml.runden = f.runden.slice();
      mlBildrate(f);
      mlWeiterZu(mlNaechster('MESSUNG'));
    }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }

  // ---- Studie 6: Die Big Five im Auto (v1.8.126, WIP) ----
  // BESTELLT: "Add to ManyLaps a study in the selection where I reply to the big five by driving with a car through gates 1-5
  // to indicate my agreement. Before I start, let me drive through gates 1, 5, 1, 2, 3, 4 and measure whether I made an error
  // (just to check that people actually drive through the gate they wanted to drive through). The floor can just be asphalt
  // with walls left and right. Let me brake and give me enough time to read the items. In the end, return for me a summary
  // of my big five scores with percentiles and confidence intervals."
  //
  // Fragebogen: Mini-IPIP (Donnellan, Oswald, Baird und Lucas, 2006, Psychological Assessment 18, 192-203), 20 Aussagen aus
  // dem International Personality Item Pool (IPIP, gemeinfrei). Wortlaut und Polung (+/-) wie im Schluessel der IPIP-Seite
  // (ipip.ori.org, MiniIPIPKey.htm). Die Reihenfolge 1 bis 20 (E, A, C, N, I im Wechsel) ist die des Fragebogens im Anhang
  // von Donnellan et al. (2006), am 08.12.2026 mit dem Anhang der Quelle abgeglichen (Wortlaut, Polung, Reihenfolge stimmen).
  // Deutsch und Spanisch sind
  // eigene, nicht validierte Uebersetzungen. Englisch zeigt den Wortlaut der Quelle mit dem Satzanfang "I ...".
  const ML_B5_ITEMS = [
    { nr: 1, f: 'E', plus: true, en: 'Am the life of the party.', de: 'Ich bin der Mittelpunkt jeder Party.', es: 'Soy el alma de la fiesta.' },
    { nr: 2, f: 'A', plus: true, en: "Sympathize with others' feelings.", de: 'Ich fühle mit, wie es anderen geht.', es: 'Comprendo los sentimientos de los demás.' },
    { nr: 3, f: 'C', plus: true, en: 'Get chores done right away.', de: 'Ich erledige Aufgaben sofort.', es: 'Hago las tareas enseguida.' },
    { nr: 4, f: 'N', plus: true, en: 'Have frequent mood swings.', de: 'Meine Stimmung schwankt oft.', es: 'Tengo cambios de humor frecuentes.' },
    { nr: 5, f: 'I', plus: true, en: 'Have a vivid imagination.', de: 'Ich habe eine lebhafte Fantasie.', es: 'Tengo una imaginación muy viva.' },
    { nr: 6, f: 'E', plus: false, en: "Don't talk a lot.", de: 'Ich rede nicht viel.', es: 'No hablo mucho.' },
    { nr: 7, f: 'A', plus: false, en: "Am not interested in other people's problems.", de: 'Die Probleme anderer interessieren mich nicht.', es: 'No me interesan los problemas de los demás.' },
    { nr: 8, f: 'C', plus: false, en: 'Often forget to put things back in their proper place.', de: 'Ich vergesse oft, Dinge an ihren Platz zurückzulegen.', es: 'A menudo olvido devolver las cosas a su sitio.' },
    { nr: 9, f: 'N', plus: false, en: 'Am relaxed most of the time.', de: 'Ich bin meistens entspannt.', es: 'Casi siempre me siento en calma.' },
    { nr: 10, f: 'I', plus: false, en: 'Am not interested in abstract ideas.', de: 'Abstrakte Ideen interessieren mich nicht.', es: 'No me interesan las ideas abstractas.' },
    { nr: 11, f: 'E', plus: true, en: 'Talk to a lot of different people at parties.', de: 'Auf Partys rede ich mit vielen verschiedenen Leuten.', es: 'En las fiestas hablo con muchas personas distintas.' },
    { nr: 12, f: 'A', plus: true, en: "Feel others' emotions.", de: 'Ich spüre die Gefühle anderer.', es: 'Siento las emociones de los demás.' },
    { nr: 13, f: 'C', plus: true, en: 'Like order.', de: 'Ich mag Ordnung.', es: 'Me gusta el orden.' },
    { nr: 14, f: 'N', plus: true, en: 'Get upset easily.', de: 'Ich rege mich leicht auf.', es: 'Me altero con facilidad.' },
    { nr: 15, f: 'I', plus: false, en: 'Have difficulty understanding abstract ideas.', de: 'Es fällt mir schwer, abstrakte Ideen zu verstehen.', es: 'Me cuesta entender las ideas abstractas.' },
    { nr: 16, f: 'E', plus: false, en: 'Keep in the background.', de: 'Ich halte mich im Hintergrund.', es: 'Me mantengo en segundo plano.' },
    { nr: 17, f: 'A', plus: false, en: 'Am not really interested in others.', de: 'Andere Menschen interessieren mich nicht wirklich.', es: 'En realidad no me interesan los demás.' },
    { nr: 18, f: 'C', plus: false, en: 'Make a mess of things.', de: 'Ich bringe Dinge durcheinander.', es: 'Lo desordeno todo.' },
    { nr: 19, f: 'N', plus: false, en: 'Seldom feel blue.', de: 'Ich bin selten niedergeschlagen.', es: 'Rara vez me siento triste.' },
    { nr: 20, f: 'I', plus: false, en: 'Do not have a good imagination.', de: 'Ich habe keine gute Vorstellungskraft.', es: 'No tengo buena imaginación.' },
  ];
  // Eigenschaften in der Reihenfolge der Quelle. Neuroticism: so benennt die Quelle die umgekehrte Emotionale Stabilitaet.
  const ML_B5_FAKTOREN = [['E', 'Extraversion'], ['A', 'Verträglichkeit'], ['C', 'Gewissenhaftigkeit'], ['N', 'Neurotizismus'], ['I', 'Intellekt und Vorstellungskraft']];
  // Normen: Donnellan et al. (2006), Tabelle 1, Studie 1 (N = 2663 Studierende im ersten Studienjahr an 10 US-Hochschulen,
  // 97 % 18 bis 19 Jahre, 64 % Frauen). M und SD des Mittels der vier Antworten (1 bis 5), a = Cronbachs Alpha. Am 08.12.2026
  // aus dem Artikel abgelesen (die Alphas stimmen auch mit MiniIPIPKey.htm ueberein). Achtung: dort lautete die Skala
  // "wie gut beschreibt die Aussage dich" (1 bis 5), hier "Zustimmung"; der Vergleich ist daher eine Naeherung.
  const ML_B5_NORM = { quelle: 'Donnellan, Oswald, Baird & Lucas, 2006', geprueft: true,
    E: { M: 3.28, SD: 0.90, a: 0.77 }, A: { M: 4.01, SD: 0.69, a: 0.70 }, C: { M: 3.42, SD: 0.78, a: 0.69 },
    N: { M: 2.54, SD: 0.80, a: 0.68 }, I: { M: 3.70, SD: 0.73, a: 0.65 } };
  const ML_B5_SKALA = ['stimme gar nicht zu', 'stimme eher nicht zu', 'weder noch', 'stimme eher zu', 'stimme voll zu'];
  // Probefahrt: diese Tore der Reihe nach (BESTELLT: "gates 1, 5, 1, 2, 3, 4"; v1.8.136 BESTELLT: "training sollte nur 1 5 3 sein").
  const ML_B5_KAL = [1, 5, 3];
  // Tore (Bahneinheiten, ein Meter sind 1,86): Oeffnung o (gut 1,8 Autobreiten), Pfosten p, Luecke g zwischen zwei Toren,
  // Hoehe; Abstand der Reihen; Tempo begrenzt (Anzeige-km/h). Fahrbahn halb so breit wie halb, Mauern direkt daneben.
  const ML_B5_TOR = { o: 6.6, p: 0.6, g: 1.6, hoch: 5.6, balken: 0.7 };
  const ML_B5_TAKT = ML_B5_TOR.o + 2 * ML_B5_TOR.p + ML_B5_TOR.g;
  // v1.8.188 BESTELLT: "the items are too far apart from each other" + natuerliches Tempo/Handling in Big Five:
  // Reihenabstand 70 Einheiten (war 110; bei 75 km/h Reisetempo = 28,45 Einheiten/s etwa 2,46 s je Reihe), naechste Aussage
  // sofort sichtbar (Bestaetigung 900 ms kurz darueber), sanfter Temporegler statt harter Wand und direktes Korridor-Lenken.
  const ML_B5_ABSTAND = 70, ML_B5_KMH = 75, ML_B5_MELDUNG_MS = 900, ML_B5_KAL_MELDUNG_MS = 4500;
  const ML_B5_FIN_HOCH = 9;   // Hoehe des gruenen Zieltors (Bahneinheiten)
  const ML_B5_KORRIDOR = { gerade: 4000, radius: 90, schritt: 4, halb: 27 };

  // Gemeinsame Verteilungsfunktion der Normalverteilung (Abramowitz und Stegun 7.1.26, Fehler unter 1,5e-7).
  function mlB5Phi(z) {
    const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
    const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
  }
  // Auswertung: je Eigenschaft Mittel der vier Antworten (umgekehrt gepolt: 6 minus Antwort), Prozentrang Phi(z) mit
  // z = (Wert - M) / SD, Messfehler SEM = SD * Wurzel(1 - Alpha), 95-%-Bereich Wert +- 1,96 SEM (auf 1 bis 5 begrenzt),
  // auch als Prozentrang. ant: 20 Antworten 1 bis 5 (null = fehlt; dann fehlt die Eigenschaft).
  function mlB5Werten(ant) {
    const r3 = (x) => Math.round(x * 1000) / 1000, r1 = (x) => Math.round(x * 10) / 10;
    const aus = {};
    for (const [f] of ML_B5_FAKTOREN) {
      const w = ML_B5_ITEMS.filter((it) => it.f === f).map((it) => { const a = ant[it.nr - 1]; return a >= 1 && a <= 5 ? (it.plus ? a : 6 - a) : null; });
      if (w.some((x) => x === null)) { aus[f] = null; continue; }
      const N = ML_B5_NORM[f], roh = w.reduce((s, x) => s + x, 0) / w.length;
      const z = (roh - N.M) / N.SD, sem = N.SD * Math.sqrt(1 - N.a);
      const lo = Math.max(1, roh - 1.96 * sem), hi = Math.min(5, roh + 1.96 * sem);
      const pr = (x) => r1(100 * mlB5Phi((x - N.M) / N.SD));
      aus[f] = { roh: r3(roh), z: r3(z), prozentrang: pr(roh), sem: r3(sem), ki: [r3(lo), r3(hi)], ki_prozentrang: [pr(lo), pr(hi)] };
    }
    return aus;
  }
  // Probefahrt: wie viele Tore waren nicht das Ziel?
  function mlB5KalFehler(kal) { return (kal || []).filter((x) => x.tor !== x.ziel).length; }
  // Welches Tor liegt bei der Querlage q (von der Mitte der Reihe nach rechts)? 0 = zwischen zwei Toren oder daneben.
  function mlB5Tor(q) {
    for (let k = 1; k <= 5; k++) if (Math.abs(q - (k - 3) * ML_B5_TAKT) <= ML_B5_TOR.o / 2) return k;
    return 0;
  }
  function mlB5Skala(k) { return t(ML_B5_SKALA[k - 1]); }
  // v1.8.136 BESTELLT (c2): "show the full item and not 'I ... [break] [Item text in different font]'": EIN vollstaendiger Satz,
  // "I " + Wortlaut der Quelle mit kleinem ersten Buchstaben ("I am the life of the party."). ML_B5_ITEMS und die Aufzeichnung
  // bleiben unveraendert (Quellwortlaut), nur die Anzeige setzt den Satz zusammen.
  function mlB5ItemText(it) { return 'I ' + it.en.charAt(0).toLowerCase() + it.en.slice(1); }
  function mlB5Neu() {
    return { phase: 'kal', kal: [], kalDaneben: 0, ant: ML_B5_ITEMS.map(() => null), ms: ML_B5_ITEMS.map(() => null),
             wdh: ML_B5_ITEMS.map(() => 0), itemI: 0, itemAb: 0, reihe: null, vor: null, meldung: null, kalBis: 0, reihen: 0 };
  }

  // Der Korridor: eine freie Strecke (wie die Toernerschleife), lange Gerade, Halbkreis, Gerade zurueck, Halbkreis. Sie wird
  // als data:-Adresse in VF_FREIE eingetragen und ueber vfFreiLaden geladen (nur in dieser Ausgabe).
  function mlB5KorridorDaten() {
    const K = ML_B5_KORRIDOR, pts = [];
    for (let x = 0; x < K.gerade; x += K.schritt) pts.push([x, 0]);
    const bogen = (cx, a0) => {
      const n = Math.round(Math.PI * K.radius / K.schritt);
      for (let i = 0; i < n; i++) { const a = a0 + Math.PI * i / n; pts.push([cx + K.radius * Math.cos(a), K.radius + K.radius * Math.sin(a)]); }
    };
    bogen(K.gerade, -Math.PI / 2);
    for (let x = K.gerade; x > 0; x -= K.schritt) pts.push([x, 2 * K.radius]);
    bogen(0, Math.PI / 2);
    // Start und Ziel 80 Einheiten in der ersten Geraden: das Auto steht beim Start schon gerade im Korridor (nicht im Bogen).
    const vorn = pts.splice(0, Math.round(80 / K.schritt));
    pts.push(...vorn);
    let s = 0;
    const mit = pts.map((p, i) => { if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); return [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Math.floor(s / 40), 0]; });
    const nK = mit[mit.length - 1][2] + 1;
    return { name: 'ManyLaps Korridor', kacheln: Array.from({ length: nK }, (_, i) => (i ? 'STRAIGHT' : 'START')), pts: mit, halb: K.halb, boxBucht: 0, boxSeite: -1 };
  }
  function mlB5KorridorLaden() {
    if (!VF_FREIE.mlkorridor) VF_FREIE.mlkorridor = { name: 'ManyLaps Korridor', pfad: 'data:application/json,' + encodeURIComponent(JSON.stringify(mlB5KorridorDaten())) };
    return vfFreiLaden('mlkorridor');
  }

  // Reihe der fuenf Tore: der erste Punkt mindestens ML_B5_ABSTAND vor dem Auto, an dem die Strecke gerade ist.
  function mlB5ReiheSetzen() {
    const B = ml.b5, P = VF.pts, n = P.length;
    if (!P || n < 20) return;
    let i = VF.idx || 0, weg = 0;
    const gerade = (j) => { const h = P[j].heading; for (let d = -10; d <= 10; d++) { const q = P[(j + d + n) % n]; if (Math.abs(((q.heading - h + 540) % 360) - 180) > 0.5) return false; } return true; };
    for (let k = 0; k < n; k++) {
      const j = (i + 1) % n; weg += Math.hypot(P[j].x - P[i].x, P[j].y - P[i].y); i = j;
      if (weg >= ML_B5_ABSTAND && gerade(i)) break;
    }
    const a = P[(i - 1 + n) % n], c = P[(i + 1) % n], l = Math.hypot(c.x - a.x, c.y - a.y) || 1;
    const f = [(c.x - a.x) / l, (c.y - a.y) / l];
    // rechts vom Fahrer (Weltachsen x, Hoehe, y; so rechnet auch vfAnsichtMalen die Kamera): (-f.y, f.x)
    B.reihe = { i, x: P[i].x, y: P[i].y, f, r: [-f[1], f[0]], ziel: B.phase === 'kal' ? ML_B5_KAL[B.kal.length] : 0, finish: B.phase === 'ziel' };
    B.reihen++;
    mlB5ToreKasten();
    B.puffer = null;
  }
  // Pfosten als Stosskaesten (wie Deko und Mauern: vfDekoStoss). Die alten Pfosten fallen weg.
  function mlB5ToreKasten() {
    const R = ml.b5.reihe, T = ML_B5_TOR, h = Math.atan2(R.f[0], -R.f[1]) * 180 / Math.PI, liste = [];
    for (let k = 1; k <= (R.finish ? 0 : 5); k++) for (const s of [-1, 1]) {
      const q = (k - 3) * ML_B5_TAKT + s * (T.o / 2 + T.p / 2);
      liste.push({ x: R.x + R.r[0] * q, y: R.y + R.r[1] * q, h, L: T.p, B: T.p, r: T.p, mlB5: 'tor' });
    }
    VF.dekoKasten = (VF.dekoKasten || []).filter((k) => k.mlB5 !== 'tor').concat(liste);
  }
  // Ein Quader als Farbdreiecke (Ecke: x, Hoehe, y, r, g, b): Mitte (x, y), Laengsachse f, halbe Laenge hl, halbe Breite hb.
  function mlB5Quader(a, x, y, f, hl, hb, y0, y1, c) {
    const r = [-f[1], f[0]], P = (sl, sb, yy) => [x + f[0] * sl * hl + r[0] * sb * hb, yy, y + f[1] * sl * hl + r[1] * sb * hb];
    const v = [P(-1, -1, y0), P(1, -1, y0), P(1, 1, y0), P(-1, 1, y0), P(-1, -1, y1), P(1, -1, y1), P(1, 1, y1), P(-1, 1, y1)];
    [[0, 1, 5, 4, 0.8], [1, 2, 6, 5, 0.95], [2, 3, 7, 6, 0.8], [3, 0, 4, 7, 0.95], [4, 5, 6, 7, 1.08]].forEach(([p, q, s, u, k]) =>
      [p, q, s, p, s, u].forEach((j) => a.push(v[j][0], v[j][1], v[j][2], Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k))));
  }
  // Mauern links und rechts entlang der ganzen Strecke (einmal je Fahrt), mit Stosskaesten.
  function mlB5MauernBauen(gl) {
    const P = VF.pts, N = VF.nrm, n = P.length, a = [], kasten = [], ab = ML_B5_KORRIDOR.halb + 1.0, schritt = 6;
    for (let i = 0; i < n; i += schritt) {
      const j = Math.min(i + schritt, n - 1 + (i + schritt >= n ? 1 : 0)) % n;
      for (const sg of [1, -1]) {
        const x0 = P[i].x + N[i].x * ab * sg, y0 = P[i].y + N[i].y * ab * sg, x1 = P[j].x + N[j].x * ab * sg, y1 = P[j].y + N[j].y * ab * sg;
        const l = Math.hypot(x1 - x0, y1 - y0);
        if (!(l > 0.01)) continue;
        const f = [(x1 - x0) / l, (y1 - y0) / l], mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        mlB5Quader(a, mx, my, f, l / 2 + 0.6, 0.5, 0, 2.2, [0.66, 0.66, 0.64]);
        kasten.push({ x: mx, y: my, h: Math.atan2(f[0], -f[1]) * 180 / Math.PI, L: l + 1.2, B: 1.0, r: l / 2 + 1.2, mlB5: 'mauer' });
      }
    }
    VF.dekoKasten = (VF.dekoKasten || []).filter((k) => k.mlB5 !== 'mauer').concat(kasten);
    return vfPuffer(gl, a);
  }
  // v1.8.136 BESTELLT (d): "Tore sollten keine harten Kanten haben": Rohre (Prismen mit 12 Seiten, glatt beleuchtet) und Kugeln
  // statt Quader. Punkte sind Weltpunkte (x, Hoehe, y). Das Licht kommt aus der Normalen: unten dunkler, oben heller, ein weicher
  // Verlauf ohne Kante; bei senkrechten Rohren (lang = true) zusaetzlich dunkler am Boden.
  const ML_B5_SEITEN = 12;
  function mlB5Licht(n, c, k0, k1, t) {
    const k = k0 + (k1 - k0) * ((n[1] * 0.5 + 0.5) * (t === undefined ? 1 : 0.4) + (t === undefined ? 0 : 0.6 * t));
    return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
  }
  function mlB5Rohr(a, p0, p1, rad, c, lang) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, z = [d[0] / l, d[1] / l, d[2] / l];
    const h = Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [z[1] * h[2] - z[2] * h[1], z[2] * h[0] - z[0] * h[2], z[0] * h[1] - z[1] * h[0]];
    const ul = Math.hypot(u[0], u[1], u[2]) || 1; u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const v = [z[1] * u[2] - z[2] * u[1], z[2] * u[0] - z[0] * u[2], z[0] * u[1] - z[1] * u[0]], N = ML_B5_SEITEN;
    const ring = (i) => { const w = 2 * Math.PI * (i % N) / N, n = [u[0] * Math.cos(w) + v[0] * Math.sin(w), u[1] * Math.cos(w) + v[1] * Math.sin(w), u[2] * Math.cos(w) + v[2] * Math.sin(w)]; return n; };
    const ecke = (n, p, t) => a.push(p[0] + n[0] * rad, p[1] + n[1] * rad, p[2] + n[2] * rad, ...mlB5Licht(n, c, 0.72, 1.1, lang ? t : undefined));
    for (let i = 0; i < N; i++) {
      const n0 = ring(i), n1 = ring(i + 1);
      ecke(n0, p0, 0); ecke(n1, p0, 0); ecke(n1, p1, 1);
      ecke(n0, p0, 0); ecke(n1, p1, 1); ecke(n0, p1, 1);
    }
  }
  function mlB5Kugel(a, p, rad, c) {
    const La = 6, Lo = ML_B5_SEITEN, pt = (i, j) => {
      const th = Math.PI * i / La, w = 2 * Math.PI * (j % Lo) / Lo, n = [Math.sin(th) * Math.cos(w), Math.cos(th), Math.sin(th) * Math.sin(w)];
      return [n, p[0] + n[0] * rad, p[1] + n[1] * rad, p[2] + n[2] * rad];
    };
    const ecke = (q) => a.push(q[1], q[2], q[3], ...mlB5Licht(q[0], c, 0.72, 1.1));
    for (let i = 0; i < La; i++) for (let j = 0; j < Lo; j++) {
      const A = pt(i, j), B = pt(i, j + 1), C = pt(i + 1, j + 1), D = pt(i + 1, j);
      ecke(A); ecke(B); ecke(C); ecke(A); ecke(C); ecke(D);
    }
  }
  // Ein Rahmen aus Rohren: zwei Pfosten (Radius rp, Hoehe hoch) und ein Querrohr (Radius rb) bei q = -halb bis +halb, mit
  // Kugeln an den oberen Ecken (Kapselform). (cx, cy) Mitte, R die Reihe (f, r), fp Pfostenfarbe, fb Balkenfarbe.
  function mlB5Rahmen(a, R, cx, cy, halb, rp, rb, hoch, fp, fb) {
    const P = (s, hh) => [cx + R.r[0] * s, hh, cy + R.r[1] * s];
    for (const sg of [-1, 1]) { mlB5Rohr(a, P(sg * halb, 0), P(sg * halb, hoch), rp, fp, true); mlB5Kugel(a, P(sg * halb, hoch), rb, fb); }
    mlB5Rohr(a, P(-halb, hoch), P(halb, hoch), rb, fb, false);
  }
  // Die Tore der aktuellen Reihe: zwei Pfosten und ein Querrohr je Tor, dazu ein weisser runder Streifen auf dem Boden. In der
  // Probefahrt leuchtet das Zieltor gelb, sonst sind alle Tore gleich (blau), damit keine Antwort hervorsticht. Am Ende (f) steht
  // statt der fuenf Tore EIN grosses gruenes Zieltor ueber die ganze Fahrbahn.
  function mlB5TorePuffer(gl) {
    const R = ml.b5.reihe, T = ML_B5_TOR, a = [];
    if (R.finish) {
      const halb = ML_B5_KORRIDOR.halb + 1.0;
      mlB5Rahmen(a, R, R.x, R.y, halb, 0.9, 0.8, ML_B5_FIN_HOCH, [0.2, 0.86, 0.38], [0.1, 0.72, 0.26]);
      mlB5Rohr(a, [R.x - R.r[0] * halb, 0.2, R.y - R.r[1] * halb], [R.x + R.r[0] * halb, 0.2, R.y + R.r[1] * halb], 0.25, [0.9, 1, 0.92], false);
      return vfPuffer(gl, a);
    }
    for (let k = 1; k <= 5; k++) {
      const q = (k - 3) * ML_B5_TAKT, cx = R.x + R.r[0] * q, cy = R.y + R.r[1] * q;
      const ziel = R.ziel === k, farbe = ziel ? [1.0, 0.78, 0.1] : [0.16, 0.42, 0.95], pfosten = ziel ? [1.0, 0.85, 0.3] : [0.92, 0.93, 0.95];
      mlB5Rahmen(a, R, cx, cy, T.o / 2 + T.p / 2, T.p / 2, T.balken / 2, T.hoch, pfosten, farbe);
      mlB5Rohr(a, [cx - R.r[0] * T.o / 2, 0.1, cy - R.r[1] * T.o / 2], [cx + R.r[0] * T.o / 2, 0.1, cy + R.r[1] * T.o / 2], 0.1, [0.95, 0.95, 0.95], false);
    }
    return vfPuffer(gl, a);
  }
  // Aus vfSzeneMalen (VF.studieMalen): Mauern und Tore zeichnen, die Schilder der Tore an ihre Stelle im Bild setzen.
  function mlB5Malen(gl, zeichne, pv) {
    const B = ml && ml.b5;
    if (!B || !VF.pts) return;
    if (!B.reihe) mlB5ReiheSetzen();
    if (!VF.mlB5Mauer || VF.mlB5Mauer.gl !== gl) VF.mlB5Mauer = { gl, pu: mlB5MauernBauen(gl) };
    if (!B.puffer || B.puffer.gl !== gl) { if (B.puffer) { try { gl.deleteBuffer(B.puffer.pu.b); } catch (e) { /* egal */ } } B.puffer = { gl, pu: mlB5TorePuffer(gl) }; }
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    zeichne(VF.mlB5Mauer.pu, VF_EINS);
    zeichne(B.puffer.pu, VF_EINS);
    if (cull) gl.enable(gl.CULL_FACE);
    mlB5Schilder(pv);
  }
  // Schilder ueber den Toren (Zahl, darunter die Bedeutung): projiziert mit der Matrix des Bildes. Die Groesse folgt dem
  // Abstand zweier Tore im Bild (so ueberdecken sie sich nie); die Bedeutung steht nur, wenn genug Platz ist.
  function mlB5Schilder(pv) {
    const box = $('ml-b5-tore'), R = ml.b5 && ml.b5.reihe, cv = VF.cv;
    if (!box || !R || !cv) return;
    const rect = cv.getBoundingClientRect(), W = rect.width, H = rect.height, el = box.children, h = ML_B5_TOR.hoch + ML_B5_TOR.balken + 0.6, ort = [];
    if (R.finish) {
      // Ein Schild "FINISH" ueber der Mitte des Zieltors; die fuenf Tor-Schilder ruhen. Die Groesse folgt der Breite des Tors im Bild.
      const pr = (q, hh) => { const x = R.x + R.r[0] * q, y = R.y + R.r[1] * q, cx = pv[0] * x + pv[4] * hh + pv[8] * y + pv[12], cy = pv[1] * x + pv[5] * hh + pv[9] * y + pv[13], cw = pv[3] * x + pv[7] * hh + pv[11] * y + pv[15];
        return cw > 2 && cw < 900 ? [rect.left + (cx / cw * 0.5 + 0.5) * W, rect.top + (0.5 - cy / cw * 0.5) * H] : null; };
      const m = pr(0, ML_B5_FIN_HOCH + 1.6), l = pr(-ML_B5_KORRIDOR.halb, 0), r = pr(ML_B5_KORRIDOR.halb, 0);
      for (let k = 0; k < 5; k++) el[k].style.display = 'none';
      const fin = el[5];
      if (!m || !l || !r) { fin.style.display = 'none'; return; }
      fin.style.display = '';
      // Nie breiter als der Schirm und nie ueber der unteren Aussagetafel: dicht vor dem Tor bleibt das Schild ueber der Tafel (v1.8.188).
      const tafel = $('ml-b5'), tt = tafel && !tafel.hidden ? tafel.getBoundingClientRect().top : rect.bottom;
      const sc = Math.max(0.35, Math.min(1.8, Math.abs(r[0] - l[0]) / 520, (W * 0.9) / (fin.offsetWidth || 300)));
      const fh = (fin.offsetHeight || 60) * sc;
      const y = Math.max(rect.top + 8 + fh, Math.min(m[1], tt - 8));
      fin.style.transform = 'translate(' + m[0].toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%) scale(' + sc.toFixed(3) + ')';
      box.dataset.links = '';
      return;
    }
    if (el[5]) el[5].style.display = 'none';
    for (let k = 1; k <= 5; k++) {
      const q = (k - 3) * ML_B5_TAKT, x = R.x + R.r[0] * q, y = R.y + R.r[1] * q;
      const cx = pv[0] * x + pv[4] * h + pv[8] * y + pv[12], cy = pv[1] * x + pv[5] * h + pv[9] * y + pv[13], cw = pv[3] * x + pv[7] * h + pv[11] * y + pv[15];
      ort.push(cw > 2 && cw < 600 ? [rect.left + (cx / cw * 0.5 + 0.5) * W, rect.top + (0.5 - cy / cw * 0.5) * H] : null);
    }
    const takt = ort[0] && ort[4] ? Math.abs(ort[4][0] - ort[0][0]) / 4 : 0, s = Math.max(0.3, Math.min(1.1, takt / 160)), lang = s >= 0.7;
    for (let k = 1; k <= 5; k++) {
      const e = el[k - 1], o = ort[k - 1];
      if (!o || !takt) { e.style.display = 'none'; continue; }
      e.style.display = '';
      e.style.transform = 'translate(' + o[0].toFixed(1) + 'px,' + o[1].toFixed(1) + 'px) translate(-50%,-100%) scale(' + s.toFixed(3) + ')';
      e.classList.toggle('ml-ziel', R.ziel === k);
      e.classList.toggle('ml-schmal', !lang);
    }
    box.dataset.links = ort[0] && ort[4] ? (ort[0][0] < ort[4][0] ? 'ja' : 'nein') : '';
  }
  // v1.8.188: Korridor-Handling in Big Five (nur fuer diese Fahrt; VF.P wird bei jedem virtuellStarten neu aufgebaut).
  // Mehr Quergriff (x1,65) und 18 Grad Lenkeinschlag am Reifenscheitel verhindern das traeg-untersteuernde Schieben und
  // Reifenquietschen beim Spurwechsel ueber Tor 1 bis 5, ohne nervos zu werden.
  function mlB5HandlingAnwenden() {
    if (!VF.P || VF.P._mlB5) return;
    VF.P = Object.assign({}, VF.P, {
      muV: VF.P.muV * 1.65,
      muH: VF.P.muH * 1.65,
      lenkGrad: Math.min(VF.P.lenkGrad || 21, 18),
      yawDamp: Math.max(VF.P.yawDamp || 1.5, 1.6),
      _mlB5: true,
    });
  }
  // Je Bild (VF.bildHook): Korridor-Handling + Touch-Klasse synchronisieren, Tempo sichern, Durchfahrt pruefen, Meldungen ablaufen lassen.
  function mlB5Bild(dt, st) {
    const B = ml && ml.b5;
    if (!B) return;
    mlB5HandlingAnwenden();
    document.body.classList.toggle('ml-b5-touch', !!(VF.schicht && VF.schicht.classList.contains('vf-mit-touch')));
    const vmax = ML_B5_KMH / TACHO_SCALE;
    if (st && st.speedKmh > vmax) st.speedKmh = vmax;
    const b = [VF.x, VF.y], a = B.vor || b;
    B.vor = b;
    if (!B.reihe) mlB5ReiheSetzen();
    mlB5Schritt(a, b);
    if (B.meldung && performance.now() > B.meldung.bis) { B.meldung = null; mlB5Tafel(); }
    if (B.kalBis && performance.now() > B.kalBis) { B.kalBis = 0; mlB5Tafel(); }
  }
  // Vom Ort a zum Ort b: durch die Reihe? Liefert das Tor (1 bis 5), 0 (daneben oder zwischen zwei Toren) oder null (noch
  // nicht an der Reihe). Ein Sprung (Zuruecksetzen) oder ein Ort schon hinter der Reihe ohne Durchfahrt gilt als daneben.
  function mlB5Schritt(a, b) {
    const B = ml.b5, R = B && B.reihe;
    if (!R || B.phase === 'fertig') return null;
    const sa = (a[0] - R.x) * R.f[0] + (a[1] - R.y) * R.f[1], sb = (b[0] - R.x) * R.f[0] + (b[1] - R.y) * R.f[1];
    if (sb < 0) return null;
    // Zieltor: ueber die ganze Fahrbahn, wer durchfaehrt (oder wegen eines Sprungs schon dahinter ist), ist am Ziel.
    if (B.phase === 'ziel') { mlB5Antwort(1); return 6; }
    let tor = 0;
    if (sa < 0 && Math.hypot(b[0] - a[0], b[1] - a[1]) <= 6) {
      const u = -sa / (sb - sa), X = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      tor = mlB5Tor((X[0] - R.x) * R.r[0] + (X[1] - R.y) * R.r[1]);
    }
    mlB5Antwort(tor);
    return tor;
  }
  function mlB5Antwort(tor) {
    const B = ml.b5, jetzt = performance.now();
    if (B.phase === 'kal') {
      if (!tor) { B.kalDaneben++; B.meldung = { art: 'daneben', bis: jetzt + ML_B5_MELDUNG_MS }; }
      else {
        B.kal.push({ ziel: ML_B5_KAL[B.kal.length], tor });
        B.meldung = { art: 'tor', tor, bis: jetzt + ML_B5_MELDUNG_MS };
        if (B.kal.length >= ML_B5_KAL.length) { B.phase = 'item'; B.kalBis = jetzt + ML_B5_KAL_MELDUNG_MS; B.itemAb = jetzt; }
      }
    } else if (B.phase === 'item') {
      const i = B.itemI;
      if (!tor) { B.wdh[i]++; B.meldung = { art: 'daneben', bis: jetzt + ML_B5_MELDUNG_MS }; }
      else {
        B.ant[i] = tor; B.ms[i] = Math.max(0, Math.round(jetzt - B.itemAb)); B.itemI++;
        B.meldung = { art: 'antwort', tor, bis: jetzt + ML_B5_MELDUNG_MS };
        B.itemAb = jetzt;
        if (B.itemI >= ML_B5_ITEMS.length) B.phase = 'ziel';   // v1.8.136 BESTELLT (f): erst durchs grosse gruene Zieltor
      }
    } else if (B.phase === 'ziel') {
      B.phase = 'fertig'; B.meldung = null;
      setTimeout(() => { if (VF.aktiv && ml && ml.b5 === B) virtuellBeenden(); }, 1800);
    }
    if (B.phase !== 'fertig') mlB5ReiheSetzen();
    mlB5Tafel();
  }
  // Die Tafel unten (v1.8.188): Aufgabe der Probefahrt oder die Aussage sofort sichtbar, dazu kurz die Rueckmeldung darueber.
  function mlB5Tafel() {
    const el = $('ml-b5'), B = ml && ml.b5;
    if (!el || !B) return;
    const m = B.meldung;
    let h = '';
    if (m && m.art === 'daneben') h += '<div class="ml-b5-weh">' + mlEsc(t('Daneben. Bitte fahr durch eines der fünf Tore.')) + '</div>';
    if (m && (m.art === 'tor' || m.art === 'antwort')) h += '<div class="ml-b5-ok">' + mlEsc(mlT('Tor {k}', { k: m.tor })) + (m.art === 'antwort' ? ': ' + mlEsc(mlB5Skala(m.tor)) : '') + '</div>';
    if (B.phase === 'kal') {
      h += '<div class="ml-b5-klein">' + mlEsc(mlT('Probefahrt {n} von {m}', { n: B.kal.length + 1, m: ML_B5_KAL.length })) + '</div>'
        + '<div class="ml-b5-gross">' + mlEsc(mlT('Fahr durch Tor {k}', { k: ML_B5_KAL[B.kal.length] })) + '</div>';
    } else if (B.phase === 'item') {
      const it = ML_B5_ITEMS[B.itemI];
      if (B.kalBis) h += '<div class="ml-b5-ok">' + mlEsc(mlT('Probefahrt: {k} von {m} richtig', { k: ML_B5_KAL.length - mlB5KalFehler(B.kal), m: ML_B5_KAL.length })) + '</div>';
      h += '<div class="ml-b5-klein">' + mlEsc(mlT('Aussage {n} von {m}', { n: B.itemI + 1, m: ML_B5_ITEMS.length })) + '</div>'
        + '<div class="ml-b5-gross">' + mlEsc(mlB5ItemText(it)) + '</div>'
        + '<div class="ml-b5-skala">1 ' + mlEsc(mlB5Skala(1)) + ' &nbsp; 5 ' + mlEsc(mlB5Skala(5)) + '</div>';
    } else if (B.phase === 'ziel') {
      h += '<div class="ml-b5-gross">' + mlEsc(t('Alle Aussagen beantwortet. Fahr durch das große grüne Zieltor.')) + '</div>';
    } else if (B.phase === 'fertig') h += '<div class="ml-b5-gross">' + mlEsc(t('Geschafft. Danke!')) + '</div>';
    el.innerHTML = h;
    el.hidden = !h;
  }
  function mlB5Oberflaeche(an) {
    let el = $('ml-b5'), box = $('ml-b5-tore');
    if (an && !el) {
      el = document.createElement('div'); el.id = 'ml-b5'; el.className = 'ml-b5-tafel'; el.setAttribute('data-i18n-skip', ''); el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
      box = document.createElement('div'); box.id = 'ml-b5-tore'; box.setAttribute('data-i18n-skip', ''); box.setAttribute('aria-hidden', 'true');
      box.innerHTML = [1, 2, 3, 4, 5].map((k) => '<div class="ml-b5-tor" style="display:none"><b>' + k + '</b><small>' + mlEsc(mlB5Skala(k)) + '</small></div>').join('')
        + '<div class="ml-b5-tor ml-fin" style="display:none"><b>' + mlEsc(t('Zieltor')) + '</b></div>';
      document.body.appendChild(box);
    }
    if (el) { el.hidden = !an; if (!an) el.innerHTML = ''; }
    if (box) { if (an) { box.querySelectorAll('small').forEach((s, i) => { s.textContent = mlB5Skala(i + 1); }); const fb = box.querySelector('.ml-fin b'); if (fb) fb.textContent = t('Zieltor'); } box.hidden = !an; }
    document.body.classList.toggle('ml-b5-faehrt', !!an);
    document.body.classList.toggle('ml-b5-touch', !!(an && VF.schicht && VF.schicht.classList.contains('vf-mit-touch')));
  }
  function mlB5Starten() {
    if (VF.aktiv) return;
    if (!ml.b5 || ml.b5.phase === 'fertig') ml.b5 = mlB5Neu();
    const B = ml.b5;
    B.reihe = null; B.vor = null; B.meldung = null; B.puffer = null;
    if (B.phase === 'item') B.itemAb = performance.now();
    mlEinstellen('b5');
    ml.fahrt = { art: 'b5', runden: [], soll: 0, fertig: false };
    const fehler = () => { mlB5Oberflaeche(false); mlZeigen(true); ml.schritt = 'startfehler'; mlZeichnen(); };
    // v1.8.188: #ml-app erst ausblenden, nachdem mlB5KorridorLaden fertig ist und virtuellStarten .vf-schicht aufgebaut hat.
    mlB5KorridorLaden().then(() => {
      let ok = false;
      try { ok = virtuellStarten({ frei: 'mlkorridor', studie: true }); } catch (e) { ok = false; }
      if (!ok) { fehler(); return; }
      mlZeigen(false);
      VF.mlB5Mauer = null;
      mlB5HandlingAnwenden();
      requestAnimationFrame(mlLichtAus);
      mlHud('');
      mlB5Oberflaeche(true);
      mlB5Tafel();
      VF.bildHook = mlB5Bild;
      VF.studieMalen = mlB5Malen;
      VF.endeHook = mlB5Ende;
      mlB5Tempo(true);
    }, fehler);
  }
  // v1.8.188 BESTELLT: "Speed and handling are still weird for manylaps".
  // Ursache in Big Five: (1) ML_B5_GANG_K = 2,5 schaltete bei 59 km/h in den 4. Gang und prallte 1 km/h spaeter gegen eine
  // harte Klemme (60 km/h) mit dauerhaftem st.longUse = 1,00 (nimmt in vfDynamik Hinterachsgriff und laesst die Reifen
  // quietschen) und vollem Motorlast-Ton; (2) die kuenstliche 1.-Gang-Motorbremse im 4. Gang bremste beim Gaswegnehmen
  // unnatuerlich stark (~12 km/h/s ohne Bremspedal).
  // Jetzt: ML_B5_KMH = 75 km/h mit ML_B5_GANG_K = 2,1 (1.->2. bei 32, 2.->3. bei 50, 3.->4. bei 70 km/h -> 5 km/h Lauf im
  // 4. Gang bis ~7300 U/min ohne AUTO_KLUG-Kickdown-Pendeln), sanfter Gas-Regler ueber die letzten 6 km/h (gleitet weich
  // auf Reisetempo mit kleinem longUse/engineLoad, kein Prall gegen eine Wand) und natuerliches Ausrollen im aktuellen Gang.
  const ML_B5_GANG_K = 2.1;
  function mlB5GangStrecken(eng, an) {
    const cfg = eng && eng.config;
    if (!cfg || !Array.isArray(cfg.gears)) return null;
    if (!an) return null;
    const merk = { gears: cfg.gears, rr: cfg.ratioRef };
    cfg.gears = cfg.gears.map((g) => ({ ratio: g.ratio * ML_B5_GANG_K, topFrac: g.topFrac / ML_B5_GANG_K }));
    cfg.ratioRef = merk.rr * ML_B5_GANG_K;
    if (typeof eng.rebuildGearModel === 'function') eng.rebuildGearModel();
    return merk;
  }
  function mlB5GangZurueck(eng, merk) {
    if (!eng || !merk) return;
    eng.config.gears = merk.gears; eng.config.ratioRef = merk.rr;
    if (typeof eng.rebuildGearModel === 'function') eng.rebuildGearModel();
    if (eng.state) eng.state.currentGear = Math.min(eng.state.currentGear || 0, merk.gears.length - 1);
  }
  let mlB5Phys = null;
  function mlB5Tempo(an) {
    if (mlB5Phys) {
      if (mlB5Phys.orig) mlB5Phys.eng.update = mlB5Phys.orig; else delete mlB5Phys.eng.update;
      mlB5GangZurueck(mlB5Phys.eng, mlB5Phys.gang);
      mlB5Phys = null;
    }
    if (!an || typeof physEngine === 'undefined' || !physEngine || typeof physEngine.update !== 'function') return;
    const eng = physEngine, orig = eng.update, eigen = Object.prototype.hasOwnProperty.call(eng, 'update');
    mlB5Phys = { eng, orig: eigen ? orig : undefined, gang: mlB5GangStrecken(eng, true) };
    eng.update = function (inp, dt) {
      const vmax = ML_B5_KMH / TACHO_SCALE, band = 6 / TACHO_SCALE;
      let inpEff = inp;
      if (ml && ml.b5 && this.state && this.state.driveMode === 'forward' && inp && inp.throttle > 0.02) {
        const v = this.state.speedKmh || 0;
        if (v > vmax - band) {
          const frac = Math.max(0, Math.min(1, (vmax - v) / band));
          const hold = 0.04;
          const thr = Math.min(inp.throttle, hold + (1 - hold) * frac * frac);
          inpEff = Object.assign({}, inp, { throttle: thr });
        }
      }
      const o = orig.call(this, inpEff, dt);
      if (ml && ml.b5 && this.state && this.state.speedKmh > vmax) {
        this.state.speedKmh = vmax;
        if (this.state.gLong > 0) this.state.gLong = 0;
      }
      return o;
    };
  }
  function mlB5Ende() {
    mlB5Tempo(false);
    mlB5Oberflaeche(false);
    VF.mlB5Mauer = null;
    mlZeigen(true);
    const B = ml.b5;
    if (B && B.phase === 'fertig') { ml.fahrt.fertig = true; mlBildrate(ml.fahrt); mlWeiterZu(mlNaechster('B5')); }
    else { ml.abbrueche++; ml.schritt = 'abbruch'; }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }
  // Datensatz der Studie (in mlSpeichern unter b5).
  function mlB5Datensatz() {
    const B = ml.b5 || mlB5Neu();
    return { fragebogen: 'Mini-IPIP (Donnellan et al., 2006), 20 Aussagen, Antwort 1 bis 5',
      antworten: B.ant.slice(), zeiten_ms: B.ms.slice(), wiederholungen: B.wdh.slice(),
      probefahrt: B.kal.map((x) => ({ ziel: x.ziel, tor: x.tor })), probefahrt_fehler: mlB5KalFehler(B.kal), probefahrt_daneben: B.kalDaneben,
      werte: mlB5Werten(B.ant), norm: { quelle: ML_B5_NORM.quelle, geprueft: ML_B5_NORM.geprueft,
        werte: ML_B5_FAKTOREN.reduce((o, [f]) => { o[f] = Object.assign({}, ML_B5_NORM[f]); return o; }, {}) },
      reihen: B.reihen, tempo_max_kmh: ML_B5_KMH };
  }
  // Ergebnis: je Eigenschaft Wert, Prozentrang und 95-%-Bereich, dazu ein Balken (Prozentrang 0 bis 100).
  function mlB5ErgebnisHtml(r) {
    const b = r.b5 || {}, W = b.werte || {}, zahl = (x, n) => Number(x).toLocaleString(mlSpr(), { minimumFractionDigits: n, maximumFractionDigits: n });
    let h = '<table class="ml-tab"><tbody><tr><td>' + mlEsc(t('Auto')) + '</td><td><img class="ml-auto-klein" src="' + mlEsc(vfVorschauUrl(r.auto || 'v5r')) + '" alt="' + mlEsc(mlAutoName(r.auto || 'v5r')) + '"></td></tr>'
      + '<tr><td>' + mlEsc(t('Probefahrt durch die Tore')) + '</td><td id="ml-b5-kal">' + mlEsc(mlT('{k} von {m} Toren richtig', { k: (b.probefahrt || []).length - (b.probefahrt_fehler || 0), m: (b.probefahrt || []).length })) + '</td></tr></tbody></table>';
    h += '<div class="ml-b5-werte">';
    for (const [f, name] of ML_B5_FAKTOREN) {
      const w = W[f];
      if (!w) { h += '<div class="ml-b5-zug"><b>' + mlEsc(t(name)) + '</b> <span class="ml-leise">' + mlEsc(t('keine')) + '</span></div>'; continue; }
      // Raenge direkt aus dem Wert (nicht aus den gerundeten im Datensatz), damit hier dieselbe Zahl steht wie in der Erklaerung.
      const p = Math.max(0, Math.min(100, w.prozentrang)), lo = Math.max(0, Math.min(100, w.ki_prozentrang[0])), hi = Math.max(0, Math.min(100, w.ki_prozentrang[1]));
      const N = ML_B5_NORM[f], rang = mlwB5Rang(N, w.roh), bereich = mlwB5Bereich(N, w.roh).map((x) => mlwB5Rang(N, x));
      h += '<div class="ml-b5-zug" data-faktor="' + f + '"><div class="ml-b5-kopf"><b>' + mlEsc(t(name)) + '</b><span>' + mlEsc(mlT('Prozentrang {p}', { p: rang })) + '</span></div>'
        + '<div class="ml-b5-balken" role="img" aria-label="' + mlEsc(mlT('Prozentrang {p}', { p: rang })) + '"><i class="ml-b5-band" style="left:' + lo.toFixed(1) + '%;width:' + Math.max(0.5, hi - lo).toFixed(1) + '%"></i><i class="ml-b5-mitte"></i><i class="ml-b5-punkt" style="left:' + p.toFixed(1) + '%"></i></div>'
        + '<div class="ml-leise">' + mlEsc(mlT('Wert {w} von 5, 95 % Bereich {a} bis {b} (Prozentrang {c} bis {d})', { w: zahl(w.roh, 2), a: zahl(w.ki[0], 2), b: zahl(w.ki[1], 2), c: bereich[0], d: bereich[1] })) + '</div></div>';
    }
    h += '</div><p class="ml-leise">' + mlEsc(t('Der Wert ist das Mittel deiner vier Antworten zu einer Eigenschaft (1 bis 5; bei umgekehrt formulierten Aussagen zählt 6 minus deine Antwort). Der Prozentrang sagt, wie viel Prozent der Vergleichsgruppe einen niedrigeren Wert haben. Der blaue Balken ist der 95-%-Bereich (Konfidenzintervall): Vier Aussagen messen nur ungenau, dein wahrer Wert kann höher oder niedriger liegen. Das ist keine Diagnose.')) + '</p>'
      + '<p class="ml-leise">' + mlEsc(mlT('Fragebogen: Mini-IPIP (IPIP, gemeinfrei). Vergleichsgruppe: 2.663 Studierende im ersten Studienjahr in den USA ({q}, Studie 1). Dort wurde gefragt, wie gut jede Aussage zutrifft; hier wird nach Zustimmung gefragt.', { q: ML_B5_NORM.quelle })) + '</p>';
    return h;
  }

  // Eingabegeraet: was waehrend der Fahrten benutzt wurde.
  window.addEventListener('keydown', (e) => { if (ml && VF.aktiv && /^Arrow|^[wasd]$/i.test(e.key)) ml.eingabe.tastatur = true; }, true);
  window.addEventListener('touchstart', () => { if (ml && VF.aktiv) ml.eingabe.touch = true; }, { capture: true, passive: true });
  window.addEventListener('gamepadconnected', () => { if (ml) ml.eingabe.gamepad = true; });

  // Datensatz (nur auf dem Geraet; Senden erst nach dem Ethikvotum, MANYLAPS_SENDEN). Gewertet ist nur der erste
  // Durchgang einer Studie; Wiederholungen werden mit gewertet: false gespeichert.
  // 0.7.0: vorwissen (die Erklaerung dieser Studie war schon offen), kurse_vorher (wie viele Erklaerungen insgesamt), Bildrate.
  function mlSpeichern() {
    const prof = mlProfil() || {}, r = ml.runden, vor = mlwVorwissen(ml.studie || 'btae');
    ml.grund = mlwNichtGewertet(ml.studie || 'btae');
    const rec = {
      studie: ml.studie || 'btae', code: prof.code, zeit: new Date().toISOString(), version: ML_VERSION, omegasim: mlOmegaVersion().slice(0, 20),
      sprache: mlSpr(), alter: prof.alter, geschlecht: prof.geschlecht, auto: ml.auto,
      einschaetzung_vorher: ml.vorher, einschaetzung_nachher: ml.nachher, bedingung: ml.bedingung || null,
      anker_s: ml.anker_s, anker_antwort: ml.anker_antwort || null, schaetzung_s: ml.schaetzung_s,
      ziel_s: ml.ziel_s, gefallen: ml.gefallen, tausch: ml.tausch, auto_vorher: ml.auto_vorher,
      uebung_ms: ml.uebung[0] || null, runden_ms: r.slice(), beste_ms: r.length ? Math.min.apply(null, r) : null, mittel_ms: mlMittel(r),
      eingabe: Object.keys(ml.eingabe).sort().join('+') || 'unbekannt',
      bildschirm: window.innerWidth < 600 ? 'klein' : window.innerWidth < 1100 ? 'mittel' : 'gross',
      abbrueche: ml.abbrueche, strecke: ml.studie === 'bigfive' ? 'mlkorridor' : ML_STRECKE, fahrbahn: 'asphalt', randsteine: ml.studie === 'bigfive' ? 'mauern' : 'beidseitig',
      bilder_s: ml.bilder_s, grafik_stufe: ml.grafik_stufe, vorwissen: vor.vorwissen, kurse_vorher: vor.kurse_vorher,
      gewertet: !ml.grund, gesendet: false,
    };
    if (ml.studie === 'bigfive') rec.b5 = mlB5Datensatz();
    const l = mlListe();
    l.push(rec);
    mlSchreiben(ML_STORE, l);
    ml.rec = rec;
    if (MANYLAPS_SENDEN) { /* nach dem Ethikvotum: eigener Endpunkt, nie das Challenge-Blatt von OmegaSim */ }
  }

  // ---- Start: das Portal ueberdeckt OmegaSim ----
  function mlStart() {
    mlWerteSetzen();
    mlAufbauen();
    ml = mlNeu();
    if ((window.__mlBlockiert || []).some((x) => x.art === 'speicher')) ml.schritt = 'speicher';
    // Fahrdaten des Vulture V5.R fuer jedes Modell (60d-virtuell.js liest window.OMEGA_PHYSIK).
    fetch('img/autos/v5r/auto.json').then((r) => r.json()).then((m) => { if (m && m.physik) window.OMEGA_PHYSIK = m.physik; }).catch(() => { /* dann die des Modells */ });
    mlZeichnen();
    // Ladebild (editions/manylaps/lade.html) erst ausblenden, nachdem #ml-app gezeichnet wurde (v1.8.188: Doppel-rAF).
    const lade = $('ml-lade');
    if (lade) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        lade.classList.add('ml-weg');
        setTimeout(() => lade.remove(), 600);
      }));
    }
  }
  if (window.OMEGA_EDITION === 'manylaps') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mlStart); else mlStart();
  }
