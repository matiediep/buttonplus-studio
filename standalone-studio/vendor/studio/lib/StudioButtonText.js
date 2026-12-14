'use strict';

const IconLibrary = require('../settings/icon-library');

function renderFace(face, color = face.color) {
  if (face.icon) return {textValue:'', svgValue:IconLibrary.svg(face.icon, color || '#ffffff')};
  return {textValue:face.text, svgValue:''};
}

module.exports = {renderFace};
