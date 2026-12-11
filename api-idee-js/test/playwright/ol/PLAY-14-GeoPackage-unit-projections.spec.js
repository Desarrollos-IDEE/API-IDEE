import { test, expect } from '@playwright/test';
import { ByteSource } from '../../../src/facade/js/datasource/contracts';
import RangeGeoPackage from '../../../src/facade/js/datasource/geopackage/RangeGeoPackage';
import { registerPackageProjections } from '../../../src/facade/js/datasource/geopackage/ProjectionRegistry';
import { createGeoPackage } from './fixtures/geopackage';

class MemoryBytes extends ByteSource {
  constructor(bytes) {
    super();
    this.bytes = bytes;
  }

  read(offset, length) {
    return Promise.resolve(this.bytes.subarray(offset, offset + length));
  }

  dispose() {
    this.bytes = null;
  }
}

const UTM30 = '+proj=utm +zone=30 +ellps=GRS80 +units=m +no_defs';
const resolveFromApi = (code) => (code === 'EPSG:25830' ? UTM30 : null);

test('proyecciones: solo se registran los códigos que el lector no conoce y la API sí', () => {
  const loaded = [];
  const projection = {
    hasProjection: (name) => name === 'EPSG:4326',
    loadProjection: (name, definition) => loaded.push([name, definition]),
  };
  registerPackageProjections([
    { organization: 'NONE', organization_coordsys_id: -1, definition: 'undefined' },
    { organization: 'EPSG', organization_coordsys_id: 4326, definition: 'EPSG:4326' },
    { organization: 'EPSG', organization_coordsys_id: 25830, definition: 'EPSG:25830' },
    { organization: 'EPSG', organization_coordsys_id: 32630, definition: 'EPSG:32630' },
  ], resolveFromApi, projection);
  expect(loaded).toEqual([['EPSG:25830', UTM30]]);
});

test('proyecciones: la lectura por rangos abre un paquete con la SRS definida solo por su código', async () => {
  const bytes = new Uint8Array(await createGeoPackage('srscode'));
  const pack = new RangeGeoPackage(new MemoryBytes(bytes), {}, { resolveProjection: resolveFromApi });
  expect((await pack.getMetadata()).tables.places.srs.id).toBe(25830);
});
