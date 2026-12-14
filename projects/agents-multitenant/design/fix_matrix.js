const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the matrix totals section
const oldTotals = `**Totales verificados matemáticamente:**

- Combinaciones base posibles (D1=true): **13** (filas base 1, 3, 4, 5, 6, 7, 8, 9, 13, 14, 15, 16, 17 — 13 combinaciones base con D1=true + 1 con D1=false = 14)
- Sub-casos por decisión (block/escalate/allow): **12** (filas 3a/3b/3c, 5a/5b/5c, 6a/6b/6c, 9a/9b/9c — helper invocado con decision explícita)
- Combinaciones base posibles (D1=false): **1** (fila 17)
- **Total combinaciones base posibles: 14**
- Combinaciones imposibles por restricción: **3** (filas base 2, 10, 11, 12 = 4 filas; pero filas 11 y 12 son dos restricciones distintas sobre la misma combinación base → 3 combinaciones base imposibles)
- Combinaciones no producidas por algoritmo (eliminadas): **0** (todas las posibles tienen rama)
- **Total combinaciones base examinadas: 14 + 3 = 17** ✅
- **Total sub-casos con decisión explícita: 12** ↔ 12 ramas en algoritmo §5.5 donde helper se invoca con decision ✅
- Filas base sin decisión de helper (helper no invocado o no aplicable): 1, 4, 7, 8, 13, 14, 15, 16, 17 = 9 filas base`;

const newTotals = `**Totales verificados matemáticamente:**

- Combinaciones base posibles (D1=true): **12** (filas 1, 3, 4, 5, 6, 7, 8, 9, 13, 14, 15, 16)
- Combinaciones base posibles (D1=false): **1** (fila 17)
- **Total combinaciones base posibles: 13**
- Sub-casos por decisión (block/escalate/allow): **12** (filas 3a/3b/3c, 5a/5b/5c, 6a/6b/6c, 9a/9b/9c — helper invocado con decision explícita)
- Combinaciones base imposibles: **4** (filas 2, 10, 11, 12 — filas 11 y 12 tienen valores diferentes en D4, son combinaciones base distintas)
- Combinaciones no producidas por algoritmo (eliminadas): **0** (todas las posibles tienen rama)
- **Total combinaciones base examinadas: 13 + 4 = 17** ✅
- **Total sub-casos con decisión explícita: 12** ↔ 12 ramas en algoritmo §5.5 donde helper se invoca con decision ✅
- Filas base sin decisión de helper (helper no invocado o no aplicable): 1, 4, 7, 8, 13, 14, 15, 16, 17 = 9 filas base`;

c = c.replace(oldTotals, newTotals);

// Fix the classification table
const oldClassification = `| **Posibles y consistentes** | 1, 3a, 3b, 3c, 4, 5a, 5b, 5c, 6a, 6b, 6c, 7, 8, 9a, 9b, 9c, 13, 14, 15, 16, 17 | 18 sub-casos observables (13 combinaciones base con D1=true + 1 con D1=false, expandidas por decisión donde helper se invoca) | Demostración documental |
| **Imposibles por restricción** | 2, 10, 11, 12 | 4 combinaciones base imposibles (atomicidad D.1.8, identidad PK, unicidad clave ilustrativa) | Decisión canónica / Propuesta ilustrativa |`;

const newClassification = `| **Posibles y consistentes** | 1, 3a, 3b, 3c, 4, 5a, 5b, 5c, 6a, 6b, 6c, 7, 8, 9a, 9b, 9c, 13, 14, 15, 16, 17 | 18 sub-casos observables (12 combinaciones base con D1=true + 1 con D1=false, expandidas por decisión donde helper se invoca) | Demostración documental |
| **Imposibles por restricción** | 2, 10, 11, 12 | 4 combinaciones base imposibles (atomicidad D.1.8, identidad PK, unicidad clave ilustrativa) | Decisión canónica / Propuesta ilustrativa |`;

c = c.replace(oldClassification, newClassification);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done matrix totals section');