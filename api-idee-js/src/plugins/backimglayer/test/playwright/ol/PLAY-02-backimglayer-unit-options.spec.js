import { test, expect } from '@playwright/test';
import { parseRestOptions, toRestOptions } from '../../../src/facade/js/backgroundoptions';

const legacyTurnLayerOptsIntoUrl = (layerOpts) => {
  let ids = '';
  let titles = '';
  let previews = '';
  let layersUrl = '';
  layerOpts.forEach((l) => {
    if (layerOpts.indexOf(l) !== 0) {
      ids += ',';
      titles += ',';
      previews += ',';
      layersUrl += ',';
    }
    ids += l.id;
    titles += l.title;
    previews += l.preview;
    l.layers.forEach((layer) => {
      const visible = layer.options.visibility === undefined ? true : layer.options.visibility;
      if (l.layers.indexOf(layer) !== 0) layersUrl += 'sumar';
      if (Object.keys(layer.options).length > 0) {
        layersUrl += `${layer.options.type}*${layer.options.url}*${layer.options.name}`;
        layersUrl += `*${layer.options.matrixSet}*${layer.options.legend}*${layer.options.transparent}`;
        layersUrl += `*${layer.options.format}*${layer.options.displayInLayerSwitcher}`;
        layersUrl += `*${layer.options.queryable}*${visible}`;
      } else {
        layersUrl += `${layer.type}*${layer.name}*${layer.url}*${layer.isVisible()}`;
        layersUrl += `*${layer.transparent}*${layer.tileGridMaxZoom}`;
      }
    });
  });
  return `${ids}*!${titles}*!${previews}*!${layersUrl}`;
};

const wmtsLayer = (name, options = {}) => ({
  options: {
    type: 'WMTS',
    url: 'https://www.ign.es/wmts/ign-base?',
    name,
    matrixSet: 'GoogleMapsCompatible',
    legend: name,
    transparent: false,
    format: 'image/jpeg',
    displayInLayerSwitcher: false,
    queryable: false,
    ...options,
  },
});

const xyzLayer = {
  options: {},
  type: 'XYZ',
  name: 'PNOA-MA',
  url: 'https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg',
  isVisible: () => true,
  transparent: false,
  tileGridMaxZoom: 19,
};

const LAYER_OPTS = [
  {
    id: 'mapa', title: 'Mapa', preview: 'mapa.png', layers: [wmtsLayer('IGNBaseTodo')],
  },
  {
    id: 'hibrido',
    title: 'Híbrido',
    preview: undefined,
    layers: [xyzLayer, wmtsLayer('IGNBaseOrto', { transparent: true, visibility: false })],
  },
];

test('las opciones REST se separan por comas y sus capas apiladas por "sumar"', () => {
  expect(parseRestOptions({
    ids: 'mapa,hibrido',
    titles: 'Mapa,Híbrido',
    previews: 'a.png, b.png',
    layers: 'QUICK*BASE_MapaBase_IGNBaseTodo_WMTS ,WMTS*x*ortoSumado*GoogleMapsCompatiblesumarQUICK*etiquetas',
  })).toEqual([
    {
      id: 'mapa', title: 'Mapa', preview: 'a.png', layerSpecs: ['QUICK*BASE_MapaBase_IGNBaseTodo_WMTS '],
    },
    {
      id: 'hibrido',
      title: 'Híbrido',
      preview: ' b.png',
      layerSpecs: ['WMTS*x*ortoSumado*GoogleMapsCompatible', 'QUICK*etiquetas'],
    },
  ]);
});

test('layerOpts se convierte en parámetros REST igual que el antiguo turnLayerOptsIntoUrl', () => {
  const {
    ids, titles, previews, layers,
  } = toRestOptions(LAYER_OPTS);
  expect(`${ids}*!${titles}*!${previews}*!${layers}`).toBe(legacyTurnLayerOptsIntoUrl(LAYER_OPTS));
});

test('los parámetros REST de layerOpts vuelven a leerse con la misma estructura', () => {
  const parsed = parseRestOptions(toRestOptions(LAYER_OPTS));
  expect(parsed.map(({ id, title }) => [id, title])).toEqual([['mapa', 'Mapa'], ['hibrido', 'Híbrido']]);
  expect(parsed.map(({ layerSpecs }) => layerSpecs.length)).toEqual([1, 2]);
  expect(parsed[1].layerSpecs[1]).toBe(
    'WMTS*https://www.ign.es/wmts/ign-base?*IGNBaseOrto*GoogleMapsCompatible*IGNBaseOrto*true*image/jpeg*false*false*false',
  );
});

test('una WMTS real completa con sus propios datos los campos que no están en options', () => {
  const layer = {
    options: { useCapabilities: false, format: 'image/png' },
    type: 'WMTS',
    url: 'https://www.ign.es/wmts/ign-base?',
    name: 'IGNBaseTodo',
    matrixSet: 'GoogleMapsCompatible',
    legend: 'Mapa',
    transparent: false,
    displayInLayerSwitcher: false,
    isQueryable: () => false,
    isExtractable: () => false,
    useCapabilities: false,
  };
  const { layers } = toRestOptions([{
    id: 'mapa', title: 'Mapa', preview: '', layers: [layer],
  }]);
  expect(layers).toBe(
    'WMTS*https://www.ign.es/wmts/ign-base?*IGNBaseTodo*GoogleMapsCompatible*Mapa*false*image/png*false*false*true*false',
  );
});

test('las capas de otro tipo usan su cadena REST estándar o, si no tienen, la salida anterior', () => {
  const standard = { ...xyzLayer, getRestLayer: () => 'XYZ*url=https://xyz.test/{z}/{x}/{y}.png;name=xyz' };
  const notRepresentable = { ...xyzLayer, getRestLayer: () => null };
  const { layers } = toRestOptions([{
    id: 'xyz', title: 'XYZ', preview: '', layers: [standard, notRepresentable],
  }]);
  expect(layers).toBe(`XYZ*url=https://xyz.test/{z}/{x}/{y}.png;name=xyzsumar${
    legacyTurnLayerOptsIntoUrl([{
      id: 'xyz', title: 'XYZ', preview: '', layers: [xyzLayer],
    }]).split('*!')[3]}`);
});
