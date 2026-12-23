  // ---- ManyLaps, Lernteil: Texte, Quellen, Woerter, Fragen ----
  // Regeln: nur Englisch, kurze Saetze, keine Gedankenstriche und Mittelpunkte. [[wort|Text]] wird ein anklickbares Wort mit
  // Erklaerung (MLW_WOERTER), **Text** wird fett. Jede Zahl aus der Literatur steht in einer der genannten Quellen; Zahlen aus
  // den simulierten Daten rechnet mlwRechnen aus. In den Woertern steht nichts, was eine noch nicht gespielte Studie verraet.
  const MLW_WOERTER = {
    mittel: ['Mean', 'Add up all values and divide by how many there are. A few extreme values can pull the mean up or down.'],
    median: ['Median', 'Sort all values and take the one in the middle. Half of the values are below it, half are above it.'],
    prozentrang: ['Percentile', 'How many of 100 people in a group have a lower value. Percentile 70 means: 70 of 100 are below you.'],
    stichprobe: ['Sample', 'The people who really take part in a study. We use them to learn something about many more people.'],
    gruppe: ['Condition', 'One version of a study, for example with music or without music. Each group of people gets one version.'],
    los: ['Random assignment', 'A draw decides who gets which version. So the groups are alike on average in everything else, such as age, practice or mood.'],
    kontrolle: ['Control group', 'The group without the thing we want to test. It shows what would have happened anyway.'],
    kovariate: ['Covariate', 'Something we measure before and take into account, such as the practice lap. It makes the comparison sharper.'],
    effekt: ['Effect size', 'How big a difference is, not only whether there is one. Cohen\'s d compares the difference with how much people differ anyway. As a rule of thumb 0.2 is small, 0.5 is medium and 0.8 is large.'],
    ki: ['95% range', 'Also called confidence interval. If we repeated a study many times and calculated such a range each time, 95 of 100 ranges would contain the true value. A narrow range means a precise result.'],
    p: ['p value', 'How often chance alone would give a result at least as big as this one, if there was no effect at all. It is not the probability that the result is wrong.'],
    power: ['Power', 'How often a study of this size finds an effect that really exists. Many researchers want at least 80 of 100.'],
    fehlalarm: ['False alarm', 'A study finds an effect that does not exist. Also called a false positive.'],
    uebersehen: ['Miss', 'A study does not find an effect that does exist. Also called a false negative.'],
    plan: ['Preregistration', 'The plan of a study, written down and dated before the data are collected: what we expect, how many people we need and how we will calculate.'],
    ausschluss: ['Exclusion', 'Some runs are left out of the analysis, by rules that were fixed before.'],
    offen: ['Open data', 'The data of a study are public, without names. So everyone can check the result.'],
    replikation: ['Replication', 'A study is repeated with new people to see whether the same result comes out again.'],
    meta: ['Meta-analysis', 'A calculation that puts together the results of many studies on the same question.'],
    schublade: ['Publication bias', 'Studies with exciting results are published more often than studies that found nothing. The others stay in the drawer.'],
    reliabel: ['Reliability', 'How consistent a measurement is. If you measure the same thing again, do you get a similar value?'],
    aufklaerung: ['Debriefing', 'After a study people learn what it was about and what they were not told before.'],
    ethik: ['Ethics approval', 'Before a study starts, a committee checks that taking part is safe, voluntary and fair.'],
    simuliert: ['Simulated data', 'Numbers made up by a computer with rules that we know. They are good for testing an analysis, because we know what should come out.'],
  };

  // APA 7; _so_ steht kursiv. Alle Angaben mit DOI am 23.12.2026 mit Crossref abgeglichen.
  const MLW_QUELLEN = {
    svenson: ['Svenson, O. (1981). Are we all less risky and more skillful than our fellow drivers? _Acta Psychologica, 47_(2), 143–148.', 'https://doi.org/10.1016/0001-6918(81)90005-6'],
    koppel: ['Koppel, L., Andersson, D., Tinghög, G., Västfjäll, D., & Feldman, G. (2023). We are all less risky and more skillful than our fellow drivers: Successful replication and extension of Svenson (1981). _Meta-Psychology, 7_, Article MP.2021.2932.', 'https://doi.org/10.15626/MP.2021.2932'],
    zell: ['Zell, E., Strickhouser, J. E., Sedikides, C., & Alicke, M. D. (2020). The better-than-average effect in comparative self-evaluation: A comprehensive review and meta-analysis. _Psychological Bulletin, 146_(2), 118–149.', 'https://doi.org/10.1037/bul0000218'],
    tversky: ['Tversky, A., & Kahneman, D. (1974). Judgment under uncertainty: Heuristics and biases. _Science, 185_(4157), 1124–1131.', 'https://doi.org/10.1126/science.185.4157.1124'],
    klein: ['Klein, R. A., Ratliff, K. A., Vianello, M., Adams, R. B., Jr., Bahník, Š., Bernstein, M. J., Bocian, K., Brandt, M. J., Brooks, B., Brumbaugh, C. C., Cemalcilar, Z., Chandler, J., Cheong, W., Davis, W. E., Devos, T., Eisner, M., Frankowska, N., Furrow, D., Galliani, E. M., … Nosek, B. A. (2014). Investigating variation in replicability: A "Many Labs" replication project. _Social Psychology, 45_(3), 142–152.', 'https://doi.org/10.1027/1864-9335/a000178'],
    opaq: ['Röseler, L., Weber, L., Helgerth, K., Stich, E., Günther, M., Tegethoff, P., Wagner, F., Antunovic, M., Barrera-Lemarchand, F., Halali, E., Ioannidis, K., Genschow, O., Milstein, N., Molden, D. C., Papenmeier, F., Pavlovic, Z., Rinn, R., Schreiter, M. L., Zimdahl, M. F., … Schütz, A. (2022). The Open Anchoring Quest dataset: Anchored estimates from 96 studies on anchoring effects. _Journal of Open Psychology Data, 10_(1), Article 16.', 'https://doi.org/10.5334/jopd.67'],
    triplett: ['Triplett, N. (1898). The dynamogenic factors in pacemaking and competition. _The American Journal of Psychology, 9_(4), 507–533.', 'https://doi.org/10.2307/1412188'],
    strube: ['Strube, M. J. (2005). What did Triplett really find? A contemporary analysis of the first experiment in social psychology. _The American Journal of Psychology, 118_(2), 271–286.', ''],
    mchugh: ['McHugh, C., Griffin, S. M., Kinsella, E. L., Quayle, M., Strunz, B., & Muldoon, O. T. (2025). A replication of Triplett\'s "social facilitation experiment." _Scientific Reports, 15_(1), Article 40366.', 'https://doi.org/10.1038/s41598-025-25608-x'],
    bond: ['Bond, C. F., & Titus, L. J. (1983). Social facilitation: A meta-analysis of 241 studies. _Psychological Bulletin, 94_(2), 265–292.', 'https://doi.org/10.1037/0033-2909.94.2.265'],
    meurs: ['van Meurs, E., Greve, J., & Strauss, B. (2024). Moving in the presence of others: A systematic review and meta-analysis on social facilitation. _International Review of Sport and Exercise Psychology, 17_(2), 980–1012.', 'https://doi.org/10.1080/1750984X.2022.2111663'],
    locke: ['Locke, E. A., & Latham, G. P. (2002). Building a practically useful theory of goal setting and task motivation: A 35-year odyssey. _American Psychologist, 57_(9), 705–717.', 'https://doi.org/10.1037/0003-066X.57.9.705'],
    epton: ['Epton, T., Currie, S., & Armitage, C. J. (2017). Unique effects of setting goals on behavior change: Systematic review and meta-analysis. _Journal of Consulting and Clinical Psychology, 85_(12), 1182–1198.', 'https://doi.org/10.1037/ccp0000260'],
    langer: ['Langer, E. J. (1975). The illusion of control. _Journal of Personality and Social Psychology, 32_(2), 311–328.', 'https://doi.org/10.1037/0022-3514.32.2.311'],
    klusowski: ['Klusowski, J., Small, D. A., & Simmons, J. P. (2021). Does choice cause an illusion of control? _Psychological Science, 32_(2), 159–172.', 'https://doi.org/10.1177/0956797620958009'],
    donnellan: ['Donnellan, M. B., Oswald, F. L., Baird, B. M., & Lucas, R. E. (2006). The Mini-IPIP scales: Tiny-yet-effective measures of the Big Five factors of personality. _Psychological Assessment, 18_(2), 192–203.', 'https://doi.org/10.1037/1040-3590.18.2.192'],
    ipip: ['International Personality Item Pool. (n.d.). _A scientific collaboratory for the development of advanced measures of personality and other individual differences_.', 'https://ipip.ori.org'],
    osc: ['Open Science Collaboration. (2015). Estimating the reproducibility of psychological science. _Science, 349_(6251), Article aac4716.', 'https://doi.org/10.1126/science.aac4716'],
    hoogeveen: ['Hoogeveen, S., Sarafoglou, A., & Wagenmakers, E.-J. (2020). Laypeople can predict which social-science studies will be replicated successfully. _Advances in Methods and Practices in Psychological Science, 3_(3), 267–285.', 'https://doi.org/10.1177/2515245920919667'],
    ecsa: ['European Citizen Science Association. (2015). _Ten principles of citizen science_.', 'https://doi.org/10.17605/OSF.IO/XPR2N'],
    forrt: ['FORRT glossary: definitions of open research terms, written by a community of researchers.', 'https://forrt.org/glossary/english/'],
  };

  // Vergleichswerte aus der Literatur (fuer Bild und Text dieselbe Stelle).
  const MLW_ORIGINAL = {
    btae: { usa: 93, schweden: 69, neuGleich: 91, neuMitte: 78 },
    anker: { klein: [10, 25], gross: [65, 45] },
    gegner: { schneller: 20, langsamer: 10, gleich: 10 },
    ziel: { d: [0.42, 0.80], dNeu: 0.34 },
    wahl: { gewaehlt: 8.67, bekommen: 1.96, preis: 1 },
  };
  // Wie viele von 100 der Vergleichsgruppe liegen unter dem Mittel der anderen Gruppe (Cohens U3)?
  const mlwU3 = (d) => Math.round(100 * mlB5Phi(d));

  const mlwWarum = (s) => mlwH2('What we did not tell you before') + mlwP(s + ' Telling you now is part of fair research. It is called [[aufklaerung|debriefing]].');
  const mlwEingebaut = 'We built this effect into the [[simuliert|simulated data]], so it had to come out. With real players the answer is open.';

  const MLW_KURS = {
    // ==================== Studie 1: besser als der Durchschnitt ====================
    btae: {
      frage: 'Do most people think they drive better than average?',
      plan: 'Our plan for this study: 200 people. Main question: is the mean rating above 50?',
      vor: () => mlwP('The study we repeat is from 1981. Ola Svenson asked 161 people in Sweden and in the USA how well or how safely they drive, compared with the others in their group.'),
      prognose: { frage: 'Your guess first. Of 100 people in the USA, how many placed themselves in the better half for driving skill?', min: 0, max: 100, schritt: 1, start: 50, text: (v) => v + ' of 100', antwort: () => MLW_ORIGINAL.btae.usa, loesung: '93 of 100' },
      nach: () => mlwBild('btaeOriginal', 'People who place themselves in the better half for driving skill, of 100')
        + mlwP('At most half of a group can really be in the better half. So many of these drivers must be wrong. This is called the **better-than-average effect**.')
        + mlwH2('Did it hold up?')
        + mlwP('Yes. For a replication published in 2023, 1,203 drivers in the USA were asked again. With the old scale 91 of 100 placed themselves in the better half. With a scale that has a true middle it was 78 of 100. So the way you ask matters, but the effect stays.')
        + mlwP('A [[meta|meta-analysis]] with 291 samples and more than 950,000 people also finds that people rate themselves above average. The [[effekt|effect size]] is large (dz = 0.78).')
        + mlwH2('What is new here')
        + mlwP('Svenson only asked people. We also measure how fast you drive. So we can compare what people think with what they do.')
        + mlwMehr('Wait. Can most people be better than average?', mlwP('That depends on the average. Most people have more legs than the [[mittel|mean]], because a few people have fewer than two. So most people can be above the mean. But only half can be above the person in the middle, the [[median|median]].')
          + mlwP('That is why we asked how many percent of the others drive worse than you. If everyone was right, the mean of all these answers would be exactly 50.')),
      quellen: ['svenson', 'koppel', 'zell'],
      lauf: (r) => {
        const v = r.einschaetzung_vorher, n = r.einschaetzung_nachher, d = n - v;
        return mlwP('You rated your driving twice: before and after the three timed laps.')
          + mlwBild('btaeLauf', 'You drive better than how many percent of the others?')
          + mlwP('Before the laps you said that you drive better than **' + v + '%** of the others. That is ' + (v > 50 ? 'above' : v < 50 ? 'below' : 'exactly') + ' average. '
            + (d ? 'After the laps you went ' + (d > 0 ? 'up' : 'down') + ' by ' + Math.abs(d) + (Math.abs(d) === 1 ? ' point' : ' points') + ' to **' + n + '%**.' : 'After the laps you gave the same number again.'))
          + mlwH2('Were you right?')
          + mlwP('We cannot tell yet. For that we need the lap times of many other players, and we only collect them after the [[ethik|ethics approval]].')
          + mlwP('And one thing is important: a single person can really be better than most. The effect only shows in a whole group, because not everyone can be better than the others.')
          + mlwWarum('Before you played, we did not say that many people rate themselves too high. With this hint you might have answered more carefully, and we would not see the effect.');
      },
      gruppen: () => mlwP('Everyone in this study does the same: rate yourself, drive three timed laps, rate yourself again. Afterwards we compare the ratings with the lap times.'),
      auswertung: (E, r) => ({
        bild: mlwP('Each dot is one person. The higher the pile, the more people gave this answer.' + (r ? ' The white dot is you.' : '')) + mlwBild('btaeDaten', 'Rating before the timed laps (simulated data)'),
        rechnen: mlwP('If everyone was right, the [[mittel|mean]] would be 50. Here it is **' + mlwZ(E.mittel, 1) + '**. The [[ki|95% range]] goes from ' + mlwZ(E.ki[0], 1) + ' to ' + mlwZ(E.ki[1], 1) + '. The 50 is not in this range.')
          + mlwP('Chance alone would almost never give such a result (the [[p|p value]] is below .001).'),
        heisst: mlwP('In these data people rate themselves better than average, as in 1981. ' + mlwEingebaut)
          + mlwP('And after driving? We compare each rating with the real rank in the group. Before the laps the two are **' + mlwZ(E.fehlerVorher, 0) + ' points** apart on average, after the laps **' + mlwZ(E.fehlerNachher, 0) + ' points**. So in these data people learn something about themselves on the track.'),
      }),
      idee: { titel: 'How many people do we have to ask?',
        text: () => mlwP('Imagine a world without the effect. On average people are right there, so the true mean is 50. Now a team asks a few people in this world. What does it find?'),
        merke: '**Small studies wobble.** With only a few people, chance can look like a discovery. That is why our plan asks for 200 people.' },
      quiz: [
        { f: 'Imagine everyone knows exactly how good they are. What is the mean of all answers to "I drive better than ... % of the others"?',
          a: [['It depends on how good the group is.', false, 'No. The question only compares people with each other. Even among professionals half of them drive worse than the middle.'],
              ['50', true, 'Right. If everyone is correct, the answers spread evenly from 0 to 100, and the mean is 50. That is our yardstick.'],
              ['100', false, 'No. Not everyone can be better than all the others.']] },
        { f: 'Anna says: "I drive better than 90% of the others." Does she overestimate herself?',
          a: [['Yes, 90% is far too much.', false, 'Not necessarily. Someone has to be in the top 10%. Maybe it is Anna.'],
              ['No, people know themselves best.', false, 'We cannot be sure. Many people rate themselves too high.'],
              ['We cannot tell from this answer alone.', true, 'Right. She may really be that good. The effect shows in a group, or when we compare her answer with her lap times.']] },
        { f: 'One study asks 10 people, another one asks 200. Both find a mean of 62. Which one do you trust more?',
          a: [['The one with 200 people.', true, 'Right. The mean of 200 people wobbles much less. A 62 is hard to get there by chance.'],
              ['Both the same, because the mean is the same.', false, 'The mean is the same, but with 10 people a 62 can easily happen by chance.'],
              ['The one with 10 people, because they had more time for each person.', false, 'Care is good, but it does not take away chance. For that you need more people.']] },
      ],
      vorhersage: 'When real players take part: will they rate themselves better than average?',
      gelernt: ['Sample size', 'Small studies wobble. The more people take part, the less chance decides.'],
    },

    // ==================== Studie 2: Anker ====================
    anker: {
      frage: 'Can a number change your estimate?',
      plan: 'Our plan for this study: 100 people in each group. Main question: are the estimates longer after the high number?',
      vor: () => mlwP('In 1974 Amos Tversky and Daniel Kahneman described an experiment with a wheel of fortune. For one group it stopped at 10, for the other group at 65. Then everyone was asked: is the percentage of African countries in the United Nations higher or lower than this number? And how high is it exactly? The typical answer of the group with the 10 was 25% (the [[median|median]]).'),
      prognose: { frage: 'And the group with the 65: what was the typical answer there?', min: 0, max: 100, schritt: 1, start: 50, text: (v) => v + '%', antwort: () => MLW_ORIGINAL.anker.gross[1], loesung: '45%' },
      nach: () => mlwBild('ankerOriginal', 'Percentage of African countries in the United Nations: number on the wheel and typical guess')
        + mlwP('The number on the wheel had nothing to do with Africa. Still it pulled the guesses. It works like an anchor, so this is called the **anchoring effect**.')
        + mlwH2('Did it hold up?')
        + mlwP('Yes, again and again. In the project Many Labs (2014) 36 groups with 6,344 people repeated 13 effects from psychology. Anchoring was one of the effects that came out again.')
        + mlwP('Researchers have also put the data of 96 studies on anchoring into one public file, the Open Anchoring Quest. Everyone can use it.')
        + mlwH2('What is new here')
        + mlwP('Your number did not come from a wheel. It was made from your own practice lap, and it was about your own driving. We want to know whether a number also pulls what people expect of themselves.'),
      quellen: ['tversky', 'klein', 'opaq'],
      lauf: (r) => {
        const x = (r.uebung_ms || 0) / 1000, h = r.bedingung === 'hoch', andere = Math.max(5, Math.round(x * (h ? ML_ANKER.niedrig : ML_ANKER.hoch)));
        return mlwP('After the practice lap a draw decided which number you got.')
          + mlwGruppen([['The low number', '0.7 times the practice lap. For you: ' + (h ? andere : r.anker_s) + ' seconds.', !h], ['The high number', '1.5 times the practice lap. For you: ' + (h ? r.anker_s : andere) + ' seconds.', h]])
          + mlwBild('ankerLauf', 'Your numbers in seconds')
          + mlwP('You were asked about **' + r.anker_s + ' seconds**. Then you estimated **' + mlwZ(r.schaetzung_s, 1) + ' seconds**. Your best lap took ' + mlwZ(r.beste_ms / 1000, 1) + ' seconds.')
          + mlwH2('Did the number pull your estimate?')
          + mlwP('Nobody can tell from one person. We would have to know what you would have said with the other number. But you only got one of them. That is why we need two groups, and why a draw puts people into them ([[los|random assignment]]).')
          + mlwWarum('The number was not a hint about how fast people drive. We only wanted to see whether it changes your estimate. If you had known, you might have ignored it.');
      },
      gruppen: () => mlwP('Everyone drives a practice lap first. Then a draw decides which number people are asked about.') + mlwGruppen([['The low number', '0.7 times the practice lap', false], ['The high number', '1.5 times the practice lap', false]]) + mlwP('After that everyone estimates their best lap. We compare the estimates of the two groups.'),
      auswertung: (E, r) => ({
        bild: mlwP('Each dot is one person. We compare the estimate with the practice lap of the same person. 100% means: the estimate is exactly as long as the practice lap.' + (r ? ' The white dot is you.' : '')) + mlwBild('ankerDaten', 'Estimate in percent of the own practice lap (simulated data)'),
        rechnen: mlwBild('ankerBereich', 'Difference between the groups') + mlwP('After the high number the estimates are **' + mlwZ(E.prozent, 1) + '%** longer than after the low number. The [[ki|95% range]] goes from ' + mlwZ(E.kiProzent[0], 1) + '% to ' + mlwZ(E.kiProzent[1], 1) + '%. Zero is not in this range.'),
        heisst: mlwP('In these data the number pulls the estimates, as in 1974. ' + mlwEingebaut),
      }),
      idee: { titel: 'Could it be pure chance?',
        text: () => mlwP('Maybe the number did nothing at all, and the two groups differ only by luck. We can test this. We take all the estimates, write "low" or "high" on them at random and compare the groups again. Now the labels mean nothing. Whatever we find is chance.'),
        merke: '**This is the idea of the [[p|p value]].** It says how often chance alone gives a result at least as big as the real one, if there is no effect. If this is rare, chance is a bad explanation.' },
      quiz: [
        { f: 'Why did a draw decide which number you got?',
          a: [['So that the two groups differ only in the number.', true, 'Right. Fast and slow, young and old: the draw spreads everyone over both groups. What is left is the number and a bit of chance.'],
              ['To surprise you.', false, 'A surprise is not needed. The draw makes the groups comparable.'],
              ['Because it is less work for the researchers.', false, 'It is even a bit more work. But only a draw makes the groups comparable.']] },
        { f: 'We shuffle 1,000 times. Only 2 shuffles give a difference as big as the real one. What does this tell us?',
          a: [['The probability that there is no effect is 0.2%.', false, 'This is a very common mistake. The shuffles show what chance does if there is no effect. They do not tell us how likely it is that there is no effect.'],
              ['The effect is big.', false, 'No. Big and rare by chance are two different things. In a very large study a tiny effect can also be rare by chance.'],
              ['Chance alone rarely gives such a difference.', true, 'Right. So chance is a bad explanation, and the number is a better one.']] },
        { f: 'Can we see from your run alone whether the number pulled your estimate?',
          a: [['Yes, if the estimate is close to the number.', false, 'You might have said the same with the other number. We cannot know.'],
              ['No, we would need to know what you would have said with the other number.', true, 'Right. Nobody can be in both groups at the same time. That is why we compare many people.'],
              ['Yes, if the estimate is wrong.', false, 'An estimate can be wrong for many reasons.']] },
      ],
      vorhersage: 'When real players take part: will the group with the high number give longer estimates?',
      gelernt: ['Chance', 'A draw makes groups comparable. Shuffling shows what chance alone can do.'],
    },

    // ==================== Studie 3: allein oder mit Gegner ====================
    gegner: {
      frage: 'Are we faster when someone else is there?',
      plan: 'Our plan for this study: 150 people in each group. Main question: are the timed laps faster with an opponent?',
      vor: () => mlwP('In 1898 Norman Triplett looked at the records of cyclists. With a pacemaker they were faster than alone, and in races against others faster still. He wanted to know why and built a test. Children turned a fishing reel as fast as they could, sometimes alone and sometimes next to another child. He reported the times of 40 children.'),
      prognose: { frage: 'How many of the 40 children were faster in the race against another child?', min: 0, max: 40, schritt: 1, start: 20, text: (v) => v + ' of 40', antwort: () => MLW_ORIGINAL.gegner.schneller, loesung: '20 of 40' },
      nach: () => mlwBild('gegnerOriginal', 'The 40 children of Triplett (1898) in the race against another child')
        + mlwP('This is often called the first experiment of social psychology. The idea is known as **social facilitation**: others make us faster. But look at the numbers. Only half of the children were faster.')
        + mlwH2('Did it hold up?')
        + mlwP('In 2005 Michael Strube calculated the old data again with modern methods and found very little evidence of an effect. In 2025 a new study with 445 children did find that they were faster together than alone.')
        + mlwP('And in general? A summary of 241 studies from 1983 says that others make us faster at simple tasks and slower at difficult ones. A newer one with 82 studies on movement finds no clear picture for tasks that need coordination under time pressure.')
        + mlwH2('What is new here')
        + mlwP('Driving a fast lap needs coordination under time pressure. So nobody knows what will come out here. That is a good reason for a study.'),
      quellen: ['triplett', 'strube', 'mchugh', 'bond', 'meurs'],
      lauf: (r) => {
        const g = r.bedingung === 'gegner', q = r.uebung_ms && r.mittel_ms ? 100 * (r.mittel_ms / r.uebung_ms - 1) : null;
        return mlwP('After the practice lap a draw decided how you drive the three timed laps.')
          + mlwGruppen([['Alone', 'Nobody else is on the track.', !g], ['With an opponent', 'A second car drives with you. It drives the same for everyone.', g]])
          + mlwBild('rundenLauf', 'Your laps in seconds')
          + (q === null ? '' : mlwP('Your timed laps took ' + mlwZ(r.mittel_ms / 1000, 1) + ' seconds on average. That is **' + mlwZ(Math.abs(q), 1) + '% ' + (q <= 0 ? 'faster' : 'slower') + '** than your practice lap.'))
          + mlwH2(g ? 'Was that the opponent?' : 'Why did you drive alone?')
          + mlwP(g ? 'We cannot know. Most people get faster after a practice lap, also without an opponent. That is why other players drive alone. They are the [[kontrolle|control group]].'
            : 'You were in the [[kontrolle|control group]]. This is an important job. Your laps show how much people improve just through practice. Without you we would thank the opponent for it.')
          + mlwWarum('You knew that some people drive alone and some with a second car. We did not say what we expect, because people often try to do what the researchers hope for.');
      },
      gruppen: () => mlwP('Everyone drives a practice lap alone. Then a draw decides how people drive the three timed laps.') + mlwGruppen([['Alone', 'Nobody else is on the track.', false], ['With an opponent', 'A second car drives along. It drives the same for everyone.', false]]) + mlwP('Afterwards we compare the lap times of the two groups.'),
      auswertung: (E, r) => ({
        bild: mlwP('Each dot is one person. We look at how much faster or slower the timed laps are than the practice lap of the same person.' + (r ? ' The white dot is you.' : '')) + mlwBild('rundenDaten', 'Timed laps compared with the own practice lap (simulated data)'),
        rechnen: mlwBild('rundenBereich', 'Difference between the groups') + mlwP('Both groups get faster after the practice lap. With an opponent people are only **' + mlwZ(Math.abs(E.prozent), 1) + '%** faster than alone. The [[ki|95% range]] goes from ' + mlwZ(-E.kiProzent[0], 1) + '% faster to ' + mlwZ(E.kiProzent[1], 1) + '% slower. Zero is in this range.'),
        heisst: mlwP('With these data we cannot say whether an opponent makes people faster. That is not the same as "there is no effect".')
          + mlwP('And now the secret: the computer made everyone with an opponent **2% faster**. The effect is there, and this study missed it! How can that happen? See the next step.'),
      }),
      idee: { titel: 'How often do studies miss what is there?',
        text: () => mlwP('On the last page an effect was there, but the study did not find it. Bad luck? Let us run the same study 100 times. You can also change how many people take part, and whether there is an effect at all.'),
        merke: '**A study needs enough people.** How often it finds an effect that exists is called [[power|power]]. A study without a clear result does not prove that there is nothing.' },
      quiz: [
        { f: 'Why do some players drive all laps alone?',
          a: [['Because there are not enough cars.', false, 'There are enough. They drive alone for a reason.'],
              ['To see how much people improve without an opponent.', true, 'Right. This is the control group. Only the comparison shows what the opponent does.'],
              ['Because driving alone is easier.', false, 'Easier or not: we need them for the comparison.']] },
        { f: 'A study finds no clear difference between two groups. What does this mean?',
          a: [['It is proven that there is no effect.', false, 'Not proven. The study may have been too small to see it.'],
              ['The study was useless.', false, 'It was not. Such results are important, also for later summaries of all studies.'],
              ['Maybe there is no effect, or the study was too small to find it.', true, 'Right. The 95% range helps. If it is wide, a lot is still possible.']] },
        { f: 'How can researchers miss fewer effects?',
          a: [['Ask more people to take part.', true, 'Right. More people mean less wobbling, so even a small effect becomes visible.'],
              ['Leave out people who do not fit.', false, 'Please do not. That creates false alarms. Who is left out must be fixed before.'],
              ['Calculate in different ways until something comes out.', false, 'Something always comes out then, but often it is a false alarm.']] },
      ],
      vorhersage: 'When real players take part: will players with an opponent be faster?',
      gelernt: ['Power', 'A study that is too small misses effects that are there.'],
    },

    // ==================== Studie 4: Ziel ====================
    ziel: {
      frage: 'Does a clear goal make us better?',
      plan: 'Our plan for this study: 150 people in each group. Main question: are the timed laps faster with a target time?',
      vor: () => mlwP('Edwin Locke and Gary Latham summed up 35 years of research on goals in 2002. In many experiments one group was told: do your best. The other group got an exact and hard goal, for example a number to reach.'),
      prognose: { frage: 'Take the typical person with a hard goal. Out of 100 people who should just do their best, how many does this person beat? 50 means: the goal changes nothing.', min: 0, max: 100, schritt: 1, start: 50, text: (v) => v + ' of 100', antwort: () => mlwU3(MLW_ORIGINAL.ziel.d[0]), bis: () => mlwU3(MLW_ORIGINAL.ziel.d[1]), loesung: '66 to 79 of 100' },
      nach: () => mlwBild('zielOriginal', 'The typical person with a goal beats this many of 100 people without a goal')
        + mlwP('An exact, hard goal often helps more than "do your best". This is the main idea of **goal setting theory**. The numbers above are an [[effekt|effect size]] in plain words. In the summary of 2002 it is d = 0.42 to 0.80.')
        + mlwH2('Did it hold up?')
        + mlwP('Mostly yes, but it became smaller. A newer summary from 2017 looked at goals and behaviour in 141 papers. It found d = 0.34. This means 63 of 100.')
        + mlwH2('What is new here')
        + mlwP('Many of the older studies were about work or simple tasks. We test it with lap times. And everyone gets a goal that fits: 90% of the own practice lap.'),
      quellen: ['locke', 'epton'],
      lauf: (r) => {
        const z = r.bedingung === 'ziel', x = r.ziel_s || Math.max(5, Math.round((r.uebung_ms || 60000) / 1000 * ML_ZIEL_FAKTOR)), k = (r.runden_ms || []).filter((ms) => ms <= x * 1000).length;
        return mlwP('After the practice lap a draw decided which instruction you got.')
          + mlwGruppen([['Do your best', 'No target time.', !z], ['A target time', '90% of the practice lap. For you: ' + x + ' seconds.', z]])
          + mlwBild('rundenLauf', 'Your laps in seconds')
          + mlwP(z ? 'You got a target: ' + x + ' seconds. You reached it in **' + k + ' of 3** timed laps.' : 'You were asked to do your best. In the other group your target would have been ' + x + ' seconds. You reached this time in **' + k + ' of 3** timed laps, without knowing about it.')
          + mlwH2(z ? 'Did the target help you?' : 'Would a target have helped you?')
          + mlwP('One person cannot show this. You either had a target or you did not, never both. So we compare two groups, and a draw decides who is in which group ([[los|random assignment]]).')
          + mlwWarum('We did not say that the instruction itself is what we test. With this hint you might have tried harder, or less hard, than usual.');
      },
      gruppen: () => mlwP('Everyone drives a practice lap first. Then a draw decides which instruction people get.') + mlwGruppen([['Do your best', 'No target time.', false], ['A target time', '90% of the own practice lap.', false]]) + mlwP('Afterwards we compare the lap times of the two groups.'),
      auswertung: (E, r) => ({
        bild: mlwP('Each dot is one person. We look at how much faster or slower the timed laps are than the practice lap of the same person.' + (r ? ' The white dot is you.' : '')) + mlwBild('rundenDaten', 'Timed laps compared with the own practice lap (simulated data)'),
        rechnen: mlwBild('rundenBereich', 'Difference between the groups') + mlwP('With a target time people are **' + mlwZ(Math.abs(E.prozent), 1) + '%** faster. The [[ki|95% range]] goes from ' + mlwZ(-E.kiProzent[1], 1) + '% to ' + mlwZ(-E.kiProzent[0], 1) + '% faster. Zero is not in this range.'),
        heisst: mlwP('In these data a target makes people faster. That is about ' + mlwZ(Math.abs(E.prozent) / 100 * mlsMittel(E.ohneMs) / 1000, 0) + ' second per lap. ' + mlwEingebaut),
      }),
      idee: { titel: 'Why did you drive a practice lap?',
        text: (E) => mlwP('People differ a lot. In the simulated data the fastest player needs ' + mlwZ(Math.min(...E.mitMs, ...E.ohneMs) / 1000, 0) + ' seconds for a lap and the slowest ' + mlwZ(Math.max(...E.mitMs, ...E.ohneMs) / 1000, 0) + '. A target time changes this by about one second. If we only compare lap times, the small effect drowns in the big differences between people.')
          + mlwP('Switch to "With the practice lap" and watch the cloud.'),
        merke: '**Take away the noise.** The practice lap shows how fast a person is anyway. We take this part out and look at what is left. Researchers call the practice lap a [[kovariate|covariate]].' },
      quiz: [
        { f: 'What is the practice lap good for?',
          a: [['It only warms people up.', false, 'It does that too. But it does more: it tells us how fast each person is anyway.'],
              ['It sorts out slow players.', false, 'No. Slow players are welcome. Only extremely slow laps are left out, for example when someone went to get a coffee.'],
              ['It shows how fast people are anyway, so the comparison gets sharper.', true, 'Right. We take these differences out and see the small effect much better.']] },
        { f: 'The typical person with a goal beats 66 of 100 people without a goal. Does a goal help everyone?',
          a: [['No, it helps on average. For some people it may do nothing or even hurt.', true, 'Right. An effect is about groups. It does not tell you what happens to one person.'],
              ['Yes, 66% become better.', false, 'That sounds similar but means something else. We only know where the two groups stand compared with each other.'],
              ['Yes, everyone gets a bit better.', false, 'We cannot know that from the average of a group.']] },
        { f: 'Why does everyone get 90% of the own practice lap and not the same target?',
          a: [['Because the track changes.', false, 'The track is the same for everyone.'],
              ['So that the target is about equally hard for everyone.', true, 'Right. The same time would be easy for fast players and impossible for others.'],
              ['So that everyone reaches it.', false, 'No. A good target is hard. Not everyone reaches it.']] },
      ],
      vorhersage: 'When real players take part: will players with a target time be faster?',
      gelernt: ['Noise', 'Take out what people bring along, and a small effect becomes visible.'],
    },

    // ==================== Studie 5: gewaehlt oder zugelost ====================
    wahl: {
      frage: 'Do we value things more when we chose them?',
      plan: 'Our plan for this study: 180 people in each group. Main questions: do people like a car more when they chose it, and do they swap it less often?',
      vor: () => mlwP('In 1975 Ellen Langer reported an experiment in offices. People bought a lottery ticket for 1 dollar. Some could choose their ticket, others were handed one. Later they were asked for how much money they would sell it again.'),
      prognose: { frage: 'People who were handed a ticket wanted 1.96 dollars on average. How much did people want who had chosen their ticket?', min: 0, max: 15, schritt: 0.25, start: 5, text: (v) => '$' + mlwZ(v, 2), antwort: () => MLW_ORIGINAL.wahl.gewaehlt, loesung: '$8.67' },
      nach: () => mlwBild('wahlOriginal', 'Price at which people would sell their lottery ticket')
        + mlwP('But every ticket had the same chance to win. Langer called this the **illusion of control**: choosing feels as if we had an influence on the result.')
        + mlwH2('Did it hold up?')
        + mlwP('Here it gets interesting. In 2021 three researchers published 17 experiments with 10,825 people on this question. Their conclusion: "Overall, choice does not seem to cause an illusion of control."')
        + mlwP('So a famous explanation is in doubt. People may still like what they chose, but probably not because they think it brings luck.')
        + mlwH2('What is new here')
        + mlwP('In ManyLaps all cars drive exactly the same, and we said so. We ask whether people still like their car more, and keep it more often, when they chose it.'),
      quellen: ['langer', 'klusowski'],
      lauf: (r) => {
        const z = r.bedingung === 'zugelost';
        return mlwP('A draw decided how you got your car.')
          + mlwGruppen([['Choose a car', 'People pick a car by its picture.', !z], ['A car by lot', 'The computer draws one of the cars.', z]])
          + '<p><img class="ml-auto-gross" src="' + mlEsc(vfVorschauUrl(r.auto_vorher || r.auto || 'v5r')) + '" alt="Your car in the practice lap"></p>'
          + mlwBild('wahlLauf', 'How much you like driving your car')
          + mlwP('You gave your car **' + r.gefallen + ' of 100** points. Then you ' + (r.tausch ? '**swapped** it for another one.' : '**kept** it.'))
          + mlwH2('Why did we offer a swap?')
          + mlwP('It is a second way to ask the same question. What people do can tell more than what they say. Whoever values a car more should keep it more often.')
          + mlwWarum('We did not say that we compare the two groups. With this hint you might have thought about your car more than usual.');
      },
      gruppen: () => mlwP('A draw decides how people get their car.') + mlwGruppen([['Choose a car', 'People pick a car by its picture.', false], ['A car by lot', 'The computer draws one of the cars.', false]]) + mlwP('After a practice lap people say how much they like driving the car. Then they may swap it for another one.'),
      auswertung: (E, r) => ({
        bild: mlwP('Each dot is one person.' + (r ? ' The white dot is you.' : '')) + mlwBild('wahlDaten', 'How much people like driving their car, 0 to 100 (simulated data)'),
        rechnen: mlwBild('wahlBereich', 'Difference between the groups') + mlwP('People who chose their car give it **' + mlwZ(E.diff, 1) + ' points** more. The [[ki|95% range]] goes from ' + mlwZ(E.ki[0], 1) + ' to ' + mlwZ(E.ki[1], 1) + '. Zero is not in this range.')
          + mlwP('They also swap it less often: **' + mlwZ(100 * E.tausch.gewaehlt, 0) + ' of 100** against **' + mlwZ(100 * E.tausch.zugelost, 0) + ' of 100**.'),
        heisst: mlwP('In these data people value a car more when they chose it. ' + mlwEingebaut)
          + mlwP('And even with real players one thing would stay open: why? Maybe people simply pick a car that they find beautiful. One study rarely answers everything.'),
      }),
      idee: { titel: 'How can a famous finding be wrong?',
        text: () => mlwP('Imagine a world in which choosing changes nothing at all. 100 teams do not know this. Each team runs a small study with 20 people per group. Follow the three steps.'),
        merke: '**One study is not enough.** If only exciting results are published, the literature shows effects that do not exist. This is called [[schublade|publication bias]]. What helps: repeat studies, publish every result and fix the plan before.' },
      quiz: [
        { f: 'A famous study finds an effect. New and larger studies do not. What is the best reaction?',
          a: [['The famous one counts, because it was first.', false, 'First is not the same as right. A single study can be wrong by chance.'],
              ['Look at all studies together and give more weight to the larger ones.', true, 'Right. This is what a meta-analysis does.'],
              ['Forget psychology.', false, 'Please do not. Finding and correcting mistakes is how science works.']] },
        { f: 'Why should studies without a clear effect be published, too?',
          a: [['Otherwise the other results look more convincing than they are.', true, 'Right. Whoever sees only the hits thinks that everything works.'],
              ['Because researchers need long lists of articles.', false, 'Some do. But the real reason is a fair picture of what we know.'],
              ['They should not. They say nothing.', false, 'They say a lot. Without them we only see the hits.']] },
        { f: 'Should people who chose their car also drive faster laps?',
          a: [['Yes, they are more motivated.', false, 'Maybe. But we do not expect it, and we will check it.'],
              ['Yes, they picked the fastest car.', false, 'All cars drive exactly the same. Only the look differs.'],
              ['There is no reason to expect it, but we will check.', true, 'Right. All cars drive the same. If there was a difference, we would have to ask what went wrong.']] },
      ],
      vorhersage: 'When real players take part: will they like a car more when they chose it themselves?',
      gelernt: ['Replication', 'One study is not enough. Only repeating shows what we can rely on.'],
    },

    // ==================== Studie 6: Big Five ====================
    bigfive: {
      frage: 'Can you answer a questionnaire by driving?',
      vor: () => mlwP('Psychologists often describe personality with five big traits: extraversion, agreeableness, conscientiousness, neuroticism, and intellect or imagination. To measure them, people rate short statements about themselves.')
        + mlwP('Your 20 statements are the **Mini-IPIP**. Brent Donnellan and colleagues published it in 2006 as a short version of a questionnaire with 50 statements. Everyone may use the statements for free.'),
      prognose: { frage: 'Some of the 20 statements were turned around. Agreeing with them gives you a lower score, not a higher one. How many were turned around?', min: 0, max: 20, schritt: 1, start: 10, text: (v) => v + ' of 20', antwort: () => ML_B5_ITEMS.filter((it) => !it.plus).length, loesung: '11 of 20' },
      nach: () => mlwP('11 of the 20 statements were turned around. An example: "' + mlB5ItemText(ML_B5_ITEMS[5]) + '" lowers your score for extraversion. Why this trick? Some people like to agree with everything. With turned statements this evens out.')
        + mlwH2('What is the question of this study?')
        + mlwP('Usually people tick a box. You drove through a gate. Do both ways give the same answers? If they do, the questionnaire is sturdy, and games could make research more fun. If they do not, the way of asking changes what we measure.')
        + mlwP('So this is not a repetition of an old finding. It is a test of a method.')
        + mlwH2('What do we know already?')
        + mlwP('The Mini-IPIP was tested in five studies when it was built. As far as we know, nobody has tested it with driving. The practice run shows whether people hit the gate they want.'),
      quellen: ['donnellan', 'ipip'],
      lauf: (r) => {
        const b = r.b5 || {}, m = (b.probefahrt || []).length;
        return mlwP('In the practice run you hit **' + (m - (b.probefahrt_fehler || 0)) + ' of ' + m + '** gates as asked. Then you answered 20 statements. Four of them belong to each trait. Choose a trait and see how your score was made.')
          + '<div id="mlw-b5-rechnung">' + mlwB5Rechnung(r) + '</div>'
          + mlwWarum('We did not say which statement belongs to which trait, and that some of them were turned around. Otherwise people start to think about their score and not about the statement.');
      },
      gruppen: () => mlwP('Everyone does the same here: a practice run through three gates, then 20 statements. Four statements belong to each trait. The mean of the four answers is the score.'),
      auswertung: null,
      idee: { titel: 'How exact is your score?',
        text: () => mlwP('Answer the 20 statements again tomorrow and you will get slightly different scores. Every measurement has an error. It becomes smaller when we ask more statements.'),
        merke: '**A score is a range, not a point.** If the ranges of two people overlap a lot, we cannot say who has more of a trait. We use four statements per trait, because the study should be short. That is a compromise.' },
      quiz: [
        { f: 'Your percentile for extraversion is 70. What does this mean?',
          a: [['You are 70% extraverted.', false, 'No. A percentile compares you with other people. It is not a share of you.'],
              ['70 of 100 people in the comparison group have a lower score.', true, 'Right. So it matters who is in the comparison group.'],
              ['You gave 70% correct answers.', false, 'There are no correct answers in a personality questionnaire.']] },
        { f: 'How can we measure a trait more exactly?',
          a: [['Ask more statements about it.', true, 'Right. Small mistakes in single answers even out.'],
              ['Show more decimal places.', false, 'That only looks more exact.'],
              ['Ask people to hurry.', false, 'Hurry usually makes answers less exact.']] },
        { f: 'Two friends have percentiles of 60 and 70, each from four statements. Who is more extraverted?',
          a: [['The one with 70.', false, 'Maybe, but the ranges are so wide that this can easily be chance.'],
              ['Both are exactly the same.', false, 'We do not know that either.'],
              ['We cannot say, because the ranges overlap a lot.', true, 'Right. Four statements measure only roughly.']] },
      ],
      vorhersage: 'When real players take part: will they hit the right gate in at least 9 of 10 cases?',
      gelernt: ['Measuring', 'A score is a range, not a point. More questions make it narrower.'],
    },
  };

  // ---- Seiten hinter den Studien ----
  // Der Weg einer Studie: [Name, Text, Stand ('fertig', 'jetzt', 'spaeter')]
  const MLW_WEG = [
    ['Question', 'Somebody reads about an old study and asks: is this true? Does it also hold in other situations?', 'fertig'],
    ['Plan', 'Before anybody plays, the researchers write down what they expect, how many people they need and how they will calculate. This is called [[plan|preregistration]]. Our plans are drafts, and everyone can read them.', 'fertig'],
    ['Ethics', 'A committee checks that taking part is safe, voluntary and fair. Without this [[ethik|ethics approval]] we do not collect data.', 'jetzt'],
    ['Data', 'Now people take part. Everyone counts, also people who drive slowly or do not show the expected effect.', 'spaeter'],
    ['Analysis', 'The researchers calculate exactly as planned. The code is public, so everyone can check it.', 'spaeter'],
    ['Review', 'Other researchers read the report and look for mistakes.', 'spaeter'],
    ['Publication', 'The report, the code and the data without names become public. This is called [[offen|open data]].', 'spaeter'],
    ['Replication', 'Others repeat the study with new people. Only then we know how far we can trust the result.', 'spaeter'],
  ];
  // Was gespeichert wird und wozu (Seite "What happens to your data").
  const MLW_WOZU = [
    ['Your answers and lap times', 'They are what we study.'],
    ['Study, group, car, track and version', 'To know exactly how a run was made.'],
    ['Age and gender', 'To describe who took part.'],
    ['Random code and date', 'To see which runs belong together and which one was the first.'],
    ['Input device and screen size', 'Driving with a keyboard is not the same as driving with a touch screen.'],
    ['Picture quality and pictures per second', 'Driving is harder when the picture is not smooth.'],
    ['Drives you stopped early', 'To see whether something went wrong.'],
    ['Explanations you opened before', 'Whoever knows what a study is about may play differently.'],
  ];
  // Mitmachen: [Name, Text, Ziel: Seite im Portal oder Adresse, Knopftext]
  const MLW_MITMACHEN = [
    ['Play', 'Take part in a study. Your first run is the one that counts.', 'portal', 'To the studies'],
    ['Forecast', 'Say what you think will come out. You can do this on the last page of every explanation.', '', ''],
    ['Check', 'The plans, the simulated data and the code of all studies are public. Did you find a mistake? Tell us.', 'https://github.com/LukasRoeseler/manylaps/tree/main/study', 'Look at the files'],
    ['Suggest', 'Which study should we repeat next? What would you do differently?', 'https://github.com/LukasRoeseler/manylaps/issues', 'Ideas on GitHub'],
  ];
