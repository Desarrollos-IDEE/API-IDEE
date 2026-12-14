import { test, expect } from '@playwright/test';
import { normalizeOptions } from '../../../src/facade/js/utils/options';

const BBOX = [100000, 4000000, 200000, 4100000];
const CENTER = [120000, 4050000];

const codes = (result) => result.errors.map(({ index, code }) => [index, code]);

test('acepta bbox y center + zoom sin title ni preview', () => {
  const result = normalizeOptions([
    { id: 'zona-a', bbox: BBOX },
    { id: 'zona-b', center: CENTER, zoom: 10 },
  ]);
  expect(result.errors).toEqual([]);
  expect(result.warnings).toEqual([]);
  expect(result.options).toEqual([
    {
      index: 0, id: 'zona-a', label: 'zona-a', preview: null, bbox: BBOX,
    },
    {
      index: 1, id: 'zona-b', label: 'zona-b', preview: null, center: CENTER, zoom: 10,
    },
  ]);
});

test('rechaza las modalidades incompletas o mezcladas, también con valores vacíos', () => {
  const result = normalizeOptions([
    { id: 'a', center: CENTER },
    { id: 'b', zoom: 8 },
    { id: 'c', bbox: BBOX, center: CENTER },
    { id: 'd', bbox: BBOX, zoom: 8 },
    { id: 'e', bbox: BBOX, center: CENTER, zoom: 8 },
    { id: 'f', bbox: null, center: CENTER, zoom: 8 },
    { id: 'g', center: '', zoom: 8 },
    { id: 'h', title: 'Sin modalidad' },
  ]);
  expect(result.options).toEqual([]);
  expect(codes(result)).toEqual([
    [0, 'center_without_zoom'],
    [1, 'zoom_without_center'],
    [2, 'mixed_modes'],
    [3, 'mixed_modes'],
    [4, 'mixed_modes'],
    [5, 'mixed_modes'],
    [6, 'invalid_center'],
    [7, 'no_spatial'],
  ]);
});

test('valida longitudes, valores finitos, límites del bbox y zoom', () => {
  const result = normalizeOptions([
    { id: 'a', bbox: [1, 2, 3] },
    { id: 'b', bbox: [200000, 4000000, 100000, 4100000] },
    { id: 'c', bbox: [1, 2, Infinity, 4] },
    { id: 'd', center: [1], zoom: 8 },
    { id: 'e', center: [1, 2, 3, 4], zoom: 8 },
    { id: 'f', center: [1, Number.NaN], zoom: 8 },
    { id: 'g', center: CENTER, zoom: -1 },
    { id: 'h', center: CENTER, zoom: 'diez' },
  ]);
  expect(result.options).toEqual([]);
  expect(codes(result)).toEqual([
    [0, 'invalid_bbox'],
    [1, 'invalid_bbox'],
    [2, 'invalid_bbox'],
    [3, 'invalid_center'],
    [4, 'invalid_center'],
    [5, 'invalid_center'],
    [6, 'invalid_zoom'],
    [7, 'invalid_zoom'],
  ]);
});

test('admite los formatos históricos y conserva la Z', () => {
  const { options, errors } = normalizeOptions([
    { id: 'a', bbox: '-1200091.44, 4348955.79, 365338.89, 5441088.05' },
    { id: 'b', bbox: '115720.89,4658411.43,507078.47,4931444.50' },
    { id: 'c', center: '-1844272.61, 3228700.07', zoom: '8' },
    { id: 'd', center: '-1852634.6, 3283360.8, 3715', zoom: 13 },
    { id: 'e', center: ['-1852634.6', '3283360.8', '3715'], zoom: 13 },
  ]);
  expect(errors).toEqual([]);
  expect(options.map((option) => option.bbox || option.center)).toEqual([
    [-1200091.44, 4348955.79, 365338.89, 5441088.05],
    [115720.89, 4658411.43, 507078.47, 4931444.5],
    [-1844272.61, 3228700.07],
    [-1852634.6, 3283360.8, 3715],
    [-1852634.6, 3283360.8, 3715],
  ]);
  expect(options[2].zoom).toBe(8);
});

test('genera ids que faltan y excluye los repetidos o de tipo no admitido', () => {
  const result = normalizeOptions([
    { bbox: BBOX },
    { id: 'selectionzoom-1', bbox: BBOX },
    { id: 'zona', bbox: BBOX },
    { id: 'zona', bbox: BBOX },
    { id: { nombre: 'zona' }, bbox: BBOX },
    { id: 7, center: CENTER, zoom: 9 },
  ]);
  expect(result.options.map(({ id, label }) => [id, label])).toEqual([
    ['selectionzoom-1-2', 'selectionzoom-1-2'],
    ['selectionzoom-1', 'selectionzoom-1'],
    ['zona', 'zona'],
    ['7', '7'],
  ]);
  expect(codes(result)).toEqual([[3, 'duplicated_id'], [4, 'invalid_id']]);
});

test('title y preview son opcionales, literales, y se ignoran si tienen otro tipo', () => {
  const result = normalizeOptions([
    {
      id: 'a', title: 'Illes Balears', preview: 'images/baleares.png', bbox: BBOX,
    },
    {
      id: 'b', title: { es: 'Mallorca' }, preview: 42, bbox: BBOX,
    },
    {
      id: 'c', title: '', preview: '', bbox: BBOX,
    },
  ]);
  expect(result.errors).toEqual([]);
  expect(result.options.map(({ label, preview }) => [label, preview])).toEqual([
    ['Illes Balears', 'images/baleares.png'],
    ['b', null],
    ['c', null],
  ]);
  expect(result.warnings.map(({ index, code }) => [index, code])).toEqual([
    [1, 'invalid_title'],
    [1, 'invalid_preview'],
  ]);
});

test('no modifica las opciones de entrada y acepta su JSON en una cadena', () => {
  const input = [{ id: 'a', center: '1, 2, 3', zoom: '8' }];
  const copy = JSON.parse(JSON.stringify(input));
  normalizeOptions(input);
  expect(input).toEqual(copy);

  expect(normalizeOptions(JSON.stringify(input)).options[0].center).toEqual([1, 2, 3]);
  expect(codes(normalizeOptions('no es JSON'))).toEqual([[null, 'invalid_options']]);
  expect(codes(normalizeOptions([null, 'texto']))).toEqual([[0, 'invalid_option'], [1, 'invalid_option']]);
});
