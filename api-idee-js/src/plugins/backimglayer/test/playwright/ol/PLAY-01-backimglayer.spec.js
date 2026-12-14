import { test, expect } from '@playwright/test';
import { registerBackImgLayerTests, openMap, MAPLIBRE_OPTIONS } from '../common/backimglayer';

registerBackImgLayerTests('ol');

test('BackImgLayer (ol): la opción con una capa MapLibre está disponible en OpenLayers', async ({ page }) => {
  await openMap(page, 'ol', { plugin: { ...MAPLIBRE_OPTIONS, layerId: 0 } });
  await expect(page.locator('#backimglayer-layer-btn')).not.toHaveAttribute('aria-disabled', 'true');
});
