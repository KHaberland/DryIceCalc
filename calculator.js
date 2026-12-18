/**
 * Расчётные формулы. Модуль не обращается к странице и к сети.
 *
 * Модель перенесена из Dry ice boxes loss calculation formula.xls.
 * Теплоприток при открывании в обоих режимах:
 *   Qо = V · n · qо
 * Так считает лист DI-Box-E. Формула ячейки C22 листа Coolvent-E не используется:
 * в ней не согласованы единицы объёма. При n = 0 оба варианта совпадают.
 * Коэффициент запаса умножает только теплоприток через стенки.
 */

import { CONSTANTS, INSULATION_MATERIALS, LIMITS, MODES } from "./data.js";

const DURATION_UNITS = new Set(["hours", "days"]);

export function parseNumber(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
    return null;
  }
  const number = Number(trimmed);
  return Number.isFinite(number) ? number : null;
}

export function durationToHours(duration, unit) {
  return unit === "days" ? duration * 24 : duration;
}

export function heatTransferCoefficient(materialId, thicknessCm) {
  const material = INSULATION_MATERIALS[materialId];
  if (!material) {
    throw new Error("UNKNOWN_MATERIAL");
  }
  return material.coefficientA * thicknessCm ** material.exponentB;
}

export function innerDimensionsCm(lengthCm, widthCm, heightCm, thicknessCm) {
  return {
    lengthCm: lengthCm - 2 * thicknessCm,
    widthCm: widthCm - 2 * thicknessCm,
    heightCm: heightCm - 2 * thicknessCm,
  };
}

export function innerSurfaceAreaM2(inner) {
  const { lengthCm, widthCm, heightCm } = inner;
  return (2 * (lengthCm * widthCm + lengthCm * heightCm + widthCm * heightCm)) / 10_000;
}

export function innerVolumeM3(inner) {
  return (inner.lengthCm * inner.widthCm * inner.heightCm) / 1_000_000;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function validateInput(input) {
  const errors = [];
  const warnings = [];
  const source = input ?? {};

  if (source.mode !== "storage" && source.mode !== "transport") {
    errors.push("mode");
  }
  if (!INSULATION_MATERIALS[source.materialId]) {
    errors.push("material");
  }
  if (!DURATION_UNITS.has(source.durationUnit || "hours")) {
    errors.push("duration_unit");
  }

  const fields = [
    "lengthCm",
    "widthCm",
    "heightCm",
    "thicknessCm",
    "ambientTempC",
    "duration",
    "openings",
    "safetyFactor",
  ];
  if (source.mode === "transport") {
    fields.push("internalTempC");
  }

  for (const field of fields) {
    const value = source[field];
    if (value === null || value === undefined || value === "") {
      errors.push(`required:${field}`);
    } else if (!isFiniteNumber(value)) {
      errors.push(`number:${field}`);
    }
  }

  const {
    lengthCm,
    widthCm,
    heightCm,
    thicknessCm,
    ambientTempC,
    duration,
    openings,
    safetyFactor,
  } = source;
  const internalTempC = source.mode === "storage"
    ? MODES.storage.fixedInternalTemperatureC
    : source.internalTempC;

  if (isFiniteNumber(lengthCm) && !(lengthCm > 0)) errors.push("positive:lengthCm");
  if (isFiniteNumber(widthCm) && !(widthCm > 0)) errors.push("positive:widthCm");
  if (isFiniteNumber(heightCm) && !(heightCm > 0)) errors.push("positive:heightCm");
  if (isFiniteNumber(thicknessCm) && !(thicknessCm > 0)) errors.push("positive:thicknessCm");
  if (isFiniteNumber(duration) && !(duration > 0)) errors.push("positive:duration");

  if (
    isFiniteNumber(lengthCm) && lengthCm > 0 &&
    isFiniteNumber(widthCm) && widthCm > 0 &&
    isFiniteNumber(heightCm) && heightCm > 0 &&
    isFiniteNumber(thicknessCm) && thicknessCm > 0
  ) {
    if (lengthCm - 2 * thicknessCm <= 0) errors.push("inner:lengthCm");
    if (widthCm - 2 * thicknessCm <= 0) errors.push("inner:widthCm");
    if (heightCm - 2 * thicknessCm <= 0) errors.push("inner:heightCm");
  }

  if (isFiniteNumber(openings)) {
    if (!Number.isInteger(openings) || openings < 0) {
      errors.push("openings");
    } else if (openings > LIMITS.openingsMax) {
      errors.push("openings_max");
    }
  }

  if (
    isFiniteNumber(safetyFactor) &&
    (safetyFactor < LIMITS.safetyFactorMin || safetyFactor > LIMITS.safetyFactorMax)
  ) {
    errors.push("safety");
  }

  let thicknessOutsideReference = false;
  const material = INSULATION_MATERIALS[source.materialId];
  if (material && isFiniteNumber(thicknessCm) && thicknessCm > 0) {
    if (thicknessCm < material.thicknessMinCm || thicknessCm > material.thicknessMaxCm) {
      thicknessOutsideReference = true;
      warnings.push("thickness_range");
    }
  }

  if (isFiniteNumber(ambientTempC) && isFiniteNumber(internalTempC)) {
    if (!(ambientTempC > internalTempC)) {
      errors.push("delta_t");
    }
    if (ambientTempC < LIMITS.ambientTempMinC || ambientTempC > LIMITS.ambientTempMaxC) {
      warnings.push("ambient_range");
    }
    if (
      source.mode === "transport" &&
      (internalTempC < LIMITS.internalTempMinC || internalTempC > LIMITS.internalTempMaxC)
    ) {
      warnings.push("internal_range");
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    thicknessOutsideReference,
  };
}

export function calculate(input) {
  const validation = validateInput(input);
  if (!validation.ok) {
    return {
      ok: false,
      errors: validation.errors,
      warnings: validation.warnings,
      result: null,
    };
  }

  const internalTempC = MODES[input.mode].fixedInternalTemperatureC ?? input.internalTempC;
  const durationHours = durationToHours(input.duration, input.durationUnit || "hours");
  const inner = innerDimensionsCm(input.lengthCm, input.widthCm, input.heightCm, input.thicknessCm);
  const areaM2 = innerSurfaceAreaM2(inner);
  const volumeM3 = innerVolumeM3(inner);
  const heatTransferWPerM2K = heatTransferCoefficient(input.materialId, input.thicknessCm);
  const deltaTC = input.ambientTempC - internalTempC;

  const wallHeatWh = areaM2 * heatTransferWPerM2K * deltaTC * durationHours * input.safetyFactor;
  const wallHeatWithoutSafetyWh = areaM2 * heatTransferWPerM2K * deltaTC * durationHours;
  const openingHeatWh = volumeM3 * input.openings * CONSTANTS.openingHeatWhPerM3;
  const specificCoolingKjPerKg =
    CONSTANTS.sublimationHeatKjPerKg + CONSTANTS.co2SpecificHeatKjPerKgK * deltaTC;

  if (!(specificCoolingKjPerKg > 0) || !Number.isFinite(specificCoolingKjPerKg)) {
    return {
      ok: false,
      errors: ["capacity"],
      warnings: validation.warnings,
      result: null,
    };
  }

  const totalHeatWh = wallHeatWh + openingHeatWh;
  const totalHeatKj = totalHeatWh * CONSTANTS.whToKj;
  const massKg = totalHeatKj / specificCoolingKjPerKg;
  const massWithoutSafetyKg =
    ((wallHeatWithoutSafetyWh + openingHeatWh) * CONSTANTS.whToKj) / specificCoolingKjPerKg;

  if (!Number.isFinite(massKg)) {
    return {
      ok: false,
      errors: ["capacity"],
      warnings: validation.warnings,
      result: null,
    };
  }

  return {
    ok: true,
    errors: [],
    warnings: validation.warnings,
    result: {
      mode: input.mode,
      inner,
      areaM2,
      volumeM3,
      volumeL: volumeM3 * 1000,
      heatTransferWPerM2K,
      deltaTC,
      internalTempC,
      ambientTempC: input.ambientTempC,
      durationHours,
      openings: input.openings,
      safetyFactor: input.safetyFactor,
      materialId: input.materialId,
      wallHeatWh,
      wallHeatKj: wallHeatWh * CONSTANTS.whToKj,
      openingHeatWh,
      openingHeatKj: openingHeatWh * CONSTANTS.whToKj,
      totalHeatWh,
      totalHeatKj,
      specificCoolingKjPerKg,
      massKg,
      massWithoutSafetyKg,
      thicknessOutsideReference: validation.thicknessOutsideReference,
    },
  };
}
