const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the "80 combinaciones restantes" in classifier
c = c.replace(
  '// A partir de aquí: processing === \'present\' (80 combinaciones restantes)',
  '// A partir de aquí: processing === \'present\' (48 combinaciones restantes)'
);

// Fix the verification section at the end of classifier
c = c.replace(
  '// - E1: 48 combinaciones teóricas (processing=absent × 4×4×3 subcampos) → **1 estado BSON físico** (clase de equivalencia)',
  '// - E1: 48 combinaciones teóricas (processing=absent × 4×4×3 subcampos) → **1 clase de equivalencia BSON**'
);

c = c.replace(
  '// - Estados BSON físicamente realizables válidos (clases): 1 (E1) + 12 (E2-E10) = **13**',
  '// - Clases de equivalencia BSON válidas: 1 (E1) + 12 (E2-E10) = **13**'
);

c = c.replace(
  '// - Estados BSON físicamente realizables totales (clases): 1 (E1) + 12 (E2-E10) + 36 (E-INVALID) = **49** (no 81)',
  '// - Clases de equivalencia BSON totales: 1 (E1) + 12 (E2-E10) + 36 (E-INVALID) = **49** (no 81)'
);

c = c.replace(
  '//   De las 48 combinaciones teóricas con processing=present: 12 válidas (E2-E10) + 36 inválidas (E-INVALID) = 48',
  '//   De las 48 combinaciones teóricas con processing=present: 12 válidas (E2-E10) + 36 inválidas (E-INVALID) = 48'
);

c = c.replace(
  '//   NOTA: 60 combinaciones teóricas válidas ≠ 13 clases físicas válidas (E1 absorbe 48 teóricas en 1 clase)',
  '//   NOTA: 60 combinaciones teóricas válidas ≠ 13 clases de equivalencia BSON válidas (E1 absorbe 48 teóricas en 1 clase)'
);

c = c.replace(
  '// - RECUENTO FINAL VERIFICABLE: 60 válidas (teóricas) + 36 inválidas = 96 total ✅. 13 clases válidas + 36 clases inválidas = 49 clases totales ✅',
  '// - RECUENTO FINAL VERIFICABLE: 60 válidas (teóricas) + 36 inválidas = 96 total ✅. 13 clases válidas + 36 clases inválidas = 49 clases totales ✅'
);

c = c.replace(
  '// ACLARACIÓN CRÍTICA: Las 48 combinaciones teóricas de E1 (processing=absent) no son\n// "físicamente realizables" como estados independientes de subcampos — en BSON, si processing\n// está ausente, sus subcampos no existen. El clasificador las agrupa correctamente en E1\n// (un único estado físico = 1 clase de equivalencia). Las 48 combinaciones teóricas con\n// processing=present corresponden a 48 clases físicas: 12 válidas (E2-E10) + 36 inválidas (E-INVALID).\n// No se afirma 80 combinaciones con processing presente ni 81 estados físicos.',
  '// ACLARACIÓN CRÍTICA: Las 48 combinaciones teóricas de E1 (processing=absent) no son\n// "físicamente realizables" como estados independientes de subcampos — en BSON, si processing\n// está ausente, sus subcampos no existen. El clasificador las agrupa correctamente en E1\n// (una única clase de equivalencia BSON = 1 clase de equivalencia). Las 48 combinaciones teóricas con\n// processing=present corresponden a 48 clases de equivalencia BSON: 12 válidas (E2-E10) + 36 inválidas (E-INVALID).\n// No se afirma 80 combinaciones con processing presente ni 81 estados físicos.'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done classifier section');