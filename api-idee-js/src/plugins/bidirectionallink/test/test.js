import BidirectionalLink from 'facade/bidirectionallink';

IDEE.language.setLang('es');

window.IDEE.plugin.BidirectionalLink = BidirectionalLink;

const map = IDEE.map({
  container: 'mapjs',
  center: [-623000, 4800000],
  zoom: 11,
});
window.map = map;
map.addPlugin(new IDEE.plugin.Layerswitcher({ position: 'left' }));

let mp = null;
let geopackage = null;

const createPlugin = (options) => {
  mp = new BidirectionalLink(options);
  map.addPlugin(mp);
  window.mp = mp;
};

const removePlugin = () => {
  if (mp) {
    map.removePlugins(mp);
    mp = null;
  }
};

const selectPosition = document.getElementById('selectPosition');
const selectCollapsed = document.getElementById('selectCollapsed');
const inputTooltip = document.getElementById('inputTooltip');

const updatePlugin = () => {
  const options = {};
  const position = selectPosition.options[selectPosition.selectedIndex].value;
  const collapsed = selectCollapsed.options[selectCollapsed.selectedIndex].value;
  if (position !== '') {
    options.position = position;
  }
  if (collapsed !== '') {
    options.collapsed = collapsed === 'true';
  }
  if (inputTooltip.value !== '') {
    options.tooltip = inputTooltip.value;
  }
  removePlugin();
  createPlugin(options);
};

[selectPosition, selectCollapsed, inputTooltip].forEach((control) => {
  control.addEventListener('change', updatePlugin);
});

document.getElementById('removeButton').addEventListener('click', removePlugin);

const inputGpkg = document.getElementById('gpkgFile');

document.getElementById('loadGpkgButton').addEventListener('click', () => inputGpkg.click());

inputGpkg.addEventListener('change', () => {
  const [file] = inputGpkg.files;
  if (file) {
    geopackage = new IDEE.layer.GeoPackage({ source: file, name: file.name.replace(/\.gpkg$/i, '') });
    map.addLayers(geopackage);
    window.geopackage = geopackage;
  }
  inputGpkg.value = '';
});

document.getElementById('removeGpkgButton').addEventListener('click', () => {
  if (geopackage) {
    map.removeGeoPackage(geopackage);
    geopackage = null;
  }
});

updatePlugin();
