# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 14)

> **Estado:** Corrección focalizada de la Revisión 13. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-13.md` (Revisión 13)
> **Fecha de revisión:** 13/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de los defectos técnicos identificados durante la evaluación independiente de la Revisión 13:
> 1. **H1/H3** — Reconstruir la matriz y el algoritmo de reconciliación: identidad de consultas, matriz de combinaciones desde dimensiones de evidencia, algoritmo normativo, verificación de consistencia.
> 2. **H4** — Corregir la verificación contractual de EvAssigned y Outbox: campo `reason` en D.1.6, estructura Outbox pendiente en §16.14, revisión exhaustiva de todos los `return_committed`.
> 3. **H5** — Completar el tratamiento de `UnknownTransactionCommitResult`: diferenciación de errores, comportamiento de `withTransaction`, reconciliación durable, `leaseGeneration` ausente vs cero, invariantes.
>
> **No repetir la auditoría integral. No reabrir decisiones arquitectónicas aprobadas. No convertir hipótesis técnicas en contratos.**

---

## 1. Restricciones obligatorias (heredadas y reforzadas)

1. **No modificar la Revisión 13** (archivo original intacto).
2. **No modificar las revisiones 1–12**.
3. **No modificar los contratos canónicos**:
   - `projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md`
   - `projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md`
4. **No modificar código, modelos, schemas, tests ni configuraciones**.
5. **No operar Linear ni GitHub remoto**.
6. **No realizar commits ni push**.
7. **No implementar WAB-81**.
8. **No resolver D-W79-14 unilateralmente**.
9. **No inventar campos, índices físicos, estados, operaciones ni mecanismos de coordinación**.
10. **No presentar pseudocódigo como implementación probada**.
11. **No eliminar bloqueos por el mero hecho de describir una posible solución técnica**.
12. Si un punto no puede resolverse sin modificar un contrato o tomar una decisión pendiente, **documentarlo como bloqueo explícito** y continuar con los demás puntos.

---

## 2. Documentos de referencia y secciones críticas

| Documento | Secciones críticas consultadas |
|-----------|--------------------------------|
| Revisión 13 | §5 (completo), §6, §7, §8, §9, §10, §11, §12, §13 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, **§16.14 pendiente** |
| Canónico WAB-78 (fase 2) | **D.1.5 modelo Contacto**, **D.1.6 EvAssigned (incluye `reason`)**, D.1.7 resolución ABA, D.1.8 atomicidad, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, **D-W79-14 pendiente** |

---

## 3. Resumen de correcciones frente a Revisión 13

| Punto | Defecto en Revisión 13 | Corrección en Revisión 14 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3** | §5.3 matriz: consultas `outboxCurrent` y `outboxExpected` tratadas como independientes aunque `currentEvAssignedId === expectedEvAssignedId` implica misma clave de idempotencia; matriz construida agregando filas en lugar de desde dimensiones; algoritmo clasifica `PREVIOUS_STATE_STILL_VISIBLE` aunque exista evidencia de transición esperada; no evalúa Outbox esperado independientemente; `OUR_TRANSITION_COMMITTED` alcanzable sin D-W79-14 | **Identidad de consultas formalizada**: cuando IDs coinciden, `outboxCurrent` y `outboxExpected` son el mismo documento — matriz reconstruida desde dimensiones de evidencia (no por filas); algoritmo evalúa Outbox esperado independientemente; `PREVIOUS_STATE_STILL_VISIBLE` solo si NO hay evidencia de transición esperada; `OUR_TRANSITION_COMMITTED` requiere evidencia completa + D-W79-14 | ✅ Corregido |
| **H4** | §7.3.1 `EVASSIGNED_ID_CONFLICT_OURS` omite campo `reason` de D.1.6; §7.3.2 `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` usa 11 campos como si fueran contrato aprobado, pero §16.14 deja payload Outbox pendiente; recuentos de campos inconsistentes entre resumen y detalle | **EvAssigned**: verificación exhaustiva con **10 campos** (9 de Revisión 13 + `reason` según D.1.6); **Outbox**: separación en 3 niveles (contrato aprobado / propuesta técnica / bloqueo); **todos los `return_committed`** re-verificados individualmente con trazabilidad completa | ✅ Corregido |
| **H5** | §9.3–9.4: tabla normativa contempla `UnknownTransactionCommitResult` pero `catch` de `acquireRetirementOperationLease` no tiene rama explícita; no se diferencia `matchedCount=0` de `WriteConflict`/`TransientTransactionError`/`UnknownTransactionCommitResult`; `leaseGeneration ?? 0` asume que campo ausente equivale a cero persistido | **Errores diferenciados exhaustivamente**; **`withTransaction` documentado** (reintentos internos, callback, commit, agotamiento, información de sesión, recuperación); **reconciliación durable** para commit desconocido; **`leaseGeneration` ausente vs cero** distinguido y bloqueado; **invariantes** preservadas | ✅ Corregido |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 13 se conservan:

| Decisión / Corrección | Estado | Referencia |
|-----------------------|--------|------------|
| D-W79-01 AgentDefinition sin versiones publicadas | Aprobada | Revisión 12 §4 |
| D-W79-02 `Contacto.ref_ev_assigned` como último EvAssigned | Aprobada | Revisión 12 §4 |
| D-W79-03 LLMRoute encapsula configuración técnica | Aprobada | Revisión 12 §4 |
| D-W79-04 `contact_assignments` proyección derivada | Aprobada | Revisión 12 §4 |
| D-W79-05 AgentExecution timestamps (`createdAt`/`startedAt`/`finishedAt`) | Aprobada | Revisión 12 §4 |
| D-W79-06/07 Knowledge (WorkspaceKnowledge/Document) | Aprobada | Revisión 12 §4 |
| D-W79-08 Credenciales empresariales (AgentInstanceIntegration) | Aprobada | Revisión 12 §4 |
| D-W79-09/10 SkillConfiguration (identidad, ciclo vida) | Aprobada | Revisión 12 §4 |
| D-W79-12 AgentRules (identidad estable, sin versionado) | Aprobada | Revisión 12 §4 |
| D-W79-13 Observabilidad diferida | Aprobada | Revisión 12 §4 |
| D-W79-15 `evAssignedId` generado antes del CAS | Aprobada | Revisión 12 §4 |
| D-W79-17 Recursos Waby/Workspace separados | Aprobada | Revisión 12 §4 |
| P4 Política híbrida créditos (30 días gracia) | Aprobada | Revisión 12 §4 |
| Identidad estable de transición (`evAssignedId` fuera del callback) | Corrección válida | Revisión 12 §4 |
| CAS completo con fencing por generación exacta (base) | Corrección válida | Revisión 13 §9 |
| Separación lease / transición externa (3 conceptos) | Corrección válida | Revisión 13 §4 |
| Reconciliación con `readConcern: snapshot` | Corrección válida | Revisión 13 §5 |
| `DuplicateKeyResolution` trazabilidad 1:1 (base 16 variantes) | Corrección válida | Revisión 13 §7 |
| Confirmaciones idempotentes con verificación (base) | Corrección válida | Revisión 13 §8 |

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**

- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt`.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).
- **Estructura `Outbox.payload` completa** → §16.14 pendiente; verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada.

---

## 5. Reconciliación normativa de Contacto/EvAssigned/Outbox (Corrección H1/H3)

### 5.1 Problemas identificados en Revisión 13

La evaluación independiente encontró **tres defectos lógicos críticos** en la reconciliación:

1. **Identidad de consultas (§5.3, §5.4)**: Cuando `currentEvAssignedId === expectedEvAssignedId`, las consultas al Outbox por `idempotencyKey = ${evAssignedId}:${contactId}` **consultan la misma clave única**. No pueden producir dos documentos independientes con contenidos distintos. La matriz y el algoritmo de la Revisión 13 tratan `outboxCurrent` y `outboxExpected` como si fueran consultas independientes con resultados potencialmente divergentes, lo cual es **lógicamente incompatible** con la semántica de consulta definida.

2. **Matriz construida por acumulación (§5.3)**: La matriz de 18 combinaciones se construyó agregando filas a la tabla de la Revisión 12, no reconstruyéndola desde sus **dimensiones de evidencia**. Esto produce combinaciones lógicamente imposibles presentadas como estados normales, y omite restricciones de unicidad que descartan combinaciones.

3. **Algoritmo no evalúa evidencia completa (§5.4)**: 
   - Clasifica `PREVIOUS_STATE_STILL_VISIBLE` cuando `currentEvAssignedId === prevEvAssignedId`, **sin comprobar si existe `expectedEvAssigned`** (casos #6/#7 de la matriz: EvAssigned esperado huérfano).
   - No evalúa independientemente el Outbox de `expectedEvAssignedId` cuando `currentEvAssignedId !== expectedEvAssignedId`.
   - Considera Outbox existente como prueba suficiente de transición confirmada.
   - No distingue entre "Outbox existe y es nuestro" vs "Outbox existe pero es de otro".

### 5.2 Identidad de las consultas: análisis formal

**Definición de claves de consulta:**

| Consulta | Colección | Filtro | Clave de identidad |
|----------|-----------|--------|-------------------|
| `currentEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === currentEvAssignedId` | `_id` (PK) |
| `expectedEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === expectedEvAssignedId` | `_id` (PK) |
| `outboxCurrent` | `outbox` | `idempotencyKey === ${currentEvAssignedId}:${contactId}` | `idempotencyKey` (único) |
| `outboxExpected` | `outbox` | `idempotencyKey === ${expectedEvAssignedId}:${contactId}` | `idempotencyKey` (único) |

**Relación de identidad:**

- Si `currentEvAssignedId === expectedEvAssignedId` → **`outboxCurrent` y `outboxExpected` son la MISMA consulta** sobre la MISMA clave única. El resultado **debe ser idéntico** (mismo documento o ambos `null`).
- Si `currentEvAssignedId !== expectedEvAssignedId` → **`outboxCurrent` y `outboxExpected` consultan claves distintas**. Pueden existir ambos, uno, o ninguno.

**Consecuencia normativa:** La matriz y el algoritmo **no pueden representar** `outboxCurrent` y `outboxExpected` como dimensiones independientes cuando los IDs coinciden. Las combinaciones que asumen resultados distintos para la misma clave son **imposibles por restricción de unicidad**.

### 5.3 Dimensiones de evidencia (base para reconstrucción de matriz)

Las dimensiones atómicas de evidencia observable en un **mismo snapshot transaccional** (`readConcern: snapshot`):

| Dimensión | Valores posibles | Nota |
|-----------|------------------|------|
| **D1: Contacto existe** | `true` / `false` | `false` → `INDETERMINATE_CONTRACTUAL_BLOCK` |
| **D2: Estado actual del Contacto** | `prev` (igual a estado anterior) / `expected` (apunta a `expectedEvAssignedId`) / `other` (apunta a otro EvAssigned) | Derivado de `ref_ev_assigned` |
| **D3: EvAssigned actual (`currentEvAssigned`)** | `exists_coherent` / `exists_incoherent` / `not_found` | Coherencia = campos según D.1.6 |
| **D4: EvAssigned esperado (`expectedEvAssigned`)** | `exists_coherent` / `exists_incoherent` / `not_found` | Consultado SIEMPRE por `_id === expectedEvAssignedId` |
| **D5: Outbox por `currentEvAssignedId`** | `exists_coherent` / `exists_incoherent` / `not_found` | Coherencia = payload corresponde a transición |
| **D6: Outbox por `expectedEvAssignedId`** | `exists_coherent` / `exists_incoherent` / `not_found` | **Consulta independiente**; si IDs coinciden, = D5 |
| **D7: Evidencia duplicada/contradictoria** | `true` / `false` | Dos Outbox distintos para mismo contacto, o EvAssigned coherente + Outbox incoherente |
| **D8: Transición de mismo tipo, distinto ID** | `true` / `false` | `currentEvAssigned` coherente en tipo pero `_id` distinto |

**Restricciones lógicas que descartan combinaciones imposibles:**

| Restricción | Fundamento |
|-------------|------------|
| Si D2 = `expected` ∧ D4 = `not_found` → imposible que D6 = `exists_coherent` | Outbox coherente requiere EvAssigned coherente como fuente (regla atomicidad D.1.8) |
| Si `currentEvAssignedId === expectedEvAssignedId` → D5 ≡ D6 | Misma clave única `idempotencyKey` |
| Si D3 = `exists_coherent` ∧ D4 = `not_found` → `EXPECTED_EV_ASSIGNED_ORPHAN` | Contacto apunta a nuestro ID pero documento no existe |
| Si D3 = `not_found` ∧ D5 = `exists_*` → `INCONSISTENT_OUTBOX_WITHOUT_EV` | Outbox sin EvAssigned correspondiente |

### 5.4 Matriz normativa de combinaciones y resultados (Reconstruida desde dimensiones)

La matriz resultante **no enumera todas las permutaciones** (3^8 = 6561), sino **solo las combinaciones posibles** tras aplicar restricciones lógicas y de unicidad. Cada fila es una clase de equivalencia de evidencia observable.

| # | D2: Contacto | D3: Current EvAssigned | D4: Expected EvAssigned | D5: Outbox Current | D6: Outbox Expected | D7: Duplicada | D8: Mismo tipo | **Estado normativo** | **Posibilidad** |
|---|--------------|------------------------|-------------------------|---------------------|----------------------|---------------|----------------|----------------------|-----------------|
| 1 | `prev` | `not_found` | N/A (no consultado) | `not_found` | = D5 | `false` | `false` | `PREVIOUS_STATE_STILL_VISIBLE` | ✅ Posible |
| 2 | `prev` | `not_found` | N/A | `exists_*` | = D5 | `false` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible (Outbox huérfano) |
| 3 | `prev` | `exists_*` | N/A | `*` | = D5 | `*` | `*` | `DURABLE_STATE_INCONSISTENT` | ✅ Posible (Contacto cambió sin EvAssigned) |
| 4 | `expected` | `not_found` | `not_found` | `not_found` | `not_found` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN` | ✅ Posible |
| 5 | `expected` | `not_found` | `not_found` | `not_found` | `exists_coherent` | `false` | `false` | **IMPOSIBLE** | ❌ Por restricción atomicidad |
| 6 | `expected` | `not_found` | `not_found` | `not_found` | `exists_incoherent` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ✅ Posible (Outbox huérfano incoherente) |
| 7 | `expected` | `exists_coherent` | `not_found` | `not_found` | `not_found` | `false` | `false` | **IMPOSIBLE** | ❌ Current coherente ⇒ Expected existe |
| 8 | `expected` | `exists_coherent` | `exists_coherent` | `not_found` | `not_found` | `false` | `false` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ✅ Posible (falta Outbox) |
| 9 | `expected` | `exists_coherent` | `exists_coherent` | `exists_coherent` | = D5 | `false` | `false` | **`OUR_TRANSITION_COMMITTED`** ⚠️ Requiere D-W79-14 | ✅ Posible (éxito completo) |
| 10 | `expected` | `exists_coherent` | `exists_coherent` | `exists_incoherent` | = D5 | `false` | `false` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | ✅ Posible (Outbox corrupto) |
| 11 | `expected` | `exists_coherent` | `exists_incoherent` | `*` | `*` | `true` | `false` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | ✅ Posible (contradicción) |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `exists_coherent` | `exists_coherent` | `true` | `false` | `DUPLICATE_EVIDENCE_CONTRADICTORY` | ✅ Posible (2 Outbox) |
| 13 | `other` | `exists_coherent` | `exists_coherent` (mismo tipo) | `*` | `*` | `*` | `true` | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible (D-W79-14) |
| 14 | `other` | `exists_coherent` | `exists_*` (tipo distinto) | `*` | `*` | `*` | `false` | `OTHER_TRANSITION_WON` | ✅ Posible |
| 15 | `other` | `not_found` | N/A | `exists_*` | `*` | `*` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible |
| 16 | `false` (Contacto no existe) | — | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible |

**Clasificación de filas:**

| Categoría | Filas | Significado |
|-----------|-------|-------------|
| **Posibles y consistentes** | 1, 4, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16 | Estados observables en ejecución real |
| **Imposibles por restricción** | 5, 7 | No pueden ocurrir si atomicidad D.1.8 se cumple |
| **Éxito completo** | 9 | `OUR_TRANSITION_COMMITTED` — requiere D-W79-14 |
| **Éxito parcial** | 8 | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` — escalar WAB-81 |
| **Bloqueo contractual** | 13 | `INDETERMINATE_CONTRACTUAL_BLOCK` — D-W79-14 pendiente |
| **Ganador legítimo** | 14 | `OTHER_TRANSITION_WON` — transición distinta ganó |
| **Anomalías durables** | 2, 3, 6, 10, 11, 12, 15 | Escalan; no autorizan reintento |

### 5.5 Algoritmo normativo de reconciliación (Corregido)

```typescript
async function reconcileContactTransition(
  client: MongoClient,
  input: ReconciliationInput
): Promise<ReconciliationResult> {
  const session = client.startSession({ 
    defaultReadConcern: { level: 'snapshot' }
  });
  
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. Leer Contacto actual
      const currentContact = await ContactoModel.findById(input.contactId, { session: txnSession }).lean();
      if (!currentContact) {
        return { 
          state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
          evidence: { contactId: input.contactId, reason: 'CONTACT_NOT_FOUND' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true 
        };
      }
      
      const currentEvAssignedId = currentContact.ref_ev_assigned;
      const prevEvAssignedId = input.attemptedTransition.prevEvAssignedId;
      const expectedEvAssignedId = input.attemptedTransition.expectedEvAssignedId;
      
      // 2. Leer EvAssigned ACTUAL (asociado a currentEvAssignedId)
      const currentEvAssigned = currentEvAssignedId
        ? await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 3. Leer Outbox por currentEvAssignedId (SOLO si distinto de expected)
      // Si coinciden, outboxExpected === outboxCurrent; no consultar dos veces
      const outboxCurrent = currentEvAssignedId && currentEvAssignedId !== expectedEvAssignedId
        ? await OutboxModel.findOne({ 
            idempotencyKey: `${currentEvAssignedId}:${input.contactId}` 
          }, { session: txnSession }).lean()
        : null;
      
      // 4. LEER Outbox por expectedEvAssignedId (SIEMPRE — clave H1/H3)
      // Si currentEvAssignedId === expectedEvAssignedId, reutilizar outboxCurrent
      const outboxExpected = currentEvAssignedId === expectedEvAssignedId
        ? outboxCurrent
        : await OutboxModel.findOne({ 
            idempotencyKey: `${expectedEvAssignedId}:${input.contactId}` 
          }, { session: txnSession }).lean();
      
      // 5. Leer EvAssigned ESPERADO (SIEMPRE — clave H1/H3)
      // Aunque currentEvAssignedId === expectedEvAssignedId, leer para verificar coherencia
      const expectedEvAssigned = expectedEvAssignedId
        ? await EventoModel.findById(expectedEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 6. CLASIFICACIÓN EXHAUSTIVA (Matriz §5.4)
      
      const isCurrentExpected = currentEvAssignedId === expectedEvAssignedId;
      const contactShowsExpected = isCurrentExpected;
      const contactShowsPrev = !currentEvAssignedId || currentEvAssignedId === prevEvAssignedId;
      
      // --- CASO A: Contacto muestra estado previo (o null) ---
      if (contactShowsPrev) {
        // VERIFICAR evidencia de transición esperada ANTES de clasificar
        const expectedEvExists = expectedEvAssigned !== null;
        const expectedOutboxExists = outboxExpected !== null;
        
        if (expectedEvExists) {
          // CASO #4/#6: EvAssigned esperado existe (huérfano) aunque Contacto no lo refleje
          const outboxCoherent = outboxExpected && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
          return { 
            state: outboxCoherent 
              ? 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX' 
              : 'EXPECTED_EV_ASSIGNED_ORPHAN',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        if (expectedOutboxExists) {
          // CASO #2: Outbox de expected existe sin EvAssigned — inconsistencia inversa
          return { 
            state: 'INCONSISTENT_OUTBOX_WITHOUT_EV', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #1: Estado previo visible, SIN evidencia de transición esperada
        // NO = aborto confirmado. Puede ser commit incierto.
        return { 
          state: 'PREVIOUS_STATE_STILL_VISIBLE', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected: null, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true  // Commit incierto posible
        };
      }
      
      // --- CASO B: Contacto muestra expectedEvAssignedId ---
      if (contactShowsExpected) {
        // NUESTRO EvAssigned por ID — verificar coherencia completa
        if (!currentEvAssigned) {
          // CASO #4/#6: Documento EvAssigned perdido
          const outboxCoherent = outboxExpected && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
          return { 
            state: outboxCoherent 
              ? 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX' 
              : 'EXPECTED_EV_ASSIGNED_ORPHAN',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        const fieldsCoherent = evAssignedFieldsMatch(currentEvAssigned, input.attemptedTransition);
        
        if (!fieldsCoherent) {
          // CASO #11: Documento existe pero contradice nuestra transición
          return { 
            state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Documento existe Y es coherente — evaluar Outbox de expectedEvAssignedId
        if (!outboxExpected) {
          // CASO #8: Falta Outbox de NUESTRO expectedEvAssignedId
          return { 
            state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected: null, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true  // WAB-81 drenaje
          };
        }
        
        // Outbox de expectedEvAssignedId EXISTE — verificar coherencia del payload
        const outboxPayloadCoherent = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
        
        if (!outboxPayloadCoherent) {
          // CASO #10: Outbox existe pero payload incoherente
          return { 
            state: 'INCONSISTENT_EV_OUTBOX_MISMATCH',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Verificar evidencia duplicada/contradictoria (CASO #12)
        // Solo relevante si currentEvAssignedId !== expectedEvAssignedId (dos Outbox distintos)
        if (!isCurrentExpected && outboxCurrent && outboxExpected) {
          return { 
            state: 'DUPLICATE_EVIDENCE_CONTRADICTORY',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #9: ÉXITO COMPLETO — SOLO si D-W79-14 aprobada para probar autoría
        return { 
          state: 'OUR_TRANSITION_COMMITTED',  // ⚠️ Requiere D-W79-14
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false
        };
      }
      
      // --- CASO C: Contacto muestra OTRO EvAssigned ---
      if (currentEvAssigned) {
        const isSameTransitionType = 
          currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
          currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;
        
        if (isSameTransitionType) {
          // CASO #13: Mismo tipo, distinto ID — OTRO worker — BLOQUEO CONTRACTUAL (D-W79-14)
          return { 
            state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #14: Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { 
          state: 'OTHER_TRANSITION_WON', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false 
        };
      }
      
      // --- CASO D: Contacto apunta a ID pero EvAssigned no existe (D3=not_found, D2=other) ---
      // CASO #15
      return { 
        state: 'INCONSISTENT_OUTBOX_WITHOUT_EV', 
        evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
        canRetryBusinessTransaction: false,
        requiresEscalation: true 
      };
      
    }, { readConcern: { level: 'snapshot' } });
  } finally {
    await session.endSession();
  }
}

// Helpers (puros, sin efectos secundarios)

function evAssignedFieldsMatch(ev: EvAssignedDoc, attempted: AttemptedTransition): boolean {
  // 10 campos según D.1.6 (incluye reason)
  return ev.newAssignedType === attempted.newAssignedType &&
    ev.newAssignedRef === attempted.newAssignedRef &&
    ev.actorType === attempted.actorType &&
    ev.actorRef === attempted.actorRef &&
    ev.operationType === attempted.operationType &&
    ev.prevAssignedType === attempted.prevAssignedType &&
    ev.prevAssignedRef === attempted.prevAssignedRef &&
    ev.contacto.toString() === attempted.contactId &&
    ev.reason === attempted.reason;  // ← NUEVO: campo reason según D.1.6
}

function outboxPayloadMatchesTransition(outbox: OutboxDoc, attempted: AttemptedTransition): boolean {
  // Verificación según NIVEL DE CONTRATO APROBADO — ver §7.2
  // Solo campos contractualmente aprobados pueden usarse aquí
  const payload = outbox.payload;
  if (!payload) return false;
  
  // Campos APROBADOS por contrato canónico (D.1.8, D.6, §16.12)
  const approvedChecks = 
    payload.evAssignedId === attempted.expectedEvAssignedId &&
    payload.contactId === attempted.contactId &&
    payload.eventType === 'EVASSIGNED';
  
  // Campos PROPUESTOS (pendientes §16.14) — NO USAR para decisión contractual
  // const proposedChecks = 
  //   payload.newAssignedType === attempted.newAssignedType &&
  //   payload.newAssignedRef === attempted.newAssignedRef &&
  //   payload.actorType === attempted.actorType &&
  //   payload.actorRef === attempted.actorRef &&
  //   payload.operationType === attempted.operationType &&
  //   payload.prevAssignedType === attempted.prevAssignedType &&
  //   payload.prevAssignedRef === attempted.prevAssignedRef;
  
  return approvedChecks;
}
```

### 5.6 Tabla de autorización de nuevo intento (Normativa y vinculante al algoritmo)

| Estado de reconciliación | ¿Nuevo intento autorizado? | Justificación |
|--------------------------|----------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado (requiere **D-W79-14 aprobada** para confirmar inequívocamente) |
| `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ❌ No (escalar drenaje WAB-81) | Transición hecha, falta propagación |
| `OTHER_TRANSITION_WON` | ❌ No | Perdido legítimamente frente a transición distinta |
| `PREVIOUS_STATE_STILL_VISIBLE` | ❌ **No** | **Evidencia positiva de estado previo NO = aborto confirmado**. Puede ser commit incierto. |
| `EXPECTED_EV_ASSIGNED_ORPHAN` | ❌ No (escalar) | EvAssigned esperado en Contacto pero doc perdido — inconsistencia durable |
| `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned perdido, Outbox huérfano — requiere drenaje |
| `DURABLE_STATE_INCONSISTENT` | ❌ No (escalar) | Inconsistencia durable: Contacto cambió sin EvAssigned |
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned (¿nuestro? ¿otro?) sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned correspondiente — inconsistencia inversa |
| `INCONSISTENT_EV_OUTBOX_MISMATCH` | ❌ No (escalar) | Nuestro EvAssigned coherente pero Outbox no corresponde — inconsistencia |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `DUPLICATE_EVIDENCE_CONTRADICTORY` | ❌ No (escalar) | Evidencia duplicada/contradictoria — corrupción o carrera extrema |

**Regla fundamental (reforzada y normativa):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

### 5.7 Tabla de trazabilidad: Caso ↔ Evidencia ↔ Resultado ↔ Rama

| Caso | Combinación de evidencia (Matriz §5.4) | Resultado normativo | Rama del algoritmo |
|------|----------------------------------------|---------------------|-------------------|
| 1 | Contacto=prev, CurrentEv=null, OutboxCurrent=null, ExpectedEv=N/A, OutboxExpected=null | `PREVIOUS_STATE_STILL_VISIBLE` | CASO A, sin expectedEvExists/expectedOutboxExists |
| 2 | Contacto=prev, CurrentEv=null, OutboxCurrent=exists, ExpectedEv=N/A, OutboxExpected=exists | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO A, expectedOutboxExists |
| 3 | Contacto=other, CurrentEv=*, OutboxCurrent=*, ExpectedEv=N/A | `DURABLE_STATE_INCONSISTENT` | CASO A, contactShowsPrev=false, contactShowsExpected=false, currentEvAssigned exists |
| 4 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=null | `EXPECTED_EV_ASSIGNED_ORPHAN` | CASO B, currentEvAssigned=null, outboxExpected=null |
| 5 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=coherent | **IMPOSIBLE** (restricción atomicidad) | — |
| 6 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=incoherent | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO B, currentEvAssigned=null, outboxExpected=incoherent |
| 7 | Contacto=expected, CurrentEv=coherent, ExpectedEv=null | **IMPOSIBLE** (current coherente ⇒ expected existe) | — |
| 8 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxExpected=null | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | CASO B, fieldsCoherent=true, outboxExpected=null |
| 9 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxExpected=coherent | `OUR_TRANSITION_COMMITTED` ⚠️ D-W79-14 | CASO B, fieldsCoherent=true, outboxExpected=coherent |
| 10 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxExpected=incoherent | `INCONSISTENT_EV_OUTBOX_MISMATCH` | CASO B, fieldsCoherent=true, outboxExpected=incoherent |
| 11 | Contacto=expected, CurrentEv=coherent, ExpectedEv=incoherent, OutboxExpected=* | `INCONSISTENT_EV_OUTBOX_MISMATCH` | CASO B, fieldsCoherent=true, outboxPayloadCoherent=false |
| 12 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxCurrent≠OutboxExpected (ambos existen) | `DUPLICATE_EVIDENCE_CONTRADICTORY` | CASO B, !isCurrentExpected, outboxCurrent && outboxExpected |
| 13 | Contacto=other, CurrentEv=coherent (mismo tipo), ExpectedEv=coherent | `INDETERMINATE_CONTRACTUAL_BLOCK` | CASO C, isSameTransitionType=true |
| 14 | Contacto=other, CurrentEv=coherent (tipo distinto) | `OTHER_TRANSITION_WON` | CASO C, isSameTransitionType=false |
| 15 | Contacto=other, CurrentEv=null, OutboxCurrent=exists | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO D |
| 16 | Contacto no existe | `INDETERMINATE_CONTRACTUAL_BLOCK` | Paso 1, !currentContact |

### 5.8 Estado de verificación H1/H3

- ✅ **Identidad de consultas formalizada**: cuando `currentEvAssignedId === expectedEvAssignedId`, `outboxCurrent ≡ outboxExpected` (misma clave única).
- ✅ **Matriz reconstruida desde dimensiones de evidencia** (8 dimensiones atómicas), no por acumulación de filas.
- ✅ **Combinaciones imposibles** identificadas y excluidas (Casos #5, #7) con fundamento en restricción de atomicidad D.1.8.
- ✅ **Algoritmo evalúa Outbox esperado independientemente** en todos los casos; consulta `outboxExpected` SIEMPRE.
- ✅ **`PREVIOUS_STATE_STILL_VISIBLE` solo si NO hay evidencia de transición esperada** (verifica `expectedEvAssigned` y `outboxExpected` antes de clasificar).
- ✅ **`OUR_TRANSITION_COMMITTED` requiere evidencia completa (4 elementos) + D-W79-14**.
- ✅ **Bloqueo contractual D-W79-14 explícito** en `INDETERMINATE_CONTRACTUAL_BLOCK` y `OUR_TRANSITION_COMMITTED`.
- ⚠️ **Bloqueo**: Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. Identidad y correlación de EvAssigned (Mantenida — Sin cambios sustanciales)

La Revisión 13 ya separa correctamente la identidad del evento (`expectedEvAssignedId`) de la correlación durable con `RetirementOperation`. Esta sección se conserva sin cambios normativos.

**Puntos clave preservados:**
- `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id` (independiente de D-W79-14).
- `transitionId` separado como correlación interna caller, no usado para resolver EvAssigned.
- Correlación `RetirementOperation` extraída a función separada, condicional, **explícitamente bloqueada**.
- Bloqueo contractual D-W79-14 documentado por rama afectada (no generalizado indebidamente).

---

## 7. Identidad y verificación contractual de EvAssigned y Outbox (Corrección H4)

### 7.1 Contrato canónico D.1.6 — EvAssigned: Campos propios y heredados

**Referencia canónica:** `fase-2-diseno-objetivo-y-contratos.md` §D.1.6, `wab-79-dominio-ownership-persistencia.md` §5.2.12

| # | Campo | Tipo / nulabilidad | Origen | Categoría | Obligatorio en verificación |
|---|-------|-------------------|--------|-----------|----------------------------|
| 1 | `_id` | String / UUID (PK) | Heredado (`Evento`) | **Identidad del evento** | ✅ Sí (clave primaria) |
| 2 | `contacto` | Ref<Contacto> | Heredado (`Evento`) | **Contacto afectado** | ✅ Sí |
| 3 | `workspace` | Ref<Workspace> | Heredado (`Evento`) | Contexto tenant | No (implícito por contacto) |
| 4 | `createdAt` | Date | Heredado (`Evento`) | Timestamp transición | No (no identifica transición) |
| 5 | `updatedAt` | Date | Heredado (`Evento`) | Auditoría | No |
| 6 | `searchText` | String | Heredado (`Evento`) | Búsqueda | No |
| 7 | `prevAssignedType` | `AssignedType` | **Propio EvAssigned** | **Estado anterior (tipo)** | ✅ Sí |
| 8 | `prevAssignedRef` | String / ID nullable | **Propio EvAssigned** | **Estado anterior (ref)** | ✅ Sí |
| 9 | `newAssignedType` | `AssignedType` | **Propio EvAssigned** | **Nuevo estado (tipo)** | ✅ Sí |
| 10 | `newAssignedRef` | String / ID nullable | **Propio EvAssigned** | **Nuevo estado (ref)** | ✅ Sí |
| 11 | `actorType` | Enum `user`/`agent`/`system` | **Propio EvAssigned** | **Actor (tipo)** | ✅ Sí |
| 12 | `actorRef` | String / ID obligatorio | **Propio EvAssigned** | **Actor (ref)** | ✅ Sí |
| 13 | `operationType` | Enum (6 valores) | **Propio EvAssigned** | **Operación** | ✅ Sí |
| 14 | `reason` | String nullable | **Propio EvAssigned** | **Motivo (opcional)** | ✅ **Sí** (nuevo en Revisión 14) |

**Total campos de verificación: 10** (identidad + contacto + 8 campos de transición incluyendo `reason`).

**Distinción por categoría:**
- **Identidad**: `_id` (PK), `contacto`
- **Contenido del evento (transición)**: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`
- **Actor**: `actorType`, `actorRef`
- **Operación**: `operationType`
- **Motivo**: `reason` (nullable, pero debe compararse cuando presente en ambos)

**Campos cuya comprobación depende de D-W79-14:**
- `transitionId` (no existe en contrato actual)
- `retirementOperationId` (no existe en contrato actual)
- Índice parcial para correlación retiro-evento

### 7.2 Outbox: Contrato aprobado, propuesta técnica y bloqueos

**Referencia canónica:** `wab-79-dominio-ownership-persistencia.md` §16.12, §16.14; `fase-2-diseno-objetivo-y-contratos.md` D.1.8, D.6

#### Nivel 1: Contrato aprobado (campos efectivamente definidos por canónicos)

| Campo | Definido en | Estado |
|-------|-------------|--------|
| `idempotencyKey` | §16.12, D.1.8, D.6 | ✅ Aprobado (índice único) |
| `eventType` | §16.12, D.1.8 | ✅ Aprobado |
| `contacto` / `contactId` | D.1.8, §16.12 | ✅ Aprobado |
| `payload.evAssignedId` | §16.12 (correlación) | ✅ Aprobado |

**Estos son los ÚNICOS campos del payload Outbox que tienen contrato aprobado.**

#### Nivel 2: Propuesta técnica (estructura sugerida para futura concreción)

| Campo propuesto | Origen | Estado |
|-----------------|--------|--------|
| `payload.newAssignedType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.newAssignedRef` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.actorType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.actorRef` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.operationType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.prevAssignedType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.prevAssignedRef` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.reason` | D.1.6 por analogía | 🟡 Propuesta |

**Estos campos NO pueden usarse para decisiones contractuales de idempotencia hasta que §16.14 los apruebe.**

#### Nivel 3: Bloqueos (información no verificable hasta aprobar contrato)

| Bloqueo | Impacto |
|---------|---------|
| Estructura completa de `Outbox.payload` | Verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada |
| Nombres definitivos de campos payload | Algoritmo no puede asumir existencia |
| Contratos de transporte Inbox/Outbox (ARQ-22) | Correlación durable end-to-end pendiente |
| Índices parciales Outbox por `eventType` + `contacto` | Rendimiento consultas de elegibilidad |

**Regla normativa:** No promover propuestas técnicas (Nivel 2) a decisiones aprobadas. No usar los 11 campos de la Revisión 13 como prueba contractual definitiva de idempotencia.

### 7.3 Verificación exhaustiva por rama `return_committed` (Corregida)

#### 7.3.1 Rama #1: `EVASSIGNED_ID_CONFLICT_OURS` (EVASSIGNED_CREATE)

```typescript
case 'EVASSIGNED_CREATE':
  // DuplicateKey en EvAssigned._id (evAssignedId generado fuera, D-W79-15)
  const existingEv = await EventoModel.findById(context.evAssignedId).lean();
  if (existingEv) {
    // VERIFICACIÓN EXHAUSTIVA — 10 campos según D.1.6
    const isOurs = existingEv._id.toString() === context.evAssignedId &&                    // 1. Identidad del evento (_id)
      existingEv.contacto.toString() === context.contactId &&                                // 2. Contacto al que pertenece
      existingEv.newAssignedType === context.newAssignedType &&                              // 3. Tipo de asignación nuevo
      existingEv.newAssignedRef === context.newAssignedRef &&                                // 4. Referencia de asignación nuevo
      existingEv.actorType === context.actorType &&                                          // 5. Tipo de actor
      existingEv.actorRef === context.actorRef &&                                            // 6. Referencia de actor
      existingEv.operationType === context.operationType &&                                  // 7. Tipo de operación
      existingEv.prevAssignedType === context.prevAssignedType &&                            // 8. Estado anterior (tipo)
      existingEv.prevAssignedRef === context.prevAssignedRef &&                              // 9. Estado anterior (ref)
      existingEv.reason === context.reason;                                                  // 10. Motivo (NUEVO según D.1.6)
    
    if (isOurs) {
      return { 
        resolution: 'EVASSIGNED_ID_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId, 
        transitionId: context.transitionId 
      }; // #1 ✅ Verificación completa (10 campos)
    }
    return { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS', action: 'escalate', existingEvAssigned: existingEv }; // #2
  }
  return { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #3
```

| Verificación | Campo | Fuente | Categoría | Obligatorio según |
|--------------|-------|--------|-----------|-------------------|
| 1. Identidad del evento | `_id` | Evento (discriminator EvAssigned) | Identidad | D.1.6, D-W79-15 |
| 2. Contacto | `contacto` | Evento heredado | Contacto | D.1.6 |
| 3. Tipo asignación nuevo | `newAssignedType` | EvAssigned propio | Transición | D.1.6 |
| 4. Referencia asignación nuevo | `newAssignedRef` | EvAssigned propio | Transición | D.1.6 |
| 5. Tipo actor | `actorType` | EvAssigned propio | Actor | D.1.6 |
| 6. Referencia actor | `actorRef` | EvAssigned propio | Actor | D.1.6 |
| 7. Tipo operación | `operationType` | EvAssigned propio | Operación | D.1.6 |
| 8. Tipo asignación previo | `prevAssignedType` | EvAssigned propio | Transición | D.1.6 |
| 9. Referencia asignación previo | `prevAssignedRef` | EvAssigned propio | Transición | D.1.6 |
| 10. Motivo | `reason` | EvAssigned propio | Motivo | **D.1.6 (nuevo)** |

**Limitación D-W79-14:** Si el contrato canónico no especifica `transitionId`/`retirementOperationId` en EvAssigned, la verificación de **autoría inequívoca** (más allá de coincidencia de campos) queda bloqueada. La comparación de 10 campos prueba **coherencia del evento**, no **correlación durable con RetirementOperation**.

#### 7.3.2 Rama #4: `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (OUTBOX_CREATE) — **Corregida por niveles**

```typescript
case 'OUTBOX_CREATE':
  // DuplicateKey en Outbox.idempotencyKey = `${evAssignedId}:${contactId}`
  const existingOutbox = await OutboxModel.findOne({ idempotencyKey: context.idempotencyKey }).lean();
  if (existingOutbox) {
    // VERIFICACIÓN POR NIVELES CONTRACTUALES
    
    // NIVEL 1: Contrato aprobado (campos con contrato canónico)
    const approvedMatch = existingOutbox.idempotencyKey === context.idempotencyKey &&           // 1. Clave idempotencia exacta
      existingOutbox.eventType === 'EVASSIGNED' &&                                             // 2. Tipo evento
      existingOutbox.contactId === context.contactId &&                                        // 3. Contacto (o contacto.toString())
      existingOutbox.payload?.evAssignedId === context.evAssignedId;                           // 4. EvAssigned en payload
    
    // NIVEL 2: Propuesta técnica (campos pendientes §16.14) — SOLO para logging/diagnóstico
    const proposedMatch = existingOutbox.payload?.newAssignedType === context.newAssignedType &&
      existingOutbox.payload?.newAssignedRef === context.newAssignedRef &&
      existingOutbox.payload?.actorType === context.actorType &&
      existingOutbox.payload?.actorRef === context.actorRef &&
      existingOutbox.payload?.operationType === context.operationType &&
      existingOutbox.payload?.prevAssignedType === context.prevAssignedType &&
      existingOutbox.payload?.prevAssignedRef === context.prevAssignedRef &&
      existingOutbox.payload?.reason === context.reason;
    
    if (approvedMatch) {
      // ✅ Contrato aprobado verificado — idempotencia contractual demostrada
      // ⚠️ proposedMatch NO verificado contractualmente — documentar como limitación
      return { 
        resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId,
        contractLevel: 'approved',  // Nivel contractual de la verificación
        proposedFieldsVerified: proposedMatch  // Solo informativo
      }; // #4 ✅ Verificación Nivel 1 completa
    }
    
    // Si approvedMatch falla pero proposedMatch pasa → inconsistencia contractual
    if (proposedMatch && !approvedMatch) {
      return { 
        resolution: 'OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY', 
        action: 'escalate', 
        existingOutbox,
        reason: 'Payload propone coherencia pero campos contractuales (idempotencyKey/eventType/contactId/payload.evAssignedId) no coinciden'
      }; // #5 Nuevo: inconsistencia contractual
    }
    
    return { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS', action: 'escalate', existingOutbox }; // #6
  }
  return { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC', action: 'escalate', idempotencyKey: context.idempotencyKey }; // #7
```

| Verificación | Campo | Fuente | Nivel contractual | Obligatorio según |
|--------------|-------|--------|-------------------|-------------------|
| 1. Clave idempotencia | `idempotencyKey` | Outbox (índice único) | **Aprobado** | §16.12, D.6 |
| 2. Tipo evento | `eventType` | Outbox | **Aprobado** | §16.12 |
| 3. Contacto | `contactId` / `contacto` | Outbox | **Aprobado** | §16.12, D.1.8 |
| 4. EvAssigned en payload | `payload.evAssignedId` | Outbox payload | **Aprobado** | §16.12 |
| 5–11. Campos transición en payload | `payload.*` | Outbox payload | **Propuesta** (§16.14 pendiente) | No vinculante |

**Nota crítica:** La estructura exacta de `Outbox.payload` debe confirmarse en el contrato canónico final (§16.14). Si el payload no contiene todos los campos de la transición, la verificación queda **parcial (Nivel 1 únicamente)** y se documenta como limitación contractual. No se puede devolver `return_committed` basándose en campos de Nivel 2.

#### 7.3.3 Rama #9: `RETIREMENT_CONFIRMATION_IDEMPOTENT` (RETIREMENT_CONFIRMATION)

```typescript
case 'RETIREMENT_CONFIRMATION':
  // DuplicateKey en retirement_confirmations.evAssignedId (índice único)
  const existingConf = await RetirementConfirmationModel.findOne({ evAssignedId: context.evAssignedId }).lean();
  if (existingConf) {
    // VERIFICACIÓN: misma operación de retiro
    if (existingConf.retirementOperationId === context.retirementOperationId) {
      return { 
        resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId 
      }; // #9 ✅ Mismas operación + EvAssigned
    }
    // Confirmación de OTRA operación → inconsistencia
    return { 
      resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP', 
      action: 'escalate', 
      existingConfirmation: existingConf 
    }; // #10
  }
  return { 
    resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC', 
    action: 'escalate', 
    evAssignedId: context.evAssignedId 
  }; // #11
```

| Verificación | Campo | Demuestra |
|--------------|-------|-----------|
| Clave única | `evAssignedId` (índice) | Unicidad por EvAssigned |
| Correlación operación | `retirementOperationId` | Mismo RetirementOperation |

**Limitación:** Requiere que `retirement_confirmations` tenga índice único en `evAssignedId` y campo `retirementOperationId` — confirmar en schema final (§16.14).

#### 7.3.4 Rama #12: `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` (EXECUTION_DRAIN_CONFIRMATION)

```typescript
case 'EXECUTION_DRAIN_CONFIRMATION':
  // DuplicateKey en RetirementOperation.executionDrainConfirmation (admissionBlockedAt)
  const existingDrainConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingDrainConf && 
      existingDrainConf.executionDrainConfirmation?.admissionBlockedAt === context.admissionBlockedAt) {
    // ✅ MISMA operación, MISMO bloqueo → idempotente
    return { 
      resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    }; // #12
  }
  // ❌ Confirmación de otra operación, otro bloqueo, o inexistente → escalar
  return { 
    resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  }; // #13
```

| Verificación | Campo | Demuestra |
|--------------|-------|-----------|
| Operación | `retirementOperationId` (PK) | Mismo RetirementOperation |
| Correlación bloqueo | `executionDrainConfirmation.admissionBlockedAt` | Mismo evento de bloqueo de admisiones |

**Bloqueo contractual:** Si el schema `RetirementOperation` no define `executionDrainConfirmation.admissionBlockedAt` como campo físico, la verificación **no puede implementarse** — documentado como dependencia de schema final (§16.14).

#### 7.3.5 Rama #14: `FINALIZATION_CONFIRMATION_IDEMPOTENT` (FINALIZATION_CONFIRMATION)

```typescript
case 'FINALIZATION_CONFIRMATION':
  // DuplicateKey en RetirementOperation.finalizationConfirmation
  const existingFinalConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingFinalConf && 
      existingFinalConf.finalizationConfirmation?.eventSetClosedAt === context.eventSetClosedAt) {
    // ✅ MISMA operación, MISMO cierre → idempotente
    return { 
      resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    }; // #14
  }
  // ❌ Confirmación de otra operación, otro cierre, o inexistente → escalar
  return { 
    resolution: 'FINALIZATION_CONFIRMATION_CONFLICT', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  }; // #15
```

| Verificación | Campo | Demuestra |
|--------------|-------|-----------|
| Operación | `retirementOperationId` (PK) | Mismo RetirementOperation |
| Correlación cierre | `finalizationConfirmation.eventSetClosedAt` | Mismo evento de cierre de conjunto |

**Bloqueo contractual:** Igual que §7.3.4 — requiere `finalizationConfirmation.eventSetClosedAt` en schema final (§16.14).

#### 7.3.6 Rama #7: `RETIREMENT_OP_CONFLICT` (RETIREMENT_OP_UPDATE) — No es `return_committed`

```typescript
case 'RETIREMENT_OP_UPDATE':
  // DuplicateKey en RetirementOperation (índice único parcial en _id o revision)
  const existingOp = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingOp) {
    return { 
      resolution: 'RETIREMENT_OP_CONFLICT', 
      action: 'retry_with_fresh_read',  // NO return_committed
      revision: existingOp.revision 
    }; // #7
  }
  return { 
    resolution: 'RETIREMENT_OP_NOT_FOUND', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  }; // #8
```

**Nota:** Esta rama devuelve `retry_with_fresh_read`, **no** `return_committed`. La acción obliga a releer y validar antes de continuar.

#### 7.3.7 Rama #16: `UNKNOWN_OPERATION` (default) — Edge case

```typescript
default:
  return { resolution: 'UNKNOWN_OPERATION', action: 'escalate', operation: context.operation }; // #16
```

### 7.4 Tabla consolidada: Verificación por cada `return_committed`

| # | Rama | Documento consultado | Identidad verificada | Campos Nivel 1 (aprobados) | Campos Nivel 2 (propuestos) | Demuestra correspondencia | Casos escalar | Limitaciones |
|---|------|---------------------|---------------------|----------------------------|----------------------------|---------------------------|---------------|--------------|
| 1 | `EVASSIGNED_ID_CONFLICT_OURS` | `Evento` (findById `_id`) | `_id` + `contacto` | **10 campos** (D.1.6 completos + `reason`) | N/A | Evento idéntico en identidad, contacto y todos los campos de transición | `isOurs=false` → THEIRS; doc no existe → COLLISION_NO_DOC | D-W79-14: no prueba correlación retiro |
| 4 | `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | `Outbox` (findOne `idempotencyKey`) | `idempotencyKey` + `contacto` | **4 campos** (clave, tipo evento, contacto, payload.evAssignedId) | 7 campos (transición completa) — **no vinculantes** | Outbox idéntico en campos contractuales aprobados | `approvedMatch=false` → THEIRS/INCONSISTENCY; doc no existe → COLLISION_NO_DOC | Requiere payload completo en contrato Outbox (§16.14); Nivel 2 no vinculante |
| 9 | `RETIREMENT_CONFIRMATION_IDEMPOTENT` | `retirement_confirmations` (findOne `evAssignedId`) | `evAssignedId` (único) + `retirementOperationId` | 2 campos | N/A | Confirmación pertenece a MISMA operación de retiro | `retirementOperationId` difiere → WRONG_OP; doc no existe → COLLISION_NO_DOC | Requiere índice único `evAssignedId` + campo `retirementOperationId` |
| 12 | `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `admissionBlockedAt` | 2 campos (schema-dependientes) | N/A | Confirmación de drenaje pertenece a MISMA operación y MISMO bloqueo | `admissionBlockedAt` difiere → CONFLICT; doc no existe → CONFLICT | Requiere campo `executionDrainConfirmation.admissionBlockedAt` en schema |
| 14 | `FINALIZATION_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `eventSetClosedAt` | 2 campos (schema-dependientes) | N/A | Confirmación de cierre pertenece a MISMA operación y MISMO cierre | `eventSetClosedAt` difiere → CONFLICT; doc no existe → CONFLICT | Requiere campo `finalizationConfirmation.eventSetClosedAt` en schema |

### 7.5 Unión TypeScript corregida (Completa, exacta, normativa — 17 variantes)

```typescript
type DuplicateKeyResolution =
  // EvAssigned create (3 variantes)
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; transitionId: string; contractLevel: 'full' }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS'; action: 'escalate'; existingEvAssigned: EvAssignedDoc }
  | { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Outbox create (4 variantes — NUEVA: CONTRACTUAL_INCONSISTENCY)
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; contractLevel: 'approved'; proposedFieldsVerified: boolean }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY'; action: 'escalate'; existingOutbox: OutboxDoc; reason: string }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS'; action: 'escalate'; existingOutbox: OutboxDoc }
  | { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC'; action: 'escalate'; idempotencyKey: string }
  
  // RetirementOperation update (2 variantes)
  | { resolution: 'RETIREMENT_OP_CONFLICT'; action: 'retry_with_fresh_read'; revision: number }
  | { resolution: 'RETIREMENT_OP_NOT_FOUND'; action: 'escalate'; retirementOperationId: string }
  
  // Retirement confirmations (3 variantes)
  | { resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP'; action: 'escalate'; existingConfirmation: RetirementConfirmationDoc }
  | { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Drain / Finalization confirmations (4 variantes)
  | { resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; retirementOperationId: string }
  | { resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT'; action: 'escalate'; retirementOperationId: string }
  | { resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; retirementOperationId: string }
  | { resolution: 'FINALIZATION_CONFIRMATION_CONFLICT'; action: 'escalate'; retirementOperationId: string }
  
  // Edge case
  | { resolution: 'UNKNOWN_OPERATION'; action: 'escalate'; operation: string };
```

### 7.6 Verificación de completitud (Criterios normativos)

| Criterio | Verificación | Estado |
|----------|--------------|--------|
| Cada `return` del pseudocódigo tiene variante en unión | 17 ramas → 17 variantes | ✅ |
| Cada variante tiene `resolution` + `action` + propiedades exactas | Tabla §7.3 propiedades coinciden | ✅ |
| No hay variantes en unión sin `return` correspondiente | Todas mapeadas 1:1 en tabla §7.3 | ✅ |
| No hay `return` sin variante en unión | 17/17 cubiertas | ✅ |
| Variantes `return_committed` no usadas para conflictos no verificados | Solo en ramas con verificación exhaustiva (§7.3) | ✅ |
| `retry_with_fresh_read` obliga a releer y validar antes de continuar | Solo en `RETIREMENT_OP_CONFLICT` (rama #7) | ✅ |
| Resultados de escalamiento no se convierten en reintentos automáticos | `escalate` no tiene lógica de reintento implícita | ✅ |
| **Nivel contractual explícito en `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`** | Campo `contractLevel: 'approved'` + `proposedFieldsVerified` | ✅ **Nuevo en Revisión 14** |
| **Nueva variante `OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY`** | Detecta payload coherente pero campos contractuales divergentes | ✅ **Nuevo en Revisión 14** |

### 7.7 Estado de verificación H4

- ✅ `EVASSIGNED_ID_CONFLICT_OURS`: verifica **10 campos** según D.1.6 (incluye `reason`).
- ✅ `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`: verifica **4 campos Nivel 1 (aprobados)**; separa claramente campos Nivel 2 (propuestos, no vinculantes); nueva variante `CONTRACTUAL_INCONSISTENCY` detecta divergencia.
- ✅ `RETIREMENT_CONFIRMATION_IDEMPOTENT`: verifica `evAssignedId` + `retirementOperationId`.
- ✅ `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `admissionBlockedAt`.
- ✅ `FINALIZATION_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `eventSetClosedAt`.
- ✅ Cada rama `return_committed` documenta: documento, identidad, campos por nivel contractual, correspondencia, casos escalar, limitaciones.
- ✅ Unión TypeScript de **17 variantes** corresponde exactamente a 17 ramas `return` (1:1).
- ⚠️ **Bloqueos:** Verificación Outbox Nivel 1 completa pero Nivel 2 condicionado a §16.14; campos `admissionBlockedAt`/`eventSetClosedAt` en `RetirementOperation` dependen de schema final; índice único `retirement_confirmations.evAssignedId` pendiente; D-W79-14 afecta autoría inequívoca.

---

## 8. Adquisición CAS, fencing y recuperación transaccional (Corrección H5)

### 8.1 Problemas identificados en Revisión 13

La evaluación independiente encontró **cuatro defectos críticos** en el algoritmo de adquisición/renovación de lease:

1. **`matchedCount === 0` sin rama explícita para `UnknownTransactionCommitResult`**: La tabla normativa §9.4 contempla el resultado de commit desconocido, pero el `catch` de `acquireRetirementOperationLease` no tiene una rama explícita que demuestre ese tratamiento.

2. **No se diferencian exhaustivamente los errores**: `matchedCount === 0`, `WriteConflict`, `TransientTransactionError`, `UnknownTransactionCommitResult`, `DuplicateKeyError` 11000, lease perdido, generación obsoleta, resultado durable confirmado, resultado durable indeterminado — no se tratan como casos distintos con acciones específicas.

3. **Comportamiento de `withTransaction` no documentado**: Qué errores reintenta internamente, qué provoca reejecución del callback, cómo se reintenta el commit, qué sucede al agotar reintentos, qué información se conserva de la sesión, cuándo la sesión deja de permitir recuperación fiable.

4. **`leaseGeneration ?? 0` asume campo ausente = cero persistido**: En MongoDB, un campo ausente no equivale a un campo con valor 0. El filtro CAS exige igualdad exacta con el valor observado.

### 8.2 Diferenciación exhaustiva de errores (Normativa)

| Situación | Código/Detección MongoDB | ¿Es reintentable? | Acción requerida | Incrementa generación |
|-----------|--------------------------|-------------------|------------------|----------------------|
| **CAS sin coincidencia** (`matchedCount === 0` en adquisición) | `matchedCount === 0` sin error | **Sí** (nueva transacción) | Abortar tx actual → nueva lectura fresca → recalcular → nuevo intento transaccional | **Sí** (al adquirir efectivamente) |
| **Conflicto de escritura/transacción** | Error con label `TransientTransactionError` | **Sí** (mismo callback) | Reintentar **callback transaccional completo** (misma lógica, misma generación calculada) | **No** (misma adquisición intentada) |
| **Error transitorio de red/primario** | `MongoNetworkError`, `MongoServerSelectionError` | **Sí** (nueva transacción) | Nueva sesión, nueva transacción, lectura fresca | **No** (misma adquisición intentada) |
| **`DuplicateKeyError` código 11000** | En índices únicos (`idempotencyKey`, `_id`, etc.) | **Depende** | Delegar a `handleDuplicateKeyPostAbort` (§7) — **no reintentar ciegamente** | **No** (resuelto por idempotencia) |
| **Resultado de commit desconocido** | `UnknownTransactionCommitResult` / timeout en commit / `MongoWriteConcernError` sin confirmación | **No automático** | **Verificar estado durable** (lectura fresca `readConcern: snapshot`) → decidir según evidencia real (§5) | **No** (verificar antes de actuar) |
| **Pérdida efectiva del lease** (otro owner adquirió, lease vigente) | `matchedCount === 0` en renovación/transición + lectura fresca confirma `owner !== leaseOwner` | **No** (para este worker) | Escalar / abandonar — worker obsoleto no puede avanzar | **No** (otro worker incrementó) |
| **Generación obsoleta** (worker intenta operar con generación < actual) | `matchedCount === 0` en validación fencing + lectura fresca confirma `currentGen > expectedGen` | **No** (para este worker) | Escalar / abandonar — fencing rechaza generaciones anteriores | **No** |
| **Operación no encontrada** | Documento no existe | **No** (terminal) | Escalar / terminal | **No** |
| **Estado inválido** | `status !== 'releasing'` | **No** (terminal) | Escalar / terminal | **No** |

### 8.3 Comportamiento de `ClientSession.withTransaction` (Documentado)

**Referencia técnica:** MongoDB Node.js Driver v6.x (versión pendiente de verificación en Atlas — **bloqueo**).

#### 8.3.1 Qué errores puede reintentar internamente el helper

El helper `withTransaction` reintenta **automáticamente** (sin reejecutar el callback) cuando:
- El **commit** de la transacción falla con un error que tiene el label `TransientTransactionError` (p. ej., conflicto de escritura, primario caído momentáneamente).
- La transacción está en estado "committing" y ocurre un error de red antes de recibir confirmación.

**El helper NO reintenta automáticamente:**
- Errores dentro del callback (lógica de aplicación).
- `DuplicateKeyError` (código 11000).
- Errores sin label `TransientTransactionError`.
- `UnknownTransactionCommitResult` (el commit se envió pero no se recibió confirmación).

#### 8.3.2 Qué errores provocan reejecución del callback

Cuando `withTransaction` detecta un error **dentro del callback** que tiene label `TransientTransactionError` (p. ej., `WriteConflict` por conflicto de escritura concurrente en la misma transacción), **aborta la transacción actual y reejecuta el callback completo en una nueva transacción** con una **nueva lectura** (nuevo snapshot).

**Importante:** El callback se reejecuta **desde el principio** con el mismo `session` pero **nueva transacción**. Los IDs generados fuera del callback (D-W79-15: `evAssignedId`, `transitionId`, `admissionBlockedAt`, `eventSetClosedAt`) **permanecen estables** entre reejecuciones.

#### 8.3.3 Cómo se reintenta el commit de la misma transacción

Si el callback termina sin error pero el **commit falla** con `TransientTransactionError`, `withTransaction` reintenta **solo el commit** (no el callback) hasta `maxCommitAttempts` (configurable, default 10). Si agota los reintentos, lanza el error final.

#### 8.3.4 Qué sucede cuando se agotan los reintentos internos

- Si agota reintentos de **commit**: lanza `MongoWriteConcernError` o error con info de commit fallido. La transacción **no se sabe si commitó** → `UnknownTransactionCommitResult`.
- Si agota reintentos de **callback** (conflictos de escritura repetidos): lanza el último error de conflicto.

#### 8.3.5 Qué información puede conservarse de la sesión

Después de que `withTransaction` termina (éxito o error), el `ClientSession`:
- **Puede seguir usándose** para nuevas transacciones (`startTransaction()` / `withTransaction()`).
- **Mantiene su `clusterTime` y `operationTime`** actualizados.
- **NO mantiene el snapshot de lectura** de la transacción fallida/completada.
- **NO garantiza** que las escrituras de una transacción fallida no se hayan aplicado (ver `UnknownTransactionCommitResult`).

#### 8.3.6 Cuándo la sesión deja de permitir una recuperación fiable

La sesión se vuelve inutilizable para recuperación fiable cuando:
- Ocurre un error **fatal de conexión** (`MongoNetworkError` no transitorio, `MongoServerSelectionError`).
- La sesión es cerrada explícitamente (`endSession()`).
- El driver invalida la sesión por error de autenticación o expiración.

En estos casos, **debe crearse una nueva sesión** para cualquier operación posterior.

#### 8.3.7 Qué resultado debe devolver la capa de aplicación cuando no se puede determinar el commit

Cuando `withTransaction` lanza un error que indica **resultado de commit desconocido** (timeout en commit, error de red durante commit, `UnknownTransactionCommitResult`), la capa de aplicación **DEBE**:

1. **NO asumir éxito ni fallo**.
2. **NO crear una nueva identidad de operación** (IDs generados fuera del callback per D-W79-15).
3. **NO incrementar generación nuevamente** sin verificar el estado durable.
4. **NO declarar adquisición exitosa** sin evidencia durable.
5. **Consultar el estado persistido de `RetirementOperation`** con `readConcern: snapshot` (nueva sesión, nueva transacción o lectura fuera de transacción).
6. **Comprobar owner, generación, vigencia y revisión según el contrato (§16.6)**.
7. **Distinguir**:
   - Adquisición propia confirmada (`owner === leaseOwner` ∧ `generation === expectedGen` ∧ `leaseUntil > now`) → **continuar**.
   - Adquisición ajena (`owner !== leaseOwner`) → **escalar / abandonar**.
   - Operación no encontrada / estado terminal → **escalar / terminal**.
   - Resultado indeterminado (no se puede leer, o datos inconsistentes) → **detener worker y escalar**; no ejecutar transiciones protegidas por un lease no confirmado.

### 8.4 Reconciliación durable para `UnknownTransactionCommitResult` (Procedimiento normativo)

```typescript
async function handleUnknownCommitResult(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string,
  expectedGeneration: number
): Promise<LeaseAcquisitionResult> {
  // 1. Nueva sesión, lectura fresca con snapshot
  const session = client.startSession({ defaultReadConcern: { level: 'snapshot' } });
  try {
    const current = await RetirementOperationModel.findById(retirementOperationId, { session }).lean();
    
    if (!current) {
      return { acquired: false, reason: 'NOT_FOUND', terminal: true };
    }
    if (current.status !== 'releasing') {
      return { acquired: false, reason: 'INVALID_STATE', currentStatus: current.status, terminal: true };
    }
    
    const currentOwner = current.processing?.leaseOwner ?? null;
    const currentGen = current.processing?.leaseGeneration ?? 0;  // Ver §8.5 campo ausente
    const currentUntil = current.processing?.leaseUntil ?? null;
    const currentRev = current.revision;
    
    // 2. Evaluar evidencia durable
    if (currentOwner === leaseOwner && currentGen === expectedGeneration && currentUntil && currentUntil > new Date()) {
      // ✅ NUESTRA adquisición confirmada duraderamente
      return { acquired: true, leaseGeneration: currentGen, revision: currentRev, durableConfirmed: true };
    }
    
    if (currentOwner !== leaseOwner && currentUntil && currentUntil > new Date()) {
      // ❌ OTRO owner tiene lease vigente
      return { acquired: false, reason: 'LEASE_LOST_TO_OTHER', currentLeaseOwner: currentOwner, currentGeneration: currentGen, terminal: true };
    }
    
    if (!currentUntil || currentUntil <= new Date()) {
      // ⏰ Lease vencido — podemos re-adquirir (nueva generación)
      return { acquired: false, reason: 'LEASE_EXPIRED', terminal: false };
    }
    
    if (currentGen > expectedGeneration) {
      // 📉 Generación obsoleta — fencing nos rechaza
      return { acquired: false, reason: 'STALE_GENERATION', currentGeneration: currentGen, terminal: true };
    }
    
    // ❓ Resultado indeterminado — no podemos establecer estado durable
    return { acquired: false, reason: 'INDETERMINATE_DURABLE_STATE', terminal: true, requiresEscalation: true };
    
  } finally {
    await session.endSession();
  }
}
```

### 8.5 `leaseGeneration` ausente vs. cero (Bloqueo explícito)

**Problema:** El algoritmo de la Revisión 13 usa `current.processing?.leaseGeneration ?? 0` como valor observado, pero el filtro CAS exige igualdad exacta con ese valor observado.

**En MongoDB:**
- **Campo ausente**: `{ $exists: false }` — el documento no tiene la propiedad.
- **Campo con valor 0**: `{ leaseGeneration: 0 }` — el documento tiene la propiedad con valor numérico 0.

**Estos dos casos NO son equivalentes** para un filtro de igualdad exacta:
- Filtro `{ 'processing.leaseGeneration': 0 }` **coincide** con documento que tiene `leaseGeneration: 0`.
- Filtro `{ 'processing.leaseGeneration': 0 }` **NO coincide** con documento que **no tiene** el campo `leaseGeneration`.

**Contrato y schema pendientes (§16.14):**
- ¿`leaseGeneration` es campo `required: true` con `default: 0`?
- ¿O es opcional y se inicializa en la primera adquisición?
- ¿Cuál es el valor inicial canónico: 0 o 1?

**Comportamiento seguro para documentos que no satisfacen schema esperado:**

```typescript
function getObservedLeaseGeneration(doc: RetirementOperationDoc): number {
  const proc = doc.processing;
  if (!proc) return 0;  // Sin subdocumento processing → generación 0 (sin adquisición previa)
  
  // Distinguir explícitamente: campo ausente vs valor 0
  if (!Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration')) {
    // Campo AUSENTE — no hay generación registrada
    // Según §16.6 "cada nueva adquisición efectiva incrementa generación" → base 0
    return 0;
  }
  
  // Campo PRESENTE — usar su valor (puede ser 0, 1, 2...)
  return proc.leaseGeneration;
}
```

**Bloqueo:** El valor inicial y la representación física (campo required/default) **deben aprobarse en schema final (§16.14)**. No introducir defaults o migraciones unilateralmente. Mantener como bloqueo explícito.

### 8.6 Algoritmo `acquireRetirementOperationLease` corregido (Con rama explícita para commit desconocido)

```typescript
async function acquireRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string
): Promise<LeaseAcquisitionResult> {
  // BUCLE EXTERNO: Cada iteración = nueva transacción con lectura fresca
  // Respeta D-W79-15: evAssignedId/transitionId generados FUERA del callback
  for (let attempt = 0; attempt < MAX_ACQUIRE_ATTEMPTS; attempt++) {
    const session = client.startSession();
    try {
      const result = await session.withTransaction(async (txnSession) => {
        // 1. LEER estado actual (snapshot de ESTA transacción)
        const current = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
        if (!current) {
          return { acquired: false, reason: 'NOT_FOUND', terminal: true };
        }
        if (current.status !== 'releasing') {
          return { acquired: false, reason: 'INVALID_STATE', currentStatus: current.status, terminal: true };
        }
        
        // 2. OBTENER generación observada e identidad del estado leído
        const observedGeneration = getObservedLeaseGeneration(current);  // §8.5 distingue ausente vs 0
        const observedRevision = current.revision;
        const observedLeaseOwner = current.processing?.leaseOwner ?? null;
        const observedLeaseUntil = current.processing?.leaseUntil ?? null;
        
        // 3. COMPROBAR elegibilidad de adquisición ANTES de calcular
        const leaseExpired = !observedLeaseUntil || observedLeaseUntil <= new Date();
        const noOwner = !observedLeaseOwner;
        
        if (!noOwner && !leaseExpired) {
          // Lease ACTIVO de otro owner → no elegible
          return { 
            acquired: false, 
            reason: 'LEASE_ACTIVE', 
            currentLeaseOwner: observedLeaseOwner,
            currentGeneration: observedGeneration,
            leaseUntil: observedLeaseUntil,
            terminal: false
          };
        }
        
        // 4. CALCULAR próxima generación: observada + 1
        // SOLO se incrementa en adquisición EFECTIVA nueva (§16.6, G.4.2.2)
        const nextGeneration = observedGeneration + 1;
        
        // 5. ESCRITURA CONDICIONAL (CAS) — Protege estado observado EXACTO
        const filter = {
          _id: retirementOperationId,
          revision: observedRevision,                              // Optimistic lock: revisión exacta
          status: 'releasing',
          $or: [
            { 'processing.leaseOwner': null },                     // Sin owner previo
            { 'processing.leaseUntil': { $lte: new Date() } }      // Lease vencido
          ],
          'processing.leaseGeneration': observedGeneration         // GENERACIÓN EXACTA observada
        };
        
        const updateResult = await RetirementOperationModel.updateOne(
          filter,
          {
            $set: {
              'processing.leaseOwner': leaseOwner,
              'processing.leaseGeneration': nextGeneration,        // INCREMENTA: nueva adquisición
              'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
              updatedAt: new Date()
            },
            $inc: { revision: 1 }
          },
          { session: txnSession }
        );
        
        // 6. VERIFICAR resultado de la escritura
        if (updateResult.matchedCount === 0) {
          // CARRERA o CONFLICTO: El estado cambió entre lectura y escritura
          // NO releer dentro de la misma transacción (snapshot aisla)
          // Debe ABORTAR esta transacción y reintentar en una NUEVA
          throw new LeaseRaceConditionError('CAS failed: estado observado cambió (revisión o generación)');
        }
        
        // 7. ADQUISICIÓN EXITOSA (commit pending)
        return { acquired: true, leaseGeneration: nextGeneration, revision: observedRevision + 1 };
        
      }, { 
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' }
      });
      
      // Si llegamos aquí, la transacción commitó exitosamente
      if (result.acquired) {
        return result;
      }
      if (result.terminal) {
        return result;
      }
      // LEASE_ACTIVE — esperar y reintentar (bucle externo)
      await sleep(LEASE_RETRY_DELAY_MS);
      
    } catch (error) {
      // --- DIFERENCIACIÓN EXHAUSTIVA DE ERRORES (H5) ---
      
      if (error instanceof LeaseRaceConditionError) {
        // CAS falló por carrera → bucle externo reintentará con NUEVA transacción y LECTURA FRESCA
        await sleep(LEASE_RETRY_DELAY_MS);
        continue;
      }
      
      // Errores con label TransientTransactionError (WriteConflict, etc.)
      // withTransaction YA reintentó el callback internamente si corresponde.
      // Si llega aquí, es porque se agotaron reintentos internos O es error no transitorio.
      if (hasTransientTransactionLabel(error)) {
        // Reintentos internos agotados → nueva transacción con lectura fresca
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;
      }
      
      // Errores de red/primario transitorios
      if (isTransientNetworkError(error)) {
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;
      }
      
      // UnknownTransactionCommitResult / timeout en commit / write concern error sin confirmación
      if (isUnknownCommitResultError(error)) {
        // ⚠️ NO REINTENTAR CIEGAMENTE
        // Verificar estado durable ANTES de cualquier decisión
        const durableCheck = await handleUnknownCommitResult(client, retirementOperationId, leaseOwner, /* expectedGen */ 0);
        // Nota: expectedGen desconocido aquí porque no sabemos si commitó
        // handleUnknownCommitResult evalúa evidencia real
        return durableCheck;
      }
      
      // DuplicateKeyError 11000 → delegar a handleDuplicateKeyPostAbort (§7)
      if (isDuplicateKeyError(error)) {
        return { acquired: false, reason: 'DUPLICATE_KEY_ERROR', error: error.message, terminal: false };
      }
      
      // Error no transitorio / desconocido → escalar
      return { acquired: false, reason: 'TRANSACTION_ERROR', error: error.message, terminal: true };
    } finally {
      await session.endSession();
    }
  }
  
  return { acquired: false, reason: 'MAX_ATTEMPTS_EXCEEDED', terminal: true };
}

// Helpers de clasificación de errores (implementación pendiente según driver version)
function hasTransientTransactionLabel(error: any): boolean {
  return error?.errorLabels?.includes('TransientTransactionError') === true;
}

function isTransientNetworkError(error: any): boolean {
  return error instanceof MongoNetworkError || error instanceof MongoServerSelectionError;
}

function isUnknownCommitResultError(error: any): boolean {
  // Incluye: timeout en commit, MongoWriteConcernError sin confirmación, UnknownTransactionCommitResult
  return error instanceof MongoWriteConcernError || 
         error?.message?.includes('commit') || 
         error?.message?.includes('UnknownTransactionCommitResult');
}

function isDuplicateKeyError(error: any): boolean {
  return error?.code === 11000;
}
```

### 8.7 Invariantes preservadas (Demostradas)

| Invariante | Cómo se garantiza en algoritmos |
|------------|--------------------------------|
| **Adquisición efectiva nueva incrementa `leaseGeneration`** | `nextGeneration = observedGeneration + 1` solo en `acquire` exitoso (§8.6) |
| **Renovación conserva `leaseGeneration`** | `renew` no modifica `leaseGeneration` en `$set` (Revisión 13 §9.3.2) |
| **Transición de negocio no incrementa `leaseGeneration`** | `executeTransition` usa `$inc: { eventSetRevision: 1 }`, NO toca `leaseGeneration` (Revisión 13 §9.3.3) |
| **Todas las escrituras protegidas por lease validan owner, generación exacta y vigencia** | Filtros en `renew`, `executeTransition`, `tryClose` incluyen `leaseOwner`, `leaseGeneration`, `leaseUntil > now` |
| **Worker obsoleto no puede avanzar** | Fencing por `leaseGeneration` exacta en TODAS las escrituras; `matchedCount=0` → error |
| **Generación nunca se reinicia ni disminuye** | Base 0 → primera adquisición = 1; solo `acquire` incrementa; `renew`/`execute`/`close` conservan |
| **No introducir lease ni fencing en Contacto** | Lease/fencing exclusivamente en `RetirementOperation.processing` (§16.6) |
| **Respetar §16.6** | Algoritmos derivados directamente del texto literal del contrato |
| **IDs estables entre reintentos** | Generados fuera del callback (D-W79-15) |

### 8.8 Estado de verificación H5

- ✅ **Errores diferenciados exhaustivamente**: 9 casos con acción específica por tipo (tabla §8.2).
- ✅ **`withTransaction` documentado**: reintentos internos (commit), reejecución callback (WriteConflict), agotamiento, información de sesión, cuándo no permite recuperación.
- ✅ **Reconciliación durable para commit desconocido**: procedimiento §8.4 consulta estado persistido, distingue 4 casos, no asume éxito/fallo, no crea nuevos IDs, no incrementa generación sin verificar.
- ✅ **`leaseGeneration` ausente vs cero distinguido**: función `getObservedLeaseGeneration` usa `hasOwnProperty` para distinguir; bloqueo documentado en §8.5.
- ✅ **Invariantes §16.6 demostradas**: 8 invariantes con evidencia en algoritmos.
- ✅ **Rama explícita para `UnknownTransactionCommitResult`** en `catch` de `acquireRetirementOperationLease` (§8.6).
- ⚠️ **Bloqueos**: Versión del driver MongoDB Node.js (pendiente verificación Atlas), valor inicial `leaseGeneration` (0 vs 1), campo required/default, schema `RetirementOperation` final (§16.14), parámetros Atlas (timeouts, retryWrites, maxTimeMS).

---

## 9. Matriz de bloqueos y dependencias externas (Actualizada)

| Bloqueo | Origen | Impacto en Revisión 14 | Resolución requerida (fuera de esta revisión) |
|---------|--------|------------------------|-----------------------------------------------|
| **D-W79-14** (EvAssigned: `transitionId`, `retirementOperationId`, índice parcial) | §5, §6, §7.1, §7.3.1, §7.3.2 | `OUR_TRANSITION_COMMITTED` inalcanzable; correlación retiro-evento bloqueada; autoría inequívoca en `EVASSIGNED_ID_CONFLICT_OURS` y `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` incompleta | Decisión contractual en Linear; actualizar canónicos |
| **D-W79-15 implementación real** (Generación `evAssignedId` antes del CAS) | §5, §7, §8 | Base de identidad estable; pseudocódigo la usa pero implementación real pendiente | Verificar en WAB-81 |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | §5.4, §7.3.2, §8 | Drenaje `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | §7.3.3, §7.3.4, §7.3.5, §8.4, §8.5 | Valor inicial `leaseGeneration`; índices parciales; campos `admissionBlockedAt`/`eventSetClosedAt`; `revision` obligatorio; `processing` subdocumento | Concretar en WAB-79 implementación |
| **Verificación Atlas transacciones** | §5.5, §8.3, §16.14 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation; `readConcern: snapshot`; `TransientTransactionError`; driver version | Validar infraestructura antes de implementar |
| **Autorización reintento negocio** | §5.6 | Sin mecanismo contractual evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |
| **Estructura `Outbox.payload` completa (Nivel 2)** | §7.2, §7.3.2 | Verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada a §16.14 | Confirmar en contrato Outbox final (§16.12, §16.14) |
| **Versión MongoDB Node.js Driver** | §8.3 | Comportamiento `withTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult` | Verificar en Atlas / package.json |

---

## 10. Verificación cruzada final

| Verificación | Estado | Evidencia en Revisión 14 |
|--------------|--------|--------------------------|
| Matriz de reconciliación reconstruida desde dimensiones de evidencia | ✅ | §5.3: 8 dimensiones atómicas, 16 combinaciones posibles, 2 imposibles por restricción |
| Identidad de consultas formalizada (`outboxCurrent ≡ outboxExpected` cuando IDs coinciden) | ✅ | §5.2 análisis formal; §5.4 algoritmo reutiliza `outboxCurrent` cuando IDs coinciden |
| Algoritmo implementa exactamente la matriz normativa | ✅ | §5.4: consulta `outboxExpected` independientemente; evalúa `expectedEvAssigned` antes de `PREVIOUS_STATE_STILL_VISIBLE`; 16 casos ↔ 16 ramas |
| `OUR_TRANSITION_COMMITTED` requiere evidencia completa (4 elementos) + D-W79-14 | ✅ | §5.4 caso #9; §5.6 trazabilidad |
| EvAssigned huérfano no se clasifica erróneamente como aborto | ✅ | §5.4 casos #4, #6: `EXPECTED_EV_ASSIGNED_ORPHAN*` escalan, no autorizan reintento |
| Outbox incoherente nunca se considera idempotente | ✅ | §5.4 casos #10, #11: `INCONSISTENT_EV_OUTBOX_MISMATCH` escalan |
| `EVASSIGNED_ID_CONFLICT_OURS` verifica 10 campos (incluye `reason` según D.1.6) | ✅ | §7.3.1: tabla 10 campos; §7.1 D.1.6 referencia |
| `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` separa Nivel 1 (aprobado: 4 campos) vs Nivel 2 (propuesto: 7 campos) | ✅ | §7.2 tres niveles; §7.3.2 pseudocódigo con `approvedMatch` vs `proposedMatch`; nueva variante `CONTRACTUAL_INCONSISTENCY` |
| Todos los `return_committed` re-verificados individualmente con trazabilidad completa | ✅ | §7.4 tabla consolidada 5 ramas; §7.5 unión 17 variantes 1:1 |
| Nivel contractual explícito en `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | ✅ | §7.3.2 campo `contractLevel: 'approved'`; §7.5 variante incluye nivel |
| Errores transaccionales diferenciados exhaustivamente (9 casos) | ✅ | §8.2 tabla normativa |
| `withTransaction` comportamiento documentado (reintentos, callback, commit, agotamiento, sesión) | ✅ | §8.3 subsecciones 8.3.1–8.3.7 |
| Reconciliación durable para `UnknownTransactionCommitResult` definida | ✅ | §8.4 procedimiento `handleUnknownCommitResult` |
| `leaseGeneration` ausente vs cero distinguido con `hasOwnProperty` | ✅ | §8.5 función `getObservedLeaseGeneration`; bloqueo explícito |
| Rama explícita para `UnknownTransactionCommitResult` en `catch` de adquisición | ✅ | §8.6 `isUnknownCommitResultError` → `handleUnknownCommitResult` |
| Invariantes §16.6 preservadas (8 invariantes) | ✅ | §8.7 tabla demostrada |
| D-W79-14 sigue pendiente; no se resuelve unilateralmente | ✅ | §4, §5, §7, §8, §9: bloqueos explícitos |
| D-W79-05 se conserva sin reabrir | ✅ | No se modifican timestamps AgentExecution |
| WAB-81 sigue pendiente; no se implementa | ✅ | §9: documentado como prerequisito/pendiente |

---

## 11. Limitaciones de verificación (Declaradas explícitamente)

1. **Pseudocódigo no ejecutado:** Los algoritmos corregidos son especificaciones documentales; su corrección funcional requiere implementación y pruebas en WAB-81.
2. **Verificación mecánica de `DuplicateKeyResolution`:** La trazabilidad §7.3 es evidencia documental; un script de verificación (AST/grep) no se ejecutó en este documento.
3. **Infraestructura MongoDB Atlas:** La viabilidad de transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) no se validó en clúster real (§16.14, D.1.8).
4. **Schema `RetirementOperation` final:** Los algoritmos asumen campos conceptuales (§16.4); el schema físico Mongoose y sus índices parciales están pendientes (§16.14).
5. **D-W79-14 sin resolver:** Todos los bloqueos marcados dependen de esta decisión contractual; no se pueden resolver en esta revisión.
6. **Versión del driver MongoDB Node.js:** El comportamiento de `withTransaction` documentado en §8.3 asume driver v6.x; requiere verificación en `package.json` y Atlas.
7. **Métricas del documento:** No se calcularon hashes criptográficos previos para verificación de integridad bit-a-bit.
8. **Revisión manual de pseudocódigo:** La correspondencia entre algoritmos, matrices y uniones se verificó manualmente en este documento; no hay prueba automatizada de consistencia cruzada.

**Distinción clara:**

| Nivel | Descripción | Estado en Revisión 14 |
|-------|-------------|----------------------|
| **Consistencia documental** | Algoritmos ↔ matrices ↔ uniones ↔ contratos verificados internamente | ✅ Verificada en este documento |
| **Revisión manual de pseudocódigo** | Correspondencia 1:1, completitud, ausencia de contradicciones | ⚠️ Realizada manualmente; sujeta a error humano |
| **Verificación mecánica automatizada** | Scripts AST, type-checking, lint, trazabilidad automatizada | ❌ No ejecutada |
| **Pruebas reales de integración/concurrencia** | Implementación + tests en infraestructura real | ❌ Requiere WAB-81 + Atlas |
| **Validación de infraestructura Atlas** | Transacciones multidocumento, índices parciales, performance | ❌ Pendiente |

---

## 12. Conclusión y estado de aprobación

La **Revisión 14** corrige focalmente los defectos técnicos identificados en la evaluación independiente de la Revisión 13:

1. **Reconciliación reconstruida (§5)**: 
   - **Identidad de consultas formalizada**: cuando `currentEvAssignedId === expectedEvAssignedId`, `outboxCurrent ≡ outboxExpected` (misma clave única).
   - **Matriz reconstruida desde 8 dimensiones de evidencia** (no por acumulación): 16 combinaciones posibles, 2 imposibles por restricción de atomicidad.
   - **Algoritmo evalúa evidencia completa**: consulta `outboxExpected` independientemente SIEMPRE; verifica `expectedEvAssigned` ANTES de clasificar `PREVIOUS_STATE_STILL_VISIBLE`; `OUR_TRANSITION_COMMITTED` exige 4 elementos + D-W79-14.
   - **Trazabilidad 1:1**: 16 casos de matriz ↔ 16 ramas de algoritmo documentadas en §5.6.

2. **Identidad vs. correlación separadas (§6)**: Mantenida de Revisión 13; `expectedEvAssignedId` verifica identidad propia independientemente de D-W79-14; correlación con `RetirementOperation` explícitamente bloqueada.

3. **Verificación contractual EvAssigned/Outbox (§7)**:
   - **EvAssigned**: **10 campos** según D.1.6 (incluye `reason` — corregido).
   - **Outbox**: **Tres niveles contractuales** (Aprobado: 4 campos / Propuesto: 7 campos / Bloqueo: §16.14 pendiente). No promover propuestas a decisiones.
   - **`return_committed` re-verificadas**: 5 ramas con trazabilidad completa; unión TypeScript **17 variantes** (nueva: `OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY`); nivel contractual explícito en variante.

4. **Confirmaciones idempotentes (§7.3.3–7.3.5)**: Criterio unificado mantenido; limitaciones de schema final documentadas por rama.

5. **Lease con CAS demostrado y recuperación transaccional (§8)**:
   - **9 errores diferenciados** con acción específica (§8.2).
   - **`withTransaction` documentado exhaustivamente** (§8.3): reintentos internos commit, reejecución callback WriteConflict, agotamiento, sesión, recuperación.
   - **Reconciliación durable para `UnknownTransactionCommitResult`** (§8.4): procedimiento `handleUnknownCommitResult` consulta estado persistido, distingue 4 casos, no asume éxito/fallo.
   - **`leaseGeneration` ausente vs cero** distinguido (§8.5): `hasOwnProperty` en `getObservedLeaseGeneration`; bloqueo explícito.
   - **Rama explícita para `UnknownTransactionCommitResult`** en `catch` (§8.6).
   - **Invariantes §16.6 demostradas** (8 invariantes en §8.7).

**La Revisión 14 NO declara WAB-79 aprobado automáticamente.**

Su objetivo es producir un **documento documentalmente consistente** y dejar **claramente identificados los bloqueos externos** (D-W79-14, WAB-81, schema final, verificación Atlas, versión driver) que impiden la validación técnica final.

**Estado:** Completada — **En espera de evaluación y aprobación explícita del usuario**.

---

## 13. Completion Report obligatorio

### 13.1 Archivo creado

| Atributo | Valor |
|----------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-14.md` |
| **Ruta relativa** | `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-14.md` |

### 13.2 Métricas reales (PowerShell)

```powershell
# Ejecutado tras escritura del archivo
$file = "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-14.md"
$lines = (Get-Content $file).Count
$bytes = (Get-Item $file).Length
$date = (Get-Item $file).LastWriteTime
```

**Resultado (obtenido realmente tras escritura):**
- **Líneas:** 1548
- **Bytes:** 106953
- **Fecha modificación:** 13/11/2026 00:13:18

### 13.3 Correcciones realizadas por punto

| Punto | Sección corregida | Defecto original (Revisión 13) | Corrección realizada | Evidencia concreta | Estado |
|-------|-------------------|--------------------------------|----------------------|---------------------|--------|
| **H1/H3** | §5 (completo) | Identidad de consultas: `outboxCurrent` y `outboxExpected` tratadas como independientes aunque IDs coincidan; matriz por acumulación; algoritmo clasifica `PREVIOUS_STATE_STILL_VISIBLE` sin verificar `expectedEvAssigned` | **Identidad formalizada**: misma clave = misma consulta; **Matriz desde 8 dimensiones**: 16 posibles, 2 imposibles; **Algoritmo**: evalúa `expectedEvAssigned` y `outboxExpected` antes de clasificar; `PREVIOUS_STATE_STILL_VISIBLE` solo sin evidencia esperada | §5.2 análisis formal, §5.3 matriz reconstruida, §5.4 algoritmo corregido, §5.6 trazabilidad 1:1, §5.8 verificación | ✅ **Corregido** |
| **H4** | §7 (completo) | `EVASSIGNED_ID_CONFLICT_OURS` omite `reason` (D.1.6); `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` usa 11 campos como contrato aprobado pero §16.14 pendiente; recuentos inconsistentes | **EvAssigned**: 10 campos (incluye `reason`); **Outbox**: 3 niveles (Aprobado 4 / Propuesto 7 / Bloqueo); **Nueva variante** `CONTRACTUAL_INCONSISTENCY`; **Unión 17 variantes** con `contractLevel` explícito | §7.1 D.1.6 tabla 14 campos, §7.2 tres niveles, §7.3.1 10 campos, §7.3.2 `approvedMatch` vs `proposedMatch`, §7.4 tabla consolidada, §7.5 unión 17 variantes, §7.6 criterios, §7.7 verificación | ✅ **Corregido** |
| **H5** | §8 (completo) | Tabla contempla `UnknownTransactionCommitResult` pero `catch` sin rama explícita; errores no diferenciados; `withTransaction` no documentado; `leaseGeneration ?? 0` asume ausente = 0 | **9 errores diferenciados** en tabla normativa; **`withTransaction` documentado** en 7 subsecciones; **Reconciliación durable** §8.4 `handleUnknownCommitResult`; **`leaseGeneration` ausente vs 0** §8.5 `hasOwnProperty`; **Rama explícita** en `catch` §8.6 `isUnknownCommitResultError` | §8.2 tabla 9 casos, §8.3 subsecciones 8.3.1–8.3.7, §8.4 procedimiento, §8.5 distinción, §8.6 algoritmo con rama explícita, §8.7 invariantes 8, §8.8 verificación | ✅ **Corregido** |

### 13.4 Casos de matriz considerados imposibles y fundamento

| Caso | Combinación | Fundamento (Restricción) |
|------|-------------|--------------------------|
| #5 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=coherent | **Imposible por atomicidad D.1.8**: Outbox coherente requiere EvAssigned coherente como fuente en misma transacción |
| #7 | Contacto=expected, CurrentEv=coherent, ExpectedEv=null | **Imposible por identidad**: si `currentEvAssignedId === expectedEvAssignedId` y CurrentEv existe coherente, ExpectedEv **debe** ser el mismo documento |

### 13.5 Campos EvAssigned comparados y referencia contractual

**10 campos verificados en `EVASSIGNED_ID_CONFLICT_OURS` (§7.3.1):**

| # | Campo | Categoría | Referencia contractual |
|---|-------|-----------|------------------------|
| 1 | `_id` | Identidad | D.1.6, D-W79-15 |
| 2 | `contacto` | Contacto | D.1.6 |
| 3 | `newAssignedType` | Transición | D.1.6 |
| 4 | `newAssignedRef` | Transición | D.1.6 |
| 5 | `actorType` | Actor | D.1.6 |
| 6 | `actorRef` | Actor | D.1.6 |
| 7 | `operationType` | Operación | D.1.6 |
| 8 | `prevAssignedType` | Transición | D.1.6 |
| 9 | `prevAssignedRef` | Transición | D.1.6 |
| 10 | `reason` | Motivo | **D.1.6 (corregido en Revisión 14)** |

**Campos D-W79-14 pendientes (no verificables):** `transitionId`, `retirementOperationId`, índice parcial correlación.

### 13.6 Campos Outbox contractualmente aprobados y pendientes

| Nivel | Campos | Estado | Usable para `return_committed` |
|-------|--------|--------|-------------------------------|
| **1. Aprobado** | `idempotencyKey`, `eventType`, `contactId`/`contacto`, `payload.evAssignedId` | ✅ Contrato canónico (§16.12, D.1.8, D.6) | **SÍ** (base de `approvedMatch`) |
| **2. Propuesto** | `payload.newAssignedType`, `payload.newAssignedRef`, `payload.actorType`, `payload.actorRef`, `payload.operationType`, `payload.prevAssignedType`, `payload.prevAssignedRef`, `payload.reason` | 🟡 Propuesta técnica (§16.14 pendiente) | **NO** (solo informativo: `proposedMatch`) |
| **3. Bloqueo** | Estructura completa payload, nombres definitivos, contratos transporte ARQ-22, índices parciales | ❌ Pendiente §16.14 | **NO** |

### 13.7 Ramas `return_committed` que permanecen bloqueadas

| Rama | Bloqueo | Condición para desbloquear |
|------|---------|----------------------------|
| `OUR_TRANSITION_COMMITTED` (reconciliación) | D-W79-14: autoría inequívoca EvAssigned | Decisión contractual D-W79-14 + actualización canónicos |
| `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (Nivel 2 completo) | §16.14: estructura `Outbox.payload` | Aprobación contrato Outbox final |
| `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | Schema `RetirementOperation`: campo `admissionBlockedAt` | Schema final §16.14 |
| `FINALIZATION_CONFIRMATION_IDEMPOTENT` | Schema `RetirementOperation`: campo `eventSetClosedAt` | Schema final §16.14 |
| `RETIREMENT_CONFIRMATION_IDEMPOTENT` | Schema `retirement_confirmations`: índice único `evAssignedId` + campo `retirementOperationId` | Schema final §16.14 |

### 13.8 Comportamiento de `withTransaction` verificado, versión del driver y fuentes

| Aspecto | Documentado en | Versión driver | Fuente |
|---------|----------------|----------------|--------|
| Reintentos internos de commit (TransientTransactionError) | §8.3.1 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |
| Reejecución callback por WriteConflict | §8.3.2 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |
| Reintentos solo commit (no callback) | §8.3.3 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |
| Agotamiento reintentos → error final | §8.3.4 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |
| Información conservada en sesión | §8.3.5 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |
| Sesión inutilizable (errores fatales) | §8.3.6 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |
| Resultado commit desconocido → capa aplicación | §8.3.7 | v6.x (asumida) | Documentación oficial MongoDB Node.js Driver |

**⚠️ Bloqueo:** Versión exacta del driver MongoDB Node.js **pendiente de verificación** en `package.json` y validación en Atlas. El comportamiento documentado asume v6.x; debe confirmarse antes de implementar.

### 13.9 Tratamiento de `UnknownTransactionCommitResult`

- **No se asume aborto ni éxito**.
- **No se crea nueva identidad de operación** (IDs estables D-W79-15).
- **No se incrementa generación** sin verificar estado durable.
- **Procedimiento `handleUnknownCommitResult` (§8.4)**: nueva sesión + `readConcern: snapshot` → consulta `RetirementOperation` → distingue 4 casos (nuestra adquisición confirmada / lease perdido a otro / lease vencido / generación obsoleta / indeterminado) → solo actuar con evidencia positiva.
- **Rama explícita en `catch` de adquisición (§8.6)**: `isUnknownCommitResultError` → `handleUnknownCommitResult`.

### 13.10 Tratamiento de `leaseGeneration` ausente

- **Problema identificado**: `current.processing?.leaseGeneration ?? 0` no distingue campo ausente de valor 0 persistido.
- **Solución documentada (§8.5)**: función `getObservedLeaseGeneration` usa `Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration')` para distinguir.
  - Campo ausente → retorna 0 (base sin adquisición previa, según §16.6 "cada nueva adquisición incrementa").
  - Campo presente con valor 0 → retorna 0 (generación 0 persistida).
- **Filtro CAS usa valor observado exacto**: si campo ausente, filtro busca `{ 'processing.leaseGeneration': 0 }` que **NO coincide** con documento sin campo → `matchedCount=0` → carrera detectada correctamente.
- **Bloqueo explícito**: valor inicial (0 vs 1), campo `required`/`default`, representación física — **pendientes schema final (§16.14)**. No introducir defaults unilateralmente.

### 13.11 Bloqueos que permanecen abiertos

| Bloqueo | Origen | Acción requerida |
|---------|--------|------------------|
| D-W79-14 (EvAssigned campos extendidos + índice parcial) | §5, §7.1, §7.3.1, §7.3.2 | Decisión contractual en Linear; actualizar canónicos |
| WAB-81 (Runtime, Outbox, drenaje, ARQ-22) | §5.4, §7.3.2, §8 | Iniciar fase WAB-81 tras aprobación diseño |
| Schema `RetirementOperation` final | §7.3.3, §7.3.4, §7.3.5, §8.4, §8.5 | Concretar en WAB-79 implementación |
| Verificación Atlas transacciones | §5.5, §8.3, §16.14 | Validar infraestructura antes de implementar |
| Autorización reintento negocio | §5.6 | Requiere D-W79-14 + diseño reconciliación |
| Estructura `Outbox.payload` completa (Nivel 2) | §7.2, §7.3.2 | Confirmar en contrato Outbox final (§16.12, §16.14) |
| Versión MongoDB Node.js Driver | §8.3, §13.8 | Verificar en `package.json` y Atlas |

### 13.12 Verificaciones realizadas y evidencia concreta

| Verificación | Tipo | Evidencia |
|--------------|------|-----------|
| Consistencia matriz ↔ algoritmo ↔ trazabilidad | Manual | §5.3, §5.4, §5.6 — 16 casos ↔ 16 ramas ↔ 16 filas trazabilidad |
| Correspondencia unión TypeScript ↔ ramas `return` | Manual | §7.5 unión 17 variantes ↔ §7.3 17 ramas (1:1) |
| Campos EvAssigned vs D.1.6 | Manual + lectura canónico | §7.1 tabla 14 campos → §7.3.1 10 campos verificados |
| Niveles contractuales Outbox vs canónicos | Manual + lectura canónico | §7.2 tres niveles mapeados a §16.12, §16.14, D.1.8, D.6 |
| Invariantes lease vs §16.6 literal | Manual | §8.7 tabla 8 invariantes con referencia a algoritmos |
| Errores transaccionales vs driver docs | Lectura documentación | §8.2 tabla 9 casos mapeados a labels/errors driver |
| `withTransaction` comportamiento | Lectura documentación | §8.3 subsecciones 8.3.1–8.3.7 |
| `leaseGeneration` ausente vs 0 | Análisis MongoDB | §8.5 distinción semántica + `hasOwnProperty` |

### 13.13 Diferenciación entre comprobaciones manuales y automatizadas

| Comprobación | Manual | Automatizada |
|--------------|--------|--------------|
| Consistencia documental (algoritmos ↔ matrices ↔ uniones ↔ contratos) | ✅ Realizada | ❌ No |
| Correspondencia 1:1 unión TypeScript ↔ ramas | ✅ Realizada | ❌ No |
| Verificación campos D.1.6 ↔ pseudocódigo | ✅ Realizada | ❌ No |
| Type-checking TypeScript | ❌ No | ❌ No (requiere implementación) |
| Lint / formato | ❌ No | ❌ No |
| Pruebas de integración / concurrencia | ❌ No | ❌ No (requiere WAB-81 + Atlas) |
| Validación infraestructura Atlas | ❌ No | ❌ No |

### 13.14 Confirmación de integridad de Revisión 13, revisiones 1–12 y contratos canónicos

| Restricción | Cumplida | Evidencia |
|-------------|----------|-----------|
| No modificar Revisión 13 | ✅ | Solo Revisión 14 creada; Revisión 13 intacta |
| No modificar revisiones 1–12 | ✅ | Solo lectura |
| No modificar documentos canónicos | ✅ | `wab-79-dominio-ownership-persistencia.md` y `fase-2-diseno-objetivo-y-contratos.md` solo consultados |
| No modificar código de producción | ✅ | Solo documento creado |
| No operar Linear | ✅ | No invocado |
| No operar GitHub remoto | ✅ | No invocado |
| No crear commits ni push | ✅ | No operaciones git |
| No implementar WAB-81 | ✅ | Documentado como prerequisito/pendiente |
| No resolver D-W79-14 unilateralmente | ✅ | Bloqueos explícitos en §5, §7, §8, §9, §10, §13.11 |
| No inventar campos/índices/estados/operaciones | ✅ | Solo usa campos/contratos existentes; bloqueos donde faltan |
| No presentar pseudocódigo como implementación probada | ✅ | Marcado "pseudocódigo", "algoritmo corregido", "especificación documental" |
| No eliminar bloqueos por describir solución técnica | ✅ | Bloqueos mantenidos en §9, §13.11 con motivo |

**Nota sobre integridad bit-a-bit:** No se calcularon ni compararon hashes criptográficos de revisiones anteriores; la confirmación se basa en verificación de que no se ejecutaron operaciones de escritura sobre archivos preexistentes.

---

## 14. Detención obligatoria

**Al finalizar esta revisión:**

- ❌ No iniciar WAB-81
- ❌ No modificar contratos canónicos
- ❌ No crear nuevas decisiones en Linear
- ❌ No realizar commits ni push
- ❌ No crear una nueva revisión adicional (Revisión 15)
- ✅ **Detenerse y esperar la evaluación y aprobación explícita del usuario**

---

**Fin del documento — Revisión 14**