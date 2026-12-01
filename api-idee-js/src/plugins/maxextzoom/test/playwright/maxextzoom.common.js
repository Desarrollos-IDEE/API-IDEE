import { test, expect } from '@playwright/test';

/**
 * Registra el test de MaxExtZoom para una implementación.
 *
 * @param {string} impl 'ol' | 'cesium'
 * @param {Object} mapOptions opciones de IDEE.map
 * @param {Object} viewOptions tercer parámetro de IDEE.map (opciones de la vista)
 */
const initMaxExtZoom = async (page, impl, mapOptions, viewOptions, pluginOptions = {}) => {
  await page.goto(`/src/plugins/maxextzoom/test/playwright/${impl}/maxextzoom-${impl}.html`);
  await page.evaluate(({ options, view, plugin }) => {
    window.mapjs = IDEE.map({ container: 'mapjs', ...options }, undefined, view);
    window.mp = new IDEE.plugin.MaxExtZoom({
      position: 'TL',
      ...plugin,
    });
    window.mapjs.addPlugin(window.mp);
  }, { options: mapOptions, view: viewOptions, plugin: pluginOptions });
};

const defineMaxExtZoomTests = (impl, mapOptions = {}, viewOptions = undefined) => {
  test(`Test MaxExtZoom (${impl})`, async ({ page }) => {
    await page.goto(`/src/plugins/maxextzoom/test/playwright/${impl}/maxextzoom-${impl}.html`);
    await page.evaluate(({ options, view }) => {
      window.mapjs = IDEE.map({ container: 'mapjs', ...options }, undefined, view);
      window.mp = new IDEE.plugin.MaxExtZoom({
        position: 'TL',
      });
      window.mapjs.addPlugin(window.mp);
    }, { options: mapOptions, view: viewOptions });

    // Se recorren todos los plugins del mapa buscando el que se está probando: el core puede
    // añadir plugins por defecto, así que no se asume cuántos hay ni en qué posición está.
    const info = await page.evaluate(() => {
      const plugins = window.mapjs.getPlugins();
      let found = null;
      for (let i = 0; i < plugins.length; i += 1) {
        if (plugins[i].name === 'maxextzoom') {
          found = plugins[i];
          break;
        }
      }
      return {
        found: found !== null,
        isInstance: found instanceof IDEE.plugin.MaxExtZoom,
      };
    });
    expect(info.found).toBe(true);
    expect(info.isInstance).toBe(true);
  });

  test(`MaxExtZoom renderiza el botón con su tooltip (${impl})`, async ({ page }) => {
    await initMaxExtZoom(page, impl, mapOptions, viewOptions, { tooltip: 'Zoom máximo' });

    const button = page.locator('#maxextzoom-button');
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('title', 'Zoom máximo');
  });

  test(`MaxExtZoom vuelve a la extensión máxima al pulsar el botón (${impl})`, async ({ page }) => {
    await initMaxExtZoom(page, impl, mapOptions, viewOptions);
    const getZoom = () => page.evaluate(() => window.mapjs.getZoom());

    await page.evaluate(() => window.mapjs.setZoom(12));
    await expect.poll(getZoom).toBeGreaterThanOrEqual(12);

    await page.locator('#maxextzoom-button').click();

    // Con la extensión máxima el zoom es mucho menor que el anterior
    await expect.poll(getZoom).toBeLessThan(5);
  });

  test(`MaxExtZoom se elimina del mapa con removePlugins (${impl})`, async ({ page }) => {
    await initMaxExtZoom(page, impl, mapOptions, viewOptions);
    await expect(page.locator('#maxextzoom-button')).toBeVisible();

    await page.evaluate(() => window.mapjs.removePlugins(window.mp));

    await expect(page.locator('#maxextzoom-button')).toHaveCount(0);
    // No debe quedar ningún MaxExtZoom entre los plugins (puede haber otros del core)
    const remaining = await page.evaluate(() => window.mapjs.getPlugins()
      .filter((plugin) => plugin.name === 'maxextzoom').length);
    expect(remaining).toBe(0);
  });
};

export default defineMaxExtZoomTests;
