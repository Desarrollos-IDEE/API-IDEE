import { test, expect } from '@playwright/test';

const CONTAINER = '.m-scale-container';
const SCALE = '#m-scale-span';
const ZOOM = '#m-level-number';

const getZoom = (page) => page.evaluate(() => Number(window.mapjs.getZoom()));

// Valor numérico de la escala mostrada en el control ("1.000.000" -> 1000000)
const getShownScale = async (page) => {
  const text = await page.locator(SCALE).textContent();
  return Number(text.trim().replace(/\./g, ''));
};

// Espera a que termine la animación del mapa: devuelve la escala mostrada cuando dos
// lecturas seguidas coinciden. Se usa la escala del control y no mapjs.getScale()
// porque en OL el control muestra la escala OGC, que se calcula de otra forma.
const getStableShownScale = async (page, message) => {
  let previous = null;
  let current = null;
  await expect.poll(async () => {
    previous = current;
    current = await getShownScale(page);
    return previous !== null && previous === current;
  }, { message, intervals: [300] }).toBe(true);
  return current;
};

// Indica si el control Scale está entre los controles del mapa. 
const getScaleInfo = (page) => page.evaluate(() => {
  const found = window.mapjs.getControls()
    .find((control) => control.constructor.NAME === IDEE.control.Scale.NAME);
  return {
    found: found !== undefined,
    isScale: found instanceof IDEE.control.Scale,
  };
});

// Escribe un valor en un campo editable del control y pulsa Enter
const typeAndEnter = async (page, selector, value) => {
  const field = page.locator(selector);
  await field.click();
  await field.evaluate((el, text) => {
    // eslint-disable-next-line no-param-reassign
    el.textContent = text;
  }, value);
  await field.press('Enter');
};

/**
 * Registra los tests del control Scale para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {string} url página de pruebas con la API de la implementación
 */
const registerScaleTests = (impl, url) => {
  test.describe.configure({ timeout: impl === 'cesium' ? 120000 : 30000 });

  test(`Test Scale (${impl})`, async ({ page }) => {
    await page.goto(url);

    await page.evaluate(() => {
      window.mapjs = IDEE.map({ container: 'map', zoom: 8 });
      window.mc = new IDEE.control.Scale({ position: 'center-bottom-right', tooltip: 'Escala del mapa' });
      window.mapjs.addControls(window.mc);
    });

    // El control se ha añadido al mapa
    const info = await getScaleInfo(page);
    expect(info.found, 'El mapa debe tener el control Scale añadido').toBe(true);
    expect(info.isScale, 'El control añadido debe ser una instancia de IDEE.control.Scale').toBe(true);

    // Se muestra el control con su tooltip, el nivel de zoom y la escala
    const container = page.locator(CONTAINER);
    await expect(container, 'El control Scale debe verse en el mapa').toBeVisible();
    await expect(container, 'El control debe tener el tooltip "Escala del mapa"').toHaveAttribute('title', 'Escala del mapa');
    await expect(page.locator(ZOOM), 'Debe mostrarse el nivel de zoom').toHaveText(/^\d+\.\d{2}$/);
    await expect(page.locator(SCALE), 'Debe mostrarse la escala con separador de miles').toHaveText(/^\d{1,3}(\.\d{3})*$/);

    // Al cambiar el zoom del mapa se actualizan el nivel de zoom y la escala.
    // Las llaves evitan devolver el mapa que retorna setZoom: Playwright intentaría
    // serializarlo y en Cesium es demasiado grande
    const initialScale = await getShownScale(page);
    await page.evaluate(() => {
      window.mapjs.setZoom(10);
    });
    await expect(page.locator(ZOOM), 'Tras setZoom(10) el control debe mostrar el nivel 10').toHaveText('10.00');
    await expect.poll(() => getShownScale(page), {
      message: 'Al acercar el mapa la escala mostrada debe disminuir',
    }).toBeLessThan(initialScale);

    // Al escribir un nivel de zoom y pulsar Enter el mapa cambia a ese nivel
    await typeAndEnter(page, ZOOM, '12');
    await expect.poll(async () => Math.round(await getZoom(page)), {
      message: 'Al escribir el nivel 12 el mapa debe pasar a ese zoom',
    }).toBe(12);
    await getStableShownScale(page, 'El mapa debe terminar de animarse tras cambiar al nivel 12');

    // Al escribir una escala y pulsar Enter el mapa se aleja hasta una escala próxima.
    // Puede no ser exacta: Cesium redondea la escala que muestra
    await typeAndEnter(page, SCALE, '1.000.000');
    await expect.poll(() => getShownScale(page), {
      message: 'Al escribir la escala 1:1.000.000 el mapa debe alejarse',
    }).toBeGreaterThan(500000);
    const validScaleValue = await getStableShownScale(page, 'El mapa debe terminar de animarse tras cambiar la escala');
    expect(validScaleValue, 'La escala del mapa no debe superar el doble de la pedida').toBeLessThan(2000000);

    // Con una escala no válida se muestra un error y el control vuelve a mostrar la escala actual
    const validScale = await page.locator(SCALE).textContent();
    await typeAndEnter(page, SCALE, 'abc');
    await expect(page.locator('.m-dialog'), 'Con una escala no válida debe mostrarse un diálogo de error').toBeVisible();
    await expect(page.locator(SCALE), 'Tras una escala no válida debe volver a mostrarse la escala actual').toHaveText(validScale);
    await page.evaluate(() => {
      document.querySelectorAll('.m-dialog').forEach((dialog) => dialog.remove());
    });

    // Elimina el control del mapa
    await page.evaluate(() => {
      window.mapjs.removeControls(window.mc);
    });

    const infoAfterRemove = await getScaleInfo(page);
    expect(infoAfterRemove.found, 'Tras eliminarlo, el mapa no debe tener el control Scale').toBe(false);
    await expect(container, 'Tras eliminarlo, el control Scale no debe existir').toHaveCount(0);
  });
};

export default registerScaleTests;
