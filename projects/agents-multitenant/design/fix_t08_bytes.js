const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix T-08 bytes in §14.6 table
c = c.replace(
  'métricas actualizadas (2,162 líneas, 205,360 bytes, 15/11/2026 04:39:48)',
  'métricas actualizadas (2,162 líneas, 205,374 bytes, 15/11/2026 04:39:48)'
);

// Fix T-08 in §15.C table
c = c.replace(
  '§13 y §15.A ahora reflejan la misma medición física real (2,162 líneas, 205,360 bytes, 15/11/2026 04:39:48)',
  '§13 y §15.A ahora reflejan la misma medición física real (2,162 líneas, 205,374 bytes, 15/11/2026 04:39:48)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done T-08 bytes fix');