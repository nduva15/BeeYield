export const PLAIN_ENGLISH = {
  casing: {
    heading: 'Title Case',
    helperText: 'Sentence case',
  },
  bannedJargon: [
    'kernel',
    'telemetry',
    'registry',
    'protocol',
    'synthesis',
    'dossier',
    'vector',
    'orbital',
    'neural',
    'nominal',
  ],
  tokenPatterns: ['ALL_CAPS_WITH_UNDERSCORES', 'NODE_*', 'KEY_LIKE_LABELS'],
} as const;

/**
 * Tokens that must never appear raw in farmer-facing UI copy or recommendations.
 * Covers backend/ML enum names, DSP/statistical shorthand, and internal dev/ops tokens.
 */
export const BANNED_FARMER_JARGON = [
  // Existing plain-English banned jargon
  'kernel',
  'telemetry',
  'registry',
  'protocol',
  'synthesis',
  'dossier',
  'vector',
  'orbital',
  'neural',
  'nominal',
  // Raw status & track enums
  'SWARM_REPRODUCTIVE',
  'ABSCOND_STRESS',
  'ESCALATING_ALERT',
  'WATCH_EARLY_EXPOSURE',
  'CONFIRMED_RECOVERY',
  'HEALTHY_BASELINE',
  'QUEEN_MISSING',
  'LOW_ACTIVITY',
  // DSP / statistical / biological shorthand
  'η_health',
  'T_P10',
  'T_P5',
  'T_P25',
  'H_P90',
  'VOC z=',
  'Gas z=',
  'condensation_margin_c',
  'LOHO',
  'STFT',
  'MFCC',
  'WCRAW',
  'PCEN',
  'HNR',
  'PR-AUC',
  'mAP@50',
  // Dev / ops / infrastructure tokens
  'PRD-16',
  'PRD-05',
  'PRD-01',
  'ONNX',
  'CDSE_CLIENT_ID',
  'sensors_connected',
  '0 * * * *',
  'JsonLogic',
  'RBAC',
  'sha256',
  'tta_views',
  'cnpg_rw_configured',
] as const;

export type BannedFarmerJargonToken = (typeof BANNED_FARMER_JARGON)[number];

const ACRONYM_RE = /^[A-Z0-9]{1,4}$/;

const TOKEN_PLAIN_TRANSLATIONS: Record<string, { en: string; sw: string }> = {
  SWARM_REPRODUCTIVE: {
    en: 'colony preparing to swarm',
    sw: 'nyuki wanajiandaa kugawanyika',
  },
  ABSCOND_STRESS: {
    en: 'colony stressed and at risk of abandoning the hive',
    sw: 'nyuki wana msongo na wanaweza kuhama mzinga',
  },
  ESCALATING_ALERT: {
    en: 'rising warning over multiple days',
    sw: 'onyo linaloongezeka kwa siku kadhaa',
  },
  WATCH_EARLY_EXPOSURE: {
    en: 'early watch sign',
    sw: 'dalili ya mapema ya kuchunguza',
  },
  CONFIRMED_RECOVERY: {
    en: 'confirmed recovery',
    sw: 'kupona kulikothibitishwa',
  },
  HEALTHY_BASELINE: {
    en: 'normal healthy hive range',
    sw: 'hali ya kawaida yenye afya',
  },
  QUEEN_MISSING: {
    en: 'possible missing queen',
    sw: 'huenda malkia hayupo',
  },
  LOW_ACTIVITY: {
    en: 'quiet hive activity',
    sw: 'shughuli ndogo mzingani',
  },
  'η_health': {
    en: 'colony pollination strength',
    sw: 'nguvu ya uchavushaji ya kundi',
  },
  T_P10: {
    en: 'coolest brood-nest temperature',
    sw: 'joto la chini zaidi la kiota cha mabuu',
  },
  T_P5: {
    en: 'lowest brood-nest temperature',
    sw: 'joto la chini kabisa la kiota',
  },
  T_P25: {
    en: 'lower brood-nest temperature',
    sw: 'joto la chini la kiota cha mabuu',
  },
  H_P90: {
    en: 'peak hive humidity',
    sw: 'unyevunyevu wa juu zaidi mzingani',
  },
  'VOC z=': {
    en: 'hive air odor shift',
    sw: 'mabadiliko ya harufu ya hewa mzingani',
  },
  'Gas z=': {
    en: 'hive air quality shift',
    sw: 'mabadiliko ya ubora wa hewa mzingani',
  },
  condensation_margin_c: {
    en: 'dampness / condensation risk margin',
    sw: 'hatari ya unyevu kuganda mzingani',
  },
  LOHO: {
    en: 'cross-hive field test',
    sw: 'majaribio ya mizinga tofauti',
  },
  STFT: {
    en: 'hive sound pattern',
    sw: 'mpangilio wa sauti ya nyuki',
  },
  MFCC: {
    en: 'hive sound tone',
    sw: 'toni ya sauti ya nyuki',
  },
  WCRAW: {
    en: 'daily hive weight change',
    sw: 'mabadiliko ya uzito wa mzinga kwa siku',
  },
  PCEN: {
    en: 'sound clarity filter',
    sw: 'kichujio cha sauti',
  },
  HNR: {
    en: 'buzz clarity',
    sw: 'uwazi wa sauti ya nyuki',
  },
  'PR-AUC': {
    en: 'detection reliability',
    sw: 'uhakika wa utambuzi',
  },
  'mAP@50': {
    en: 'photo detection accuracy',
    sw: 'usahihi wa utambuzi wa picha',
  },
  'PRD-16': {
    en: 'colony alert system',
    sw: 'mfumo wa tahadhari ya mzinga',
  },
  'PRD-05': {
    en: 'swarm and absconding monitor',
    sw: 'kifuatiliaji cha kugawanyika na kuhama',
  },
  'PRD-01': {
    en: 'photo quality check',
    sw: 'ukaguzi wa ubora wa picha',
  },
  ONNX: {
    en: 'on-device photo detector',
    sw: 'kitambuzi cha picha kwenye kifaa',
  },
  CDSE_CLIENT_ID: {
    en: 'satellite connection',
    sw: 'muunganisho wa setilaiti',
  },
  sensors_connected: {
    en: 'live hive sensors linked',
    sw: 'sensa za mzinga zimeunganishwa',
  },
  '0 * * * *': {
    en: 'every hour',
    sw: 'kila saa',
  },
  JsonLogic: {
    en: 'care rules',
    sw: 'kanuni za matunzo',
  },
  RBAC: {
    en: 'team permissions',
    sw: 'ruhusa za timu',
  },
  sha256: {
    en: 'verified record',
    sw: 'rekodi iliyothibitishwa',
  },
  tta_views: {
    en: 'multi-angle photo checks',
    sw: 'ukaguzi wa picha kwa pembe nyingi',
  },
  cnpg_rw_configured: {
    en: 'cloud storage ready',
    sw: 'hifadhi ya wingu iko tayari',
  },
};

export function humanizeKeyLabel(input?: string) {
  const label = (input || '').trim();
  if (!label) return '';

  const looksLikeKey =
    label.includes('_') || (/^[A-Z0-9\s-]+$/.test(label) && label.toUpperCase() === label);
  if (!looksLikeKey) return label;

  const rawWords = label
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((w) => w.trim());

  const replacements: Record<string, string> = {
    // Common BeeYield token words -> plain equivalents
    KERNEL: 'System',
    TELEMETRY: 'Metrics',
    REGISTRY: 'List',
    PROTOCOL: 'Settings',
    SYNTHESIS: 'Summary',
    DOSSIER: 'Profile',
    VECTOR: 'Trend',
    ORBITAL: 'Advanced',
    NEURAL: 'Assistant',
    NOMINAL: 'OK',

    // Common UI token prefixes
    NO: 'No',
    SELECT: 'Select',
  };

  const words = rawWords.map((w) => {
    const upper = w.toUpperCase();
    if (replacements[upper]) return replacements[upper];
    if (ACRONYM_RE.test(w)) return upper;
    const lower = w.toLowerCase();
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });

  return words.join(' ');
}

export function sentenceCase(input?: string) {
  const s = (input || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Translate a single technical token or enum into plain English or Kiswahili.
 */
export function translateTechnicalToken(token: string, locale: 'en' | 'sw' = 'en'): string {
  const trimmed = (token || '').trim();
  if (!trimmed) return '';

  if (TOKEN_PLAIN_TRANSLATIONS[trimmed]) {
    return TOKEN_PLAIN_TRANSLATIONS[trimmed][locale];
  }

  const upperKey = Object.keys(TOKEN_PLAIN_TRANSLATIONS).find(
    (k) => k.toLowerCase() === trimmed.toLowerCase(),
  );
  if (upperKey) {
    return TOKEN_PLAIN_TRANSLATIONS[upperKey][locale];
  }

  return humanizeKeyLabel(trimmed);
}

/**
 * Checks whether farmer-facing copy contains any banned internal/DSP/ML jargon tokens.
 * Returns the list of matched banned tokens (empty array when clean).
 */
export function containsBannedFarmerJargon(input: string): string[] {
  if (!input) return [];
  const lower = input.toLowerCase();
  const matched: string[] = [];

  for (const token of BANNED_FARMER_JARGON) {
    const tokenLower = token.toLowerCase();
    // Use word boundary matching for short alphabetic tokens so "vector" doesn't match unrelated substrings
    if (/^[a-z]+$/i.test(token)) {
      const re = new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (re.test(input)) matched.push(token);
    } else if (lower.includes(tokenLower)) {
      matched.push(token);
    }
  }

  return matched;
}

/**
 * Strips or translates raw enums, statistical shorthand, DSP/ML acronyms, and dev/cron
 * tokens from strings before rendering to beekeepers in Field View.
 */
export function sanitizeFarmerText(input: string): string {
  if (!input) return '';
  let text = String(input);

  // 1. Replace structured statistical expressions before token-level pass
  text = text
    .replace(/\bT_?P10\s*=\s*([+-]?\d+(?:\.\d+)?)\s*°?C/gi, 'coolest brood temperature $1°C')
    .replace(/\bT_?P5\s*=\s*([+-]?\d+(?:\.\d+)?)\s*°?C/gi, 'lowest brood temperature $1°C')
    .replace(/\bT_?P25\s*=\s*([+-]?\d+(?:\.\d+)?)\s*°?C/gi, 'lower brood temperature $1°C')
    .replace(/\bH_?P90\s*=?\s*(\d+(?:\.\d+)?)%/gi, 'peak hive humidity $1%')
    .replace(/\bP90\s+humidity\s+(\d+(?:\.\d+)?)%/gi, 'peak hive humidity $1%')
    .replace(/\bVOC\s*z\s*=\s*[+-]?\d+(?:\.\d+)?/gi, 'unusual hive air odor')
    .replace(/\bGas\s*z\s*=\s*[+-]?\d+(?:\.\d+)?/gi, 'hive air quality shift')
    .replace(/\bcondensation_margin_c\s*=?\s*([+-]?\d+(?:\.\d+)?)?/gi, 'dampness risk margin')
    .replace(/\bsensors_connected\s*:\s*false\b/gi, 'no live hive sensors connected yet')
    .replace(/\bsensors_connected\s*:\s*true\b/gi, 'live hive sensors connected')
    .replace(/\b0\s+\*\s+\*\s+\*\s+\*/g, 'every hour')
    .replace(/\bP5\/P10\/P25\b/gi, 'daily brood temperature range')
    .replace(/η_health/g, 'colony pollination strength');

  // 2. Replace exact known technical tokens
  const orderedTokens: Array<[RegExp, string]> = [
    [/\bSWARM_REPRODUCTIVE\b/g, 'colony preparing to swarm'],
    [/\bABSCOND_STRESS\b/g, 'colony at risk of abandoning the hive'],
    [/\bESCALATING_ALERT\b/g, 'rising multi-day warning'],
    [/\bWATCH_EARLY_EXPOSURE\b/g, 'early watch sign'],
    [/\bCONFIRMED_RECOVERY\b/g, 'confirmed recovery'],
    [/\bHEALTHY_BASELINE\b/g, 'healthy normal range'],
    [/\bQUEEN_MISSING\b/g, 'possible missing queen'],
    [/\bLOW_ACTIVITY\b/g, 'quiet hive activity'],
    [/\bCDSE_CLIENT_ID\b/g, 'satellite connection'],
    [/\bsensors_connected\b/g, 'live hive sensor connection'],
    [/\bPRD-16\b/gi, 'colony alert system'],
    [/\bPRD-05\b/gi, 'swarm and absconding monitor'],
    [/\bPRD-01\b/gi, 'photo quality check'],
    [/\bWCRAW\b/g, 'daily hive weight trend'],
    [/\bLOHO\b/g, 'cross-hive field test'],
    [/\bSTFT\b/g, 'hive sound pattern'],
    [/\bMFCC\b/g, 'hive sound tone'],
    [/\bONNX\b/g, 'on-device photo detector'],
    [/\bPCEN\b/g, 'sound clarity filter'],
    [/\bHNR\b/g, 'buzz clarity'],
    [/\bPR-AUC\b/gi, 'detection reliability'],
    [/mAP@50/gi, 'photo detection accuracy'],
    [/\bJsonLogic\b/gi, 'care rules'],
    [/\bRBAC\b/g, 'team permissions'],
    [/\bsha256\b/gi, 'verified record'],
    [/\btta_views\b/gi, 'multi-angle photo checks'],
    [/\bcnpg_rw_configured\b/gi, 'cloud storage ready'],
    [/\bT_P10\b/g, 'coolest brood temperature'],
    [/\bT_P5\b/g, 'lowest brood temperature'],
    [/\bT_P25\b/g, 'lower brood temperature'],
    [/\bH_P90\b/g, 'peak hive humidity'],
    [/\bVOC z=/gi, 'hive air odor shift '],
    [/\bGas z=/gi, 'hive air quality shift '],
    [/\btelemetry\b/gi, 'hive readings'],
    [/\bnominal\b/gi, 'normal'],
    [/\bkernel\b/gi, 'system'],
    [/\bregistry\b/gi, 'list'],
    [/\bprotocol\b/gi, 'care guide'],
    [/\bsynthesis\b/gi, 'summary'],
    [/\bdossier\b/gi, 'profile'],
    [/\bvector\b/gi, 'trend'],
    [/\borbital\b/gi, 'satellite'],
    [/\bneural\b/gi, 'assistant'],
  ];

  for (const [pattern, replacement] of orderedTokens) {
    text = text.replace(pattern, replacement);
  }

  // 3. Humanize any remaining ALL_CAPS_WITH_UNDERSCORES enum tokens (min 2 segments)
  text = text.replace(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g, (match) =>
    humanizeKeyLabel(match).toLowerCase(),
  );

  // 4. Normalize whitespace and clean dangling punctuation
  return text.replace(/\s{2,}/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').trim();
}

/**
 * Turns a 0..1 calibrated confidence score into clear, honest field guidance.
 */
export function formatConfidencePlain(confidence: number, locale: 'en' | 'sw' = 'en'): string {
  const c = Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0;
  if (c >= 0.85) {
    return locale === 'sw'
      ? 'Uhakika wa juu — ishara zinaendana wazi, kagua mzinga haraka'
      : 'High confidence — clear hive signal, worth acting promptly';
  }
  if (c >= 0.65) {
    return locale === 'sw'
      ? 'Uhakika wa wastani — kagua ndani ya mzinga kuthibitisha'
      : 'Moderate confidence — open and check inside the hive to confirm';
  }
  if (c >= 0.45) {
    return locale === 'sw'
      ? 'Dalili ya mapema — thibitisha kwa kukagua mzinga kabla ya kuchukua hatua kubwa'
      : 'Early hint — confirm inside the hive before making big changes';
  }
  return locale === 'sw'
    ? 'Ishara haijathibitishwa — kagua mzinga moja kwa moja kwanza'
    : 'Uncertain signal — check the hive directly before treating';
}
