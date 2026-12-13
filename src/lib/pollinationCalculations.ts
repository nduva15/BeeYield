export interface HiveUnit {
    hiveId?: string;
    hiveName?: string;
    /** Total frame capacity of the hive box (e.g., 10-frame Langstroth or 12-bar KTBH) */
    boxCapacityFrames?: number;
    /** Adult bee-covered frames (active foraging workforce) */
    frameCount: number;
    /** Capped + open brood frames (drives pollen-foraging urgency; Grade-A >= 4) */
    broodFrames?: number;
    /** Honey & pollen food reserve frames */
    foodFrames?: number;
    /** Empty / foundation / unusable frames (excluded from active pollination force) */
    emptyFrames?: number;
    isStrong?: boolean;
    isLarge?: boolean;
    /** Optional IoT-derived colony health score (0-100); healthy bees = full effective frames */
    healthScore?: number;
    /** True when derived from a live connected IoT hive sensor */
    iotSynced?: boolean;
}

export interface PerHiveFrameLedgerRow {
    hiveId: string;
    hiveName: string;
    boxCapacityFrames: number;
    beeFrames: number;
    broodFrames: number;
    foodFrames: number;
    emptyFrames: number;
    healthScore: number | null;
    effectivePollinatingFrames: number;
    grade: 'Grade A' | 'Grade B' | 'Hold';
    iotSynced: boolean;
}

export interface FrameAccountingLedger {
    hasData: boolean;
    hiveCount: number;
    totalBoxCapacityFrames: number;
    totalBeeFrames: number;
    totalBroodFrames: number;
    totalFoodFrames: number;
    totalEmptyFrames: number;
    totalEffectivePollinatingFrames: number;
    actualFpa: number;
    effectiveFpa: number;
    targetTotalFrames: number;
    frameSurplusOrDeficit: number;
    gradeAHives: number;
    belowGradeHives: number;
    /** Boxes saved by using verified FPA strong colonies vs weak 5-frame boxes */
    equivalentBoxesSavedVsWeak: number;
    perHiveRows: PerHiveFrameLedgerRow[];
}

export interface CalculationInputs {
    totalAcres: number;
    targetFpa?: number;            // desired Frames Per Acre (defaults to 12)
    averageFramesPerHive?: number; // used when hives array not provided
    hives?: HiveUnit[];
    bloomIntensity?: number;       // 0.0 - 1.5   (1 = peak bloom)
    forageCondition?: number;      // 0.0 - 1.0   (1 = no competition)
    weatherRisk?: number;          // 0.0 - 1.0   (0 = perfect weather)
    /** Optional global IoT colony health multiplier (0.35 - 1.10) */
    colonyHealthMultiplier?: number;
    /** When true, enforces strict No-IoT, No-Data gating (never synthesizes hives) */
    requireIoT?: boolean;
}

export interface PollinationMetrics {
    hasData: boolean;
    totalFrames: number;
    effectiveFrames: number;
    framesPerAcre: number;
    effectiveFPA: number;
    hivesPerAcre: number;
    effectiveHivesPerAcre: number;
    colonyHealthFactor: number;
    pollinationEfficacy: number;
    predictedFruitSetPercent: number;
    projectedYieldLiftPercent: number;
    normalizedFlightHours: number;
    recommendation: string;
    hivesRequired: number;
    totalFramesRequired: number;
    recommendedHivesLow: number;
    recommendedHivesHigh: number;
    saturationRisk: 'low' | 'balanced' | 'high';
    coverageGapFrames: number;
    coverageGapHives: number;
    readinessScore: number;
    marginalGainPerHive: number;
}

export interface HealthyHiveInputs {
    colonyFrames: number;
    broodFrames: number;
    queenPresenceScore: number;
    weeklyFlightHours: number;
    weatherQuality: number;
    orientation: 'east' | 'south' | 'west' | 'north';
}

export interface HealthyHiveMetrics {
    healthyHiveIndex: number;
    weatherNormalizedFlightScore: number;
    colonyStrengthScore: number;
    broodHealthScore: number;
    queenStrengthScore: number;
    deploymentReadiness: 'hold' | 'watch' | 'deploy';
    recommendation: string;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const calculatePollinationMetrics = (inputs: CalculationInputs): PollinationMetrics => {
    const acres = Math.max(0, inputs.totalAcres || 0);
    const targetFpa = inputs.targetFpa && inputs.targetFpa > 0 ? inputs.targetFpa : 12;
    const bloom = clamp(inputs.bloomIntensity ?? 0.9, 0.05, 1.5);
    const forage = clamp(inputs.forageCondition ?? 1, 0.1, 1.2); // 0.1 = heavy competition, 1.0 = clear
    const weatherRisk = clamp(inputs.weatherRisk ?? 0.2, 0, 0.8); // probability of adverse conditions

    // Strict No-IoT, No-Data gate: when IoT sync is required and no IoT hives are connected, return empty metrics
    if (inputs.requireIoT && (!inputs.hives || inputs.hives.length === 0)) {
        return {
            hasData: false,
            totalFrames: 0,
            effectiveFrames: 0,
            framesPerAcre: 0,
            effectiveFPA: 0,
            hivesPerAcre: 0,
            effectiveHivesPerAcre: 0,
            colonyHealthFactor: 0,
            pollinationEfficacy: 0,
            predictedFruitSetPercent: 0,
            projectedYieldLiftPercent: 0,
            normalizedFlightHours: 0,
            recommendation: 'No IoT device connected — connect an ApiSense or PLIP hive sensor to stream live Hives-per-Acre data.',
            hivesRequired: 0,
            totalFramesRequired: 0,
            recommendedHivesLow: 0,
            recommendedHivesHigh: 0,
            saturationRisk: 'low',
            coverageGapFrames: 0,
            coverageGapHives: 0,
            readinessScore: 0,
            marginalGainPerHive: 0,
        };
    }

    // Derive hive inventory with colony health weighting (healthy bees = healthy colonies)
    let totalFrames = 0;
    let hiveCount = 0;
    let healthFactorSum = 0;

    if (inputs.hives && inputs.hives.length > 0) {
        inputs.hives.forEach((hive) => {
            const strengthBoost = hive.isStrong ? 1.1 : 1.0;
            const sizeBoost = hive.isLarge ? 1.05 : 1.0;
            const unitHealthFactor = typeof hive.healthScore === 'number'
                ? clamp(hive.healthScore >= 90 ? 1.0 + ((hive.healthScore - 90) / 10) * 0.08 : hive.healthScore / 90, 0.35, 1.08)
                : clamp(inputs.colonyHealthMultiplier ?? 1.0, 0.35, 1.1);
            // Brood frames drive pollen-foraging urgency (Delaplane & Mayer 2000: >=4 brood frames = 1.05x pollen demand)
            const broodDemandBoost = typeof hive.broodFrames === 'number'
                ? hive.broodFrames >= 4 ? 1.05 : hive.broodFrames >= 2 ? 0.96 : 0.85
                : 1.0;
            totalFrames += hive.frameCount * strengthBoost * sizeBoost * unitHealthFactor * broodDemandBoost;
            healthFactorSum += unitHealthFactor;
            hiveCount += 1;
        });
    } else {
        const avgFrames = inputs.averageFramesPerHive && inputs.averageFramesPerHive > 0
            ? inputs.averageFramesPerHive
            : 8;
        const globalHealth = clamp(inputs.colonyHealthMultiplier ?? 1.0, 0.35, 1.1);
        hiveCount = Math.max(1, Math.round((acres * targetFpa) / (avgFrames * globalHealth)));
        totalFrames = hiveCount * avgFrames * globalHealth;
        healthFactorSum = hiveCount * globalHealth;
    }

    const colonyHealthFactor = hiveCount > 0 ? Number((healthFactorSum / hiveCount).toFixed(2)) : 0;
    const avgFramesPerHive = hiveCount > 0 ? totalFrames / hiveCount : (inputs.averageFramesPerHive || 8);
    const totalFramesRequired = acres * targetFpa;

    // Environmental multipliers
    const bloomMultiplier = 0.65 + 0.35 * bloom;                // strong bloom lifts effective frames
    const forageMultiplier = 1 - (1 - forage) * 0.55;           // heavy competition can cut force by up to 55%
    const weatherMultiplier = 1 - weatherRisk * 0.45;           // weather risk trims force (wind/rain)

    const effectiveFrames = totalFrames * bloomMultiplier * forageMultiplier * weatherMultiplier;
    const framesPerAcre = acres > 0 ? totalFrames / acres : 0;
    const effectiveFPA = acres > 0 ? effectiveFrames / acres : 0;
    const hivesPerAcre = acres > 0 ? hiveCount / acres : 0;
    const effectiveHivesPerAcre = acres > 0 ? (hiveCount * colonyHealthFactor * bloomMultiplier * forageMultiplier * weatherMultiplier) / acres : 0;

    // Sigmoid converts effective FPA to probability-like efficacy
    const ratio = targetFpa > 0 ? effectiveFPA / targetFpa : 0;
    const pollinationEfficacy = Math.round(100 / (1 + Math.exp(-4 * (ratio - 1))));
    const predictedFruitSetPercent = clamp(Math.round(32 + (ratio * 42) + (bloom * 10) + (forage * 8) - (weatherRisk * 11)), 18, 96);
    const projectedYieldLiftPercent = Number(clamp(((predictedFruitSetPercent - 48) * 0.62), 0, 32).toFixed(1));
    const normalizedFlightHours = Number(clamp((4.5 + (bloom * 2.2) + (forage * 1.8) + (ratio * 1.4) - (weatherRisk * 3.2)), 1.5, 11.5).toFixed(1));

    const hivesRequired = avgFramesPerHive > 0
        ? Math.max(1, Math.ceil(totalFramesRequired / avgFramesPerHive))
        : 0;
    const saturationRisk: 'low' | 'balanced' | 'high' = ratio > 1.22 ? 'high' : ratio < 0.9 ? 'low' : 'balanced';
    const recommendedHivesLow = Math.max(1, Math.floor(hivesRequired * 0.95));
    const recommendedHivesHigh = Math.max(recommendedHivesLow, Math.ceil(hivesRequired * 1.15));
    const coverageGapFrames = Math.max(0, Math.round(totalFramesRequired - effectiveFrames));
    const coverageGapHives = avgFramesPerHive > 0 ? Math.ceil(coverageGapFrames / avgFramesPerHive) : 0;
    const readinessScore = clamp(Math.round((ratio * 45) + (bloom * 20) + (forage * 18) + ((1 - weatherRisk) * 17)), 0, 100);
    const marginalGainPerHive = Number(((avgFramesPerHive * bloomMultiplier * forageMultiplier * weatherMultiplier) / Math.max(acres, 1)).toFixed(2));

    let recommendation = 'Solid coverage. Maintain deployments and monitor bloom curve.';
    if (pollinationEfficacy < 60) {
        recommendation = 'Under-powered: add stronger colonies or increase hive density this week.';
    } else if (pollinationEfficacy < 85) {
        recommendation = 'Borderline: add 1–2 Grade A pallets or shift placements toward bloom hotspots.';
    } else if (pollinationEfficacy > 95) {
        recommendation = 'Excellent alignment. Log verification photos and lock routing for audit.';
    }

    return {
        hasData: true,
        totalFrames: Math.round(totalFrames),
        effectiveFrames: Math.round(effectiveFrames),
        framesPerAcre: Number(framesPerAcre.toFixed(1)),
        effectiveFPA: Number(effectiveFPA.toFixed(1)),
        hivesPerAcre: Number(hivesPerAcre.toFixed(2)),
        effectiveHivesPerAcre: Number(effectiveHivesPerAcre.toFixed(2)),
        colonyHealthFactor,
        pollinationEfficacy: clamp(pollinationEfficacy, 0, 100),
        predictedFruitSetPercent,
        projectedYieldLiftPercent,
        normalizedFlightHours,
        recommendation,
        hivesRequired,
        totalFramesRequired: Math.round(totalFramesRequired),
        recommendedHivesLow,
        recommendedHivesHigh,
        saturationRisk,
        coverageGapFrames,
        coverageGapHives,
        readinessScore,
        marginalGainPerHive,
    };
};

export const calculateHealthyHiveIndex = (inputs: HealthyHiveInputs): HealthyHiveMetrics => {
    const orientationFactor = {
        east: 1.08,
        south: 1.04,
        west: 0.93,
        north: 0.96,
    }[inputs.orientation];

    const queenStrengthScore = clamp(Math.round(clamp(inputs.queenPresenceScore, 0, 1) * 100), 0, 100);
    const colonyStrengthScore = clamp(
        Math.round((inputs.colonyFrames / 10) * 100),
        10,
        100
    );
    const broodHealthScore = clamp(
        Math.round((inputs.broodFrames / 6) * 100),
        10,
        100
    );
    const weatherNormalizedFlightScore = clamp(
        Math.round((inputs.weeklyFlightHours / 42) * 100 * clamp(inputs.weatherQuality, 0.3, 1.1) * orientationFactor),
        0,
        100
    );
    const healthyHiveIndex = clamp(
        Math.round(colonyStrengthScore * 0.35 + broodHealthScore * 0.25 + queenStrengthScore * 0.2 + weatherNormalizedFlightScore * 0.2),
        0,
        100
    );

    const deploymentReadiness: HealthyHiveMetrics['deploymentReadiness'] = healthyHiveIndex >= 82
        ? 'deploy'
        : healthyHiveIndex < 60
            ? 'hold'
            : 'watch';
    const recommendation = deploymentReadiness === 'deploy'
        ? 'Deployment ready. Prioritize this hive for premium pollination contracts.'
        : deploymentReadiness === 'hold'
            ? 'Hold back from premium pollination. Improve brood pattern and confirm queen strength first.'
            : 'Colony is workable, but keep brood and flight hours under review.';

    return {
        healthyHiveIndex,
        weatherNormalizedFlightScore,
        colonyStrengthScore,
        broodHealthScore,
        queenStrengthScore,
        deploymentReadiness,
        recommendation,
    };
};

/**
 * Accounts for every single frame in every hive (Bee, Brood, Food, Empty)
 * and computes exact Frames Per Acre (FPA) benefits and Grade-A compliance.
 * Enforces strict No-IoT, No-Data when hives is empty.
 */
export const computeFrameAccountingLedger = (
    hives: HiveUnit[],
    totalAcres: number,
    targetFpa = 12,
): FrameAccountingLedger => {
    if (!hives || hives.length === 0) {
        return {
            hasData: false,
            hiveCount: 0,
            totalBoxCapacityFrames: 0,
            totalBeeFrames: 0,
            totalBroodFrames: 0,
            totalFoodFrames: 0,
            totalEmptyFrames: 0,
            totalEffectivePollinatingFrames: 0,
            actualFpa: 0,
            effectiveFpa: 0,
            targetTotalFrames: Math.round(Math.max(0, totalAcres) * Math.max(0, targetFpa)),
            frameSurplusOrDeficit: 0,
            gradeAHives: 0,
            belowGradeHives: 0,
            equivalentBoxesSavedVsWeak: 0,
            perHiveRows: [],
        };
    }

    let totalBoxCapacityFrames = 0;
    let totalBeeFrames = 0;
    let totalBroodFrames = 0;
    let totalFoodFrames = 0;
    let totalEmptyFrames = 0;
    let totalEffectivePollinatingFrames = 0;
    let gradeAHives = 0;
    let belowGradeHives = 0;

    const perHiveRows: PerHiveFrameLedgerRow[] = hives.map((h, idx) => {
        const boxCap = Math.max(h.frameCount, h.boxCapacityFrames ?? 10);
        const beeFrames = clamp(Math.round(h.frameCount), 0, boxCap);
        const broodFrames = clamp(
            Math.round(h.broodFrames ?? Math.round(beeFrames * 0.5)),
            0,
            beeFrames,
        );
        const foodFrames = clamp(
            Math.round(h.foodFrames ?? Math.min(2, Math.max(0, boxCap - broodFrames))),
            0,
            Math.max(0, boxCap - broodFrames),
        );
        const occupied = Math.min(boxCap, Math.max(beeFrames, broodFrames + foodFrames));
        const emptyFrames = Math.max(0, h.emptyFrames ?? (boxCap - occupied));

        const healthScore = typeof h.healthScore === 'number' ? Math.round(h.healthScore) : null;
        const healthMult = healthScore !== null
            ? clamp(healthScore >= 90 ? 1.0 + ((healthScore - 90) / 10) * 0.08 : healthScore / 90, 0.35, 1.08)
            : 1.0;
        const broodBoost = broodFrames >= 4 ? 1.05 : broodFrames >= 2 ? 0.96 : 0.85;
        const effectivePollinatingFrames = Number((beeFrames * healthMult * broodBoost).toFixed(1));

        const grade: PerHiveFrameLedgerRow['grade'] =
            beeFrames >= 8 && broodFrames >= 4 && (healthScore === null || healthScore >= 78)
                ? 'Grade A'
                : beeFrames >= 6 && broodFrames >= 2 && (healthScore === null || healthScore >= 62)
                    ? 'Grade B'
                    : 'Hold';

        if (grade === 'Grade A') gradeAHives += 1;
        else belowGradeHives += 1;

        totalBoxCapacityFrames += boxCap;
        totalBeeFrames += beeFrames;
        totalBroodFrames += broodFrames;
        totalFoodFrames += foodFrames;
        totalEmptyFrames += emptyFrames;
        totalEffectivePollinatingFrames += effectivePollinatingFrames;

        return {
            hiveId: h.hiveId || `hive-${idx + 1}`,
            hiveName: h.hiveName || `Hive ${idx + 1}`,
            boxCapacityFrames: boxCap,
            beeFrames,
            broodFrames,
            foodFrames,
            emptyFrames,
            healthScore,
            effectivePollinatingFrames,
            grade,
            iotSynced: Boolean(h.iotSynced),
        };
    });

    const acres = Math.max(0, totalAcres);
    const targetTotalFrames = Math.round(acres * Math.max(0, targetFpa));
    const actualFpa = acres > 0 ? Number((totalBeeFrames / acres).toFixed(1)) : 0;
    const effectiveFpa = acres > 0 ? Number((totalEffectivePollinatingFrames / acres).toFixed(1)) : 0;
    const frameSurplusOrDeficit = Math.round(totalEffectivePollinatingFrames - targetTotalFrames);
    // Weak 5-frame boxes deliver ~4.5 effective frames each; compare boxes required for same effective force
    const weakBoxesNeeded = Math.ceil(totalEffectivePollinatingFrames / 4.5);
    const equivalentBoxesSavedVsWeak = Math.max(0, weakBoxesNeeded - hives.length);

    return {
        hasData: true,
        hiveCount: hives.length,
        totalBoxCapacityFrames,
        totalBeeFrames,
        totalBroodFrames,
        totalFoodFrames,
        totalEmptyFrames,
        totalEffectivePollinatingFrames: Number(totalEffectivePollinatingFrames.toFixed(1)),
        actualFpa,
        effectiveFpa,
        targetTotalFrames,
        frameSurplusOrDeficit,
        gradeAHives,
        belowGradeHives,
        equivalentBoxesSavedVsWeak,
        perHiveRows,
    };
};
