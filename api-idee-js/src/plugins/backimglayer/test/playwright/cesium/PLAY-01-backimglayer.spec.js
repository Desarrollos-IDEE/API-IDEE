import { test, expect } from '@playwright/test';
import {
  registerBackImgLayerTests, openMap, backgroundState, REST_OPTIONS, MAPLIBRE_OPTIONS,
} from '../common/backimglayer';

registerBackImgLayerTests('cesium');

test.describe('BackImgLayer (cesium), comportamiento propio de Cesium', () => {
  test.describe.configure({ timeout: 120000 });

  test('las capas de la opción quedan en imageryLayers por debajo de las del usuario', async ({ page }) => {
    await openMap(page, 'cesium', { plugin: { ...REST_OPTIONS, layerId: 1 }, userLayer: true });
    await expect.poll(() => page.evaluate(() => {
      const imagery = window.mapjs.getMapImpl().imageryLayers;
      const indices = ['orto', 'etiquetas', 'usuario'].map((name) => {
        const layer = window.mapjs.getLayers().find((candidate) => candidate.name === name);
        return imagery.indexOf(layer.getImpl().getLayer());
      });
      const ordered = indices.every((index, position) => index > -1
        && (position === 0 || index > indices[position - 1]));
      return { ordered, indices };
    }), { timeout: 30000 }).toMatchObject({ ordered: true });
  });

  test('una opción que Cesium no puede cargar sale deshabilitada y no se elige', async ({ page }) => {
    await openMap(page, 'cesium', { plugin: { ...MAPLIBRE_OPTIONS, layerId: 1 } });
    const unsupported = page.locator('#backimglayer-layer-btn');
    await expect(unsupported).toHaveAttribute('aria-disabled', 'true');
    await expect(unsupported).toHaveAttribute('title', /implementación actual del mapa/);
    const firstOption = { active: 0, visible: true, layers: [['mapa', 0]] };
    expect(await backgroundState(page)).toMatchObject(firstOption);
    await unsupported.click({ force: true });
    await unsupported.press('Enter');
    expect(await backgroundState(page)).toMatchObject(firstOption);
  });
});
