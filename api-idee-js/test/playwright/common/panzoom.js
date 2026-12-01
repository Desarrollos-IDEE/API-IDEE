import { test, expect } from '@playwright/test';

// Selectores de los botones de zoom según la implementación
const SELECTORS = {
  ol: { zoomIn: '.ol-zoom-in', zoomOut: '.ol-zoom-out' },
  cesium: { zoomIn: '.m-panzoom-zoom-in', zoomOut: '.m-panzoom-zoom-out' },
};

const initPanzoom = async (page, url, controlOptions = {}) => {
  await page.goto(url);
  await page.evaluate((options) => {
    window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
    window.mc = new IDEE.control.Panzoom(options);
    window.mapjs.addControls(window.mc);
  }, controlOptions);
};

const getZoom = (page) => page.evaluate(() => window.mapjs.getZoom());

/**
 * Registra el test del control Panzoom para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {string} url página de pruebas con la API de la implementación
 */
const registerPanzoomTests = (impl, url) => {
  const selectors = SELECTORS[impl];

  test(`Test Panzoom (${impl})`, async ({ page }) => {
    await initPanzoom(page, url);

    // Se recorren todos los controles del mapa buscando el que se está probando: el core puede
    // añadir controles por defecto, así que no se asume cuántos hay ni en qué posición está.
    const info = await page.evaluate(() => {
      const controls = window.mapjs.getControls();
      let found = null;
      for (let i = 0; i < controls.length; i += 1) {
        if (controls[i].constructor.NAME === IDEE.control.Panzoom.NAME) {
          found = controls[i];
          break;
        }
      }
      return {
        found: found !== null,
        isInstance: found instanceof IDEE.control.Panzoom,
      };
    });
    expect(info.found).toBe(true);
    expect(info.isInstance).toBe(true);
  });

  test(`Panzoom renderiza los botones de zoom con sus tooltips (${impl})`, async ({ page }) => {
    await initPanzoom(page, url, { tooltipZoomIn: 'Acercar', tooltipZoomOut: 'Alejar' });

    await expect(page.locator('.m-panzoom')).toBeVisible();
    await expect(page.locator(selectors.zoomIn)).toBeVisible();
    await expect(page.locator(selectors.zoomIn)).toHaveAttribute('title', 'Acercar');
    await expect(page.locator(selectors.zoomOut)).toBeVisible();
    await expect(page.locator(selectors.zoomOut)).toHaveAttribute('title', 'Alejar');
  });

  test(`Panzoom aumenta el zoom al pulsar el botón de acercar (${impl})`, async ({ page }) => {
    await initPanzoom(page, url);
    const before = await getZoom(page);

    await page.locator(selectors.zoomIn).click();

    // El zoom puede animarse, por eso se espera hasta que cambie
    await expect.poll(() => getZoom(page)).toBeGreaterThan(before);
  });

  test(`Panzoom reduce el zoom al pulsar el botón de alejar (${impl})`, async ({ page }) => {
    await initPanzoom(page, url);
    const before = await getZoom(page);

    // En Cesium cada clic aleja solo ~0,6 niveles y getZoom() devuelve un valor redondeado,
    // por lo que se pulsa dos veces para que el cambio sea siempre observable.
    await page.locator(selectors.zoomOut).click();
    await page.locator(selectors.zoomOut).click();

    await expect.poll(() => getZoom(page)).toBeLessThan(before);
  });
};

export default registerPanzoomTests;
