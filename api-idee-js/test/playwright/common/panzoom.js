import { test, expect } from '@playwright/test';

// Selectores de los botones de zoom según la implementación
const SELECTORS = {
  ol: { zoomIn: '.ol-zoom-in', zoomOut: '.ol-zoom-out' },
  cesium: { zoomIn: '.m-panzoom-zoom-in', zoomOut: '.m-panzoom-zoom-out' },
};

const getZoom = (page) => page.evaluate(() => window.mapjs.getZoom());

// Indica si el control Panzoom está entre los controles del mapa. El core puede añadir
// controles por defecto, así que no se asume cuántos hay ni en qué posición está.
const getPanzoomInfo = (page) => page.evaluate(() => {
  const found = window.mapjs.getControls()
    .find((control) => control.constructor.NAME === IDEE.control.Panzoom.NAME);
  return {
    found: found !== undefined,
    isPanzoom: found instanceof IDEE.control.Panzoom,
  };
});

/**
 * Registra el test del control Panzoom para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {string} url página de pruebas con la API de la implementación
 */
const registerPanzoomTests = (impl, url) => {
  test.describe.configure({ timeout: impl === 'cesium' ? 120000 : 30000 });

  const selectors = SELECTORS[impl];

  test(`Test Panzoom (${impl})`, async ({ page }) => {
    await page.goto(url);

    await page.evaluate(() => {
      window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
      window.mc = new IDEE.control.Panzoom({ tooltipZoomIn: 'Acercar', tooltipZoomOut: 'Alejar' });
      window.mapjs.addControls(window.mc);
    });

    // El control se ha añadido al mapa
    const info = await getPanzoomInfo(page);
    expect(info.found, 'El mapa debe tener el control Panzoom añadido').toBe(true);
    expect(info.isPanzoom, 'El control añadido debe ser una instancia de IDEE.control.Panzoom').toBe(true);

    // Se muestran los botones de zoom con sus tooltips
    const zoomIn = page.locator(selectors.zoomIn);
    const zoomOut = page.locator(selectors.zoomOut);
    await expect(page.locator('.m-panzoom'), 'El control Panzoom debe verse en el mapa').toBeVisible();
    await expect(zoomIn, 'Debe verse el botón de acercar').toBeVisible();
    await expect(zoomIn, 'El botón de acercar debe tener el tooltip "Acercar"').toHaveAttribute('title', 'Acercar');
    await expect(zoomOut, 'Debe verse el botón de alejar').toBeVisible();
    await expect(zoomOut, 'El botón de alejar debe tener el tooltip "Alejar"').toHaveAttribute('title', 'Alejar');

    // Al pulsar acercar aumenta el zoom (puede animarse, por eso se espera hasta que cambie)
    const zoomInicial = await getZoom(page);
    await zoomIn.click();
    await expect.poll(() => getZoom(page), {
      message: 'Al pulsar acercar el zoom del mapa debe aumentar',
    }).toBeGreaterThan(zoomInicial);

    // Al pulsar alejar se reduce el zoom. En Cesium cada clic aleja solo ~0,6 niveles y
    // getZoom() devuelve un valor redondeado, por lo que se pulsa dos veces para que el
    // cambio sea siempre observable.
    const zoomAcercado = await getZoom(page);
    await zoomOut.click();
    await zoomOut.click();
    await expect.poll(() => getZoom(page), {
      message: 'Al pulsar alejar el zoom del mapa debe reducirse',
    }).toBeLessThan(zoomAcercado);

    // Elimina el control del mapa. Las llaves evitan devolver el mapa que retorna
    // removeControls: Playwright intentaría serializarlo y en Cesium es demasiado grande
    await page.evaluate(() => {
      window.mapjs.removeControls(window.mc);
    });

    const infoTrasEliminar = await getPanzoomInfo(page);
    expect(infoTrasEliminar.found, 'Tras eliminarlo, el mapa no debe tener el control Panzoom').toBe(false);
    await expect(page.locator('.m-panzoom'), 'Tras eliminarlo, el control Panzoom no debe existir').toHaveCount(0);
    await expect(zoomIn, 'Tras eliminarlo, el botón de acercar no debe existir').toHaveCount(0);
    await expect(zoomOut, 'Tras eliminarlo, el botón de alejar no debe existir').toHaveCount(0);
  });
};

export default registerPanzoomTests;
