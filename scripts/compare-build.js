// Compara una salida nueva (cards/combos/status) con la del artifact.
// Uso: node scripts/compare-build.js <carpetaNueva> <carpetaArtifact>
// Aceptación: cartas ±1 %, misma lista de Game Changers, roles distintos < 2 %, combos ±2 %.
import fs from 'node:fs';
import path from 'node:path';

const [newDir, artDir] = process.argv.slice(2);
if (!newDir || !artDir) { console.error('Uso: node scripts/compare-build.js <carpetaNueva> <carpetaArtifact>'); process.exit(1); }
const load = (dir, f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const pct = (a, b) => (100 * (a - b) / b);
const fmt = x => (x >= 0 ? '+' : '') + x.toFixed(2) + ' %';

const nc = load(newDir, 'cards.json'), ac = load(artDir, 'cards.json');
const ncb = load(newDir, 'combos.json'), acb = load(artDir, 'combos.json');
const nst = load(newDir, 'status.json'), ast = load(artDir, 'status.json');
const checks = [];

const cardDelta = pct(nc.cards.length, ac.cards.length);
console.log(`cartas: nuevo ${nc.cards.length}, artifact ${ac.cards.length}, delta ${fmt(cardDelta)}`);
checks.push(['cartas ±1 %', Math.abs(cardDelta) <= 1]);

const gcNew = nc.cards.filter(c => c[6] & 1).map(c => c[0]).sort();
const sameGc = JSON.stringify(gcNew) === JSON.stringify(ast.game_changers) && JSON.stringify(nst.game_changers) === JSON.stringify(ast.game_changers);
console.log(`game changers: nuevo ${gcNew.length}, artifact ${ast.game_changers.length}, iguales ${sameGc}`);
if (!sameGc) {
  const a = new Set(ast.game_changers), n = new Set(gcNew);
  console.log('  solo nuevo:', gcNew.filter(x => !a.has(x)), ' solo artifact:', ast.game_changers.filter(x => !n.has(x)));
}
checks.push(['misma lista de GC', sameGc]);

const artRoles = new Map(ac.cards.map(c => [c[0], c[7]]));
let common = 0, diff = 0;
const samples = [];
for (const c of nc.cards) {
  if (!artRoles.has(c[0])) continue;
  common++;
  if (artRoles.get(c[0]) !== c[7]) { diff++; if (samples.length < 10) samples.push(`${c[0]}: ${artRoles.get(c[0])} -> ${c[7]}`); }
}
const rolePct = 100 * diff / common;
console.log(`roles: ${diff} de ${common} cartas comunes distintas (${rolePct.toFixed(2)} %)`);
if (samples.length) console.log('  ejemplos:', samples.join('; '));
checks.push(['roles < 2 %', rolePct < 2]);

const comboDelta = pct(ncb.combos.length, acb.combos.length);
console.log(`combos: nuevo ${ncb.combos.length}, artifact ${acb.combos.length}, delta ${fmt(comboDelta)}; features: nuevo ${ncb.features.length}, artifact ${acb.features.length}`);
checks.push(['combos ±2 %', Math.abs(comboDelta) <= 2]);

for (const [name, ok] of checks) console.log(`${ok ? 'OK  ' : 'FALLA'} ${name}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
