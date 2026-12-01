import { test, expect } from '@playwright/test';

// Selectores del control según la implementación
const SELECTORS = {
  ol: { thumb: '.ol-zoomslider-thumb', track: '.ol-zoomslider' },
  cesium: { thumb: '.m-panzoombar-thumb', track: '.m-panzoombar-track' },
};

const initPanzoombar = async (page, url) => {
  await page.goto(url);
  await page.evaluate(() => {
    window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
    window.mc = new IDEE.control.Panzoombar();
    window.mapjs.addControls(window.mc);
  });
};

/**
 * Registra el test del control Panzoombar para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {string} url página de pruebas con la API de la implementación
 */
const registerPanzoombarTests = (impl, url) => {
  const selectors = SELECTORS[impl];
  const thumbTop = (page) => page.locator(selectors.thumb)
    .evaluate((el) => el.getBoundingClientRect().top);

  test(`Test Panzoombar (${impl})`, async ({ page }) => {
    await initPanzoombar(page, url);

    // Se recorren todos los controles del mapa buscando el que se está probando: el core puede
    // añadir controles por defecto, así que no se asume cuántos hay ni en qué posición está.
    const info = await page.evaluate(() => {
      const controls = window.mapjs.getControls();
      let found = null;
      for (let i = 0; i < controls.length; i += 1) {
        if (controls[i].constructor.NAME === IDEE.control.Panzoombar.NAME) {
          found = controls[i];
          break;
        }
      }
      return {
        found: found !== null,
        isInstance: found instanceof IDEE.control.Panzoombar,
      };
    });
    expect(info.found).toBe(true);
    expect(info.isInstance).toBe(true);
  });

  test(`Panzoombar renderiza la barra de zoom con su control deslizante (${impl})`, async ({ page }) => {
    await initPanzoombar(page, url);

    await expect(page.locator('.m-panzoombar')).toBeVisible();
    await expect(page.locator(selectors.track)).toBeVisible();
    await expect(page.locator(selectors.thumb)).toBeVisible();
  });

  test(`Panzoombar mueve el control deslizante al acercar el zoom (${impl})`, async ({ page }) => {
    await initPanzoombar(page, url);
    const before = await thumbTop(page);

    await page.evaluate(() => window.mapjs.setZoom(window.mapjs.getZoom() + 1));

    // Al aumentar el zoom el deslizante sube (su posición superior disminuye)
    await expect.poll(() => thumbTop(page)).toBeLessThan(before);
  });

  test(`Panzoombar se elimina del mapa con removeControls (${impl})`, async ({ page }) => {
    await initPanzoombar(page, url);
    await expect(page.locator('.m-panzoombar')).toBeVisible();

    await page.evaluate(() => window.mapjs.removeControls(window.mc));

    await expect(page.locator('.m-panzoombar')).toHaveCount(0);
    // No debe quedar ningún Panzoombar entre los controles (puede haber otros del core)
    const remaining = await page.evaluate(() => window.mapjs.getControls()
      .filter((control) => control.constructor.NAME === IDEE.control.Panzoombar.NAME).length);
    expect(remaining).toBe(0);
  });
};

export default registerPanzoombarTests;
