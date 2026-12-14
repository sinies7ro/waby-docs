const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the verification section in §5.7
const oldVerification = `**Verificación de completitud (actualizada esta intervención):**
- ✅ 14 combinaciones base posibles (D1=true: 13; D1=false: 1) + 3 imposibles = 17 combinaciones base examinadas
- ✅ 23 sub-casos con decisión explícita (14 base expandidas por decision block/escalate/allow donde helper se invoca) ↔ 23 ramas en algoritmo §5.5
- ✅ 4 combinaciones base imposibles por restricción (2, 10, 11, 12)
- ✅ 0 combinaciones base eliminadas (algoritmo produce rama para cada combinación posible)
- ✅ Cada rama consume exactamente las consultas declaradas en "Consultas ejecutadas"
- ✅ Reutilización \`outboxCurrent ≡ outboxExpected\` solo cuando \`isCurrentExpected\` probado (misma \`idempotencyKey\`) → marcado \`reused_result\` con referencia a \`original\`
- ✅ Casos 8, 9, 13: D3 = \`exists_coherent\`/\`exists_incoherent\` (no \`not_queried\`) porque \`currentEvAssigned\` SÍ se ejecuta cuando \`contactShowsExpected\` ∧ IDs coinciden ≠ null (Regla ID-5)
- ✅ **D4-02 (parcial)**: Cada sub-caso donde helper se invoca refleja decision explícita (block/escalate/allow) con **estado de resultado distinto y decisionType explícito**; CASO A y CASO B separan tres ramas con estados diferenciados **en diagnóstico**; diferencia operativa pendiente validación downstream
- ✅ **D2-04**: Caso 9c incluye **dos guards contractuales constantes false** (Level 1 Outbox + correlación RetirementOperation); \`OUR_TRANSITION_COMMITTED\` **eliminado como alcanzable**
- ✅ **D3-01**: Matriz §5.4 y trazabilidad §5.7 reconstruidas desde ramas efectivas de §5.5; filas 13a/13b/13c eliminadas (una sola rama para fieldsIncoherent); fila 9c sin \`OUR_TRANSITION_COMMITTED\` alcanzable`;

const newVerification = `**Verificación de completitud (actualizada esta intervención):**
- ✅ 13 combinaciones base posibles (D1=true: 12; D1=false: 1) + 4 imposibles = 17 combinaciones base examinadas
- ✅ 12 sub-casos con decisión explícita (filas 3a/3b/3c, 5a/5b/5c, 6a/6b/6c, 9a/9b/9c — helper invocado con decision explícita) ↔ 12 ramas en algoritmo §5.5
- ✅ 4 combinaciones base imposibles por restricción (2, 10, 11, 12 — filas 11 y 12 tienen valores diferentes en D4, son combinaciones base distintas)
- ✅ 0 combinaciones base eliminadas (algoritmo produce rama para cada combinación posible)
- ✅ Cada rama consume exactamente las consultas declaradas en "Consultas ejecutadas"
- ✅ Reutilización \`outboxCurrent ≡ outboxExpected\` solo cuando \`isCurrentExpected\` probado (misma \`idempotencyKey\`) → marcado \`reused_result\` con referencia a \`original\`
- ✅ Casos 8, 9, 13: D3 = \`exists_coherent\`/\`exists_incoherent\` (no \`not_queried\`) porque \`currentEvAssigned\` SÍ se ejecuta cuando \`contactShowsExpected\` ∧ IDs coinciden ≠ null (Regla ID-5)
- ✅ **D4-02 (parcial)**: Cada sub-caso donde helper se invoca refleja decision explícita (block/escalate/allow) con **estado de resultado distinto y decisionType explícito**; CASO A y CASO B separan tres ramas con estados diferenciados **en diagnóstico**; diferencia operativa pendiente validación downstream
- ✅ **D2-04**: Caso 9c incluye **dos guards contractuales constantes false** (Level 1 Outbox + correlación RetirementOperation); \`OUR_TRANSITION_COMMITTED\` **eliminado como alcanzable**
- ✅ **D3-01**: Matriz §5.4 y trazabilidad §5.7 reconstruidas desde ramas efectivas de §5.5; filas 13a/13b/13c eliminadas (una sola rama para fieldsIncoherent); fila 9c sin \`OUR_TRANSITION_COMMITTED\` alcanzable`;

c = c.replace(oldVerification, newVerification);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done verification section');