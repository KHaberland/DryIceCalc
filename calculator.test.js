import assert from "node:assert/strict";
import { test } from "node:test";
import { INSULATION_MATERIALS } from "./data.js";
import {
  calculate,
  heatTransferCoefficient,
  parseNumber,
} from "./calculator.js";
import { LANGS, TRANSLATIONS, normalizeLang } from "./translations.js";

const storage = {
  mode: "storage",
  materialId: "hardFoam",
  lengthCm: 120,
  widthCm: 90,
  heightCm: 100,
  thicknessCm: 12,
  ambientTempC: 20,
  duration: 72,
  durationUnit: "hours",
  openings: 0,
  safetyFactor: 1,
};

const transport = {
  mode: "transport",
  materialId: "hardFoam",
  lengthCm: 45,
  widthCm: 35,
  heightCm: 45,
  thicknessCm: 6,
  ambientTempC: 18,
  internalTempC: -18,
  duration: 96,
  durationUnit: "hours",
  openings: 0,
  safetyFactor: 2,
};

test("контрольный пример Excel: хранение сухого льда, лист DI-Box-E", () => {
  const outcome = calculate(storage);
  assert.equal(outcome.ok, true);
  const result = outcome.result;
  assert.deepEqual(
    [result.inner.lengthCm, result.inner.widthCm, result.inner.heightCm],
    [96, 66, 76],
  );
  assert.equal(result.areaM2.toFixed(4), "3.7296");
  assert.equal(result.volumeM3.toFixed(6), "0.481536");
  assert.ok(Math.abs(result.heatTransferWPerM2K - 0.410442) < 1e-6);
  assert.equal(result.totalHeatKj.toFixed(3), "38884.410");
  assert.equal(result.specificCoolingKjPerKg.toFixed(3), "650.968");
  assert.equal(result.massKg.toFixed(2), "59.73");
  assert.ok(outcome.warnings.includes("thickness_range"));
});

test("контрольный пример Excel: транспортировка, лист Coolvent-E", () => {
  const outcome = calculate(transport);
  assert.equal(outcome.ok, true);
  const result = outcome.result;
  assert.deepEqual(
    [result.inner.lengthCm, result.inner.widthCm, result.inner.heightCm],
    [33, 23, 33],
  );
  assert.equal(result.areaM2.toFixed(4), "0.5214");
  assert.equal(result.volumeM3.toFixed(6), "0.025047");
  assert.ok(Math.abs(result.heatTransferWPerM2K - 0.667505) < 1e-6);
  assert.equal(result.totalHeatKj.toFixed(3), "8660.283");
  assert.equal(result.specificCoolingKjPerKg.toFixed(3), "600.376");
  assert.equal(result.massKg.toFixed(2), "14.42");
  assert.equal(outcome.warnings.includes("thickness_range"), false);
  assert.ok(Math.abs(result.massKg / result.massWithoutSafetyKg - 2) < 1e-9);
});

test("трое суток совпадают с 72 часами", () => {
  const byDays = calculate({ ...storage, duration: 3, durationUnit: "days" });
  const byHours = calculate(storage);
  assert.equal(byDays.result.massKg, byHours.result.massKg);
  assert.equal(byDays.result.durationHours, 72);
});

test("в режиме хранения внутренняя температура всегда −78 °C", () => {
  const outcome = calculate({ ...storage, internalTempC: -18 });
  assert.equal(outcome.result.internalTempC, -78);
  assert.equal(outcome.result.deltaTC, 98);
});

test("коэффициент запаса не умножает теплоприток открывания", () => {
  const base = calculate({ ...transport, openings: 2, safetyFactor: 1 });
  const doubled = calculate({ ...transport, openings: 2, safetyFactor: 2 });
  assert.ok(Math.abs(doubled.result.wallHeatWh - base.result.wallHeatWh * 2) < 1e-6);
  assert.ok(Math.abs(doubled.result.openingHeatWh - base.result.openingHeatWh) < 1e-9);
});

test("открывание считается по объёму в кубических метрах", () => {
  const outcome = calculate({ ...transport, openings: 1 });
  const expected = outcome.result.volumeM3 * 23.3;
  assert.ok(Math.abs(outcome.result.openingHeatWh - expected) < 1e-9);
  assert.ok(outcome.result.openingHeatWh < 1);
});

test("пенополистирол использует свою степенную формулу", () => {
  const thicknessCm = 6;
  const coefficient = heatTransferCoefficient("polystyrene", thicknessCm);
  assert.equal(coefficient, 1.9214 * thicknessCm ** -0.9757);
  assert.ok(Math.abs(coefficient - 0.334) < 0.001);
});

test("числа принимаются с запятой, точкой и пробелом", () => {
  assert.equal(parseNumber("12,5"), 12.5);
  assert.equal(parseNumber("12.5"), 12.5);
  assert.equal(parseNumber("1 200,5"), 1200.5);
  assert.equal(parseNumber("+20"), 20);
  assert.equal(parseNumber("-18"), -18);
  assert.equal(parseNumber(""), null);
  assert.equal(parseNumber("50кг"), null);
  assert.equal(parseNumber("abc"), null);
});

test("некорректные данные останавливают расчёт", () => {
  assert.ok(calculate({ ...storage, lengthCm: 0 }).errors.includes("positive:lengthCm"));
  assert.ok(calculate({ ...storage, duration: -5 }).errors.includes("positive:duration"));
  assert.ok(calculate({ ...storage, duration: 0 }).errors.includes("positive:duration"));
  assert.ok(calculate({ ...storage, openings: -1 }).errors.includes("openings"));
  assert.ok(calculate({ ...storage, openings: 1.5 }).errors.includes("openings"));
  assert.ok(calculate({ ...storage, openings: "два" }).errors.includes("number:openings"));
  assert.ok(calculate({ ...storage, thicknessCm: 60 }).errors.includes("inner:lengthCm"));
  assert.ok(calculate({ ...storage, ambientTempC: -78 }).errors.includes("delta_t"));
  assert.ok(calculate({ ...storage, safetyFactor: 0 }).errors.includes("safety"));
  assert.ok(calculate({ ...transport, internalTempC: "" }).errors.includes("required:internalTempC"));

  const missing = { ...storage };
  delete missing.widthCm;
  assert.ok(calculate(missing).errors.includes("required:widthCm"));
});

test("границы коэффициента запаса и внутренней температуры", () => {
  assert.equal(calculate({ ...transport, safetyFactor: 0.1 }).ok, true);
  assert.equal(calculate({ ...transport, safetyFactor: 10 }).ok, true);
  assert.equal(calculate({ ...transport, safetyFactor: 0.09 }).ok, false);
  assert.equal(calculate({ ...transport, internalTempC: -91, ambientTempC: 0 }).ok, true);
  assert.ok(calculate({ ...transport, internalTempC: -91, ambientTempC: 0 }).warnings.includes("internal_range"));
});

test("во всех языках одинаковый набор фраз", () => {
  const keys = Object.keys(TRANSLATIONS.ru).sort();
  for (const lang of LANGS) {
    assert.deepEqual(Object.keys(TRANSLATIONS[lang]).sort(), keys, lang);
    for (const key of keys) {
      assert.ok(String(TRANSLATIONS[lang][key]).trim(), `${lang}.${key}`);
    }
  }
  for (const material of Object.values(INSULATION_MATERIALS)) {
    for (const lang of LANGS) {
      assert.ok(TRANSLATIONS[lang][material.labelKey], material.labelKey);
    }
  }
});

test("коды языков приводятся к поддерживаемым", () => {
  assert.equal(normalizeLang("lv-LV"), "lv");
  assert.equal(normalizeLang("EE"), "et");
  assert.equal(normalizeLang("ru"), "ru");
  assert.equal(normalizeLang("de"), null);
});
