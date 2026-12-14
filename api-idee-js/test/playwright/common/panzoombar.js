import { test, expect } from '@playwright/test';

// Selectores del control según la implementación
const SELECTORS = {
  ol: { thumb: '.ol-zoomslider-thumb', track: '.ol-zoomslider' },
  cesium: { thumb: '.m-panzoombar-thumb', track: '.m-panzoombar-track' },
};

// Indica si el control Panzoombar está entre los controles del mapa. El core puede añadir
// controles por defecto, así que no se asume cuántos hay ni en qué posición está.
const getPanzoombarInfo = (page) => page.evaluate(() => {
  const found = window.mapjs.getControls()
    .find((control) => control.constructor.NAME === IDEE.control.Panzoombar.NAME);
  return {
    found: found !== undefined,
    isPanzoombar: found instanceof IDEE.control.Panzoombar,
  };
});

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
    await page.goto(url);

    await page.evaluate(() => {
      window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
      window.mc = new IDEE.control.Panzoombar();
      window.mapjs.addControls(window.mc);
    });

    // El control se ha añadido al mapa
    const info = await getPanzoombarInfo(page);
    expect(info.found, 'El mapa debe tener el control Panzoombar añadido').toBe(true);
    expect(info.isPanzoombar, 'El control añadido debe ser una instancia de IDEE.control.Panzoombar').toBe(true);

    // Se muestra la barra de zoom con su control deslizante
    await expect(page.locator('.m-panzoombar'), 'El control Panzoombar debe verse en el mapa').toBeVisible();
    await expect(page.locator(selectors.track), 'Debe verse la barra de zoom').toBeVisible();
    await expect(page.locator(selectors.thumb), 'Debe verse el control deslizante de la barra').toBeVisible();

    // Al aumentar el zoom el deslizante sube (su posición superior disminuye)
    const posicionInicial = await thumbTop(page);
    await page.evaluate(() => window.mapjs.setZoom(window.mapjs.getZoom() + 1));
    await expect.poll(() => thumbTop(page), {
      message: 'Al acercar el zoom el control deslizante debe subir',
    }).toBeLessThan(posicionInicial);

    // Elimina el control del mapa. Las llaves evitan devolver el mapa que retorna
    // removeControls: Playwright intentaría serializarlo y en Cesium es demasiado grande
    await page.evaluate(() => {
      window.mapjs.removeControls(window.mc);
    });

    const infoTrasEliminar = await getPanzoombarInfo(page);
    expect(infoTrasEliminar.found, 'Tras eliminarlo, el mapa no debe tener el control Panzoombar').toBe(false);
    await expect(page.locator('.m-panzoombar'), 'Tras eliminarlo, el control Panzoombar no debe existir').toHaveCount(0);
  });
};

export default registerPanzoombarTests;
