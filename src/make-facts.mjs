// Builds facts.json for the Language and Currency bonus questions: for each country, the official languages that can be
// the answer, the other official languages (never offered as a wrong answer), and the same for its currency.
// From the mledoze/countries data (the world-countries package, ODbL, already credited in the game), tidied by hand below.
// Run by hand when the data changes:  node make-facts.mjs <folder holding node_modules with world-countries>
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const dir = path.resolve(process.argv[2] || '.'), require = createRequire(path.join(dir, 'x.js')), wc = require('world-countries');
const countries = JSON.parse(fs.readFileSync('countries.json', 'utf8')), by = Object.fromEntries(wc.map(c => [c.cca2, c]));
const flat = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z ]/g, '').toLowerCase();

// ---- languages
const LANG_NAME = { 'Austro-Bavarian German': 'German', 'Swiss German': 'German', 'Norwegian Nynorsk': 'Norwegian', 'Norwegian Bokmål': 'Norwegian', 'Persian (Farsi)': 'Persian', Moldavian: 'Romanian', Slovene: 'Slovenian', Sorani: 'Kurdish', Nauru: 'Nauruan', 'Fiji Hindi': 'Hindi' };
// official, but never the answer: minor, regional or debatable. Still kept out of the wrong answers.
const LANG_MINOR = { AF: ['Turkmen'], AR: ['Guaraní'], AZ: ['Russian'], BO: ['Aymara', 'Guaraní', 'Quechua'], BZ: ['Belizean Creole', 'Spanish'], CD: ['Kikongo', 'Lingala', 'Tshiluba', 'Swahili'], CG: ['Kikongo', 'Lingala'],
  CH: ['Romansh'], CZ: ['Slovak'], ER: ['English'], GW: ['Upper Guinea Creole'], IL: ['Arabic'], IN: ['Tamil'], IQ: ['Aramaic'], JM: ['Jamaican Patois'], KI: ['Gilbertese'], LB: ['French'], MY: ['English'], NO: ['Sami'],
  PE: ['Aymara', 'Quechua'], PG: ['Hiri Motu'], SD: ['English'], TJ: ['Russian'], TM: ['Russian'], UZ: ['Russian'],
  // the language gives the country away, though the spelling differs
  DK: ['Danish'], FI: ['Finnish'], BI: ['Kirundi'], FR: ['French'], ES: ['Spanish'], PL: ['Polish'], IE: ['Irish'], PH: ['Filipino'], MG: ['Malagasy'], SZ: ['Swazi'], RW: ['Kinyarwanda'] };
const LANG_ONLY = { NA: ['English'], ZA: ['Afrikaans', 'English', 'Zulu', 'Xhosa'], ZW: ['English', 'Shona'] };       // of many official languages, the ones that may be the answer
// ---- currencies
const moneyName = n => /CFA franc/.test(n) ? 'CFA franc' : /pound/i.test(n) ? 'Pound' : /shekel/i.test(n) ? 'Shekel' : /bolívar/i.test(n) ? 'Bolívar' : /convertible mark/.test(n) ? 'Mark' : /yuan|renminbi/i.test(n) ? 'Yuan'
  : /so[ʻ']?m$/i.test(n) ? 'Som' : (w => w[0].toUpperCase() + w.slice(1))(n.trim().split(' ').pop());
const MONEY = { BS: [['Dollar'], []], BN: [['Dollar'], []], BT: [['Ngultrum'], ['Rupee']], KH: [['Riel'], ['Dollar']], KI: [['Dollar'], []], LS: [['Loti'], ['Rand']], NA: [['Dollar'], ['Rand']], PA: [['Balboa'], ['Dollar']],
  PS: [[], ['Pound', 'Shekel', 'Dinar']], SZ: [['Lilangeni'], ['Rand']], TV: [['Dollar'], []], ZW: [[], ['Dollar', 'Rand', 'Pound', 'Euro', 'Yuan', 'Yen', 'Rupee', 'Pula']], CU: [['Peso'], []], FM: [['Dollar'], []], VU: [[], ['Vatu']] };
// a name that gives the country away (Japanese in Japan, the afghani in Afghanistan) is not asked
const tells = (word, country) => { const w = flat(word), c = flat(country); return c.includes(w.slice(0, 4)) || (c.length >= 5 && w.includes(c.slice(0, 5))); };

const out = {};
for (const c of countries) {
  const w = by[c.a2], langs = [...new Set(Object.values(w.languages || {}).filter(l => !/sign language/i.test(l)).map(l => LANG_NAME[l] || l))];
  const minor = LANG_MINOR[c.a2] || [], only = LANG_ONLY[c.a2];
  const ask = langs.filter(l => !minor.includes(l) && (!only || only.includes(l)) && !tells(l, c.name));
  const m = MONEY[c.a2] || [[...new Set(Object.values(w.currencies || {}).map(x => moneyName(x.name)))], []];
  const askM = m[0].filter(n => !tells(n, c.name));
  out[c.a2] = [ask.join('|'), langs.filter(l => !ask.includes(l)).join('|'), askM.join('|'), [...m[0].filter(n => !askM.includes(n)), ...m[1]].join('|')];
}
fs.writeFileSync('facts.json', JSON.stringify(out));
const list = i => [...new Set(Object.values(out).flatMap(v => v[i] ? v[i].split('|') : []))].sort();
console.log('facts.json', (fs.statSync('facts.json').size / 1024).toFixed(1) + ' KB');
console.log('languages asked (' + list(0).length + '):', list(0).join(', '));
console.log('currencies asked (' + list(2).length + '):', list(2).join(', '));
console.log('no language question:', countries.filter(c => !out[c.a2][0]).map(c => c.name).join(', '));
console.log('no currency question:', countries.filter(c => !out[c.a2][2]).map(c => c.name).join(', '));
console.log(countries.map(c => `${c.name}: ${out[c.a2][0] || '-'} (${out[c.a2][1] || '-'}) · ${out[c.a2][2] || '-'} (${out[c.a2][3] || '-'})`).join('\n'));
