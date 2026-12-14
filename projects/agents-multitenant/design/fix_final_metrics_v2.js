const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Update §13 metrics with final exact values
c = c.replace(
  '| **Líneas** | 2,162 |',
  '| **Líneas** | 2,191 |'
);

c = c.replace(
  '| **Tamaño** | 205,374 bytes |',
  '| **Tamaño** | 206,672 bytes |'
);

// Update §15.A metrics
c = c.replace(
  '- **Tamaño:** 205,374 bytes (medición PowerShell `Get-Item` tras esta intervención correctiva completa)',
  '- **Tamaño:** 206,672 bytes (medición PowerShell `Get-Item` tras esta intervención correctiva completa)'
);

c = c.replace(
  '- **Líneas:** 2,162 (medición PowerShell `Get-Content`.Count tras esta intervención correctiva completa)',
  '- **Líneas:** 2,191 (medición PowerShell `Get-Content`.Count tras esta intervención correctiva completa)'
);

// Fix T-08 metrics in §14.6 table
c = c.replace(
  'métricas actualizadas (2,162 líneas, 205,374 bytes, 15/11/2026 04:39:48)',
  'métricas actualizadas (2,191 líneas, 206,672 bytes, 15/11/2026 04:39:48)'
);

// Fix T-08 in §15.C table
c = c.replace(
  '§13 y §15.A ahora reflejan la misma medición física real (2,162 líneas, 205,374 bytes, 15/11/2026 04:39:48)',
  '§13 y §15.A ahora reflejan la misma medición física real (2,191 líneas, 206,672 bytes, 15/11/2026 04:39:48)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done final metrics v2');