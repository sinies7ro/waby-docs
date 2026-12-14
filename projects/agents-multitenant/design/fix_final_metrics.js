const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Update §13 metrics with final exact values
c = c.replace(
  '| **Tamaño** | 205,360 bytes |',
  '| **Tamaño** | 205,374 bytes |'
);

// Update §15.A metrics
c = c.replace(
  '- **Tamaño:** 205,360 bytes (medición PowerShell `Get-Item` tras esta intervención correctiva completa)',
  '- **Tamaño:** 205,374 bytes (medición PowerShell `Get-Item` tras esta intervención correctiva completa)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done final metrics');