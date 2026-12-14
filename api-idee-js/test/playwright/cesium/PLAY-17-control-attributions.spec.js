import { test, expect } from '@playwright/test';
import registerAttributionsTests from '../common/attributions';

registerAttributionsTests('cesium');

test('IDEE.control.Attributions (cesium) oculta la barra de créditos mientras está en el mapa', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/test/playwright/cesium/basic-cesium.html');
  const display = () => page.evaluate(() => window.mapjs.getMapImpl()
    .bottomContainer.style.display);
  await page.evaluate(() => {
    IDEE.config.baseLayer = [];
    if (IDEE.config.terrain) IDEE.config.terrain.default = [];
    window.mapjs = IDEE.map({ container: 'map', controls: [], layers: [] });
    const { scene } = window.mapjs.getMapImpl();
    scene.requestRenderMode = true;
    scene.globe.show = false;
  });
  expect(await display()).toBe('');
  await page.evaluate(async () => {
    window.control = new IDEE.control.Attributions({ collapsed: false });
    window.mapjs.addControls(window.control);
    await new Promise((resolve) => {
      const check = () => (window.control.getElement?.()?.isConnected
        ? resolve() : setTimeout(check, 50));
      check();
    });
  });
  expect(await display()).toBe('none');
  await page.evaluate(() => window.mapjs.removeControls(window.control));
  expect(await display()).toBe('');
});
