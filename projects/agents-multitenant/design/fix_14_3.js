const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix line 2044 - old matrix count
c = c.replace(
  '14 combinaciones base posibles + 3 imposibles = 17',
  '13 combinaciones base posibles + 4 imposibles = 17'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done fix 14/3');