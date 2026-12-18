/**
 * Интерфейс и проверка полей.
 * Необязательная настройка до загрузки модуля:
 *   window.DIC_CONFIG = { lang: "lv", sdsUrl: "https://example.com/sds.pdf" };
 * Расчётные данные на сервер не отправляются и в браузере не сохраняются.
 */

import { CONSTANTS, INSULATION_MATERIALS, MODES } from "./data.js";
import { calculate, parseNumber } from "./calculator.js";
import { LANGS, normalizeLang, translate } from "./translations.js";

const LOCALES = {
  lv: "lv-LV",
  lt: "lt-LT",
  et: "et-EE",
  en: "en-GB",
  ru: "ru-RU",
};

const FIELD_LABEL = {
  lengthCm: "fieldLength",
  widthCm: "fieldWidth",
  heightCm: "fieldHeight",
  thicknessCm: "fieldThickness",
  ambientTempC: "fieldAmbient",
  internalTempC: "fieldInternal",
  duration: "fieldDuration",
  openings: "fieldOpenings",
  safetyFactor: "fieldSafety",
  material: "fieldMaterial",
};

const state = {
  lang: "ru",
  mode: "storage",
  detailsOpen: false,
};

let lastOutcome = null;

const els = {};

function t(key) {
  return translate(state.lang, key);
}

function formatTemplate(template, vars) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ""));
}

function formatFixed(value, digits) {
  return new Intl.NumberFormat(LOCALES[state.lang], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function formatFlexible(value, digits) {
  return new Intl.NumberFormat(LOCALES[state.lang], {
    maximumFractionDigits: digits,
  }).format(value);
}

function parentLanguage() {
  try {
    if (window.parent && window.parent !== window) {
      return normalizeLang(window.parent.document.documentElement.lang);
    }
  } catch {
    return null;
  }
  return null;
}

function detectLanguage() {
  const config = window.DIC_CONFIG || {};
  const query = new URLSearchParams(window.location.search).get("lang");
  return (
    normalizeLang(config.lang) ||
    normalizeLang(query) ||
    parentLanguage() ||
    normalizeLang(document.documentElement.lang) ||
    normalizeLang(navigator.language) ||
    "ru"
  );
}

function safeHttpUrl(value) {
  if (!value) return "";
  try {
    const url = new URL(value, window.location.href);
    if (url.protocol === "http:" || url.protocol === "https:") return url.href;
  } catch {
    return "";
  }
  return "";
}

function cacheElements() {
  els.form = document.querySelector("#dic-form");
  els.length = document.querySelector("#dic-length");
  els.width = document.querySelector("#dic-width");
  els.height = document.querySelector("#dic-height");
  els.material = document.querySelector("#dic-material");
  els.thickness = document.querySelector("#dic-thickness");
  els.ambient = document.querySelector("#dic-ambient");
  els.internal = document.querySelector("#dic-internal");
  els.internalHint = document.querySelector("#dic-internal-hint");
  els.duration = document.querySelector("#dic-duration");
  els.durationUnit = document.querySelector("#dic-duration-unit");
  els.openings = document.querySelector("#dic-openings");
  els.safety = document.querySelector("#dic-safety");
  els.modeHint = document.querySelector("#dic-mode-hint");
  els.errors = document.querySelector("#dic-errors");
  els.warnings = document.querySelector("#dic-warnings");
  els.result = document.querySelector("#dic-result");
  els.mass = document.querySelector("#dic-mass");
  els.details = document.querySelector("#dic-details");
  els.detailList = document.querySelector("#dic-detail-list");
  els.detailsButton = document.querySelector("#dic-details-button");
  els.sds = document.querySelector("#dic-sds");
  els.sdsLink = document.querySelector("#dic-sds-link");
}

function fillMaterials() {
  const current = INSULATION_MATERIALS[els.material.value] ? els.material.value : "hardFoam";
  els.material.replaceChildren();
  for (const material of Object.values(INSULATION_MATERIALS)) {
    const option = document.createElement("option");
    option.value = material.id;
    option.textContent = t(material.labelKey);
    option.defaultSelected = material.id === "hardFoam";
    els.material.append(option);
  }
  els.material.value = current;
}

function applyLanguage() {
  document.documentElement.lang = state.lang;
  document.title = t("title");
  document.querySelectorAll("[data-i18n]").forEach((node) => {
    node.textContent = t(node.dataset.i18n);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
    node.setAttribute("aria-label", t(node.dataset.i18nAria));
  });
  document.querySelectorAll("[data-set-lang]").forEach((button) => {
    const active = button.dataset.setLang === state.lang;
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
  fillMaterials();
  els.durationUnit.setAttribute("aria-label", t("duration"));
  updateModeUi();
  updateDetailsButton();
  if (lastOutcome) renderOutcome();
}

function updateModeUi() {
  const storage = state.mode === "storage";
  document.querySelectorAll("[data-set-mode]").forEach((button) => {
    const active = button.dataset.setMode === state.mode;
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
  els.modeHint.textContent = t(storage ? "modeStorageHint" : "modeTransportHint");
  els.internal.disabled = storage;
  els.internalHint.hidden = !storage;
  if (storage) {
    els.internal.setAttribute("aria-describedby", "dic-internal-hint");
  } else {
    els.internal.removeAttribute("aria-describedby");
  }
  const example = storage
    ? { length: "120", width: "90", height: "100", thickness: "12", ambient: "20", duration: "72" }
    : { length: "45", width: "35", height: "45", thickness: "6", ambient: "18", duration: "96" };
  els.length.placeholder = example.length;
  els.width.placeholder = example.width;
  els.height.placeholder = example.height;
  els.thickness.placeholder = example.thickness;
  els.ambient.placeholder = example.ambient;
  els.duration.placeholder = example.duration;
  els.internal.placeholder = storage ? "-78" : "-18";
}

function setMode(mode) {
  if (!MODES[mode] || mode === state.mode) {
    updateModeUi();
    return;
  }
  const previous = state.mode;
  state.mode = mode;
  if (mode === "storage") {
    els.internal.value = String(CONSTANTS.dryIceTemperatureC);
  } else if (els.internal.value.trim() === String(CONSTANTS.dryIceTemperatureC)) {
    els.internal.value = "";
  }
  const currentSafety = els.safety.value.trim().replace(",", ".");
  const previousDefault = String(MODES[previous].defaultSafetyFactor);
  if (currentSafety === "" || currentSafety === previousDefault) {
    els.safety.value = String(MODES[mode].defaultSafetyFactor);
  }
  updateModeUi();
}

function readNumber(element) {
  const raw = element.value;
  if (raw.trim() === "") return "";
  const parsed = parseNumber(raw);
  return parsed === null ? Number.NaN : parsed;
}

function readInput() {
  const input = {
    mode: state.mode,
    materialId: els.material.value,
    lengthCm: readNumber(els.length),
    widthCm: readNumber(els.width),
    heightCm: readNumber(els.height),
    thicknessCm: readNumber(els.thickness),
    ambientTempC: readNumber(els.ambient),
    duration: readNumber(els.duration),
    durationUnit: els.durationUnit.value,
    openings: readNumber(els.openings),
    safetyFactor: readNumber(els.safety),
  };
  if (state.mode === "transport") {
    input.internalTempC = readNumber(els.internal);
  }
  return input;
}

function fieldsForError(code) {
  if (code.includes(":")) {
    return [code.split(":")[1]];
  }
  if (code === "material") return ["material"];
  if (code === "safety") return ["safetyFactor"];
  if (code === "openings" || code === "openings_max") return ["openings"];
  if (code === "delta_t") return ["ambientTempC", "internalTempC"];
  return [];
}

function clearFieldErrors() {
  document.querySelectorAll(".dic-field").forEach((field) => {
    field.classList.remove("dic-invalid");
    const control = field.querySelector("input, select");
    if (control) control.removeAttribute("aria-invalid");
  });
}

function markFieldErrors(codes) {
  clearFieldErrors();
  const names = new Set(codes.flatMap(fieldsForError));
  names.forEach((name) => {
    const field = document.querySelector(`.dic-field[data-field="${name}"]`);
    if (!field) return;
    field.classList.add("dic-invalid");
    const control = field.querySelector("input, select");
    if (control) control.setAttribute("aria-invalid", "true");
  });
}

function errorText(code) {
  const fieldKey = code.includes(":") ? code.split(":")[1] : "";
  const field = fieldKey ? t(FIELD_LABEL[fieldKey] || fieldKey) : "";
  if (code.startsWith("required:")) return formatTemplate(t("errRequired"), { field });
  if (code.startsWith("number:")) return formatTemplate(t("errNumber"), { field });
  if (code.startsWith("positive:")) return formatTemplate(t("errPositive"), { field });
  if (code.startsWith("inner:")) return formatTemplate(t("errInner"), { field });
  const direct = {
    openings: "errOpenings",
    openings_max: "errOpeningsMax",
    safety: "errSafety",
    delta_t: "errDelta",
    material: "errMaterial",
    mode: "errMode",
    duration_unit: "errDurationUnit",
    capacity: "errCapacity",
  };
  return t(direct[code] || code);
}

function warningText(code) {
  if (code === "thickness_range") {
    const material = INSULATION_MATERIALS[els.material.value];
    if (!material) return "";
    return formatTemplate(t("warnThickness"), {
      min: formatFlexible(material.thicknessMinCm, 1),
      max: formatFlexible(material.thicknessMaxCm, 1),
      unit: t("unitCm"),
    });
  }
  if (code === "ambient_range") return t("warnAmbient");
  if (code === "internal_range") return t("warnInternal");
  return "";
}

function renderMessages(outcome) {
  els.errors.replaceChildren();
  els.warnings.replaceChildren();
  const errors = outcome?.errors || [];
  const warnings = outcome?.warnings || [];

  errors.forEach((code) => {
    const item = document.createElement("li");
    item.textContent = errorText(code);
    els.errors.append(item);
  });
  els.errors.hidden = errors.length === 0;

  warnings.forEach((code) => {
    const text = warningText(code);
    if (!text) return;
    const item = document.createElement("li");
    item.textContent = text;
    els.warnings.append(item);
  });
  els.warnings.hidden = els.warnings.childElementCount === 0;
  markFieldErrors(errors);
}

function addDetail(termKey, value) {
  const row = document.createElement("div");
  row.className = "dic-row";
  const term = document.createElement("dt");
  term.textContent = t(termKey);
  const description = document.createElement("dd");
  description.textContent = value;
  row.append(term, description);
  els.detailList.append(row);
}

function updateDetailsButton() {
  els.detailsButton.textContent = t(state.detailsOpen ? "detailsHide" : "detailsShow");
  els.detailsButton.setAttribute("aria-expanded", state.detailsOpen ? "true" : "false");
  els.details.hidden = !state.detailsOpen;
}

function renderResult(result) {
  els.mass.textContent = formatFixed(result.massKg, 2);
  els.detailList.replaceChildren();
  const size = [
    formatFlexible(result.inner.lengthCm, 2),
    formatFlexible(result.inner.widthCm, 2),
    formatFlexible(result.inner.heightCm, 2),
  ].join(" × ");
  addDetail("rowInner", `${size} ${t("unitCm")}`);
  addDetail(
    "rowVolume",
    `${formatFixed(result.volumeM3, 6)} ${t("unitM3")} (${formatFixed(result.volumeL, 3)} ${t("unitL")})`,
  );
  addDetail("rowArea", `${formatFixed(result.areaM2, 4)} ${t("unitM2")}`);
  addDetail("rowK", `${formatFixed(result.heatTransferWPerM2K, 6)} ${t("unitK")}`);
  addDetail("rowDelta", `${formatFixed(result.deltaTC, 2)} K`);
  addDetail("rowWall", `${formatFixed(result.wallHeatKj, 3)} ${t("unitKj")}`);
  addDetail("rowOpening", `${formatFixed(result.openingHeatKj, 3)} ${t("unitKj")}`);
  addDetail("rowTotal", `${formatFixed(result.totalHeatKj, 3)} ${t("unitKj")}`);
  addDetail("rowCapacity", `${formatFixed(result.specificCoolingKjPerKg, 3)} ${t("unitKjKg")}`);
  addDetail("rowMassBase", `${formatFixed(result.massWithoutSafetyKg, 2)} ${t("unitKg")}`);
  addDetail("rowMassSafety", `${formatFixed(result.massKg, 2)} ${t("unitKg")}`);
  els.result.hidden = false;
  updateDetailsButton();
}

function renderOutcome() {
  renderMessages(lastOutcome);
  if (!lastOutcome || !lastOutcome.ok) {
    els.result.hidden = true;
    return;
  }
  renderResult(lastOutcome.result);
}

function onSubmit(event) {
  event.preventDefault();
  lastOutcome = calculate(readInput());
  state.detailsOpen = false;
  renderOutcome();
  const target = lastOutcome.ok ? els.result : els.errors;
  if (!target.hidden) {
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "nearest" });
  }
}

function onReset() {
  window.setTimeout(() => {
    state.mode = "storage";
    state.detailsOpen = false;
    lastOutcome = null;
    els.internal.value = String(CONSTANTS.dryIceTemperatureC);
    clearFieldErrors();
    els.errors.replaceChildren();
    els.warnings.replaceChildren();
    els.errors.hidden = true;
    els.warnings.hidden = true;
    els.result.hidden = true;
    updateModeUi();
    updateDetailsButton();
  }, 0);
}

function setupSdsLink() {
  const href = safeHttpUrl(window.DIC_CONFIG && window.DIC_CONFIG.sdsUrl);
  if (!href) {
    els.sds.hidden = true;
    return;
  }
  els.sdsLink.href = href;
  els.sds.hidden = false;
}

function init() {
  cacheElements();
  state.lang = detectLanguage();
  if (!LANGS.includes(state.lang)) state.lang = "ru";
  setupSdsLink();
  applyLanguage();

  document.querySelectorAll("[data-set-lang]").forEach((button) => {
    button.addEventListener("click", () => {
      const lang = normalizeLang(button.dataset.setLang);
      if (!lang || lang === state.lang) return;
      state.lang = lang;
      applyLanguage();
    });
  });

  document.querySelectorAll("[data-set-mode]").forEach((button) => {
    button.addEventListener("click", () => setMode(button.dataset.setMode));
  });

  els.form.addEventListener("submit", onSubmit);
  els.form.addEventListener("reset", onReset);
  els.form.addEventListener("input", (event) => {
    const field = event.target.closest(".dic-field");
    if (!field) return;
    field.classList.remove("dic-invalid");
    event.target.removeAttribute("aria-invalid");
  });

  els.detailsButton.addEventListener("click", () => {
    state.detailsOpen = !state.detailsOpen;
    updateDetailsButton();
  });
}

init();
