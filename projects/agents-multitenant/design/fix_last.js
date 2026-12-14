const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the last "error 16→48 corregido" in D5-01 defect matrix entry
c = c.replace(
  '(error 16→48 corregido)',
  '(error de 16 posiciones corregido a 48)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done last fix');