const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Update §13 metrics
c = c.replace(
  '| **Líneas** | 1,890 |',
  '| **Líneas** | 2,162 |'
);

c = c.replace(
  '| **Tamaño** | 203,993 bytes |',
  '| **Tamaño** | 205,360 bytes |'
);

// Update §15.A metrics
c = c.replace(
  '- **Tamaño:** 203,993 bytes (medición PowerShell `Get-Item` tras esta intervención correctiva completa)',
  '- **Tamaño:** 205,360 bytes (medición PowerShell `Get-Item` tras esta intervención correctiva completa)'
);

c = c.replace(
  '- **Líneas:** 1,890 (medición PowerShell `Get-Content`.Count tras esta intervención correctiva completa)',
  '- **Líneas:** 2,162 (medición PowerShell `Get-Content`.Count tras esta intervención correctiva completa)'
);

// Fix T-08 reference - "1,852 líneas, 177,254 bytes" 
c = c.replace(
  '§13 y §15.A ahora reflejan la misma medición física real (1,852 líneas, 177,254 bytes, 14/11/2026 22:40:28)',
  '§13 y §15.A ahora reflejan la misma medición física real (2,162 líneas, 205,360 bytes, 15/11/2026 04:39:48)'
);

// Fix D3-01 defect matrix entry - "14 combinaciones base + 3 imposibles = 17"
c = c.replace(
  'recuentos: 14 combinaciones base + 3 imposibles = 17; 12 sub-casos con decisión explícita',
  'recuentos: 13 combinaciones base + 4 imposibles = 17; 12 sub-casos con decisión explícita'
);

// Also fix the "esta intervención" count in the criteria table - it says "24 originales + 5 de esta intervención" = 29, but should be "24 originales + 6 de esta intervención" = 30 (D5-01, D5-03, D2-04, D3-01, T-08, regresiones D6-01/D6-03)
c = c.replace(
  '29 criterios (24 originales + 5 de esta intervención: D5-01, D5-03, D2-04, D3-01, T-08, regresiones D6-01/D6-03 verificadas y ampliadas)',
  '30 criterios (24 originales + 6 de esta intervención: D5-01, D5-03, D2-04, D3-01, T-08, regresiones D6-01/D6-03 verificadas y ampliadas)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done metrics');