// What a passage was. One typed line goes in; a few suggestions come out, each
// one correctable and ignorable. Pure: no screen, no storage. The lists below
// are everything Orbit knows, they live on the device, and nothing typed here
// is looked up anywhere.
//
//   kind { family, type, details, raw }
//     family   one of FAMILIES
//     type     the entry's name, e.g. "LSD" or "Yin yoga"
//     details  { group?, amount?, unit?, route?, unsure?, minutes? }
//     raw      the line exactly as it was typed when the kind was chosen

export const FAMILIES = {
  substances: 'Substance', meditation: 'Meditation', breath: 'Breath', movement: 'Yoga and movement',
  heat: 'Heat and cold', fasting: 'Fasting and food', endurance: 'Endurance', music: 'Music and dance',
  nature: 'Nature and awe', ritual: 'Ritual and ceremony', dreams: 'Sleep and dreams', tech: 'Technology',
  body: 'Bodywork and therapy', people: 'With others', life: 'Life events', other: 'Other',
};

// The word shown beside a suggestion when the entry has no group of its own.
const SHORT = {
  substances: 'substance', meditation: 'meditation', breath: 'breath', movement: 'movement', heat: 'heat and cold',
  fasting: 'fasting', endurance: 'endurance', music: 'music', nature: 'nature', ritual: 'ritual', dreams: 'sleep',
  tech: 'technology', body: 'bodywork', people: 'with others', life: 'life event', other: 'other',
};

export const UNITS = ['µg', 'mg', 'g', 'ml'];
export const ROUTES = {
  oral: 'Swallowed', inhaled: 'Inhaled', insufflated: 'Nose', sublingual: 'Under the tongue', injected: 'Injected', other: 'Another way',
};

// family | group | Type | other words for it | usual unit | molecule (see tuning.js)
// The backbone is an earlier list of 178 states in 19 groups, widened with
// everyday things. Substances come first so that they win a tie.
const LEXICON = `
substances|psychedelic|Psilocybin mushrooms|mushrooms, mushroom, shrooms, psilocybin, magic mushrooms, magic truffles, cubensis, psilocin, mushies|g|psilocybin
substances|psychedelic|LSD|acid, lsd25, blotter|µg|lsd
substances|psychedelic|DMT|nn dmt, n n dmt, dimitri, changa|mg|dmt
substances|psychedelic|5-MeO-DMT|5meo, 5 meo, 5 meo dmt, bufo, toad|mg|
substances|psychedelic|Mescaline|san pedro, peyote, huachuma, cactus|mg|mescaline
substances|psychedelic|2C-B|2c b, nexus|mg|2cb
substances|psychedelic|2C-I|2c i|mg|
substances|psychedelic|2C-E|2c e|mg|
substances|psychedelic|2C-T-2|2c t 2|mg|
substances|psychedelic|2C-T-7|2c t 7|mg|
substances|psychedelic|4-AcO-DMT|4aco, 4 aco, 4 aco dmt, psilacetin|mg|
substances|psychedelic|4-AcO-DET|4 aco det|mg|
substances|psychedelic|4-AcO-MET|4 aco met|mg|
substances|psychedelic|1P-LSD|1plsd, 1p lsd|µg|
substances|psychedelic|AL-LAD|al lad|µg|
substances|psychedelic|ETH-LAD|eth lad|µg|
substances|psychedelic|LSA|morning glory, hbwr, hawaiian baby woodrose||
substances|psychedelic|DPT||mg|
substances|psychedelic|DiPT||mg|
substances|psychedelic|ALEPH|aleph 2, aleph 7|mg|
substances|psychedelic|Ibogaine|iboga|mg|ibogaine
substances|plant medicine|Ayahuasca|aya, yage, daime, pharmahuasca|ml|dmt
substances|plant medicine|Psilohuasca||g|psilocybin
substances|plant medicine|Salvia divinorum|salvia, salvinorin||salvinorin
substances|plant medicine|Amanita muscaria|amanita, fly agaric, muscimol|g|
substances|plant medicine|Cacao|ceremonial cacao, cacao ceremony|g|
substances|plant medicine|Hapé (rapé)|hape||
substances|plant medicine|Sananga|||
substances|plant medicine|Kambo|sapo||
substances|plant medicine|Blue lotus|||
substances|plant medicine|Syrian rue|harmine, harmaline|g|
substances|plant medicine|Kanna|||
substances|empathogen|MDMA|molly, ecstasy, xtc|mg|mdma
substances|empathogen|MDA|sass, sassafras|mg|mda
substances|empathogen|6-APB|5apb, 5 apb, 6 apb, benzofury|mg|
substances|empathogen|MDAI||mg|
substances|empathogen|Mephedrone|4mmc, 3mmc, 2mmc, 4 mmc, 3 mmc, cathinone|mg|
substances|dissociative|Ketamine|ket, special k, esketamine, s ketamine, arketamine, r ketamine, spravato, ketamine therapy, ketamine infusion, k hole, khole|mg|ketamine
substances|dissociative|Nitrous oxide|nitrous, laughing gas, whippets, whippits, nangs, n2o||n2o
substances|dissociative|DXM|dextromethorphan|mg|
substances|dissociative|MXE|methoxetamine|mg|
substances|dissociative|3-MeO-PCP|3meo, 3 meo pcp|mg|
substances|dissociative|PCP||mg|
substances|dissociative|DCK|deschloroketamine|mg|
substances|cannabis|Cannabis|weed, marijuana, thc, bong, spliff, ganja|mg|
substances|cannabis|Cannabis edible|edible, edibles, gummies|mg|
substances|cannabis|Concentrate|dab, dabs, thc concentrate|mg|
substances|cannabis|Hashish||g|
substances|cannabis|CBD|cbg, cbn|mg|
substances|stimulant|Caffeine|coffee, espresso, yerba mate, energy drink, matcha|mg|
substances|stimulant|Nicotine|cigarette, tobacco, cigar, snus|mg|
substances|stimulant|Cocaine|coca|mg|
substances|stimulant|Amphetamine|adderall, vyvanse, dexedrine|mg|
substances|stimulant|Methamphetamine|meth|mg|
substances|stimulant|Modafinil|armodafinil|mg|
substances|depressant|Alcohol|beer, wine, drinks, cocktail, cocktails, whiskey, drunk, tipsy, champagne, sake, mezcal||ethanol
substances|depressant|GHB|gbl|ml|
substances|depressant|Kava||g|
substances|depressant|Kratom||g|
substances|depressant|Phenibut||mg|
substances|depressant|Benzodiazepine|benzo, xanax, valium, klonopin, ativan|mg|
substances|depressant|Opioid|oxycodone, morphine, codeine, tramadol, heroin, opium|mg|
substances|depressant|Gabapentin|pregabalin, lyrica|mg|
substances|depressant|Methaqualone|quaaludes|mg|
substances|deliriant|Datura|jimsonweed, brugmansia||
substances|deliriant|Diphenhydramine|dph, benadryl|mg|
substances|pharmacological|Beta-blocker|propranolol|mg|
substances|pharmacological|5-HTP|tryptophan|mg|
substances|pharmacological|Lion's mane|lions mane, stamets stack|g|
substances|pharmacological|Nootropics|nootropic stack, racetam|mg|
substances|pharmacological|Peptides|bpc 157, selank, semax|mg|
substances|pharmacological|Research chemical|rc||
breath||Breathwork|breathing, breath work||
breath|fast|Holotropic breathwork|holotropic||
breath|fast|Wim Hof|wim hof method, whm||
breath|holds|Tummo|||
breath||Pranayama|nadi shodhana, alternate nostril, kapalabhati, bhastrika||
breath|fast|Rebirthing|conscious connected, circular breathing, connected breathing||
breath|fast|Activation breathwork|dmt breathwork, breath activation||
breath||Biodynamic breathwork|biodynamic||
breath|fast|Shamanic breathwork|||
breath|slow|Box breathing|coherent breathing, resonance breathing, slow breathing||
breath|holds|Breath holds|freediving, apnea, breath hold||
meditation||Meditation|meditating, meditated, morning sit||
meditation|attentional|Mindfulness|breath focus, mbsr, open monitoring, noting||
meditation|deconstructive|Vipassana|insight meditation, goenka||
meditation|attentional|Zen|zazen, shikantaza, sesshin, koan||
meditation|attentional|Transcendental Meditation|tm, mantra meditation, mantra||
meditation||Yoga nidra|nidra, nsdr||
meditation|constructive|Loving-kindness|metta, compassion meditation, tonglen||
meditation|deconstructive|Dzogchen|mahamudra, rigpa||
meditation|constructive|Centering prayer|contemplative prayer, prayer, praying||
meditation|attentional|Jhana|jhanas||
meditation|deconstructive|Self-inquiry|non dual, nondual, who am i||
meditation|attentional|Body scan|||
meditation||Retreat|silent retreat||
meditation||Silence|extended silence, day of silence||
meditation|attentional|Trataka|candle gazing||
meditation|constructive|Dhikr|zikr, sufi, whirling||
meditation|constructive|Kabbalistic meditation|kabbalah||
movement|yoga|Yoga|asana||
movement|yoga|Vinyasa|flow yoga, power yoga||
movement|yoga|Hatha|||
movement|yoga|Ashtanga|mysore||
movement|yoga|Yin yoga|yin||
movement|yoga|Kundalini yoga|kundalini||
movement|yoga|Hot yoga|bikram||
movement|yoga|Iyengar|||
movement|yoga|Restorative yoga|restorative||
movement||Tai chi|taiji||
movement||Qigong|chi gong, qi gong||
movement|dance|Ecstatic dance|5rhythms, open floor, dancing, dance||
movement||Authentic movement|||
movement||Contact improvisation|contact improv||
movement||Martial arts|jiu jitsu, bjj, aikido, karate, boxing, muay thai, capoeira||
movement||Pilates|||
movement||Stretching|mobility||
music|sound|Sound bath|gong bath, gong, sound healing||
music|sound|Singing bowls|crystal bowls, tibetan bowls||
music|sound|Tuning forks|tuning fork||
music|sound|Solfeggio tones|solfeggio||
music|sound|Binaural beats|isochronic, hemi sync||
music|sound|Overtone singing|throat singing, overtone chanting||
music|sound|Didgeridoo|||
music|sound|Kirtan|chanting, bhajan, devotional chanting||
music|sound|Drum journey|drumming, drum circle, shamanic drumming||
music|sound|Toning|voice toning||
music||Ceremonial music|icaros, medicine music||
music||Concert|gig, live music, symphony, opera||
music||Festival|burning man||
music|dance|Rave|club, clubbing, dj set, techno, dance floor||
music||Singing|choir, karaoke||
music||Listening|album, headphones, playlist||
body||Massage|bodywork, thai massage||
body||Craniosacral|||
body||Somatic experiencing|somatic||
body||EMDR|||
body||Acupuncture|electroacupuncture||
body||Chiropractic|osteopathy||
body||Reiki|energy healing||
body||TRE|trauma release||
body||Rolfing|myofascial||
body||Watsu|||
body||Therapy session|therapy, psychotherapy, counselling, counseling||
body||Hypnosis|hypnotherapy||
people|sex|Sex|orgasm, making love||
people|sex|Tantra|tantric, sacred sexuality||
people|sex|Orgasmic meditation|||
people|sex|Semen retention|retention||
people||Eye-gazing|eye gazing||
people||Circling|authentic relating||
people||Talking circle|council||
people||Deep conversation|long talk, heart to heart||
people||Cuddling|cuddle||
people||Constellation work|family constellation||
people||Psychodrama|||
people||Gathering|party, reunion, dinner party||
fasting|fasting|Water fast|fasting, fasted, water fasting||
fasting|fasting|Dry fast|||
fasting|fasting|Intermittent fasting|omad||
fasting|fasting|Juice cleanse|cleanse, detox||
fasting|fasting|Ketosis|keto, ketogenic||
fasting|fasting|Dopamine fast|||
fasting|fasting|Dieta|master plant||
fasting|fasting|Withdrawal|caffeine withdrawal, sugar withdrawal, quitting||
fasting|food|Meal|hamburger, burger, pizza, feast, dinner, lunch, breakfast, brunch, dessert, ice cream, sushi, tacos, steak, ramen, barbecue, bbq||
heat|heat|Sauna|banya, steam room, hammam||
heat|cold|Cold plunge|ice bath, cold shower, cold water, cold exposure, plunge, cold swim||
heat|heat|Sweat lodge|temazcal, inipi||
heat|heat|Hot spring|onsen, hot tub||
heat|heat and cold|Sauna and cold|contrast therapy||
tech|sensory|Float tank|float, sensory deprivation, floatation||
tech|sensory|Darkness retreat|dark retreat||
tech|light|Light machine|lucia, kasina, pandora star, strobe, roxiva||
tech||VR|virtual reality||
tech||Neurofeedback|tdcs, tms||
endurance||Run|running, ran, jog, marathon, ultramarathon, 5k, 10k, half marathon, trail run||
endurance||Ride|cycling, bike, biking, bike ride, peloton||
endurance||Swim|swimming, open water||
endurance||Hike|hiking, trek, trekking, backpacking||
endurance||Climb|climbing, bouldering, mountaineering||
endurance||High altitude|altitude||
endurance||Lifting|gym, workout, weights, crossfit, hiit||
endurance||Surf|surfing||
endurance||Ski|skiing, snowboarding||
endurance||Sleep deprivation|all nighter, no sleep, sleepless||
nature||Forest|woods, forest bathing, nature walk, nature||
nature||Mountain|summit, alpine||
nature||Ocean|sea, beach||
nature||Night sky|stars, stargazing, milky way, aurora, northern lights||
nature||Sunrise|sunset, dawn, dusk||
nature||Eclipse|total eclipse||
nature||Storm|thunderstorm, lightning||
nature||Wilderness solo|solo camping, camping, desert||
ritual||Ceremony|group ceremony, ritual||
ritual||Vision quest|||
ritual||Fire walk|firewalk, fire walking||
ritual||Sun dance|||
ritual||Service|mass, church, temple, mosque, synagogue, puja, shabbat||
ritual||Pilgrimage|camino, hajj||
ritual||Initiation|rite of passage||
ritual||Funeral|memorial||
ritual||Wedding|||
dreams||Lucid dream|lucid dreaming, lucid||
dreams||Dream|dreamt, dreamed, vivid dream||
dreams||Dream incubation|||
dreams||Nightmare|||
dreams||Sleep paralysis|||
dreams||Hypnagogia|hypnagogic, hypnopompic||
dreams||Out-of-body|obe, astral projection, astral||
dreams||Dream yoga|||
dreams||Nap|||
life||Flow state|in the zone||
life||Peak experience|epiphany||
life||Spontaneous mystical experience|mystical experience, awakening||
life||Near-death experience|nde, near death||
life||Birth|childbirth, labour, labor||
life||Loss|grief, death, bereavement||
life||Breakup|divorce||
life||Accident|crash||
life||Travel|abroad||
life||New beginning|new job, moving, graduation||
life||Illness|fever, surgery, hospital||
`;

// Lowercase, no accents, no punctuation; hyphens close up ("2C-B" -> "2cb").
export function norm(text) {
  return String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u00b5\u03bc]/g, 'u')
    .replace(/-/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export const ENTRIES = LEXICON.trim().split('\n').map(line => {
  const [family, group, type, words, unit, molecule] = line.split('|');
  const names = [...new Set([type, ...words.split(',')].map(norm).filter(Boolean))];
  // Shown under the name in the menu: other names a person would know it by,
  // leaving out spellings of the name itself ("2c b", "lsd25").
  const squashed = norm(type).replace(/ /g, '');
  const also = words.split(',').map(w => w.trim()).filter(w => {
    const q = norm(w).replace(/ /g, '');
    return q && !squashed.includes(q) && !q.includes(squashed);
  }).slice(0, 3).join(', ');
  return { family, group: group || null, type, names, also, unit: unit || null, molecule: molecule || null };
});

const UNIT_WORDS = {
  ug: 'µg', mcg: 'µg', mic: 'µg', mics: 'µg', microgram: 'µg', micrograms: 'µg',
  mg: 'mg', milligram: 'mg', milligrams: 'mg', g: 'g', gram: 'g', grams: 'g', ml: 'ml',
};
const ROUTE_WORDS = {
  oral: ['oral', 'orally', 'ate', 'eaten', 'swallowed', 'drank', 'tea', 'capsule', 'capsules', 'edible', 'edibles', 'lemon tek'],
  inhaled: ['smoked', 'vaped', 'vaporized', 'vaporised', 'inhaled', 'vape'],
  insufflated: ['snorted', 'insufflated', 'nasal', 'intranasal', 'sniffed'],
  sublingual: ['sublingual', 'under the tongue', 'buccal', 'lozenge', 'troche'],
  injected: ['injected', 'intramuscular', 'intravenous', 'iv'],
  other: ['rectal', 'boofed', 'transdermal', 'topical'],
};

// What the line itself says about how much, how, and for how long.
export function details(text) {
  const out = {};
  const low = String(text ?? '').toLowerCase().replace(/[\u00b5\u03bc]/g, 'u');
  const amount = low.match(/(\d+(?:[.,]\d+)?)\s*(ug|mcg|mics?|micrograms?|mg|milligrams?|grams?|g|ml)\b/);
  if (amount) {
    out.amount = Number(amount[1].replace(',', '.'));
    out.unit = UNIT_WORDS[amount[2]];
  }
  const time = low.match(/(\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|h|days?)\b/);
  if (time) {
    const per = time[2].startsWith('d') ? 1440 : time[2].startsWith('h') ? 60 : 1;
    out.minutes = Math.round(Number(time[1]) * per);
  }
  const padded = ` ${norm(text)} `;
  for (const [route, words] of Object.entries(ROUTE_WORDS)) {
    if (words.some(w => padded.includes(` ${w} `))) { out.route = route; break; }
  }
  return out;
}

// Words too common to guess from while they are still being typed.
const COMMON = new Set('the and for with was had did not day one two new all her his our out get got went this that then from have some into min mins hour hours days gram grams'.split(' '));

// Up to `limit` suggestions for a line as it is being typed. A whole word or
// phrase beats a word still being typed; a longer match beats a shorter one.
// `lead` is true when the line opens with the match, which is when Orbit is
// sure enough to choose it without being asked.
export function suggest(text, limit = 3, shortest = 3) {
  const clean = norm(text);
  if (clean.length < 2) return [];
  const padded = ` ${clean} `;
  const tokens = clean.split(' ');
  const tails = [1, 2, 3].map(n => tokens.slice(-n).join(' ')).filter(t => t.length >= shortest && !/^\d+$/.test(t) && !COMMON.has(t));

  const found = [];
  ENTRIES.forEach((entry, order) => {
    let best = null;
    for (const name of entry.names) {
      if (padded.includes(` ${name} `)) {
        const score = 100 + name.length;
        if (!best || score > best.score) best = { score, exact: true, lead: clean.startsWith(name) && (clean.length === name.length || clean[name.length] === ' ') };
      } else if (!best?.exact) {
        for (const tail of tails) {
          if (name.startsWith(tail) && (!best || tail.length > best.score)) best = { score: tail.length, exact: false, lead: false };
        }
      }
    }
    if (best) found.push({ entry, order, ...best });
  });
  found.sort((a, b) => b.score - a.score || a.order - b.order);
  return found.slice(0, limit).map(({ entry, exact, lead }) => ({ entry, exact, lead }));
}

// The menu: every entry, once, under the heading a person would look for it.
const SECTIONS = [
  ['Classical psychedelics', e => e.group === 'psychedelic'],
  ['Plant medicines', e => e.group === 'plant medicine'],
  ['Empathogens', e => e.group === 'empathogen'],
  ['Dissociatives', e => e.group === 'dissociative'],
  ['Cannabis', e => e.group === 'cannabis'],
  ['Stimulants and depressants', e => ['stimulant', 'depressant', 'deliriant'].includes(e.group)],
  ['Other pharmacology', e => e.group === 'pharmacological'],
  ['Breathwork', e => e.family === 'breath'],
  ['Meditation and contemplation', e => e.family === 'meditation'],
  ['Yoga, movement and embodiment', e => e.family === 'movement'],
  ['Sound and music', e => e.family === 'music'],
  ['Bodywork and therapy', e => e.family === 'body'],
  ['Sex and tantra', e => e.group === 'sex'],
  ['With others', e => e.family === 'people' && e.group !== 'sex'],
  ['Fasting and food', e => e.family === 'fasting'],
  ['Heat, cold and the senses', e => e.family === 'heat' || e.family === 'tech'],
  ['Ordeal and endurance', e => e.family === 'endurance'],
  ['Nature and awe', e => e.family === 'nature'],
  ['Ritual and ceremony', e => e.family === 'ritual'],
  ['Dreams and sleep', e => e.family === 'dreams'],
  ['Spontaneous and life events', e => e.family === 'life'],
];
export const MENU = SECTIONS.map(([title, belongs]) => ({ title, entries: ENTRIES.filter(belongs) }));

export function entryFor(type) {
  return ENTRIES.find(e => e.type === type) || null;
}

// Turn a chosen entry and the typed line into the record that is stored.
export function kindFrom(entry, text) {
  const d = details(text);
  const out = {};
  if (entry.group) out.group = entry.group;
  if (entry.family === 'substances') {
    if (d.amount !== undefined) { out.amount = d.amount; out.unit = d.unit; }
    if (d.route) out.route = d.route;
  } else if (d.minutes !== undefined) {
    out.minutes = d.minutes;
  }
  return { family: entry.family, type: entry.type, details: out, raw: String(text ?? '').trim().slice(0, 60) };
}

// The second word on a suggestion: the group when it is a plain word a person
// would use ("psychedelic", "cold"), otherwise the family. Research groupings
// such as "deconstructive" are stored but not shown.
const PLAIN = new Set(['yoga', 'cold', 'heat', 'heat and cold', 'food', 'fasting', 'dance', 'sound', 'sex']);
function second(family, group, type) {
  const plain = group && (family === 'substances' || PLAIN.has(group)) && group !== type.toLowerCase();
  return plain ? group : SHORT[family] || 'other';
}

// "LSD · psychedelic" on a suggestion.
export function chipLabel(entry) {
  return `${entry.type} · ${second(entry.family, entry.group, entry.type)}`;
}

// "LSD · psychedelic · 100 µg · swallowed" wherever a kind is shown.
export function kindLine(kind) {
  if (!kind) return '';
  const d = kind.details || {};
  const parts = [kind.type, second(kind.family, d.group, kind.type)];
  if (d.amount !== undefined && d.amount !== null) parts.push(`${d.amount} ${d.unit || ''}`.trim());
  else if (d.unsure) parts.push('amount not known');
  if (d.route) parts.push(ROUTES[d.route].toLowerCase());
  if (d.minutes) parts.push(d.minutes >= 2880 ? `${Math.round(d.minutes / 1440)} days` : d.minutes >= 120 ? `${Math.round(d.minutes / 6) / 10} hours` : `${d.minutes} minutes`);
  return parts.join(' · ');
}
