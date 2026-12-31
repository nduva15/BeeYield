import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Box,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  Cpu,
  Droplets,
  Layers,
  MapPin,
  Navigation,
  Phone,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Sprout,
  User,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import Logo from '@/assets/Logo.png';
import { supabase } from '@/integrations/supabase/client';
import { supabaseBeeYield } from '@/lib/supabase';
import beeyieldService, { Apiary, Hive } from '@/services/beeyieldService';
import { syncGpsCoordinates } from '@/services/gpsSyncService';
import { syncWhatsAppAccountPhone } from '@/services/whatsappService';
import { useAuth } from '@/contexts/AuthContext';
import { DeviceQrCameraScanner } from '@/components/common/DeviceQrCameraScanner';
import { extractCleanSerial } from '@/services/deviceReadingService';
import {
  BeeYieldOnboardingProfile,
  BeeYieldOnboardingStep,
  BeeYieldUserOccupation,
  ONBOARDING_STEP_ORDER,
  clearBeeYieldPendingOnboarding,
  getBeeYieldOnboardingProfile,
  isBeeYieldNewSignup,
  normalizeBeeYieldOccupation,
  saveBeeYieldOnboardingProfile,
  setBeeYieldPendingOnboarding,
} from '@/lib/beeyieldOnboarding';
import { trackOnboardingEvent } from '@/lib/analytics';

interface BeeYieldOnboardingWizardProps {
  step: BeeYieldOnboardingStep;
  apiaries: Apiary[];
  hives: Hive[];
  devices: any[];
  onComplete: () => void | Promise<void>;
  onRefreshData?: () => Promise<void>;
}

const COUNTRIES = [
  'Kenya',
  'Uganda',
  'Tanzania',
  'Rwanda',
  'Ethiopia',
  'Nigeria',
  'Ghana',
  'South Africa',
  'United States',
  'United Kingdom',
  'Poland',
  'Germany',
  'Other',
];

const OCCUPATION_OPTIONS: Array<{
  id: BeeYieldUserOccupation;
  label: string;
  subtitle: string;
  icon: typeof User;
}> = [
    {
      id: 'farmer',
      label: 'Farmer',
      subtitle: 'Grow mango, citrus, sunflower, beans, orchards, or mixed crops',
      icon: Sprout,
    },
    {
      id: 'apiarist',
      label: 'Apiarist',
      subtitle: 'Manage beehives, colony health, inspections, and honey production',
      icon: Box,
    },
    {
      id: 'pollination',
      label: 'Pollination',
      subtitle: 'Provide or book precision pollination services and bloom hive placements',
      icon: Briefcase,
    },
  ];

const REFERRAL_SOURCES = [
  'Google Search',
  'Social Media (LinkedIn / X / Instagram / Facebook)',
  'Fellow Farmer or Beekeeper',
  'Agricultural Event / Field Day / Co-op',
  'ApiSense / Intelligent Hives Partner',
  'Blog, Press, or News Article',
  'Other',
];

const STEPS_META: Array<{
  id: BeeYieldOnboardingStep;
  number: number;
  title: string;
  shortTitle: string;
}> = [
    { id: 'profile', number: 1, title: 'Your Details', shortTitle: 'Details' },
    { id: 'role', number: 2, title: 'Occupation', shortTitle: 'Occupation' },
    { id: 'apiary', number: 3, title: 'Add Apiary', shortTitle: 'Apiary' },
    { id: 'hive', number: 4, title: 'Add Hive', shortTitle: 'Hive' },
    { id: 'harvest', number: 5, title: 'Harvests & Batches', shortTitle: 'Harvests' },
    { id: 'device', number: 6, title: 'IoT Device', shortTitle: 'Device' },
  ];

export const BeeYieldOnboardingWizard: React.FC<BeeYieldOnboardingWizardProps> = ({
  step: initialStep,
  apiaries,
  hives,
  onComplete,
  onRefreshData,
}) => {
  const { user, beeyieldUser } = useAuth();
  const effectiveUser = beeyieldUser || user;
  const userId = effectiveUser?.id || '';
  const userEmail = effectiveUser?.email || '';

  const savedProfile = getBeeYieldOnboardingProfile(userId);
  const meta = (effectiveUser?.user_metadata || {}) as Record<string, any>;
  const defaultFullName =
    savedProfile?.fullName ||
    meta.full_name ||
    [meta.first_name, meta.last_name].filter(Boolean).join(' ') ||
    userEmail.split('@')[0] ||
    '';

  const [currentStep, setCurrentStep] = useState<BeeYieldOnboardingStep>(initialStep);

  // Track created entities across steps
  const [createdApiaryId, setCreatedApiaryId] = useState<string>(apiaries[0]?.id || '');
  const [createdApiaryName, setCreatedApiaryName] = useState<string>(apiaries[0]?.name || '');
  const [createdHiveId, setCreatedHiveId] = useState<string>(hives[0]?.id || '');
  const [createdHiveCode, setCreatedHiveCode] = useState<string>(hives[0]?.hive_code || '');
  const [addedHivesCount, setAddedHivesCount] = useState<number>(hives.length);
  const [addedBatchesCount, setAddedBatchesCount] = useState<number>(0);

  // Safety: never trap existing pre-cutoff clients
  useEffect(() => {
    if (effectiveUser && !isBeeYieldNewSignup(effectiveUser, userEmail)) {
      void onComplete();
    }
  }, [effectiveUser, userEmail, onComplete]);

  useEffect(() => {
    if (apiaries.length > 0 && !createdApiaryId) {
      setCreatedApiaryId(apiaries[0].id);
      setCreatedApiaryName(apiaries[0].name);
    }
  }, [apiaries, createdApiaryId]);

  useEffect(() => {
    if (hives.length > 0 && !createdHiveId) {
      setCreatedHiveId(hives[0].id);
      setCreatedHiveCode(hives[0].hive_code);
    }
  }, [hives, createdHiveId]);

  // Step 1: Personal Details
  const [profileForm, setProfileForm] = useState({
    fullName: defaultFullName,
    phone: savedProfile?.phone || meta.phone || '',
    country: savedProfile?.country || meta.country || 'Kenya',
    region: savedProfile?.region || meta.region || '',
    farmName: savedProfile?.farmName || meta.farm_name || '',
    details: savedProfile?.details || meta.bio || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  // Step 2: User Occupation & Referral
  const [occupation, setOccupation] = useState<BeeYieldUserOccupation>(
    normalizeBeeYieldOccupation(
      savedProfile?.occupation ||
      savedProfile?.userRoleType ||
      meta.occupation ||
      meta.user_role_type
    ) || 'farmer'
  );
  const [heardFrom, setHeardFrom] = useState<string>(
    savedProfile?.heardFrom || meta.heard_from || ''
  );
  const [heardFromOther, setHeardFromOther] = useState<string>(
    savedProfile?.heardFromOther || ''
  );
  const [savingRole, setSavingRole] = useState(false);

  // Step 3: Apiary Form (Fixed HTML5 min=0.25 bug by defaulting size_acres to 5)
  const [apiaryForm, setApiaryForm] = useState({
    name: '',
    location_name: profileForm.region ? `${profileForm.region}, ${profileForm.country}` : '',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,
    size_acres: 5,
    type: 'Stationary Farm Yard',
    forage_type: '',
    notes: '',
  });
  const [isDetectingGps, setIsDetectingGps] = useState(false);
  const [savingApiary, setSavingApiary] = useState(false);

  // Step 4: Hive Form
  const [hiveForm, setHiveForm] = useState({
    hive_code: `HIVE-${String(Math.max(1, hives.length + 1)).padStart(3, '0')}`,
    hive_type: 'Langstroth 10-Frame',
    bee_type: 'Apis mellifera scutellata',
    brood_frames: 6,
    honey_frames: 4,
    queen_present: true,
    notes: '',
  });
  const [savingHive, setSavingHive] = useState(false);

  // Step 5: Harvests & Batches Form (user-scoped batch prefix prevents cross-customer code collisions)
  const userBatchTag = React.useMemo(() => {
    const rawId = (userId || '').replace(/[^a-zA-Z0-9]/g, '');
    return rawId ? rawId.slice(0, 4).toUpperCase() : 'USR';
  }, [userId]);
  const [harvestForm, setHarvestForm] = useState({
    batch_code: `BATCH-${new Date().getFullYear()}-${userBatchTag}-01`,
    harvest_date: new Date().toISOString().split('T')[0],
    quantity_kg: 10,
    leave_half_for_bees: true,
    moisture_pct: 16.8,
    honey_type: '',
    extraction_method: 'Cold Extraction (<35°C)',
    notes: '',
  });
  const [savingHarvest, setSavingHarvest] = useState(false);

  // Step 6: IoT Device Form (Default to 'none' so non-sensor mobile beekeepers aren't blocked)
  const [deviceMode, setDeviceMode] = useState<'pair' | 'none'>('none');
  const [deviceForm, setDeviceForm] = useState({
    device_code: '',
    device_name: 'ApiSense In-Hive IoT Device',
    device_type: 'infield' as 'infield' | 'inland' | 'disease',
  });
  const [savingDevice, setSavingDevice] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  const persistStep = (
    nextStep: BeeYieldOnboardingStep,
    extra?: { apiaryId?: string; apiaryName?: string; hiveId?: string; hiveCode?: string }
  ) => {
    setBeeYieldPendingOnboarding({
      step: nextStep,
      email: userEmail || undefined,
      apiaryId: extra?.apiaryId ?? (createdApiaryId || undefined),
      apiaryName: extra?.apiaryName ?? (createdApiaryName || undefined),
      hiveId: extra?.hiveId ?? (createdHiveId || undefined),
      hiveCode: extra?.hiveCode ?? (createdHiveCode || undefined),
      profileSaved: true,
      roleSaved: ONBOARDING_STEP_ORDER.indexOf(nextStep) > 1,
    });
    setCurrentStep(nextStep);
  };

  // Persist user profile + role + referral into Supabase Auth metadata, profiles table & localStorage
  const syncProfileToBackend = async (
    payload: BeeYieldOnboardingProfile,
    markCompleted = false
  ) => {
    if (userId) {
      saveBeeYieldOnboardingProfile(userId, payload);
    }

    const referralValue =
      payload.heardFrom === 'Other' && payload.heardFromOther?.trim()
        ? `Other: ${payload.heardFromOther.trim()}`
        : payload.heardFrom;

    const userMetaUpdate: Record<string, any> = {
      full_name: payload.fullName,
      phone: payload.phone,
      country: payload.country,
      region: payload.region,
      farm_name: payload.farmName || null,
      bio: payload.details || null,
      occupation: payload.occupation,
      user_role_type: payload.occupation,
      heard_from: referralValue || null,
      onboarding_profile_completed: true,
    };
    if (markCompleted) {
      userMetaUpdate.onboarding_completed = true;
    }

    // Update active Supabase auth metadata (works on both primary and BeeYield client)
    try {
      await supabase.auth.updateUser({ data: userMetaUpdate });
    } catch {
      // non-fatal
    }
    try {
      await supabaseBeeYield.auth.updateUser({ data: userMetaUpdate });
    } catch {
      // non-fatal
    }

    // Best-effort upsert into public.profiles on BOTH primary and BeeYield Supabase projects
    // so the Admin Dashboard reflects occupation & onboarding details automatically.
    if (userId) {
      const baseProfile = {
        id: userId,
        email: userEmail || undefined,
        full_name: payload.fullName,
        phone: payload.phone,
        country: payload.country,
      };
      const extendedProfile = {
        ...baseProfile,
        region: payload.region,
        farm_name: payload.farmName || null,
        bio: payload.details || null,
        occupation: payload.occupation,
        user_role_type: payload.occupation,
        heard_from: referralValue || null,
        ...(markCompleted
          ? {
            onboarding_completed: true,
            onboarding_completed_at: new Date().toISOString(),
          }
          : {}),
      };

      const upsertProfileOnClient = async (client: typeof supabase) => {
        try {
          const { error } = await client
            .from('profiles')
            .upsert(extendedProfile as any, { onConflict: 'id' });
          if (error) {
            // Fall back if optional columns aren't migrated yet
            await client.from('profiles').upsert(baseProfile as any, { onConflict: 'id' });
          }
        } catch {
          // non-fatal
        }
      };

      await Promise.allSettled([
        upsertProfileOnClient(supabase),
        upsertProfileOnClient(supabaseBeeYield),
      ]);

      // Automatically link onboarding phone number with CEBA AI WhatsApp channel
      if (payload.phone && payload.phone.trim()) {
        try {
          await syncWhatsAppAccountPhone({
            phone: payload.phone.trim(),
            source: 'onboarding',
          });
        } catch {
          // non-fatal during offline onboarding
        }
      }

      // Keep local cached user profile fresh for Ceba AI & dashboard headers
      try {
        const raw = localStorage.getItem('beeyield_local_user');
        const parsed = raw ? JSON.parse(raw) : {};
        localStorage.setItem(
          'beeyield_local_user',
          JSON.stringify({
            ...parsed,
            user: effectiveUser || parsed.user,
            profile: {
              ...(parsed.profile || {}),
              ...extendedProfile,
            },
          })
        );
      } catch {
        // ignore
      }
    }
  };

  // Step 1 Submit: Personal Details
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.fullName.trim()) {
      toast.error('Please enter your full name');
      return;
    }
    if (!profileForm.phone.trim()) {
      toast.error('Please enter your phone number');
      return;
    }

    setSavingProfile(true);
    try {
      const nextProfile: BeeYieldOnboardingProfile = {
        fullName: profileForm.fullName.trim(),
        phone: profileForm.phone.trim(),
        country: profileForm.country,
        region: profileForm.region.trim() || profileForm.country,
        farmName: profileForm.farmName.trim(),
        details: profileForm.details.trim(),
        occupation,
        userRoleType: occupation,
        heardFrom: heardFrom || 'Not specified',
        heardFromOther: heardFromOther.trim(),
      };
      await syncProfileToBackend(nextProfile, false);

      // Prefill Step 3 apiary location from region/country if blank
      setApiaryForm((prev) => ({
        ...prev,
        name: prev.name || (profileForm.farmName.trim() ? `${profileForm.farmName.trim()} Apiary` : ''),
        location_name:
          prev.location_name ||
          [profileForm.region.trim(), profileForm.country].filter(Boolean).join(', '),
      }));

      toast.success('Profile details saved!');
      persistStep('role');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save details');
    } finally {
      setSavingProfile(false);
    }
  };

  // Step 2 Submit: User Occupation (Referral is optional — never blocks activation!)
  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!occupation) {
      toast.error('Please choose your occupation');
      return;
    }

    setSavingRole(true);
    try {
      await syncProfileToBackend(
        {
          fullName: profileForm.fullName.trim() || defaultFullName || 'Beekeeper',
          phone: profileForm.phone.trim(),
          country: profileForm.country,
          region: profileForm.region.trim() || profileForm.country,
          farmName: profileForm.farmName.trim(),
          details: profileForm.details.trim(),
          occupation,
          userRoleType: occupation,
          heardFrom: heardFrom || 'Not specified',
          heardFromOther: heardFromOther.trim(),
        },
        true
      );
      trackOnboardingEvent('completed', {
        stepsCompleted: 2,
        occupation,
        hasWhatsapp: Boolean(profileForm.phone.trim()),
      });
      clearBeeYieldPendingOnboarding();
      if (userId) {
        try {
          localStorage.setItem(`beeyield_onboarding_dismissed_${userId}`, 'true');
        } catch {}
      }
      toast.success('Quickstart complete! Entering your BeeYield Dashboard.');
      await onComplete();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save your preferences');
    } finally {
      setSavingRole(false);
    }
  };

  const handleSkipSetup = async () => {
    trackOnboardingEvent('skipped', {
      stepsCompleted: ONBOARDING_STEP_ORDER.indexOf(currentStep),
      occupation,
      hasWhatsapp: Boolean(profileForm.phone.trim()),
    });
    clearBeeYieldPendingOnboarding();
    if (userId) {
      try {
        localStorage.setItem(`beeyield_onboarding_dismissed_${userId}`, 'true');
      } catch {}
    }
    toast.info('Skipped setup — you can add apiaries, hives & sensors anytime inside the Dashboard.');
    await onComplete();
  };

  // GPS Auto-Detect for Step 3
  const handleDetectGps = () => {
    if (!('geolocation' in navigator)) {
      toast.error('Geolocation is not supported by your browser');
      return;
    }
    setIsDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        setApiaryForm((prev) => ({
          ...prev,
          latitude: lat,
          longitude: lon,
        }));
        void syncGpsCoordinates({
          latitude: lat,
          longitude: lon,
          apiaryName: apiaryForm.name || undefined,
          source: 'onboarding_wizard',
        });
        setIsDetectingGps(false);
        toast.success(`GPS synced to live location: ${lat.toFixed(4)}°, ${lon.toFixed(4)}°`);
      },
      (err) => {
        setIsDetectingGps(false);
        toast.error(`Could not fetch GPS: ${err.message}`);
      },
      { timeout: 10000 }
    );
  };

  // Step 3 Submit: Register Apiary
  const handleSaveApiary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiaryForm.name.trim()) {
      toast.error('Please enter an apiary name');
      return;
    }

    setSavingApiary(true);
    try {
      const parsedLat = typeof apiaryForm.latitude === 'number' && Number.isFinite(apiaryForm.latitude) ? apiaryForm.latitude : undefined;
      const parsedLon = typeof apiaryForm.longitude === 'number' && Number.isFinite(apiaryForm.longitude) ? apiaryForm.longitude : undefined;
      const { data, error } = await beeyieldService.createApiary({
        name: apiaryForm.name.trim(),
        location_name: apiaryForm.location_name.trim() || `${profileForm.region}, ${profileForm.country}`,
        ...(parsedLat !== undefined ? { latitude: parsedLat } : {}),
        ...(parsedLon !== undefined ? { longitude: parsedLon } : {}),
        size_acres: Number(apiaryForm.size_acres) || 5,
        type: apiaryForm.type,
        forage_type: apiaryForm.forage_type,
        notes: apiaryForm.notes.trim() || `Owner: ${profileForm.fullName || defaultFullName}`,
        expected_hives: 10,
      });

      if (error) throw error;

      const newId = data?.id || `apiary-${Date.now()}`;
      const newName = data?.name || apiaryForm.name.trim();
      setCreatedApiaryId(newId);
      setCreatedApiaryName(newName);

      if (onRefreshData) await onRefreshData();

      toast.success(`Apiary "${newName}" added!`);
      persistStep('hive', { apiaryId: newId, apiaryName: newName });
    } catch (err: any) {
      toast.error(`Failed to add apiary: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingApiary(false);
    }
  };

  // Step 4 Submit: Add Hive
  const handleSaveHive = async (e: React.FormEvent, addAnother = false) => {
    e.preventDefault();
    if (!hiveForm.hive_code.trim()) {
      toast.error('Please enter a hive code (e.g. HIVE-001)');
      return;
    }

    setSavingHive(true);
    try {
      const targetApiaryId = createdApiaryId || apiaries[0]?.id || undefined;
      const cleanCode = hiveForm.hive_code.trim().toUpperCase();

      const { data: hiveData, error: hiveError } = await beeyieldService.createHive({
        hive_code: cleanCode,
        apiary_id: targetApiaryId,
        hive_type: hiveForm.hive_type,
        bee_type: hiveForm.bee_type,
        frame_count: Number(hiveForm.brood_frames) + Number(hiveForm.honey_frames),
        brood_frames: Number(hiveForm.brood_frames),
        status: hiveForm.queen_present ? 'Active' : 'Queenless',
        installation_date: new Date().toISOString().split('T')[0],
        notes: hiveForm.notes.trim() || undefined,
      });

      if (hiveError) throw hiveError;

      const newHiveId = hiveData?.id || `hive-${Date.now()}`;
      setCreatedHiveId(newHiveId);
      setCreatedHiveCode(cleanCode);
      const nextCount = addedHivesCount + 1;
      setAddedHivesCount(nextCount);

      if (onRefreshData) await onRefreshData();

      toast.success(`Hive ${cleanCode} added!`);

      if (addAnother) {
        setHiveForm((prev) => ({
          ...prev,
          hive_code: `HIVE-${String(nextCount + 1).padStart(3, '0')}`,
          notes: '',
        }));
      } else {
        persistStep('harvest', { hiveId: newHiveId, hiveCode: cleanCode });
      }
    } catch (err: any) {
      toast.error(`Failed to add hive: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingHive(false);
    }
  };

  // Step 5 Submit: Log Harvest & Batch
  const handleSaveHarvest = async (e: React.FormEvent, addAnother = false) => {
    e.preventDefault();
    if (!harvestForm.quantity_kg || Number(harvestForm.quantity_kg) <= 0) {
      toast.error('Enter a harvest quantity in kg, or click Skip if you have not harvested yet');
      return;
    }

    setSavingHarvest(true);
    try {
      const targetApiaryId = createdApiaryId || apiaries[0]?.id || undefined;
      const targetHiveId = createdHiveId || hives[0]?.id || null;
      const qty = Number(harvestForm.quantity_kg);
      const batchCode =
        harvestForm.batch_code.trim().toUpperCase() ||
        `BATCH-${new Date().getFullYear()}-${userBatchTag}-${String(addedBatchesCount + 1).padStart(2, '0')}`;

      const { error } = await beeyieldService.createHarvest({
        hive_id: targetHiveId,
        apiary_id: targetApiaryId,
        batch_code: batchCode,
        harvest_date: harvestForm.harvest_date,
        quantity_kg: qty,
        quantity_left_for_bees_kg: harvestForm.leave_half_for_bees ? qty : undefined,
        moisture_content_percent: Number(harvestForm.moisture_pct) || 17.2,
        honey_type: harvestForm.honey_type,
        nectar_source: harvestForm.honey_type,
        extraction_method: harvestForm.extraction_method,
        notes:
          harvestForm.notes.trim() ||
          `Logged during onboarding${createdHiveCode ? ` for ${createdHiveCode}` : ''}`,
      });

      if (error) throw error;

      const nextBatchNum = addedBatchesCount + 1;
      setAddedBatchesCount(nextBatchNum);
      if (onRefreshData) await onRefreshData();

      toast.success(`Batch ${batchCode} (${qty} kg) logged!`);

      if (addAnother) {
        setHarvestForm((prev) => ({
          ...prev,
          batch_code: `BATCH-${new Date().getFullYear()}-${userBatchTag}-${String(nextBatchNum + 1).padStart(2, '0')}`,
          notes: '',
        }));
      } else {
        persistStep('device');
      }
    } catch (err: any) {
      toast.error(`Failed to log harvest batch: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingHarvest(false);
    }
  };

  // Step 6 Submit: Pair IoT Device or Finish Manually
  const finishOnboarding = async (message: string) => {
    try {
      await syncProfileToBackend(
        {
          fullName: profileForm.fullName.trim() || defaultFullName || 'Beekeeper',
          phone: profileForm.phone.trim(),
          country: profileForm.country,
          region: profileForm.region.trim() || profileForm.country,
          farmName: profileForm.farmName.trim(),
          details: profileForm.details.trim(),
          occupation,
          userRoleType: occupation,
          heardFrom: heardFrom || 'Not specified',
          heardFromOther: heardFromOther.trim(),
        },
        true
      );
    } catch {
      // non-fatal
    }

    if (userId) {
      try {
        localStorage.setItem(`beeyield_onboarding_completed_${userId}`, 'true');
      } catch {
        // ignore
      }
    }
    clearBeeYieldPendingOnboarding();
    toast.success(message);
    await onComplete();
  };

  const handleSaveDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deviceMode === 'none') {
      if (userId) {
        try {
          localStorage.setItem(`beeyield_skipped_devices_${userId}`, 'true');
        } catch {
          // ignore
        }
      }
      await finishOnboarding('Setup complete! You can pair IoT devices anytime from the Devices tab.');
      return;
    }

    if (!deviceForm.device_code.trim()) {
      toast.error('Please enter or scan your IoT device serial code');
      return;
    }

    setSavingDevice(true);
    try {
      const targetApiaryId = createdApiaryId || apiaries[0]?.id || undefined;
      const targetHiveId = createdHiveId || hives[0]?.id || undefined;
      const cleanSerial = extractCleanSerial(deviceForm.device_code).toUpperCase();

      const { error } = await beeyieldService.createDevice({
        device_code: cleanSerial,
        device_name: deviceForm.device_name.trim() || 'BeeYield IoT Device',
        device_type: deviceForm.device_type,
        apiary_id: targetApiaryId,
        hive_id: targetHiveId,
        location_name: apiaryForm.location_name || `${profileForm.region}, ${profileForm.country}`,
      });

      if (error) throw error;

      await finishOnboarding(`IoT device ${cleanSerial} paired — your BeeYield workspace is ready!`);
    } catch (err: any) {
      toast.error(`Failed to pair IoT device: ${err?.message || 'Unknown error'}`);
    } finally {
      setSavingDevice(false);
    }
  };

  const currentIdx = ONBOARDING_STEP_ORDER.indexOf(currentStep);
  const firstName = (profileForm.fullName || defaultFullName || 'Beekeeper').split(' ')[0];

  const goBack = () => {
    if (currentIdx > 0) {
      persistStep(ONBOARDING_STEP_ORDER[currentIdx - 1]);
    }
  };

  return (
    <div className="min-h-[88vh] w-full max-w-4xl mx-auto py-8 px-4 flex flex-col justify-center">
      {/* QR Camera Scanner Modal */}
      {isScannerOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-neutral-200 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-neutral-900">Scan IoT Device QR / Barcode</h3>
                  <p className="text-xs text-neutral-600">Point your camera at the label on your device</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsScannerOpen(false)}
                className="w-8 h-8 rounded-xl border border-neutral-200 flex items-center justify-center text-neutral-600 hover:text-neutral-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <DeviceQrCameraScanner
              onScanSuccess={(rawCode) => {
                const clean = extractCleanSerial(rawCode).toUpperCase();
                setDeviceForm((prev) => ({ ...prev, device_code: clean }));
                setIsScannerOpen(false);
                toast.success(`Scanned serial: ${clean}`);
              }}
              onCancel={() => setIsScannerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Header & 6-Step Progress Bar */}
      <div className="text-center space-y-3 mb-8">
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <img src={Logo} alt="BeeYield" className="h-9 w-auto" />
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-beeyield-green/10 text-beeyield-green text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            Quickstart Setup • Step {Math.min(2, currentIdx + 1)} of 2
          </span>
          <button
            type="button"
            onClick={() => void handleSkipSetup()}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-neutral-300 bg-white hover:border-beeyield-green text-xs font-bold text-neutral-700 hover:text-beeyield-green cursor-pointer"
          >
            Skip for now → Explore Dashboard
          </button>
        </div>

        <h1 className="text-2xl sm:text-4xl font-bold text-neutral-900 tracking-tight">
          Welcome to BeeYield, {firstName}
        </h1>
        <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
          Set up your profile, tell us how you work with bees or crops, and add your apiary, hives, harvest batches, and IoT devices.
        </p>

        {/* 6-Step Stepper */}
        <div className="grid grid-cols-1 sm:grid-cols-3 sm:grid-cols-6 gap-2 pt-3 max-w-3xl mx-auto">
          {STEPS_META.map((s, idx) => {
            const isCompleted = idx < currentIdx;
            const isActive = idx === currentIdx;
            return (
              <button
                key={s.id}
                type="button"
                disabled={idx > currentIdx}
                onClick={() => idx < currentIdx && persistStep(s.id)}
                className={`p-2.5 rounded-2xl border text-left transition-all ${isActive
                    ? 'border-beeyield-green bg-beeyield-green/5 shadow-sm ring-2 ring-beeyield-green/20'
                    : isCompleted
                      ? 'border-beeyield-green/40 bg-white text-neutral-900 hover:bg-beeyield-green/5 cursor-pointer'
                      : 'border-neutral-200 bg-[#FAFAF8] opacity-60 cursor-default'
                  }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${isCompleted || isActive
                        ? 'bg-beeyield-green text-white'
                        : 'bg-neutral-200 text-neutral-600'
                      }`}
                  >
                    {isCompleted ? <Check className="w-3.5 h-3.5" /> : s.number}
                  </span>
                </div>
                <div className="font-bold text-xs text-neutral-900 truncate">{s.shortTitle}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Step Card */}
      <div className="bg-white border border-neutral-200 rounded-2xl shadow-sm p-6 sm:p-8">
        {/* ============================================================
            STEP 1: YOUR DETAILS (NAME, PHONE, LOCATION, DETAILS)
        ============================================================ */}
        {currentStep === 'profile' && (
          <form onSubmit={handleSaveProfile} className="space-y-6">
            <div className="flex items-start gap-3 pb-4 border-b border-neutral-200">
              <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-neutral-900">1. Tell us about yourself</h2>
                <p className="text-sm text-neutral-600">
                  Confirm your name, phone number, and location so your workspace and Ceba AI are tailored to your area.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  placeholder="Your full name"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-beeyield-green" />
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  placeholder="e.g. +254 712 345 678"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Country *
                </label>
                <select
                  value={profileForm.country}
                  onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  County / City / Region *
                </label>
                <input
                  type="text"
                  required
                  value={profileForm.region}
                  onChange={(e) => setProfileForm({ ...profileForm, region: e.target.value })}
                  placeholder="e.g. Your county or region"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Farm, Apiary, or Organization Name (optional)
                </label>
                <input
                  type="text"
                  value={profileForm.farmName}
                  onChange={(e) => setProfileForm({ ...profileForm, farmName: e.target.value })}
                  placeholder="Farm, apiary, or organization name"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Brief Details / Goals with BeeYield (optional)
                </label>
                <textarea
                  rows={2}
                  value={profileForm.details}
                  onChange={(e) => setProfileForm({ ...profileForm, details: e.target.value })}
                  placeholder="e.g. Tracking 15 hives, mango orchard pollination, or batch-traceable honey..."
                  className="w-full p-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>
            </div>

            <div className="flex justify-end pt-4 border-t border-neutral-200">
              <button
                type="submit"
                disabled={savingProfile}
                className="h-12 px-7 rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                {savingProfile ? 'Saving...' : 'Continue to Occupation'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {/* ============================================================
            STEP 2: WHO ARE YOU (FARMER, APIARIST, ETC.) & WHERE YOU HEARD
        ============================================================ */}
        {currentStep === 'role' && (
          <form onSubmit={handleSaveRole} className="space-y-6">
            <div className="flex items-start gap-3 pb-4 border-b border-neutral-200">
              <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-neutral-900">
                  2. Your occupation &amp; where you heard about BeeYield
                </h2>
                <p className="text-sm text-neutral-600">
                  Select your primary occupation — Farmer, Apiarist, or Pollination — so your dashboard and BeeYield team can support your work.
                </p>
              </div>
            </div>

            {/* User Occupation */}
            <div className="space-y-3">
              <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider block">
                User Occupation *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {OCCUPATION_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = occupation === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setOccupation(opt.id)}
                      className={`p-4 rounded-2xl border text-left transition-all flex flex-col gap-2 ${active
                          ? 'border-beeyield-green bg-beeyield-green/5 ring-2 ring-beeyield-green/20'
                          : 'border-neutral-200 bg-[#FAFAF8] hover:border-neutral-300'
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center ${active
                              ? 'bg-beeyield-green text-white'
                              : 'bg-white border border-neutral-200 text-beeyield-green'
                            }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        {active && <CheckCircle2 className="w-4 h-4 text-beeyield-green" />}
                      </div>
                      <div>
                        <p className="font-bold text-sm text-neutral-900">{opt.label}</p>
                        <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">{opt.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Where did you hear about BeeYield */}
            <div className="space-y-3 pt-2">
              <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider block">
                Where did you hear about BeeYield? *
              </label>
              <div className="flex flex-wrap gap-2">
                {REFERRAL_SOURCES.map((source) => {
                  const selected = heardFrom === source;
                  return (
                    <button
                      key={source}
                      type="button"
                      onClick={() => setHeardFrom(source)}
                      className={`px-4 py-2.5 rounded-xl border text-xs font-bold transition-all ${selected
                          ? 'bg-beeyield-green text-white border-beeyield-green'
                          : 'bg-[#FAFAF8] text-neutral-800 border-neutral-200 hover:border-beeyield-green'
                        }`}
                    >
                      {source}
                    </button>
                  );
                })}
              </div>

              {heardFrom === 'Other' && (
                <input
                  type="text"
                  required
                  value={heardFromOther}
                  onChange={(e) => setHeardFromOther(e.target.value)}
                  placeholder="Tell us how you found BeeYield..."
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green mt-2"
                />
              )}
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-neutral-200">
              <button
                type="button"
                onClick={goBack}
                className="h-11 px-5 rounded-xl border border-neutral-300 text-neutral-700 font-bold text-sm inline-flex items-center gap-1.5 hover:bg-neutral-50"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="submit"
                disabled={savingRole}
                className="h-12 px-7 rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                {savingRole ? 'Saving...' : 'Continue to Add Apiary'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}

        {/* ============================================================
            STEP 3: ADD YOUR APIARY
        ============================================================ */}
        {currentStep === 'apiary' && (
          <form onSubmit={handleSaveApiary} className="space-y-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-200">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-neutral-900">3. Register your first apiary</h2>
                  <p className="text-sm text-neutral-600">
                    Add your farm or apiary site so BeeYield can track local weather, foraging windows, and hives.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDetectGps}
                disabled={isDetectingGps}
                className="shrink-0 h-10 px-3.5 rounded-xl border border-beeyield-green/40 bg-beeyield-green/5 text-beeyield-green font-bold text-xs inline-flex items-center gap-1.5 hover:bg-beeyield-green/10"
              >
                {isDetectingGps ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Navigation className="w-3.5 h-3.5" />
                )}
                Auto GPS
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Apiary Name *
                </label>
                <input
                  type="text"
                  required
                  value={apiaryForm.name}
                  onChange={(e) => setApiaryForm({ ...apiaryForm, name: e.target.value })}
                  placeholder="e.g. North Orchard Apiary"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Location / Town *
                </label>
                <input
                  type="text"
                  required
                  value={apiaryForm.location_name}
                  onChange={(e) => setApiaryForm({ ...apiaryForm, location_name: e.target.value })}
                  placeholder="e.g. Town, County or Region"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Latitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={apiaryForm.latitude}
                  onChange={(e) => setApiaryForm({ ...apiaryForm, latitude: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm font-mono text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Longitude
                </label>
                <input
                  type="number"
                  step="any"
                  value={apiaryForm.longitude}
                  onChange={(e) => setApiaryForm({ ...apiaryForm, longitude: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm font-mono text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Farm / Site Size (Acres)
                </label>
                <input
                  type="number"
                  min={0.25}
                  step="0.25"
                  value={apiaryForm.size_acres}
                  onChange={(e) => setApiaryForm({ ...apiaryForm, size_acres: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Primary Forage / Crops
                </label>
                <input
                  type="text"
                  value={apiaryForm.forage_type}
                  onChange={(e) => setApiaryForm({ ...apiaryForm, forage_type: e.target.value })}
                  placeholder="e.g. Acacia, Mango, Citrus, Sunflower"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-neutral-200">
              <button
                type="button"
                onClick={goBack}
                className="h-11 px-5 rounded-xl border border-neutral-300 text-neutral-700 font-bold text-sm inline-flex items-center gap-1.5 hover:bg-neutral-50"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => persistStep('hive')}
                  className="h-11 px-4 rounded-xl text-neutral-600 hover:text-neutral-900 font-bold text-xs"
                >
                  Skip for now
                </button>
                <button
                  type="submit"
                  disabled={savingApiary}
                  className="h-12 px-7 rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  {savingApiary ? 'Saving Apiary...' : 'Save Apiary & Add Hive'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ============================================================
            STEP 4: ADD HIVE
        ============================================================ */}
        {currentStep === 'hive' && (
          <form onSubmit={(e) => handleSaveHive(e, false)} className="space-y-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-200">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-neutral-900">4. Add your first hive</h2>
                  <p className="text-sm text-neutral-600">
                    Register a hive stand{createdApiaryName ? ` inside ${createdApiaryName}` : ''}. You can add more hives anytime.
                  </p>
                </div>
              </div>
              {addedHivesCount > 0 && (
                <span className="px-3 py-1 rounded-full bg-beeyield-green/10 text-beeyield-green text-xs font-bold">
                  {addedHivesCount} hive(s) added
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Hive Code *
                </label>
                <input
                  type="text"
                  required
                  value={hiveForm.hive_code}
                  onChange={(e) => setHiveForm({ ...hiveForm, hive_code: e.target.value })}
                  placeholder="e.g. HIVE-001"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm font-mono text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Hive Type
                </label>
                <select
                  value={hiveForm.hive_type}
                  onChange={(e) => setHiveForm({ ...hiveForm, hive_type: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                >
                  <option value="Langstroth 10-Frame">Langstroth 10-Frame</option>
                  <option value="Langstroth 8-Frame">Langstroth 8-Frame</option>
                  <option value="Kenyan Top-Bar (KTBH)">Kenyan Top-Bar (KTBH)</option>
                  <option value="Traditional Log Hive">Traditional Log Hive</option>
                  <option value="Warré Hive">Warré Hive</option>
                  <option value="Flow Hive">Flow Hive</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Brood Frames
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={hiveForm.brood_frames}
                  onChange={(e) => setHiveForm({ ...hiveForm, brood_frames: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Honey Frames
                </label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={hiveForm.honey_frames}
                  onChange={(e) => setHiveForm({ ...hiveForm, honey_frames: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Bee Subspecies
                </label>
                <select
                  value={hiveForm.bee_type}
                  onChange={(e) => setHiveForm({ ...hiveForm, bee_type: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                >
                  <option value="Apis mellifera scutellata">African Honey Bee (A. m. scutellata)</option>
                  <option value="Apis mellifera ligustica">Italian Honey Bee (A. m. ligustica)</option>
                  <option value="Apis mellifera carnica">Carniolan Honey Bee (A. m. carnica)</option>
                  <option value="Buckfast">Buckfast Hybrid</option>
                  <option value="Stingless Bee (Meliponini)">Stingless Bee (Meliponini)</option>
                </select>
              </div>

              <div className="space-y-1.5 flex flex-col justify-end">
                <label className="flex items-center gap-2.5 h-11 px-3.5 rounded-xl border border-neutral-200 bg-[#FAFAF8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hiveForm.queen_present}
                    onChange={(e) => setHiveForm({ ...hiveForm, queen_present: e.target.checked })}
                    className="w-4 h-4 accent-beeyield-green"
                  />
                  <span className="text-sm font-bold text-neutral-900">Active laying queen present</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-neutral-200">
              <button
                type="button"
                onClick={goBack}
                className="h-11 px-5 rounded-xl border border-neutral-300 text-neutral-700 font-bold text-sm inline-flex items-center gap-1.5 hover:bg-neutral-50"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => persistStep('harvest')}
                  className="h-11 px-4 rounded-xl text-neutral-600 hover:text-neutral-900 font-bold text-xs"
                >
                  Skip for now
                </button>
                <button
                  type="button"
                  disabled={savingHive}
                  onClick={(e) => handleSaveHive(e as any, true)}
                  className="h-11 px-4 rounded-xl border border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5 font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Save &amp; Add Another
                </button>
                <button
                  type="submit"
                  disabled={savingHive}
                  className="h-12 px-7 rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  {savingHive ? 'Saving Hive...' : 'Save Hive & Log Harvests'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ============================================================
            STEP 5: HARVESTS & BATCHES
        ============================================================ */}
        {currentStep === 'harvest' && (
          <form onSubmit={(e) => handleSaveHarvest(e, false)} className="space-y-6">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-200">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                  <Droplets className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-neutral-900">
                    5. Log your harvests &amp; honey batches
                  </h2>
                  <p className="text-sm text-neutral-600">
                    Record your latest honey harvest batch to enable QR traceability and yield tracking—or skip if you haven&apos;t harvested yet.
                  </p>
                </div>
              </div>
              {addedBatchesCount > 0 && (
                <span className="px-3 py-1 rounded-full bg-beeyield-green/10 text-beeyield-green text-xs font-bold">
                  {addedBatchesCount} batch(es) logged
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Batch Code *
                </label>
                <input
                  type="text"
                  required
                  value={harvestForm.batch_code}
                  onChange={(e) => setHarvestForm({ ...harvestForm, batch_code: e.target.value })}
                  placeholder="e.g. BATCH-2026-01"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm font-mono text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Harvest Date *
                </label>
                <input
                  type="date"
                  required
                  value={harvestForm.harvest_date}
                  onChange={(e) => setHarvestForm({ ...harvestForm, harvest_date: e.target.value })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Net Honey Harvested (kg) *
                </label>
                <input
                  type="number"
                  min={0.5}
                  step="0.5"
                  required
                  value={harvestForm.quantity_kg}
                  onChange={(e) => setHarvestForm({ ...harvestForm, quantity_kg: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Moisture Content (%)
                </label>
                <input
                  type="number"
                  min={12}
                  max={25}
                  step="0.1"
                  value={harvestForm.moisture_pct}
                  onChange={(e) => setHarvestForm({ ...harvestForm, moisture_pct: Number(e.target.value) })}
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                  Honey Type / Floral Source
                </label>
                <input
                  type="text"
                  value={harvestForm.honey_type}
                  onChange={(e) => setHarvestForm({ ...harvestForm, honey_type: e.target.value })}
                  placeholder="e.g. Raw Acacia, Mango Blossom, Citrus"
                  className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                />
              </div>

              <div className="space-y-1.5 flex flex-col justify-end">
                <label className="flex items-center gap-2.5 h-11 px-3.5 rounded-xl border border-neutral-200 bg-[#FAFAF8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={harvestForm.leave_half_for_bees}
                    onChange={(e) =>
                      setHarvestForm({ ...harvestForm, leave_half_for_bees: e.target.checked })
                    }
                    className="w-4 h-4 accent-beeyield-green"
                  />
                  <span className="text-xs font-bold text-neutral-900">
                    50/50 Bee Reserve ({harvestForm.quantity_kg} kg left for bees)
                  </span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-neutral-200">
              <button
                type="button"
                onClick={goBack}
                className="h-11 px-5 rounded-xl border border-neutral-300 text-neutral-700 font-bold text-sm inline-flex items-center gap-1.5 hover:bg-neutral-50"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => persistStep('device')}
                  className="h-11 px-4 rounded-xl text-neutral-600 hover:text-neutral-900 font-bold text-xs"
                >
                  Skip (No harvest yet)
                </button>
                <button
                  type="button"
                  disabled={savingHarvest}
                  onClick={(e) => handleSaveHarvest(e as any, true)}
                  className="h-11 px-4 rounded-xl border border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5 font-bold text-xs inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Save &amp; Add Batch
                </button>
                <button
                  type="submit"
                  disabled={savingHarvest}
                  className="h-12 px-7 rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                >
                  {savingHarvest ? 'Saving Batch...' : 'Save Batch & Continue to Device'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </form>
        )}

        {/* ============================================================
            STEP 6: PAIR IOT DEVICE (OR MANUAL MODE)
        ============================================================ */}
        {currentStep === 'device' && (
          <form onSubmit={handleSaveDevice} className="space-y-6">
            <div className="flex items-start gap-3 pb-4 border-b border-neutral-200">
              <div className="w-11 h-11 rounded-2xl bg-beeyield-green/10 text-beeyield-green flex items-center justify-center shrink-0">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-neutral-900">6. Connect an IoT device</h2>
                <p className="text-sm text-neutral-600">
                  Pair an ApiSense in-hive IoT device, Intelligent Hives scale, or PLIP in-land station—or start manually and pair hardware later.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeviceMode('pair')}
                className={`p-4 rounded-2xl border text-left transition-all space-y-1.5 ${deviceMode === 'pair'
                    ? 'border-beeyield-green bg-beeyield-green/5 ring-2 ring-beeyield-green/20'
                    : 'border-neutral-200 bg-[#FAFAF8]'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <Radio className="w-5 h-5 text-beeyield-green" />
                  {deviceMode === 'pair' && <CheckCircle2 className="w-4 h-4 text-beeyield-green" />}
                </div>
                <p className="font-bold text-sm text-neutral-900">Pair a Physical IoT Device</p>
                <p className="text-xs text-neutral-600">
                  Enter or QR-scan your ApiSense, Intelligent Hives scale, or PLIP serial code.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setDeviceMode('none')}
                className={`p-4 rounded-2xl border text-left transition-all space-y-1.5 ${deviceMode === 'none'
                    ? 'border-beeyield-green bg-beeyield-green/5 ring-2 ring-beeyield-green/20'
                    : 'border-neutral-200 bg-[#FAFAF8]'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <ShieldCheck className="w-5 h-5 text-beeyield-green" />
                  {deviceMode === 'none' && <CheckCircle2 className="w-4 h-4 text-beeyield-green" />}
                </div>
                <p className="font-bold text-sm text-neutral-900">Start Without Devices</p>
                <p className="text-xs text-neutral-600">
                  Use manual hive records, browser sound screening, weather forecasts, and Ceba AI.
                </p>
              </button>
            </div>

            {deviceMode === 'pair' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                    Device Serial / Hardware ID *
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={deviceForm.device_code}
                      onChange={(e) => setDeviceForm({ ...deviceForm, device_code: e.target.value })}
                      placeholder="e.g. VS-KBZ-001 or IH-SCALE-104"
                      className="flex-1 h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm font-mono text-neutral-900 focus:outline-none focus:border-beeyield-green"
                    />
                    <button
                      type="button"
                      onClick={() => setIsScannerOpen(true)}
                      className="h-11 px-4 rounded-xl border border-beeyield-green text-beeyield-green hover:bg-beeyield-green/5 font-bold text-xs inline-flex items-center gap-1.5 shrink-0"
                    >
                      <QrCode className="w-4 h-4" />
                      Scan QR
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                    Device Category
                  </label>
                  <select
                    value={deviceForm.device_type}
                    onChange={(e) =>
                      setDeviceForm({
                        ...deviceForm,
                        device_type: e.target.value as 'infield' | 'inland' | 'disease',
                      })
                    }
                    className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                  >
                    <option value="disease">ApiSense In-Hive IoT Device (Colony Health)</option>
                    <option value="infield">Intelligent Hives Under-Hive Weight Scale</option>
                    <option value="inland">PLIP In-Land Weather &amp; Bloom Station</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-neutral-700 uppercase tracking-wider">
                    Device Label
                  </label>
                  <input
                    type="text"
                    value={deviceForm.device_name}
                    onChange={(e) => setDeviceForm({ ...deviceForm, device_name: e.target.value })}
                    placeholder="e.g. Hive 001 VitalSensor"
                    className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:border-beeyield-green"
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-neutral-200">
              <button
                type="button"
                onClick={goBack}
                className="h-11 px-5 rounded-xl border border-neutral-300 text-neutral-700 font-bold text-sm inline-flex items-center gap-1.5 hover:bg-neutral-50"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              <button
                type="submit"
                disabled={savingDevice}
                className="h-12 px-7 rounded-2xl bg-beeyield-green hover:bg-beeyield-green-dark text-white font-bold text-sm inline-flex items-center gap-2 transition-colors disabled:opacity-60"
              >
                {savingDevice
                  ? 'Finishing Setup...'
                  : deviceMode === 'pair'
                    ? 'Pair Device & Enter Dashboard'
                    : 'Complete Setup & Enter Dashboard'}
                <Scale className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default BeeYieldOnboardingWizard;
