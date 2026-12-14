import { test, expect } from '@playwright/test';
import { ByteSource } from '../../../src/facade/js/datasource/contracts';
import RangeGeoPackage from '../../../src/facade/js/datasource/geopackage/RangeGeoPackage';
import { getValue } from '../../../src/facade/js/i18n/language';
import { createVisorGeoPackage, PNG_1PX } from './fixtures/visorgeopackage';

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

test('atributos: la lectura por rangos devuelve filas, BLOB y textos grandes, y rechaza tablas vectoriales', async () => {
  const html = `<p>${'x'.repeat(300000)}</p>`;
  const pack = new RangeGeoPackage(new MemoryBytes(new Uint8Array(await createVisorGeoPackage({ html }))));
  const [normative] = await pack.getAttributeRows('visor_Normative');
  const [image] = await pack.getAttributeRows('images');
  expect(normative.fullContent).toBe(html);
  expect(Buffer.from(image.image).equals(PNG_1PX)).toBe(true);
  expect(await pack.getAttributeRows('visor_Vinculaciones')).toHaveLength(4);
  await expect(pack.getAttributeRows('zonas'))
    .rejects.toBe(`${getValue('exception').geopackage_attribute_table} (zonas)`);
});
