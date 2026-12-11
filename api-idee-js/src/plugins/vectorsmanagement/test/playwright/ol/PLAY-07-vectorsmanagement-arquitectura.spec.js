// eslint-disable-next-line import/no-extraneous-dependencies
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

/**
 * Requisitos de la arquitectura fachada/implementación y de las traducciones
 * del plugin. Se comprueban sobre el código fuente, sin navegador ni compilar.
 */

const ROOT = path.resolve(__dirname, '..', '..', '..');
const SRC = path.join(ROOT, 'src');
const FACADE = path.join(SRC, 'facade', 'js');
const IMPL = { ol: path.join(SRC, 'impl', 'ol', 'js'), cesium: path.join(SRC, 'impl', 'cesium', 'js') };
const LANGS = ['es', 'en', 'ca'];

const listJs = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const full = path.join(dir, entry.name);
  let files = [];
  if (entry.isDirectory()) {
    files = listJs(full);
  } else if (entry.name.endsWith('.js')) {
    files = [full];
  }
  return files;
});

/** Código de un fichero sin comentarios, para no confundir la documentación con el código. */
const code = (file) => fs.readFileSync(file, 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '');

const relative = (file) => path.relative(SRC, file);

const flatten = (object, prefix = '') => Object.entries(object).reduce((keys, [key, value]) => {
  const keyPath = prefix ? `${prefix}.${key}` : key;
  return value !== null && typeof value === 'object'
    ? { ...keys, ...flatten(value, keyPath) }
    : { ...keys, [keyPath]: value };
}, {});

const translations = Object.fromEntries(LANGS.map((lang) => [
  lang,
  flatten(JSON.parse(fs.readFileSync(path.join(FACADE, 'i18n', `${lang}.json`), 'utf8'))),
]));

const facadeFiles = listJs(FACADE);

test('La fachada no depende de la factoría ni de clases de OpenLayers o Cesium', () => {
  const offending = facadeFiles.flatMap((file) => {
    const source = code(file);
    return [
      [/impl\/implementationfactory/, 'implementationfactory'],
      [/\bol\.[a-zA-Z]/, 'ol.*'],
      [/\bCesium\b/, 'Cesium'],
      [/getMapImpl\(/, 'getMapImpl()'],
      [/(?<!\bthis)\.getImpl\(\)/, 'getImpl() de otro objeto'],
      [/IDEE\.impl\.utils/, 'IDEE.impl.utils'],
      [/from\s+'(cesium|ol|ol-ext)(\/[^']*)?'/, 'librería del motor'],
    ].filter(([pattern]) => pattern.test(source)).map(([, name]) => `${relative(file)}: ${name}`);
  });
  expect(offending).toEqual([]);
});

test('Cada implementación que importa la fachada existe y exporta una clase en OpenLayers y en Cesium', () => {
  const imported = [...new Set(facadeFiles.flatMap((file) => [
    ...code(file).matchAll(/from\s+'impl\/([^']+)'/g),
  ].map((match) => match[1])))].sort();
  expect(imported).toEqual(expect.arrayContaining([
    'analysiscontrol',
    'creationcontrol',
    'editioncontrol',
    'selectioncontrol',
    'turfcontrol',
    'vectorsmanagementcontrol',
  ]));
  const broken = imported.flatMap((name) => Object.entries(IMPL).filter(([, dir]) => {
    const file = path.join(dir, `${name}.js`);
    return !fs.existsSync(file) || !/export default class \w+ extends IDEE\.impl\.Control/.test(code(file));
  }).map(([platform]) => `${platform}/${name}`));
  expect(broken).toEqual([]);
});

test('Las implementaciones no importan nada de la fachada', () => {
  const offending = Object.values(IMPL).flatMap(listJs).flatMap((file) => [
    ...code(file).matchAll(/from\s+'([^']+)'/g),
  ].map((match) => match[1])
    .filter((specifier) => /facade/.test(specifier))
    .map((specifier) => `${relative(file)}: ${specifier}`));
  expect(offending).toEqual([]);
});

test('Las implementaciones no muestran avisos ni diálogos: los textos y los errores son de la fachada', () => {
  const offending = Object.values(IMPL).flatMap(listJs)
    .filter((file) => /IDEE\.(toast|dialog)\b|getValue\(/.test(code(file)))
    .map(relative);
  expect(offending).toEqual([]);
});

test('Cesium se importa de forma explícita y las compilaciones Cesium lo declaran externo', () => {
  const sources = listJs(SRC);
  const globalUse = sources
    .filter((file) => /\bCesium\.|window\s*(\.\s*Cesium|\[\s*['"]Cesium['"]\s*\])/.test(code(file)))
    .map(relative);
  expect(globalUse).toEqual([]);
  const importers = sources.filter((file) => /from\s+'cesium'/.test(code(file))).map(relative);
  expect(importers.length).toBeGreaterThan(0);
  expect(importers.filter((file) => !file.startsWith(path.join('impl', 'cesium')))).toEqual([]);
  ['development', 'production'].forEach((mode) => {
    const config = fs.readFileSync(path.join(ROOT, 'webpack-config', `webpack.${mode}-cesium.config.js`), 'utf8');
    expect(config, mode).toMatch(/externals:\s*\{\s*cesium:\s*'Cesium',?\s*\}/);
  });
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  expect(Object.keys(pkg.dependencies || {})).not.toContain('cesium');
  expect(pkg.peerDependencies.cesium).toBeDefined();
  expect(pkg.peerDependenciesMeta.cesium).toEqual({ optional: true });
});

test('Las traducciones tienen las mismas claves en todos los idiomas y ningún valor vacío', () => {
  const [reference, ...others] = LANGS;
  const referenceKeys = Object.keys(translations[reference]).sort();
  others.forEach((lang) => {
    expect(Object.keys(translations[lang]).sort(), `claves de ${lang}`).toEqual(referenceKeys);
  });
  LANGS.forEach((lang) => {
    const empty = Object.entries(translations[lang])
      .filter(([, value]) => typeof value !== 'string' || value.trim() === '')
      .map(([key]) => key);
    expect(empty, `valores vacíos de ${lang}`).toEqual([]);
  });
});

test('Las claves que usa la fachada existen en todos los idiomas', () => {
  const keys = new Set(facadeFiles.flatMap((file) => {
    const source = code(file);
    return [
      ...[...source.matchAll(/getValue\(\s*'([^']+)'\s*[,)]/g)].map((match) => match[1]),
      ...[...source.matchAll(/'(exception\.impl[a-z_]*)'/g)].map((match) => match[1]),
    ];
  }));
  expect(keys.size).toBeGreaterThan(0);
  const missing = LANGS.flatMap((lang) => [...keys]
    .filter((key) => !(key in translations[lang])
      && !Object.keys(translations[lang]).some((k) => k.startsWith(`${key}.`)))
    .map((key) => `${lang}: ${key}`));
  expect(missing).toEqual([]);
});

test('Las variables de traducción de las plantillas no se quedan sin valor', () => {
  const templates = path.join(SRC, 'templates');
  const unsupplied = fs.readdirSync(templates)
    .filter((name) => name.endsWith('.html') && name !== 'selection.html')
    .flatMap((name) => {
      const used = [...fs.readFileSync(path.join(templates, name), 'utf8')
        .matchAll(/translations\.([A-Za-z0-9_]+)/g)].map((match) => match[1]);
      const template = name.replace(/\.html$/, '');
      const users = facadeFiles
        .map(code)
        .filter((source) => new RegExp(`templates/${template}'`).test(source));
      return [...new Set(used)]
        .filter((key) => users.length > 0
          && users.every((source) => !new RegExp(`\\b${key}\\s*[:,]`).test(source)))
        .map((key) => `${name}: translations.${key}`);
    });
  expect(unsupplied).toEqual([]);
});
