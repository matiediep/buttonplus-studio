'use strict';

const {setHiddenOn} = require('../settings/display-model');

function removeRetiredDiagnostics(state) {
  if (!Array.isArray(state?.screens) || !Array.isArray(state.panels)) return false;
  const isDiagnosticScreen = id => id === 'panel-diagnostics' ||
    /^starter-.+-panel-diagnostics(?:-\d+)?$/.test(id);
  const screens = state.screens.filter(screen => isDiagnosticScreen(screen?.id));
  let changed = screens.length > 0;
  if (changed) state.screens = state.screens.filter(screen => !isDiagnosticScreen(screen?.id));
  for (const panel of state.panels) {
    if (!Array.isArray(panel?.pages)) continue;
    const pages = panel.pages.filter(page => page?.id !== `diagnostics-${panel.id}` && !isDiagnosticScreen(page?.screen));
    if (pages.length === panel.pages.length) continue;
    if (!pages.some(page => page?.enabled)) {
      let id = 'home';
      for (let suffix = 2; pages.some(page => page?.id === id); suffix++) id = `home-${suffix}`;
      pages.unshift({id,name:'Home',screen:null,modules:[],enabled:true});
    }
    panel.pages = pages;
    if (panel.startPageId && !pages.some(page=>page.id===panel.startPageId && page.enabled)) delete panel.startPageId;
    changed = true;
  }
  for (const element of Array.isArray(state.globalElements) ? state.globalElements : []) {
    for (const id of Array.isArray(element?.hiddenOnScreens) ? element.hiddenOnScreens : []) {
      if (isDiagnosticScreen(id)) {
        setHiddenOn(element,id,false);
        changed = true;
      }
    }
  }
  return changed;
}

module.exports = {removeRetiredDiagnostics};
