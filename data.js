/**
 * Справочные данные методики Dry ice boxes loss calculation formula.xls.
 * Константы и коэффициенты меняются здесь, формулы их только читают.
 * Охлаждение и замораживание самого продукта в эту версию не входят:
 * для них нужна отдельная согласованная методика.
 */

export const CONSTANTS = {
  /** Расчётная температура сухого льда, °C. Лист DI-Box-E. */
  dryIceTemperatureC: -78,
  /** Удельная теплота сублимации, кДж/кг. */
  sublimationHeatKjPerKg: 571,
  /** Удельная теплоёмкость газообразного CO2, кДж/(кг·К). */
  co2SpecificHeatKjPerKgK: 0.816,
  /** Удельный теплоприток одного открывания, Вт·ч/м³. Ячейка методики: 23,3. */
  openingHeatWhPerM3: 23.3,
  /** Перевод Вт·ч в кДж. */
  whToKj: 3.6,
};

export const INSULATION_MATERIALS = {
  polystyrene: {
    id: "polystyrene",
    labelKey: "materialPolystyrene",
    /** k = coefficientA * s ^ exponentB, s в см, k в Вт/(м²·К). Лист K-Wert_PS. */
    coefficientA: 1.9214,
    exponentB: -0.9757,
    thicknessMinCm: 2.5,
    thicknessMaxCm: 15,
  },
  hardFoam: {
    id: "hardFoam",
    labelKey: "materialHardFoam",
    /** Лист K-Wert_Hard foam. */
    coefficientA: 2.34642,
    exponentB: -0.7016,
    thicknessMinCm: 0.3,
    thicknessMaxCm: 10,
  },
};

export const MODES = {
  storage: {
    id: "storage",
    fixedInternalTemperatureC: CONSTANTS.dryIceTemperatureC,
    defaultSafetyFactor: 1,
  },
  transport: {
    id: "transport",
    fixedInternalTemperatureC: null,
    defaultSafetyFactor: 2,
  },
};

/** Границы проверки ввода. За пределами температур расчёт не блокируется, а сопровождается предупреждением. */
export const LIMITS = {
  safetyFactorMin: 0.1,
  safetyFactorMax: 10,
  openingsMax: 1000,
  ambientTempMinC: -50,
  ambientTempMaxC: 60,
  internalTempMinC: -90,
  internalTempMaxC: 40,
};
