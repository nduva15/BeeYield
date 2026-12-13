/**
 * Automated Scientific Proof & Sensitivity Test Suite
 * Verifies crop-specific biophysical differentiation, physical monotonicity
 * (Temperature, Humidity/VPD, Barometric Pressure & Trend, Wind, Forage Reach),
 * and counterfactual yield-recovery causality across all BeeYield crops.
 *
 * Run with: npx tsx scripts/verify-crop-yield-biophysics.ts
 */

import assert from "node:assert/strict";
import {
  DEFAULT_SHARED_POLLINATION_CONTEXT,
  type SharedPollinationContext,
} from "../src/lib/pollinationPhenologyAndReports";
import { computeCropYieldCausality } from "../src/lib/cropYieldBiophysics";

function makeCtx(patch: Partial<SharedPollinationContext>): SharedPollinationContext {
  return { ...DEFAULT_SHARED_POLLINATION_CONTEXT, ...patch };
}

console.log("=== BeeYield Crop-Specific Biophysical Yield-Causality Proof Suite ===\n");

// 1. Crop Differentiation under identical hot/dry/stormy stress (32°C, 30% RH, -3.5 hPa/3h)
const stressBase = {
  hectares: 10,
  hives: 40,
  framesPerHive: 8,
  ambientTempC: 32,
  relativeHumidityPct: 30,
  surfacePressureHpa: 935,
  pressureDelta3hHpa: -3.5,
  windKmh: 16,
  competingFloraPressure: 0.25,
  forageFlightRadiusM: 220,
};

const cropsToCompare = ["mango", "coffee", "avocado", "macadamia", "watermelon", "citrus"];
const stressResults = cropsToCompare.map((cropId) => {
  const res = computeCropYieldCausality(makeCtx({ ...stressBase, cropId }));
  return {
    cropId,
    vpdKpa: res.vpdKpa,
    etaPollenTemp: res.factors.etaPollenTemp,
    etaHumidityVpd: res.factors.etaHumidityVpd,
    etaBarometric: res.factors.etaBarometric,
    realizedKgHa: res.realizedYieldKgPerHa,
    topComponent: res.yieldComponents[0].label,
    topLossDriver: res.attributions[0].driver,
  };
});

console.table(stressResults);

const mangoStress = computeCropYieldCausality(makeCtx({ ...stressBase, cropId: "mango" }));
const coffeeStress = computeCropYieldCausality(makeCtx({ ...stressBase, cropId: "coffee" }));
const citrusStress = computeCropYieldCausality(makeCtx({ ...stressBase, cropId: "citrus" }));

// Coffee must suffer much harsher heat/pollen & barometric penalties at 32°C / -3.5 hPa than Mango & Citrus
assert.ok(
  coffeeStress.factors.etaPollenTemp < mangoStress.factors.etaPollenTemp,
  `Expected Coffee pollen temp factor (${coffeeStress.factors.etaPollenTemp}) < Mango (${mangoStress.factors.etaPollenTemp}) at 32°C`
);
assert.ok(
  coffeeStress.factors.etaBarometric < citrusStress.factors.etaBarometric,
  `Expected short-bloom Coffee barometric factor (${coffeeStress.factors.etaBarometric}) < Citrus (${citrusStress.factors.etaBarometric}) during -3.5 hPa drop`
);
assert.notEqual(
  mangoStress.yieldComponents[1].label,
  coffeeStress.yieldComponents[1].label,
  "Expected crop-specific commercial yield components to differ between Mango and Coffee"
);
console.log("[PASS] 1. Individual crop differentiation verified (distinct pollen, VPD, barometric & packout responses).");

// 2. Temperature, Humidity/VPD, Barometric & Forage Radius Monotonicity
const coffeeOpt = computeCropYieldCausality(
  makeCtx({ cropId: "coffee", ambientTempC: 21, relativeHumidityPct: 70, pressureDelta3hHpa: 0, windKmh: 8, forageFlightRadiusM: 180 })
);
const coffeeHot = computeCropYieldCausality(
  makeCtx({ cropId: "coffee", ambientTempC: 33, relativeHumidityPct: 70, pressureDelta3hHpa: 0, windKmh: 8, forageFlightRadiusM: 180 })
);
assert.ok(
  coffeeOpt.realizedYieldKgPerHa > coffeeHot.realizedYieldKgPerHa,
  "Expected optimal 21°C Coffee yield > heat-stressed 33°C Coffee yield"
);

const avoOptRh = computeCropYieldCausality(
  makeCtx({ cropId: "avocado", ambientTempC: 25, relativeHumidityPct: 65, pressureDelta3hHpa: 0 })
);
const avoDryVpd = computeCropYieldCausality(
  makeCtx({ cropId: "avocado", ambientTempC: 29, relativeHumidityPct: 22, pressureDelta3hHpa: 0 })
);
assert.ok(
  avoOptRh.factors.etaHumidityVpd > avoDryVpd.factors.etaHumidityVpd &&
    avoOptRh.realizedYieldKgPerHa > avoDryVpd.realizedYieldKgPerHa,
  "Expected optimal RH Avocado yield > high-VPD dry-air Avocado yield"
);

const mangoWetClump = computeCropYieldCausality(
  makeCtx({ cropId: "mango", ambientTempC: 25, relativeHumidityPct: 92 })
);
assert.equal(mangoWetClump.vpdState, "wet_clumping", "Expected Mango at 92% RH to trigger wet_clumping state");

const baroSurge = computeCropYieldCausality(
  makeCtx({ cropId: "mango", surfacePressureHpa: 940, pressureDelta3hHpa: -1.0 })
);
const baroStorm = computeCropYieldCausality(
  makeCtx({ cropId: "mango", surfacePressureHpa: 940, pressureDelta3hHpa: -4.5 })
);
assert.equal(baroSurge.baroState, "pre_front_surge");
assert.equal(baroStorm.baroState, "storm_suppression");
assert.ok(
  baroSurge.factors.etaBarometric > 1.0 && baroStorm.factors.etaBarometric < 0.82,
  `Expected pre-front foraging surge (>1.0) vs storm suppression (<0.82), got surge=${baroSurge.factors.etaBarometric}, storm=${baroStorm.factors.etaBarometric}`
);

const macNear = computeCropYieldCausality(
  makeCtx({ cropId: "macadamia", forageFlightRadiusM: 160 })
);
const macFar = computeCropYieldCausality(
  makeCtx({ cropId: "macadamia", forageFlightRadiusM: 580 })
);
assert.ok(
  macNear.factors.etaFlightForage > macFar.factors.etaFlightForage &&
    macNear.realizedYieldKgPerHa > macFar.realizedYieldKgPerHa,
  "Expected close 160 m pad reach to beat distant 580 m pad reach on Macadamia"
);
console.log("[PASS] 2. Physical monotonicity verified across Temp, RH/VPD, Barometric Trend & Forage Radius.");

// 3. Yield-Recovery Causality Proof (Intervention improves yield!)
const degradedAvocado = computeCropYieldCausality(
  makeCtx({
    cropId: "avocado",
    hectares: 12,
    hives: 30,
    framesPerHive: 5,
    ambientTempC: 31,
    relativeHumidityPct: 28,
    windKmh: 22,
    competingFloraPressure: 0.65,
    forageFlightRadiusM: 480,
  })
);
const recoveredAvocado = computeCropYieldCausality(
  makeCtx({
    cropId: "avocado",
    hectares: 12,
    hives: 60,
    framesPerHive: 9,
    ambientTempC: 24,
    relativeHumidityPct: 65,
    windKmh: 10,
    competingFloraPressure: 0.05,
    forageFlightRadiusM: 160,
  })
);
const yieldRecoveryKg = recoveredAvocado.realizedTotalKg - degradedAvocado.realizedTotalKg;
const revRecoveryUsd = recoveredAvocado.realizedGrossRevenueLiftUsd - degradedAvocado.realizedGrossRevenueLiftUsd;
assert.ok(
  yieldRecoveryKg > 20_000 && revRecoveryUsd > 15_000,
  `Expected major Hass Avocado yield recovery from interventions, got +${yieldRecoveryKg} kg / +$${revRecoveryUsd}`
);
console.log(
  `[PASS] 3. Yield-Recovery Proof (12 ha Hass Avocado): Degraded ${degradedAvocado.realizedYieldKgPerHa} kg/ha -> Recovered ${recoveredAvocado.realizedYieldKgPerHa} kg/ha (+${yieldRecoveryKg.toLocaleString()} kg, +$${revRecoveryUsd.toLocaleString()} USD).`
);
console.log("\nALL SCIENTIFIC PROOF TESTS PASSED.");
