import { test, expect } from '@playwright/test';

// Indica si el plugin MaxExtZoom está entre los plugins del mapa. El core puede añadir
// plugins por defecto, así que no se asume cuántos hay ni en qué posición está.
const getMaxExtZoomInfo = (page) => page.evaluate(() => {
  const found = window.mapjs.getPlugins().find((plugin) => plugin.name === 'maxextzoom');
  return {
    found: found !== undefined,
    isMaxExtZoom: found instanceof IDEE.plugin.MaxExtZoom,
  };
});

const getBbox = (page) => page.evaluate(() => {
  const bbox = window.mapjs.getBbox();
  return [bbox.x.min, bbox.y.min, bbox.x.max, bbox.y.max];
});

// Dos bbox son iguales si ninguna coordenada difiere más del 0,1 % del ancho/alto
// del primero (margen para redondeos de la animación y de la cámara en Cesium).
const isSameBbox = (a, b) => {
  const width = a[2] - a[0];
  const height = a[3] - a[1];
  const margins = [width, height, width, height].map((side) => Math.abs(side) * 0.001);
  return a.every((value, i) => Math.abs(value - b[i]) <= margins[i]);
};

// Espera a que termine la animación de la vista: devuelve el bbox cuando dos lecturas
// seguidas coinciden.
const getStableBbox = async (page, message) => {
  let previous = null;
  let current = null;
  await expect.poll(async () => {
    previous = current;
    current = await getBbox(page);
    return previous !== null && isSameBbox(previous, current);
  }, { message, intervals: [250] }).toBe(true);
  return current;
};

/**
 * Registra el test de MaxExtZoom para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {Object} mapOptions opciones de IDEE.map
 * @param {Object} viewOptions tercer parámetro de IDEE.map (opciones de la vista)
 */
const defineMaxExtZoomTests = (impl, mapOptions = {}, viewOptions = undefined) => {
  test(`Test MaxExtZoom (${impl})`, async ({ page }) => {
    await page.goto(`/src/plugins/maxextzoom/test/playwright/${impl}/maxextzoom-${impl}.html`);

    await page.evaluate(({ options, view }) => {
      window.mapjs = IDEE.map({ container: 'mapjs', ...options }, undefined, view);
      window.mp = new IDEE.plugin.MaxExtZoom({
        position: 'TL',
        tooltip: 'Zoom máximo',
      });
      window.mapjs.addPlugin(window.mp);
    }, { options: mapOptions, view: viewOptions });

    // El plugin se ha añadido al mapa
    const info = await getMaxExtZoomInfo(page);
    expect(info.found, 'El mapa debe tener el plugin MaxExtZoom añadido').toBe(true);
    expect(info.isMaxExtZoom, 'El plugin añadido debe ser una instancia de IDEE.plugin.MaxExtZoom').toBe(true);

    // Se muestra el botón con su tooltip
    const button = page.locator('#maxextzoom-button');
    await expect(button, 'Debe verse el botón del plugin').toBeVisible();
    await expect(button, 'El botón debe tener el tooltip "Zoom máximo"').toHaveAttribute('title', 'Zoom máximo');

    // Primer click: se guarda el bbox de la extensión máxima
    await button.click();
    const initialBbox = await getStableBbox(page, 'La vista debe estabilizarse tras el primer click');

    // Se acerca el mapa. Las llaves evitan devolver el mapa que retorna setZoom:
    // Playwright intentaría serializarlo y en Cesium es demasiado grande
    await page.evaluate(() => {
      window.mapjs.setZoom(12);
    });
    const zoomedBbox = await getStableBbox(page, 'La vista debe estabilizarse tras hacer zoom');
    expect(isSameBbox(initialBbox, zoomedBbox), 'El zoom debe cambiar el bbox del mapa').toBe(false);

    // Segundo click: el bbox debe volver a ser el del primer click
    await button.click();
    const finalBbox = await getStableBbox(page, 'La vista debe estabilizarse tras el segundo click');
    expect(
      isSameBbox(initialBbox, finalBbox),
      `Tras el segundo click el bbox debe ser el mismo que tras el primero.\nPrimero: ${initialBbox}\nSegundo: ${finalBbox}`,
    ).toBe(true);

    // Elimina el plugin del mapa (con llaves por el mismo motivo que setZoom)
    await page.evaluate(() => {
      window.mapjs.removePlugins(window.mp);
    });

    const infoAfterRemove = await getMaxExtZoomInfo(page);
    expect(infoAfterRemove.found, 'Tras eliminarlo, el mapa no debe tener el plugin MaxExtZoom').toBe(false);
    await expect(button, 'Tras eliminarlo, el botón del plugin no debe existir').toHaveCount(0);
  });
};

export default defineMaxExtZoomTests;
