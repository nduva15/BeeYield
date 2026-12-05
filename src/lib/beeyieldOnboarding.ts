export type BeeYieldOnboardingStep =
  | 'profile'
  | 'role'
  | 'apiary'
  | 'hive'
  | 'harvest'
  | 'device';

export type BeeYieldUserOccupation =
  | 'farmer'
  | 'apiarist'
  | 'pollination';

export type BeeYieldUserRoleType =
  | BeeYieldUserOccupation
  | 'commercial_pollinator'
  | 'researcher'
  | 'buyer_partner';

export const normalizeBeeYieldOccupation = (
  value?: string | null
): BeeYieldUserOccupation | '' => {
  const raw = (value || '').trim().toLowerCase();
  if (raw === 'farmer') return 'farmer';
  if (raw === 'apiarist' || raw === 'beekeeper') return 'apiarist';
  if (raw === 'pollination' || raw === 'commercial_pollinator' || raw === 'pollinator') {
    return 'pollination';
  }
  return '';
};

export const formatBeeYieldOccupation = (value?: string | null): string => {
  const normalized = normalizeBeeYieldOccupation(value);
  if (normalized === 'farmer') return 'Farmer';
  if (normalized === 'apiarist') return 'Apiarist';
  if (normalized === 'pollination') return 'Pollination';
  const raw = (value || '').trim();
  if (!raw) return '';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
};

export interface BeeYieldOnboardingProfile {
  fullName: string;
  phone: string;
  country: string;
  region: string;
  farmName?: string;
  details?: string;
  occupation: BeeYieldUserOccupation;
  userRoleType: BeeYieldUserRoleType;
  heardFrom: string;
  heardFromOther?: string;
  updatedAt?: string;
}

export interface BeeYieldOnboardingState {
  step: BeeYieldOnboardingStep;
  email?: string;
  createdAt?: string;
  apiaryId?: string;
  apiaryName?: string;
  hiveId?: string;
  hiveCode?: string;
  profileSaved?: boolean;
  roleSaved?: boolean;
}

export interface BeeYieldDashboardTarget {
  tab: string;
  action: string;
}

export const ONBOARDING_STEP_ORDER: BeeYieldOnboardingStep[] = [
  'profile',
  'role',
  'apiary',
  'hive',
  'harvest',
  'device',
];

const STORAGE_KEY = 'beeyieldPendingOnboarding';
const PROFILE_STORAGE_PREFIX = 'beeyield_onboarding_profile_';
const MAX_ONBOARDING_AGE_MS = 1000 * 60 * 60 * 24 * 7;

/**
 * Onboarding Cutoff: Existing accounts created before October 11, 2026 18:15:00 UTC
 * are treated as existing clients and are not forced through the new-user wizard.
 */
export const BEE_YIELD_ONBOARDING_CUTOFF_MS = new Date('2026-10-11T18:15:00Z').getTime();

const VALID_STEPS = new Set<string>(ONBOARDING_STEP_ORDER);

const normalizeEmail = (value?: string | null) => value?.trim().toLowerCase() || '';

const isFreshOnboardingState = (createdAt?: string) => {
  if (!createdAt) return true;
  const createdAtMs = new Date(createdAt).getTime();
  if (Number.isNaN(createdAtMs)) return false;
  return Date.now() - createdAtMs <= MAX_ONBOARDING_AGE_MS;
};

export const saveBeeYieldOnboardingProfile = (
  userId: string,
  profile: BeeYieldOnboardingProfile
) => {
  try {
    localStorage.setItem(
      `${PROFILE_STORAGE_PREFIX}${userId}`,
      JSON.stringify({
        ...profile,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage errors
  }
};

export const getBeeYieldOnboardingProfile = (
  userId?: string | null
): BeeYieldOnboardingProfile | null => {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(`${PROFILE_STORAGE_PREFIX}${userId}`);
    if (!raw) return null;
    return JSON.parse(raw) as BeeYieldOnboardingProfile;
  } catch {
    return null;
  }
};

export const isBeeYieldNewSignup = (
  user?: { id?: string; created_at?: string; user_metadata?: Record<string, any> } | null,
  userEmail?: string | null
): boolean => {
  if (!user || !user.id) return false;

  // Completed via metadata or localStorage
  if (
    user.user_metadata?.onboarding_completed === true ||
    localStorage.getItem(`beeyield_onboarding_completed_${user.id}`) === 'true' ||
    localStorage.getItem(`beeyield_onboarding_dismissed_${user.id}`) === 'true'
  ) {
    return false;
  }

  // If this user explicitly has a fresh pending onboarding session from signup, honor it
  const pending = getBeeYieldPendingOnboarding(userEmail);
  if (pending) {
    return true;
  }

  // Existing client check: if no creation timestamp, safely assume existing client
  if (!user.created_at) {
    return false;
  }

  const createdAtMs = new Date(user.created_at).getTime();
  if (Number.isNaN(createdAtMs) || createdAtMs < BEE_YIELD_ONBOARDING_CUTOFF_MS) {
    try {
      localStorage.setItem(`beeyield_onboarding_completed_${user.id}`, 'true');
    } catch {
      // ignore storage errors
    }
    return false;
  }

  // Must be within recent onboarding window (7 days)
  if (Date.now() - createdAtMs > MAX_ONBOARDING_AGE_MS) {
    try {
      localStorage.setItem(`beeyield_onboarding_completed_${user.id}`, 'true');
    } catch {
      // ignore
    }
    return false;
  }

  return true;
};

export const buildBeeYieldOnboardingAction = (
  step: BeeYieldOnboardingStep,
  ids?: { apiaryId?: string; hiveId?: string }
): string => {
  if (step === 'profile') return 'onboarding:profile';
  if (step === 'role') return 'onboarding:role';
  if (step === 'apiary') return 'onboarding:add-apiary';
  if (step === 'hive') {
    return ids?.apiaryId ? `onboarding:add-hive:${ids.apiaryId}` : 'onboarding:add-hive';
  }
  if (step === 'harvest') {
    return ids?.hiveId ? `onboarding:add-harvest:${ids.hiveId}` : 'onboarding:add-harvest';
  }
  const parts = ['onboarding:add-device'];
  if (ids?.apiaryId) parts.push(ids.apiaryId);
  if (ids?.hiveId) parts.push(ids.hiveId);
  return parts.join(':');
};

export const getBeeYieldDashboardTarget = (
  step: BeeYieldOnboardingStep,
  ids?: { apiaryId?: string; hiveId?: string }
): BeeYieldDashboardTarget => {
  if (step === 'profile' || step === 'role') {
    return { tab: 'home', action: buildBeeYieldOnboardingAction(step, ids) };
  }
  if (step === 'apiary') {
    return { tab: 'places', action: buildBeeYieldOnboardingAction(step, ids) };
  }
  if (step === 'hive') {
    return { tab: 'beeyield', action: buildBeeYieldOnboardingAction(step, ids) };
  }
  if (step === 'harvest') {
    return { tab: 'harvests', action: buildBeeYieldOnboardingAction(step, ids) };
  }
  return { tab: 'devices', action: buildBeeYieldOnboardingAction(step, ids) };
};

export const getBeeYieldDashboardPath = (
  step: BeeYieldOnboardingStep = 'profile',
  ids?: { apiaryId?: string; hiveId?: string }
): string => {
  const target = getBeeYieldDashboardTarget(step, ids);
  const params = new URLSearchParams({
    tab: target.tab,
    action: target.action,
  });
  return `/beeyield-dashboard?${params.toString()}`;
};

export const setBeeYieldPendingOnboarding = (
  state: BeeYieldOnboardingState = { step: 'profile' }
) => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...state,
        email: normalizeEmail(state.email) || undefined,
        createdAt: state.createdAt || new Date().toISOString(),
      })
    );
  } catch {
    // ignore storage errors
  }
};

export const getBeeYieldPendingOnboarding = (
  userEmail?: string | null
): BeeYieldOnboardingState | null => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as BeeYieldOnboardingState;

    if (!parsed?.step || !VALID_STEPS.has(parsed.step)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }

    if (!isFreshOnboardingState(parsed.createdAt)) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }

    const pendingEmail = normalizeEmail(parsed.email);
    const currentEmail = normalizeEmail(userEmail);
    if (pendingEmail && currentEmail && pendingEmail !== currentEmail) {
      return null;
    }

    return parsed;
  } catch (error) {
    console.error('Failed to parse BeeYield onboarding state', error);
  }

  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return null;
};

export const clearBeeYieldPendingOnboarding = () => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
};

export const getBeeYieldPendingOnboardingPath = (
  userEmail?: string | null
): string | null => {
  const state = getBeeYieldPendingOnboarding(userEmail);
  if (!state) return null;
  return getBeeYieldDashboardPath(state.step, {
    apiaryId: state.apiaryId,
    hiveId: state.hiveId,
  });
};

export const resolveBeeYieldOnboardingStep = (counts: {
  profileCompleted?: boolean;
  roleCompleted?: boolean;
  apiaries: number;
  hives: number;
  harvests?: number;
  devices: number;
}): BeeYieldOnboardingStep | null => {
  if (!counts.profileCompleted) return 'profile';
  if (!counts.roleCompleted) return 'role';
  if (counts.apiaries === 0) return 'apiary';
  if (counts.hives === 0) return 'hive';
  if (counts.harvests === 0) return 'harvest';
  if (counts.devices === 0) return 'device';
  return null;
};
