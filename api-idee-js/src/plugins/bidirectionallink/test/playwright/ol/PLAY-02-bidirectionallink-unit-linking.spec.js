import { test, expect } from '@playwright/test';
import { detectVisorSchema, PROBLEMS } from '../../../src/facade/js/package/visorschema';
import LinkIndex from '../../../src/facade/js/linking/linkindex';
import FeatureIdentityResolver from '../../../src/facade/js/linking/featureidentityresolver';
import VisorPackageRegistry from '../../../src/facade/js/package/visorpackageregistry';

const metadataOf = (tables) => ({
  attributeTables: Object.keys(tables),
  tables: Object.fromEntries(Object.entries(tables)
    .map(([name, columns]) => [name, { columns: columns.map((column) => ({ name: column })) }])),
});

const VISOR_TABLES = {
  visor_Layers: ['id', 'name'],
  visor_Normative: ['id', 'fullContent'],
  visor_Vinculaciones: ['id', 'article_id', 'layer_id', 'geometry_id'],
};

const feature = (id) => ({ getAttribute: (name) => (name === 'id' ? id : undefined) });

test('esquema: detecta paquetes de visor, ignora los ordinarios y diagnostica los incompletos', () => {
  expect(detectVisorSchema(metadataOf(VISOR_TABLES)).capabilities)
    .toEqual({ normative: true, links: true, images: false });
  expect(detectVisorSchema(metadataOf({ details: ['id'] })).isVisorPackage).toBe(false);
  const incomplete = detectVisorSchema(metadataOf({ visor_Layers: ['id', 'name'] }));
  expect(incomplete.isVisorPackage).toBe(true);
  expect(incomplete.problems.map(({ code }) => code))
    .toEqual([PROBLEMS.MISSING_TABLE, PROBLEMS.MISSING_TABLE]);
});

test('vinculaciones: relaciones N:M sin duplicados e identidad (capa, geometría)', () => {
  const index = new LinkIndex([
    { articleId: 1, layerId: 1, geometryId: 10 },
    { articleId: 1, layerId: 1, geometryId: 11 },
    { articleId: 2, layerId: 1, geometryId: 10 },
    { articleId: 2, layerId: 1, geometryId: 10 },
    { articleId: 3, layerId: 2, geometryId: 10 },
  ]);
  expect(index.articlesOf(1, 10)).toEqual([1, 2]);
  expect(index.articlesOf(2, 10)).toEqual([3]);
  expect(index.geometriesOf(1)).toEqual([{ layerId: 1, geometryId: 10 }, { layerId: 1, geometryId: 11 }]);
  expect(index.geometriesOf(4)).toEqual([]);
});

test('resolución: el mismo id en capas distintas no se confunde', () => {
  const zona = feature(10);
  const ordenanza = feature(10);
  const layers = {
    zonas: { getFeatures: () => [zona], isVisible: () => true },
    ordenanzas: { getFeatures: () => [ordenanza], isVisible: () => true },
  };
  const resolver = new FeatureIdentityResolver(
    [{ id: 1, name: 'zonas' }, { id: 2, name: 'ordenanzas' }],
    (name) => layers[name] || null,
    () => true,
  );
  expect(resolver.identify(layers.ordenanzas, ordenanza)).toEqual({ layerId: 2, geometryId: 10 });
  const { matches, unresolved } = resolver.resolve([{ layerId: 1, geometryId: 10 }, { layerId: 1, geometryId: 99 }]);
  expect(matches.map((match) => match.feature)).toEqual([zona]);
  expect(unresolved).toHaveLength(1);
});

test('registro de paquetes: orden de llegada, retirada y etiquetas repetidas numeradas', () => {
  const registry = new VisorPackageRegistry();
  const first = { legend: 'Plan' };
  const second = { legend: 'Plan' };
  registry.add({ geopackage: second, schema: {}, arrival: 2 });
  registry.add({ geopackage: first, schema: {}, arrival: 1 });
  expect(registry.options((geopackage) => geopackage.legend))
    .toEqual([{ value: 1, label: 'Plan (1)' }, { value: 2, label: 'Plan (2)' }]);
  registry.prune((geopackage) => geopackage === second);
  expect(registry.list().map(({ geopackage }) => geopackage)).toEqual([second]);
  expect(registry.getByArrival(2).geopackage).toBe(second);
});
