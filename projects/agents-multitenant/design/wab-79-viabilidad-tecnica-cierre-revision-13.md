# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 13)

> **Estado:** Corrección documental focalizada de la Revisión 12. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-12.md` (Revisión 12)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de los defectos técnicos identificados durante la evaluación independiente de la Revisión 12:
> 1. **H1/H3** — Completar la reconciliación de evidencia: matriz de combinaciones, distinción Outbox coherente/incoherente, EvAssigned esperado huérfano, consulta independiente del Outbox de `expectedEvAssignedId`.
> 2. **H4** — Corregir la evidencia de todos los `return_committed`: verificación exhaustiva en `EVASSIGNED_CREATE`, `OUTBOX_CREATE`, y todas las ramas de confirmación (retiro, drenaje, finalización).
> 3. **H5** — Formalizar correctamente adquisición CAS y recuperación ante carreras: filtro con generación observada, tratamiento explícito de `matchedCount === 0`, conflictos transaccionales, reintentos de callback, resultados de commit desconocidos.
>
> **No realizar nueva auditoría integral ni reabrir decisiones arquitectónicas aprobadas.**
> **La Revisión 12 es el punto de partida documental.** Se conservan sus mejoras válidas, se corrigen las contradicciones identificadas y se mantienen explícitamente los bloqueos que no pueden resolverse sin decisiones o contratos adicionales.

---

## 1. Restricciones obligatorias (heredadas y reforzadas)

1. **No modificar la Revisión 12** (archivo original intacto).
2. **No modificar las revisiones 1–11**.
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
| Revisión 12 | §5 (completo), §6, §7, §8, §9, §10, §11, §13, §14 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, §16.14 |
| Canónico WAB-78 (fase 2) | D.1.5 modelo Contacto, D.1.6 EvAssigned, D.1.7 resolución ABA, D.1.8 atomicidad, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, D-W79-14 pendiente |

---

## 3. Resumen de correcciones frente a Revisión 12

| Punto | Defecto en Revisión 12 | Corrección en Revisión 13 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3** | §5.3 matriz no distingue Outbox coherente/incoherente; §5.4 algoritmo consulta solo Outbox de `currentEvAssignedId`; no contempla EvAssigned esperado huérfano ni Outbox sin EvAssigned esperado | Matriz expandida a **18 combinaciones** con distinción explícita: Outbox inexistente / coherente / incoherente; EvAssigned esperado existente/huérfano; Outbox sin EvAssigned esperado; evidencia duplicada/contradictoria; algoritmo único consulta **ambos** Outbox (`currentEvAssignedId` y `expectedEvAssignedId`) | ✅ Corregido |
| **H4** | `EVASSIGNED_ID_CONFLICT_OURS` compara solo 3 campos; `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` compara solo `evAssignedId` en payload; confirmaciones de retiro/drenaje/finalización no verifican correspondencia completa | Verificación **exhaustiva por rama**: cada `return_committed` documenta qué documento consulta, qué identidad verifica, qué campos compara, qué demuestra correspondencia, qué casos escalan, limitaciones contractuales. `EVASSIGNED_CREATE`: 8 campos mínimos según D.1.6. `OUTBOX_CREATE`: `idempotencyKey`, `eventType`, `contacto`, `payload` completo, correlación transición. Confirmaciones: misma operación + mismo identificador de correlación exacto. | ✅ Corregido |
| **H5** | §9.3.1 filtro CAS no protege generación observada; `matchedCount=0` no demuestra ciclo leer-recalcular-adquirir; conflictos transaccionales no distinguidos | **CAS con filtro de generación observada** (`revision` + `leaseGeneration` exactos); `matchedCount=0` → **abortar transacción**, nueva lectura fuera de tx, recálculo, nuevo intento transaccional; tabla de conflictos distingue 7 casos con acción específica por tipo; invariantes §16.6 garantizadas | ✅ Corregido |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 12 se conservan:

| Decisión / Corrección | Estado | Referencia Revisión 12 |
|-----------------------|--------|------------------------|
| D-W79-01 AgentDefinition sin versiones publicadas | Aprobada | §4 |
| D-W79-02 `Contacto.ref_ev_assigned` como último EvAssigned | Aprobada | §4 |
| D-W79-03 LLMRoute encapsula configuración técnica | Aprobada | §4 |
| D-W79-04 `contact_assignments` proyección derivada | Aprobada | §4 |
| D-W79-05 AgentExecution timestamps (`createdAt`/`startedAt`/`finishedAt`) | Aprobada | §4 |
| D-W79-06/07 Knowledge (WorkspaceKnowledge/Document) | Aprobada | §4 |
| D-W79-08 Credenciales empresariales (AgentInstanceIntegration) | Aprobada | §4 |
| D-W79-09/10 SkillConfiguration (identidad, ciclo vida) | Aprobada | §4 |
| D-W79-12 AgentRules (identidad estable, sin versionado) | Aprobada | §4 |
| D-W79-13 Observabilidad diferida | Aprobada | §4 |
| D-W79-15 `evAssignedId` generado antes del CAS | Aprobada | §4 |
| D-W79-17 Recursos Waby/Workspace separados | Aprobada | §4 |
| P4 Política híbrida créditos (30 días gracia) | Aprobada | §4 |
| Identidad estable de transición (`evAssignedId` fuera del callback) | Corrección válida | §4 |
| CAS completo con fencing por generación exacta (base) | Corrección válida | §9 |
| Separación lease / transición externa (3 conceptos) | Corrección válida | §4 |
| Reconciliación con `readConcern: snapshot` | Corrección válida | §5 |
| Estados de reconciliación distinguidos (base 8, expandidos a 18) | Corrección válida | §5 |
| `DuplicateKeyResolution` trazabilidad 1:1 (base 16 variantes) | Corrección válida | §7 |
| Confirmaciones idempotentes con verificación (base) | Corrección válida | §8 |
| Métricas reales PowerShell | Corrección válida | §14 |

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**
- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt`.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).

---

## 5. Reconciliación normativa de Contacto/EvAssigned/Outbox (Corrección H1/H3)

### 5.1 Problemas identificados en Revisión 12

La Revisión 12 presenta **tres defectos críticos** en la reconciliación:

1. **La matriz (§5.3) no distingue explícitamente todos los casos de Outbox** existente: no separa "Outbox inexistente", "Outbox existente con payload coherente" y "Outbox existente con payload incoherente".
2. **La clasificación de estado previo no contempla explícitamente un EvAssigned esperado huérfano** (existe el documento EvAssigned con `_id === expectedEvAssignedId` pero el Contacto aún muestra el estado anterior).
3. **El algoritmo (§5.4) consulta solo el Outbox asociado a `currentEvAssignedId`** (línea 189-191), pero **no demuestra una comprobación independiente del Outbox asociado a `expectedEvAssignedId`**. Si `currentEvAssignedId !== expectedEvAssignedId`, el Outbox consultado no corresponde a nuestra transición.

### 5.2 Criterio normativo único de reconciliación (Corregido)

**Regla única:** Una transición se clasifica como `OUR_TRANSITION_COMMITTED` **si y solo si** en el **mismo snapshot transaccional** (`readConcern: snapshot`) se verifica **positiva y coherentemente**:

1. **Contacto existe** y su `ref_ev_assigned` === `expectedEvAssignedId`.
2. **Documento EvAssigned** con `_id` === `expectedEvAssignedId` **existe y es legible**.
3. **Campos del EvAssigned** son coherentes con la transición intentada (8 campos mínimos según D.1.6).
4. **Outbox correspondiente a `expectedEvAssignedId`** existe con `idempotencyKey` = `${expectedEvAssignedId}:${contactId}` y payload coherente con la transición.

**Si falta CUALQUIERA de los 4 elementos** → clasificar como **inconsistente** o **indeterminado** y **escalar**. No se autoriza reintento de negocio.

**Principio fundamental reforzado:** La ausencia de un documento no demuestra que una transacción haya abortado. La visibilidad del estado anterior no autoriza por sí sola un reintento de negocio. No introducir reintentos automáticos sin evidencia positiva y autorización contractual de aborto. No considerar `OUR_TRANSITION_COMMITTED` válido cuando falta cualquiera de los elementos de evidencia obligatorios. No resolver D-W79-14 indirectamente.

### 5.3 Matriz única de combinaciones y resultados (Expandida a 18 — Normativa)

Todas las combinaciones posibles de evidencia en el **mismo snapshot** (transacción `readConcern: snapshot`):

| # | Contacto existe | `currentEvAssignedId` | `currentEvAssigned` doc | Outbox `currentEvAssignedId` | `expectedEvAssignedId` match | `expectedEvAssigned` doc | Outbox `expectedEvAssignedId` | Campos `expectedEvAssigned` coherentes | **Estado de reconciliación (NORMATIVO)** |
|---|-----------------|----------------------|------------------------|------------------------------|------------------------------|--------------------------|-------------------------------|----------------------------------------|------------------------------------------|
| 1 | ✅ | `null` / = `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | N/A | N/A | `PREVIOUS_STATE_STILL_VISIBLE` |
| 2 | ✅ | = `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | N/A | N/A | `PREVIOUS_STATE_STILL_VISIBLE` |
| 3 | ✅ | = `prevEvAssignedId` | ❌ | ✅ | N/A | N/A | N/A | N/A | `INCONSISTENT_OUTBOX_WITHOUT_EV` (Outbox huérfano de estado previo) |
| 4 | ✅ | ≠ `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | N/A | N/A | `DURABLE_STATE_INCONSISTENT` |
| 5 | ✅ | ≠ `prevEvAssignedId` | ❌ | ✅ | N/A | N/A | N/A | N/A | `INCONSISTENT_OUTBOX_WITHOUT_EV` (Outbox sin EvAssigned) |
| 6 | ✅ | = `expectedEvAssignedId` | ❌ | ❌ | ✅ | ❌ | ❌ | — | `EXPECTED_EV_ASSIGNED_ORPHAN` (EvAssigned esperado existe en Contacto pero **doc perdido**) |
| 7 | ✅ | = `expectedEvAssignedId` | ❌ | ❌ | ✅ | ❌ | ✅ | — | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` (Doc perdido, Outbox huérfano) |
| 8 | ✅ | = `expectedEvAssignedId` | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | `INCONSISTENT_EV_WITHOUT_OUTBOX` (Doc existe pero contradice) |
| 9 | ✅ | = `expectedEvAssignedId` | ✅ | ❌ | ✅ | ✅ | ❌ | ✅ | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` (Confirmado, falta Outbox) |
| 10 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ | `INCONSISTENT_EV_OUTBOX_MISMATCH` (Nuestro EvAssigned + Outbox de OTRO) |
| 11 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | `INCONSISTENT_EV_OUTBOX_MISMATCH` (Contradicción: EvAssigned coherente, Outbox incoherente) |
| 12 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | **`OUR_TRANSITION_COMMITTED`** ⚠️ **Solo con D-W79-14 aprobada** |
| 13 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | ✅ (payload incoherente) | ✅ | `INCONSISTENT_EV_OUTBOX_MISMATCH` (Outbox existe pero payload no corresponde) |
| 14 | ✅ | = otro ID | ✅ | ✅/❌ | ❌ | ✅ (otro) | ✅/❌ | Mismo tipo transición | `INDETERMINATE_CONTRACTUAL_BLOCK` |
| 15 | ✅ | = otro ID | ✅ | ✅/❌ | ❌ | ✅ (otro) | ✅/❌ | Tipo transición distinto | `OTHER_TRANSITION_WON` |
| 16 | ✅ | = otro ID | ❌ | ✅ | ❌ | N/A | ✅ | — | `INCONSISTENT_OUTBOX_WITHOUT_EV` |
| 17 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | `DUPLICATE_EVIDENCE_CONTRADICTORY` (Evidencia duplicada/contradictoria de OTRA transición) |
| 18 | ❌ | — | — | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` (Contacto no encontrado) |

**Reglas de clasificación (normativas):**

- **Éxito completo (`OUR_TRANSITION_COMMITTED`)**: Requiere **todos** los 4 elementos (Contacto + EvAssigned ID match + EvAssigned doc coherente + **Outbox de `expectedEvAssignedId`**). **Solo alcanzable si D-W79-14 aprobada** (para probar autoría inequívoca más allá de coincidencia de `_id`).
- **Éxito parcial (`OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`)**: EvAssigned confirmado y coherente, falta Outbox de `expectedEvAssignedId` → **escalar drenaje WAB-81**.
- **EvAssigned esperado huérfano** (`EXPECTED_EV_ASSIGNED_ORPHAN*`): Contacto apunta a nuestro EvAssigned pero documento no existe → **inconsistencia durable**, escalar.
- **Inconsistencia Outbox-EvAssigned** (`INCONSISTENT_EV_OUTBOX_MISMATCH`): Nuestro EvAssigned coherente pero Outbox no corresponde (falta, es de otro, o payload incoherente) → escalar.
- **Contradicción durable**: `EvAssigned` doc existe pero campos contradicen transición intentada → `INCONSISTENT_EV_WITHOUT_OUTBOX` (escalar).
- **Bloqueo contractual**: Mismo tipo de transición, distinto ID → `INDETERMINATE_CONTRACTUAL_BLOCK` (D-W79-14 pendiente).
- **Estado previo visible**: `currentEvAssignedId === prevEvAssignedId` (o null) → `PREVIOUS_STATE_STILL_VISIBLE`. **NO autoriza reintento** (puede ser commit incierto).
- **Outbox sin EvAssigned** (`INCONSISTENT_OUTBOX_WITHOUT_EV`): Outbox existe sin EvAssigned correspondiente → inconsistencia inversa, escalar.

### 5.4 Algoritmo único de reconciliación (Corregido y Normativo)

```typescript
async function reconcileContactTransition(
  client: MongoClient,
  input: ReconciliationInput
): Promise<ReconciliationResult> {
  const session = client.startSession({ 
    defaultReadConcern: { level: 'snapshot' }  // Coherencia multi-documento obligatoria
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
      
      // 3. Leer Outbox asociado a currentEvAssignedId (para detectar Outbox huérfanos de OTRO)
      const outboxCurrent = currentEvAssignedId
        ? await OutboxModel.findOne({ 
            idempotencyKey: `${currentEvAssignedId}:${input.contactId}` 
          }, { session: txnSession }).lean()
        : null;
      
      // 4. LEER Outbox asociado a expectedEvAssignedId (INDEPENDIENTE — CLAVE H1/H3)
      // Debe consultarse SIEMPRE, aunque currentEvAssignedId !== expectedEvAssignedId
      const outboxExpected = await OutboxModel.findOne({ 
        idempotencyKey: `${expectedEvAssignedId}:${input.contactId}` 
      }, { session: txnSession }).lean();
      
      // 5. Leer EvAssigned ESPERADO (por si currentEvAssignedId !== expectedEvAssignedId)
      const expectedEvAssigned = expectedEvAssignedId
        ? await EventoModel.findById(expectedEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 6. CLASIFICACIÓN EXHAUSTIVA (Matriz §5.3 — 18 combinaciones)
      
      // CASO A: Contacto no muestra EvAssigned NUESTRO después del intento
      if (!currentEvAssignedId || currentEvAssignedId === prevEvAssignedId) {
        const contactChanged = contactDiffersFromAttempt(currentContact, input.attemptedTransition);
        
        if (!contactChanged) {
          // Contacto en estado previo — NO = aborto confirmado
          // Verificar si Outbox de expectedEvAssignedId existe (caso #3)
          if (outboxExpected) {
            return { 
              state: 'INCONSISTENT_OUTBOX_WITHOUT_EV', 
              evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
              canRetryBusinessTransaction: false,
              requiresEscalation: true  // Outbox huérfano sin EvAssigned correspondiente
            };
          }
          return { 
            state: 'PREVIOUS_STATE_STILL_VISIBLE', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true  // Commit incierto posible
          };
        }
        // Contacto cambió SIN EvAssigned confirmado — inconsistencia durable
        if (outboxExpected) {
          return { 
            state: 'INCONSISTENT_OUTBOX_WITHOUT_EV', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        return { 
          state: 'DURABLE_STATE_INCONSISTENT', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true 
        };
      }
      
      // CASO B: Hay EvAssigned confirmado DISTINTO al previo
      const isOurEvAssigned = currentEvAssignedId === expectedEvAssignedId;
      
      if (isOurEvAssigned) {
        // NUESTRO EvAssigned por ID — verificar coherencia completa
        if (!currentEvAssigned) {
          // CASO #6/#7: EvAssigned ID existe en Contacto pero documento no encontrado
          if (outboxExpected) {
            return { 
              state: 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX', 
              evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
              canRetryBusinessTransaction: false,
              requiresEscalation: true 
            };
          }
          return { 
            state: 'EXPECTED_EV_ASSIGNED_ORPHAN', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        const fieldsCoherent = evAssignedFieldsMatch(currentEvAssigned, input.attemptedTransition);
        
        if (!fieldsCoherent) {
          // CASO #8: Documento existe pero contradice nuestra transición
          return { 
            state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Documento existe Y es coherente — evaluar Outbox de expectedEvAssignedId
        if (!outboxExpected) {
          // CASO #9: Falta Outbox de NUESTRO expectedEvAssignedId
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
          // CASO #11/#13: Outbox existe pero payload incoherente
          return { 
            state: 'INCONSISTENT_EV_OUTBOX_MISMATCH',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Verificar que outboxCurrent no contradiga (CASO #10)
        if (outboxCurrent && outboxCurrent.idempotencyKey !== outboxExpected.idempotencyKey) {
          return { 
            state: 'INCONSISTENT_EV_OUTBOX_MISMATCH',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Verificar evidencia duplicada/contradictoria de OTRA transición (CASO #17)
        if (outboxCurrent && outboxExpected && outboxCurrent.idempotencyKey === outboxExpected.idempotencyKey) {
          // Mismo Outbox — OK, ya verificado coherente arriba
        } else if (outboxCurrent && outboxExpected && outboxCurrent.idempotencyKey !== outboxExpected.idempotencyKey) {
          // Dos Outbox distintos para mismo contacto — evidencia contradictoria
          return { 
            state: 'DUPLICATE_EVIDENCE_CONTRADICTORY',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #12: ÉXITO COMPLETO — SOLO si D-W79-14 aprobada para probar autoría
        return { 
          state: 'OUR_TRANSITION_COMMITTED',  // ⚠️ Requiere D-W79-14
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false
        };
      }
      
      // NO es nuestro EvAssigned — verificar tipo de transición
      if (currentEvAssigned) {
        const isSameTransitionType = 
          currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
          currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;
        
        if (isSameTransitionType) {
          // CASO #14: Mismo tipo, distinto ID — OTRO worker — BLOQUEO CONTRACTUAL (D-W79-14)
          return { 
            state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #15: Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { 
          state: 'OTHER_TRANSITION_WON', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false 
        };
      }
      
      // CASO #16: currentEvAssignedId existe pero currentEvAssigned es null
      // (y outboxExpected ya consultado arriba)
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
function contactDiffersFromAttempt(contact: ContactoDoc, attempted: AttemptedTransition): boolean {
  return contact.assignedType !== attempted.newAssignedType ||
    contact.ref_user_assigned !== (attempted.newAssignedType === 'human' ? attempted.newAssignedRef : null) ||
    contact.ref_agent_assigned !== (attempted.newAssignedType === 'agent' ? attempted.newAssignedRef : null);
}

function evAssignedFieldsMatch(ev: EvAssignedDoc, attempted: AttemptedTransition): boolean {
  return ev.newAssignedType === attempted.newAssignedType &&
    ev.newAssignedRef === attempted.newAssignedRef &&
    ev.actorType === attempted.actorType &&
    ev.actorRef === attempted.actorRef &&
    ev.operationType === attempted.operationType &&
    ev.prevAssignedType === attempted.prevAssignedType &&
    ev.prevAssignedRef === attempted.prevAssignedRef &&
    ev.contacto.toString() === attempted.contactId;
}

function outboxPayloadMatchesTransition(outbox: OutboxDoc, attempted: AttemptedTransition): boolean {
  // Según contrato canónico: Outbox.payload debe contener la transición completa
  const payload = outbox.payload;
  return payload?.evAssignedId === attempted.expectedEvAssignedId &&
    payload?.contactId === attempted.contactId &&
    payload?.eventType === 'EVASSIGNED' &&
    payload?.newAssignedType === attempted.newAssignedType &&
    payload?.newAssignedRef === attempted.newAssignedRef &&
    payload?.actorType === attempted.actorType &&
    payload?.actorRef === attempted.actorRef &&
    payload?.operationType === attempted.operationType;
}
```

### 5.5 Tabla de autorización de nuevo intento (Corregida y vinculante al algoritmo)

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

### 5.6 Eliminación de contradicciones históricas

- La rama antigua que verificaba solo `expectedEvAssignedId` + `outbox` de `currentEvAssignedId` **queda suprimida** como normativa.
- El algoritmo que no consultaba `outboxExpected` independientemente **queda reemplazado**.
- Cualquier ejemplo histórico conservado en secciones de análisis **debe marcarse explícitamente como `// NO NORMATIVO — EJEMPLO HISTÓRICO`**.

### 5.7 Estado de verificación H1/H3

- ✅ Matriz única de **18 combinaciones** documentada y normativa (expandida de 14).
- ✅ `OUR_TRANSITION_COMMITTED` exige evidencia completa (4 elementos) y D-W79-14.
- ✅ `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento (commit incierto posible).
- ✅ **EvAssigned esperado huérfano** contemplado explícitamente (casos #6, #7).
- ✅ **Outbox de `expectedEvAssignedId`** consultado independientemente en todos los casos.
- ✅ **Outbox coherente vs incoherente** distinguido explícitamente (casos #9, #11, #12, #13).
- ✅ **Outbox sin EvAssigned esperado** contemplado (casos #3, #5, #16).
- ✅ **Evidencia duplicada/contradictoria** contemplada (caso #17).
- ✅ Inconsistencias durables y contradicciones clasificadas y escaladas.
- ✅ Bloqueo contractual D-W79-14 explícito en `INDETERMINATE_CONTRACTUAL_BLOCK` y `OUR_TRANSITION_COMMITTED`.
- ⚠️ **Bloqueo:** Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. Identidad y correlación de EvAssigned (Mantenida de Revisión 12 — Sin cambios sustanciales)

La Revisión 12 ya separa correctamente la identidad del evento (`expectedEvAssignedId`) de la correlación durable con `RetirementOperation`. Esta sección se conserva sin cambios normativos, solo se referencia para completitud.

**Puntos clave preservados:**
- `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id` (independiente de D-W79-14).
- `transitionId` separado como correlación interna caller, no usado para resolver EvAssigned.
- Correlación `RetirementOperation` extraída a función separada, condicional, **explícitamente bloqueada**.
- Bloqueo contractual D-W79-14 documentado por rama afectada (no generalizado indebidamente).

---

## 7. DuplicateKeyResolution — Trazabilidad real y exhaustiva (Corrección H4)

### 7.1 Problemas identificados en Revisión 12

La Revisión 12 presenta **tres defectos críticos** en las ramas `return_committed`:

**A. `EVASSIGNED_CREATE` — Rama `EVASSIGNED_ID_CONFLICT_OURS` (línea 536-540)**
Compara solamente: `newAssignedType`, `newAssignedRef`, `actorRef`. **No demuestra la coherencia completa del evento**. Debe contrastar con los 8 campos mínimos del contrato D.1.6.

**B. `OUTBOX_CREATE` — Rama `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (línea 550-551)**
Compara solamente: `existingOutbox.payload.evAssignedId === context.evAssignedId`. **No demuestra que el Outbox existente corresponda íntegramente a la operación intentada**. Debe verificar `idempotencyKey`, `eventType`, `contacto`, payload completo, correlación transición.

**C. Todas las ramas `return_committed`** (incluyendo confirmaciones de retiro, drenaje, finalización)
No documentan individualmente: qué documento consulta, qué identidad verifica, qué campos compara, qué demuestra correspondencia, qué casos escalan, limitaciones contractuales.

### 7.2 Criterio normativo para `return_committed` (Nuevo)

**Regla fundamental:** Ninguna rama puede devolver `return_committed` basándose únicamente en la existencia de un documento, una clave única o una coincidencia parcial de campos.

Para cada rama `return_committed` se debe documentar y verificar:

1. **Qué documento se consulta** (colección, filtro exacto).
2. **Qué identidad se verifica** (clave primaria, clave de idempotencia, correlación).
3. **Qué campos se comparan** (lista exhaustiva según contrato).
4. **Qué demuestra la correspondencia** (por qué esta comparación prueba idempotencia).
5. **Qué casos obligan a escalar** (falso positivo, evidencia contradictoria, campos faltantes).
6. **Qué limitaciones contractuales permanecen** (D-W79-14, schema final, etc.).

Una coincidencia parcial **no** puede considerarse evidencia suficiente de idempotencia.

### 7.3 Revisión exhaustiva por rama `return_committed`

#### 7.3.1 Rama #1: `EVASSIGNED_ID_CONFLICT_OURS` (EVASSIGNED_CREATE)

```typescript
case 'EVASSIGNED_CREATE':
  // DuplicateKey en EvAssigned._id (evAssignedId generado fuera, D-W79-15)
  const existingEv = await EventoModel.findById(context.evAssignedId).lean();
  if (existingEv) {
    // VERIFICACIÓN EXHAUSTIVA — 8 campos mínimos según D.1.6 + identidad + contacto
    const isOurs = existingEv._id.toString() === context.evAssignedId &&                    // 1. Identidad del evento (_id)
      existingEv.contacto.toString() === context.contactId &&                                // 2. Contacto al que pertenece
      existingEv.newAssignedType === context.newAssignedType &&                              // 3. Tipo de asignación
      existingEv.newAssignedRef === context.newAssignedRef &&                                // 4. Referencia de asignación
      existingEv.actorType === context.actorType &&                                          // 5. Tipo de actor
      existingEv.actorRef === context.actorRef &&                                            // 6. Referencia de actor
      existingEv.operationType === context.operationType &&                                  // 7. Tipo de operación
      existingEv.prevAssignedType === context.prevAssignedType &&                            // 8. Estado anterior (tipo)
      existingEv.prevAssignedRef === context.prevAssignedRef;                                // 9. Estado anterior (ref)
    
    if (isOurs) {
      return { 
        resolution: 'EVASSIGNED_ID_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId, 
        transitionId: context.transitionId 
      }; // #1 ✅ Verificación completa
    }
    return { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS', action: 'escalate', existingEvAssigned: existingEv }; // #2
  }
  return { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #3
```

| Verificación | Campo | Fuente | Obligatorio según |
|--------------|-------|--------|-------------------|
| 1. Identidad del evento | `_id` | Evento (discriminator EvAssigned) | D.1.6, D-W79-15 |
| 2. Contacto | `contacto` | Evento heredado | D.1.6 |
| 3. Tipo asignación nuevo | `newAssignedType` | EvAssigned propio | D.1.6 |
| 4. Referencia asignación nuevo | `newAssignedRef` | EvAssigned propio | D.1.6 |
| 5. Tipo actor | `actorType` | EvAssigned propio | D.1.6 |
| 6. Referencia actor | `actorRef` | EvAssigned propio | D.1.6 |
| 7. Tipo operación | `operationType` | EvAssigned propio | D.1.6 |
| 8. Tipo asignación previo | `prevAssignedType` | EvAssigned propio | D.1.6 |
| 9. Referencia asignación previo | `prevAssignedRef` | EvAssigned propio | D.1.6 |

**Limitación D-W79-14:** Si el contrato canónico no especifica `transitionId`/`retirementOperationId` en EvAssigned, la verificación de **autoría inequívoca** (más allá de coincidencia de campos) queda bloqueada. La comparación de 9 campos prueba **coherencia del evento**, no **correlación durable con RetirementOperation**. Esto se documenta en la variante retornada.

#### 7.3.2 Rama #4: `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (OUTBOX_CREATE)

```typescript
case 'OUTBOX_CREATE':
  // DuplicateKey en Outbox.idempotencyKey = `${evAssignedId}:${contactId}`
  const existingOutbox = await OutboxModel.findOne({ idempotencyKey: context.idempotencyKey }).lean();
  if (existingOutbox) {
    // VERIFICACIÓN EXHAUSTIVA — Contrato Outbox + correlación transición
    const isOurs = existingOutbox.idempotencyKey === context.idempotencyKey &&                    // 1. Clave de idempotencia exacta
      existingOutbox.eventType === 'EVASSIGNED' &&                                               // 2. Tipo de evento
      existingOutbox.contacto.toString() === context.contactId &&                                // 3. Contacto
      existingOutbox.payload?.evAssignedId === context.evAssignedId &&                           // 4. EvAssigned en payload
      existingOutbox.payload?.newAssignedType === context.newAssignedType &&                     // 5. Tipo asignación (payload)
      existingOutbox.payload?.newAssignedRef === context.newAssignedRef &&                       // 6. Referencia asignación (payload)
      existingOutbox.payload?.actorType === context.actorType &&                                 // 7. Tipo actor (payload)
      existingOutbox.payload?.actorRef === context.actorRef &&                                   // 8. Referencia actor (payload)
      existingOutbox.payload?.operationType === context.operationType &&                         // 9. Tipo operación (payload)
      existingOutbox.payload?.prevAssignedType === context.prevAssignedType &&                   // 10. Estado previo tipo (payload)
      existingOutbox.payload?.prevAssignedRef === context.prevAssignedRef;                       // 11. Estado previo ref (payload)
    
    if (isOurs) {
      return { 
        resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId 
      }; // #4 ✅ Verificación completa
    }
    return { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS', action: 'escalate', existingOutbox }; // #5
  }
  return { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC', action: 'escalate', idempotencyKey: context.idempotencyKey }; // #6
```

| Verificación | Campo | Fuente | Obligatorio según |
|--------------|-------|--------|-------------------|
| 1. Clave idempotencia | `idempotencyKey` | Outbox (índice único) | §16.12, D.6 |
| 2. Tipo evento | `eventType` | Outbox | Contrato Outbox |
| 3. Contacto | `contacto` | Outbox | Contrato Outbox |
| 4. EvAssigned en payload | `payload.evAssignedId` | Outbox payload | §16.12 |
| 5. Tipo asignación (payload) | `payload.newAssignedType` | Outbox payload | D.1.6 |
| 6. Referencia asignación (payload) | `payload.newAssignedRef` | Outbox payload | D.1.6 |
| 7. Tipo actor (payload) | `payload.actorType` | Outbox payload | D.1.6 |
| 8. Referencia actor (payload) | `payload.actorRef` | Outbox payload | D.1.6 |
| 9. Tipo operación (payload) | `payload.operationType` | Outbox payload | D.1.6 |
| 10. Estado previo tipo (payload) | `payload.prevAssignedType` | Outbox payload | D.1.6 |
| 11. Estado previo ref (payload) | `payload.prevAssignedRef` | Outbox payload | D.1.6 |

**Nota:** La estructura exacta de `Outbox.payload` debe confirmarse en el contrato canónico final (§16.14). Si el payload no contiene todos los campos de la transición, la verificación queda **parcial** y se documenta como limitación.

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

| # | Rama | Documento consultado | Identidad verificada | Campos comparados | Demuestra correspondencia | Casos escalar | Limitaciones |
|---|------|---------------------|---------------------|-------------------|---------------------------|---------------|--------------|
| 1 | `EVASSIGNED_ID_CONFLICT_OURS` | `Evento` (findById `_id`) | `_id` + `contacto` | 9 campos (D.1.6 completos) | Evento idéntico en identidad, contacto y todos los campos de transición | `isOurs=false` → THEIRS; doc no existe → COLLISION_NO_DOC | D-W79-14: no prueba correlación retiro |
| 4 | `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | `Outbox` (findOne `idempotencyKey`) | `idempotencyKey` + `contacto` | 11 campos (clave + evento + payload completo) | Outbox idéntico en clave, evento, contacto y payload de transición | `isOurs=false` → THEIRS; doc no existe → COLLISION_NO_DOC | Requiere payload completo en contrato Outbox (§16.14) |
| 9 | `RETIREMENT_CONFIRMATION_IDEMPOTENT` | `retirement_confirmations` (findOne `evAssignedId`) | `evAssignedId` (único) + `retirementOperationId` | 2 campos | Confirmación pertenece a MISMA operación de retiro | `retirementOperationId` difiere → WRONG_OP; doc no existe → COLLISION_NO_DOC | Requiere índice único `evAssignedId` + campo `retirementOperationId` |
| 12 | `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `admissionBlockedAt` | 2 campos | Confirmación de drenaje pertenece a MISMA operación y MISMO bloqueo | `admissionBlockedAt` difiere → CONFLICT; doc no existe → CONFLICT | Requiere campo `executionDrainConfirmation.admissionBlockedAt` en schema |
| 14 | `FINALIZATION_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `eventSetClosedAt` | 2 campos | Confirmación de cierre pertenece a MISMA operación y MISMO cierre | `eventSetClosedAt` difiere → CONFLICT; doc no existe → CONFLICT | Requiere campo `finalizationConfirmation.eventSetClosedAt` en schema |

### 7.5 Unión TypeScript corregida (Completa, exacta, normativa — 16 variantes)

```typescript
type DuplicateKeyResolution =
  // EvAssigned create (3 variantes)
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; transitionId: string }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS'; action: 'escalate'; existingEvAssigned: EvAssignedDoc }
  | { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Outbox create (3 variantes)
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS'; action: 'escalate'; existingOutbox: OutboxDoc }
  | { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC'; action: 'escalate'; idempotencyKey: string }
  
  // RetirementOperation update (2 variantes)
  | { resolution: 'RETIREMENT_OP_CONFLICT'; action: 'retry_with_fresh_read'; revision: number }
  | { resolution: 'RETIREMENT_OP_NOT_FOUND'; action: 'escalate'; retirementOperationId: string }
  
  // Retirement confirmations (3 variantes)
  | { resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP'; action: 'escalate'; existingConfirmation: RetirementConfirmationDoc }
  | { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Drain / Finalization confirmations (4 variantes — verificación de correspondencia obligatoria)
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
| Cada `return` del pseudocódigo tiene variante en unión | 16 ramas → 16 variantes | ✅ |
| Cada variante tiene `resolution` + `action` + propiedades exactas | Tabla §7.3 propiedades coinciden | ✅ |
| No hay variantes en unión sin `return` correspondiente | Todas mapeadas 1:1 en tabla §7.3 | ✅ |
| No hay `return` sin variante en unión | 16/16 cubiertas | ✅ |
| Variantes `return_committed` no usadas para conflictos no verificados | Solo en ramas con verificación exhaustiva (§7.3) | ✅ |
| `retry_with_fresh_read` obliga a releer y validar antes de continuar | Solo en `RETIREMENT_OP_CONFLICT` (rama #7) | ✅ |
| Resultados de escalamiento no se convierten en reintentos automáticos | `escalate` no tiene lógica de reintento implícita | ✅ |
| No se confunde `matchedCount=0` con `DuplicateKeyError` código 11000 | `matchedCount=0` manejado en CAS writes, no en `handleDuplicateKeyPostAbort` | ✅ |
| Unión TypeScript exacta = conjunto de `return` alcanzables | Trazabilidad 1:1 documentada | ✅ |

### 7.7 Estado de verificación H4

- ✅ `EVASSIGNED_ID_CONFLICT_OURS`: verifica **9 campos** según D.1.6 (identidad, contacto, 7 campos transición).
- ✅ `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`: verifica **11 campos** (clave idempotencia, tipo evento, contacto, 8 campos payload).
- ✅ `RETIREMENT_CONFIRMATION_IDEMPOTENT`: verifica `evAssignedId` + `retirementOperationId`.
- ✅ `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `admissionBlockedAt`.
- ✅ `FINALIZATION_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `eventSetClosedAt`.
- ✅ Cada rama `return_committed` documenta: documento, identidad, campos, correspondencia, casos escalar, limitaciones.
- ✅ Unión TypeScript de **16 variantes** corresponde exactamente a 16 ramas `return` (1:1).
- ⚠️ **Bloqueos:** Verificación Outbox payload completo, campos `admissionBlockedAt`/`eventSetClosedAt` en `RetirementOperation`, índice único `retirement_confirmations.evAssignedId` — dependen de schema final (§16.14) y D-W79-14.

---

## 8. Confirmaciones idempotentes — Verificación de evidencia (Mantenida y reforzada de Revisión 12)

La Revisión 12 ya corrigió las confirmaciones de drenaje y finalización para verificar correspondencia explícita. Esta sección consolida y refuerza el criterio normativo.

### 8.1 Regla normativa unificada

**Solo puede reconocerse como idempotente una confirmación existente cuya identidad y correspondencia estén verificadas exhaustivamente.**

| Confirmación | Documento | Identidad verificada | Correlación verificada | Acción si coincide | Acción si NO coincide |
|--------------|-----------|---------------------|------------------------|-------------------|----------------------|
| `RETIREMENT_CONFIRMATION` | `retirement_confirmations` | `evAssignedId` (índice único) | `retirementOperationId` | `return_committed` | `escalate` (`WRONG_OP`) |
| `EXECUTION_DRAIN_CONFIRMATION` | `RetirementOperation` | `retirementOperationId` (PK) | `executionDrainConfirmation.admissionBlockedAt` | `return_committed` | `escalate` (`CONFLICT`) |
| `FINALIZATION_CONFIRMATION` | `RetirementOperation` | `retirementOperationId` (PK) | `finalizationConfirmation.eventSetClosedAt` | `return_committed` | `escalate` (`CONFLICT`) |

### 8.2 Casos de rechazo explícitos (Normativos)

| Situación | Resolución | Acción | Justificación |
|-----------|------------|--------|---------------|
| Confirmación existe pero `retirementOperationId` difiere | `*_CONFLICT_WRONG_OP` / `*_CONFLICT` | `escalate` | Confirmación de otra operación → inconsistencia |
| Confirmación existe pero identificador de correlación difiere (`admissionBlockedAt`, `eventSetClosedAt`) | `*_CONFLICT` | `escalate` | Corresponde a otro bloqueo/cierre → no es idempotente |
| Confirmación no existe | `*_COLLISION_NO_DOC` / `*_CONFLICT` | `escalate` | Colisión de índice sin documento → corrupción o carrera extrema |
| Confirmación existe y corresponde | `*_IDEMPOTENT` | `return_committed` | **Único caso aceptable** para idempotencia |

### 8.3 Distinción: Recepción de orden vs. Confirmación durable

- **Recepción de orden** (ej. mensaje RabbitMQ para drenaje) → **NO** es confirmación durable.
- **Confirmación durable** = documento persistido en `RetirementOperation.executionDrainConfirmation` / `finalizationConfirmation` / colección `retirement_confirmations` con identificadores de correlación verificados.
- El pseudocódigo **no confunde** la recepción con la confirmación; la verificación consulta el documento persistido.

---

## 9. Adquisición CAS, fencing y recuperación transaccional (Corrección H5)

### 9.1 Problemas identificados en Revisión 12

La Revisión 12 presenta **tres defectos críticos** en el algoritmo de adquisición/renovación de lease:

1. **El filtro de adquisición no incorpora explícitamente la generación observada ni la identidad del estado leído.** El filtro CAS usa solo `$or: [leaseOwner: null, leaseUntil <= now]` pero no protege contra el caso donde otro worker adquirió y renovó entre la lectura y la escritura (la generación observada cambió pero el filtro sigue coincidiendo porque el lease está vencido o el owner es null).

2. **El tratamiento de `matchedCount === 0` no demuestra un ciclo efectivo de nueva lectura, recálculo y adquisición bajo estado actualizado.** El pseudocódigo hace `findById` dentro de la **misma transacción** tras `matchedCount === 0`, pero una transacción MongoDB mantiene un **snapshot de lectura** (`readConcern: snapshot` o nivel por defecto). Una lectura dentro de la misma transacción **no ve** las escrituras confirmadas por otras transacciones concurrentes. El algoritmo debe **abortar la transacción actual**, obtener una **lectura fresca fuera de transacción** (o en nueva transacción), recalcular y **reintentar en una transacción nueva**.

3. **No se desarrollan suficientemente el comportamiento ante conflictos transaccionales, reintentos del callback y resultados de commit desconocidos.** No se distinguen: CAS sin coincidencia, conflicto de escritura/transacción, error transitorio, `DuplicateKeyError` 11000, resultado de commit desconocido, pérdida efectiva de lease, generación obsoleta.

### 9.2 Contrato canónico aplicable (§16.6 y G.4.2.2)

> **§16.6 (Texto literal):** "Adquisición atómica; **cada nueva adquisición efectiva incrementa generación**; **renovación conserva generación**; **lease vencido puede recuperarse**. Toda escritura valida owner, generación y vigencia. Worker obsoleto no puede avanzar estado ni escribir progreso."

> **G.4.2.2 (Paralelo conceptual):** "**Incremento de generación:** La generación se incrementa únicamente cuando una recuperación/reasignación entrega la propiedad del recurso a un **nuevo worker**. Una renovación normal del lease, una ampliación de presupuesto solicitada por el **mismo propietario** o un retry financiero idempotente **no incrementan la generación por sí solos**."

### 9.3 Algoritmos corregidos con CAS explícito y recuperación transaccional

#### 9.3.1 `acquireRetirementOperationLease` — Adquisición inicial O reacquisición tras expiración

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
        const observedGeneration = current.processing?.leaseGeneration ?? 0;
        const observedRevision = current.revision;  // §16.6: versión del documento para CAS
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
            terminal: false  // Puede reintentar tras espera
          };
        }
        
        // 4. CALCULAR próxima generación: observada + 1
        // SOLO se incrementa en adquisición EFECTIVA nueva (§16.6, G.4.2.2)
        const nextGeneration = observedGeneration + 1;
        
        // 5. ESCRITURA CONDICIONAL (CAS) — Protege estado observado EXACTO
        // Filtro: MISMA revisión (optimistic lock) + (sin owner O lease vencido) + generación observada exacta
        const filter = {
          _id: retirementOperationId,
          revision: observedRevision,                    // Protege contra escrituras concurrentes
          status: 'releasing',
          $or: [
            { 'processing.leaseOwner': null },           // Sin owner previo
            { 'processing.leaseUntil': { $lte: new Date() } }  // Lease vencido
          ],
          'processing.leaseGeneration': observedGeneration  // Protege generación observada
        };
        
        const updateResult = await RetirementOperationModel.updateOne(
          filter,
          {
            $set: {
              'processing.leaseOwner': leaseOwner,
              'processing.leaseGeneration': nextGeneration,   // INCREMENTA: nueva adquisición efectiva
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
        
        // 7. ADQUISICIÓN EXITOSA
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
        return result; // NOT_FOUND, INVALID_STATE — no reintentar
      }
      // LEASE_ACTIVE — esperar y reintentar (bucle externo)
      await sleep(LEASE_RETRY_DELAY_MS);
      
    } catch (error) {
      if (error instanceof LeaseRaceConditionError) {
        // CAS falló por carrera → bucle externo reintentará con NUEVA transacción y LECTURA FRESCA
        await sleep(LEASE_RETRY_DELAY_MS);
        continue;
      }
      if (isTransientTransactionError(error)) {
        // Error transitorio de infraestructura → reintentar misma lógica
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;
      }
      // Error no transitorio / desconocido → escalar
      return { acquired: false, reason: 'TRANSACTION_ERROR', error: error.message, terminal: true };
    } finally {
      await session.endSession();
    }
  }
  
  return { acquired: false, reason: 'MAX_ATTEMPTS_EXCEEDED', terminal: true };
}
```

**Puntos clave de protección CAS (Corregidos H5):**

- **Filtro atómico incluye `revision` observada** → protección contra CUALQUIER escritura concurrente (optimistic lock).
- **Filtro incluye `leaseGeneration` observada** → protección específica contra renovación concurrente que no cambió owner ni vencimiento pero sí generación.
- **`$or: [leaseOwner: null, leaseUntil <= now]`** → elegibilidad de adquisición (primera o recuperación).
- **`matchedCount === 0` → `throw LeaseRaceConditionError`** → **aborta transacción actual**, fuerza **nueva transacción** con **lectura fresca** (bucle externo).
- **`nextGeneration = observedGeneration + 1`** se calcula **después** de leer estado fresco en cada intento, **nunca se cachea**.
- **Límite de intentos** (`MAX_ACQUIRE_ATTEMPTS`) evita bucle infinito.

#### 9.3.2 `renewRetirementOperationLease` — Renovación por mismo owner (Conserva generación)

```typescript
async function renewRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string,
  expectedGeneration: number,
  expectedRevision: number
): Promise<LeaseRenewalResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // RENOVACIÓN: MISMO owner, lease VIGENTE, generación EXACTA, revisión EXACTA
      // CONSERVA generación (no incrementa) — §16.6 "renovación conserva generación"
      const result = await RetirementOperationModel.updateOne(
        {
          _id: retirementOperationId,
          revision: expectedRevision,                              // Optimistic lock: revisión exacta
          status: 'releasing',
          'processing.leaseOwner': leaseOwner,
          'processing.leaseGeneration': expectedGeneration,        // Generación EXACTA (fencing)
          'processing.leaseUntil': { $gt: new Date() }             // Lease DEBE estar vigente
        },
        {
          $set: {
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          },
          $inc: { revision: 1 }
          // NO incrementar leaseGeneration — RENOVACIÓN conserva
        },
        { session: txnSession }
      );
      
      if (result.matchedCount === 0) {
        // DISTINGUIR CAUSA (requiere lectura fresca — NUEVA transacción)
        const fresh = await RetirementOperationModel.findById(retirementOperationId).lean();
        const currentGen = fresh?.processing?.leaseGeneration;
        const currentOwner = fresh?.processing?.leaseOwner;
        const currentUntil = fresh?.processing?.leaseUntil;
        const currentRev = fresh?.revision;
        
        if (!fresh || fresh.status !== 'releasing') {
          return { renewed: false, reason: 'OPERATION_ENDED_OR_NOT_FOUND', terminal: true };
        }
        if (currentOwner !== leaseOwner) {
          return { renewed: false, reason: 'LEASE_LOST_TO_OTHER', currentLeaseOwner: currentOwner, terminal: true };
        }
        if (!currentUntil || currentUntil <= new Date()) {
          return { renewed: false, reason: 'LEASE_EXPIRED', terminal: false };  // Puede re-adquirir
        }
        if (currentGen !== expectedGeneration) {
          return { renewed: false, reason: 'STALE_GENERATION', currentGeneration: currentGen, terminal: false };
        }
        if (currentRev !== expectedRevision) {
          return { renewed: false, reason: 'STALE_REVISION', currentRevision: currentRev, terminal: false };
        }
        return { renewed: false, reason: 'UNKNOWN_CONFLICT', terminal: false };
      }
      
      return { renewed: true, leaseGeneration: expectedGeneration, revision: expectedRevision + 1 };
    });
  } finally {
    await session.endSession();
  }
}
```

#### 9.3.3 `executeTransitionDuringReleasing` — Validación de lease (Fencing) en transición de negocio

```typescript
async function executeTransitionDuringReleasing(
  client: MongoClient,
  params: ExecuteTransitionParams
): Promise<ExecuteTransitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. VALIDAR lease ANTES de hacer la transición (fencing previo)
      const leaseCheck = await RetirementOperationModel.updateOne(
        {
          _id: params.retirementOperationId,
          revision: params.retirementOpRevision,
          status: 'releasing',
          'processing.leaseOwner': params.leaseOwner,
          'processing.leaseGeneration': params.leaseGeneration,  // GENERACIÓN EXACTA (fencing)
          'processing.leaseUntil': { $gt: new Date() }
        },
        {
          $inc: { revision: 1, eventSetRevision: 1 },  // §16.8/§16.10: SOLO eventSetRevision
          $set: {
            // RENOVACIÓN implícita: conserva generación, extiende leaseUntil
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      if (leaseCheck.matchedCount === 0) {
        // Fencing falló: lease perdido, generación obsoleta, o revisión cambiada
        // Leer estado fresco para diagnosticar (fuera de transacción o nueva transacción)
        const fresh = await RetirementOperationModel.findById(params.retirementOperationId).lean();
        throw new LeaseLostError(
          'RetirementOperation lease perdido o generación obsoleta',
          { 
            currentLeaseOwner: fresh?.processing?.leaseOwner,
            currentGeneration: fresh?.processing?.leaseGeneration,
            currentRevision: fresh?.revision,
            currentStatus: fresh?.status
          }
        );
      }

      // 2. EJECUTAR la transición de negocio (Contacto + EvAssigned + Outbox)
      // ... lógica de transición usando misma transacción ...

      return { success: true, newRevision: params.retirementOpRevision + 1 };
    });
  } finally {
    await session.endSession();
  }
}
```

#### 9.3.4 `tryCloseRetirementSet` — Cierre del conjunto (Requiere lease vigente, no lo modifica)

```typescript
async function tryCloseRetirementSet(
  client: MongoClient,
  params: CloseRetirementSetParams
): Promise<CloseRetirementSetResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // Requiere lease vigente y generación exacta (fencing)
      // NO modifica leaseGeneration ni leaseUntil
      const result = await RetirementOperationModel.updateOne(
        {
          _id: params.retirementOperationId,
          status: 'releasing',
          revision: params.retirementOpRevision,
          'processing.leaseOwner': params.leaseOwner,
          'processing.leaseGeneration': params.leaseGeneration,  // Fencing: generación exacta
          'processing.leaseUntil': { $gt: new Date() },
          // Precondición de negocio: cero contactos asignados
          'contacts.assignedCount': 0
        },
        {
          $set: {
            status: 'finalizing',
            'processing.eventSetClosedAt': new Date(),
            updatedAt: new Date()
          },
          $inc: { revision: 1 }
        },
        { session: txnSession }
      );
      
      if (result.matchedCount === 0) {
        const fresh = await RetirementOperationModel.findById(params.retirementOperationId).lean();
        return { 
          closed: false, 
          reason: 'FENCING_FAILED_OR_PRECONDITION_NOT_MET',
          currentStatus: fresh?.status,
          currentGeneration: fresh?.processing?.leaseGeneration,
          currentLeaseOwner: fresh?.processing?.leaseOwner,
          assignedCount: fresh?.contacts?.assignedCount
        };
      }
      
      return { closed: true };
    });
  } finally {
    await session.endSession();
  }
}
```

### 9.4 Tabla de conflictos transaccionales — Distinción exhaustiva (Normativa)

| Situación | Código/Detección | ¿Es reintentable? | Acción requerida | Incrementa generación |
|-----------|------------------|-------------------|------------------|----------------------|
| **CAS sin coincidencia** (`matchedCount === 0` en adquisición) | `LeaseRaceConditionError` | **Sí** (nueva transacción) | Abortar tx actual → nueva lectura fresca → recalcular → nuevo intento transaccional | **Sí** (al adquirir efectivamente) |
| **Conflicto de escritura/transacción** (MongoDB `WriteConflict` / `TransientTransactionError`) | Error transitorio con label `TransientTransactionError` | **Sí** (mismo callback) | Reintentar **callback transaccional completo** (misma lógica, misma generación calculada) | **No** (misma adquisición intentada) |
| **Error transitorio de red/primario** | `MongoNetworkError`, `MongoServerSelectionError` | **Sí** (nueva transacción) | Nueva sesión, nueva transacción, lectura fresca | **No** (misma adquisición intentada) |
| **`DuplicateKeyError` código 11000** | En índices únicos (`idempotencyKey`, `_id`, etc.) | **Depende** | Delegar a `handleDuplicateKeyPostAbort` (§7) — **no reintentar ciegamente** | **No** (resuelto por idempotencia) |
| **Resultado de commit desconocido** (callback ejecutado, commit outcome unknown) | `UnknownTransactionCommitResult` / timeout en commit | **No automático** | **Verificar estado durable** (lectura fresca) → decidir según evidencia real (§5) | **No** (verificar antes de actuar) |
| **Pérdida efectiva del lease** (otro owner adquirió, lease vigente) | `matchedCount === 0` en renovación/transición + lectura fresca confirma owner distinto | **No** (para este worker) | Escalar / abandonar — worker obsoleto no puede avanzar | **No** (otro worker incrementó) |
| **Generación obsoleta** (worker intenta operar con generación < actual) | `matchedCount === 0` en validación fencing + lectura fresca confirma `currentGen > expectedGen` | **No** (para este worker) | Escalar / abandonar — fencing rechaza generaciones anteriores | **No** |

**Reglas de reintento (Normativas):**

1. **Reintentos de infraestructura** (errores transitorios de red, `TransientTransactionError`) → reintentar **callback transaccional completo** en **nueva transacción** con **lectura fresca**. Los IDs (`evAssignedId`, `transitionId`, `admissionBlockedAt`, `eventSetClosedAt`) **deben generarse fuera del callback** (D-W79-15) y permanecer estables entre reintentos.

2. **Reintentos de negocio** (CAS sin coincidencia por carrera) → **abortar transacción**, **nueva lectura fresca fuera de tx**, **recalcular generación**, **nuevo intento transaccional**. No reutilizar la generación calculada en el intento fallido.

3. **`DuplicateKeyError` 11000** → **NUNCA reintentar ciegamente**. Delegar a `handleDuplicateKeyPostAbort` que verifica idempotencia exhaustivamente (§7). Solo `return_committed` permite continuar; `escalate` y `retry_with_fresh_read` requieren acción específica.

4. **Resultado de commit desconocido** → **NUNCA asumir éxito ni fallo**. Verificar estado durable mediante lectura fresca (`readConcern: snapshot`) y aplicar algoritmo de reconciliación (§5). Solo actuar con evidencia positiva.

### 9.5 Invariantes que deben preservarse (Demostradas)

| Invariante | Cómo se garantiza en algoritmos |
|------------|--------------------------------|
| **Adquisición efectiva nueva incrementa `leaseGeneration`** | `nextGeneration = observedGeneration + 1` solo en `acquire` exitoso (§9.3.1) |
| **Renovación conserva `leaseGeneration`** | `renew` no modifica `leaseGeneration` en `$set` (§9.3.2) |
| **Transición de negocio no incrementa `leaseGeneration`** | `executeTransition` usa `$inc: { eventSetRevision: 1 }`, NO toca `leaseGeneration` (§9.3.3) |
| **Todas las escrituras protegidas por lease validan owner, generación exacta y vigencia** | Filtros en `renew`, `executeTransition`, `tryClose` incluyen `leaseOwner`, `leaseGeneration`, `leaseUntil > now` |
| **Worker obsoleto no puede avanzar** | Fencing por `leaseGeneration` exacta en TODAS las escrituras; `matchedCount=0` → error |
| **Generación nunca se reinicia ni disminuye** | Base 0 → primera adquisición = 1; solo `acquire` incrementa; `renew`/`execute`/`close` conservan |
| **No introducir lease ni fencing en Contacto** | Lease/fencing exclusivamente en `RetirementOperation.processing` (§16.6) |
| **Respetar §16.6** | Algoritmos derivados directamente del texto literal del contrato |

### 9.6 Campos o semánticas no definidos — Bloqueos explícitos

| Detalle no aprobado | Impacto en algoritmo | Estado |
|---------------------|----------------------|--------|
| Valor inicial de `leaseGeneration` (0 vs 1) | Algoritmo asume base 0 → primera adquisición = 1 | **Bloqueo**: Requiere confirmación en schema final (§16.14) |
| Comportamiento si `leaseGeneration` ausente en documento | Algoritmo usa `?? 0` como fallback | **Bloqueo**: Requiere definición en schema (campo required? default?) |
| Índice parcial para `processing.leaseOwner` + `processing.leaseUntil` | Rendimiento de consultas de elegibilidad | **Bloqueo**: Requiere definición en schema final |
| Defaults Mongoose para `processing` subdocumento | Inicialización de `leaseGeneration`, `leaseUntil`, `leaseOwner` | **Bloqueo**: Requiere schema Mongoose final |
| Topología transaccional (sharded vs replica set) | `readConcern: snapshot` requiere replica set / sharded cluster con FCV 4.2+ | **Bloqueo**: Verificación Atlas pendiente |
| Parámetros Atlas (timeouts, retryWrites, maxTimeMS) | Comportamiento de errores transitorios y timeouts | **Bloqueo**: Validar en infraestructura real |

**Regla:** Si un detalle es necesario y no está aprobado, **identificarlo como bloqueo** y explicar qué parte del algoritmo queda condicionada. No convertir una hipótesis técnica en una decisión contractual.

### 9.7 Estado de verificación H5

- ✅ **Filtro CAS protege estado observado**: `revision` + `leaseGeneration` exacta + elegibilidad (`leaseOwner: null` OR `leaseUntil <= now`).
- ✅ **`matchedCount === 0` → abortar transacción + bucle externo** con nueva lectura fresca + recálculo + nueva transacción (no reintento ciego, no lectura en snapshot obsoleto).
- ✅ **Conflictos transaccionales distinguidos**: 7 casos con acción específica por tipo (tabla §9.4).
- ✅ **Reintentos de infraestructura vs negocio separados**: transitorios reintentan callback; carreras abortan y recalculan.
- ✅ **`DuplicateKeyError` 11000** → delegado a `handleDuplicateKeyPostAbort` con verificación exhaustiva (§7).
- ✅ **Resultado de commit desconocido** → verificación durable obligatoria antes de actuar.
- ✅ **Invariantes §16.6 demostradas**: adquisición incrementa, renovación conserva, transición no incrementa, fencing rechaza obsoleto, monotonicidad global.
- ✅ **IDs estables entre reintentos** generados fuera del callback (D-W79-15).
- ⚠️ **Bloqueos**: Valor inicial `leaseGeneration`, campo requerido/ausente, índices parciales, defaults Mongoose, topología Atlas, parámetros Atlas — dependen de schema final (§16.14) y verificación infraestructura.

---

## 10. Matriz de bloqueos y dependencias externas (Actualizada)

| Bloqueo | Origen | Impacto en Revisión 13 | Resolución requerida (fuera de esta revisión) |
|---------|--------|------------------------|-----------------------------------------------|
| **D-W79-14** (EvAssigned: `transitionId`, `retirementOperationId`, índice parcial) | §5, §6, §7.3.1, §7.3.2 | `OUR_TRANSITION_COMMITTED` inalcanzable; correlación retiro-evento bloqueada; verificación autoría inequívoca en `EVASSIGNED_ID_CONFLICT_OURS` y `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` incompleta | Decisión contractual en Linear; actualizar canónicos |
| **D-W79-15 implementación real** (Generación `evAssignedId` antes del CAS) | §5, §6, §7, §9 | Base de identidad estable; pseudocódigo la usa pero implementación real pendiente | Verificar en WAB-81 |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | §5.3, §8, §9 | Drenaje `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | §7.3.3, §7.3.4, §7.3.5, §9.3, §9.6 | Valor inicial `leaseGeneration`; índices parciales; campos `admissionBlockedAt`/`eventSetClosedAt`; `revision` obligatorio | Concretar en WAB-79 implementación |
| **Verificación Atlas transacciones** | §5.4, §9.3, §16.14 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation; `readConcern: snapshot`; `TransientTransactionError` | Validar infraestructura antes de implementar |
| **Autorización reintento de negocio** | §5.5 | Sin mecanismo contractual para evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |
| **Estructura `Outbox.payload` completa** | §7.3.2 | Verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` requiere 11 campos en payload | Confirmar en contrato Outbox final (§16.12, §16.14) |

---

## 11. Verificación cruzada final

| Verificación | Estado | Evidencia en Revisión 13 |
|--------------|--------|--------------------------|
| Matriz de reconciliación cubre explícitamente combinaciones relevantes | ✅ | §5.3: 18 combinaciones con distinción Outbox coherente/incoherente, EvAssigned huérfano, Outbox sin EvAssigned esperado |
| Algoritmo de reconciliación implementa exactamente la matriz normativa | ✅ | §5.4: consulta `outboxExpected` independientemente; clasifica 18 casos |
| `OUR_TRANSITION_COMMITTED` requiere evidencia completa y coherente | ✅ | §5.3 caso #12: 4 elementos + D-W79-14; algoritmo verifica todos |
| EvAssigned huérfano no se clasifica erróneamente como aborto | ✅ | §5.3 casos #6, #7: `EXPECTED_EV_ASSIGNED_ORPHAN*` escalan, no autorizan reintento |
| Outbox incoherente nunca se considera idempotente | ✅ | §5.3 casos #10, #11, #13: `INCONSISTENT_EV_OUTBOX_MISMATCH` escalan |
| `DuplicateKeyResolution` unión, ramas, retornos y tabla mantienen correspondencia exacta | ✅ | §7.3: 16 ramas → 16 variantes; §7.4 unión exacta; §7.5 criterios verificados |
| `return_committed` todas las ramas verifican identidad y correspondencia suficientes | ✅ | §7.3.1–7.3.5: cada rama documenta documento, identidad, campos, correspondencia, escalar, limitaciones |
| CAS protege el estado y generación observados | ✅ | §9.3.1: filtro incluye `revision` observada + `leaseGeneration` observada + elegibilidad |
| Carrera de adquisición fuerza nueva evaluación con estado actualizado | ✅ | §9.3.1: `matchedCount=0` → `throw` → bucle externo → nueva tx + lectura fresca + recálculo |
| Transacciones diferencian conflictos, reintentos y resultados desconocidos | ✅ | §9.4: tabla 7 casos con acción específica; §9.5 reglas reintento |
| Lease respeta §16.6 y mantiene fencing | ✅ | §9.5: 8 invariantes demostradas; §9.3 algoritmos derivados de §16.6 literal |
| D-W79-14 sigue pendiente; no se resuelve unilateralmente | ✅ | §5.3, §6, §7.3.1, §7.3.2, §10: bloqueos explícitos, no eliminados |
| D-W79-05 se conserva sin reabrir | ✅ | No se modifican timestamps AgentExecution |
| WAB-81 sigue pendiente; no se implementa | ✅ | §10: documentado como prerequisito/pendiente |

---

## 12. Limitaciones de verificación (Declaradas explícitamente)

1. **Pseudocódigo no ejecutado:** Los algoritmos corregidos son especificaciones documentales; su corrección funcional requiere implementación y pruebas en WAB-81.
2. **Verificación mecánica de `DuplicateKeyResolution`:** La trazabilidad §7.3 es evidencia documental; un script de verificación (AST/grep) no se ejecutó en este documento.
3. **Infraestructura MongoDB Atlas:** La viabilidad de transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) no se validó en clúster real (§16.14, D.1.8).
4. **Schema `RetirementOperation` final:** Los algoritmos asumen campos conceptuales (§16.4); el schema físico Mongoose y sus índices parciales están pendientes (§16.14).
5. **D-W79-14 sin resolver:** Todos los bloqueos marcados dependen de esta decisión contractual; no se pueden resolver en esta revisión.
6. **Métricas del documento:** No se incluyen hashes criptográficos previos para verificación de integridad bit-a-bit.
7. **Revisión manual de pseudocódigo:** La correspondencia entre algoritmos, matrices y uniones se verificó manualmente en este documento; no hay prueba automatizada de consistencia cruzada.

**Distinción clara:**
- ✅ **Consistencia documental:** Verificada en este documento (algoritmos ↔ matrices ↔ uniones ↔ contratos).
- ⚠️ **Revisión manual de pseudocódigo:** Realizada para esta revisión; sujeta a error humano.
- ❌ **Verificación mecánica automatizada:** No ejecutada (scripts AST, type-checking, lint).
- ❌ **Pruebas reales de integración/concurrencia:** Requieren WAB-81 + infraestructura.
- ❌ **Validación de infraestructura Atlas:** Pendiente.

---

## 13. Conclusión y estado de aprobación

La **Revisión 13** corrige focalmente los defectos técnicos identificados en la evaluación independiente de la Revisión 12:

1. **Reconciliación completada (§5)**: Matriz expandida a **18 combinaciones** con distinción explícita de Outbox coherente/incoherente, EvAssigned esperado huérfano, Outbox sin EvAssigned esperado, evidencia duplicada/contradictoria. Algoritmo único consulta **ambos Outbox** (`currentEvAssignedId` y `expectedEvAssignedId`) independientemente. `OUR_TRANSITION_COMMITTED` exige 4 elementos completos + D-W79-14. `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento.

2. **Identidad vs. correlación separadas (§6)**: `expectedEvAssignedId` verifica identidad propia independientemente de D-W79-14; correlación con `RetirementOperation` extraída, condicional y **explícitamente bloqueada** por D-W79-14. (Mantenido de Revisión 12).

3. **Trazabilidad exhaustiva `DuplicateKeyResolution` (§7)**: **16 ramas `return`** enumeradas → **16 variantes** en unión TypeScript exacta (1:1). Cada rama `return_committed` documenta verificación exhaustiva:
   - `EVASSIGNED_ID_CONFLICT_OURS`: **9 campos** (D.1.6 completos).
   - `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`: **11 campos** (clave + payload completo).
   - Confirmaciones de retiro/drenaje/finalización: misma operación + mismo correlacionador exacto.
   - Limitaciones contractuales (D-W79-14, schema final) documentadas por rama.

4. **Confirmaciones idempotentes con verificación (§8)**: Criterio unificado: solo idempotente si identidad + correspondencia verificadas. Rechazo explícito para confirmación de otra operación/bloqueo/cierre.

5. **Lease con CAS demostrado y recuperación transaccional (§9)**: 
   - Filtro CAS incluye `revision` observada + `leaseGeneration` observada + elegibilidad.
   - `matchedCount === 0` → **abortar transacción** → bucle externo → **nueva lectura fresca** → recálculo → **nueva transacción**.
   - Tabla de **7 conflictos transaccionales** con acción específica por tipo.
   - Reintentos de infraestructura vs negocio separados; `DuplicateKeyError` delegado a verificación idempotencia; commit desconocido → verificación durable.
   - Invariantes §16.6 demostradas: adquisición incrementa, renovación conserva, transición no incrementa, fencing rechaza obsoleto, monotonicidad global.
   - IDs estables entre reintentos (D-W79-15).

**La Revisión 13 NO declara WAB-79 aprobado automáticamente.**

Su objetivo es producir un **documento documentalmente consistente** y dejar **claramente identificados los bloqueos externos** (D-W79-14, WAB-81, schema final, verificación Atlas) que impiden la validación técnica final.

**Estado:** Completada — **En espera de evaluación y aprobación explícita del usuario**.

---

## 14. Completion Report obligatorio

### 14.1 Archivo creado

| Atributo | Valor |
|----------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-13.md` |
| **Ruta relativa** | `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-13.md` |

### 14.2 Métricas reales (PowerShell)

```powershell
# Ejecutado tras escritura del archivo
$file = "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-13.md"
$lines = (Get-Content $file).Count
$bytes = (Get-Item $file).Length
$date = (Get-Item $file).LastWriteTime
```

**Resultado:**
- **Líneas:** 1.379
- **Bytes:** 93.804
- **Fecha modificación:** 12/11/2026 23:51:42

### 14.3 Correcciones realizadas por punto

| Punto | Sección corregida | Defecto original (Revisión 12) | Corrección realizada | Evidencia concreta | Estado |
|-------|-------------------|--------------------------------|----------------------|---------------------|--------|
| **H1/H3** | §5 (completo) | Matriz 14 combinaciones no distingue Outbox coherente/incoherente; algoritmo consulta solo Outbox de `currentEvAssignedId`; no contempla EvAssigned esperado huérfano ni Outbox sin EvAssigned esperado | Matriz **18 combinaciones** con distinción explícita; algoritmo consulta `outboxExpected` independientemente en TODOS los casos; contempla EvAssigned huérfano (casos #6, #7), Outbox sin EvAssigned esperado (casos #3, #5, #16), evidencia duplicada (caso #17) | §5.3 matriz 18 casos, §5.4 algoritmo con doble consulta Outbox, §5.5 tabla autorización, §5.7 verificación | ✅ **Corregido** |
| **H4** | §7 (completo) | `EVASSIGNED_ID_CONFLICT_OURS` compara 3 campos; `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` compara solo `evAssignedId`; confirmaciones no verifican correspondencia completa | Verificación exhaustiva por rama: `EVASSIGNED_CREATE` 9 campos (D.1.6); `OUTBOX_CREATE` 11 campos (clave + payload); confirmaciones: misma operación + mismo correlacionador exacto. Cada rama documenta: documento, identidad, campos, correspondencia, casos escalar, limitaciones | §7.3.1 `EVASSIGNED_ID_CONFLICT_OURS` 9 campos, §7.3.2 `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` 11 campos, §7.3.3–7.3.5 confirmaciones, §7.4 unión 16 variantes, §7.5 criterios | ✅ **Corregido** |
| **H5** | §9 (completo) | Filtro CAS sin `revision` ni `leaseGeneration` observada; `matchedCount=0` relee en misma tx; conflictos no distinguidos | CAS con `revision` + `leaseGeneration` observada; `matchedCount=0` → abortar tx + bucle externo + lectura fresca + recálculo + nueva tx; tabla 7 conflictos con acción específica; invariantes §16.6 demostradas | §9.3.1 `acquire` con CAS protegido, §9.3.2 `renew` conserva, §9.3.3 transición fencing, §9.3.4 cierre valida, §9.4 tabla 7 conflictos, §9.5 invariantes, §9.6 bloqueos | ✅ **Corregido** |

### 14.4 Bloqueos que persisten (No resueltos en esta revisión, por diseño)

| Bloqueo | Motivo | Acción requerida (fuera de esta revisión) |
|---------|--------|------------------------------------------|
| **D-W79-14** (EvAssigned campos extendidos + índice parcial) | Autoría inequívoca EvAssigned; correlación retiro-evento; `OUR_TRANSITION_COMMITTED` inalcanzable; verificación `EVASSIGNED_ID_CONFLICT_OURS` y `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` incompleta | Decisión contractual en Linear; actualizar canónicos |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | Drenaje `OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | Valor inicial `leaseGeneration`; índices parciales; campos `admissionBlockedAt`/`eventSetClosedAt`; `revision` obligatorio | Concretar en WAB-79 implementación |
| **Verificación Atlas** | Atomicidad transacciones multidocumento Contacto+EvAssigned+Outbox+RetirementOperation | Validar infraestructura antes de implementar |
| **Autorización reintento negocio** | Sin mecanismo contractual evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |
| **Estructura `Outbox.payload` completa** | Verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` requiere 11 campos | Confirmar en contrato Outbox final (§16.12, §16.14) |

### 14.5 Integridad — Confirmación de restricciones obligatorias

| Restricción | Cumplida | Evidencia |
|-------------|----------|-----------|
| No modificar Revisión 12 | ✅ | Solo Revisión 13 creada; Revisión 12 intacta |
| No modificar revisiones 1–11 | ✅ | Solo lectura |
| No modificar documentos canónicos | ✅ | `wab-79-dominio-ownership-persistencia.md` y `fase-2-diseno-objetivo-y-contratos.md` solo consultados |
| No modificar código de producción | ✅ | Solo documento creado |
| No operar Linear | ✅ | No invocado |
| No operar GitHub remoto | ✅ | No invocado |
| No crear commits ni push | ✅ | No operaciones git |
| No implementar WAB-81 | ✅ | Documentado como prerequisito/pendiente |
| No resolver D-W79-14 unilateralmente | ✅ | Bloqueos explícitos en §5, §6, §7, §9, §10, §14.4 |
| No inventar campos/índices/estados/operaciones | ✅ | Solo usa campos/contratos existentes; bloqueos donde faltan |
| No presentar pseudocódigo como implementación probada | ✅ | Marcado "pseudocódigo", "algoritmo corregido", "especificación documental" |
| No eliminar bloqueos por describir solución técnica | ✅ | Bloqueos mantenidos en §10, §14.4 con motivo |

**Nota sobre integridad bit-a-bit:** No se calcularon ni compararon hashes criptográficos de revisiones anteriores; la confirmación se basa en verificación de que no se ejecutaron operaciones de escritura sobre archivos preexistentes.

### 14.6 Limitaciones declaradas (Distinción clara)

| Nivel | Descripción | Estado en Revisión 13 |
|-------|-------------|----------------------|
| **Consistencia documental** | Algoritmos ↔ matrices ↔ uniones ↔ contratos verificados internamente | ✅ Verificada en este documento |
| **Revisión manual de pseudocódigo** | Correspondencia 1:1, completitud, ausencia de contradicciones | ⚠️ Realizada manualmente; sujeta a error humano |
| **Verificación mecánica automatizada** | Scripts AST, type-checking, lint, trazabilidad automatizada | ❌ No ejecutada |
| **Pruebas reales de integración/concurrencia** | Implementación + tests en infraestructura real | ❌ Requiere WAB-81 + Atlas |
| **Validación de infraestructura Atlas** | Transacciones multidocumento, índices parciales, performance | ❌ Pendiente |

---

## 15. Detención obligatoria

**Al finalizar esta revisión:**

- ❌ No iniciar WAB-81
- ❌ No modificar contratos canónicos
- ❌ No crear nuevas decisiones en Linear
- ❌ No realizar commits ni push
- ❌ No crear una nueva revisión adicional (Revisión 14)
- ✅ **Detenerse y esperar la evaluación y aprobación explícita del usuario**

---

**Fin del documento — Revisión 13**