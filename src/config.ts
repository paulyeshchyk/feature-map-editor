// src/config.ts

import * as yaml from 'js-yaml';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DEFAULT_FEATURE_MAP_CONFIG } from './imports/docs-registry/emit-feature-map/feature-map.constants'; // копия констант

import { COLUMNS_HINT, type ColumnOption } from './protocol';

const SERVICE_COLUMNS: ReadonlyArray<ColumnOption> = [
  { field: 'id', label: 'ID', source: 'service' },
  { field: 'ident', label: 'Идентификатор', source: 'service' },
  { field: 'designation', label: 'Предназначение', source: 'service' },
  { field: 'pureTitle', label: 'Название', source: 'service' },
  { field: 'dir', label: 'Папка', source: 'service' },
];

import type {
  CatalogSnapshot,
  DimensionDef,
  EditorDraft, EditorState,
  FeatureMapConfig,
  FieldsManifest,
  LayoutConfig,
} from './protocol';

export interface ResolvedPaths {
  projectRoot: string;
  docsDir: string;
  registryDir: string;
  generatedDir: string;
  configPath: string;
  layoutPath: string;
  fieldsPath: string;
  dimensionsPath: string;
  catalogPath: string;
}

export interface ProjectConfig {
  projectName: string;
  isNative: boolean; // true = настройки из yfm, false = fallback
  paths: ResolvedPaths;
}

const YFM_NAMES = ['.yfm', 'yfm-config.yaml', 'yfm-config.yml'];


/**
 * Канонический список колонок: сервисные поля + все поля из `_fields.yaml`.
 * Для поля-измерения берётся `dimField` (имя поля в `CatalogModule`), иначе — ключ.
 * `_fields.yaml` может переопределить label сервисного поля.
 */
export function buildColumnCatalog(fields: FieldsManifest): ColumnOption[] {
  const byField = new Map<string, ColumnOption>();
  for (const c of SERVICE_COLUMNS) byField.set(c.field, c);

  for (const [key, def] of Object.entries(fields)) {
    const field = (def.dimField as string | undefined) || key;
    const prev = byField.get(field);
    const label = (def.label as string | undefined) || prev?.label || key;
    byField.set(field, {
      field,
      label,
      source: 'field',
      description: def.dimension ? `Измерение: ${def.dimension}` : undefined,
    });
  }
  return [...byField.values()];
}

/** Автопоиск корня: ищем ./_registry от workspaceFolder вверх. */
export function discoverProjectRoot(workspaceRoot: string): string | null {
  let cur = workspaceRoot;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(cur, 'docs', '_registry')) ||
      YFM_NAMES.some(f => fs.existsSync(path.join(cur, f)))) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return null;
}

export function resolveProject(projectRoot: string, lang: string): ProjectConfig {
  let yfmPath = '';
  for (const name of YFM_NAMES) {
    const p = path.join(projectRoot, name);
    if (fs.existsSync(p)) { yfmPath = p; break; }
  }

  let yfm: any = null;
  if (yfmPath) {
    try { yfm = yaml.load(fs.readFileSync(yfmPath, 'utf8')) || {}; }
    catch (e) { console.warn(`[config] Ошибка чтения ${yfmPath}:`, e); }
  }

  const customConfig = yfm?.py_feature_map;
  const docsDir = projectRoot; // <-- Убрали path.join(projectRoot, 'docs')
  const registryDir = path.join(docsDir, '_registry');
  const generatedDir = path.join(docsDir, '_generated');

  const isNative = !!customConfig;
  // В fallback-режиме показываем полный путь, в native — красивое имя
  const projectName = customConfig?.projectName
    || yfm?.title
    || (isNative ? path.basename(projectRoot) : projectRoot);

  // Если конфиг в yfm найден — используем его
  if (isNative) {
    const interpolate = (str: string) => str.replace(/\{lang\}/g, lang);
    const abs = (p: string) => path.isAbsolute(p) ? p : path.join(projectRoot, p);

    const langYaml = abs(`_registry/${lang}.yaml`);
    const sharedYaml = abs(`_registry/dimensions.yaml`);
    const dimsPath = customConfig.dimensions
      ? abs(interpolate(customConfig.dimensions))
      : (fs.existsSync(langYaml) ? langYaml : sharedYaml);

    return {
      projectName,
      isNative: true,
      paths: {
        projectRoot, docsDir, registryDir, generatedDir,
        configPath: abs(interpolate(customConfig.config || '_registry/feature-map.config.json')),
        layoutPath: abs(interpolate(customConfig.layout || '_registry/layout.json')),
        fieldsPath: abs(interpolate(customConfig.fields || '_registry/fields.yaml')),
        dimensionsPath: dimsPath,
        catalogPath: abs(interpolate(customConfig.catalog || '_generated/catalog.{lang}.json')),
      }
    };
  }

  // Fallback
  const langYaml = path.join(registryDir, `${lang}.yaml`);
  const sharedYaml = path.join(registryDir, 'dimensions.yaml');

  return {
    projectName,
    isNative: false,
    paths: {
      projectRoot, docsDir, registryDir, generatedDir,
      configPath: path.join(registryDir, 'feature-map.config.json'),
      layoutPath: path.join(registryDir, 'layout.json'),
      fieldsPath: path.join(registryDir, 'fields.yaml'),
      dimensionsPath: fs.existsSync(langYaml) ? langYaml : sharedYaml,
      catalogPath: path.join(generatedDir, `catalog.${lang}.json`),
    }
  };
}

// ---- layout -----------------------------------------------------------

const DEFAULT_LAYOUT: LayoutConfig = {
  modulesFolder: 'Модули', modulePrefix: 'Модуль',
  moduleIndexFile: 'index.md', moduleSectionTypes: null,
  outFolder: 'Реестр', skipDirs: [],
  strictDimensions: true, includeEmpty: false, emptyLabel: 'Без значения',
};

function readLayout(file: string): { value: LayoutConfig; unknown: Record<string, unknown>; warnings: string[] } {
  const warnings: string[] = [];
  if (!fs.existsSync(file)) return { value: { ...DEFAULT_LAYOUT }, unknown: {}, warnings: ['layout.json не найден — используется дефолт'] };
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return { value: { ...DEFAULT_LAYOUT }, unknown: {}, warnings: [`layout.json: невалидный JSON (${(e as Error).message})`] }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { value: { ...DEFAULT_LAYOUT }, unknown: {}, warnings: ['layout.json: ожидался объект'] };
  }
  const src = raw as Record<string, unknown>;
  const known = new Set(Object.keys(DEFAULT_LAYOUT));
  const unknown: Record<string, unknown> = {};
  for (const k of Object.keys(src)) {
    if (!known.has(k)) { unknown[k] = src[k]; warnings.push(`layout.json: unknown key "${k}"`); }
  }
  const out: LayoutConfig = { ...DEFAULT_LAYOUT };
  const pick = <K extends keyof LayoutConfig>(k: K) => (k in src ? (src[k] as LayoutConfig[K]) : undefined);
  const mf = pick('modulesFolder'); if (mf !== undefined) out.modulesFolder = mf === null ? null : String(mf);
  const mp = pick('modulePrefix'); if (mp !== undefined) out.modulePrefix = mp === null ? null : String(mp);
  if ('moduleIndexFile' in src) out.moduleIndexFile = String(src.moduleIndexFile);
  if ('moduleSectionTypes' in src) out.moduleSectionTypes = Array.isArray(src.moduleSectionTypes) ? src.moduleSectionTypes.map(String) : null;
  if ('outFolder' in src) out.outFolder = String(src.outFolder);
  if ('skipDirs' in src) out.skipDirs = Array.isArray(src.skipDirs) ? src.skipDirs.map(String) : [];
  if ('strictDimensions' in src) out.strictDimensions = src.strictDimensions !== false;
  if ('includeEmpty' in src) out.includeEmpty = Array.isArray(src.includeEmpty) ? src.includeEmpty.map(String) : src.includeEmpty === true;
  if ('emptyLabel' in src) out.emptyLabel = src.emptyLabel as LayoutConfig['emptyLabel'];
  return { value: out, unknown, warnings };
}

// ---- feature-map.config.json -----------------------------------------

function readConfig(file: string): { value: FeatureMapConfig; unknown: Record<string, unknown>; warnings: string[] } {
  const warnings: string[] = [];
  if (!fs.existsSync(file)) return { value: { ...DEFAULT_FEATURE_MAP_CONFIG }, unknown: {}, warnings: ['feature-map.config.json не найден — используется дефолт'] };
  let raw: unknown;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { return { value: { ...DEFAULT_FEATURE_MAP_CONFIG }, unknown: {}, warnings: [`feature-map.config.json: невалидный JSON (${(e as Error).message})`] }; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { value: { ...DEFAULT_FEATURE_MAP_CONFIG }, unknown: {}, warnings: ['feature-map.config.json: ожидался объект'] };
  }
  const src = raw as Record<string, unknown>;
  const known = new Set(Object.keys(DEFAULT_FEATURE_MAP_CONFIG));
  const unknown: Record<string, unknown> = {};
  for (const k of Object.keys(src)) if (!known.has(k)) { unknown[k] = src[k]; warnings.push(`config: unknown key "${k}"`); }
  const knownRaw: Record<string, unknown> = {};
  for (const k of known) if (k in src) knownRaw[k] = src[k];
  return { value: { ...DEFAULT_FEATURE_MAP_CONFIG, ...knownRaw } as FeatureMapConfig, unknown, warnings };
}

// ---- fields.yaml / dimensions.yaml ----------------------------------

function readFields(file: string): { value: FieldsManifest; warnings: string[] } {
  if (!fs.existsSync(file)) return { value: {}, warnings: ['fields.yaml не найден'] };
  try {
    const raw = yaml.load(fs.readFileSync(file, 'utf8')) as any;
    if (!raw || typeof raw !== 'object' || !raw.fields) return { value: {}, warnings: ['fields.yaml: ожидался { fields: {...} }'] };
    return { value: raw.fields as FieldsManifest, warnings: [] };
  } catch (e) {
    return { value: {}, warnings: [`fields.yaml: ${(e as Error).message}`] };
  }
}

function readDimensions(file: string): { value: Record<string, DimensionDef>; warnings: string[] } {
  if (!fs.existsSync(file)) return { value: {}, warnings: ['dimensions.yaml не найден'] };
  try {
    const raw = yaml.load(fs.readFileSync(file, 'utf8')) as any;
    if (!raw || typeof raw !== 'object' || !raw.dimensions) return { value: {}, warnings: ['dimensions.yaml: ожидался { dimensions: {...} }'] };
    return { value: raw.dimensions as Record<string, DimensionDef>, warnings: [] };
  } catch (e) {
    return { value: {}, warnings: [`dimensions.yaml: ${(e as Error).message}`] };
  }
}

function readCatalog(file: string): { value: CatalogSnapshot | null; warnings: string[] } {
  if (!fs.existsSync(file)) return { value: null, warnings: ['catalog.json не найден — preview/counts недоступны'] };
  try { return { value: JSON.parse(fs.readFileSync(file, 'utf8')), warnings: [] }; }
  catch (e) { return { value: null, warnings: [`catalog.json: ${(e as Error).message}`] }; }
}

// ---- public ---------------------------------------------------------

export function loadAll(project: ProjectConfig): EditorState {
  const { paths, projectName, isNative } = project;

  const layout = readLayout(paths.layoutPath);
  const config = readConfig(paths.configPath);
  const fields = readFields(paths.fieldsPath);
  const dims = readDimensions(paths.dimensionsPath);
  const catalog = readCatalog(paths.catalogPath);

  const warnings = [
    ...layout.warnings,
    ...config.warnings,
    ...fields.warnings,
    ...dims.warnings,
    ...catalog.warnings
  ];

  if (!isNative) {
    warnings.unshift("⚠ Внимание: настройки загружены в fallback-режиме. В файле .yfm не найдена секция 'py_feature_map'.");
  }

  return {
    draft: { config: config.value, layout: layout.value, fields: fields.value, dimensions: dims.value },
    unknownConfigKeys: config.unknown,
    unknownLayoutKeys: layout.unknown,
    catalog: catalog.value,
    columnCatalog: buildColumnCatalog(fields.value),
    columnHint: COLUMNS_HINT,
    projectName,
    isNative,
    uiLang: 'ru',
    paths,
    warnings,
  };
}

export interface SaveResult { written: string[]; }

export function saveAll(paths: ResolvedPaths, draft: EditorDraft, unknown: { config: Record<string, unknown>; layout: Record<string, unknown> }): SaveResult {
  const written: string[] = [];

  const ensureDir = (p: string) => {
    const dir = path.dirname(p);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  };

  ensureDir(paths.configPath);
  fs.writeFileSync(paths.configPath, JSON.stringify({ ...draft.config, ...unknown.config }, null, 2) + '\n', 'utf8');
  written.push(paths.configPath);

  ensureDir(paths.layoutPath);
  fs.writeFileSync(paths.layoutPath, JSON.stringify({ ...draft.layout, ...unknown.layout }, null, 2) + '\n', 'utf8');
  written.push(paths.layoutPath);

  ensureDir(paths.fieldsPath);
  fs.writeFileSync(paths.fieldsPath, yaml.dump({ fields: draft.fields }, { lineWidth: 120, noRefs: true }), 'utf8');
  written.push(paths.fieldsPath);

  ensureDir(paths.dimensionsPath);
  fs.writeFileSync(paths.dimensionsPath, yaml.dump({ dimensions: draft.dimensions }, { lineWidth: 120, noRefs: true }), 'utf8');
  written.push(paths.dimensionsPath);

  return { written };
}