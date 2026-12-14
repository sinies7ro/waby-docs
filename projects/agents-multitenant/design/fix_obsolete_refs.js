const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix line 43 - "No se afirma 80 con processing presente ni 81 estados físicos" - keep but update terminology
c = c.replace(
  'No se afirma 80 con processing presente ni 81 estados físicos.',
  'No se afirma 80 combinaciones con processing presente ni 81 estados físicos; se usa "clases de equivalencia BSON".'
);

// Fix line 2002 - "recuentos corregidos 16→48"
c = c.replace(
  '(recuentos corregidos 16→48)',
  '(recuentos corregidos: E1 = 48 posiciones cartesianas → 1 clase de equivalencia)'
);

// Fix line 2051 - "error 16→48 corregido"
c = c.replace(
  'recuentos matemáticos verificables y reconciliados (error 16→48 corregido)',
  'recuentos matemáticos verificables y reconciliados (error de 16 posiciones corregido a 48)'
);

// Fix line 2130 - multiple terminology fixes
c = c.replace(
  'E1 = 1 estado BSON físico (processing ausente) aunque ocupe **48 posiciones cartesianas** (4×4×3, no 16)',
  'E1 = 1 clase de equivalencia BSON (processing ausente) aunque ocupe **48 posiciones cartesianas** (4×4×3, no 16)'
);

c = c.replace(
  '**49 estados BSON físicos realizables (48 con processing=present + 1 absent)**',
  '**49 clases de equivalencia BSON (48 con processing=present + 1 absent)**'
);

c = c.replace(
  '**13 estados BSON físicos válidos (E1: 1 + E2-E10: 12)**',
  '**13 clases de equivalencia BSON válidas (E1: 1 + E2-E10: 12)**'
);

c = c.replace(
  '**36 combinaciones teóricas inválidas (E-INVALID) → 36 estados físicos inválidos**',
  '**36 combinaciones teóricas inválidas (E-INVALID) → 36 clases de equivalencia BSON inválidas**'
);

// Search for any remaining "23 sub-casos" or "23 ramas" that might be wrong
c = c.replace(
  '23 sub-casos',
  '12 sub-casos'
);

c = c.replace(
  '23 ramas',
  '12 ramas'
);

// Fix any "4 combinaciones imposibles" that might contradict - but keep the ones that now correctly say 4
// The ones in the verification section should now say 4, which is correct per the new count

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done obsolete refs');