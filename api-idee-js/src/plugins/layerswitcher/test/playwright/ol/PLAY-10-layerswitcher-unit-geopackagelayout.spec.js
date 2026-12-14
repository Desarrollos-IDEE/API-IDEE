import { test, expect } from '@playwright/test';
import { createStyleCatalog, STYLE_CATALOG_URL } from '../../../../../../test/playwright/ol/fixtures/visorgeopackage';
import { detectLayoutSchema } from '../../../src/facade/js/geopackagelayout/layoutschema';
import StyleCatalog from '../../../src/facade/js/geopackagelayout/stylecatalog';
import {
  FallbackStyleCatalogSource, PackageStyleCatalogSource, RemoteStyleCatalogSource,
} from '../../../src/facade/js/geopackagelayout/stylecatalogsources';
import { mapStyleVariants } from '../../../src/facade/js/geopackagelayout/rangestylemapper';
import RangeStyleBuilder from '../../../src/facade/js/geopackagelayout/rangestylebuilder';
import GeoPackageLayoutManager from '../../../src/facade/js/geopackagelayout/geopackagelayoutmanager';

const ROWS = {
  visor_Layers: [
    {
      id: 1, name: 'zonas', title: 'Zonas', layergroup_id: 1, order: 1,
    },
    {
      id: 2, name: 'ordenanzas', title: 'Ordenanzas', layergroup_id: 2, order: 0,
    },
  ],
  visor_Layergroups: [{ id: 1, title: 'Ordenación', order: 0 }, { id: 2, title: 'Detalle', order: 1 }],
  visor_Ranges: [
    {
      code: 'ZON_RES', style: 'S_residencial', layer_id: 1, title: 'Residencial', order: 0,
    },
    {
      code: 'ORD_X', style: 'S_ordenanza', layer_id: 2, title: 'Ordenanza X', order: 1,
    },
  ],
  visor_Metadata: [{ styleURL: STYLE_CATALOG_URL }],
};

const metadataOf = (rows) => ({
  attributeTables: Object.keys(rows),
  tables: Object.fromEntries(Object.entries(rows)
    .map(([table, [row]]) => [table, { columns: Object.keys(row).map((name) => ({ name })) }])),
});

const createLayer = (name, z, codes) => ({
  name,
  legend: name,
  z,
  legendURL: null,
  features: codes.map((code) => ({ style: null, getAttribute: () => code, setStyle(style) { this.style = style; } })),
  setLegend(legend) { this.legend = legend; },
  getZIndex() { return this.z; },
  setZIndex(zIndex) { this.z = zIndex; },
  getFeatures() { return this.features; },
  setLegendURL(url) { this.legendURL = url; },
  getStyle: () => null,
  on() {},
  un() {},
});

const createPackage = () => {
  const layers = {
    zonas: createLayer('zonas', 10, ['ZON_RES', 'ORD_X']),
    ordenanzas: createLayer('ordenanzas', 11, ['ORD_X', 'ORD_SIN']),
  };
  return {
    name: 'paquete',
    layers,
    whenReady: () => Promise.resolve(),
    getMetadata: () => metadataOf(ROWS),
    getAttributeRows: (table) => Promise.resolve(ROWS[table]),
    getLayer: (name) => layers[name] || null,
    getLayers: () => Object.values(layers),
  };
};

const createMap = () => ({
  layers: [],
  sections: [],
  on() {},
  un() {},
  getLayers() { return this.layers; },
  getSections() { return this.sections; },
  addSections(sections) { this.sections.push(...sections); },
  removeSections(sections) { this.sections = this.sections.filter((section) => !sections.includes(section)); },
});

const createManager = (map, getJSON = () => Promise.resolve(createStyleCatalog())) => new GeoPackageLayoutManager({
  map,
  events: { ADDED_GEOPACKAGE: 'added', REMOVED_LAYER: 'removed', LOAD: 'load' },
  createSection: (options) => ({
    title: options.title,
    children: [...options.children],
    getChildren() { return this.children; },
    setZIndex(zIndex) { [...this.children].reverse().forEach((child, index) => child.setZIndex(zIndex + index)); },
  }),
  createGeneric: (options) => ({ options }),
  getJSON,
  renderLegend: (entries) => `data:${entries.map(({ title }) => title).join('|')}`,
  notify: () => {},
  report: () => {},
  translate: (key) => key,
  onChange: () => {},
});

test('esquema: detecta los paquetes de visor y qué partes se pueden organizar', () => {
  expect(detectLayoutSchema(metadataOf(ROWS)).capabilities).toEqual({
    layers: true, folders: true, styles: true, remoteStyles: true, localStyles: false,
  });
  expect(detectLayoutSchema(metadataOf({ details: [{ id: 1 }] })).isLayoutPackage).toBe(false);
});

test('conversor: opacidad de rgba, linedash, tramas y variantes derivadas', () => {
  const catalog = new StyleCatalog(createStyleCatalog());
  const residential = mapStyleVariants(catalog.variantsOf('S_residencial')).options;
  expect(residential.polygon).toEqual({
    fill: { color: 'rgb(220,78,67)', opacity: 0.3 },
    stroke: {
      color: 'rgb(64,64,64)', opacity: 1, width: 2, linedash: [4, 2],
    },
  });
  expect(residential.line.stroke).toEqual(residential.polygon.stroke);
  expect(mapStyleVariants(catalog.variantsOf('S_industrial')).options.polygon.fill.pattern)
    .toEqual({
      name: 'hatch', color: 'rgb(175,12,12)', opacity: 1, rotation: 45, size: 1,
    });
  expect(mapStyleVariants(catalog.variantsOf('S_inexistente'))).toBeNull();
});

test('estilos: un código registrado en otra capa usa su estilo y cada rango comparte un único estilo', () => {
  const builder = new RangeStyleBuilder({
    ranges: [{
      code: 'ORD_X', style: 'S_ordenanza', layerId: 2, title: 'Ordenanza X', order: 0,
    }],
    catalog: new StyleCatalog(createStyleCatalog()),
    createGeneric: (options) => ({ options }),
  });
  expect(builder.styleFor('ORD_X', 1)).toBe(builder.styleFor('ORD_X', 2));
  expect(builder.styleFor('ORD_X', 1).options.point.radius).toBe(6);
  expect(builder.styleFor('ORD_SIN', 1)).toBeNull();
});

test('fuentes: si falla el catálogo remoto se usan los estilos del paquete', async () => {
  const catalog = await new FallbackStyleCatalogSource([
    new RemoteStyleCatalogSource(STYLE_CATALOG_URL, () => Promise.reject(new Error('sin red'))),
    new PackageStyleCatalogSource([{ points: null, lines: null, polygons: { name: 'S_a_polygons' } }]),
  ]).load();
  expect(catalog.origin).toBe('package');
  expect(catalog.failures).toHaveLength(1);
});

test('gestor: carpetas, títulos, orden y estilos; un paquete quitado no vuelve al cargar otro', async () => {
  const map = createMap();
  const manager = createManager(map);
  const first = createPackage();
  map.layers = first.getLayers();
  await manager.apply(first);
  expect(map.sections.map((section) => [section.title, section.children.map((layer) => layer.legend)]))
    .toEqual([['Ordenación', ['Zonas']], ['Detalle', ['Ordenanzas']]]);
  expect(first.layers.zonas.z).toBeGreaterThan(first.layers.ordenanzas.z);
  expect(first.layers.zonas.features[0].style.options.polygon.fill).toEqual({ color: 'rgb(220,78,67)', opacity: 0.3 });
  expect(first.layers.zonas.features[1].style.options.point.radius).toBe(6);
  expect(first.layers.ordenanzas.features[1].style).toBeNull();
  expect(first.layers.zonas.legendURL).toBe('data:Residencial|Ordenanza X');

  map.layers = [];
  map.sections.forEach((section) => section.children.splice(0));
  manager.handleRemovedLayers();
  expect(map.sections).toEqual([]);
  const second = createPackage();
  map.layers = second.getLayers();
  await Promise.all([manager.apply(first), manager.apply(second)]);
  expect(map.sections.flatMap((section) => section.children))
    .toEqual([second.layers.zonas, second.layers.ordenanzas]);
});
