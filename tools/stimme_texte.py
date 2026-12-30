# -*- coding: utf-8 -*-
"""Was die App sagen kann, zerlegt in Bausteine (fuer tools/stimme.py).

Vier Sprecher: 'sprecher' ueber die Lautsprecher an der Strecke (Intro, Rennstand, Ergebnis, Flaggen, Strafen, Meisterschaft),
'funk' der Renningenieur (Rundenzeiten, Tank, Reifen, Schaden, Box, Statusansage), 'beifahrer' (Pacenotes), 'tutorial'.

saetze(wer, spr) liefert Traegersaetze. Ein Traegersatz ist eine Liste von (Schluessel, gesprochener Text); der Satz wird am Stueck
gesprochen und danach an den Grenzen zerschnitten. Teile ohne Schluessel ('') geben nur den Zusammenhang, damit Betonung und
Uebergang stimmen: "Vierundzwanzig Komma" klingt vor einer Ziffer anders als fuer sich allein.

SCHLUESSEL sind der Text, wie ihn die App schreibt, vereinfacht durch norm(): klein, Ziffern statt Zahlwoertern bis zwoelf, keine
Satzzeichen. Ein Punkt am Ende heisst: letzter Baustein vor einem Satzende (Punkt, Ausrufezeichen; nach Komma und Doppelpunkt geht es weiter). '#2', '#3' sind andere Fassungen desselben Bausteins;
die App nimmt jedes Mal eine andere. Der gesprochene Text darf vom Schluessel abweichen ("bestzeit." klingt "Neue Bestzeit!").
Das Gegenstueck in der App ist stimmeFolge() in src/80m-stimmen.js; der Selbsttest prueft, dass sie jeden Satz zusammenbekommt.
"""
import re

EINER = ['null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn',
         'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn']
ZEHNER = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig']
ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen',
        'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']


def zahl(n, spr):
    if spr == 'de':
        if n >= 100: return ('' if n < 200 else EINER[n // 100].replace('eins', 'ein')) + 'hundert' + (zahl(n % 100, spr) if n % 100 else '')
        if n < 20: return EINER[n]
        return ('' if n % 10 == 0 else EINER[n % 10].replace('eins', 'ein') + 'und') + ZEHNER[n // 10]
    if n >= 100: return ONES[n // 100] + ' hundred' + (' and ' + zahl(n % 100, spr) if n % 100 else '')
    if n < 20: return ONES[n]
    return TENS[n // 10] + ('' if n % 10 == 0 else ' ' + ONES[n % 10])


WORTE = {'de': {w: str(i) for i, w in enumerate(EINER[:13])}, 'en': {w: str(i) for i, w in enumerate(ONES[:13])}}


def norm(text, spr):
    """Text -> Woerter ohne Satzzeichen, wie stimmeWorte() in der App (dort steht dieselbe Regel)."""
    s = text.lower()
    s = re.sub(r'(\d+)[.,](\d)(?!\d)', r'\1 komma \2' if spr == 'de' else r'\1 point \2', s)
    return ' '.join(WORTE[spr].get(w, w) for w in re.findall(r'[^\W_]+', s))


def gross(s): return s[:1].upper() + s[1:]


FARBEN = {'de': ['weiße', 'schwarze', 'rote', 'blaue', 'grüne', 'gelbe', 'lilafarbene', 'orangene', 'mehrfarbige', ''],
          'en': ['white', 'black', 'red', 'blue', 'green', 'yellow', 'purple', 'orange', 'multicoloured', '']}
# Die Namen aus RENNSTAND_MODELLWORT und RENNSTAND_MODELLWORT_ECHT (src/80c-rennstand.js), genau so geschrieben.
MODELLE = {'de': ['Wagen', 'Bavaria', 'Boxer Neun Elf', 'FMC Stallion', 'Cavallo', 'Vektor', 'Apex GT', 'Mercora', 'Formel GP', 'Hansa 1303'],
           'en': ['car', 'Bavaria', 'Boxer nine eleven', 'FMC Stallion', 'Cavallo', 'Vektor', 'Apex GT', 'Mercora', 'Formula GP', 'Hansa 1303']}
MODELLE_ECHT = {'de': ['BMW', 'Porsche Neun Elf', 'Ford Mustang', 'Ferrari', 'Audi', 'McLaren', 'Mercedes', 'Red Bull', 'VW Käfer'],
                'en': ['BMW', 'Porsche nine eleven', 'Ford Mustang', 'Ferrari', 'Audi', 'McLaren', 'Mercedes', 'Red Bull', 'Volkswagen Beetle']}
GESPROCHEN = {'de': {'1303': 'Dreizehn Null Drei'}, 'en': {'1303': 'thirteen oh three'}}   # so liest man es vor
NAMEN = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta', 'Iota', 'Kappa', 'Lambda', 'My']


def _zahlen(S, spr, bis):
    """Rundenzeiten und Abstaende ("24 Komma" + "3."), dazu Zahlen vor einem Hauptwort ("Noch" + "24" + "Runden.")."""
    de = spr == 'de'; Z = lambda n: zahl(n, spr); S.append([('', 'Fünfundsechzig' if de else 'Sixty five'), ('komma' if de else 'point', 'Komma' if de else 'point'), ('', 'zwei.' if de else 'two.')])   # Notnagel fuer 60 bis 99
    for n in range(60): S.append([('%d %s' % (n, 'komma' if de else 'point'), gross(Z(n)) + (' Komma' if de else ' point')), ('', Z(2) + '.')])
    for n in list(range(100)) + [100, 200, 300]:
        if n <= bis or n >= 100: S.append([('', 'Noch' if de else 'Only'), (str(n), Z(n)), ('', 'Punkte.' if de else 'points.')])


def _phrasen(S, liste, spr):
    """Ganze Phrasen. 'a | b' = zwei Fassungen; ein '~' trennt den Baustein vom Zusammenhang dahinter, ein '^' von dem davor."""
    for e in liste:
        key, texte = e if isinstance(e, tuple) else (None, e)
        for i, t in enumerate(texte.split('|')):   # der erste Text gibt allen Fassungen den Schluessel
            t = t.strip(); vor = nach = ''; fremd = t.startswith('[en]')   # im deutschen Paket englisch gesprochen (tools/stimme.py)
            if '^' in t: vor, t = t.split('^', 1)
            if '~' in t: t, nach = t.split('~', 1)
            t = t.strip()
            if key is None: key = norm(t[4:] if fremd else t, spr) + ('.' if re.search(r'[.!?]$', t) else '')
            teil = [(key + ('#%d' % (i + 1) if i else ''), t)]
            if vor: teil.insert(0, ('', vor.strip()))
            if nach: teil.append(('', nach.strip()))
            S.append(teil)


def funk(spr):
    S = []; de = spr == 'de'; Z = lambda n: zahl(n, spr); _zahlen(S, spr, 99)
    if de:
        for d in range(10):
            S.append([('', 'Zwölf Komma'), ('%d.' % d, Z(d) + '.')]); S.append([('', 'Zwölf Komma'), ('%d sekunden.' % d, Z(d) + ' Sekunden.')])
        S.append([('1 minute', 'Eine Minute'), ('', 'zwölf Komma zwei.')])
        for m in range(2, 10): S.append([('%d minuten' % m, gross(Z(m)) + ' Minuten'), ('', 'zwölf Komma zwei.')])
        for n in range(1, 21): S.append([('platz %d' % n, 'Platz ' + Z(n)), ('', 'von zwölf.')])
        for n in range(2, 21): S.append([('', 'Platz zwei'), ('von %d.' % n, 'von ' + Z(n) + '.')])
        for n in range(1, 11): S.append([('sektor %d' % n, 'Sektor ' + Z(n) + ':'), ('', 'Bestzeit.')])
        for w in NAMEN: S.append([(w.lower(), w + ':'), ('', 'Akku fast leer.')])
        _phrasen(S, ['Noch ~ acht Runden.', 'Noch eine Runde.', 'Noch eine Minute.', 'Noch eine Minute ~ zwanzig Sekunden.',
            'Noch zwölf ^ Runden.', 'Noch zwölf ^ Minuten.', 'Noch zwölf ^ Minuten ~ zwanzig Sekunden.', 'Noch zwölf ^ Sekunden.', 'Noch zwölf ^ Liter.', 'Noch zwölf ^ Prozent.',
            'Letzte Runde: ~ zwölf Komma zwei.', 'Bestzeit: ~ zwölf Komma zwei.', 'Vorne: ~ zwölf Komma zwei.',
            'Hinten: ~ zwölf Komma zwei.', 'Tank: ~ zwölf Liter.', 'Schaden: ~ zwölf Prozent.',
            'Reifen weich: ~ zwölf Prozent.', 'Reifen mittel: ~ zwölf Prozent.', 'Reifen hart: ~ zwölf Prozent.', ('reifen regen', 'Regenreifen: ~ zwölf Prozent.'),
            ('bestzeit.', 'Neue Bestzeit! | Das ist Bestzeit! | Persönliche Bestzeit!'), 'Rennen läuft.', 'Rennen beendet.', 'Keine Daten.',
            ('achtung schaden kritisch.', 'Achtung, Schaden kritisch! | Der Schaden ist kritisch. Vorsicht! | Achtung, das Auto ist schwer beschädigt.'),
            ('tank fast leer.', 'Der Tank ist fast leer. | Wir haben kaum noch Sprit. | Achtung, Tank fast leer.'),
            ('reifen abgefahren.', 'Die Reifen sind abgefahren. | Die Reifen sind am Ende. | Achtung, kaum noch Grip. Die Reifen sind abgefahren.'),
            ('es regnet.', 'Es fängt an zu regnen. | Achtung, es regnet. | Regen setzt ein. Vorsicht!'),
            ('der regen hört auf.', 'Der Regen hört auf. | Es hört auf zu regnen.'),
            ('boxenstopp eingeleitet.', 'Verstanden, Boxenstopp. Die Crew ist bereit. | Box, Box! Die Crew ist bereit. | Boxenstopp eingeleitet.'),
            ('akku fast leer.', 'Akku fast leer.'), ('session abbrechen box anfahren.', 'Akku kritisch! Session abbrechen, Box anfahren!')], spr)
    else:
        for d in range(10):
            S.append([('', 'Twelve point'), ('%d.' % d, Z(d) + '.')]); S.append([('', 'Twelve point'), ('%d seconds.' % d, Z(d) + ' seconds.')])
        S.append([('1 minute', 'One minute'), ('', 'twelve point two.')])
        for m in range(2, 10): S.append([('%d minutes' % m, gross(Z(m)) + ' minutes'), ('', 'twelve point two.')])
        for n in range(1, 21): S.append([('position %d' % n, 'Position ' + Z(n)), ('', 'of twelve.')])
        for n in range(2, 21): S.append([('', 'Position two'), ('of %d.' % n, 'of ' + Z(n) + '.')])
        for n in range(1, 11): S.append([('sector %d' % n, 'Sector ' + Z(n) + ':'), ('', 'best time.')])
        for w in NAMEN: S.append([(w.lower(), w.replace('My', 'Mu') + ':'), ('', 'battery low.')])
        _phrasen(S, ['Only twelve ^ laps to go.', 'One lap to go.', 'One minute to go.', 'Only twelve ^ minutes to go.', 'Only twelve ^ seconds to go.',
            'Only twelve ^ minutes ~ twenty seconds to go.', 'Only twelve ^ litres.', 'Only twelve ^ percent.',
            'Last lap: ~ twelve point two.', 'Best lap: ~ twelve point two.', 'Ahead: ~ twelve point two.', 'Behind: ~ twelve point two.',
            'Fuel: ~ twelve litres.', 'Damage: ~ twelve percent.', ('tyres soft', 'Soft tyres: ~ twelve percent.'), ('tyres medium', 'Medium tyres: ~ twelve percent.'),
            ('tyres hard', 'Hard tyres: ~ twelve percent.'), ('tyres rain', 'Rain tyres: ~ twelve percent.'),
            ('best lap.', "New best lap! | That's your best lap! | Personal best!"), ('best time.', 'Best time! | New best time!'), 'Race running.', 'Race finished.', 'No data.',
            ('warning damage critical.', 'Warning, damage critical! | Damage is critical. Be careful! | Careful, the car is badly damaged.'),
            ('fuel almost empty.', 'Fuel is almost empty. | We are nearly out of fuel. | Warning, fuel almost empty.'),
            ('tyres worn out.', 'The tyres are worn out. | The tyres are gone. | Careful, hardly any grip. The tyres are gone.'),
            ('rain has started.', 'Rain has started. | It is starting to rain. | Rain on track. Be careful!'),
            ('the rain is stopping.', 'The rain is stopping. | Rain is easing off.'),
            ('pit stop initiated.', 'Copy that, pit stop. The crew is ready. | Box, box! The crew is ready. | Pit stop confirmed.'),
            ('battery low.', 'Battery low.'), ('abort session box now.', 'Battery critical! Abort session, box now!')], spr)
    return S


def sprecher(spr):
    S = []; de = spr == 'de'; Z = lambda n: zahl(n, spr); _zahlen(S, spr, 99)
    for f in FARBEN[spr]:
        for m in MODELLE[spr] + MODELLE_ECHT[spr]:
            t = laut = ('der ' if de else 'the ') + (f + ' ' if f else '') + m
            for a, b in GESPROCHEN[spr].items(): laut = laut.replace(a, b)
            S.append([('', 'Das war' if de else 'Here you are,'), (norm(t, spr) + '.', laut + '.')])
    if de:
        for d in range(1, 10): S.append([('', 'Zwölf Komma'), ('%d sekunden rückstand' % d, Z(d) + ' Sekunden Rückstand,'), ('', 'der BMW.')]); S.append([('', 'Zwölf Komma'), ('%d sekunden' % d, Z(d) + ' Sekunden'), ('', 'für Peter.')])
        for m in range(2, 10): S.append([('', 'Dahinter mit'), ('%d minuten und' % m, Z(m) + ' Minuten und'), ('', 'zwei Sekunden.')])
        for n in range(1, 13): S.append([('auf position %d' % n, 'Auf Position ' + Z(n) + ':'), ('', 'der BMW.')])
        for n in range(1, 11): S.append([('event %d' % n, 'Event ' + Z(n)), ('', 'von zwölf.')]); S.append([('', 'Event zwei'), ('von %d.' % n, 'von ' + Z(n) + '.')])
        for n in range(2, 11): S.append([('', 'Event zwei'), ('von %d' % n, 'von ' + Z(n)), ('', 'beendet.')])
        for n in range(1, 11): S.append([('sieger von event %d' % n, 'Sieger von Event ' + Z(n) + ':'), ('', 'der BMW.')])
        for n in range(1, 11): S.append([('', 'Achtung, Öl'), ('in sektor %d.' % n, 'in Sektor ' + Z(n) + '.')]); S.append([('sektor %d' % n, 'Sektor ' + Z(n)), ('', 'ist wieder frei.')])
        for n in range(1, 5): S.append([('spieler %d' % n, 'Spieler ' + Z(n)), ('', 'ist in der Box.')]); S.append([('', 'Zeitstrafe'), ('für spieler %d.' % n, 'für Spieler ' + Z(n) + '.')])
        _phrasen(S, ['Nach ~ sieben Runden:', 'Nach einer Runde: ~ Es führt der BMW.', 'Nach zwölf ^ Runden: ~ Es führt der BMW.', 'Es führt ~ der BMW.', ('gewonnen hat', 'Gewonnen hat ~ der BMW! | Und der Sieger ist ~ der BMW!'),
            'Dahinter mit ~ zwölf Komma zwei Sekunden Rückstand.', 'Dahinter: ~ der BMW.', 'Auf Platz drei mit ~ zwölf Komma zwei Sekunden Rückstand.', 'Auf Platz drei: ~ der BMW.',
            'Dahinter mit ^ einer Sekunde Rückstand, ~ der BMW.', 'Dahinter mit ^ einer Runde Rückstand, ~ der BMW.', 'Dahinter mit zwölf ^ Runden Rückstand, ~ der BMW.', 'Dahinter mit zwölf ^ Sekunden Rückstand, ~ der BMW.',
            'Dahinter mit ^ einer Minute und ~ zwei Sekunden Rückstand.', 'Dahinter mit zwölf ^ Minuten und ~ zwei Sekunden Rückstand.', 'Dahinter mit ^ einer Minute Rückstand, ~ der BMW.', 'Dahinter mit zwölf ^ Minuten Rückstand, ~ der BMW.', 'Dahinter ^ zeitgleich ~ der BMW.',
            'Willkommen am Start! | Herzlich willkommen am Start!', 'Das Training beginnt gleich.', 'Das Rundenrennen beginnt gleich.', 'Das Endurance-Rennen beginnt gleich.', 'Das Qualifying beginnt gleich.', 'Der Time Attack beginnt gleich.',
            'Das Knockout-Rennen beginnt gleich.', 'Das Derby beginnt gleich.', 'Die Renndistanz beträgt ~ zwölf Runden.', 'Das Zeitlimit beträgt ~ zwölf Minuten.', 'Wir fahren zwölf ^ Runden.', 'Wir fahren zwölf ^ Minuten.',
            'Die Renndistanz beträgt ^ eine Runde.', 'Das Zeitlimit beträgt ^ eine Minute.', 'Wir fahren ohne Zeitlimit.', 'Es sind keine Pflichtboxenstopps vorgesehen.', 'Ein Boxenstopp ist Pflicht.', 'Zwölf ^ Boxenstopps sind Pflicht.',
            'Wir haben heute ~ zwölf Teilnehmer am Start.', 'Wir haben heute zwölf ^ Teilnehmer am Start.', 'Wir haben heute einen Teilnehmer am Start.', 'Wir starten bei trockener Strecke.', 'Wir starten im Regen.', 'Macht euch bereit!', 'Gleich beginnt die Startampel.',
            'Zeitstrafe von ~ zwölf Sekunden.', 'Zeitstrafe von ^ einer Sekunde ~ für Peter.', 'Zeitstrafe von zwölf ^ Sekunden ~ für Peter.', 'Schwer beschädigt: ~ der BMW.', 'Spieler zwölf ^ ist in der Box.',
            'Willkommen zur Meisterschaft! | Herzlich willkommen zur Meisterschaft!', 'Ein Event steht an.', 'Zwölf ^ Events stehen an.', 'Training.', 'Qualifying.', 'Rennen über ~ zwölf Runden.', 'Endurance über ~ zwölf Minuten.', 
            'Bei Regen.', 'Bei wechselhaftem Wetter.', 'Mit Erfolgsballast.', 'Meister ist ~ der BMW!', 'Mit ~ zwölf Punkten.', 'Mit zwölf ^ Punkten.', 'Mit ^ einem Punkt.', 'Event zwei von zwölf ^ beendet.',
            'Nächstes Event: ~ Qualifying.', 'Nächstes Event: ^ Rennen.', 'Nächstes Event: ^ Endurance.', 'Erfolgsballast: ~ der BMW.', 'Mit zwölf ^ Kilo.', 'Meisterschaft vorbei.',
            'Achtung, Schmutz auf der Fahrbahn ~ in Sektor zwei.', 'Achtung, Schmutz auf der Fahrbahn!', 'Achtung, Öl auf der Fahrbahn ~ in Sektor zwei.', 'Achtung, Öl auf der Fahrbahn!',
            'Sektor zwölf ^ ist wieder sauber.', 'Die Fahrbahn ist wieder sauber.', 'Gelbe Flagge ~ in Sektor zwei.', 'Gelbe Flagge.', 'Gelbe Flagge auf der ganzen Strecke.', ('abbremsen auf 80.', 'Abbremsen auf achtzig!'),
            'Grüne Flagge, ~ Sektor zwei ist wieder frei.', 'Sektor zwölf ^ ist wieder frei.', 'Grüne Flagge, ^ die Strecke ist wieder frei.', 'Trümmerteile ~ in Sektor zwei.', 'Trümmerteile auf der Strecke, ~ linke Seite.', 'Trümmerteile, ^ linke Seite.', 'Trümmerteile, ^ rechte Seite.',
            'Durchfahrtsstrafe ~ für Spieler zwei.', 'Durchfahrtsstrafe!', 'Bitte in die Box.', 'Spieler zwölf ^ hat die Durchfahrtsstrafe abgeleistet.', 'Durchfahrtsstrafe abgeleistet.', 'Spieler zwölf, ^ dein Tank verliert Benzin.', 'Komm in die Box.',
            'Die Trümmerteile sind weggeräumt.', 'Ein anderes Auto verliert Benzin.', 'Unfall: ~ der BMW.', '[en] Gentlemen, start your engines!'], spr)
    else:
        for d in range(1, 10): S.append([('', 'Twelve point'), ('%d seconds behind' % d, Z(d) + ' seconds behind,'), ('', 'the BMW.')]); S.append([('', 'Twelve point'), ('%d seconds' % d, Z(d) + ' seconds'), ('', 'for Peter.')])
        for m in range(2, 10): S.append([('', 'Next,'), ('%d minutes and' % m, Z(m) + ' minutes and'), ('', 'two seconds behind.')])
        for n in range(1, 13): S.append([('in position %d' % n, 'In position ' + Z(n) + ':'), ('', 'the BMW.')])
        for n in range(1, 11): S.append([('event %d' % n, 'Event ' + Z(n)), ('', 'of twelve.')]); S.append([('', 'Event two'), ('of %d.' % n, 'of ' + Z(n) + '.')])
        for n in range(2, 11): S.append([('', 'Event two'), ('of %d' % n, 'of ' + Z(n)), ('', 'finished.')])
        for n in range(1, 11): S.append([('winner of event %d' % n, 'Winner of event ' + Z(n) + ':'), ('', 'the BMW.')])
        for n in range(1, 11): S.append([('', 'Caution, oil'), ('in sector %d.' % n, 'in sector ' + Z(n) + '.')]); S.append([('sector %d' % n, 'Sector ' + Z(n)), ('', 'is clear again.')])
        for n in range(1, 5): S.append([('player %d' % n, 'Player ' + Z(n)), ('', 'is in the pits.')]); S.append([('', 'Time penalty'), ('for player %d.' % n, 'for player ' + Z(n) + '.')])
        _phrasen(S, ['After ~ seven laps:', 'After one lap: ~ In the lead is the BMW.', 'After twelve ^ laps: ~ In the lead is the BMW.', 'In the lead is ~ the BMW.', ('the winner is', 'The winner is ~ the BMW! | And the winner is ~ the BMW!'),
            'Next, ~ twelve point two seconds behind.', 'In third place, ~ twelve point two seconds behind.', 'Next, ^ one second behind, ~ the BMW.', 'Next, ^ one lap behind, ~ the BMW.',
            'Next, twelve ^ laps behind, ~ the BMW.', 'Next, twelve ^ seconds behind, ~ the BMW.', 'Next, ^ one minute and ~ two seconds behind.', 'Next, twelve ^ minutes and ~ two seconds behind.', 'Next, ^ one minute behind, ~ the BMW.', 'Next, twelve ^ minutes behind, ~ the BMW.', 'Next, ^ on equal time, ~ the BMW.',
            'Welcome to the starting grid!', 'Practice is about to begin.', 'The lap race is about to begin.', 'The endurance race is about to begin.', 'Qualifying is about to begin.', 'Time attack is about to begin.', 'The knockout race is about to begin.', 'The derby is about to begin.',
            'The race distance is ~ twelve laps.', 'The time limit is ~ twelve minutes.', 'The race distance is twelve ^ laps.', 'The time limit is twelve ^ minutes.', 'The race distance is ^ one lap.', 'The time limit is ^ one minute.',
            'There is no time limit.', 'There are no mandatory pit stops.', 'One pit stop is mandatory.', 'Twelve ^ pit stops are mandatory.', 'Today we have ~ twelve competitors on the grid.', 'Today we have twelve ^ competitors on the grid.', 'Today we have one competitor on the grid.',
            'We start on a dry track.', 'We start in the rain.', 'Get ready!', 'The starting lights will begin shortly.', 'Time penalty of ~ twelve seconds.', 'Time penalty of ^ one second ~ for Peter.', 'Time penalty of twelve ^ seconds ~ for Peter.', 'Badly damaged: ~ the BMW.', 'Player twelve ^ is in the pits.',
            'Welcome to the championship!', 'One event lies ahead.', 'Twelve ^ events lie ahead.', 'Practice.', 'Qualifying.', 'Race over ~ twelve laps.', 'Endurance over ~ twelve minutes.', 'In the rain.', 'In changeable weather.', 'With success ballast.', 'The champion is ~ the BMW!',
            'With ~ twelve points.', 'With twelve ^ points.', 'With ^ one point.', 'Event two of twelve ^ finished.', 'Next event: ~ qualifying.', 'Next event: ^ race.', 'Next event: ^ endurance.', 'Success ballast: ~ the BMW.', 'With twelve ^ kilos.', 'Championship over.',
            'Caution, dirt on the track ~ in sector two.', 'Caution, dirt on the track!', 'Caution, oil on the track ~ in sector two.', 'Caution, oil on the track!', 'Sector twelve ^ is clean again.', 'The track is clean again.',
            'Yellow flag ~ in sector two.', 'Yellow flag.', 'Yellow flag on the whole track.', ('slow down to 80.', 'Slow down to eighty!'), 'Green flag, ~ sector two is clear again.', 'Sector twelve ^ is clear again.', 'Green flag, ^ the track is clear again.',
            'Debris ~ in sector two.', 'Debris on the track, ~ left side.', 'Debris, ^ left side.', 'Debris, ^ right side.', 'Drive-through penalty ~ for player two.', 'Drive-through penalty!', 'Please come into the pits.',
            'Player twelve ^ has served the drive-through penalty.', 'Drive-through penalty served.', 'Player twelve, ^ your tank is losing fuel.', 'Come into the pits.', 'The debris has been cleared.', 'Another car is losing fuel.',
            'Accident: ~ the BMW.', 'Gentlemen, start your engines!'], spr)
    return S


# Welche Zusaetze der Streckengenerator je Kurve vergibt (vfRallyeQueueFuellen in 60d4-rallye.js)
PACENOTE_ZUSATZ = {1: ['', 'eng', 'in'], 2: ['', 'lang', 'zu', 'auf', 'in'], 3: ['', 'lang', 'zu', 'auf', 'kuppe', 'in'], 4: ['', 'lang', 'zu', 'auf', 'kuppe', 'in'], 5: ['', 'zu', 'auf', 'kuppe'], 6: ['', 'kuppe']}
WEITEN = [30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 250, 300]


def beifahrer(spr):
    # Englisch: "And now," davor und weggeschnitten. Ganz kurze Saetze spricht das Modell so hastig, dass das erste Wort verschwindet ("Left three." = "Three.").
    S = []; de = spr == 'de'; Z = lambda n: zahl(n, spr); vor = [] if de else [('', 'And now,')]; klein = lambda t: t if de else t[0].lower() + t[1:]
    for d in (['Links', 'Rechts'] if de else ['Left', 'Right']):
        for g, zus in PACENOTE_ZUSATZ.items():
            for z in zus:
                if de:
                    b = ('Haarnadel ' + d.lower()) if g == 1 else d + ' ' + Z(g)
                    t = {'': b + '.', 'eng': b + ', eng.', 'lang': b + ' lang.', 'zu': b + ', macht zu.', 'auf': b + ', macht auf.', 'kuppe': b + ' über Kuppe.', 'in': 'Direkt ' + (b if g == 1 else b[0].lower() + b[1:]) + '.'}[z]
                else:
                    b = ('Hairpin ' + d.lower()) if g == 1 else d + ' ' + Z(g)
                    t = {'': b + '.', 'eng': b + ', tight.', 'lang': b + ' long.', 'zu': b + ', tightens.', 'auf': b + ', opens.', 'kuppe': b + ' over crest.', 'in': 'Into ' + b[0].lower() + b[1:] + '.'}[z]
                S.append(vor + [(norm(t, spr) + '.', klein(t))])
    for n in WEITEN: S.append([('', 'Links zwei,' if de else 'And now, left two,'), ('%d.' % n, Z(n) + '.')])
    _phrasen(S, ['Achtung, Asphalt!', 'Achtung, Schotter!', 'Achtung, Erde!', 'Achtung, Schnee!', 'Achtung, Eis!', 'Achtung, Matsch!', 'Regen setzt ein.', 'Schneefall setzt ein.', 'Kuppe voll.'] if de else
             ['And now, ^ ' + x for x in ('caution, asphalt!', 'caution, gravel!', 'caution, dirt!', 'caution, snow!', 'caution, ice!', 'caution, mud!', 'rain starting.', 'snow starting.', 'flat crest.')], spr)
    return S


SPRECHER = {'funk': funk, 'sprecher': sprecher, 'beifahrer': beifahrer}
STIMMEN = {'funk': ('M1', 1.14), 'sprecher': ('M3', 1.08), 'beifahrer': ('F4', 1.20), 'beifahrer_en': ('F4', 1.12), 'tutorial': ('F2', 1.05)}   # Stimme, Tempo; mit Sprache dahinter nur fuer dieses Paket


def saetze(wer, spr): return SPRECHER[wer](spr)


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    for wer in SPRECHER:
        for spr in ('de', 'en'):
            S = saetze(wer, spr); K = [k for s in S for k, _ in s if k]; dop = sorted({k for k in K if K.count(k) > 1})
            print(wer, spr, len(S), 'Saetze,', len(K), 'Bausteine,', sum(len(t) for s in S for k, t in s if k), 'Zeichen', 'DOPPELT ' + str(dop) if dop else '')
