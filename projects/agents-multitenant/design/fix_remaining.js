const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix T-08 metrics in §14.6 table - line 2055
c = c.replace(
  'métricas actualizadas (1,852 líneas, 177,254 bytes, 14/11/2026 22:40:28)',
  'métricas actualizadas (2,162 líneas, 205,360 bytes, 15/11/2026 04:39:48)'
);

// Fix D5-01 in defect matrix - line 2130 "error 16→48 corregido"
c = c.replace(
  'recuentos matemáticos verificables y reconciliados (error 16→48 corregido)',
  'recuentos matemáticos verificables y reconciliados (error de 16 posiciones corregido a 48)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done remaining');