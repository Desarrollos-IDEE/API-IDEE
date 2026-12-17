import { test, expect } from '@playwright/test';

// Contenedores y botones del control MeasureBar (mismas clases en OL y Cesium)
const SELECTORS = {
  panel: '.m-control-panel.m-control-measurebar',
  length: '.m-measurelength-container',
  area: '.m-measurearea-container',
  clear: '.m-measureclear-container',
  lengthBtn: '#measurebar-length-btn',
  areaBtn: '#measurebar-area-btn',
  clearBtn: '#measurebar-clear-btn',
};

// Indica si el control MeasureBar está entre los controles del mapa. El core puede añadir
// controles por defecto, así que no se asume cuántos hay ni en qué posición está.
const getMeasureBarInfo = (page) => page.evaluate(() => {
  const found = window.mapjs.getControls()
    .find((control) => control.constructor.NAME === IDEE.control.MeasureBar.NAME);
  return {
    found: found !== undefined,
    isMeasureBar: found instanceof IDEE.control.MeasureBar,
  };
});

// Estado real (activo/inactivo) de las herramientas de medición. Se consulta la
// implementación y no la clase CSS, porque OL no la actualiza al desactivar la herramienta.
const getActive = (page) => page.evaluate(() => {
  const state = (Ctor) => window.mapjs.getControls()
    .find((control) => control instanceof Ctor).getImpl().active === true;
  return {
    length: state(IDEE.control.MeasureLength),
    area: state(IDEE.control.MeasureArea),
  };
});

// Tooltips con el resultado de las mediciones terminadas (los que quedan fijos en el mapa)
const FINISHED_TOOLTIPS = '.m-measure-tooltip.measure.static';

/**
 * Dibuja una geometría con clics reales sobre el mapa y la termina con doble clic en el
 * último vértice. Los puntos son desplazamientos en píxeles respecto al centro del mapa,
 * lejos de los paneles de controles.
 *
 * @param {Page} page página de Playwright
 * @param {Array<Array<number>>} offsets desplazamientos [dx, dy] de cada vértice
 */
const drawGeometry = async (page, offsets) => {
  const box = await page.locator('#map').boundingBox();
  const points = offsets.map(([dx, dy]) => ({
    x: box.x + (box.width / 2) + dx,
    y: box.y + (box.height / 2) + dy,
  }));
  const last = points.pop();
  // eslint-disable-next-line no-restricted-syntax
  for (const point of points) {
    // Se mueve el ratón antes de pulsar para que el control actualice su tooltip
    await page.mouse.move(point.x, point.y, { steps: 3 });
    await page.mouse.click(point.x, point.y);
  }
  await page.mouse.move(last.x, last.y, { steps: 3 });
  await page.mouse.dblclick(last.x, last.y);
};

/**
 * Registra el test del control MeasureBar para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {string} url página de pruebas con la API de la implementación
 */
const registerMeasureBarTests = (impl, url) => {
  test.describe.configure({ timeout: impl === 'cesium' ? 120000 : 30000 });

  test(`Test MeasureBar (${impl})`, async ({ page }) => {
    await page.goto(url);

    await page.evaluate(() => {
      window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
      window.mc = new IDEE.control.MeasureBar({ collapsed: false });
      window.mapjs.addControls(window.mc);
    });

    // El control se ha añadido al mapa
    const info = await getMeasureBarInfo(page);
    expect(info.found, 'El mapa debe tener el control MeasureBar añadido').toBe(true);
    expect(info.isMeasureBar, 'El control añadido debe ser una instancia de IDEE.control.MeasureBar').toBe(true);

    // Se muestran los tres botones con sus tooltips
    const length = page.locator(SELECTORS.length);
    const area = page.locator(SELECTORS.area);
    const clear = page.locator(SELECTORS.clear);
    await expect(page.locator(SELECTORS.panel), 'El control MeasureBar debe verse en el mapa').toBeVisible();
    await expect(page.locator(SELECTORS.lengthBtn), 'Debe verse el botón de medir distancias').toBeVisible();
    await expect(page.locator(SELECTORS.lengthBtn), 'El botón de distancias debe tener el tooltip "Medir distancias"').toHaveAttribute('title', 'Medir distancias');
    await expect(page.locator(SELECTORS.areaBtn), 'Debe verse el botón de medir área').toBeVisible();
    await expect(page.locator(SELECTORS.areaBtn), 'El botón de área debe tener el tooltip "Medir área"').toHaveAttribute('title', 'Medir área');
    await expect(page.locator(SELECTORS.clearBtn), 'Debe verse el botón de borrar medidas').toBeVisible();
    await expect(page.locator(SELECTORS.clearBtn), 'El botón de borrar debe tener el tooltip "Borrar medidas"').toHaveAttribute('title', 'Borrar medidas');

    // Ninguna herramienta está activa al inicio
    expect(await getActive(page), 'Al inicio no debe haber ninguna herramienta activa')
      .toEqual({ length: false, area: false });

    // Al pulsar distancias se activa solo esa herramienta
    await page.locator(SELECTORS.lengthBtn).click();
    await expect(length, 'Al pulsar distancias el botón debe marcarse como activo').toHaveClass(/activated/);
    expect(await getActive(page), 'Al pulsar distancias solo debe estar activa esa herramienta')
      .toEqual({ length: true, area: false });

    // Mide una línea de dos vértices: el resultado queda fijo en el mapa, en m o km
    const medidas = page.locator(FINISHED_TOOLTIPS);
    const distancias = medidas.filter({ hasText: /^\d[\d.,]*\s(m|km)$/ });
    await drawGeometry(page, [[-150, 0], [150, 0]]);
    await expect(medidas, 'Al terminar la línea debe quedar una medida en el mapa').toHaveCount(1);
    await expect(distancias, 'La medida de la línea debe ser una distancia en m o km').toHaveCount(1);

    // Al pulsar área se activa y se desactiva distancias (solo una herramienta a la vez)
    await page.locator(SELECTORS.areaBtn).click();
    await expect(area, 'Al pulsar área el botón debe marcarse como activo').toHaveClass(/activated/);
    expect(await getActive(page), 'Al pulsar área solo debe estar activa esa herramienta')
      .toEqual({ length: false, area: true });

    // Mide un polígono de tres vértices (triángulo): se suma una medida, en m2, ha o km2. No se
    // asume el orden de las medidas en el DOM, que depende de la implementación
    const areas = medidas.filter({ hasText: /^\d[\d.,]*\s(m2|ha|km2)$/ });
    await drawGeometry(page, [[-150, 80], [0, -80], [150, 80]]);
    await expect(medidas, 'Al terminar el polígono debe haber dos medidas en el mapa').toHaveCount(2);
    await expect(areas, 'La medida del polígono debe ser un área en m2, ha o km2').toHaveCount(1);
    await expect(distancias, 'La medida de la línea debe conservarse al medir el polígono').toHaveCount(1);

    // Al pulsar borrar se eliminan las medidas y se desactivan las herramientas
    await clear.locator('button').click();
    await expect(medidas, 'Tras borrar no debe quedar ninguna medida en el mapa').toHaveCount(0);
    expect(await getActive(page), 'Tras borrar no debe haber ninguna herramienta activa')
      .toEqual({ length: false, area: false });

    // Elimina el control del mapa. Las llaves evitan devolver el mapa que retorna
    // removeControls: Playwright intentaría serializarlo y en Cesium es demasiado grande
    await page.evaluate(() => {
      window.mapjs.removeControls(window.mc);
    });

    const infoTrasEliminar = await getMeasureBarInfo(page);
    expect(infoTrasEliminar.found, 'Tras eliminarlo, el mapa no debe tener el control MeasureBar').toBe(false);
    await expect(page.locator(SELECTORS.panel), 'Tras eliminarlo, el panel MeasureBar no debe existir').toHaveCount(0);
    await expect(length, 'Tras eliminarlo, el botón de distancias no debe existir').toHaveCount(0);
    await expect(area, 'Tras eliminarlo, el botón de área no debe existir').toHaveCount(0);
    await expect(clear, 'Tras eliminarlo, el botón de borrar no debe existir').toHaveCount(0);
  });
};

export default registerMeasureBarTests;
