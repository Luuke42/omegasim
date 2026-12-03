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
  // Nur in der Ausgabe (tools/build_manylaps.py): diese Datei liegt in editions/manylaps/, nicht in src/. vor.js hat vorher
  // Senden gesperrt, den Speicher auf "manylaps:..." umgeleitet und OMEGA_RAND_FARBEN gesetzt.
  const ML_VERSION = '0.4.0';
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
    'Stell ein, wie viel Prozent der anderen schlechter fahren als du. 50 % heißt genau durchschnittlich.': ['Set what percentage of the others drive worse than you. 50 % means exactly average.', 'Indica qué porcentaje de los demás conduce peor que tú. 50 % significa exactamente en la media.'],
    'Ich fahre besser als {p} % der anderen.': ['I drive better than {p} % of the others.', 'Conduzco mejor que el {p} % de los demás.'],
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
    'besser als {p} %': ['better than {p} %', 'mejor que el {p} %'],
    'Auto': ['Car', 'Coche'],
    'keine': ['none', 'ninguna'],
    'Wie viele tatsächlich langsamer waren, siehst du hier, sobald die Studie mit Ethikvotum läuft. Im Testbetrieb gibt es noch keinen Vergleich.': ['Once the study runs with ethics approval, you will see here how many were actually slower. In test mode there is no comparison yet.', 'Cuando el estudio funcione con aprobación ética, verás aquí cuántos fueron realmente más lentos. En modo de prueba aún no hay comparación.'],
    'Dieser Durchgang zählt nicht. Gewertet wird nur dein erster.': ['This run does not count. Only your first run is counted.', 'Esta partida no cuenta. Solo cuenta la primera.'],
    'Worum es ging': ['What this was about', 'De qué se trataba'],
    'Die meisten Menschen halten sich für bessere Fahrerinnen und Fahrer als der Durchschnitt. Für die Mehrheit kann das nicht stimmen. Man nennt das den Better-than-average-Effekt. Diese Studie prüft, ob es ihn auch im virtuellen Rennspiel gibt und ob sich die Einschätzung nach dem Fahren ändert.': ['Most people think they drive better than average. That cannot be true for the majority. This is called the better-than-average effect. This study tests whether it also shows up in a virtual racing game and whether the rating changes after driving.', 'La mayoría de las personas cree que conduce mejor que la media. Eso no puede ser cierto para la mayoría. Se llama efecto mejor que la media. Este estudio comprueba si también aparece en un juego de carreras virtual y si la valoración cambia después de conducir.'],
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
    'Das sind 10 % weniger als deine Übungsrunde.': ['That is 10 % less than your practice lap.', 'Es un 10 % menos que tu vuelta de práctica.'],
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
    'Menschen hängen oft mehr an etwas, das sie selbst gewählt haben, auch wenn alles vom Zufall abhängt. In einer bekannten Studie von 1975 wollten Leute ein selbst gewähltes Lotterielos viel teurer verkaufen als ein zugeteiltes. Hier fahren alle Autos gleich. Diese Studie prüft, ob die eigene Wahl trotzdem ändert, wie gern man ein Auto fährt und ob man es eintauscht.': ['People often value something more when they chose it themselves, even when everything depends on chance. In a well-known study from 1975, people asked a much higher price for a lottery ticket they had chosen than for one they had been given. Here all cars drive the same. This study tests whether choosing still changes how much people like driving a car and whether they swap it.', 'Las personas suelen valorar más algo que han elegido ellas mismas, aunque todo dependa del azar. En un estudio conocido de 1975, la gente pedía mucho más dinero por un billete de lotería elegido que por uno asignado. Aquí todos los coches se conducen igual. Este estudio comprueba si elegir cambia aun así cuánto gusta conducir un coche y si se cambia.'],
    'Fährt man schneller, wenn ein anderes Auto mitfährt? Schon 1898 fiel auf, dass Radfahrer mit Schrittmacher oder Gegner schneller waren als allein. Diese Studie vergleicht die Rundenzeiten von Spielern, die allein fahren, mit denen von Spielern mit Gegner.': ['Do people drive faster when another car is on the track? As early as 1898 it was noticed that cyclists were faster with a pacemaker or opponent than alone. This study compares the lap times of players who drive alone with those of players with an opponent.', '¿Se conduce más rápido cuando hay otro coche en la pista? Ya en 1898 se observó que los ciclistas eran más rápidos con un marcapasos o un rival que solos. Este estudio compara los tiempos por vuelta de quienes conducen solos con los de quienes tienen un rival.'],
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
             bedingung: '', anker_s: null, anker_antwort: '', schaetzung_s: null, ziel_s: null, gefallen: null, tausch: null, auto_vorher: null };
  }
  function mlCode() {
    const z = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = new Uint8Array(8);
    try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < 8; i++) a[i] = Math.floor(Math.random() * 256); }
    return 'ML-' + Array.from(a, (b) => z[b % z.length]).join('');
  }
  function mlEsc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  function mlT(s, w) { let r = t(s); if (w) Object.keys(w).forEach((k) => { r = r.split('{' + k + '}').join(w[k]); }); return r; }
  function mlSpr() { return (typeof lang === 'string' && lang) || 'de'; }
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
.ml-sprachen{margin-left:auto;display:flex;gap:4px}
#ml-app .ml-sprachen button{min-width:44px;padding:4px 8px;font-size:13px}
.ml-test{background:#3a2a05;color:#f8dd8b;border-bottom:1px solid #5c4710;padding:8px 16px;font-size:14px}
.ml-karte{max-width:680px;margin:20px auto 40px;padding:0 16px}
.ml-karte h1{font-size:24px;margin:8px 0 12px;line-height:1.25}
.ml-karte h2{font-size:18px;margin:22px 0 8px}
.ml-karte p{margin:8px 0}
.ml-motto{font-size:26px;font-weight:800;line-height:1.2;margin:10px 0 8px}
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
@media (max-width:600px){.ml-hud{top:56px;font-size:13px}.ml-motto{font-size:22px}}
@media (max-width:480px){.ml-karte h1{font-size:21px}.ml-kopf{padding:10px 12px}}
`;
  function mlAufbauen() {
    if ($('ml-app')) return;
    const st = document.createElement('style');
    st.textContent = ML_CSS;
    document.head.appendChild(st);
    const app = document.createElement('div');
    app.id = 'ml-app';
    app.setAttribute('data-i18n-skip', '');
    document.body.appendChild(app);
    app.addEventListener('click', mlKlick);
    app.addEventListener('input', mlEingabe);
    app.addEventListener('change', mlEingabe);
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
             skala: ['0 %<br>' + mlEsc(t('schlechter als alle')), '50 %<br>' + mlEsc(t('durchschnittlich')), '100 %<br>' + mlEsc(t('besser als alle'))],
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
    if (r.studie === 'anker') return mlT('Die Frage nach {x} Sekunden war ein Anker: Manche bekamen eine niedrige Zahl, manche eine hohe. Viele Studien zeigen, dass eine solche Zahl spätere Schätzungen in ihre Richtung zieht, auch wenn sie zufällig ist. Diese Studie prüft, ob das auch für die eigene Rundenzeit gilt.', { x: r.anker_s });
    if (r.studie === 'ziel') return t('Ein genaues, schweres Ziel führt oft zu besseren Leistungen als die Bitte, sein Bestes zu geben. Das zeigen viele Studien zur Zielsetzung. Manche bekamen hier eine Zielzeit aus ihrer Übungsrunde, manche nicht. Diese Studie prüft, ob ein Ziel auch im Rennspiel schneller macht.');
    if (r.studie === 'wahl') return t('Menschen hängen oft mehr an etwas, das sie selbst gewählt haben, auch wenn alles vom Zufall abhängt. In einer bekannten Studie von 1975 wollten Leute ein selbst gewähltes Lotterielos viel teurer verkaufen als ein zugeteiltes. Hier fahren alle Autos gleich. Diese Studie prüft, ob die eigene Wahl trotzdem ändert, wie gern man ein Auto fährt und ob man es eintauscht.');
    if (r.studie === 'gegner') return t('Fährt man schneller, wenn ein anderes Auto mitfährt? Schon 1898 fiel auf, dass Radfahrer mit Schrittmacher oder Gegner schneller waren als allein. Diese Studie vergleicht die Rundenzeiten von Spielern, die allein fahren, mit denen von Spielern mit Gegner.');
    return t('Die meisten Menschen halten sich für bessere Fahrerinnen und Fahrer als der Durchschnitt. Für die Mehrheit kann das nicht stimmen. Man nennt das den Better-than-average-Effekt. Diese Studie prüft, ob es ihn auch im virtuellen Rennspiel gibt und ob sich die Einschätzung nach dem Fahren ändert.');
  }
  function mlStudie() { return ML_STUDIEN.find((x) => x.id === ml.studie) || ML_STUDIEN[0]; }
  // Naechster Schritt der Studie nach dem Schritt "von" (bei den Fahrten nach UEBUNG bzw. MESSUNG).
  function mlNaechster(von) { const ab = mlStudie().ablauf; const i = ab.indexOf(von); return i >= 0 ? ab[i + 1] : null; }
  function mlDatum(iso) { try { return new Date(iso).toLocaleDateString(mlSpr()); } catch (e) { return ''; } }

  function mlZeichnen() {
    const app = $('ml-app');
    if (!app) return;
    if (!ml) ml = mlNeu();
    const spr = mlSpr();
    app.setAttribute('lang', spr);
    let h = '<div class="ml-kopf"><span class="ml-name">MANYLAPS</span><span class="ml-wip">WIP</span>'
      + '<div class="ml-sprachen" role="group" aria-label="' + mlEsc(t('Sprache')) + '">'
      + ['de', 'en', 'es'].map((s) => '<button type="button" data-ml-sprache="' + s + '"' + (s === spr ? ' class="ml-an" aria-pressed="true"' : ' aria-pressed="false"') + '>' + s.toUpperCase() + '</button>').join('')
      + '</div></div>'
      + '<div class="ml-test"><b>' + mlEsc(t('Testbetrieb')) + ':</b> ' + mlEsc(t('Es werden keine Daten gesendet. Alles bleibt auf diesem Gerät.')) + '</div>'
      + '<div class="ml-karte">';
    const s = ml.schritt, prof = mlProfil();
    const zurUebersicht = '<button type="button" data-ml="portal">' + mlEsc(t('Zur Übersicht')) + '</button>';
    const zurueck = '<button type="button" data-ml="zurueck">' + mlEsc(t('Zurück')) + '</button>';
    if (s === 'speicher') {
      h += '<h1>ManyLaps</h1><p>' + mlEsc(t('Der Speicher dieses Browsers lässt sich nicht abtrennen. Deshalb startet ManyLaps nicht.')) + '</p>';
    } else if (s === 'portal' && !prof) {
      h += '<p class="ml-motto">' + mlEsc(t('ManyLaps: Spiel ein virtuelles Rennspiel für die Wissenschaft!')) + '</p>'
        + '<p>' + mlEsc(t('ManyLaps wiederholt bekannte Befunde der Psychologie. Jede Studie dauert ein paar Minuten und findet in einem virtuellen Rennspiel statt.')) + '</p>'
        + '<h2>' + mlEsc(t('Bevor es losgeht')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(t('Diese Angaben machst du nur einmal. Sie gelten für alle Studien.')) + '</p>'
        + '<h2>' + mlEsc(t('Einwilligung')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(t('Platzhalter: Der endgültige Text kommt mit dem Ethikvotum.')) + '</p><ul>'
        + ['Die Teilnahme ist freiwillig. Du musst mindestens 18 Jahre alt sein.', 'Du kannst jederzeit aufhören. Das hat keine Nachteile für dich.',
           'Gespeichert werden Alter, Geschlecht, deine Antworten, deine Rundenzeiten und das Eingabegerät. Dazu kommt ein zufälliger Code, aber nicht dein Name.',
           'Im Testbetrieb wird nichts gesendet. Deine Daten bleiben nur auf diesem Gerät, und du kannst sie hier löschen.']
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
      h += '<p class="ml-motto">' + mlEsc(t('ManyLaps: Spiel ein virtuelles Rennspiel für die Wissenschaft!')) + '</p>'
        + '<p>' + mlEsc(t('ManyLaps wiederholt bekannte Befunde der Psychologie. Jede Studie dauert ein paar Minuten und findet in einem virtuellen Rennspiel statt.')) + '</p>'
        + '<h2>' + mlEsc(t('Studien')) + '</h2>'
        + ML_STUDIEN.map((st) => {
          const erst = mlErster(st.id);
          return '<div class="ml-studie" data-studie="' + st.id + '">'
            + (st.bild ? '<img class="ml-studie-bild" src="' + mlEsc(st.bild) + '" alt="" loading="lazy">' : '')
            + '<h3>' + mlEsc(t(st.titel)) + '</h3>'
            + '<p>' + mlEsc(t(st.text)) + '</p>'
            + '<p class="ml-leise">' + mlEsc(mlT('etwa {n} Minuten', { n: st.dauer })) + '. '
            + mlEsc(erst ? mlT('Gespielt am {d}', { d: mlDatum(erst.zeit) }) : t('Noch nicht gespielt')) + '.</p>'
            + '<div class="ml-knoepfe">'
            + (erst ? '<button type="button" class="ml-los" data-ml="meine" data-studie="' + st.id + '">' + mlEsc(t('Meine Ergebnisse')) + '</button>'
                + '<button type="button" data-ml="start" data-studie="' + st.id + '">' + mlEsc(t('Nochmal spielen (zählt nicht)')) + '</button>'
              : '<button type="button" class="ml-los" data-ml="start" data-studie="' + st.id + '">' + mlEsc(t('Starten')) + '</button>')
            + '</div></div>';
        }).join('')
        + '<h2>' + mlEsc(t('Deine Angaben')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(mlT('{a} Jahre, {g}. Dein Code: {c}', { a: prof.alter, g: t(g ? g[1] : 'keine Angabe'), c: prof.code })) + '</p>'
        + (ml.loeschen ? '<p class="ml-hinweis">' + mlEsc(t('Wirklich alles löschen? Dazu nochmal tippen.')) + '</p>' : '')
        + '<div class="ml-knoepfe"><button type="button" class="ml-warn" data-ml="loeschen">' + mlEsc(t('Alle meine Daten löschen')) + '</button></div>';
    } else if (s === 'meine') {
      const st = mlStudie(), r = mlErster(st.id);
      h += '<h1>' + mlEsc(t(st.titel)) + '</h1><h2>' + mlEsc(t('Meine Ergebnisse')) + '</h2>'
        + (r ? mlErgebnisHtml(r) : '<p>' + mlEsc(t('Noch nicht gespielt')) + '</p>')
        + '<div class="ml-knoepfe">' + zurUebersicht + '</div>';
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
      h += '<h1>' + mlEsc(ml.fahrt && ml.fahrt.art === 'uebung' ? t('Übungsrunde') : t('Jetzt drei gewertete Runden')) + '</h1>'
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
        + (r.gewertet === false ? '<p class="ml-hinweis">' + mlEsc(t('Dieser Durchgang zählt nicht. Gewertet wird nur dein erster.')) + '</p>' : '')
        + mlErgebnisHtml(r)
        + '<h2>' + mlEsc(t('Worum es ging')) + '</h2>'
        + '<p>' + mlEsc(mlErklaerung(r)) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="portal">' + mlEsc(t('Fertig')) + '</button></div>';
    }
    h += '</div><div class="ml-fuss">' + mlEsc(mlT('ManyLaps {v}. Auf Grundlage von OmegaSim {o} (AGPL-3.0).', { v: ML_VERSION, o: mlOmegaVersion() }))
      + ' <a href="https://github.com/LukasRoeseler/btsr" target="_blank" rel="noopener noreferrer">' + mlEsc(t('Quelltext')) + '</a></div>';
    app.innerHTML = h;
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
  const ML_VORHER = { steuerung: 'auto' };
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
    const sp = ev.target.closest('[data-ml-sprache]');
    if (sp) { if (typeof setLang === 'function') setLang(sp.dataset.mlSprache); mlZeichnen(); return; }
    const au = ev.target.closest('[data-ml-auto]');
    if (au) { ml.auto = au.dataset.mlAuto; mlZeichnen(); return; }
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
      else { try { localStorage.removeItem(ML_STORE); localStorage.removeItem(ML_PROFIL_STORE); } catch (e) { /* privat */ } ml = mlNeu(); }
    } else if (a === 'weiter') mlWeiterZu(mlNaechster(ml.schritt));
    else if (a === 'anker') { ml.anker_antwort = b.dataset.wert; mlWeiterZu(mlNaechster('anker')); }
    else if (a === 'tausch') { ml.tausch = b.dataset.wert === 'tauschen'; if (ml.tausch) mlTauschen(); mlWeiterZu(mlNaechster('tausch')); }
    else if (a === 'zurueck') ml.schritt = ML_VORHER[ml.schritt] || ml.schritt;
    else if (a === 'uebung') { mlFahrtStarten('uebung'); return; }
    else if (a === 'messung') { mlFahrtStarten('messung'); return; }
    else if (a === 'nochmal') { mlFahrtStarten(ml.fahrt ? ml.fahrt.art : 'uebung'); return; }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }

  // ---- Nur das Auto, keine Einstellungen (BESTELLT 01.12.2026) ----
  // "There should be no settings and it should only be one car, one track, one feeling, one weather, no tyre wear etc.
  // There shouldn't be any sounds except car sounds." Feste Werte der App (wie die Schnell-Einstellung "Einfach", dazu
  // ohne jede Ansage), und die Funktionen, die etwas anderes als das Auto hoeren lassen oder eine Einstellung aendern,
  // tun hier nichts. Die Ausgabe liefert ausserdem nur Klangdateien des Autos aus (editions/manylaps/klang.json).
  const ML_WERTE = { 'setting-announce': false, 'setting-announce-sektor': false, 'setting-announce-stand': false,
    'setting-announce-damage': false, 'setting-announce-fuel': false, 'setting-announce-tyre': false, 'setting-announce-rain': false,
    'setting-announce-pit': false, 'setting-announce-battery': false, 'setting-announce-battery-crit': false, 'amb-enable': false,
    'setting-fuel-drain': 0, 'setting-tyres': 0, 'setting-autoshift': true, 'setting-crash-schaden': false, 'setting-crash-damage': false,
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
  // Licht bleibt aus (Mittag; Dreieck und Licht-Knopf schalten es sonst um).
  function mlLichtAus() {
    if (!VF.aktiv) return;
    try { if (headlightsOn) headlightsOn = false; } catch (e) { /* ohne */ }
    requestAnimationFrame(mlLichtAus);
  }

  // ---- Fahrt ----
  // Gleiche Bedingungen fuer alle: Fahrdaten des Vulture V5.R (OMEGA_PHYSIK) fuer jedes Modell, keine NPCs, kein Geist,
  // GT3-Fahrgefuehl, Automatik, Quality (mit Bildraten-Wache), Mittag, trocken, Asphalt, RoRe-Rasen, Originallack.
  function mlEinstellen(art) {
    const npcs = ml.studie === 'gegner' && ml.bedingung === 'gegner' && art === 'messung' ? 1 : 0;
    try {
      localStorage.setItem(VF_AUTO_STORE, ML_AUTOS.indexOf(ml.auto) >= 0 ? ml.auto : 'v5r');
      localStorage.setItem(VF_NPC_STORE, String(npcs));
      localStorage.setItem(VF_GEIST_STORE, 'aus');
      localStorage.setItem(VF_SCHALTUNG_STORE, 'auto');
    } catch (e) { /* Speicher */ }
    vfHandlingSetzen('gt3');
    vfGrafikSetzen('qual');
    vfTageszeitSetzen('mittag');
    vfBahnSetzen('asphalt', false);   // BESTELLT: "The track texture should be the asphalt one"
    vfBodenSetzen('rore');
    vfLackSetzen('');
    if (typeof setWeather === 'function') { try { setWeather('dry'); } catch (e) { /* ohne */ } }
    vfNpcFest = npcs;
  }
  // Der Gegner ist immer ein Vulture V5.R (gleiches Modell, gleiche Fahrdaten, Motorklang ausgeliefert).
  try { VF_NPC_POOL.length = 0; VF_NPC_POOL.push('v5r'); } catch (e) { /* ohne */ }
  function mlHud(text) { const h = $('ml-hud'); if (!h) return; h.hidden = !text; h.textContent = text || ''; }
  function mlRundeText(f) {
    if (f.art === 'uebung') return t('Übungsrunde');
    const w = { n: f.runden.length + 1, m: f.soll, x: ml.ziel_s };
    return ml.studie === 'ziel' && ml.ziel_s ? mlT('Runde {n} von {m}, Ziel {x} s', w) : mlT('Runde {n} von {m}', w);
  }
  function mlFahrtStarten(art) {
    if (VF.aktiv) return;
    mlEinstellen(art);
    ml.fahrt = { art, runden: [], soll: art === 'uebung' ? ML_UEBUNG_RUNDEN : ML_MESS_RUNDEN, fertig: false };
    mlZeigen(false);
    let ok = false;
    try { ok = virtuellStarten({ tiles: codeToTrack(ML_STRECKE).tiles, studie: true }); } catch (e) { ok = false; }
    if (!ok) { mlZeigen(true); ml.schritt = 'startfehler'; mlZeichnen(); return; }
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
      mlWeiterZu(mlNaechster('MESSUNG'));
    }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }

  // Eingabegeraet: was waehrend der Fahrten benutzt wurde.
  window.addEventListener('keydown', (e) => { if (ml && VF.aktiv && /^Arrow|^[wasd]$/i.test(e.key)) ml.eingabe.tastatur = true; }, true);
  window.addEventListener('touchstart', () => { if (ml && VF.aktiv) ml.eingabe.touch = true; }, { capture: true, passive: true });
  window.addEventListener('gamepadconnected', () => { if (ml) ml.eingabe.gamepad = true; });

  // Datensatz (nur auf dem Geraet; Senden erst nach dem Ethikvotum, MANYLAPS_SENDEN). Gewertet ist nur der erste
  // Durchgang einer Studie; Wiederholungen werden mit gewertet: false gespeichert.
  function mlSpeichern() {
    const prof = mlProfil() || {}, r = ml.runden;
    const rec = {
      studie: ml.studie || 'btae', code: prof.code, zeit: new Date().toISOString(), version: ML_VERSION, omegasim: mlOmegaVersion().slice(0, 20),
      sprache: mlSpr(), alter: prof.alter, geschlecht: prof.geschlecht, auto: ml.auto,
      einschaetzung_vorher: ml.vorher, einschaetzung_nachher: ml.nachher, bedingung: ml.bedingung || null,
      anker_s: ml.anker_s, anker_antwort: ml.anker_antwort || null, schaetzung_s: ml.schaetzung_s,
      ziel_s: ml.ziel_s, gefallen: ml.gefallen, tausch: ml.tausch, auto_vorher: ml.auto_vorher,
      uebung_ms: ml.uebung[0] || null, runden_ms: r.slice(), beste_ms: r.length ? Math.min.apply(null, r) : null, mittel_ms: mlMittel(r),
      eingabe: Object.keys(ml.eingabe).sort().join('+') || 'unbekannt',
      bildschirm: window.innerWidth < 600 ? 'klein' : window.innerWidth < 1100 ? 'mittel' : 'gross',
      abbrueche: ml.abbrueche, strecke: ML_STRECKE, fahrbahn: 'asphalt', randsteine: 'beidseitig',
      gewertet: !mlErster(ml.studie || 'btae'), gesendet: false,
    };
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
    // Ladebild (editions/manylaps/lade.html) ausblenden, sobald die Startseite steht.
    const lade = $('ml-lade');
    if (lade) { lade.classList.add('ml-weg'); setTimeout(() => lade.remove(), 600); }
  }
  if (window.OMEGA_EDITION === 'manylaps') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mlStart); else mlStart();
  }
