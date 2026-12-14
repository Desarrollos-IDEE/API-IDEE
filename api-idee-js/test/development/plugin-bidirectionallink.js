const mapjs = IDEE.map({
  container: 'map',
  center: [-623000, 4800000],
  zoom: 11,
});

const layerswitcher = new IDEE.plugin.Layerswitcher({ position: 'left', collapsed: false });
const plugin = new IDEE.plugin.BidirectionalLink({ position: 'right' });
mapjs.addPlugin(layerswitcher);
mapjs.addPlugin(plugin);

let geopackage = null;

document.getElementById('gpkgFile').addEventListener('change', ({ target }) => {
  const [file] = target.files;
  if (file) {
    geopackage = new IDEE.layer.GeoPackage({ source: file, name: file.name.replace(/\.gpkg$/i, '') });
    mapjs.addLayers(geopackage);
  }
});

document.getElementById('removeGpkg').addEventListener('click', () => {
  if (geopackage) {
    mapjs.removeGeoPackage(geopackage);
    geopackage = null;
  }
});

document.getElementById('removePlugin').addEventListener('click', () => {
  mapjs.removePlugins(plugin);
});

window.mapjs = mapjs;
window.plugin = plugin;
window.getGeoPackage = () => geopackage;
