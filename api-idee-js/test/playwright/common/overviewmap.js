import { test, expect } from '@playwright/test';

// Selectores del control según la implementación. El panel y el botón son comunes porque los
// crea el propio panel de controles; el minimapa y su recuadro dependen de la implementación.
const SELECTORS = {
  ol: { overview: '.ol-overviewmap', map: '.ol-overviewmap-map' },
  cesium: { overview: '.m-cesium-overviewmap', map: '.m-cesium-overviewmap-map' },
};
const PANEL = '.m-control-panel.m-control-overviewmap';
const BUTTON = '.m-overviewmap-button';

// Indica si el control OverviewMap está entre los controles del mapa. El core puede añadir
// controles por defecto, así que no se asume cuántos hay ni en qué posición está.
const getOverviewMapInfo = (page) => page.evaluate(() => {
  const found = window.mapjs.getControls()
    .find((control) => control.constructor.NAME === IDEE.control.OverviewMap.NAME);
  return {
    found: found !== undefined,
    isOverviewMap: found instanceof IDEE.control.OverviewMap,
  };
});

// Tamaño del recuadro que marca en el minimapa la zona visible del mapa principal. En OL es un
// elemento del DOM (píxeles); en Cesium es una polilínea (se mide su mayor distancia en el globo).
const getBoxSize = (page, impl) => page.evaluate((implementation) => {
  if (implementation === 'ol') {
    const box = document.querySelector('.ol-overviewmap-box');
    return box ? box.getBoundingClientRect().width : 0;
  }
  const control = window.mapjs.getControls()
    .find((c) => c.constructor.NAME === IDEE.control.OverviewMap.NAME);
  const positions = control.getImpl().boxLine_?.positions ?? [];
  let max = 0;
  positions.forEach((a) => positions.forEach((b) => {
    max = Math.max(max, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
  }));
  return max;
}, impl);

// Centro (x) y ancho visible del mapa principal. OL los da en la proyección del mapa (metros) y
// Cesium en grados, pero en ambos la x crece hacia el este y se pueden comparar entre sí.
const getView = (page) => page.evaluate(() => {
  const bbox = window.mapjs.getBbox();
  return { x: window.mapjs.getCenter().x, width: bbox.x.max - bbox.x.min };
});

/**
 * Arrastra el recuadro del minimapa desde el centro del minimapa (donde está el recuadro, que
 * marca el centro del mapa principal) hacia la derecha, con un movimiento real del ratón.
 *
 * @param {Page} page página de Playwright
 * @param {string} mapSelector selector del contenedor del minimapa
 * @param {number} dx desplazamiento horizontal en píxeles
 */
const dragBox = async (page, mapSelector, dx) => {
  const box = await page.locator(mapSelector).boundingBox();
  const x = box.x + (box.width / 2);
  const y = box.y + (box.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 10 });
  await page.mouse.up();
};

/**
 * Registra el test del control OverviewMap para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {string} url página de pruebas con la API de la implementación
 */
const registerOverviewMapTests = (impl, url) => {
  test.describe.configure({ timeout: impl === 'cesium' ? 120000 : 30000 });

  const selectors = SELECTORS[impl];

  test(`Test OverviewMap (${impl})`, async ({ page }) => {
    await page.goto(url);

    await page.evaluate(() => {
      window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
      window.mc = new IDEE.control.OverviewMap({
        collapsed: false,
        collapsible: true,
        tooltip: 'Mapa general',
      });
      window.mapjs.addControls(window.mc);
    });

    // El control se ha añadido al mapa
    const info = await getOverviewMapInfo(page);
    expect(info.found, 'El mapa debe tener el control OverviewMap añadido').toBe(true);
    expect(info.isOverviewMap, 'El control añadido debe ser una instancia de IDEE.control.OverviewMap').toBe(true);

    // Se muestra el panel con su botón (con tooltip) y el minimapa desplegado
    const panel = page.locator(PANEL);
    const button = page.locator(BUTTON);
    await expect(panel, 'El control OverviewMap debe verse en el mapa').toBeVisible();
    await expect(button, 'Debe verse el botón del control').toBeVisible();
    await expect(button, 'El botón debe tener el tooltip "Mapa general"').toHaveAttribute('title', 'Mapa general');
    await expect(panel, 'Con collapsed: false el panel debe estar desplegado').toHaveClass(/opened/);
    await expect(page.locator(selectors.overview), 'Debe verse el contenedor del minimapa').toBeVisible();
    await expect(page.locator(selectors.map), 'Debe verse el minimapa').toBeVisible();

    // El recuadro del minimapa se dibuja. Puede tardar: se encuadra tras el toggleDelay (1 s)
    // y el primer render completo, que en Cesium con render por software es lento
    await expect.poll(() => getBoxSize(page, impl), {
      message: 'Debe dibujarse en el minimapa el recuadro de la zona visible',
      timeout: 30000,
    }).toBeGreaterThan(0);

    // Al acercar el mapa principal el recuadro se hace más pequeño
    const tamanoInicial = await getBoxSize(page, impl);
    await page.evaluate(() => window.mapjs.setZoom(window.mapjs.getZoom() + 2));
    await expect.poll(() => getBoxSize(page, impl), {
      message: 'Al acercar el zoom el recuadro del minimapa debe reducirse',
      timeout: 30000,
    }).toBeLessThan(tamanoInicial);

    // Al arrastrar el recuadro hacia la derecha, el mapa principal se desplaza hacia el este.
    // Se mide en proporción al ancho visible: 40 px en el minimapa mueven ~la mitad del mapa,
    // mientras que pulsar sin arrastrar solo lo mueve por redondeo (< 0,1 %). En Cesium el
    // movimiento se anima con flyTo, por eso se espera hasta que cambie.
    const vistaInicial = await getView(page);
    await dragBox(page, selectors.map, 40);
    await expect.poll(async () => ((await getView(page)).x - vistaInicial.x) / vistaInicial.width, {
      message: 'Al arrastrar el recuadro hacia la derecha el mapa principal debe moverse al este',
      timeout: 30000,
    }).toBeGreaterThan(0.1);

    // Al pulsar el botón se pliega el control y al volver a pulsarlo se despliega
    await button.click();
    await expect(panel, 'Al pulsar el botón el panel debe plegarse').not.toHaveClass(/opened/);
    await expect(page.locator(selectors.map), 'Plegado, el minimapa no debe verse').toBeHidden();
    await button.click();
    await expect(panel, 'Al volver a pulsar el botón el panel debe desplegarse').toHaveClass(/opened/);
    await expect(page.locator(selectors.map), 'Desplegado, el minimapa debe verse').toBeVisible();

    // Elimina el control del mapa. Las llaves evitan devolver el mapa que retorna
    // removeControls: Playwright intentaría serializarlo y en Cesium es demasiado grande
    await page.evaluate(() => {
      window.mapjs.removeControls(window.mc);
    });

    const infoTrasEliminar = await getOverviewMapInfo(page);
    expect(infoTrasEliminar.found, 'Tras eliminarlo, el mapa no debe tener el control OverviewMap').toBe(false);
    await expect(panel, 'Tras eliminarlo, el panel OverviewMap no debe existir').toHaveCount(0);
    await expect(page.locator(selectors.overview), 'Tras eliminarlo, el minimapa no debe existir').toHaveCount(0);
  });
};

export default registerOverviewMapTests;
