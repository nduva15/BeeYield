/**
 * BeeYield Canonical Beekeeper Action Playbook Engine
 * ====================================================
 * Translates multimodal fusion verdicts, dual-track swarm/absconding alerts,
 * Hive-Air disease signals, FrameSense comb scans, acoustic classifications,
 * satellite forage/drought assessments, and watchdog alerts into plain-language,
 * bilingual (English + Kiswahili) action playbooks with physical inspection
 * checklists and biological safety guardrails ("What NOT to do").
 */

import type { MultiModalColonyAssessment } from './multimodal-colony-fusion';
import type { FrameSenseAnalysis } from './framesense-engine';
import {
  formatConfidencePlain,
  sanitizeFarmerText,
  translateTechnicalToken,
} from './plainEnglish';

export type MultimodalFusionResult = MultiModalColonyAssessment;
export type FrameSenseResult = FrameSenseAnalysis;

export type UrgencyTier =
  | 'act_now_24h'
  | 'inspect_48h'
  | 'watch_week'
  | 'routine_clear';

export type PlaybookCategory =
  | 'swarming'
  | 'absconding'
  | 'queen_health'
  | 'varroa'
  | 'brood_disease'
  | 'gut_disease'
  | 'forage_dearth'
  | 'heat_stress'
  | 'brood_chill'
  | 'robbing_pest'
  | 'acoustic_signal'
  | 'comb_health'
  | 'pollination'
  | 'sensor_status'
  | 'routine';

export interface LocalizedText {
  en: string;
  sw: string;
}

export interface LocalizedSteps {
  en: string[];
  sw: string[];
}

export interface PlaybookCta {
  label: LocalizedText;
  actionType: string;
}

export interface PlaybookTechnicalDetail {
  label: string;
  value: string;
}

export interface ActionPlaybook {
  id: string;
  category: PlaybookCategory;
  urgency: UrgencyTier;
  urgencyLabel: LocalizedText;
  headline: LocalizedText;
  whatBeesAreSignaling: LocalizedText;
  whyItMatters: LocalizedText;
  steps: LocalizedSteps;
  inspectionChecklist: LocalizedSteps;
  doNotDo: LocalizedSteps;
  confidencePlain: LocalizedText;
  confidenceScore?: number;
  primaryCta?: PlaybookCta;
  sensorsConnected?: boolean;
  technicalDetails?: PlaybookTechnicalDetail[];
  sourceEngine?: string;
}

export interface SatelliteForageParams {
  status: string;
  droughtStatus?: string;
  bloomPhase?: string;
  ndvi?: number | null;
  ndmi?: number | null;
  dearthRisk?: string;
  county?: string;
}

const URGENCY_LABELS: Record<UrgencyTier, LocalizedText> = {
  act_now_24h: {
    en: 'Act within 24 hours',
    sw: 'Chukua hatua ndani ya saa 24',
  },
  inspect_48h: {
    en: 'Inspect within 48 hours',
    sw: 'Kagua ndani ya saa 48',
  },
  watch_week: {
    en: 'Watch this week',
    sw: 'Fuatilia wiki hii',
  },
  routine_clear: {
    en: 'All clear — routine care',
    sw: 'Hali ni salama — matunzo ya kawaida',
  },
};

const URGENCY_RANK: Record<UrgencyTier, number> = {
  act_now_24h: 0,
  inspect_48h: 1,
  watch_week: 2,
  routine_clear: 3,
};

function isSwahili(lang?: string): boolean {
  return (lang || '').trim().toLowerCase().startsWith('sw');
}

/**
 * Resolves localized playbook copy ('sw' -> Kiswahili, all others -> English).
 */
export function getPlaybookText(text: LocalizedText, lang: string): string {
  return isSwahili(lang) ? text.sw : text.en;
}

/**
 * Resolves localized step/checklist arrays ('sw' -> Kiswahili, all others -> English).
 */
export function getPlaybookSteps(steps: LocalizedSteps, lang: string): string[] {
  return isSwahili(lang) ? steps.sw : steps.en;
}

function clampProb(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value > 1 ? Math.min(1, value / 100) : Math.max(0, value);
}

function makeConfidenceLocalized(score: number): LocalizedText {
  const c = clampProb(score);
  return {
    en: formatConfidencePlain(c, 'en'),
    sw: formatConfidencePlain(c, 'sw'),
  };
}

function sensorContextSuffix(sensorsConnected?: boolean): LocalizedText {
  if (sensorsConnected !== true) {
    return {
      en: ' Note: no live in-hive sensor is linked yet, so this guidance uses your manual/photo/audio check.',
      sw: ' Kumbuka: hakuna sensa ya moja kwa moja ndani ya mzinga bado, kwa hivyo mwongozo huu unatumia ukaguzi wako wa mkono, picha au sauti.',
    };
  }
  return { en: '', sw: '' };
}

const ALERT_METRIC_LABELS: Record<string, LocalizedText> = {
  temp_p10: { en: 'Coolest brood-nest temperature', sw: 'Joto la chini zaidi la kiota cha mabuu' },
  t_p10: { en: 'Coolest brood-nest temperature', sw: 'Joto la chini zaidi la kiota cha mabuu' },
  temp_p5: { en: 'Lowest brood-nest temperature', sw: 'Joto la chini kabisa la kiota' },
  t_p5: { en: 'Lowest brood-nest temperature', sw: 'Joto la chini kabisa la kiota' },
  temp_p25: { en: 'Lower brood-nest temperature', sw: 'Joto la chini la kiota cha mabuu' },
  t_p25: { en: 'Lower brood-nest temperature', sw: 'Joto la chini la kiota cha mabuu' },
  humidity_p90: { en: 'Peak hive humidity', sw: 'Unyevunyevu wa juu zaidi mzingani' },
  h_p90: { en: 'Peak hive humidity', sw: 'Unyevunyevu wa juu zaidi mzingani' },
  voc_z: { en: 'Hive air odor change', sw: 'Mabadiliko ya harufu ya hewa mzingani' },
  'voc z=': { en: 'Hive air odor change', sw: 'Mabadiliko ya harufu ya hewa mzingani' },
  gas_z: { en: 'Hive air quality shift', sw: 'Mabadiliko ya ubora wa hewa mzingani' },
  'gas z=': { en: 'Hive air quality shift', sw: 'Mabadiliko ya ubora wa hewa mzingani' },
  condensation_margin_c: { en: 'Dampness risk inside hive', sw: 'Hatari ya unyevu kuganda mzingani' },
  wcraw: { en: 'Daily hive weight trend', sw: 'Mwenendo wa uzito wa mzinga kwa siku' },
  wcraw_g_per_day: { en: 'Daily hive weight change', sw: 'Mabadiliko ya uzito wa mzinga kwa siku' },
  thermoregulation_index: { en: 'Brood warmth stability', sw: 'Uthabiti wa joto la mabuu' },
  ti: { en: 'Brood warmth stability', sw: 'Uthabiti wa joto la mabuu' },
  eta_health: { en: 'Colony pollination strength', sw: 'Nguvu ya uchavushaji ya kundi' },
  'η_health': { en: 'Colony pollination strength', sw: 'Nguvu ya uchavushaji ya kundi' },
  ndvi: { en: 'Surrounding greenery & forage', sw: 'Uoto wa kijani na maua jirani' },
  ndmi: { en: 'Plant & flower moisture', sw: 'Unyevu wa mimea na maua' },
  vpd_kpa: { en: 'Air dryness around apiary', sw: 'Ukavu wa hewa karibu na mizinga' },
  varroa_rate: { en: 'Mites per 100 bees', sw: 'Wadudu wa Varroa kwa kila nyuki 100' },
  varroa_ile_pct: { en: 'Estimated Varroa mite level', sw: 'Kiwango cha wadudu wa Varroa' },
  snr_db: { en: 'Audio recording clarity', sw: 'Uwazi wa rekodi ya sauti' },
  hnr: { en: 'Bee buzz clarity', sw: 'Uwazi wa mvumo wa nyuki' },
  queen_piping: { en: 'Queen piping call detected', sw: 'Sauti ya malkia mpya imesikika' },
  brood_temp_c: { en: 'Brood-nest temperature', sw: 'Joto la kiota cha mabuu' },
  ferrari_swarm_drop_c: { en: 'Pre-swarm brood temperature dip', sw: 'Kushuka kwa joto kabla ya kugawanyika' },
  weight_drop: { en: 'Sudden hive weight drop', sw: 'Kupungua ghafla kwa uzito wa mzinga' },
  swarm_reproductive: { en: 'Colony preparing to swarm', sw: 'Nyuki wanajiandaa kugawanyika' },
  abscond_stress: { en: 'Colony stressed & may abandon hive', sw: 'Nyuki wana msongo na wanaweza kuhama' },
  escalating_alert: { en: 'Multi-day rising warning', sw: 'Onyo linaloongezeka kwa siku kadhaa' },
  sensors_connected: { en: 'Live hive sensors linked', sw: 'Sensa za moja kwa moja zimeunganishwa' },
  forage_dearth_risk: { en: 'Flower & nectar shortage risk', sw: 'Hatari ya uhaba wa maua na nekta' },
};

/**
 * Translates raw alert metric names or backend keys into friendly EN or SW labels.
 */
export function humanizeAlertMetric(metric: string, locale: 'en' | 'sw' = 'en'): string {
  const raw = (metric || '').trim();
  if (!raw) return '';

  const normalized = raw.toLowerCase().replace(/\s+/g, ' ');
  const exact = ALERT_METRIC_LABELS[normalized] || ALERT_METRIC_LABELS[normalized.replace(/[\s-]+/g, '_')];
  if (exact) {
    return exact[locale];
  }

  const translated = translateTechnicalToken(raw, locale);
  if (translated && translated.toLowerCase() !== raw.toLowerCase()) {
    return translated;
  }

  return sanitizeFarmerText(raw);
}

/**
 * Dual-Track Playbook Builder: Swarming (reproductive) vs Absconding (stress).
 * Enforces opposite biological treatments so beekeepers never worsen the problem.
 */
export function buildDualTrackPlaybook(
  track: 'swarm' | 'absconding',
  stage: string,
  probability: number,
  reasons: string[] = [],
  sensorsConnected?: boolean,
): ActionPlaybook {
  const hasSensors = sensorsConnected === true;
  const normStage = (stage || 'none').toLowerCase().trim();
  const prob = clampProb(probability);
  const pct = Math.round(prob * 100);
  const suffix = sensorContextSuffix(hasSensors);
  const cleanReasons = reasons.map((r) => sanitizeFarmerText(r)).filter(Boolean);

  if (track === 'swarm') {
    if (normStage === 'none') {
      return {
        id: 'dual-track-swarm-none',
        category: 'swarming',
        urgency: 'routine_clear',
        urgencyLabel: URGENCY_LABELS.routine_clear,
        headline: {
          en: 'No swarming buildup detected',
          sw: 'Hakuna dalili za nyuki kugawanyika',
        },
        whatBeesAreSignaling: {
          en: `The colony sounds calm and settled with no swarm buildup signals.${suffix.en}`,
          sw: `Kundi linasikika tulivu bila dalili za kujiandaa kugawanyika.${suffix.sw}`,
        },
        whyItMatters: {
          en: 'A calm brood nest keeps your full foraging workforce building honey stores and pollinating crops.',
          sw: 'Kiota tulivu huweka nyuki wote wakitengeneza asali na kuchavusha mazao.',
        },
        steps: {
          en: [
            'Keep your normal 14-day brood-box checks.',
            'Add a honey super once frames are about 70–80% full so bees never feel cramped.',
          ],
          sw: [
            'Endelea na ukaguzi wako wa kawaida kila siku 14.',
            'Ongeza kisanduku cha asali (super) fremu zikijaa takriban asilimia 70–80 ili nyuki wasibanwe.',
          ],
        },
        inspectionChecklist: {
          en: [
            'Confirm bees have open comb space for the queen to lay eggs',
            'Check that hive ventilation is clear',
          ],
          sw: [
            'Hakikisha malkia ana nafasi wazi ya kutaga mayai',
            'Kagua kuwa hewa inaingia vizuri mzingani',
          ],
        },
        doNotDo: {
          en: [
            'Do not destroy queen cells found on the middle face of a comb if you ever see them — those replace a failing queen.',
          ],
          sw: [
            'Usiharibu seli za malkia zilizoko katikati ya sega ukiziona — hizo hutumika kumbadilisha malkia anayezeeka.',
          ],
        },
        confidencePlain: makeConfidenceLocalized(Math.max(0.75, 1 - prob)),
        confidenceScore: Number((1 - prob).toFixed(2)),
        sensorsConnected: hasSensors,
        technicalDetails: [
          { label: 'Track', value: 'Reproductive Swarming' },
          { label: 'Stage', value: normStage },
          { label: 'Model score', value: `${pct}%` },
        ],
        sourceEngine: 'dual-track',
      };
    }

    const urgency: UrgencyTier =
      normStage === 'departed' || normStage === 'imminent'
        ? 'act_now_24h'
        : normStage === 'prepare'
          ? 'inspect_48h'
          : 'watch_week';

    const headlineByStage: Record<string, LocalizedText> = {
      departed: {
        en: 'A swarm may have just left — check nearby trees and the brood nest now',
        sw: 'Kundi linaweza kuwa limeondoka kugawanyika — kagua miti ya karibu na mzinga sasa',
      },
      imminent: {
        en: 'Strong colony preparing to swarm — give space or split within 24 hours',
        sw: 'Kundi lenye nguvu linajiandaa kugawanyika — ongeza nafasi au gawanya ndani ya saa 24',
      },
      prepare: {
        en: 'Early swarm buildup — add space and check bottom frame edges within 48 hours',
        sw: 'Maandalizi ya mapema ya kugawanyika — ongeza nafasi na kagua chini ya fremu ndani ya saa 48',
      },
      watch: {
        en: 'Strong colony getting crowded — watch for swarm cells this week',
        sw: 'Kundi linaanza kubanwa — fuatilia seli za malkia wiki hii',
      },
    };

    const signalExtraEn = cleanReasons.length > 0 ? ` Signals noticed: ${cleanReasons.join('; ')}.` : '';
    const signalExtraSw =
      cleanReasons.length > 0
        ? ` Dalili zilizoonekana: ${cleanReasons.join('; ')}.`
        : '';

    return {
      id: `dual-track-swarm-${normStage}`,
      category: 'swarming',
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      headline: headlineByStage[normStage] ?? headlineByStage.prepare,
      whatBeesAreSignaling: {
        en: `Your colony is strong and crowded, showing reproductive swarming behavior — bees are preparing to split into two colonies.${signalExtraEn}${suffix.en}`,
        sw: `Kundi lako lina nguvu na limebanwa, likionyesha dalili za kugawanyika kwa asili ili kutengeneza kundi jipya.${signalExtraSw}${suffix.sw}`,
      },
      whyItMatters: {
        en: 'If a prime swarm flies off uncaptured, you can lose half your adult workforce and most of this season’s honey harvest.',
        sw: 'Kundi likiondoka bila kukamatwa, unaweza kupoteza nusu ya nyuki wako na sehemu kubwa ya mavuno ya asali ya msimu huu.',
      },
      steps: {
        en:
          normStage === 'departed'
            ? [
                'Scan low tree branches, fence posts, and bushes within 50 meters of the apiary for a hanging bee cluster.',
                'If you find the cluster, gently shake it into a clean swarm box or nuc with 1 frame of open brood to hold them.',
                'Open the parent hive gently: leave 1–2 strong capped queen cells so a new queen emerges cleanly without triggering cast swarms.',
                'Check the parent hive again in 14–21 days for fresh eggs from the new mated queen.',
              ]
            : [
                'Open the brood box and inspect the bottom edges of brood frames for peanut-shaped swarm queen cells.',
                'Relieve crowding immediately: add a super or move 2–3 honey-bound outer frames out and replace them with empty drawn comb.',
                'If charged swarm cells (with white royal jelly/larvae) are present along the bottom edge, make an artificial split (move the old queen + 2–3 frames of brood and food into a new hive box).',
                'Set a lemongrass-baited swarm trap 30–100 m away as backup.',
              ],
        sw:
          normStage === 'departed'
            ? [
                'Tafuta kwenye matawi ya chini ya miti, fensi na vichaka ndani ya mita 50 karibu na mizinga kuona kundi la nyuki linaloning’inia.',
                'Ukipata kundi, litikise taratibu ndani ya kisanduku safi cha kukamata nyuki chenye fremu 1 ya mabuu ili wabaki.',
                'Fungua mzinga wa awali taratibu: acha seli 1–2 nzuri za malkia zilizofunikwa ili malkia mpya atoke salama.',
                'Kagua tena mzinga huo baada ya siku 14–21 kuona mayai mapya ya malkia mpya.',
              ]
            : [
                'Fungua kisanduku cha mabuu na kagua kingo za chini za fremu kuona seli za malkia zenye umbo la karanga.',
                'Punguza msongamano mara moja: ongeza kisanduku cha juu (super) au weka masega matupu yaliyochorwa katikati.',
                'Ukiona seli za malkia za kugawanyika zenye mabuu kwenye kingo za chini, gawanya kundi (hamisha malkia wa zamani na fremu 2–3 za mabuu na chakula kwenye mzinga mpya).',
                'Weka mzinga wa mtego wenye harufu ya mchaichai (lemongrass) umbali wa mita 30–100 kama akiba.',
              ],
      },
      inspectionChecklist: {
        en: [
          'Check bottom edges of brood frames for peanut-shaped swarm cells (with or without larvae)',
          'Verify whether the old queen or fresh single eggs are still present',
          'Check if brood comb is honey-bound (nectar packed where the queen should lay)',
          'Confirm a spare nuc/hive box or extra super is ready',
        ],
        sw: [
          'Kagua kingo za chini za fremu za mabuu kuona seli za malkia zenye umbo la karanga',
          'Thibitisha kama malkia wa zamani au mayai mapya bado yapo',
          'Angalia kama asali na nekta vimejaa sehemu ya kutagia mayai',
          'Hakikisha una kisanduku cha ziada tayari kwa kugawanya au kuongeza nafasi',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT feed sugar syrup during a reproductive swarm buildup — extra syrup clogs the brood nest and speeds up swarming.',
          'Do NOT destroy queen cells located on the middle face of the comb — those are supersedure/emergency cells replacing a failing queen.',
          'Do NOT leave the brood box cramped without extra comb space or a split.',
        ],
        sw: [
          'USIWAPE nyuki shira ya sukari wakati wa maandalizi ya kugawanyika — sukari huongeza msongamano na kuharakisha kugawanyika.',
          'USIHARIBU seli za malkia zilizoko katikati ya sega — hizo ni za kumbadilisha malkia dhaifu au aliyepotea.',
          'USIACHE mzinga ukiwa umebanwa bila kuongeza nafasi au kugawanya kundi.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: {
          en: 'Log swarm inspection',
          sw: 'Rekodi ukaguzi wa kugawanyika',
        },
        actionType: 'log_inspection',
      },
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Track', value: 'Reproductive Swarming' },
        { label: 'Stage', value: normStage },
        { label: 'Probability', value: `${pct}%` },
        ...reasons.slice(0, 3).map((r, i) => ({ label: `Signal ${i + 1}`, value: r })),
      ],
      sourceEngine: 'dual-track',
    };
  }

  // Track === 'absconding'
  if (normStage === 'none') {
    return {
      id: 'dual-track-absconding-none',
      category: 'absconding',
      urgency: 'routine_clear',
      urgencyLabel: URGENCY_LABELS.routine_clear,
      headline: {
        en: 'Low risk of colony abandoning the hive',
        sw: 'Hatari ndogo ya nyuki kuhama mzinga',
      },
      whatBeesAreSignaling: {
        en: `Food weight, hive warmth, and colony calm look steady with no stress-absconding signs.${suffix.en}`,
        sw: `Uzito wa chakula, joto la mzinga na utulivu wa nyuki viko sawa bila dalili za msongo wa kuhama.${suffix.sw}`,
      },
      whyItMatters: {
        en: 'Keeping colonies well-fed, shaded, and ant-free prevents sudden hive abandonment in dry seasons.',
        sw: 'Kuweka mizinga yenye chakula, kivuli na bila siafu huzuia nyuki kuhama ghafla wakati wa kiangazi.',
      },
      steps: {
        en: [
          'Keep clean water with floating sticks/stones within 20 m of the apiary.',
          'Check ant guards and hive shade during hot dry afternoons.',
        ],
        sw: [
          'Weka maji safi yenye vijiti au mawe ya kutua ndani ya mita 20 kutoka mizingani.',
          'Kagua vizuizi vya siafu na kivuli cha mzinga wakati wa jua kali.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check hive stand legs for ant trails or grease dry-out',
          'Confirm at least 2–3 frames of honey/pollen stores remain',
        ],
        sw: [
          'Kagua miguu ya stendi ya mzinga kuona kama kuna siafu au mafuta yamekauka',
          'Hakikisha bado kuna angalau fremu 2–3 za asali na chavua',
        ],
      },
      doNotDo: {
        en: [
          'Do not over-harvest honey before a dry spell — leave enough reserves for the colony.',
        ],
        sw: [
          'Usivune asali yote kabla ya kiangazi — waachie nyuki akiba ya kutosha.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(Math.max(0.75, 1 - prob)),
      confidenceScore: Number((1 - prob).toFixed(2)),
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Track', value: 'Stress Absconding' },
        { label: 'Stage', value: normStage },
        { label: 'Model score', value: `${pct}%` },
      ],
      sourceEngine: 'dual-track',
    };
  }

  const abscondUrgency: UrgencyTier =
    normStage === 'departed' || normStage === 'imminent'
      ? 'act_now_24h'
      : normStage === 'prepare'
        ? 'inspect_48h'
        : 'watch_week';

  const abscondHeadlines: Record<string, LocalizedText> = {
    departed: {
      en: 'Colony may have abandoned the hive — inspect and protect empty comb today',
      sw: 'Kundi linaweza kuwa limehama mzinga — kagua na linda masega leo',
    },
    imminent: {
      en: 'High absconding stress — feed, shade, and protect this hive within 24 hours',
      sw: 'Hatari kubwa ya nyuki kuhama — lisha, weka kivuli na linda mzinga ndani ya saa 24',
    },
    prepare: {
      en: 'Colony under stress — check food stores, shade, and pests within 48 hours',
      sw: 'Nyuki wana msongo — kagua chakula, kivuli na wadudu ndani ya saa 48',
    },
    watch: {
      en: 'Early dry-spell or hive stress — monitor food stores and ants this week',
      sw: 'Dalili za mapema za msongo au kiangazi — fuatilia chakula na siafu wiki hii',
    },
  };

  const absReasonEn = cleanReasons.length > 0 ? ` Stress clues: ${cleanReasons.join('; ')}.` : '';
  const absReasonSw = cleanReasons.length > 0 ? ` Dalili za msongo: ${cleanReasons.join('; ')}.` : '';

  return {
    id: `dual-track-absconding-${normStage}`,
    category: 'absconding',
    urgency: abscondUrgency,
    urgencyLabel: URGENCY_LABELS[abscondUrgency],
    headline: abscondHeadlines[normStage] ?? abscondHeadlines.prepare,
    whatBeesAreSignaling: {
      en: `Unlike swarming, these bees are stressed (from food shortage, heat, pests, or disturbance) and may abandon the entire hive together.${absReasonEn}${suffix.en}`,
      sw: `Tofauti na kugawanyika, nyuki hawa wana msongo (uhaba wa chakula, joto kali, wadudu au usumbufu) na wanaweza kuhama mzinga wote.${absReasonSw}${suffix.sw}`,
    },
    whyItMatters: {
      en: 'When a colony absconds, the hive becomes completely empty — leaving wax combs vulnerable to wax moths, hive beetles, and total loss of the colony.',
      sw: 'Nyuki wakihama mzinga hubaki tupu kabisa — masega huharibiwa na nondo wa nta na mende wa mzinga, na unapoteza kundi lote.',
    },
    steps: {
      en:
        normStage === 'departed'
          ? [
              'Open the hive to check whether adult bees and brood have left.',
              'Remove any empty combs immediately and store or render wax so wax moths and hive beetles do not multiply in your apiary.',
              'Identify the cause (safari ants, overheating, starvation, or honey badger/disturbance) and fix the stand before re-baiting.',
              'Check neighboring hives right away for the same stress factor.',
            ]
          : [
              'Check food stores gently: if less than 2 full frames of honey remain, feed warm 1:1 sugar syrup inside an internal feeder (in the evening to avoid robbing) plus pollen supplement.',
              'Check hive stand legs and ground for safari ants, termites, wax moth webbing, or small hive beetles — refresh grease/oil barriers immediately.',
              'Add overhead shade (thatch/iron sheet with airflow gap) and place clean water with landing floats within 20 m.',
              'Reduce the hive entrance to 1–2 bee spaces so a weakened colony can defend itself from robber bees.',
            ],
      sw:
        normStage === 'departed'
          ? [
              'Fungua mzinga uhakikishe kama nyuki wakubwa na mabuu wameondoka.',
              'Ondoa masega matupu mara moja uyahifadhi au uyayeyushe ili nondo wa nta na mende wasizalishane.',
              'Tambua chanzo (siafu, joto kali, njaa au usumbufu) na urekebishe stendi kabla ya kuweka chambo tena.',
              'Kagua mizinga ya jirani mara moja kuona kama ina tatizo lilelile.',
            ]
          : [
              'Kagua chakula taratibu: kama kuna chini ya fremu 2 za asali, wape shira ya sukari 1:1 ndani ya kilishio cha ndani (jioni ili kuzuia wizi wa asali) na kibadala cha chavua.',
              'Kagua miguu ya stendi na chini ya mzinga kuona siafu, mchwa, nondo wa nta au mende — weka grisi au mafuta mapya mara moja.',
              'Weka kivuli juu ya mzinga (makuti au bati lenye nafasi ya hewa) na weka maji safi yenye vijiti ndani ya mita 20.',
              'Punguza mlango wa mzinga ubaki nafasi ya nyuki 1–2 ili kundi liweze kujilinda dhidi ya nyuki wezi.',
            ],
    },
    inspectionChecklist: {
      en: [
        'Check honey & pollen reserves (aim for at least 2–3 frames during dry spells)',
        'Inspect stand legs, bottom board, and lid for safari ants, wax moths, or hive beetles',
        'Feel top cover temperature in midday sun — add shade if hot to the touch',
        'Confirm clean drinking water is available nearby',
      ],
      sw: [
        'Kagua akiba ya asali na chavua (angalau fremu 2–3 wakati wa kiangazi)',
        'Kagua miguu ya stendi, chini ya mzinga na kifuniko kuona siafu, nondo wa nta au mende',
        'Gusa kifuniko cha mzinga mchana — ongeza kivuli kikishika joto kali',
        'Hakikisha maji safi ya kunywa yapo karibu',
      ],
    },
    doNotDo: {
      en: [
        'Do NOT split this colony or add empty supers — an absconding colony is stressed, not crowded, and extra empty space worsens heat loss and pest attacks.',
        'Do NOT harvest any honey from this hive until food stores recover.',
        'Do NOT spray chemical pesticides near the apiary or while bees are flying.',
      ],
      sw: [
        'USIGAWANYE kundi hili wala kuongeza kisanduku kitupu (super) — nyuki hawa wana msongo, si msongamano, na nafasi tupu huongeza baridi na wadudu.',
        'USIVUNE asali yoyote kutoka mzinga huu hadi chakula kirudi kwa wingi.',
        'USINYUNYIZIE dawa za kuua wadudu karibu na mizinga au nyuki wanaporuka.',
      ],
    },
    confidencePlain: makeConfidenceLocalized(prob),
    confidenceScore: prob,
    primaryCta: {
      label: {
        en: 'Log feeding & protection',
        sw: 'Rekodi kulisha na ulinzi',
      },
      actionType: 'log_inspection',
    },
    sensorsConnected: hasSensors,
    technicalDetails: [
      { label: 'Track', value: 'Stress Absconding' },
      { label: 'Stage', value: normStage },
      { label: 'Probability', value: `${pct}%` },
      ...reasons.slice(0, 3).map((r, i) => ({ label: `Signal ${i + 1}`, value: r })),
    ],
    sourceEngine: 'dual-track',
  };
}

/**
 * Hive-Air Disease Playbook Builder (Chalkbrood & Nosema).
 * Keeps statistical tokens out of farmer copy while preserving technical detail for Pro View.
 */
export function buildHiveAirPlaybook(
  disease: 'chalkbrood' | 'nosema',
  risk: number,
  trajectory: string,
  sensorsConnected?: boolean,
): ActionPlaybook {
  const hasSensors = sensorsConnected === true;
  const prob = clampProb(risk);
  const pct = Math.round(prob * 100);
  const traj = (trajectory || 'HEALTHY_BASELINE').toUpperCase().trim();
  const suffix = sensorContextSuffix(hasSensors);

  if (disease === 'chalkbrood') {
    if (traj === 'CONFIRMED_RECOVERY' || traj === 'RECOVERING') {
      return {
        id: `hive-air-chalkbrood-${traj.toLowerCase()}`,
        category: 'brood_disease',
        urgency: traj === 'CONFIRMED_RECOVERY' ? 'routine_clear' : 'watch_week',
        urgencyLabel:
          traj === 'CONFIRMED_RECOVERY'
            ? URGENCY_LABELS.routine_clear
            : URGENCY_LABELS.watch_week,
        headline: {
          en:
            traj === 'CONFIRMED_RECOVERY'
              ? 'Chalkbrood risk has cleared — brood warmth is steady again'
              : 'Hive is recovering from damp chilled brood — keep watching this week',
          sw:
            traj === 'CONFIRMED_RECOVERY'
              ? 'Hatari ya kuvu ya mabuu (Chalkbrood) imepungua — joto la kiota limetengemaa'
              : 'Mzinga unapona kutokana na baridi na unyevu — endelea kufuatilia wiki hii',
        },
        whatBeesAreSignaling: {
          en: `Brood-nest warmth and hive air dryness have improved steadily over recent days.${suffix.en}`,
          sw: `Joto la kiota cha mabuu na ukavu wa hewa mzingani vimeimarika kwa siku kadhaa mfululizo.${suffix.sw}`,
        },
        whyItMatters: {
          en: 'Warm, dry brood combs naturally stop Chalkbrood fungus from spreading without needing harsh interventions.',
          sw: 'Masega yenye joto na makavu huzuia kuvu ya Chalkbrood kusambaa bila dawa kali.',
        },
        steps: {
          en: [
            'Keep the hive dry, slightly tilted forward so rainwater drains out, and well ventilated.',
            'Sweep any remaining white chalky mummies off the bottom board during your next routine check.',
          ],
          sw: [
            'Weka mzinga ukiwa mkavu, umeinamia kidogo mbele ili maji ya mvua yatoke, na uwe na hewa nzuri.',
            'Safisha mabuu makavu meupe yoyote yaliyobaki chini ya mzinga kwenye ukaguzi ujao.',
          ],
        },
        inspectionChecklist: {
          en: [
            'Confirm bottom board is free of white or dark-grey chalky mummies',
            'Verify brood nest feels warm and dry with no roof leaks',
          ],
          sw: [
            'Hakikisha chini ya mzinga hakuna mabuu makavu meupe au ya kijivu',
            'Thibitisha paa la mzinga halivuji na ndani ni pakavu',
          ],
        },
        doNotDo: {
          en: [
            'Do not add unnecessary chemical treatments while the colony is already recovering cleanly.',
            'Do not open the brood box during cold rain or chilly winds.',
          ],
          sw: [
            'Usiweke dawa zisizo za lazima wakati kundi tayari linapona vizuri.',
            'Usifungue kisanduku cha mabuu wakati wa mvua au upepo baridi.',
          ],
        },
        confidencePlain: makeConfidenceLocalized(Math.max(0.7, 1 - prob)),
        confidenceScore: prob,
        sensorsConnected: hasSensors,
        technicalDetails: [
          { label: 'Condition', value: 'Chalkbrood (Ascosphaera apis)' },
          { label: 'Trajectory', value: traj },
          { label: 'Risk score', value: `${pct}%` },
        ],
        sourceEngine: 'hive-air',
      };
    }

    if (traj === 'ESCALATING_ALERT' || traj === 'WATCH_EARLY_EXPOSURE' || prob >= 0.48) {
      const urgency: UrgencyTier =
        traj === 'ESCALATING_ALERT' || prob >= 0.72 ? 'act_now_24h' : 'inspect_48h';
      return {
        id: `hive-air-chalkbrood-${urgency}`,
        category: 'brood_disease',
        urgency,
        urgencyLabel: URGENCY_LABELS[urgency],
        headline: {
          en: 'Damp chilled brood warning — inspect for Chalkbrood mummies',
          sw: 'Onyo la baridi na unyevu kwenye mabuu — kagua dalili za Chalkbrood',
        },
        whatBeesAreSignaling: {
          en: `In-hive air has been unusually cool and damp over multiple checks, which creates the exact conditions where Chalkbrood fungus grows before mummies appear at the entrance.${suffix.en}`,
          sw: `Hewa ya ndani ya mzinga imekuwa na baridi na unyevu mwingi kwa siku kadhaa, hali inayochochea kuvu ya Chalkbrood kuota kabla hata mabuu makavu kuonekana mlangoni.${suffix.sw}`,
        },
        whyItMatters: {
          en: 'Chilled, damp brood weakens emerging worker numbers and slows down colony growth and pollination strength.',
          sw: 'Mabuu yaliyoshika baridi na unyevu hupunguza idadi ya nyuki wapya na kudhoofisha ukuaji wa kundi.',
        },
        steps: {
          en: [
            'Check the hive entrance and bottom board for hard, white or grey-black chalky larval mummies.',
            'Remove excess empty supers or frames so the bees can keep the brood nest warm and tight.',
            'Check the hive roof for rainwater leaks, clear tall wet grass around the stand, and tilt the hive slightly forward so moisture drains out.',
            'Improve morning sunlight and gentle top ventilation; if Chalkbrood persists across checks, plan to requeen with hygienic local stock.',
          ],
          sw: [
            'Kagua mlango wa mzinga na ubao wa chini kuona mabuu magumu meupe au ya kijivu yanayofanana na chaki.',
            'Ondoa visanduku vitupu vya ziada ili nyuki waweze kudumisha joto la kiota cha mabuu.',
            'Kagua paa la mzinga kama linavuja, fyeka nyasi ndefu zenye unyevu karibu na stendi, na inamisha mzinga kidogo mbele ili maji yatoke.',
            'Boresha mwanga wa jua la asubuhi na mzunguko mzuri wa hewa; tatizo likiendelea, panga kubadilisha malkia kwa ukoo safi unaojisafisha.',
          ],
        },
        inspectionChecklist: {
          en: [
            'Look at the entrance and bottom board for chalky white or dark mummies',
            'Inspect outer brood frames for sunken, perforated, or moldy cells',
            'Check hive roof and walls for condensation or rainwater leaks',
            'Confirm the hive gets morning sun and stands clear of damp grass',
          ],
          sw: [
            'Angalia mlangoni na chini ya mzinga kuona mabuu makavu meupe au meusi',
            'Kagua fremu za pembeni za mabuu kuona seli zilizobonyea au zenye ukungu',
            'Kagua paa na kuta za mzinga kuona uvujaji wa maji au unyevu',
            'Hakikisha mzinga unapata jua la asubuhi na haujazingirwa na nyasi zenye unyevu',
          ],
        },
        doNotDo: {
          en: [
            'Do NOT chill the brood further by opening the hive in cold, windy, or rainy weather.',
            'Do NOT leave extra empty supers on a struggling colony — bees cannot heat empty boxes.',
            'Do NOT swap heavily infected mummified combs into healthy hives.',
          ],
          sw: [
            'USIFUNGUE mzinga wakati wa mvua au upepo baridi — utaongeza baridi kwenye mabuu.',
            'USIACHE visanduku vitupu juu ya kundi dhaifu — nyuki hawawezi kupasha moto nafasi tupu.',
            'USIHAMISHE masega yenye mabuu makavu ya kuvu kwenda kwenye mizinga yenye afya.',
          ],
        },
        confidencePlain: makeConfidenceLocalized(prob),
        confidenceScore: prob,
        primaryCta: {
          label: { en: 'Log brood inspection', sw: 'Rekodi ukaguzi wa mabuu' },
          actionType: 'log_inspection',
        },
        sensorsConnected: hasSensors,
        technicalDetails: [
          { label: 'Condition', value: 'Chalkbrood (Ascosphaera apis)' },
          { label: 'Trajectory', value: traj },
          { label: 'Risk score', value: `${pct}%` },
        ],
        sourceEngine: 'hive-air',
      };
    }

    return {
      id: 'hive-air-chalkbrood-clear',
      category: 'brood_disease',
      urgency: 'routine_clear',
      urgencyLabel: URGENCY_LABELS.routine_clear,
      headline: {
        en: 'Brood warmth and hive dryness look healthy',
        sw: 'Joto la kiota na ukavu wa mzinga viko salama',
      },
      whatBeesAreSignaling: {
        en: `Brood temperature and moisture are staying inside the healthy range with low Chalkbrood risk.${suffix.en}`,
        sw: `Joto la mabuu na unyevunyevu viko katika kiwango salama bila dalili za Chalkbrood.${suffix.sw}`,
      },
      whyItMatters: {
        en: 'Steady brood warmth protects developing larvae from fungal infections.',
        sw: 'Joto thabiti la kiota hulinda mabuu dhidi ya maambukizi ya kuvu.',
      },
      steps: {
        en: ['Continue normal inspections and keep hive roofs weather-tight.'],
        sw: ['Endelea na ukaguzi wa kawaida na hakikisha paa la mzinga halivuji.'],
      },
      inspectionChecklist: {
        en: ['Verify roof stays dry after heavy rain'],
        sw: ['Hakikisha paa linabaki kavu baada ya mvua kubwa'],
      },
      doNotDo: {
        en: ['No treatment needed — avoid disturbing the brood nest unnecessarily.'],
        sw: ['Hakuna dawa inayohitajika — epuka kusumbua kiota cha mabuu bila sababu.'],
      },
      confidencePlain: makeConfidenceLocalized(Math.max(0.78, 1 - prob)),
      confidenceScore: prob,
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Condition', value: 'Chalkbrood (Ascosphaera apis)' },
        { label: 'Trajectory', value: traj },
        { label: 'Risk score', value: `${pct}%` },
      ],
      sourceEngine: 'hive-air',
    };
  }

  // Disease === 'nosema'
  if (traj === 'CONFIRMED_RECOVERY' || traj === 'RECOVERING') {
    return {
      id: `hive-air-nosema-${traj.toLowerCase()}`,
      category: 'gut_disease',
      urgency: traj === 'CONFIRMED_RECOVERY' ? 'routine_clear' : 'watch_week',
      urgencyLabel:
        traj === 'CONFIRMED_RECOVERY'
          ? URGENCY_LABELS.routine_clear
          : URGENCY_LABELS.watch_week,
      headline: {
        en:
          traj === 'CONFIRMED_RECOVERY'
            ? 'Gut-stress (Nosema) signal has faded — colony is recovering'
            : 'Hive air is improving after Nosema warning — keep watching this week',
        sw:
          traj === 'CONFIRMED_RECOVERY'
            ? 'Dalili ya ugonjwa wa tumbo (Nosema) imepungua — kundi linapona'
            : 'Hewa ya mzinga inaimarika baada ya onyo la Nosema — endelea kufuatilia',
      },
      whatBeesAreSignaling: {
        en: `The unusual hive-air odor linked to adult bee gut stress has eased over recent days.${suffix.en}`,
        sw: `Harufu isiyo ya kawaida mzingani inayohusiana na msongo wa tumbo la nyuki imepungua kwa siku kadhaa.${suffix.sw}`,
      },
      whyItMatters: {
        en: 'Confirming recovery avoids wasting money on extra treatments and reduces stress on the colony.',
        sw: 'Kuthibitisha kupona kunazuia matumizi yasiyo ya lazima ya dawa na kupunguza msongo kwa nyuki.',
      },
      steps: {
        en: [
          'Keep clean water and good pollen/nectar nutrition available.',
          'Observe entrance flight activity — strong steady foraging confirms recovery.',
        ],
        sw: [
          'Endelea kuweka maji safi na chakula bora cha chavua/nekta.',
          'Angalia mwendo wa nyuki mlangoni — kuruka kwa nguvu kunathibitisha kupona.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Confirm no fresh brown streaks (dysentery) on hive front or top bars',
          'Check that crawling bees in front of the hive have stopped',
        ],
        sw: [
          'Hakikisha hakuna madoa mapya ya kahawia (kuharisha) mbele ya mzinga',
          'Thibitisha kuwa nyuki wanaotambaa chini mbele ya mzinga wameisha',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT apply further medications once the hive is already recovering cleanly.',
        ],
        sw: [
          'USIENDELEE kutoa dawa zaidi wakati mzinga tayari unapona vizuri.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(Math.max(0.7, 1 - prob)),
      confidenceScore: prob,
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Condition', value: 'Nosemosis (Vairimorpha / Nosema spp.)' },
        { label: 'Trajectory', value: traj },
        { label: 'Risk score', value: `${pct}%` },
      ],
      sourceEngine: 'hive-air',
    };
  }

  if (traj === 'ESCALATING_ALERT' || traj === 'WATCH_EARLY_EXPOSURE' || prob >= 0.45) {
    const urgency: UrgencyTier =
      traj === 'ESCALATING_ALERT' || prob >= 0.68 ? 'act_now_24h' : 'inspect_48h';
    return {
      id: `hive-air-nosema-${urgency}`,
      category: 'gut_disease',
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      headline: {
        en: 'Adult bee gut-stress (Nosema) warning — inspect entrance and support nutrition',
        sw: 'Onyo la ugonjwa wa tumbo la nyuki (Nosema) — kagua mlango na boresha lishe',
      },
      whatBeesAreSignaling: {
        en: `Hive air odors have shifted above this colony's normal range, an early clue linked to adult bee gut stress (Nosema).${suffix.en}`,
        sw: `Harufu ya hewa ndani ya mzinga imebadilika zaidi ya kawaida, ishara ya mapema inayohusiana na ugonjwa wa tumbo la nyuki (Nosema).${suffix.sw}`,
      },
      whyItMatters: {
        en: 'Nosema shortens the lifespan of adult worker bees and can silently shrink a colony before honey flow or pollination.',
        sw: 'Nosema hupunguza maisha ya nyuki wafanyakazi na kudhoofisha kundi kimyakimya kabla ya msimu wa asali au uchavushaji.',
      },
      steps: {
        en: [
          'Check the hive front, landing board, and top bars for brown/yellow fecal streaks or crawling bees unable to fly.',
          'If available through a bee health officer or lab, collect 30–60 older foraging bees at the entrance for spore confirmation.',
          'Support colony nutrition with fresh clean 1:1 sugar syrup (never fermented) and quality pollen or protein patties, plus clean running/refreshed water.',
          'Replace very old, dark, soiled combs gradually during warm weather.',
        ],
        sw: [
          'Kagua mbele ya mzinga, ubao wa kutua na juu ya fremu kuona madoa ya kahawia/njano ya kuharisha au nyuki wanaotambaa chini bila kuweza kuruka.',
          'Kama kuna afisa wa afya ya nyuki au maabara, kusanya nyuki wazee 30–60 wa mlangoni kwa uthibitisho wa darubini.',
          'Saidia lishe ya kundi kwa shira safi mpya ya sukari 1:1 (isiyochacha) na chavua/protini pamoja na maji safi ya kubadilishwa mara kwa mara.',
          'Badilisha taratibu masega ya zamani sana yenye uchafu wakati wa hali ya hewa ya joto.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check landing board and grass in front for crawling bees with swollen abdomens',
          'Look for yellow-brown dysentery spots on entrance or top bars',
          'Check that water source is fresh and not stagnant or contaminated',
          'Verify food stores are clean and not fermented',
        ],
        sw: [
          'Angalia mbele ya mzinga na kwenye nyasi kuona nyuki wanaotambaa chini',
          'Tafuta madoa ya njano-kahawia mlangoni au juu ya fremu',
          'Hakikisha maji ya nyuki ni safi na hayajasimama muda mrefu',
          'Thibitisha chakula mzingani hakijachacha',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT give antibiotics or harsh chemicals blindly without confirming Nosema — misuse contaminates honey and harms gut microbes.',
          'Do NOT feed old, fermented, or burnt sugar syrup.',
          'Do NOT share soiled combs or feeders between infected and healthy hives.',
        ],
        sw: [
          'USITOE antibiotiki au dawa kali bila kuthibitisha Nosema — matumizi mabaya huchafua asali na kudhuru nyuki.',
          'USIWAPE shira ya sukari iliyochacha au iliyoungua.',
          'USIHAMISHE masega machafu au vilishio kutoka mzinga wenye dalili kwenda mizinga mingine.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log gut-health check', sw: 'Rekodi ukaguzi wa afya' },
        actionType: 'log_inspection',
      },
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Condition', value: 'Nosemosis (Vairimorpha / Nosema spp.)' },
        { label: 'Trajectory', value: traj },
        { label: 'Risk score', value: `${pct}%` },
      ],
      sourceEngine: 'hive-air',
    };
  }

  return {
    id: 'hive-air-nosema-clear',
    category: 'gut_disease',
    urgency: 'routine_clear',
    urgencyLabel: URGENCY_LABELS.routine_clear,
    headline: {
      en: 'Hive air chemistry looks clean and normal',
      sw: 'Hewa ya mzinga ni safi na ya kawaida',
    },
    whatBeesAreSignaling: {
      en: `Hive air stays within healthy norms with no gut-stress (Nosema) warning.${suffix.en}`,
      sw: `Hewa ya mzinga iko katika kiwango cha kawaida bila dalili ya Nosema.${suffix.sw}`,
    },
    whyItMatters: {
      en: 'Clean hive air and fresh water keep adult worker bees strong for pollination and honey production.',
      sw: 'Hewa safi na maji safi huweka nyuki wafanyakazi wakiwa imara.',
    },
    steps: {
      en: ['Keep water sources clean and continue regular 14-day inspections.'],
      sw: ['Weka maji safi na endelea na ukaguzi wa kawaida kila siku 14.'],
    },
    inspectionChecklist: {
      en: ['Confirm clean water is refreshed weekly'],
      sw: ['Hakikisha maji ya nyuki yanabadilishwa kila wiki'],
    },
    doNotDo: {
      en: ['No treatment needed — keep combs clean and dry.'],
      sw: ['Hakuna dawa inayohitajika — tunza usafi wa mzinga.'],
    },
    confidencePlain: makeConfidenceLocalized(Math.max(0.78, 1 - prob)),
    confidenceScore: prob,
    sensorsConnected: hasSensors,
    technicalDetails: [
      { label: 'Condition', value: 'Nosemosis (Vairimorpha / Nosema spp.)' },
      { label: 'Trajectory', value: traj },
      { label: 'Risk score', value: `${pct}%` },
    ],
    sourceEngine: 'hive-air',
  };
}

function buildDominantRiskPlaybook(
  risk: MultimodalFusionResult['dominantRisks'][number],
  sensorsConnected: boolean,
): ActionPlaybook | null {
  const cond = risk.condition.toLowerCase();
  const prob = clampProb(risk.score);
  const pct = Math.round(prob * 100);
  const urgency: UrgencyTier =
    risk.severity === 'Critical'
      ? 'act_now_24h'
      : risk.severity === 'High'
        ? 'inspect_48h'
        : 'watch_week';

  if (cond.includes('varroa')) {
    return {
      id: 'fusion-varroa-action',
      category: 'varroa',
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      headline: {
        en: 'Varroa mites spotted — confirm mite level with a 300-bee wash',
        sw: 'Wadudu wa Varroa wameonekana — pima kiwango kwa kipimo cha nyuki 300',
      },
      whatBeesAreSignaling: {
        en: 'Photos or hive checks spotted parasitic Varroa mites on adult bees, which can multiply rapidly inside capped brood.',
        sw: 'Picha au ukaguzi umeona wadudu wa Varroa juu ya nyuki, ambao huongezeka haraka ndani ya seli za mabuu.',
      },
      whyItMatters: {
        en: 'Above 2–3 mites per 100 bees, Varroa spreads deformed wing virus and can collapse a colony within months.',
        sw: 'Zaidi ya wadudu 2–3 kwa nyuki 100, Varroa husambaza virusi vya mabawa yaliyoharibika na kuangusha kundi.',
      },
      steps: {
        en: [
          'Run a 300-bee alcohol or powdered-sugar/soap wash from a brood frame (without the queen!) to measure the true mite percentage.',
          'Check adult bees for shriveled or deformed wings and brood caps for pinholes.',
          'If wash count is 2–3% or higher, apply an approved organic or registered Varroa treatment suited to your local daytime temperature.',
          'Re-test with another wash 14 days after treatment to verify mites dropped below 1%.',
        ],
        sw: [
          'Fanya kipimo cha kuosha nyuki 300 (kwa pombe au sabuni nyepesi) kutoka fremu ya mabuu — hakikisha malkia hayumo — ili kupata asilimia halisi ya wadudu.',
          'Angalia nyuki kama wana mabawa yaliyokunjamana au kuharibika.',
          'Kama kiwango ni asilimia 2–3 au zaidi, tumia tiba iliyoidhinishwa ya Varroa inayofaa joto la eneo lako.',
          'Pima tena baada ya siku 14 kuthibitisha wadudu wameshuka chini ya asilimia 1.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Confirm the queen is safe on another frame before sampling 300 nurse bees',
          'Check adult bees for deformed wings or reddish-brown mites on their backs',
          'Check daytime outdoor temperature before choosing formic/thymol/oxalic treatment',
          'Confirm whether honey supers for harvest are currently on the hive',
        ],
        sw: [
          'Hakikisha malkia yuko salama kwenye fremu nyingine kabla ya kuchukua nyuki 300',
          'Angalia nyuki kama wana mabawa yaliyoharibika au wadudu wa kahawia mgongoni',
          'Angalia joto la mchana kabla ya kuchagua aina ya tiba',
          'Hakikisha kama visanduku vya asali ya kuvuna viko juu ya mzinga',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT apply chemical miticides while harvest honey supers are on the hive unless the product label explicitly allows it.',
          'Do NOT scoop the queen into a wash jar — inspect the frame for her first.',
          'Do NOT rely on a single bee photo alone without doing a 300-bee wash or sticky-board count.',
        ],
        sw: [
          'USITUMIE dawa za kemikali za Varroa wakati visanduku vya asali ya kuvuna viko juu ya mzinga isipokuwa lebo imeruhusu wazi.',
          'USIMWEKE malkia kwenye kopo la kipimo — mkague kwanza kwenye fremu.',
          'USIAMUE tiba kwa picha moja tu bila kuthibitisha kwa kipimo cha nyuki 300.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Open Varroa wash calculator', sw: 'Fungua kikokotoo cha Varroa' },
        actionType: 'open_varroa',
      },
      sensorsConnected,
      technicalDetails: [
        { label: 'Detected risk', value: risk.condition },
        { label: 'Calibrated score', value: `${pct}%` },
        { label: 'Sources', value: risk.sources.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    };
  }

  if (cond.includes('queenless')) {
    return {
      id: 'fusion-queenless-check',
      category: 'queen_health',
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      headline: {
        en: 'Possible missing or failing queen — check brood frames for fresh eggs',
        sw: 'Huenda malkia hayupo au amedhoofika — kagua fremu kuona mayai mapya',
      },
      whatBeesAreSignaling: {
        en: 'Hive sound or brood-warmth patterns suggest the colony may be queenless or going through a brood break.',
        sw: 'Sauti ya mzinga au mabadiliko ya joto la kiota vinaonyesha huenda malkia hayupo au ameacha kutaga.',
      },
      whyItMatters: {
        en: 'A colony without a laying queen cannot replace aging workers and can develop laying workers within 2–3 weeks.',
        sw: 'Kundi lisilo na malkia anayetaga haliwezi kuongeza nyuki wapya na linaweza kupata wafanyakazi wanaotaga mayai ya madume ndani ya wiki 2–3.',
      },
      steps: {
        en: [
          'Inspect 3–4 central brood frames in bright daylight for tiny single rice-shaped eggs standing upright at the bottom of cells.',
          'Look on the middle face of brood combs for emergency or supersedure queen cells — if present, the bees are already raising a replacement queen.',
          'If no eggs and no queen cells exist, add a test frame of fresh eggs/young larvae from a strong healthy hive to confirm before buying or introducing a queen.',
          'If confirmed queenless, introduce a mated queen in a candy-plugged cage or unite with a queenright nuc using the newspaper method.',
        ],
        sw: [
          'Kagua fremu 3–4 za katikati kwenye mwanga mzuri kuona mayai madogo meupe yaliyosimama moja moja chini ya seli.',
          'Angalia katikati ya masega ya mabuu kuona seli za dharura za malkia — zikiwepo, nyuki tayari wanalea malkia mpya.',
          'Kama hakuna mayai wala seli za malkia, weka fremu ya majaribio yenye mayai mapya kutoka mzinga imara kabla ya kununua malkia.',
          'Ikithibitika hakuna malkia, ingiza malkia mpya kwenye kizimba chake au unganisha na kundi dogo lenye malkia.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check 3–4 middle brood frames for single upright eggs (proves queen laid within 3 days)',
          'Check whether multiple eggs are stuck on cell walls (sign of laying workers)',
          'Look on the face of the comb for emergency queen cells',
          'Note colony temperament (queenless bees often roar loudly when opened)',
        ],
        sw: [
          'Kagua fremu 3–4 za katikati kuona yai moja chini ya seli (uthibitisho malkia alitaga siku 3 zilizopita)',
          'Angalia kama kuna mayai mengi yaliyoshikamana kwenye kuta za seli',
          'Angalia katikati ya sega kuona seli za dharura za malkia',
          'Sikiliza tabia ya nyuki (kundi lisilo na malkia hupiga kelele kubwa likifunguliwa)',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT buy or drop in a new queen based on one sound clip or photo alone — a virgin queen may be mating and will kill the introduced queen.',
          'Do NOT destroy queen cells found on the middle face of the comb.',
        ],
        sw: [
          'USINUNUE wala kuingiza malkia mpya kwa kutegemea rekodi moja ya sauti au picha moja tu — malkia mchanga anaweza kuwepo na kumuua malkia mpya.',
          'USIHARIBU seli za malkia zilizoko katikati ya sega.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log queen check', sw: 'Rekodi ukaguzi wa malkia' },
        actionType: 'log_inspection',
      },
      sensorsConnected,
      technicalDetails: [
        { label: 'Detected risk', value: risk.condition },
        { label: 'Calibrated score', value: `${pct}%` },
        { label: 'Sources', value: risk.sources.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    };
  }

  if (cond.includes('robbing')) {
    return {
      id: 'fusion-robbing-defense',
      category: 'robbing_pest',
      urgency: 'act_now_24h',
      urgencyLabel: URGENCY_LABELS.act_now_24h,
      headline: {
        en: 'Possible hive robbing — shrink the entrance right away',
        sw: 'Huenda nyuki wezi wanashambulia mzinga — punguza mlango mara moja',
      },
      whatBeesAreSignaling: {
        en: 'High agitation and entrance fighting signals indicate outside robber bees may be raiding this hive’s honey stores.',
        sw: 'Msisimko mkubwa na mapigano mlangoni vinaonyesha huenda nyuki wezi kutoka nje wanavamia asali ya mzinga huu.',
      },
      whyItMatters: {
        en: 'Active robbing can wipe out a weaker colony in a single afternoon and spread diseases across your apiary.',
        sw: 'Wizi wa asali unaweza kuangamiza kundi dhaifu ndani ya mchana mmoja na kusambaza magonjwa kwenye mizinga mingine.',
      },
      steps: {
        en: [
          'Shrink the hive entrance immediately to a single bee-width opening (or fit a robbing screen / damp grass bundle over the entrance).',
          'Seal any cracks, warped lids, or upper entrances where robbers sneak in.',
          'Drape a damp cloth or wet grass loosely over the entrance for the rest of the afternoon to break the robbing frenzy.',
          'Clean up any spilled honey, wax scraps, or open feeders anywhere in the apiary.',
        ],
        sw: [
          'Punguza mlango wa mzinga mara moja ubaki upana wa nyuki mmoja tu (au weka wavu wa kuzuia wezi).',
          'Ziba nyufa zote, vifuniko vilivyopinda, au matundu ya juu ambapo wezi wanaingia.',
          'Funika mlango kwa kitambaa chenye unyevu au nyasi mbichi kwa muda wa alasiri ili kuvunja fujo la wezi.',
          'Safisha asali yoyote iliyomwagika, mabaki ya nta au vilishio vya nje.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Watch entrance for fighting pairs of bees tumbling off the landing board',
          'Look for bees trying to enter through roof cracks and box seams',
          'Check for chewed white wax crumbs on the landing board',
        ],
        sw: [
          'Angalia mlangoni kama nyuki wanapigana na kuanguka chini',
          'Angalia kama nyuki wanajaribu kuingia kupitia nyufa za kifuniko',
          'Angalia kama kuna chembechembe za nta zilizotafunwa mlangoni',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT open the hive wide during active robbing — the honey smell attracts hundreds more robbers.',
          'Do NOT leave open sugar syrup or wet honey frames outside.',
        ],
        sw: [
          'USIFUNGUE mzinga wazi wakati wizi unaendelea — harufu ya asali huvuta wezi wengi zaidi.',
          'USIACHE shira ya sukari au fremu zenye asali nje wazi.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log robbing response', sw: 'Rekodi hatua ya ulinzi' },
        actionType: 'log_inspection',
      },
      sensorsConnected,
      technicalDetails: [
        { label: 'Detected risk', value: risk.condition },
        { label: 'Calibrated score', value: `${pct}%` },
        { label: 'Sources', value: risk.sources.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    };
  }

  if (cond.includes('ant')) {
    return {
      id: 'fusion-ant-pest',
      category: 'robbing_pest',
      urgency: 'act_now_24h',
      urgencyLabel: URGENCY_LABELS.act_now_24h,
      headline: {
        en: 'Ant pest pressure detected — protect hive stands today',
        sw: 'Siafu au sisimizi wameonekana — linda stendi ya mzinga leo',
      },
      whatBeesAreSignaling: {
        en: 'Ant activity near or inside the hive is stressing the colony and stealing brood or honey.',
        sw: 'Siafu au sisimizi karibu au ndani ya mzinga wanawasumbua nyuki na kuiba mabuu au asali.',
      },
      whyItMatters: {
        en: 'Unchecked safari ant raids are one of the fastest causes of overnight colony absconding in East Africa.',
        sw: 'Uvamizi wa siafu ni mojawapo ya sababu kuu zinazofanya nyuki kuhama mzinga usiku mmoja Afrika Mashariki.',
      },
      steps: {
        en: [
          'Clear all grass, weeds, and branches touching the hive body or stand legs.',
          'Apply fresh grease, used oil cups, or wood ash barriers around every hive stand leg.',
          'Brush ants off the outer lid and bottom board without spraying chemicals near bees.',
        ],
        sw: [
          'Fyeka nyasi zote, magugu na matawi yanayogusa mzinga au miguu ya stendi.',
          'Paka grisi mpya, vikombe vya mafuta au majivu kuzunguka kila mguu wa stendi ya mzinga.',
          'Futa siafu kwenye kifuniko na chini ya mzinga bila kutumia dawa za kemikali.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check every stand leg and ground beneath the hive for ant trails',
          'Trim tall grass or tree branches forming bridges to the hive',
        ],
        sw: [
          'Kagua kila mguu wa stendi na ardhi chini ya mzinga kuona njia za siafu',
          'Kata nyasi ndefu au matawi yanayotengeneza daraja hadi mzingani',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT spray chemical insecticides on or near the hive — they kill your honeybees too.',
        ],
        sw: [
          'USINYUNYIZIE dawa za kuua wadudu kwenye mzinga au karibu nao — zitaua nyuki wako pia.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log pest protection', sw: 'Rekodi ulinzi wa wadudu' },
        actionType: 'log_inspection',
      },
      sensorsConnected,
      technicalDetails: [
        { label: 'Detected risk', value: risk.condition },
        { label: 'Calibrated score', value: `${pct}%` },
        { label: 'Sources', value: risk.sources.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    };
  }

  if (cond.includes('heat') || cond.includes('thermal')) {
    return {
      id: 'fusion-heat-stress',
      category: 'heat_stress',
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      headline: {
        en: 'Hive overheating or stressed — add shade and water right away',
        sw: 'Mzinga una joto kali au msongo — ongeza kivuli na maji mara moja',
      },
      whatBeesAreSignaling: {
        en: 'Bees are struggling to cool the brood nest (bearding outside, loud fanning, or high interior temperature).',
        sw: 'Nyuki wanapata shida kupoza kiota cha mabuu (wanakusanyika nje, wanapepeta sana au joto la ndani liko juu).',
      },
      whyItMatters: {
        en: 'Sustained brood heat above 37.5°C can melt wax comb, kill developing brood, and force the colony to abscond.',
        sw: 'Joto la kiota kuzidi 37.5°C linaweza kuyeyusha masega, kuua mabuu na kufanya kundi kuhama mzinga.',
      },
      steps: {
        en: [
          'Place a shade roof (makuti/thatch, shade net, or elevated iron sheet with an air gap) above the hive.',
          'Set out clean drinking water with floating sticks or pebbles within 20 m so bees can evaporate-cool the nest.',
          'Open top ventilation slightly or prop the lid by 3–5 mm with a small twig during peak afternoon heat.',
        ],
        sw: [
          'Weka kivuli juu ya mzinga (makuti, wavu wa kivuli au bati lililoinuliwa na nafasi ya hewa).',
          'Weka maji safi yenye vijiti au kokoto ndani ya mita 20 ili nyuki wapate maji ya kupoza kiota.',
          'Boresha upenyo wa hewa juu ya mzinga wakati wa jua kali la mchana.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check if hive sits in direct midday sun without shade',
          'Verify water source is full and reachable',
          'Check entrance is unobstructed for cooling airflow',
        ],
        sw: [
          'Angalia kama mzinga unapigwa na jua la moja kwa moja mchana',
          'Hakikisha maji yapo na hayajakauka',
          'Hakikisha mlango wa mzinga haujazibwa',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT open the hive and leave brood frames baking in direct sun.',
          'Do NOT spray pesticides near water troughs or flowering shade trees.',
        ],
        sw: [
          'USIFUNGUE mzinga na kuacha fremu za mabuu zikipigwa na jua kali.',
          'USINYUNYIZIE dawa karibu na maji ya nyuki au miti yenye maua.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log hive cooling check', sw: 'Rekodi hatua za kivuli' },
        actionType: 'log_inspection',
      },
      sensorsConnected,
      technicalDetails: [
        { label: 'Detected risk', value: risk.condition },
        { label: 'Calibrated score', value: `${pct}%` },
        { label: 'Sources', value: risk.sources.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    };
  }

  if (cond.includes('chill')) {
    return {
      id: 'fusion-brood-chill',
      category: 'brood_chill',
      urgency,
      urgencyLabel: URGENCY_LABELS[urgency],
      headline: {
        en: 'Brood nest is getting too cool — reduce empty space and drafts',
        sw: 'Kiota cha mabuu kinapata baridi — punguza nafasi tupu na upepo',
      },
      whatBeesAreSignaling: {
        en: 'Brood temperature has dipped below ideal warmth, meaning the cluster is stretched thin or exposed to drafts/dampness.',
        sw: 'Joto la kiota limeshuka chini ya kiwango bora, ikimaanisha nyuki wanapata shida kupasha mabuu moto.',
      },
      whyItMatters: {
        en: 'Chilled brood dies quickly and opens the door to Chalkbrood fungus and slow colony buildup.',
        sw: 'Mabuu yaliyoshika baridi hufa haraka na kuruhusu kuvu ya Chalkbrood.',
      },
      steps: {
        en: [
          'Remove empty supers or use a divider board to keep the brood nest compact.',
          'Shrink the entrance slightly during cold nights and check that the roof does not leak.',
          'Check that the colony has honey stores right next to the brood cluster.',
        ],
        sw: [
          'Ondoa visanduku vitupu vya ziada ili kiota kiwe kidogo na chenye joto.',
          'Punguza mlango kidogo usiku wenye baridi na hakikisha paa halivuji.',
          'Hakikisha kuna akiba ya asali karibu na kiota cha mabuu.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check for roof leaks or drafts from gaps between boxes',
          'Confirm colony size matches hive volume (no extra empty boxes)',
        ],
        sw: [
          'Kagua kama paa linavuja au kuna nyufa za upepo',
          'Hakikisha ukubwa wa mzinga unaendana na wingi wa nyuki',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT keep the hive open long during cool mornings or rain.',
        ],
        sw: [
          'USIAACHE mzinga wazi muda mrefu asubuhi yenye baridi au mvua.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      sensorsConnected,
      technicalDetails: [
        { label: 'Detected risk', value: risk.condition },
        { label: 'Calibrated score', value: `${pct}%` },
        { label: 'Sources', value: risk.sources.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    };
  }

  if (cond.includes('dearth') || cond.includes('forage')) {
    return buildSatelliteForagePlaybook({
      status: 'valid',
      dearthRisk: risk.severity === 'Critical' || risk.severity === 'High' ? 'high' : 'moderate',
    });
  }

  if (cond.includes('chalkbrood')) {
    return buildHiveAirPlaybook(
      'chalkbrood',
      prob,
      risk.severity === 'Critical' || risk.severity === 'High'
        ? 'ESCALATING_ALERT'
        : 'WATCH_EARLY_EXPOSURE',
      sensorsConnected,
    );
  }

  if (cond.includes('nosema')) {
    return buildHiveAirPlaybook(
      'nosema',
      prob,
      risk.severity === 'Critical' || risk.severity === 'High'
        ? 'ESCALATING_ALERT'
        : 'WATCH_EARLY_EXPOSURE',
      sensorsConnected,
    );
  }

  return null;
}

/**
 * Canonical Multimodal Fusion Playbook Builder.
 * Turns a MultiModalColonyAssessment into prioritized, de-duplicated beekeeper playbooks.
 */
export function buildPlaybooksFromFusion(result: MultimodalFusionResult): ActionPlaybook[] {
  const sensorsConnected = result.modalitiesUsed.some(
    (m) => m === 'hive_air' || m === 'thermal_phenology' || m === 'weight_phenology',
  );

  // Zero-fabrication / No modality guard
  if (result.modalitiesUsed.length === 0) {
    return [
      {
        id: 'fusion-no-data',
        category: 'sensor_status',
        urgency: 'watch_week',
        urgencyLabel: URGENCY_LABELS.watch_week,
        headline: {
          en: 'No recent hive readings yet — add a quick photo, audio clip, or sensor sync',
          sw: 'Hakuna vipimo vipya vya mzinga bado — piga picha, rekodi sauti au unganisha sensa',
        },
        whatBeesAreSignaling: {
          en: 'BeeYield has not received a clear photo, audio recording, or live hive sensor update yet, so no alert is being raised.',
          sw: 'BeeYield haijapokea picha wazi, rekodi ya sauti au taarifa ya sensa ya mzinga bado, kwa hivyo hakuna tahadhari iliyotolewa.',
        },
        whyItMatters: {
          en: 'Even a 10-second entrance audio clip or one clear brood-frame photo gives you an early health check without guessing.',
          sw: 'Hata rekodi ya sauti ya sekunde 10 au picha moja wazi ya fremu inakupa ukaguzi wa mapema bila kubahatisha.',
        },
        steps: {
          en: [
            'Record a 10-second audio clip at the hive entrance or take one clear brood-frame photo in daylight.',
            'If you use an ApiSense or scale device, check battery power and mobile signal.',
          ],
          sw: [
            'Rekodi sauti ya sekunde 10 mlangoni mwa mzinga au piga picha moja wazi ya fremu mchana.',
            'Kama unatumia kifaa cha ApiSense au mizani, kagua betri na mtandao.',
          ],
        },
        inspectionChecklist: {
          en: [
            'Watch entrance traffic for 2 minutes (bees carrying pollen is a strong healthy sign)',
            'Check hive stand and shade visually',
          ],
          sw: [
            'Angalia nyuki mlangoni kwa dakika 2 (nyuki wanaoleta chavua ni ishara nzuri ya afya)',
            'Kagua stendi na kivuli cha mzinga kwa macho',
          ],
        },
        doNotDo: {
          en: [
            'Do NOT treat or feed blindly without checking the hive directly first.',
          ],
          sw: [
            'USITOE dawa wala chakula bila kukagua mzinga kwanza.',
          ],
        },
        confidencePlain: makeConfidenceLocalized(0),
        confidenceScore: 0,
        primaryCta: {
          label: { en: 'Scan a frame or record audio', sw: 'Piga picha au rekodi sauti' },
          actionType: 'open_diagnostics',
        },
        sensorsConnected: false,
        technicalDetails: [
          { label: 'Active modalities', value: '0' },
          { label: 'Status', value: result.status },
        ],
        sourceEngine: 'multimodal-fusion',
      },
    ];
  }

  const playbooks: ActionPlaybook[] = [];
  const seenIds = new Set<string>();
  const pushUnique = (pb: ActionPlaybook | null) => {
    if (!pb || seenIds.has(pb.id)) return;
    seenIds.add(pb.id);
    playbooks.push(pb);
  };

  // Uncertain safety gate
  if (result.uncertain) {
    pushUnique({
      id: 'fusion-uncertain-verify',
      category: 'routine',
      urgency: 'inspect_48h',
      urgencyLabel: URGENCY_LABELS.inspect_48h,
      headline: {
        en: 'Mixed hive signals — confirm with a quick second check before acting',
        sw: 'Ishara hazifanani kikamilifu — thibitisha kwa ukaguzi wa pili kabla ya hatua',
      },
      whatBeesAreSignaling: {
        en: 'Your available hive checks do not fully agree yet, so BeeYield held back a high-urgency alert to protect your colony from unnecessary treatment.',
        sw: 'Vipimo vilivyopo bado havikubaliani kikamilifu, kwa hivyo BeeYield imezuia tahadhari ya haraka ili kulinda kundi dhidi ya hatua zisizo za lazima.',
      },
      whyItMatters: {
        en: 'Verifying with a second check (a clear frame photo, 10-second sound clip, or physical peek) prevents costly mistakes like needless requeening or chemical treatment.',
        sw: 'Kuthibitisha kwa ukaguzi wa pili huzuia makosa yenye gharama kama kubadilisha malkia au kuweka dawa bila sababu.',
      },
      steps: {
        en: [
          'Capture one clear second check: a 10-second entrance audio clip, a bright brood-frame photo, or a quick visual lift of 1–2 center frames.',
          'Check for single upright eggs, calm flight traffic, and adequate honey stores.',
        ],
        sw: [
          'Fanya ukaguzi wa pili wazi: rekodi sauti ya sekunde 10, piga picha ya fremu ya mabuu, au inua fremu 1–2 za katikati.',
          'Angalia kama kuna mayai mapya, mwendo mzuri wa nyuki, na akiba ya asali.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check entrance for steady pollen-carrying foragers',
          'Verify whether brood frames show fresh eggs and tight capped brood',
        ],
        sw: [
          'Angalia mlangoni kama nyuki wanaleta chavua vizuri',
          'Thibitisha kama fremu za mabuu zina mayai mapya',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT apply miticides, split the hive, or requeen from a single uncertain reading.',
        ],
        sw: [
          'USITUMIE dawa za wadudu, kugawanya mzinga, au kubadilisha malkia kwa kipimo kimoja kisicho na uhakika.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(result.crossModalAgreement * 0.5),
      confidenceScore: result.crossModalAgreement,
      primaryCta: {
        label: { en: 'Run a second check', sw: 'Fanya ukaguzi wa pili' },
        actionType: 'open_diagnostics',
      },
      sensorsConnected,
      technicalDetails: [
        { label: 'Fused health score', value: `${result.fusedHealthScore}/100` },
        { label: 'Cross-modal agreement', value: `${Math.round(result.crossModalAgreement * 100)}%` },
        { label: 'Modalities', value: result.modalitiesUsed.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    });
  }

  // Parallel Swarm & Absconding Tracks
  if (result.swarmTrack && result.swarmTrack.stage !== 'none') {
    pushUnique(
      buildDualTrackPlaybook(
        'swarm',
        result.swarmTrack.stage,
        result.swarmTrack.probability,
        result.swarmTrack.reasons,
        sensorsConnected,
      ),
    );
  }
  if (result.abscondingTrack && result.abscondingTrack.stage !== 'none') {
    pushUnique(
      buildDualTrackPlaybook(
        'absconding',
        result.abscondingTrack.stage,
        result.abscondingTrack.probability,
        result.abscondingTrack.reasons,
        sensorsConnected,
      ),
    );
  }

  // Dominant risks (skip swarm/exodus if already represented by dual-track)
  const hasSwarmPb = Boolean(result.swarmTrack && result.swarmTrack.stage !== 'none');
  const hasAbscondPb = Boolean(result.abscondingTrack && result.abscondingTrack.stage !== 'none');

  for (const risk of result.dominantRisks) {
    const c = risk.condition.toLowerCase();
    if ((c.includes('swarm') || c.includes('exodus')) && (hasSwarmPb || hasAbscondPb)) {
      continue;
    }
    pushUnique(buildDominantRiskPlaybook(risk, sensorsConnected));
  }

  // Healthy fallback when everything is clear
  if (playbooks.length === 0) {
    pushUnique({
      id: 'fusion-all-clear',
      category: 'routine',
      urgency: 'routine_clear',
      urgencyLabel: URGENCY_LABELS.routine_clear,
      headline: {
        en: 'Colony looks healthy and steady — keep routine 14-day checks',
        sw: 'Kundi linaonekana lenye afya na thabiti — endelea na ukaguzi wa siku 14',
      },
      whatBeesAreSignaling: {
        en: `All active hive checks agree your colony is calm, warm, and performing well (${result.fusedHealthScore}/100 overall strength).`,
        sw: `Ukaguzi wote unaonyesha kundi lako liko tulivu, lenye joto zuri na linaendelea vyema (alama ${result.fusedHealthScore}/100).`,
      },
      whyItMatters: {
        en: 'Consistent light checkups protect your momentum toward strong honey yields and reliable crop pollination.',
        sw: 'Ukaguzi mwepesi wa mara kwa mara hulinda mavuno mazuri ya asali na uchavushaji imara.',
      },
      steps: {
        en: [
          'Keep your regular 14-day brood and stores inspection schedule.',
          'Ensure clean water stays nearby and supers are added before honey frames reach 80% full.',
        ],
        sw: [
          'Endelea na ratiba yako ya kawaida ya kukagua mzinga kila siku 14.',
          'Hakikisha maji safi yapo karibu na ongeza kisanduku cha juu fremu zikikaribia kujaa.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Watch entrance for steady pollen loads coming in',
          'Check ant guards and hive shade remain intact',
        ],
        sw: [
          'Angalia mlangoni kama nyuki wanaleta chavua kwa wingi',
          'Hakikisha vizuizi vya siafu na kivuli viko sawa',
        ],
      },
      doNotDo: {
        en: [
          'Do not over-inspect or disturb a thriving hive more often than needed.',
        ],
        sw: [
          'Usifungue na kusumbua mzinga wenye afya mara nyingi bila sababu.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(Math.max(0.8, result.crossModalAgreement)),
      confidenceScore: result.crossModalAgreement,
      sensorsConnected,
      technicalDetails: [
        { label: 'Fused health score', value: `${result.fusedHealthScore}/100` },
        { label: 'Agreement', value: `${Math.round(result.crossModalAgreement * 100)}%` },
        { label: 'Modalities', value: result.modalitiesUsed.join(', ') },
      ],
      sourceEngine: 'multimodal-fusion',
    });
  }

  return playbooks.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
}

/**
 * FrameSense Comb Scan Playbook Builder.
 * Interprets comb readability, queen cells vs supersedure safety, brood balance, and food stores.
 */
export function buildFrameSensePlaybooks(result: FrameSenseResult): ActionPlaybook[] {
  const playbooks: ActionPlaybook[] = [];

  // 1. Photo quality / reshoot guardrail
  if (!result.combFound || result.reshootRecommended) {
    playbooks.push({
      id: 'framesense-reshoot',
      category: 'comb_health',
      urgency: 'inspect_48h',
      urgencyLabel: URGENCY_LABELS.inspect_48h,
      headline: {
        en: !result.combFound
          ? 'No honeycomb visible — retake a clear frame photo'
          : 'Too many bees or glare covering the comb — retake photo for a clear reading',
        sw: !result.combFound
          ? 'Sega la asali halionekani wazi — piga picha nyingine ya fremu'
          : 'Nyuki wengi au mwanga mkali umefunika sega — piga picha upya',
      },
      whatBeesAreSignaling: {
        en: !result.combFound
          ? 'The camera could not clearly see a comb surface (it may show the hive lid, grass, or frame edge).'
          : `Only ${result.readablePct.toFixed(0)}% of the comb cells could be read clearly because bees or bright glare covered the rest.`,
        sw: !result.combFound
          ? 'Kamera haikuweza kuona uso wa sega wazi (huenda inaonyesha kifuniko, nyasi au pembeni ya fremu).'
          : `Ni asilimia ${result.readablePct.toFixed(0)}% pekee ya seli za sega zilizoweza kusomeka wazi kwa sababu nyuki au mwangaza mkali vimefunika sehemu nyingine.`,
      },
      whyItMatters: {
        en: 'Clear comb photos let BeeYield accurately spot brood strength, food reserves, and queen cells without guesswork.',
        sw: 'Picha wazi za masega huwezesha BeeYield kutambua hali ya mabuu, akiba ya chakula na seli za malkia kwa usahihi.',
      },
      steps: {
        en: [
          'Gently brush or give one soft wrist shake to clear bees off the frame face into the hive.',
          'Hold the frame vertically in bright open shade (sun behind your shoulder, not reflecting off honey).',
          'Keep your phone parallel about 30 cm away so the whole comb fills the screen.',
        ],
        sw: [
          'Fagia taratibu au tikisa fremu kidogo ili nyuki washuke ndani ya mzinga.',
          'Shika fremu wima kwenye kivuli chenye mwanga mzuri (jua nyuma ya bega lako ili kusiwe na mng’ao).',
          'Shika simu sambamba takriban sentimita 30 ili sega lote lijae kwenye skrini.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Bees cleared from at least 60% of the comb face',
          'No harsh glare bouncing off wet nectar',
          'Whole frame held square and in focus',
        ],
        sw: [
          'Nyuki wameondolewa kwenye angalau asilimia 60 ya uso wa sega',
          'Hakuna mng’ao mkali wa jua kwenye nekta',
          'Fremu yote iko sawa na inaonekana wazi',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT requeen, split, or treat a colony based on a blurry or partially covered photo.',
          'Do NOT shake a frame with a suspected queen cell roughly — shaking can injure a developing queen.',
        ],
        sw: [
          'USIBADILISHE malkia, kugawanya mzinga, au kutoa dawa kwa kutegemea picha isiyo wazi.',
          'USITIKISE kwa nguvu fremu yenye seli ya malkia — kutikisa kunaweza kumjeruhi malkia anayekua.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(result.combFound ? result.readablePct / 100 : 0.2),
      confidenceScore: Number((result.readablePct / 100).toFixed(2)),
      primaryCta: {
        label: { en: 'Retake frame photo', sw: 'Piga picha ya fremu upya' },
        actionType: 'retake_photo',
      },
      sensorsConnected: false,
      technicalDetails: [
        { label: 'Comb detected', value: result.combFound ? 'Yes' : 'No' },
        { label: 'Readable area', value: `${result.readablePct.toFixed(1)}%` },
        { label: 'Detected bees', value: `${result.totalBees}` },
      ],
      sourceEngine: 'framesense',
    });
    if (!result.combFound) return playbooks;
  }

  // 2. Queen cells vs queen cups (CRITICAL supersedure safety rule)
  if (result.queenCellCount > 0 || result.queenCupCount > 0) {
    const hasActiveCells = result.queenCellCount > 0;
    playbooks.push({
      id: hasActiveCells ? 'framesense-queen-cells' : 'framesense-queen-cups',
      category: 'queen_health',
      urgency: hasActiveCells ? 'act_now_24h' : 'watch_week',
      urgencyLabel: hasActiveCells ? URGENCY_LABELS.act_now_24h : URGENCY_LABELS.watch_week,
      headline: {
        en: hasActiveCells
          ? `${result.queenCellCount} queen cell${result.queenCellCount > 1 ? 's' : ''} spotted — check position before touching`
          : `${result.queenCupCount} queen cup${result.queenCupCount > 1 ? 's' : ''} spotted — check if empty or charged`,
        sw: hasActiveCells
          ? `Seli ${result.queenCellCount} za malkia zimeonekana — angalia zilipo kabla ya kuzigusa`
          : `Vikombe ${result.queenCupCount} vya malkia vimeonekana — kagua kama vina yai au ni vitupu`,
      },
      whatBeesAreSignaling: {
        en: hasActiveCells
          ? 'The colony is raising new queen(s). Where the cells sit on the comb tells you whether the hive is preparing to swarm (bottom edges) or replacing a missing/failing queen (middle face of the comb).'
          : 'Empty play cups are normal in healthy hives, but cups containing a tiny egg or milky royal jelly mean swarm or queen-replacement plans have started.',
        sw: hasActiveCells
          ? 'Kundi linalea malkia mpya. Mahali seli hizo zilipo kwenye sega hukuonyesha kama wanataka kugawanyika (kingo za chini) au wanambadilisha malkia dhaifu/aliyepotea (katikati ya sega).'
          : 'Vikombe vitupu vya malkia ni kawaida kwenye mizinga yenye afya, lakini vikiwa na yai au jeli nyeupe inaonyesha maandalizi ya malkia mpya yameanza.',
      },
      whyItMatters: {
        en: 'Destroying the wrong type of queen cell can leave a hive permanently queenless, while ignoring bottom-edge swarm cells can cost you half the colony.',
        sw: 'Kuharibu seli za aina isiyofaa kunaweza kuacha mzinga bila malkia kabisa, na kupuuza seli za chini za kugawanyika kunaweza kupoteza nusu ya nyuki.',
      },
      steps: {
        en: [
          'Check WHERE the cells sit: multiple cells hanging along the bottom edge with a crowded brood box = swarming; 1–3 cells built on the middle face of the comb = supersedure or emergency replacement.',
          'Check 3–4 central brood frames for fresh single eggs to confirm whether your old queen is still laying.',
          'If they are bottom-edge swarm cells and the queen is still laying, add space or split the hive.',
          'If they are face-of-comb replacement cells (or no eggs are present), leave the strongest 1–2 cells untouched and recheck in 14–21 days.',
        ],
        sw: [
          'Angalia MAHALI seli zilipo: seli nyingi zinazoning’inia chini ya fremu kwenye mzinga uliojaa = kugawanyika; seli 1–3 katikati ya uso wa sega = kumbadilisha malkia.',
          'Kagua fremu 3–4 za katikati kuona mayai mapya ili kujua kama malkia wa zamani bado anataga.',
          'Zikiwa za chini za kugawanyika na malkia bado yupo, ongeza nafasi au gawanya kundi.',
          'Zikiwa katikati ya sega (au hakuna mayai), acha seli 1–2 imara bila kuzigusa na kagua tena baada ya siku 14–21.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Note exact location: bottom margin (swarm) vs middle face of comb (supersedure/emergency)',
          'Peek inside cups for a tiny white egg or milky royal jelly',
          'Check other center brood frames for fresh single eggs',
          'Assess whether the brood nest is crowded or honey-bound',
        ],
        sw: [
          'Tambua mahali: ukingo wa chini (kugawanyika) dhidi ya katikati ya sega (kubadilisha malkia)',
          'Chungulia ndani ya vikombe kuona yai dogo au jeli nyeupe',
          'Kagua fremu nyingine za katikati kuona mayai mapya',
          'Angalia kama kiota kimebanwa na asali au nyuki wengi',
        ],
      },
      doNotDo: {
        en: [
          'NEVER destroy queen cells on the middle face of the comb — those are supersedure/emergency cells keeping your colony alive.',
          'NEVER requeen or crush queen cells from a single photo alone — check multiple brood frames for eggs first.',
          'Do NOT shake or drop a frame carrying a queen cell you want to keep.',
        ],
        sw: [
          'USIHARIBU KAMWE seli za malkia zilizoko katikati ya uso wa sega — hizo ndizo zinazookoa kundi kupata malkia mpya.',
          'USIBADILISHE malkia wala kuvunja seli kwa picha moja tu — kagua fremu kadhaa za mabuu kwanza.',
          'USITIKISE kwa nguvu fremu yenye seli ya malkia unayotaka kuihifadhi.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(hasActiveCells ? 0.8 : 0.65),
      confidenceScore: hasActiveCells ? 0.8 : 0.65,
      primaryCta: {
        label: { en: 'Log queen-cell check', sw: 'Rekodi seli za malkia' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: [
        { label: 'Queen cells', value: `${result.queenCellCount}` },
        { label: 'Queen cups', value: `${result.queenCupCount}` },
        { label: 'Brood area', value: `${result.broodAreaPct.toFixed(1)}%` },
      ],
      sourceEngine: 'framesense',
    });
  }

  // 3. Low brood or unusually high drone brood -> queen quality check
  const dronePct = result.droneBroodPct ?? 0;
  if (result.readablePct >= 40 && (dronePct >= 25 || (result.broodAreaPct < 15 && !result.indicators.eggsPresent))) {
    playbooks.push({
      id: 'framesense-brood-queen-check',
      category: 'queen_health',
      urgency: 'inspect_48h',
      urgencyLabel: URGENCY_LABELS.inspect_48h,
      headline: {
        en:
          dronePct >= 25
            ? 'Unusually high drone brood on this frame — check queen laying pattern'
            : 'Very little brood on this frame — check center frames for fresh eggs',
        sw:
          dronePct >= 25
            ? 'Mabuu mengi ya madume kwenye fremu hii — kagua utagaji wa malkia'
            : 'Mabuu machache sana kwenye fremu hii — kagua fremu za katikati kuona mayai',
      },
      whatBeesAreSignaling: {
        en:
          dronePct >= 25
            ? `About ${dronePct.toFixed(0)}% of brood on this frame is bullet-shaped drone brood. That can be normal on an outer drone frame, or a sign of a failing queen / laying workers if seen across worker comb.`
            : `This frame shows only ${result.broodAreaPct.toFixed(0)}% brood area and no eggs detected — it may simply be an outer honey frame, or the queen may have paused laying.`,
        sw:
          dronePct >= 25
            ? `Takriban asilimia ${dronePct.toFixed(0)}% ya mabuu kwenye fremu hii ni ya madume. Hii inaweza kuwa kawaida pembeni, au dalili ya malkia aliyezeeka ikionekana kwenye masega ya wafanyakazi.`
            : `Fremu hii ina mabuu asilimia ${result.broodAreaPct.toFixed(0)}% pekee bila mayai kuonekana — huenda ni fremu ya pembeni ya asali, au malkia amesimama kutaga.`,
      },
      whyItMatters: {
        en: 'Checking 3–4 center brood frames confirms whether the queen is healthy before the colony shrinks.',
        sw: 'Kukagua fremu 3–4 za katikati kunathibitisha afya ya malkia kabla kundi halijadhoofika.',
      },
      steps: {
        en: [
          'Pull 3–4 frames from the center of the brood box and look for flat-capped worker brood and single upright eggs.',
          'If worker cells have domed bullet-shaped drone caps or multiple eggs per cell, the colony may have a failing queen or laying workers.',
          'Log your inspection and plan requeening only after confirming across multiple brood frames.',
        ],
        sw: [
          'Inua fremu 3–4 za katikati ya kiota kuona mabuu tambarare ya wafanyakazi na yai moja chini ya kila seli.',
          'Kama seli za wafanyakazi zina vifuniko vilivyoinuka vya madume au mayai mengi ndani ya seli moja, malkia anaweza kuwa dhaifu.',
          'Rekodi ukaguzi wako na panga kubadilisha malkia tu baada ya kuthibitisha kwenye fremu kadhaa.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Inspect 3–4 center brood frames (not just one outer frame)',
          'Verify whether eggs are single and centered on the cell floor',
          'Check capped worker brood pattern (solid vs spotty)',
        ],
        sw: [
          'Kagua fremu 3–4 za katikati (si fremu moja ya pembeni pekee)',
          'Angalia kama mayai ni moja moja katikati ya chini ya seli',
          'Angalia mpangilio wa mabuu yaliyofunikwa (yaliyoshikana au yenye matundu)',
        ],
      },
      doNotDo: {
        en: [
          'NEVER requeen from a single frame photo — outer frames naturally hold honey or drone comb.',
        ],
        sw: [
          'USIBADILISHE malkia kwa picha ya fremu moja tu — fremu za pembeni kwa kawaida huwa na asali au mabuu ya madume.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(0.68),
      confidenceScore: 0.68,
      primaryCta: {
        label: { en: 'Log brood-nest check', sw: 'Rekodi ukaguzi wa kiota' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: [
        { label: 'Brood area', value: `${result.broodAreaPct.toFixed(1)}%` },
        { label: 'Drone brood share', value: `${dronePct.toFixed(1)}%` },
        { label: 'Eggs detected', value: result.indicators.eggsPresent ? 'Yes' : 'No' },
      ],
      sourceEngine: 'framesense',
    });
  }

  // 4. Low food reserves
  if (result.readablePct >= 40 && result.reservesAreaPct < 15) {
    playbooks.push({
      id: 'framesense-low-reserves',
      category: 'forage_dearth',
      urgency: 'inspect_48h',
      urgencyLabel: URGENCY_LABELS.inspect_48h,
      headline: {
        en: 'Low honey and pollen stores on this frame — check food across the hive',
        sw: 'Akiba ndogo ya asali na chavua kwenye fremu hii — kagua chakula mzingani',
      },
      whatBeesAreSignaling: {
        en: `Only ${result.reservesAreaPct.toFixed(0)}% of this frame holds honey, nectar, or pollen. If neighboring frames are also light, the colony risks starvation or absconding.`,
        sw: `Ni asilimia ${result.reservesAreaPct.toFixed(0)}% tu ya fremu hii ina asali, nekta au chavua. Kama fremu za pembeni pia ni nyepesi, kundi lina hatari ya njaa au kuhama.`,
      },
      whyItMatters: {
        en: 'A colony that runs out of pollen and honey stops raising brood and often abandons the hive during dry spells.',
        sw: 'Kundi likiishiwa na chavua na asali husimamisha kulea mabuu na mara nyingi huhama mzinga.',
      },
      steps: {
        en: [
          'Heft the back of the hive or check the two outer frames for capped honey and colorful bee bread (pollen).',
          'If total stores across the hive are below 2 full frames, feed warm 1:1 sugar syrup inside an internal feeder at dusk.',
          'Provide clean water nearby and avoid harvesting honey until flowers return.',
        ],
        sw: [
          'Inua nyuma ya mzinga kidogo au kagua fremu mbili za pembeni kuona akiba ya asali na chavua.',
          'Kama akiba yote ni chini ya fremu 2, wape shira ya sukari 1:1 kwenye kilishio cha ndani jioni.',
          'Weka maji safi karibu na usivune asali hadi maua yarudi.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check outer frames for capped honey arch and pollen band',
          'Confirm internal feeder is leak-free so syrup does not attract ants or robbers',
        ],
        sw: [
          'Kagua fremu za pembeni kuona asali iliyofunikwa na chavua',
          'Hakikisha kilishio cha ndani hakivuji ili kisivute siafu au nyuki wezi',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT harvest honey while reserves are thin.',
          'Do NOT place open syrup outside the hive — it triggers robbing fights.',
        ],
        sw: [
          'USIVUNE asali wakati akiba ni ndogo.',
          'USIWEKE shira ya sukari nje wazi — huchochea mapigano ya nyuki wezi.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(0.76),
      confidenceScore: 0.76,
      primaryCta: {
        label: { en: 'Log feeding check', sw: 'Rekodi ukaguzi wa chakula' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: [
        { label: 'Food reserves area', value: `${result.reservesAreaPct.toFixed(1)}%` },
        { label: 'Capped honey', value: `${result.areaPercentages.capped_honey.toFixed(1)}%` },
        { label: 'Pollen / bee bread', value: `${result.areaPercentages.bee_bread_pollen.toFixed(1)}%` },
      ],
      sourceEngine: 'framesense',
    });
  }

  // 5. Healthy balanced comb fallback
  if (playbooks.length === 0) {
    playbooks.push({
      id: 'framesense-healthy-comb',
      category: 'comb_health',
      urgency: 'routine_clear',
      urgencyLabel: URGENCY_LABELS.routine_clear,
      headline: {
        en: 'Healthy brood and food balance on this comb',
        sw: 'Uwiano mzuri wa mabuu na chakula kwenye sega hili',
      },
      whatBeesAreSignaling: {
        en: `This frame shows healthy brood (${result.broodAreaPct.toFixed(0)}%) alongside solid honey and pollen stores (${result.reservesAreaPct.toFixed(0)}%) with no urgent comb alarms.`,
        sw: `Fremu hii inaonyesha mabuu mazuri (asilimia ${result.broodAreaPct.toFixed(0)}%) pamoja na akiba nzuri ya asali na chavua (asilimia ${result.reservesAreaPct.toFixed(0)}%) bila dalili za hatari.`,
      },
      whyItMatters: {
        en: 'Balanced brood and pollen/honey arches mean your queen is laying steadily and the colony is building strong pollination capacity.',
        sw: 'Uwiano mzuri wa mabuu na chakula unamaanisha malkia anataga vyema na kundi linajenga nguvu imara.',
      },
      steps: {
        en: [
          'Return the frame gently in the exact same position and orientation.',
          'Save this scan in your inspection log to track brood growth over the season.',
        ],
        sw: [
          'Rudisha fremu taratibu katika nafasi na mwelekeo uleule.',
          'Hifadhi ukaguzi huu kwenye rekodi zako kufuatilia ukuaji wa kundi msimu mzima.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Frame returned gently without crushing bees',
          'Hive lid closed snugly and stand checked for ants',
        ],
        sw: [
          'Fremu imerudishwa taratibu bila kuponda nyuki',
          'Kifuniko cha mzinga kimefungwa vizuri na stendi imekaguliwa',
        ],
      },
      doNotDo: {
        en: [
          'Do not over-open a healthy hive — keep visits brief and calm.',
        ],
        sw: [
          'Usiache mzinga wenye afya wazi muda mrefu — fanya ukaguzi mfupi na tulivu.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(Math.min(0.92, result.readablePct / 100)),
      confidenceScore: Number((result.readablePct / 100).toFixed(2)),
      sensorsConnected: false,
      technicalDetails: [
        { label: 'Readable comb', value: `${result.readablePct.toFixed(1)}%` },
        { label: 'Brood area', value: `${result.broodAreaPct.toFixed(1)}%` },
        { label: 'Reserves area', value: `${result.reservesAreaPct.toFixed(1)}%` },
        { label: 'Detected bees', value: `${result.totalBees}` },
      ],
      sourceEngine: 'framesense',
    });
  }

  return playbooks.sort((a, b) => URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency]);
}

/**
 * Bioacoustic Sound Analysis Playbook Builder.
 */
export function buildAcousticPlaybook(
  state: string,
  confidence: number,
  details?: Record<string, string | number | boolean | null>,
): ActionPlaybook {
  const norm = (state || 'healthy').toLowerCase().trim();
  const prob = clampProb(confidence);
  const pct = Math.round(prob * 100);
  const techDetails: PlaybookTechnicalDetail[] = [
    { label: 'Acoustic state', value: state || 'healthy' },
    { label: 'Confidence', value: `${pct}%` },
  ];

  if (details) {
    for (const [k, v] of Object.entries(details)) {
      if (v !== null && v !== undefined && v !== '') {
        techDetails.push({ label: humanizeAlertMetric(k, 'en'), value: String(v) });
      }
    }
  }

  const pipingActive = Boolean(
    details?.queenPiping ||
      details?.tooting ||
      details?.quacking ||
      (typeof details?.pipingEvents === 'number' && details.pipingEvents > 0),
  );

  if (norm.includes('swarm')) {
    const reasons = pipingActive
      ? ['Queen piping calls heard alongside high-pitched swarm buzz']
      : ['Rising high-pitched hive buzz linked to pre-swarm preparation'];
    const stage = pipingActive || prob >= 0.8 ? 'imminent' : prob >= 0.55 ? 'prepare' : 'watch';
    const pb = buildDualTrackPlaybook('swarm', stage, prob, reasons, false);
    return {
      ...pb,
      id: `acoustic-swarm-${stage}`,
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  if (norm.includes('abscond')) {
    const pb = buildDualTrackPlaybook(
      'absconding',
      prob >= 0.78 ? 'imminent' : prob >= 0.55 ? 'prepare' : 'watch',
      prob,
      ['Sustained stressed buzz pattern linked to hive abandonment risk'],
      false,
    );
    return {
      ...pb,
      id: 'acoustic-absconding',
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  if (norm.includes('queenless')) {
    return {
      id: 'acoustic-queenless',
      category: 'queen_health',
      urgency: prob >= 0.65 ? 'inspect_48h' : 'watch_week',
      urgencyLabel: prob >= 0.65 ? URGENCY_LABELS.inspect_48h : URGENCY_LABELS.watch_week,
      headline: {
        en: 'Restless roaring buzz — check brood frames for fresh eggs',
        sw: 'Mvumo mkubwa usiotulia — kagua fremu za mabuu kuona mayai mapya',
      },
      whatBeesAreSignaling: {
        en: 'The hive buzz sounds noticeably restless and hollow, a common acoustic clue when a queen is missing or failing.',
        sw: 'Mvumo wa mzinga unasikika mkubwa na usiotulia, dalili ya kawaida malkia anapokosekana au kudhoofika.',
      },
      whyItMatters: {
        en: 'Spotting queen loss early lets you confirm with a brood check before worker numbers drop.',
        sw: 'Kugundua upotevu wa malkia mapema hukuwezesha kuthibitisha kabla idadi ya nyuki haijapungua.',
      },
      steps: {
        en: [
          'Open the hive in calm weather and inspect 3–4 middle brood frames for tiny single eggs.',
          'Check the middle face of combs for emergency replacement queen cells.',
          'If no eggs and no queen cells are found, insert a frame of fresh eggs from a strong hive before introducing a new queen.',
        ],
        sw: [
          'Fungua mzinga hali ya hewa ikiwa tulivu na kagua fremu 3–4 za katikati kuona mayai madogo meupe.',
          'Angalia katikati ya masega kuona seli za dharura za kulea malkia mpya.',
          'Kama hakuna mayai wala seli za malkia, weka fremu yenye mayai mapya kutoka mzinga imara kabla ya kuingiza malkia mpya.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Single upright eggs visible at cell bottoms',
          'Check middle face of comb for emergency queen cells',
          'Record a second 10-second audio clip tomorrow to see if the roar persists',
        ],
        sw: [
          'Mayai moja moja yaliyosimama chini ya seli yanaonekana',
          'Kagua katikati ya sega kuona seli za dharura za malkia',
          'Rekodi sauti tena kesho kuona kama mvumo huo unaendelea',
        ],
      },
      doNotDo: {
        en: [
          'NEVER requeen from a single audio recording alone — confirm by inspecting brood frames first.',
          'NEVER destroy queen cells on the middle face of the comb.',
        ],
        sw: [
          'USIBADILISHE malkia kwa rekodi moja ya sauti pekee — thibitisha kwa kukagua fremu za mabuu kwanza.',
          'USIHARIBU seli za malkia zilizoko katikati ya sega.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log queen inspection', sw: 'Rekodi ukaguzi wa malkia' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  if (norm.includes('robbing')) {
    return {
      id: 'acoustic-robbing',
      category: 'robbing_pest',
      urgency: 'act_now_24h',
      urgencyLabel: URGENCY_LABELS.act_now_24h,
      headline: {
        en: 'Sharp agitated entrance buzz — check for robber bees immediately',
        sw: 'Sauti kali ya mapigano mlangoni — kagua nyuki wezi mara moja',
      },
      whatBeesAreSignaling: {
        en: 'A sharp high-pitched agitation buzz often means guard bees are fighting off robber bees trying to raid the hive.',
        sw: 'Sauti kali ya msisimko mara nyingi inaonyesha nyuki walinzi wanapigana na nyuki wezi wanaovamia asali.',
      },
      whyItMatters: {
        en: 'Robbing can destroy a weaker hive within hours if the entrance stays wide open.',
        sw: 'Wizi wa asali unaweza kuangamiza mzinga dhaifu ndani ya saa chache mlango ukibaki wazi.',
      },
      steps: {
        en: [
          'Reduce the hive entrance immediately to 1–2 bee spaces.',
          'Seal any roof cracks or extra holes and clear spilled honey or syrup nearby.',
          'Place damp grass loosely across the entrance for the afternoon to confuse outside robbers.',
        ],
        sw: [
          'Punguza mlango wa mzinga mara moja ubaki nafasi ya nyuki 1–2.',
          'Ziba nyufa zote za kifuniko na safisha asali au shira iliyomwagika.',
          'Weka nyasi mbichi kwa upole mbele ya mlango alasiri ili kuwachanganya wezi.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check landing board for fighting bees and chewed wax bits',
          'Verify all upper box seams and lids fit tightly',
        ],
        sw: [
          'Angalia mlangoni kama nyuki wanapigana na kuna chembechembe za nta',
          'Hakikisha vifuniko vyote vimekaa sawa bila nyufa',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT open the hive wide during a robbing frenzy.',
        ],
        sw: [
          'USIFUNGUE mzinga wazi wakati wizi wa asali unaendelea.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log robbing check', sw: 'Rekodi ukaguzi wa wizi' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  if (norm.includes('stress')) {
    return {
      id: 'acoustic-stressed',
      category: 'heat_stress',
      urgency: prob >= 0.7 ? 'inspect_48h' : 'watch_week',
      urgencyLabel: prob >= 0.7 ? URGENCY_LABELS.inspect_48h : URGENCY_LABELS.watch_week,
      headline: {
        en: 'Colony sounds stressed — check shade, water, food, and pests',
        sw: 'Nyuki wanasikika wana msongo — kagua kivuli, maji, chakula na wadudu',
      },
      whatBeesAreSignaling: {
        en: 'The hive buzz sounds strained or uneven compared to a calm colony, pointing to heat, pests, disturbance, or low food.',
        sw: 'Mvumo wa mzinga unasikika wenye msongo ikilinganishwa na kundi tulivu, kuashiria joto kali, wadudu, usumbufu au uhaba wa chakula.',
      },
      whyItMatters: {
        en: 'Fixing stress early keeps bees from weakening or abandoning the hive.',
        sw: 'Kutatua msongo mapema huzuia nyuki kudhoofika au kuhama mzinga.',
      },
      steps: {
        en: [
          'Check hive shade and place clean water with landing floats within 20 m.',
          'Check stand legs for safari ants, termites, or signs of animals bumping the hive.',
          'Heft the hive or peek at outer frames to ensure at least 2 frames of honey remain.',
        ],
        sw: [
          'Kagua kivuli cha mzinga na weka maji safi yenye vijiti ndani ya mita 20.',
          'Kagua miguu ya stendi kuona siafu, mchwa au dalili za wanyama kugusa mzinga.',
          'Inua mzinga kidogo au kagua fremu za pembeni kuhakikisha kuna angalau fremu 2 za asali.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check shade cover and midday roof heat',
          'Inspect stand legs for ants and bottom board for hive beetles/wax moth',
          'Check food stores and clean water supply',
        ],
        sw: [
          'Kagua kivuli na joto la kifuniko mchana',
          'Kagua siafu kwenye stendi na mende/nondo chini ya mzinga',
          'Kagua akiba ya chakula na maji safi',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT split a stressed colony or add empty supers.',
          'Do NOT spray pesticides near the hive or water source.',
        ],
        sw: [
          'USIGAWANYE kundi lenye msongo wala kuongeza kisanduku kitupu.',
          'USINYUNYIZIE dawa za kemikali karibu na mzinga au maji.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log stress check', sw: 'Rekodi ukaguzi wa msongo' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  if (norm.includes('fanning')) {
    return {
      id: 'acoustic-fanning',
      category: 'acoustic_signal',
      urgency: 'watch_week',
      urgencyLabel: URGENCY_LABELS.watch_week,
      headline: {
        en: 'Strong wing-fanning buzz — bees are cooling the hive or drying fresh nectar',
        sw: 'Mvumo mkubwa wa kupepea mabawa — nyuki wanapoza mzinga au kukausha nekta',
      },
      whatBeesAreSignaling: {
        en: 'Steady rhythmic wing fanning happens during warm afternoons or heavy nectar flow as bees move air through the hive.',
        sw: 'Kupepea mabawa kwa mdundo mmoja hutokea mchana wenye joto au msimu wa nekta nyingi nyuki wakipitisha hewa mzingani.',
      },
      whyItMatters: {
        en: 'Fanning during nectar flow is a great sign of incoming honey, while fanning in extreme heat means the hive will appreciate extra shade and water.',
        sw: 'Kupepea wakati wa maua ni ishara nzuri ya asali nyingi, na wakati wa joto kali mzinga unahitaji kivuli na maji zaidi.',
      },
      steps: {
        en: [
          'Confirm the hive has shade during peak midday sun and clean water within 20 m.',
          'Check honey super space if flowers are blooming strongly.',
        ],
        sw: [
          'Hakikisha mzinga una kivuli wakati wa jua kali la mchana na maji safi ndani ya mita 20.',
          'Kagua nafasi kwenye kisanduku cha asali kama maua yamechanua kwa wingi.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Verify entrance is clear so warm air can circulate freely',
          'Check whether bees are bringing in heavy nectar/pollen loads',
        ],
        sw: [
          'Hakikisha mlango uko wazi ili hewa izunguke vizuri',
          'Angalia kama nyuki wanaleta nekta na chavua kwa wingi',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT harvest wet uncapped honey while bees are still fanning to dry it.',
        ],
        sw: [
          'USIVUNE asali mbichi isiyofunikwa wakati nyuki bado wanaipepea ikauke.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  if (norm.includes('non_bee') || norm.includes('inconclusive') || norm.includes('noise') || norm.includes('uncertain')) {
    return {
      id: 'acoustic-retake',
      category: 'acoustic_signal',
      urgency: 'watch_week',
      urgencyLabel: URGENCY_LABELS.watch_week,
      headline: {
        en: 'Background noise was too loud — record a cleaner 10-second hive clip',
        sw: 'Kelele za nje zilikuwa nyingi — rekodi tena sauti wazi ya sekunde 10',
      },
      whatBeesAreSignaling: {
        en: 'Wind, voices, vehicles, or insects drowned out the hive buzz, so no colony judgment was made.',
        sw: 'Upepo, sauti za watu, magari au wadudu wa nje vilifunika mvumo wa nyuki, kwa hivyo hakuna uamuzi uliotolewa.',
      },
      whyItMatters: {
        en: 'A clean recording right beside the hive wall or entrance gives reliable early warnings without false alarms.',
        sw: 'Rekodi safi karibu na ukuta au mlango wa mzinga hutoa tahadhari za kweli bila hofu isiyo ya lazima.',
      },
      steps: {
        en: [
          'Hold the phone microphone 10–15 cm from the hive entrance or press gently against the side wall of the brood box.',
          'Shield the microphone from wind with your hand and stay quiet for 10 full seconds.',
        ],
        sw: [
          'Shika kipaza sauti cha simu sentimita 10–15 kutoka mlangoni au kiegemeze taratibu kwenye ukuta wa mzinga.',
          'Kinga upepo kwa mkono na kaa kimya kwa sekunde 10 kamili.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Wind shielded from phone microphone',
          'Phone held steady for at least 10 seconds',
        ],
        sw: [
          'Upepo umekingwa kwenye simu',
          'Simu imeshikwa tulivu kwa angalau sekunde 10',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT tap or knock the hive repeatedly while recording.',
        ],
        sw: [
          'USIGONGEGONGE mzinga wakati unarekodi sauti.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(Math.min(0.4, prob)),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Record again', sw: 'Rekodi tena' },
        actionType: 'record_audio',
      },
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'beesound',
    };
  }

  // Healthy / calm default
  return {
    id: 'acoustic-healthy',
    category: 'acoustic_signal',
    urgency: 'routine_clear',
    urgencyLabel: URGENCY_LABELS.routine_clear,
    headline: {
      en: 'Calm, steady hive buzz — colony sounds healthy',
      sw: 'Mvumo tulivu na thabiti — kundi linasikika lina afya',
    },
    whatBeesAreSignaling: {
      en: 'The colony produces a steady, gentle hum with no signs of queenless roaring, swarming pitch, or robbing fights.',
      sw: 'Kundi linatoa mvumo tulivu na thabiti bila dalili za kukosa malkia, kugawanyika au mapigano.',
    },
    whyItMatters: {
      en: 'A calm buzz confirms the queen is active and the workforce is focused on brood care and foraging.',
      sw: 'Mvumo tulivu unathibitisha malkia yupo kazini na nyuki wanaendelea na malezi ya mabuu na kutafuta chakula.',
    },
    steps: {
      en: [
        'Save this recording as your hive’s healthy baseline and continue routine 14-day checks.',
      ],
      sw: [
        'Hifadhi rekodi hii kama kumbukumbu ya afya ya mzinga na endelea na ukaguzi wa kawaida kila siku 14.',
      ],
    },
    inspectionChecklist: {
      en: [
        'Confirm steady flight and pollen coming in at the entrance',
      ],
      sw: [
        'Hakikisha nyuki wanaruka vizuri na kuleta chavua mlangoni',
      ],
    },
    doNotDo: {
      en: [
        'No intervention needed — let the colony work undisturbed.',
      ],
      sw: [
        'Hakuna hatua ya haraka inayohitajika — waache nyuki waendelee na kazi.',
      ],
    },
    confidencePlain: makeConfidenceLocalized(Math.max(0.75, prob)),
    confidenceScore: prob,
    sensorsConnected: false,
    technicalDetails: techDetails,
    sourceEngine: 'beesound',
  };
}

/**
 * Satellite Forage, Bloom & Drought Playbook Builder.
 * Strictly honors zero-fabrication when satellite imagery is awaiting clear skies.
 */
export function buildSatelliteForagePlaybook(params: SatelliteForageParams): ActionPlaybook {
  const status = (params.status || '').toLowerCase().trim();
  const dearth = (params.dearthRisk || '').toLowerCase().trim();
  const drought = (params.droughtStatus || '').toLowerCase().trim();
  const bloom = (params.bloomPhase || '').toLowerCase().trim();
  const countyLabel = params.county ? ` around ${params.county}` : '';
  const countyLabelSw = params.county ? ` karibu na ${params.county}` : '';

  const techDetails: PlaybookTechnicalDetail[] = [
    { label: 'Satellite status', value: params.status || 'unknown' },
  ];
  if (typeof params.ndvi === 'number' && Number.isFinite(params.ndvi)) {
    techDetails.push({ label: 'Vegetation vigor (NDVI)', value: params.ndvi.toFixed(2) });
  }
  if (typeof params.ndmi === 'number' && Number.isFinite(params.ndmi)) {
    techDetails.push({ label: 'Plant moisture (NDMI)', value: params.ndmi.toFixed(2) });
  }
  if (params.dearthRisk) {
    techDetails.push({ label: 'Forage dearth risk', value: params.dearthRisk });
  }
  if (params.bloomPhase) {
    techDetails.push({ label: 'Bloom phase', value: params.bloomPhase });
  }
  if (params.county) {
    techDetails.push({ label: 'Area', value: params.county });
  }

  // Zero-fabrication guard when clear imagery is unavailable
  const isValid =
    status === 'valid' || status === 'ok' || status === 'ready' || status === 'active';
  if (!isValid) {
    return {
      id: 'satellite-forage-awaiting',
      category: 'forage_dearth',
      urgency: 'watch_week',
      urgencyLabel: URGENCY_LABELS.watch_week,
      headline: {
        en: `Waiting for a clear sky satellite view${countyLabel} — check nearby flowers on foot`,
        sw: `Tunasubiri picha wazi ya setilaiti${countyLabelSw} — kagua maua jirani kwa macho`,
      },
      whatBeesAreSignaling: {
        en: 'Cloud cover or a pending satellite pass means fresh landscape greenery data is still updating. BeeYield never guesses missing satellite readings.',
        sw: 'Mawingu au picha mpya ya setilaiti bado inasubiriwa, kwa hivyo BeeYield haibahatishi hali ya mimea.',
      },
      whyItMatters: {
        en: 'Walking 200 m around your apiary tells you right away whether acacia, sunflower, fruit trees, or wildflowers are currently blooming.',
        sw: 'Kutembea mita 200 karibu na mizinga hukuonyesha mara moja kama miti na maua yana nekta sasa.',
      },
      steps: {
        en: [
          'Check nearby trees and crops for open blossoms and watch whether returning bees carry bright pollen pellets on their hind legs.',
          'Heft two hives from the back to confirm honey reserves feel heavy.',
        ],
        sw: [
          'Kagua miti na mazao ya karibu kuona maua yaliyochanua na angalia kama nyuki wanarudi na chavua miguuni.',
          'Inua mizinga miwili nyuma kidogo kuhakikisha akiba ya asali bado ni nzito.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Pollen pellets visible on returning foragers',
          'Clean drinking water available within 20 m',
        ],
        sw: [
          'Chavua inaonekana kwenye miguu ya nyuki wanaorudi',
          'Maji safi ya kunywa yapo ndani ya mita 20',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT spray pesticides on blooming trees or crops while bees are foraging.',
        ],
        sw: [
          'USINYUNYIZIE dawa za kuua wadudu kwenye miti au mazao yenye maua nyuki wanapotafuta chakula.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(0.35),
      confidenceScore: 0.35,
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'satellite-eo',
    };
  }

  const highDearth =
    dearth === 'high' ||
    dearth === 'severe' ||
    drought.includes('high') ||
    drought.includes('severe') ||
    drought.includes('drought') ||
    (typeof params.ndmi === 'number' && params.ndmi < 0) ||
    (typeof params.ndvi === 'number' && params.ndvi < 0.28);

  if (highDearth) {
    return {
      id: 'satellite-forage-dearth-high',
      category: 'forage_dearth',
      urgency: 'inspect_48h',
      urgencyLabel: URGENCY_LABELS.inspect_48h,
      headline: {
        en: `Dry landscape & flower shortage${countyLabel} — check honey stores and provide water`,
        sw: `Ukame na uhaba wa maua${countyLabelSw} — kagua akiba ya asali na weka maji`,
      },
      whatBeesAreSignaling: {
        en: `Surrounding vegetation${countyLabel} is drying out with low plant moisture, meaning wild nectar and pollen are scarce for your foraging bees.`,
        sw: `Mimea inayozunguka mizinga${countyLabelSw} inakauka na ina unyevu mdogo, ikimaanisha nekta na chavua za porini ni chache.`,
      },
      whyItMatters: {
        en: 'During a dry forage dearth, colonies quickly burn through stored honey and can trigger robbing fights or absconding if unfed.',
        sw: 'Wakati wa ukame na uhaba wa maua, makundi humaliza akiba ya asali haraka na yanaweza kuanza kuibiana au kuhama mzinga.',
      },
      steps: {
        en: [
          'Inspect hives within 48 hours and check how many full frames of honey and pollen remain.',
          'Set out clean shaded water troughs with floating sticks/stones within 20 m and top them up every 2–3 days.',
          'For light hives (<2 frames of honey), feed 1:1 warm sugar syrup inside internal feeders at dusk and add pollen supplement if brood is shrinking.',
          'Shrink entrances on weaker hives to prevent robbing fights.',
        ],
        sw: [
          'Kagua mizinga ndani ya saa 48 kuona ni fremu ngapi za asali na chavua zimebaki.',
          'Weka vyombo vya maji safi kwenye kivuli vikiwa na vijiti vya kutua ndani ya mita 20 na uvijaze kila siku 2–3.',
          'Kwa mizinga myepesi (chini ya fremu 2 za asali), lisha shira ya sukari 1:1 ndani ya mzinga jioni.',
          'Punguza milango ya mizinga dhaifu kuzuia nyuki wezi.',
        ],
      },
      inspectionChecklist: {
        en: [
          'At least 2–3 frames of honey/pollen per hive confirmed',
          'Shaded clean water station filled with landing floats',
          'Hive entrances reduced on weaker colonies',
          'Ant guards refreshed (ants also forage harder in dry spells)',
        ],
        sw: [
          'Angalau fremu 2–3 za asali na chavua zimethibitishwa',
          'Maji safi kwenye kivuli yamejazwa na yana vijiti vya kutua',
          'Milango ya mizinga dhaifu imepunguzwa',
          'Vizuizi vya siafu vimeimarishwa',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT harvest surplus honey during a dearth — leave stores for the colony to survive.',
          'Do NOT leave open syrup outside where it sparks robbing across the apiary.',
          'Do NOT spray pesticides on the few remaining blooming plants while bees are foraging.',
        ],
        sw: [
          'USIVUNE asali wakati wa ukame — waachie nyuki akiba ya kuishi.',
          'USIWEKE shira ya sukari nje wazi — itasababisha nyuki kupigana na kuibiana.',
          'USINYUNYIZIE dawa kwenye maua machache yaliyobaki nyuki wanapoyatembelea.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(0.82),
      confidenceScore: 0.82,
      primaryCta: {
        label: { en: 'Plan dearth feeding', sw: 'Panga kulisha mizinga' },
        actionType: 'log_inspection',
      },
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'satellite-eo',
    };
  }

  const moderateDearth =
    dearth === 'moderate' ||
    drought.includes('moderate') ||
    (typeof params.ndmi === 'number' && params.ndmi < 0.18);

  if (moderateDearth) {
    return {
      id: 'satellite-forage-dearth-moderate',
      category: 'forage_dearth',
      urgency: 'watch_week',
      urgencyLabel: URGENCY_LABELS.watch_week,
      headline: {
        en: `Forage greenery is tapering${countyLabel} — watch honey stores this week`,
        sw: `Uoto na maua vinaanza kupungua${countyLabelSw} — fuatilia akiba ya asali wiki hii`,
      },
      whatBeesAreSignaling: {
        en: `Plants${countyLabel} are starting to dry slightly, so nectar flow may slow down over the next 1–2 weeks.`,
        sw: `Mimea${countyLabelSw} inaanza kukauka kidogo, kwa hivyo mtiririko wa nekta unaweza kupungua ndani ya wiki 1–2 zijazo.`,
      },
      whyItMatters: {
        en: 'Planning ahead lets you finish honey harvesting cleanly while leaving safe reserves before dry weather peaks.',
        sw: 'Kupanga mapema hukuwezesha kuvuna kwa busara huku ukiacha akiba salama kabla ya kiangazi.',
      },
      steps: {
        en: [
          'Heft hives this week to spot lighter colonies early.',
          'Keep clean water stations active and consider moving hives closer to irrigated crops or riverine trees if dry weather continues.',
        ],
        sw: [
          'Inua mizinga kidogo wiki hii kubaini mizinga myepesi mapema.',
          'Weka maji safi na fikiria kuhamisha mizinga karibu na mazao ya umwagiliaji au miti ya kando ya mto ukame ukiendelea.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Check honey stores in weaker hives',
          'Confirm nearby water troughs remain full',
        ],
        sw: [
          'Kagua akiba ya asali kwenye mizinga dhaifu',
          'Hakikisha maji ya nyuki hayajakauka',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT strip hives completely bare if you harvest honey this week.',
        ],
        sw: [
          'USIVUNE mizinga yote bila kuacha akiba ya chakula wiki hii.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(0.74),
      confidenceScore: 0.74,
      sensorsConnected: false,
      technicalDetails: techDetails,
      sourceEngine: 'satellite-eo',
    };
  }

  // Active bloom / healthy forage opportunity
  const isPeakBloom =
    bloom.includes('peak') ||
    bloom.includes('active') ||
    bloom.includes('bloom') ||
    (typeof params.ndvi === 'number' && params.ndvi >= 0.55);

  return {
    id: 'satellite-forage-good',
    category: isPeakBloom ? 'pollination' : 'forage_dearth',
    urgency: 'routine_clear',
    urgencyLabel: URGENCY_LABELS.routine_clear,
    headline: {
      en: isPeakBloom
        ? `Strong green forage & bloom window${countyLabel} — add honey supers early`
        : `Healthy surrounding greenery${countyLabel} — good foraging conditions`,
      sw: isPeakBloom
        ? `Msimu mzuri wa maua na nekta${countyLabelSw} — ongeza visanduku vya asali mapema`
        : `Uoto mzuri wa kijani${countyLabelSw} — mazingira mazuri ya nyuki kutafuta chakula`,
    },
    whatBeesAreSignaling: {
      en: `Surrounding fields and trees${countyLabel} show healthy moisture and greenery, supporting active pollen and nectar collection.`,
      sw: `Mashamba na miti inayozunguka${countyLabelSw} ina unyevu na kijani kizuri, ikisaidia nyuki kukusanya chavua na nekta kwa wingi.`,
    },
    whyItMatters: {
      en: 'Adding supers before frames fill up maximizes your honey harvest and stops strong colonies from getting honey-bound and swarming.',
      sw: 'Kuongeza visanduku vya juu kabla fremu hazijajaa huongeza mavuno ya asali na huzuia makundi yenye nguvu kubanwa na kugawanyika.',
    },
    steps: {
      en: [
        'Check super space weekly — add a fresh super once 70–80% of frames are filled.',
        'Coordinate with neighboring crop growers so any necessary spraying happens only after sunset when bees are back inside the hive.',
      ],
      sw: [
        'Kagua nafasi kwenye kisanduku cha asali kila wiki — ongeza kisanduku kipya fremu zikijaa asilimia 70–80.',
        'Wasiliana na wakulima jirani ili unyunyiziaji wowote wa dawa ufanyike baada ya jua kuzama nyuki wakiwa ndani ya mzinga.',
      ],
    },
    inspectionChecklist: {
      en: [
        'Check super frames for fresh glistening nectar and white wax capping',
        'Verify brood box is not getting honey-bound',
      ],
      sw: [
        'Kagua fremu za juu kuona nekta mpya na nta nyeupe ya kufunika asali',
        'Hakikisha kiota cha mabuu hakijazibwa na asali',
      ],
    },
    doNotDo: {
      en: [
        'NEVER spray pesticides on blooming crops while pollinators are flying (daytime flight hours).',
        'Do NOT harvest honey before at least 75–80% of cells are wax-capped (ripe and dry).',
      ],
      sw: [
        'USINYUNYIZIE KAMWE dawa kwenye mazao yenye maua nyuki wanaporuka mchana.',
        'USIVUNE asali kabla angalau asilimia 75–80 ya seli hazijafunikwa na nta.',
      ],
    },
    confidencePlain: makeConfidenceLocalized(0.84),
    confidenceScore: 0.84,
    sensorsConnected: false,
    technicalDetails: techDetails,
    sourceEngine: 'satellite-eo',
  };
}

/**
 * Watchdog & Notification Alert Playbook Builder.
 */
export function buildWatchdogAlertPlaybook(
  alertType: string,
  severity: string,
  message?: string,
  sensorsConnected?: boolean,
): ActionPlaybook {
  const hasSensors = sensorsConnected === true;
  const normType = (alertType || '').toLowerCase().trim();
  const normSev = (severity || 'warning').toLowerCase().trim();
  const urgency: UrgencyTier =
    normSev === 'critical' || normSev === 'urgent' || normSev === 'high'
      ? 'act_now_24h'
      : normSev === 'warning' || normSev === 'medium'
        ? 'inspect_48h'
        : normSev === 'info' || normSev === 'ok' || normSev === 'clear' || normSev === 'resolved'
          ? 'routine_clear'
          : 'watch_week';

  const prob =
    urgency === 'act_now_24h'
      ? 0.86
      : urgency === 'inspect_48h'
        ? 0.72
        : urgency === 'watch_week'
          ? 0.55
          : 0.85;

  const cleanMessage = message ? sanitizeFarmerText(message) : '';

  if (normType.includes('swarm')) {
    const stage = urgency === 'act_now_24h' ? 'imminent' : urgency === 'inspect_48h' ? 'prepare' : 'watch';
    return buildDualTrackPlaybook(
      'swarm',
      stage,
      prob,
      cleanMessage ? [cleanMessage] : [],
      hasSensors,
    );
  }

  if (normType.includes('abscond')) {
    const stage = urgency === 'act_now_24h' ? 'imminent' : urgency === 'inspect_48h' ? 'prepare' : 'watch';
    return buildDualTrackPlaybook(
      'absconding',
      stage,
      prob,
      cleanMessage ? [cleanMessage] : [],
      hasSensors,
    );
  }

  if (normType.includes('chalkbrood')) {
    return buildHiveAirPlaybook(
      'chalkbrood',
      prob,
      urgency === 'act_now_24h' ? 'ESCALATING_ALERT' : 'WATCH_EARLY_EXPOSURE',
      hasSensors,
    );
  }

  if (normType.includes('nosema')) {
    return buildHiveAirPlaybook(
      'nosema',
      prob,
      urgency === 'act_now_24h' ? 'ESCALATING_ALERT' : 'WATCH_EARLY_EXPOSURE',
      hasSensors,
    );
  }

  if (normType.includes('varroa')) {
    const pb = buildDominantRiskPlaybook(
      {
        condition: 'Varroa Destructor',
        score: prob,
        sources: ['Colony Watchdog'],
        severity: urgency === 'act_now_24h' ? 'Critical' : 'High',
      },
      hasSensors,
    );
    if (pb) return pb;
  }

  if (normType.includes('queen_cell')) {
    return buildFrameSensePlaybooks({
      combFound: true,
      combAreaFraction: 0.8,
      combPolygon: [],
      readablePct: 80,
      unreadPct: 20,
      reshootRecommended: false,
      reshootReason: null,
      totalCells: 100,
      cellCounts: {
        capped_worker_brood: 30,
        open_larvae: 10,
        eggs: 5,
        drone_brood: 2,
        capped_honey: 25,
        nectar: 10,
        bee_bread_pollen: 10,
        empty_cell: 8,
      },
      areaPercentages: {
        capped_worker_brood: 24,
        open_larvae: 8,
        eggs: 4,
        drone_brood: 2,
        capped_honey: 20,
        nectar: 8,
        bee_bread_pollen: 8,
        empty_cell: 6,
        unread: 20,
      },
      broodAreaPct: 38,
      reservesAreaPct: 36,
      emptyAreaPct: 6,
      droneBroodPct: 4,
      cells: [],
      queenCells: [{ x1: 0, y1: 0, x2: 0.1, y2: 0.1, kind: 'queen_cell', confidence: prob }],
      queenCellCount: 1,
      queenCupCount: 0,
      beeBoxes: [],
      totalBees: 0,
      workersCount: 0,
      dronesCount: 0,
      queenDetected: false,
      indicators: {
        eggsPresent: true,
        broodPresent: true,
        droneBroodPresent: false,
        reservesPresent: true,
        queenCellsPresent: true,
      },
      aiEnhanced: true,
    })[0];
  }

  if (normType.includes('queen')) {
    return buildAcousticPlaybook('queenless', prob, cleanMessage ? { note: cleanMessage } : undefined);
  }

  if (normType.includes('robbing')) {
    return buildAcousticPlaybook('robbing', prob, cleanMessage ? { note: cleanMessage } : undefined);
  }

  if (normType.includes('chill') || normType.includes('cold')) {
    const pb = buildDominantRiskPlaybook(
      {
        condition: 'Brood Chill',
        score: prob,
        sources: ['Colony Watchdog'],
        severity: urgency === 'act_now_24h' ? 'Critical' : 'High',
      },
      hasSensors,
    );
    if (pb) return pb;
  }

  if (normType.includes('heat') || normType.includes('temp_high')) {
    const pb = buildDominantRiskPlaybook(
      {
        condition: 'Heat Stress',
        score: prob,
        sources: ['Colony Watchdog'],
        severity: urgency === 'act_now_24h' ? 'Critical' : 'High',
      },
      hasSensors,
    );
    if (pb) return pb;
  }

  if (normType.includes('weight_drop') || normType.includes('exodus')) {
    return {
      id: 'watchdog-weight-drop',
      category: 'swarming',
      urgency: 'act_now_24h',
      urgencyLabel: URGENCY_LABELS.act_now_24h,
      headline: {
        en: 'Sudden hive weight drop — check for swarm departure, robbing, or disturbance today',
        sw: 'Uzito wa mzinga umeshuka ghafla — kagua kugawanyika, wizi au usumbufu leo',
      },
      whatBeesAreSignaling: {
        en:
          cleanMessage ||
          'The hive lost noticeable weight quickly, which usually happens when a swarm leaves, bees abscond, or the hive is raided/disturbed.',
        sw: 'Mzinga umepungua uzito ghafla, jambo linalotokea nyuki wanapogawanyika, kuhama, kuibiwa asali au kusumbuliwa.',
      },
      whyItMatters: {
        en: 'Checking the same day lets you catch a hanging swarm nearby or stop robbing/predator damage before the colony is lost.',
        sw: 'Kukagua siku hiyohiyo hukuwezesha kukamata kundi linaloning’inia karibu au kusimamisha wizi kabla kundi halijapotea.',
      },
      steps: {
        en: [
          'Check nearby trees and bushes within 50 m for a hanging swarm cluster.',
          'Inspect the hive stand, lid, and entrance for tipping, honey-badger/animal damage, robbing, or empty comb.',
          'Check inside: if healthy brood and queen cells remain, a swarm left; if comb is deserted and light, protect empty comb from wax moths.',
        ],
        sw: [
          'Tafuta kwenye miti na vichaka ndani ya mita 50 kuona kundi la nyuki linaloning’inia.',
          'Kagua stendi, kifuniko na mlango kuona kama mzinga umeangushwa, umevamiwa na wanyama au wezi.',
          'Kagua ndani: kama mabuu na seli za malkia bado zipo, kundi limegawanyika; kama mzinga ni tupu, hifadhi masega yasiingiliwe na nondo wa nta.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Nearby trees checked for a resting swarm cluster',
          'Hive lid, straps, and stand checked for disturbance',
          'Inside frames checked for brood, adult bee cover, and food stores',
        ],
        sw: [
          'Miti ya karibu imekaguliwa kuona kundi la nyuki',
          'Kifuniko na stendi vimekaguliwa kuona usumbufu',
          'Fremu za ndani zimekaguliwa kuona mabuu, nyuki na chakula',
        ],
      },
      doNotDo: {
        en: [
          'Do NOT leave empty wax combs sitting inside an abandoned hive — wax moths will ruin them within days.',
        ],
        sw: [
          'USIACHE masega matupu ndani ya mzinga uliohama — nondo wa nta watayaharibu ndani ya siku chache.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(prob),
      confidenceScore: prob,
      primaryCta: {
        label: { en: 'Log weight-drop check', sw: 'Rekodi ukaguzi wa uzito' },
        actionType: 'log_inspection',
      },
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Alert type', value: alertType },
        { label: 'Severity', value: severity },
      ],
      sourceEngine: 'watchdog',
    };
  }

  if (normType.includes('forage') || normType.includes('weather') || normType.includes('dearth')) {
    return buildSatelliteForagePlaybook({
      status: 'valid',
      dearthRisk: urgency === 'act_now_24h' || urgency === 'inspect_48h' ? 'high' : 'moderate',
    });
  }

  if (normType.includes('pollination') || normType.includes('spray')) {
    return {
      id: 'watchdog-pollination-spray-lock',
      category: 'pollination',
      urgency: 'act_now_24h',
      urgencyLabel: URGENCY_LABELS.act_now_24h,
      headline: {
        en: 'Bees are actively pollinating — hold all crop spraying until after sunset',
        sw: 'Nyuki wanachavusha kwa wingi — simamisha unyunyiziaji wa dawa hadi baada ya jua kuzama',
      },
      whatBeesAreSignaling: {
        en:
          cleanMessage ||
          'Heavy bee flight is underway between your hives and blooming crops right now.',
        sw: 'Nyuki wengi wanaruka kati ya mizinga yako na mazao yenye maua sasa hivi.',
      },
      whyItMatters: {
        en: 'Spraying insecticides or fungicides while bees are on open flowers kills field foragers and contaminates hive pollen.',
        sw: 'Kunyunyizia dawa wakati nyuki wako kwenye maua huua nyuki wafanyakazi na kuchafua chavua mzingani.',
      },
      steps: {
        en: [
          'Pause all pesticide spraying on blooming blocks until dusk when bees return inside the hive.',
          'Alert farm workers or neighboring growers that pollinators are actively foraging.',
          'Keep clean water away from spray drift zones.',
        ],
        sw: [
          'Simamisha unyunyiziaji wote wa dawa kwenye mashamba yenye maua hadi jioni nyuki warudi mzingani.',
          'Wajulishe wafanyakazi wa shamba na majirani kuwa nyuki wanachavusha sasa.',
          'Weka maji ya nyuki mbali na maeneo ya upepo wa dawa.',
        ],
      },
      inspectionChecklist: {
        en: [
          'Confirm spray schedule is moved to post-sunset hours',
          'Confirm hive water troughs are covered or well clear of spray drift',
        ],
        sw: [
          'Hakikisha ratiba ya kunyunyizia dawa imesogezwa hadi baada ya jua kuzama',
          'Hakikisha maji ya nyuki yako mbali na dawa',
        ],
      },
      doNotDo: {
        en: [
          'NEVER spray pesticides while pollinators are flying or directly onto open blooms.',
        ],
        sw: [
          'USINYUNYIZIE KAMWE dawa za wadudu nyuki wanaporuka au moja kwa moja kwenye maua yaliyofunguka.',
        ],
      },
      confidencePlain: makeConfidenceLocalized(0.9),
      confidenceScore: 0.9,
      sensorsConnected: hasSensors,
      technicalDetails: [
        { label: 'Alert type', value: alertType },
        { label: 'Severity', value: severity },
      ],
      sourceEngine: 'watchdog',
    };
  }

  // Generic watchdog alert fallback (100% sanitized)
  const readableType = humanizeAlertMetric(alertType, 'en') || 'Hive check alert';
  const readableTypeSw = humanizeAlertMetric(alertType, 'sw') || 'Tahadhari ya ukaguzi wa mzinga';

  return {
    id: `watchdog-${normType.replace(/[^a-z0-9]+/g, '-') || 'general'}`,
    category: 'routine',
    urgency,
    urgencyLabel: URGENCY_LABELS[urgency],
    headline: {
      en: `${readableType} — inspect your hive and confirm`,
      sw: `${readableTypeSw} — kagua mzinga wako kuthibitisha`,
    },
    whatBeesAreSignaling: {
      en:
        cleanMessage ||
        'A noticeable change was picked up in this hive compared to its normal pattern.',
      sw:
        cleanMessage ||
        'Mabadiliko yasiyo ya kawaida yameonekana kwenye mzinga huu ukilinganisha na hali yake ya kawaida.',
    },
    whyItMatters: {
      en: 'A quick physical check keeps small hive issues from growing into colony loss.',
      sw: 'Ukaguzi wa haraka huzuia matatizo madogo kukua na kusababisha hasara ya kundi.',
    },
    steps: {
      en: [
        'Watch the hive entrance for 2 minutes to check flight strength and pollen coming in.',
        'Open gently if needed to check brood, food stores, and pests, then log what you see.',
      ],
      sw: [
        'Angalia mlango wa mzinga kwa dakika 2 kuona nguvu ya nyuki na chavua inayoletwa.',
        'Fungua taratibu ukihitaji kukagua mabuu, chakula na wadudu, kisha rekodi ulichoona.',
      ],
    },
    inspectionChecklist: {
      en: [
        'Check entrance activity and hive stand for ants',
        'Confirm brood warmth and adequate honey stores',
      ],
      sw: [
        'Kagua mwendo mlangoni na stendi kuona siafu',
        'Thibitisha joto la kiota na akiba ya asali',
      ],
    },
    doNotDo: {
      en: [
        'Do NOT treat or requeen before verifying inside the hive.',
      ],
      sw: [
        'USITOE dawa wala kubadilisha malkia kabla ya kuthibitisha ndani ya mzinga.',
      ],
    },
    confidencePlain: makeConfidenceLocalized(prob),
    confidenceScore: prob,
    primaryCta: {
      label: { en: 'Log inspection', sw: 'Rekodi ukaguzi' },
      actionType: 'log_inspection',
    },
    sensorsConnected: hasSensors,
    technicalDetails: [
      { label: 'Alert type', value: alertType },
      { label: 'Severity', value: severity },
    ],
    sourceEngine: 'watchdog',
  };
}
