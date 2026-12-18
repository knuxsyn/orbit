// Where every pitch in Orbit comes from. Numbers only: no audio is made here.
//
// 1. The feeling picks a solfeggio tone, by the meaning its tradition gives it
//    (Joseph Puleo, 1970s; popularised by Puleo and Horowitz, 1999).
// 2. A named substance adds its own chord: the frequencies its molecule absorbs
//    in infrared light, as measured in reference spectra, brought down 36
//    octaves into hearing. Ratios between the notes are the molecule's own.
// 3. Where a rate has been put forward for a substance's visual trails, its
//    chord flutters at that rate.
//
// What this is not: medicine. The published tests of single "healing"
// frequencies are a few very small pilots; nothing here is known to heal.

import { entryFor } from './kinds.js';

// ---- the dial ---------------------------------------------------------------
// Each step of a dial is one note of a five-note ladder that cannot clash with
// itself, built on 264 Hz: an octave under 528, the tone of "even". Two
// octaves cover the eleven places, so where a dial stands can be heard. The
// small orbs sound an octave higher than the first.
const LADDER = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
export const TICK_BASE = 264;
export const tickHz = (step, side = false) => TICK_BASE * LADDER[step % 5] * 2 ** (Math.floor(step / 5) + (side ? 1 : 0));

// ---- the feeling ----------------------------------------------------------

export const TONES = [
  { word: 'rough', hz: 396, meaning: 'letting go of fear' },
  { word: 'uneasy', hz: 417, meaning: 'change' },
  { word: 'even', hz: 528, meaning: 'transformation' },
  { word: 'good', hz: 639, meaning: 'connection' },
  { word: 'radiant', hz: 852, meaning: 'awakening' },
];
export const FAR_TONE = { word: 'far out', hz: 963, meaning: 'unity' };
export const BREATH_HZ = 0.1; // the whole sound swells six times a minute

export const zone = tone => Math.min(4, Math.max(0, Math.floor((tone ?? 50) / 20)));

// While holding: the tone itself, two octaves of it below, and a pure fifth.
export function padHz(tone) {
  const c = TONES[zone(tone)].hz;
  return [c / 4, c / 2, (c * 3) / 4, c];
}

// On letting go: the same notes an octave higher, struck one after another.
export function bellHz(tone) {
  const c = TONES[zone(tone)].hz;
  return [c / 2, (c * 3) / 4, c, (c * 3) / 2, c * 2];
}

// Two voices a few hertz apart beat like a singing bowl: slowly when still,
// quickly when electric.
export const beatHz = charge => 0.35 + 5.5 * ((charge ?? 35) / 100) ** 2;

// ---- the molecule ---------------------------------------------------------

const LIGHT = 29979245800; // centimetres a second
export const OCTAVES = 36;
// An absorption peak in wavenumbers (per centimetre) is a frequency of
// light: wavenumber x the speed of light. Halve it 36 times to hear it.
export const heard = wavenumber => (wavenumber * LIGHT) / 2 ** OCTAVES;

// Peaks in wavenumbers, strongest first where the source shows strength, read
// from the labels on published reference spectra (good to about 1 per cm).
// SWGDRUG: monographs of the Scientific Working Group for the Analysis of
// Seized Drugs. NIST: Computational Chemistry Comparison and Benchmark Database.
// trail: flutters a second. 'hypothesis' = Dubois & VanRullen 2011 (PLoS
// Biology), from past users choosing among simulated trails, not measured on
// the drug. 'report' = informal, unreviewed self-reports (QRI, 2020).
export const MOLECULES = {
  lsd: { name: 'LSD', form: 'base', peaks: [1626, 1446, 748, 777, 629], source: 'SWGDRUG', trail: { hz: 15, basis: 'hypothesis' } },
  psilocybin: { name: 'Psilocybin', form: 'solid', peaks: [921, 1042, 1101, 747, 855, 766, 1504], source: 'SWGDRUG', trail: null },
  psilocin: { name: 'Psilocin', form: 'solid', peaks: [1035, 725, 995, 769, 833, 1470, 1342], source: 'SWGDRUG', trail: null },
  dmt: { name: 'DMT', form: 'not stated', peaks: [739, 1452, 1234, 1110, 2859, 2795, 807, 1355], source: 'SWGDRUG', trail: { hz: 27, basis: 'report' } },
  mescaline: { name: 'Mescaline', form: 'base', peaks: [1126, 1241, 1684, 995, 1590, 1513, 1422, 829], source: 'SWGDRUG', trail: null },
  mdma: { name: 'MDMA', form: 'hydrochloride', peaks: [1489, 1246, 1443, 1036, 931, 796, 2447, 1192], source: 'SWGDRUG', trail: null },
  mda: { name: 'MDA', form: 'hydrochloride', peaks: [809, 1033, 1487, 1238, 2901], source: 'SWGDRUG', trail: null },
  '2cb': { name: '2C-B', form: 'hydrochloride', peaks: [1208, 1028, 1488, 1469, 846, 775, 1389, 1049], source: 'SWGDRUG', trail: { hz: 5.5, basis: 'report' } },
  ketamine: { name: 'Ketamine', form: 'hydrochloride', peaks: [772, 573, 1460, 1719, 719, 1118, 1449, 475], source: 'SWGDRUG', trail: null },
  n2o: { name: 'Nitrous oxide', form: 'gas', peaks: [2224, 1285, 589], source: 'NIST', trail: null },
  salvinorin: { name: 'Salvinorin A', form: 'solid', peaks: [1720, 1225, 600, 943], source: 'SWGDRUG', trail: null },
  ibogaine: { name: 'Ibogaine', form: 'hydrochloride', peaks: [808, 1144, 1487, 1213, 634, 1456, 1020, 827], source: 'SWGDRUG', trail: null },
  ethanol: { name: 'Ethanol', form: 'gas', peaks: [3653, 2984, 2939, 2900, 1091, 1028, 1256, 1371], source: 'NIST', trail: null },
};

const APART = 1.09; // notes closer than this (about a semitone and a half) grind against each other
const MOST = 6;

// The chord: the strongest peaks, leaving out any that sit too close to a
// stronger one, lowest note first. Higher notes are played more quietly.
export function chord(peaks) {
  const kept = [];
  for (const p of peaks) {
    if (kept.length >= MOST) break;
    if (kept.every(k => Math.max(p, k) / Math.min(p, k) >= APART)) kept.push(p);
  }
  return kept.map((p, rank) => {
    const hz = heard(p);
    return { hz, level: (1 - 0.13 * rank) * (hz > 1150 ? 0.4 : hz > 850 ? 0.65 : 1) };
  }).sort((a, b) => a.hz - b.hz);
}

// The sound a passage's kind brings with it, or null when it brings none.
export function voiceFor(kind) {
  if (!kind || kind.family !== 'substances') return null;
  const key = entryFor(kind.type)?.molecule;
  const m = key && MOLECULES[key];
  return m ? { key, name: m.name, partials: chord(m.peaks), trail: m.trail?.hz ?? null } : null;
}
