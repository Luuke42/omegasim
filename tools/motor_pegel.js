#!/usr/bin/env node
/* Pegelkarten der Motoren: wie laut der Regler jeden Motor bei welcher Drehzahl und Last drehen muss.
 *
 * Die App kann das selbst messen, braucht dafuer aber je Motor 0,3 s (auf dem Handy das Fuenffache). Dieses Werkzeug rechnet es
 * einmal vorab fuer den ganzen Katalog (src/80f2-motorenkatalog.js) und schreibt src/80f3-motor-pegel.js.
 *
 *   node tools/motor_pegel.js             rechnet nur, was sich geaendert hat
 *   node tools/motor_pegel.js --alle      rechnet alles neu
 *   node tools/motor_pegel.js --pruefen   schreibt nichts, meldet nur Veraltetes (Rueckgabe 1)
 *
 * Ein vergessener Lauf schadet nicht: passt der Stempel eines Motors nicht mehr zu seinem Datenblatt, misst die App ihn selbst.
 */
const fs = require('fs'), path = require('path'), SRC = path.join(__dirname, '..', 'src'), ZIEL = path.join(SRC, '80f3-motor-pegel.js');
const quell = fs.readdirSync(SRC).filter((f) => /^80f.*\.js$/.test(f) && f !== path.basename(ZIEL)).sort().map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
const A = new Function(quell + '\nreturn { motorSynthKern, motorSynthFFT, motorSynthAntwort, motorSynthSatz, motorBlattStempel, MOTOR_SYNTH, AUSPUFF_IR, AUSPUFF_IR_RATE };')();
let alt = {}; try { alt = new Function(fs.readFileSync(ZIEL, 'utf8') + '\nreturn MOTOR_PEGEL;')(); } catch (e) { /* noch keine Datei */ }
const alle = process.argv.includes('--alle'), nur = process.argv.includes('--pruefen'), Z = {}, neu = [];
for (const k of Object.keys(A.MOTOR_SYNTH)) {
  const st = A.motorBlattStempel(A.MOTOR_SYNTH[k]);
  if (!alle && alt[k] && alt[k].split(' ')[0] === st) { Z[k] = alt[k]; continue; }
  neu.push(k); if (nur) continue;
  const P = A.motorSynthSatz(k), b = Buffer.from(A.AUSPUFF_IR[P.irName], 'base64'), roh = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  Z[k] = st + ' ' + A.motorSynthAntwort(P, 48000, roh, A.AUSPUFF_IR_RATE, A.motorSynthKern, A.motorSynthFFT).ausgleich.map((v) => Math.round(v * 10)).join(' ');
}
const weg = Object.keys(alt).filter((k) => !A.MOTOR_SYNTH[k]);
if (nur) { console.log(neu.length || weg.length ? 'veraltet: ' + [...neu, ...weg.map((k) => k + ' (gibt es nicht mehr)')].join(', ') : 'alle ' + Object.keys(A.MOTOR_SYNTH).length + ' Pegelkarten passen'); process.exit(neu.length || weg.length ? 1 : 0); }
fs.writeFileSync(ZIEL, `  // =========================================================================
  // PEGELKARTEN DER MOTOREN. Erzeugt von tools/motor_pegel.js, nicht von Hand aendern.
  // =========================================================================
  // Je Motor: Stempel des Datenblatts, dann die Verstaerkung in Zehntel dB (15 Drehzahlen Vollgas, 5 Teillast, 5 Schub; siehe
  // motorSynthAntwort in 80f). Spart beim ersten Anhoeren 0,3 s je Motor, auf dem Handy das Fuenffache. Passt der Stempel nicht
  // mehr zum Datenblatt, misst die App selbst.
  const MOTOR_PEGEL = {
${Object.keys(Z).map((k) => '    ' + k + ": '" + Z[k] + "',").join('\n')}
  };
`);
console.log(neu.length + ' gerechnet, ' + (Object.keys(Z).length - neu.length) + ' unveraendert' + (weg.length ? ', entfernt: ' + weg.join(', ') : ''));
