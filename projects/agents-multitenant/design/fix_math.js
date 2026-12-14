const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the math section
c = c.replace(
  '> - **Processing ausente**: 1 × 4 × 4 × 3 = **48 combinaciones teóricas**. En BSON físico, si `processing` está ausente, sus subcampos **no existen independientemente**; por tanto, estas 48 posiciones colapsan en **un único estado BSON físico** (E1).',
  '> - **Processing ausente**: 1 × 4 × 4 × 3 = **48 combinaciones teóricas**. En BSON físico, si `processing` está ausente, sus subcampos **no existen independientemente**; por tanto, estas 48 posiciones colapsan en **una única clase de equivalencia BSON** (E1).'
);

c = c.replace(
  '> - **Processing presente**: 1 × 4 × 4 × 3 = **48 combinaciones teóricas** (no 80). Estas son las físicamente realizables como estados BSON distintos.',
  '> - **Processing presente**: 1 × 4 × 4 × 3 = **48 combinaciones teóricas**. Estas corresponden a **48 clases de equivalencia BSON** físicamente realizables.'
);

c = c.replace(
  '> - **E1**: 48 combinaciones teóricas → **1 clase física** (processing ausente).',
  '> - **E1**: 48 combinaciones teóricas → **1 clase de equivalencia BSON** (processing ausente).'
);

c = c.replace(
  '> - **E2-E10**: 12 combinaciones teóricas válidas → **12 clases físicas** (processing presente, semánticamente válidas).',
  '> - **E2-E10**: 12 combinaciones teóricas válidas → **12 clases de equivalencia BSON** (processing presente, semánticamente válidas).'
);

c = c.replace(
  '> - **E-INVALID**: 36 combinaciones teóricas inválidas (96 - 60 = 36) → **36 clases físicas** (processing presente, contradictorias).',
  '> - **E-INVALID**: 36 combinaciones teóricas inválidas (96 - 60 = 36) → **36 clases de equivalencia BSON** (processing presente, contradictorias).'
);

c = c.replace(
  '> - **Estados BSON físicamente realizables totales**: 48 (processing=present) + 1 (processing=absent) = **49** (no 81).',
  '> - **Clases de equivalencia BSON físicamente realizables totales**: 48 (processing=present) + 1 (processing=absent) = **49** (no 81).'
);

c = c.replace(
  '> **ACLARACIÓN CRÍTICA (D5-01 — esta intervención):**\n> - E1 representa un **ÚNICO estado BSON físico** (`processing` ausente), aunque ocupe 48 posiciones\n>   del espacio cartesiano teórico (2×4×4×3). Los recuentos teóricos (96 combinaciones)\n>   **NO deben describirse como cantidad de documentos BSON físicamente realizables**.\n>   - Estados BSON físicamente realizables (clases de equivalencia): 48 (`processing`=present) + 1 (`processing`=absent) = **49** (no 81)\n>   - De los 48 con `processing`=present: 12 semánticamente válidas (E2-E10) + 36 inválidas (E-INVALID)',
  '> **ACLARACIÓN CRÍTICA (D5-01 — esta intervención):**\n> - E1 representa una **ÚNICA clase de equivalencia BSON** (`processing` ausente), aunque ocupe 48 posiciones\n>   del espacio cartesiano teórico (2×4×4×3). Los recuentos teóricos (96 combinaciones)\n>   **NO deben describirse como cantidad de documentos BSON físicamente realizables**.\n>   - Clases de equivalencia BSON físicamente realizables: 48 (`processing`=present) + 1 (`processing`=absent) = **49** (no 81)\n>   - De las 48 con `processing`=present: 12 semánticamente válidas (E2-E10) + 36 inválidas (E-INVALID)'
);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done math section');