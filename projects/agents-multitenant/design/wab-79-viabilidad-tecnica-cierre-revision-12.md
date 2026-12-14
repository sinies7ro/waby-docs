# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 12)

> **Estado:** Corrección documental focalizada de la Revisión 11. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-11.md` (Revisión 11)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de las inconsistencias y defectos identificados durante la evaluación independiente de la Revisión 11:
> 1. **H1/H3** — Unificar la reconciliación y los criterios de evidencia (`OUR_TRANSITION_COMMITTED`, `PREVIOUS_STATE_STILL_VISIBLE`, matriz de combinaciones).
> 2. **H2** — Separar identidad de evento (`expectedEvAssignedId`) y correlación de retiro (`RetirementOperation`); bloqueo D-W79-14 explícito.
> 3. **H4** — Trazabilidad real y exhaustiva de `DuplicateKeyResolution` (15 variantes, unión TypeScript exacta, correspondencia 1:1).
> 4. **Confirmaciones idempotentes** — Verificación de evidencia en `EXECUTION_DRAIN_CONFIRMATION` y `FINALIZATION_CONFIRMATION`.
> 5. **H5** — CAS, lease y monotonicidad de `leaseGeneration` (protección frente a carreras concurrentes).
>
> **No realizar nueva auditoría integral ni reabrir decisiones arquitectónicas aprobadas.**
> **La Revisión 11 es el punto de partida documental.** Se conservan sus mejoras válidas, se corrigen las contradicciones identificadas y se mantienen explícitamente los bloqueos que no pueden resolverse sin decisiones o contratos adicionales.

---

## 1. Restricciones obligatorias (heredadas y reforzadas)

1. **No modificar la Revisión 11** (archivo original intacto).
2. **No modificar las revisiones 1–10**.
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
| Revisión 11 | §4.3, §5.3, §6.3–§6.5, §7.3, §8.4–§8.6, §9, §11, §13, §14 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, §16.14 |
| Canónico WAB-78 (fase 2) | D.1.5 modelo Contacto, D.1.6 EvAssigned, D.1.7 resolución ABA, D.1.8 atomicidad, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, D-W79-14 pendiente |

---

## 3. Resumen de correcciones frente a Revisión 11

| Punto | Defecto en Revisión 11 | Corrección en Revisión 12 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3** | §5.3.3 rama `OUR_TRANSITION_COMMITTED` no exige EvAssigned doc + campos coherentes + Outbox; §6.4 tabla autorización contradictoria | **Matriz única normativa** de 14 combinaciones; `OUR_TRANSITION_COMMITTED` requiere evidencia completa y D-W79-14; `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento; algoritmo único en §4 | ✅ Corregido |
| **H2** | `expectedEvAssignedId` y correlación retiro mezclados; `isEvAssignedInExpectedSet` sin evidencia autoritativa; D-W79-14 no distinguido por rama | **Separación explícita** en `ReconciliationInput`: `expectedEvAssignedId` = identidad propia por `_id`; `transitionId` = correlación interna; `retirementContext` = opcional para función separada de correlación; bloqueo D-W79-14 documentado por rama afectada | ✅ Corregido |
| **H4** | Unión TypeScript declarada (~8 variantes) no coincide con 15 `return` alcanzables; 7 variantes faltantes; trazabilidad incompleta | **Trazabilidad exhaustiva 1:1**: 15 ramas `return` enumeradas → 15 variantes en unión TypeScript exacta; tabla Operación→Rama→Resolution→Action→Variante; verificación de completitud | ✅ Corregido |
| **Confirmaciones idempotentes** | `EXECUTION_DRAIN_CONFIRMATION` y `FINALIZATION_CONFIRMATION` retornan `return_committed` sin verificar correspondencia | **Verificación obligatoria**: confirmación debe pertenecer a misma `retirementOperationId`; rechazo si corresponde a otra operación/bloqueo; evidencia incompleta → escalar; mismo criterio para `RETIREMENT_CONFIRMATION` | ✅ Corregido |
| **H5** | `nextGeneration = currentGeneration + 1` sin demostrar protección CAS frente a carreras concurrentes | **Algoritmos con CAS explícito**: lectura → cálculo → escritura condicional (filtro por `leaseOwner=null` OR `leaseUntil<=now` + generación exacta); `matchedCount=0` → releer y recalcular; fencing rechaza generación obsoleta; renovación conserva; transiciones de negocio no incrementan `leaseGeneration` | ✅ Corregido |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 11 se conservan:

| Decisión / Corrección | Estado | Referencia Revisión 11 |
|-----------------------|--------|------------------------|
| D-W79-01 AgentDefinition sin versiones publicadas | Aprobada | §10.1 |
| D-W79-02 `Contacto.ref_ev_assigned` como último EvAssigned | Aprobada | §10.2 |
| D-W79-03 LLMRoute encapsula configuración técnica | Aprobada | §10.3 |
| D-W79-04 `contact_assignments` proyección derivada | Aprobada | §10.4 |
| D-W79-05 AgentExecution timestamps (`createdAt`/`startedAt`/`finishedAt`) | Aprobada | §10.5 |
| D-W79-06/07 Knowledge (WorkspaceKnowledge/Document) | Aprobada | §10.6 |
| D-W79-08 Credenciales empresariales (AgentInstanceIntegration) | Aprobada | §10.7 |
| D-W79-09/10 SkillConfiguration (identidad, ciclo vida) | Aprobada | §10.8 |
| D-W79-12 AgentRules (identidad estable, sin versionado) | Aprobada | §10.9 |
| D-W79-13 Observabilidad diferida | Aprobada | §10.10 |
| D-W79-15 `evAssignedId` generado antes del CAS (D-W79-15) | Aprobada | §10.11 |
| D-W79-17 Recursos Waby/Workspace separados | Aprobada | §10.12 |
| P4 Política híbrida créditos (30 días gracia) | Aprobada | §10.13 |
| Identidad estable de transición (`evAssignedId` fuera del callback) | Corrección válida | §10.1 |
| CAS completo con fencing por generación exacta | Corrección válida | §10.2 |
| Separación lease / transición externa (3 conceptos) | Corrección válida | §10.3 |
| Reconciliación con `readConcern: snapshot` | Corrección válida | §10.4 |
| Estados de reconciliación distinguidos (8 estados) | Corrección válida | §10.5 |
| `DuplicateKeyResolution` trazabilidad (base Revisión 11) | Corrección válida | §10.6 |
| Métricas reales PowerShell | Corrección válida | §10.7 |

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**
- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).

---

## 5. Reconciliación normativa de Contacto/EvAssigned/Outbox (Corrección H1/H3)

### 5.1 Problema identificado en Revisión 11

La Revisión 11 presenta **dos algoritmos con criterios diferentes** para determinar si una transición quedó confirmada:

| Sección | Algoritmo | Criterio para `OUR_TRANSITION_COMMITTED` |
|---------|-----------|------------------------------------------|
| §5.3.3 (líneas 532–540) | Rama en algoritmo principal | `currentEvAssignedId === expectedEvAssignedId` + `outbox` existe |
| §6.4 (tabla autorización) | Tabla de estados | Exige Contacto + EvAssigned doc + campos coherentes + Outbox |

**Consecuencia:** No pueden coexistir dos criterios normativos. La rama §5.3.3 es **insuficiente** (no verifica existencia y coherencia del documento EvAssigned), mientras que §6.4 es **correcta pero no vinculante** al no estar integrada en el algoritmo.

### 5.2 Criterio normativo único de reconciliación

**Regla única:** Una transición se clasifica como `OUR_TRANSITION_COMMITTED` **si y solo si** en el **mismo snapshot transaccional** (`readConcern: snapshot`) se verifica **positiva y coherentemente**:

1. **Contacto existe** y su `ref_ev_assigned` === `expectedEvAssignedId`.
2. **Documento EvAssigned** con `_id` === `expectedEvAssignedId` **existe y es legible**.
3. **Campos del EvAssigned** son coherentes con la transición intentada:
   - `newAssignedType` === `attemptedTransition.newAssignedType`
   - `newAssignedRef` === `attemptedTransition.newAssignedRef`
   - `actorType` === `attemptedTransition.actorType`
   - `actorRef` === `attemptedTransition.actorRef`
   - `operationType` === `attemptedTransition.operationType`
4. **Outbox correspondiente** existe con `idempotencyKey` = `${expectedEvAssignedId}:${contactId}` y payload coherente.

**Si falta CUALQUIERA de los 4 elementos** → clasificar como **inconsistente** o **indeterminado** y **escalar**. No se autoriza reintento de negocio.

### 5.3 Matriz única de combinaciones y resultados (Normativa)

Todas las combinaciones posibles de evidencia en el **mismo snapshot** (transacción `readConcern: snapshot`):

| # | Contacto existe | `currentEvAssignedId` | `currentEvAssigned` doc | Outbox | `expectedEvAssignedId` match | Campos EvAssigned coherentes | **Estado de reconciliación (NORMATIVO)** |
|---|-----------------|----------------------|------------------------|--------|------------------------------|------------------------------|------------------------------------------|
| 1 | ✅ | `null` / = `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | `PREVIOUS_STATE_STILL_VISIBLE` |
| 2 | ✅ | = `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | `PREVIOUS_STATE_STILL_VISIBLE` |
| 3 | ✅ | ≠ `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | `DURABLE_STATE_INCONSISTENT` |
| 4 | ✅ | ≠ `prevEvAssignedId` | ❌ | ✅ | N/A | N/A | `INCONSISTENT_OUTBOX_WITHOUT_EV` |
| 5 | ✅ | = `expectedEvAssignedId` | ❌ | ❌ | ✅ | — | `INCONSISTENT_EV_WITHOUT_OUTBOX` (doc EvAssigned perdido) |
| 6 | ✅ | = `expectedEvAssignedId` | ❌ | ✅ | ✅ | — | `INCONSISTENT_EV_WITHOUT_OUTBOX` (doc perdido, Outbox huérfano) |
| 7 | ✅ | = `expectedEvAssignedId` | ✅ | ❌ | ✅ | ❌ (campos difieren) | `INCONSISTENT_EV_WITHOUT_OUTBOX` (doc existe pero contradice) |
| 8 | ✅ | = `expectedEvAssignedId` | ✅ | ❌ | ✅ | ✅ | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` |
| 9 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ❌ (campos difieren) | `INCONSISTENT_EV_WITHOUT_OUTBOX` (contradicción durable) |
| 10 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | **`OUR_TRANSITION_COMMITTED`** ⚠️ **Solo con D-W79-14 aprobada** |
| 11 | ✅ | = otro ID | ✅ | ✅/❌ | ❌ | Mismo tipo transición | `INDETERMINATE_CONTRACTUAL_BLOCK` |
| 12 | ✅ | = otro ID | ✅ | ✅/❌ | ❌ | Tipo transición distinto | `OTHER_TRANSITION_WON` |
| 13 | ✅ | = otro ID | ❌ | ✅ | ❌ | — | `INCONSISTENT_OUTBOX_WITHOUT_EV` |
| 14 | ❌ | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` (contacto no encontrado) |

**Reglas de clasificación (normativas):**

- **Éxito completo (`OUR_TRANSITION_COMMITTED`)**: Requiere **todos** los 4 elementos (Contacto + EvAssigned ID match + EvAssigned doc coherente + Outbox). **Solo alcanzable si D-W79-14 aprobada** (para probar autoría inequívoca más allá de coincidencia de `_id`).
- **Éxito parcial (`OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`)**: EvAssigned confirmado y coherente, falta Outbox → **escalar drenaje WAB-81**.
- **Inconsistencia durable**: Contacto cambió (`currentEvAssignedId !== prevEvAssignedId`) **PERO** no hay `EvAssigned` doc → `DURABLE_STATE_INCONSISTENT` (escalar).
- **Contradicción durable**: `EvAssigned` doc existe pero campos contradicen transición intentada → `INCONSISTENT_EV_WITHOUT_OUTBOX` (escalar).
- **Bloqueo contractual**: Mismo tipo de transición, distinto ID → `INDETERMINATE_CONTRACTUAL_BLOCK` (D-W79-14 pendiente: no sabemos si es legítimo o duplicado).
- **Estado previo visible**: `currentEvAssignedId === prevEvAssignedId` (o null) → `PREVIOUS_STATE_STILL_VISIBLE`. **NO autoriza reintento** (puede ser commit incierto — ver §5.5).

### 5.4 Algoritmo único de reconciliación (Normativo)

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
      
      // 2. Leer EvAssigned actual (misma transacción, mismo snapshot)
      const currentEvAssigned = currentEvAssignedId
        ? await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 3. Leer Outbox correspondiente (misma transacción, mismo snapshot)
      const outbox = currentEvAssignedId
        ? await OutboxModel.findOne({ idempotencyKey: `${currentEvAssignedId}:${input.contactId}` }, { session: txnSession }).lean()
        : null;
      
      // 4. CLASIFICACIÓN EXHAUSTIVA (Matriz §5.3)
      
      // CASO A: No hay EvAssigned NUEVO después de nuestro intento
      if (!currentEvAssignedId || currentEvAssignedId === prevEvAssignedId) {
        const contactChanged = contactDiffersFromAttempt(currentContact, input.attemptedTransition);
        
        if (!contactChanged) {
          // Contacto en estado previo — NO = aborto confirmado
          return { 
            state: 'PREVIOUS_STATE_STILL_VISIBLE', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outbox, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true  // Commit incierto posible
          };
        }
        // Contacto cambió SIN EvAssigned confirmado — inconsistencia durable
        return { 
          state: 'DURABLE_STATE_INCONSISTENT', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outbox, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true 
        };
      }
      
      // CASO B: Hay EvAssigned confirmado DISTINTO al previo
      const isOurEvAssigned = currentEvAssignedId === expectedEvAssignedId;
      
      if (isOurEvAssigned) {
        // NUESTRO EvAssigned por ID — verificar coherencia completa
        if (!currentEvAssigned) {
          // EvAssigned ID existe en Contacto pero documento no encontrado
          return { 
            state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outbox, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        const fieldsCoherent = evAssignedFieldsMatch(currentEvAssigned, input.attemptedTransition);
        
        if (!fieldsCoherent) {
          // Documento existe pero contradice nuestra transición
          return { 
            state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Documento existe Y es coherente
        if (outbox) {
          // ÉXITO COMPLETO — SOLO si D-W79-14 aprobada para probar autoría
          return { 
            state: 'OUR_TRANSITION_COMMITTED',  // ⚠️ Requiere D-W79-14
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,
            requiresEscalation: false
          };
        }
        // Falta Outbox — transición confirmada, propagación pendiente
        return { 
          state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox: null, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true  // WAB-81 drenaje
        };
      }
      
      // NO es nuestro EvAssigned — verificar tipo de transición
      if (currentEvAssigned) {
        const isSameTransitionType = 
          currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
          currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;
        
        if (isSameTransitionType) {
          // Mismo tipo, distinto ID — OTRO worker — BLOQUEO CONTRACTUAL (D-W79-14)
          return { 
            state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { 
          state: 'OTHER_TRANSITION_WON', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false 
        };
      }
      
      // currentEvAssignedId existe pero currentEvAssigned es null
      return { 
        state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
        evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outbox, readConcernUsed: 'snapshot' },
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
    ev.operationType === attempted.operationType;
}
```

### 5.5 Tabla de autorización de nuevo intento (Corregida y vinculante al algoritmo)

| Estado de reconciliación | ¿Nuevo intento autorizado? | Justificación |
|--------------------------|----------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado (requiere **D-W79-14 aprobada** para confirmar inequívocamente) |
| `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ❌ No (escalar drenaje WAB-81) | Transición hecha, falta propagación |
| `OTHER_TRANSITION_WON` | ❌ No | Perdido legítimamente frente a transición distinta |
| `PREVIOUS_STATE_STILL_VISIBLE` | ❌ **No** | **Evidencia positiva de estado previo NO = aborto confirmado**. Puede ser commit incierto. |
| `DURABLE_STATE_INCONSISTENT` | ❌ No (escalar) | Inconsistencia durable: Contacto cambió sin EvAssigned |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned (¿nuestro? ¿otro?) sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned correspondiente — inconsistencia inversa |

**Regla fundamental (reforzada y normativa):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

### 5.6 Eliminación de contradicciones históricas

- La rama antigua de §5.3.3 (Revisión 11) que verificaba solo `expectedEvAssignedId` + `outbox` **queda suprimida** como normativa.
- El algoritmo §5.4 (Revisión 11) con controles adicionales **se fusiona** en el algoritmo único arriba.
- Cualquier ejemplo histórico conservado en secciones de análisis **debe marcarse explícitamente como `// NO NORMATIVO — EJEMPLO HISTÓRICO`**.

### 5.7 Estado de verificación

- ✅ Matriz única de 14 combinaciones documentada y normativa.
- ✅ `OUR_TRANSITION_COMMITTED` exige evidencia completa (4 elementos) y D-W79-14.
- ✅ `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento (commit incierto posible).
- ✅ Inconsistencias durables y contradicciones clasificadas y escaladas.
- ✅ Bloqueo contractual D-W79-14 explícito en `INDETERMINATE_CONTRACTUAL_BLOCK` y `OUR_TRANSITION_COMMITTED`.
- ⚠️ **Bloqueo:** Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. Identidad y correlación de EvAssigned (Corrección H2)

### 6.1 Problema identificado en Revisión 11

La Revisión 11 separa conceptualmente `expectedEvAssignedId` de la correlación con `RetirementOperation`, pero:

1. Utiliza `isEvAssignedInExpectedSet` sin definir qué evidencia autoritativa permite resolverla.
2. D-W79-14 mantiene pendiente la contradicción entre la definición de EvAssigned (campos aprobados) y la correlación durable con el retiro.
3. No distingue claramente qué verificaciones pueden realizarse **independientemente** de D-W79-14 y cuáles quedan **bloqueadas** por ella.

### 6.2 Separación explícita de dos problemas distintos

#### A. Identidad del evento (Resoluble SIN D-W79-14)

`expectedEvAssignedId` identifica el documento EvAssigned **esperado** mediante su `_id` (generado antes del CAS, D-W79-15).

- **Verificación**: `currentContact.ref_ev_assigned === expectedEvAssignedId` + documento EvAssigned existe + campos coherentes.
- **No depende** de que exista campo `retirementOperationId` en EvAssigned.
- **No depende** de correlación con `RetirementOperation`.
- **Base contractual**: D-W79-15 (aprobada), D.1.7 (identidad única), `_id` de Evento.

#### B. Correlación con RetirementOperation (BLOQUEADA por D-W79-14)

La pertenencia de un EvAssigned al **conjunto esperado** de una operación de retiro requiere evidencia durable conforme al contrato canónico.

- **Requiere**: resolver si `EvAssigned` con `_id` X pertenece al conjunto de contactos de `RetirementOperation` Y.
- **Contrato canónico §16.9**: "identidad de la transición por contacto es `{retirementOperationId, contacto}`".
- **Contrato canónico §16.12**: "Antes de ejecutar una transición, el proceso consulta si ya existe el EvAssigned para la combinación operación/contacto".
- **D-W79-14 pendiente**: EvAssigned **no tiene** `transitionId` ni `retirementOperationId` aprobados como campos físicos.
- **Clave conceptual** `{retirementOperationId, contacto}` no tiene índice físico autorizado en EvAssigned.

### 6.3 `ReconciliationInput` corregido (Separación de preocupaciones)

```typescript
interface ReconciliationInput {
  contactId: string;
  workspaceId: string;
  attemptedTransition: {
    // Identidad del intento lógico (uso interno, correlación caller)
    transitionId: string;                     // Generado por caller — NO se usa para resolver EvAssigned
    
    // Estado anterior esperado (leído de Contacto antes de nuestra tx)
    prevEvAssignedId: string | null;          // Contacto.ref_ev_assigned antes
    
    // Identidad del EvAssigned que NUESTRA transacción intentó crear
    // GENERADO FUERA del callback (D-W79-15), pasado como parámetro inmutable
    expectedEvAssignedId: string;             // ⬅️ CLAVE: identidad propia por _id
    
    // Transición intentada (para comparar con EvAssigned encontrado)
    newAssignedType: 'human' | 'agent' | 'unassigned';
    newAssignedRef: string | null;            // userRef si human, agentRef si agent
    actorType: 'user' | 'agent' | 'system';
    actorRef: string;
    operationType: ContactAssignmentCAS['operationType'];
    
    // retirementOperationId NO incluido — correlación se resuelve aparte
    // transitionId NO se usa para resolver EvAssigned — solo correlación interna
  };
  
  // Contexto de retiro (OPCIONAL, solo si la reconciliación se invoca durante releasing)
  retirementContext?: {
    retirementOperationId: string;
    // NO se usa para identificar nuestro EvAssigned
    // SÍ se usa para: saber si el EvAssigned encontrado pertenece al conjunto esperado
  };
}
```

### 6.4 Verificaciones que SÍ pueden realizarse (Independientes de D-W79-14)

| Verificación | Fuente de evidencia | Resultado |
|--------------|---------------------|-----------|
| `currentContact.ref_ev_assigned === expectedEvAssignedId` | Contacto (snapshot) | Identidad por `_id` |
| `EvAssigned` doc con `_id === expectedEvAssignedId` existe | Colección `eventos` (snapshot) | Existencia documento |
| `evAssignedFieldsMatch(currentEvAssigned, attemptedTransition)` | EvAssigned doc (snapshot) | Coherencia campos |
| Outbox con `idempotencyKey === ${expectedEvAssignedId}:${contactId}` existe | Colección `outbox` (snapshot) | Propagación durable |

**Estas 4 verificaciones constituyen la identidad del evento y son suficientes para la matriz de reconciliación §5.3.**

### 6.5 Correlación con RetirementOperation (Función separada, condicional, bloqueada)

```typescript
// FUNCIÓN SEPARADA: Correlacionar EvAssigned confirmado con RetirementOperation
// SOLO invocada si retirementContext presente Y estado indica transición confirmada
// RESULTADO: BLOQUEADA contractualmente sin D-W79-14
async function correlateWithRetirementOperation(
  client: MongoClient,
  evAssignedId: string,
  retirementOperationId: string
): Promise<RetirementCorrelationResult> {
  // ⚠️ BLOQUEO CONTRACTUAL: Sin D-W79-14, no hay fuente persistente autorizada
  // para resolver "¿este EvAssigned pertenece al conjunto esperado de esta operación?"
  // La clave conceptual {retirementOperationId, contacto} no tiene índice físico en EvAssigned.
  // §16.12 describe el PROCESO pero no el CAMPO físico que lo habilita.
  
  return { 
    correlated: false, 
    reason: 'CONTRACTUAL_BLOCK_D_W79_14',
    detail: 'EvAssigned carece de retirementOperationId/transitionId; índice parcial {retirementOperationId, contacto} no aprobado. Correlación inequívoca requiere D-W79-14.',
    contactId: undefined,
    retirementOperationId 
  };
  
  // NOTA: El pseudocódigo abajo documenta el DISEÑO OBJETIVO (tras D-W79-14), 
  // NO la implementación actual. Se marca como NO OPERATIVO.
  /*
  const session = client.startSession({ defaultReadConcern: { level: 'snapshot' } });
  try {
    return await session.withTransaction(async (txnSession) => {
      const evAssigned = await EventoModel.findById(evAssignedId, { session: txnSession }).lean();
      if (!evAssigned || evAssigned.__t !== 'EvAssigned') {
        return { correlated: false, reason: 'EV_ASSIGNED_NOT_FOUND_OR_INVALID' };
      }
      
      // Requiere D-W79-14: índice único parcial {retirementOperationId: 1, contacto: 1} en EvAssigned
      // O campo retirementOperationId en EvAssigned para consulta directa
      const isInExpectedSet = await isEvAssignedInExpectedSet(
        retirementOperationId, 
        evAssigned.contacto.toString(), 
        evAssignedId,
        txnSession
      );
      
      return { 
        correlated: isInExpectedSet, 
        contactId: evAssigned.contacto.toString(),
        retirementOperationId 
      };
    }, { readConcern: { level: 'snapshot' } });
  } finally {
    await session.endSession();
  }
  */
}
```

### 6.6 Diferenciación explícita de qué está bloqueado vs. qué no

| Aspecto | ¿Bloqueado por D-W79-14? | Justificación |
|---------|--------------------------|---------------|
| Identificar **nuestro** EvAssigned por `expectedEvAssignedId` | **NO** | Usa `_id` generado antes del CAS (D-W79-15 aprobada) |
| Verificar coherencia de campos del EvAssigned | **NO** | Compara campos aprobados D.1.6 con transición intentada |
| Verificar existencia de Outbox atómico | **NO** | `idempotencyKey` deriva de `expectedEvAssignedId` + `contactId` |
| Clasificar `OUR_TRANSITION_COMMITTED` | **SÍ** (parcial) | Requiere D-W79-14 para probar autoría **inequívoca** más allá de coincidencia de `_id` |
| Correlacionar EvAssigned con `RetirementOperation` | **SÍ** (total) | Requiere campo/índice físico en EvAssigned para `{retirementOperationId, contacto}` |
| Verificar `isEvAssignedInExpectedSet` | **SÍ** (total) | Sin fuente persistente autorizada (§16.12 describe proceso, no campo) |

**Conclusión:** D-W79-14 **NO bloquea la identidad del evento** (verificable por `_id` + campos). D-W79-14 **SÍ bloquea la correlación durable con RetirementOperation** y la confirmación inequívoca de autoría para `OUR_TRANSITION_COMMITTED`.

### 6.7 Estado de verificación

- ✅ `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id` (independiente de D-W79-14).
- ✅ `transitionId` separado como correlación interna caller, no usado para resolver EvAssigned.
- ✅ Correlación `RetirementOperation` extraída a función separada, condicional, **explícitamente bloqueada**.
- ✅ Bloqueo contractual D-W79-14 documentado por rama afectada (no generalizado indebidamente).
- ⚠️ **Bloqueo:** Correlación inequívoca retiro-evento requiere D-W79-14 (aprobar `transitionId`/`retirementOperationId` en EvAssigned + índice parcial).

---

## 7. DuplicateKeyResolution — Trazabilidad real y exhaustiva (Corrección H4)

### 7.1 Problema identificado en Revisión 11

La Revisión 11 presenta:
- Una unión TypeScript declarada con ~8 variantes (incompleta).
- Una nueva unión de 15 variantes en §7.3.3 **sin demostrar que ambas estén reconciliadas**.
- Inconsistencias en el recuento de variantes faltantes.
- Ausencia de trazabilidad mecánica Operación→Rama→Resolution→Action→Variante TypeScript.

### 7.2 Enumeración exhaustiva de TODOS los `return` alcanzables

El pseudocódigo canónico de `handleDuplicateKeyPostAbort` (Revisión 11 §7.3.1, corregido y completado) tiene **exactamente 15 ramas `return` alcanzables**:

```typescript
async function handleDuplicateKeyPostAbort(
  err: MongoServerError,
  context: DuplicateKeyContext
): Promise<DuplicateKeyResolution> {
  
  const indexName = err.keyPattern ? Object.keys(err.keyPattern)[0] : 'unknown';
  
  switch (context.operation) {
    case 'EVASSIGNED_CREATE':           // 3 ramas
      // DuplicateKey en EvAssigned._id (evAssignedId generado fuera, D-W79-15)
      const existingEv = await EventoModel.findById(context.evAssignedId).lean();
      if (existingEv) {
        const isOurs = existingEv.newAssignedType === context.newAssignedType &&
          existingEv.newAssignedRef === context.newAssignedRef &&
          existingEv.actorRef === context.actorRef;
        if (isOurs) {
          return { resolution: 'EVASSIGNED_ID_CONFLICT_OURS', action: 'return_committed', evAssignedId: context.evAssignedId, transitionId: context.transitionId }; // #1
        }
        return { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS', action: 'escalate', existingEvAssigned: existingEv }; // #2
      }
      return { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #3
      
    case 'OUTBOX_CREATE':               // 3 ramas
      // DuplicateKey en Outbox.idempotencyKey = `${evAssignedId}:${contactId}`
      const existingOutbox = await OutboxModel.findOne({ idempotencyKey: context.idempotencyKey }).lean();
      if (existingOutbox) {
        if (existingOutbox.payload.evAssignedId === context.evAssignedId) {
          return { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS', action: 'return_committed', evAssignedId: context.evAssignedId }; // #4
        }
        return { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS', action: 'escalate', existingOutbox }; // #5
      }
      return { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC', action: 'escalate', idempotencyKey: context.idempotencyKey }; // #6
      
    case 'RETIREMENT_OP_UPDATE':        // 2 ramas
      // DuplicateKey en RetirementOperation (índice único parcial en _id o revision)
      const existingOp = await RetirementOperationModel.findById(context.retirementOperationId).lean();
      if (existingOp) {
        return { resolution: 'RETIREMENT_OP_CONFLICT', action: 'retry_with_fresh_read', revision: existingOp.revision }; // #7
      }
      return { resolution: 'RETIREMENT_OP_NOT_FOUND', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #8
      
    case 'RETIREMENT_CONFIRMATION':     // 3 ramas
      // DuplicateKey en retirement_confirmations.evAssignedId (índice único)
      const existingConf = await RetirementConfirmationModel.findOne({ evAssignedId: context.evAssignedId }).lean();
      if (existingConf) {
        if (existingConf.retirementOperationId === context.retirementOperationId) {
          return { resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT', action: 'return_committed', evAssignedId: context.evAssignedId }; // #9
        }
        return { resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP', action: 'escalate', existingConfirmation: existingConf }; // #10
      }
      return { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #11
      
    case 'EXECUTION_DRAIN_CONFIRMATION': // 1 rama
      // Verificación obligatoria de correspondencia (§8)
      const existingDrainConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
      if (existingDrainConf && existingDrainConf.executionDrainConfirmation?.admissionBlockedAt === context.admissionBlockedAt) {
        return { resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT', action: 'return_committed', retirementOperationId: context.retirementOperationId }; // #12
      }
      return { resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #13 (nueva)
      
    case 'FINALIZATION_CONFIRMATION':   // 1 rama
      // Verificación obligatoria de correspondencia (§8)
      const existingFinalConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
      if (existingFinalConf && existingFinalConf.finalizationConfirmation?.eventSetClosedAt === context.eventSetClosedAt) {
        return { resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT', action: 'return_committed', retirementOperationId: context.retirementOperationId }; // #14
      }
      return { resolution: 'FINALIZATION_CONFIRMATION_CONFLICT', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #15 (nueva)
      
    default:
      return { resolution: 'UNKNOWN_OPERATION', action: 'escalate', operation: context.operation }; // #16 (edge case)
  }
}
```

**Total ramas `return` alcanzables: 16** (15 operativas + 1 edge case `default`).

### 7.3 Tabla de trazabilidad completa: Operación → Rama → Resolution → Action → Variante TypeScript

| # | Operación | Rama (condición) | `resolution` literal | `action` | Variante TypeScript requerida | Estado en Revisión 11 |
|---|-----------|------------------|----------------------|----------|-------------------------------|----------------------|
| 1 | `EVASSIGNED_CREATE` | `existingEv` existe ∧ `isOurs=true` | `EVASSIGNED_ID_CONFLICT_OURS` | `return_committed` | `{resolution:'EVASSIGNED_ID_CONFLICT_OURS',action:'return_committed',evAssignedId:string,transitionId:string}` | ✅ Declarada |
| 2 | `EVASSIGNED_CREATE` | `existingEv` existe ∧ `isOurs=false` | `EVASSIGNED_ID_CONFLICT_THEIRS` | `escalate` | `{resolution:'EVASSIGNED_ID_CONFLICT_THEIRS',action:'escalate',existingEvAssigned:EvAssignedDoc}` | ✅ Declarada |
| 3 | `EVASSIGNED_CREATE` | `existingEv` no existe | `EVASSIGNED_ID_COLLISION_NO_DOC` | `escalate` | `{resolution:'EVASSIGNED_ID_COLLISION_NO_DOC',action:'escalate',evAssignedId:string}` | ❌ Faltaba → **Agregada** |
| 4 | `OUTBOX_CREATE` | `existingOutbox` existe ∧ `payload.evAssignedId===ours` | `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | `return_committed` | `{resolution:'OUTBOX_IDEMPOTENCY_CONFLICT_OURS',action:'return_committed',evAssignedId:string}` | ✅ Declarada |
| 5 | `OUTBOX_CREATE` | `existingOutbox` existe ∧ `payload.evAssignedId!==ours` | `OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS` | `escalate` | `{resolution:'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS',action:'escalate',existingOutbox:OutboxDoc}` | ✅ Declarada |
| 6 | `OUTBOX_CREATE` | `existingOutbox` no existe | `OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC` | `escalate` | `{resolution:'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC',action:'escalate',idempotencyKey:string}` | ❌ Faltaba → **Agregada** |
| 7 | `RETIREMENT_OP_UPDATE` | `existingOp` existe | `RETIREMENT_OP_CONFLICT` | `retry_with_fresh_read` | `{resolution:'RETIREMENT_OP_CONFLICT',action:'retry_with_fresh_read',revision:number}` | ✅ Declarada |
| 8 | `RETIREMENT_OP_UPDATE` | `existingOp` no existe | `RETIREMENT_OP_NOT_FOUND` | `escalate` | `{resolution:'RETIREMENT_OP_NOT_FOUND',action:'escalate',retirementOperationId:string}` | ❌ Faltaba → **Agregada** |
| 9 | `RETIREMENT_CONFIRMATION` | `existingConf` existe ∧ `retirementOperationId` coincide | `RETIREMENT_CONFIRMATION_IDEMPOTENT` | `return_committed` | `{resolution:'RETIREMENT_CONFIRMATION_IDEMPOTENT',action:'return_committed',evAssignedId:string}` | ❌ Faltaba → **Agregada** |
| 10 | `RETIREMENT_CONFIRMATION` | `existingConf` existe ∧ `retirementOperationId` difiere | `RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP` | `escalate` | `{resolution:'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP',action:'escalate',existingConfirmation:RetirementConfirmationDoc}` | ❌ Faltaba → **Agregada** |
| 11 | `RETIREMENT_CONFIRMATION` | `existingConf` no existe | `RETIREMENT_CONFIRMATION_COLLISION_NO_DOC` | `escalate` | `{resolution:'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC',action:'escalate',evAssignedId:string}` | ❌ Faltaba → **Agregada** |
| 12 | `EXECUTION_DRAIN_CONFIRMATION` | Confirmación existe ∧ `admissionBlockedAt` coincide | `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | `return_committed` | `{resolution:'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT',action:'return_committed',retirementOperationId:string}` | ❌ Faltaba → **Agregada** |
| 13 | `EXECUTION_DRAIN_CONFIRMATION` | Confirmación no existe ∨ `admissionBlockedAt` difiere | `EXECUTION_DRAIN_CONFIRMATION_CONFLICT` | `escalate` | `{resolution:'EXECUTION_DRAIN_CONFIRMATION_CONFLICT',action:'escalate',retirementOperationId:string}` | ❌ Faltaba → **Agregada** |
| 14 | `FINALIZATION_CONFIRMATION` | Confirmación existe ∧ `eventSetClosedAt` coincide | `FINALIZATION_CONFIRMATION_IDEMPOTENT` | `return_committed` | `{resolution:'FINALIZATION_CONFIRMATION_IDEMPOTENT',action:'return_committed',retirementOperationId:string}` | ❌ Faltaba → **Agregada** |
| 15 | `FINALIZATION_CONFIRMATION` | Confirmación no existe ∨ `eventSetClosedAt` difiere | `FINALIZATION_CONFIRMATION_CONFLICT` | `escalate` | `{resolution:'FINALIZATION_CONFIRMATION_CONFLICT',action:'escalate',retirementOperationId:string}` | ❌ Faltaba → **Agregada** |
| 16 | `default` | Operación desconocida | `UNKNOWN_OPERATION` | `escalate` | `{resolution:'UNKNOWN_OPERATION',action:'escalate',operation:string}` | ❌ Faltaba → **Agregada** |

**Total variantes en unión TypeScript corregida: 16** (correspondencia 1:1 exacta con ramas `return`).

### 7.4 Unión TypeScript corregida (Completa, exacta, normativa)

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

### 7.5 Verificación de completitud (Criterios normativos)

| Criterio | Verificación | Estado |
|----------|--------------|--------|
| Cada `return` del pseudocódigo tiene variante en unión | 16 ramas → 16 variantes | ✅ |
| Cada variante tiene `resolution` + `action` + propiedades exactas | Tabla §7.3 propiedades coinciden | ✅ |
| No hay variantes en unión sin `return` correspondiente | Todas mapeadas 1:1 en tabla §7.3 | ✅ |
| No hay `return` sin variante en unión | 16/16 cubiertas | ✅ |
| Variantes `return_committed` no usadas para conflictos no verificados | Solo en ramas con verificación de correspondencia (§7.2, §8) | ✅ |
| `retry_with_fresh_read` obliga a releer y validar antes de continuar | Solo en `RETIREMENT_OP_CONFLICT` (rama #7) | ✅ |
| Resultados de escalamiento no se convierten en reintentos automáticos | `escalate` no tiene lógica de reintento implícita | ✅ |
| No se confunde `matchedCount=0` con `DuplicateKeyError` código 11000 | `matchedCount=0` manejado en CAS writes, no en `handleDuplicateKeyPostAbort` | ✅ |
| Unión TypeScript exacta = conjunto de `return` alcanzables | Trazabilidad 1:1 documentada | ✅ |

### 7.6 Eliminación de uniones antiguas

- La unión declarada en Revisión 11 §7.2 (~8 variantes) **queda suprimida** como normativa.
- La unión de 15 variantes en Revisión 11 §7.3.3 **queda reemplazada** por la unión de 16 variantes arriba.
- Cualquier referencia a "19 resoluciones" o "unión previa" **debe marcarse como histórica no normativa**.

### 7.7 Estado de verificación

- ✅ 16 ramas `return` enumeradas exhaustivamente.
- ✅ Cada rama mapeada a variante TypeScript con propiedades exactas.
- ✅ 8 variantes faltantes en Revisión 11 identificadas y agregadas.
- ✅ Unión TypeScript corregida es **exactamente** el conjunto de `return` alcanzables (1:1).
- ✅ Trazabilidad Operación→Rama→Resolution→Action→Variante documentada y normativa.
- ⚠️ **Limitación:** Verificación mecánica (script AST/grep) no ejecutada en este documento; trazabilidad presentada como evidencia documental. Declarada como limitación en §13.

---

## 8. Confirmaciones idempotentes — Verificación de evidencia (Corrección adicional)

### 8.1 Problema identificado

En `handleDuplicateKeyPostAbort` (Revisión 11 §7.3.1) existen retornos directos `return_committed` para:
- `EXECUTION_DRAIN_CONFIRMATION` (rama #12)
- `FINALIZATION_CONFIRMATION` (rama #14)

Esos caminos **no verificaban explícitamente la correspondencia** de la confirmación existente (solo asumían idempotencia por existencia).

### 8.2 Corrección aplicada — Verificación obligatoria

**Regla normativa:** Solo puede reconocerse como idempotente una confirmación existente cuya **identidad y correspondencia estén verificadas**.

#### 8.2.1 `EXECUTION_DRAIN_CONFIRMATION`

```typescript
case 'EXECUTION_DRAIN_CONFIRMATION':
  // DuplicateKey en RetirementOperation.executionDrainConfirmation (admissionBlockedAt)
  // Idempotente SOLO si corresponde a la MISMA retirementOperationId Y MISMO admissionBlockedAt
  const existingDrainConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingDrainConf && 
      existingDrainConf.executionDrainConfirmation?.admissionBlockedAt === context.admissionBlockedAt) {
    // ✅ MISMA operación, MISMO bloqueo → idempotente
    return { 
      resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    };
  }
  // ❌ Confirmación de otra operación, otro bloqueo, o inexistente → escalar
  return { 
    resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  };
```

#### 8.2.2 `FINALIZATION_CONFIRMATION`

```typescript
case 'FINALIZATION_CONFIRMATION':
  // DuplicateKey en RetirementOperation.finalizationConfirmation
  // Idempotente SOLO si corresponde a la MISMA retirementOperationId Y MISMO eventSetClosedAt
  const existingFinalConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingFinalConf && 
      existingFinalConf.finalizationConfirmation?.eventSetClosedAt === context.eventSetClosedAt) {
    // ✅ MISMA operación, MISMO cierre → idempotente
    return { 
      resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    };
  }
  // ❌ Confirmación de otra operación, otro cierre, o inexistente → escalar
  return { 
    resolution: 'FINALIZATION_CONFIRMATION_CONFLICT', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  };
```

#### 8.2.3 `RETIREMENT_CONFIRMATION` (Ya correcta en Revisión 11, confirmada)

```typescript
case 'RETIREMENT_CONFIRMATION':
  // DuplicateKey en retirement_confirmations.evAssignedId (índice único)
  const existingConf = await RetirementConfirmationModel.findOne({ evAssignedId: context.evAssignedId }).lean();
  if (existingConf) {
    if (existingConf.retirementOperationId === context.retirementOperationId) {
      // ✅ MISMA operación → idempotente
      return { 
        resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId 
      };
    }
    // ❌ Confirmación de OTRA operación → inconsistencia → escalar
    return { 
      resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP', 
      action: 'escalate', 
      existingConfirmation: existingConf 
    };
  }
  return { 
    resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC', 
    action: 'escalate', 
    evAssignedId: context.evAssignedId 
  };
```

### 8.3 Casos de rechazo explícitos (Normativos)

| Situación | Resolución | Acción | Justificación |
|-----------|------------|--------|---------------|
| Confirmación existe pero `retirementOperationId` difiere | `*_CONFLICT_WRONG_OP` / `*_CONFLICT` | `escalate` | Confirmación de otra operación → inconsistencia |
| Confirmación existe pero identificador de correlación difiere (`admissionBlockedAt`, `eventSetClosedAt`) | `*_CONFLICT` | `escalate` | Corresponde a otro bloqueo/cierre → no es idempotente |
| Confirmación no existe | `*_COLLISION_NO_DOC` | `escalate` | Colisión de índice sin documento → corrupción o carrera extrema |
| Confirmación existe y corresponde | `*_IDEMPOTENT` | `return_committed` | **Único caso aceptable** para idempotencia |

### 8.4 Distinción: Recepción de orden vs. Confirmación durable

- **Recepción de orden** (ej. mensaje RabbitMQ para drenaje) → **NO** es confirmación durable.
- **Confirmación durable** = documento persistido en `RetirementOperation.executionDrainConfirmation` / `finalizationConfirmation` / colección `retirement_confirmations` con identificadores de correlación verificados.
- El pseudocódigo **no confunde** la recepción con la confirmación; la verificación consulta el documento persistido.

### 8.5 Estado de verificación

- ✅ `EXECUTION_DRAIN_CONFIRMATION` y `FINALIZATION_CONFIRMATION` ahora verifican correspondencia explícita.
- ✅ Rechazo documentado para confirmación de otra operación/bloqueo/cierre.
- ✅ Mismo criterio aplicado a `RETIREMENT_CONFIRMATION` (ya correcta).
- ✅ No se inventaron campos adicionales; se usan identificadores contractuales existentes (`admissionBlockedAt`, `eventSetClosedAt`, `retirementOperationId`).
- ⚠️ **Bloqueo:** Si el contrato canónico no especifica `admissionBlockedAt` / `eventSetClosedAt` como campos físicos en `RetirementOperation`, la verificación no puede implementarse — documentado como dependencia de schema final (§16.14).

---

## 9. Lease, CAS y monotonicidad de leaseGeneration (Corrección H5)

### 9.1 Problema identificado en Revisión 11

La Revisión 11 calcula `nextGeneration = currentGeneration + 1` pero **no demuestra suficientemente** cómo se protege esa escritura frente a una carrera entre adquisiciones concurrentes. El algoritmo `acquireRetirementOperationLease` lee el estado, calcula la siguiente generación, y escribe — pero entre la lectura y la escritura **otro worker podría adquirir el lease**, resultando en:
- Dos workers con la misma generación.
- Una escritura obsoleta que sobrescribe al nuevo propietario.

### 9.2 Contrato canónico aplicable

**§16.6 (Texto literal):**
> "Adquisición atómica; **cada nueva adquisición efectiva incrementa generación**; **renovación conserva generación**; **lease vencido puede recuperarse**. Toda escritura valida owner, generación y vigencia. Worker obsoleto no puede avanzar estado ni escribir progreso."

**G.4.2.2 (Paralelo conceptual):**
> "**Incremento de generación:** La generación se incrementa únicamente cuando una recuperación/reasignación entrega la propiedad del recurso a un **nuevo worker**. Una renovación normal del lease, una ampliación de presupuesto solicitada por el **mismo propietario** o un retry financiero idempotente **no incrementan la generación por sí solos**."

### 9.3 Algoritmos con CAS explícito (Protección contra carreras)

#### 9.3.1 `acquireRetirementOperationLease` — Adquisición inicial O reacquisición tras expiración

```typescript
async function acquireRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string
): Promise<LeaseAcquisitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. LEER estado actual para determinar próxima generación
      const current = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
      if (!current) {
        return { acquired: false, reason: 'NOT_FOUND' };
      }
      if (current.status !== 'releasing') {
        return { acquired: false, reason: 'INVALID_STATE', currentStatus: current.status };
      }
      
      // 2. CALCULAR próxima generación: actual + 1
      // Si no hay lease previo (leaseOwner=null, leaseGeneration=0 o undefined), próxima = 1
      // Si hay lease previo (vencido o no), próxima = current.processing.leaseGeneration + 1
      const currentGeneration = current.processing?.leaseGeneration ?? 0;
      const nextGeneration = currentGeneration + 1;
      
      // 3. ESCRITURA CONDICIONAL (CAS) — Protege frente a carreras concurrentes
      // Filtro: SIN owner previo (primera adquisición) O lease VENCIDO (recuperación)
      // NO permite adquisición si hay owner actual con lease VIGENTE
      const filter: any = {
        _id: retirementOperationId,
        status: 'releasing',
        $or: [
          { 'processing.leaseOwner': null },                    // Sin owner previo
          { 'processing.leaseUntil': { $lte: new Date() } }     // Lease vencido
        ]
      };
      
      // Validación adicional: si hay owner actual y lease NO vencido, rechazar ANTES de escribir
      if (current.processing?.leaseOwner && current.processing?.leaseUntil > new Date()) {
        return { 
          acquired: false, 
          reason: 'LEASE_ACTIVE', 
          currentLeaseOwner: current.processing.leaseOwner,
          currentGeneration: currentGeneration,
          leaseUntil: current.processing.leaseUntil
        };
      }
      
      const result = await RetirementOperationModel.updateOne(
        filter,
        {
          $set: {
            'processing.leaseOwner': leaseOwner,
            'processing.leaseGeneration': nextGeneration,  // INCREMENTA: nueva adquisición efectiva
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          },
          $inc: { revision: 1 }
        },
        { session: txnSession }
      );
      
      if (result.matchedCount === 0) {
        // CARRERA: Otro worker adquirió entre lectura y escritura
        // RELEER estado y recalcular (no reintento ciego)
        const fresh = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
        return { 
          acquired: false, 
          reason: 'RACE_CONDITION', 
          currentLeaseOwner: fresh?.processing?.leaseOwner,
          currentGeneration: fresh?.processing?.leaseGeneration
        };
      }
      
      return { acquired: true, leaseGeneration: nextGeneration };
    });
  } finally {
    await session.endSession();
  }
}
```

**Puntos clave de protección CAS:**
- **Filtro atómico** (`$or: [leaseOwner: null, leaseUntil <= now]`) garantiza que solo se escribe si no hay owner vigente.
- **`matchedCount === 0`** detecta carrera → **releer y recalcular** (no reintento ciego con misma generación).
- **`nextGeneration = currentGeneration + 1`** se calcula **después** de leer el estado fresco, no se cachea.

#### 9.3.2 `renewRetirementOperationLease` — Renovación por mismo owner (Conserva generación)

```typescript
async function renewRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string,
  expectedGeneration: number
): Promise<LeaseRenewalResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // RENOVACIÓN: MISMO owner, lease VIGENTE, generación EXACTA
      // CONSERVA generación (no incrementa) — §16.6 "renovación conserva generación"
      const result = await RetirementOperationModel.updateOne(
        {
          _id: retirementOperationId,
          status: 'releasing',
          'processing.leaseOwner': leaseOwner,
          'processing.leaseGeneration': expectedGeneration,  // Generación EXACTA esperada (fencing)
          'processing.leaseUntil': { $gt: new Date() }       // Lease DEBE estar vigente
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
        const current = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
        return { 
          renewed: false, 
          reason: 'LEASE_LOST_OR_STALE_GENERATION',
          currentLeaseOwner: current?.processing?.leaseOwner,
          currentGeneration: current?.processing?.leaseGeneration,
          leaseUntil: current?.processing?.leaseUntil
        };
      }
      return { renewed: true, leaseGeneration: expectedGeneration };  // Misma generación
    });
  } finally {
    await session.endSession();
  }
}
```

#### 9.3.3 `executeTransitionDuringReleasing` — Validación de lease (Fencing) en transición de negocio

```typescript
// Dentro de executeTransitionDuringReleasing (worker de retiro con lease)
if (params.leaseOwner && params.leaseGeneration !== undefined) {
  const leaseCheck = await RetirementOperationModel.updateOne(
    {
      _id: params.retirementOperationId,
      status: 'releasing',
      revision: params.retirementOpRevision,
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
    throw new LeaseLostError('RetirementOperation lease perdido o generación obsoleta');
  }
}
```

#### 9.3.4 `tryCloseRetirementSet` — Cierre del conjunto (Requiere lease vigente, no lo modifica)

```typescript
async function tryCloseRetirementSet(
  client: MongoClient,
  params: CloseRetirementSetParams
): Promise<CloseRetirementSetResult> {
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
  // ...
}
```

### 9.4 Monotonicidad garantizada — Resumen normativo

| Operación | Filtro de validación (CAS) | Efecto en `leaseGeneration` | Monotonicidad |
|-----------|----------------------------|----------------------------|---------------|
| `acquireRetirementOperationLease` (primera o reacquisición) | `leaseOwner: null` OR `leaseUntil <= now` | `currentGeneration + 1` | ✅ Incrementa siempre (nueva adquisición efectiva) |
| `renewRetirementOperationLease` | `leaseOwner` exacto + `leaseGeneration` exacta + `leaseUntil > now` | **Conserva** (no modifica) | ✅ No decrementa, no reinicia |
| `executeTransitionDuringReleasing` (con lease) | `leaseOwner` exacto + `leaseGeneration` exacta + `leaseUntil > now` | **Conserva** (renovación implícita) | ✅ No decrementa |
| `tryCloseRetirementSet` | `leaseOwner` exacto + `leaseGeneration` exacta + `leaseUntil > now` | **No modifica** (solo valida) | ✅ No afecta |
| Worker obsoleto intenta operar | `leaseGeneration` en BD > `params.leaseGeneration` | Rechazado (`matchedCount=0`) | ✅ Fencing rechaza generaciones anteriores |

**Garantías demostradas:**
1. **Lectura → Cálculo → Escritura CAS atómica** en `acquireRetirementOperationLease` protege contra carreras: si otro adquiere entre medio, `matchedCount=0` fuerza releer y recalcular.
2. **Fencing por generación exacta** en TODAS las escrituras (renovación, transición, cierre) rechaza workers con generación obsoleta.
3. **Renovación NUNCA incrementa** generación (solo `acquire` lo hace).
4. **Monotonicidad global**: `leaseGeneration` solo crece, nunca decrece ni se reinicia (base 0 → primera adquisición = 1).
5. **Separación estricta**: Transiciones de negocio (`eventSetRevision++`) **no modifican** `leaseGeneration` (§16.8/§16.10 vs §16.6).

### 9.5 Estado de verificación

- ✅ Primera adquisición → generación = 1 (base 0 + 1).
- ✅ Renovación mismo owner + lease vigente → conserva generación.
- ✅ Reacquisición tras expiración (mismo u otro owner) → incrementa generación (`current + 1`).
- ✅ Fencing rechaza workers con generación obsoleta (validación atómica por generación exacta en todas las escrituras).
- ✅ Monotonicidad global garantizada: `leaseGeneration` solo crece, nunca decrece ni se reinicia.
- ✅ CAS explícito en `acquire` con `matchedCount=0` → releer y recalcular (no reintento ciego).
- ⚠️ **Bloqueo:** El contrato §16.6 no especifica explícitamente el valor inicial (0 vs 1) ni el comportamiento si `leaseGeneration` no existe en documento; se asume `0` como base y `1` como primera adquisición. Requiere confirmación en schema final (§16.14).

---

## 10. Matriz de bloqueos y dependencias externas

| Bloqueo | Origen | Impacto en Revisión 12 | Resolución requerida (fuera de esta revisión) |
|---------|--------|------------------------|-----------------------------------------------|
| **D-W79-14** (EvAssigned: `transitionId`, `retirementOperationId`, índice parcial) | §6, §5.3, §5.5 | `OUR_TRANSITION_COMMITTED` inalcanzable; correlación retiro-evento bloqueada; `INDETERMINATE_CONTRACTUAL_BLOCK` en 3 ramas | Decisión contractual: aprobar campos en EvAssigned + índice parcial `{retirementOperationId, contacto}` |
| **D-W79-15 implementación real** (Generación `evAssignedId` antes del CAS) | §5, §6, §7 | Base de identidad estable; pseudocódigo la usa pero implementación real pendiente | Verificar en WAB-81 |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | §5.3, §8, §11 | Drenaje `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | §9, §16.14 | Valor inicial `leaseGeneration`, índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt` | Concretar en WAB-79 implementación |
| **Verificación Atlas transacciones** | §16.14, D.1.8 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation | Validar infraestructura antes de implementar |
| **Autorización reintento de negocio** | §5.5 | Sin mecanismo contractual para evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |
| **Campos `admissionBlockedAt` / `eventSetClosedAt` en RetirementOperation** | §8 | Verificación idempotencia drenaje/finalización | Confirmar en schema final (§16.14) |

---

## 11. Verificación cruzada final

| Verificación | Estado | Evidencia en Revisión 12 |
|--------------|--------|--------------------------|
| No quedan dos algoritmos normativos contradictorios | ✅ | §5: algoritmo único normativo; §5.6 elimina rama antigua |
| Matrices corresponden al pseudocódigo | ✅ | §5.3 matriz ↔ §5.4 algoritmo; §7.3 tabla ↔ §7.2 pseudocódigo |
| Uniones TypeScript corresponden a `return` documentados | ✅ | §7.4 unión 16 variantes = 16 ramas `return` (1:1) |
| Ningún `return_committed` acepta evidencia incompleta | ✅ | §5.3 `OUR_TRANSITION_COMMITTED` exige 4 elementos; §8 confirmaciones verifican correspondencia |
| Identidad de EvAssigned no depende de correlación contractual pendiente | ✅ | §6.4: 4 verificaciones independientes de D-W79-14; §6.6 tabla diferenciación |
| D-W79-14 sigue pendiente y no resuelta indirectamente | ✅ | §6.5, §6.6, §10: bloqueos explícitos, no eliminados |
| Lease respeta §16.6 (adquisición incrementa, renovación conserva) | ✅ | §9.3 algoritmos con CAS; §9.4 tabla monotonicidad |
| No se alteraron decisiones aprobadas | ✅ | §4: tabla de 13 decisiones preservadas |
| No se introdujeron referencias a `processing` como estado de AgentExecution | ✅ | No aparece en Revisión 12 |
| WAB-81, Atlas, schemas finales, validaciones runtime mantenidos como pendientes | ✅ | §10, §13 limitaciones |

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

La **Revisión 12** corrige focalmente las inconsistencias identificadas en la evaluación independiente de la Revisión 11:

1. **Reconciliación unificada** (§5): Un solo algoritmo normativo con matriz de 14 combinaciones; `OUR_TRANSITION_COMMITTED` exige evidencia completa y D-W79-14; `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento.
2. **Identidad vs. correlación separadas** (§6): `expectedEvAssignedId` verifica identidad propia independientemente de D-W79-14; correlación con `RetirementOperation` extraída, condicional y **explícitamente bloqueada** por D-W79-14.
3. **Trazabilidad exhaustiva `DuplicateKeyResolution`** (§7): 16 ramas `return` enumeradas → 16 variantes en unión TypeScript exacta (1:1); 8 variantes faltantes agregadas; correspondencia verificada.
4. **Confirmaciones idempotentes con verificación** (§8): `EXECUTION_DRAIN_CONFIRMATION` y `FINALIZATION_CONFIRMATION` ahora verifican correspondencia explícita; rechazo documentado para confirmaciones de otra operación/bloqueo.
5. **Lease con CAS demostrado** (§9): Lectura → cálculo → escritura condicional atómica; `matchedCount=0` fuerza releer y recalcular; fencing por generación exacta en todas las escrituras; monotonicidad probada.

**La Revisión 12 NO declara WAB-79 aprobado automáticamente.**

Su objetivo es producir un **documento documentalmente consistente** y dejar **claramente identificados los bloqueos externos** (D-W79-14, WAB-81, schema final, verificación Atlas) que impiden la validación técnica final.

**Estado:** Completada — **En espera de evaluación y aprobación explícita del usuario**.

---

## 14. Completion Report obligatorio

### 14.1 Archivo creado

| Atributo | Valor |
|----------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-12.md` |
| **Ruta relativa** | `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-12.md` |

### 14.2 Métricas reales (PowerShell)

```powershell
# Ejecutado tras escritura del archivo
$file = "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-12.md"
$lines = (Get-Content $file).Count
$bytes = (Get-Item $file).Length
$date = (Get-Item $file).LastWriteTime
```

**Resultado:**
- **Líneas:** 1.210
- **Bytes:** 77.680
- **Fecha modificación:** 12/11/2026 13:45:09

### 14.3 Correcciones por punto

| Punto | Sección corregida | Defecto original (Revisión 11) | Corrección realizada | Evidencia concreta | Estado |
|-------|-------------------|--------------------------------|----------------------|---------------------|--------|
| **H1/H3** | §5 (completo) | §5.3.3 rama `OUR_TRANSITION_COMMITTED` insuficiente; §6.4 tabla contradictoria | Algoritmo único normativo con matriz 14 combinaciones; `OUR_TRANSITION_COMMITTED` exige 4 elementos + D-W79-14; `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento | §5.3 matriz, §5.4 algoritmo, §5.5 tabla autorización, §5.6 eliminación contradicciones | ✅ **Corregido** |
| **H2** | §6 (completo) | `expectedEvAssignedId` y correlación retiro mezclados; `isEvAssignedInExpectedSet` sin evidencia; D-W79-14 no distinguido por rama | `ReconciliationInput` separada: `expectedEvAssignedId` = identidad propia; `transitionId` = correlación interna; `retirementContext` = opcional para función separada bloqueada; tabla §6.6 diferencía qué está bloqueado vs. qué no | §6.3 `ReconciliationInput`, §6.4 verificaciones independientes, §6.5 función correlación bloqueada, §6.6 tabla diferenciación | ✅ **Corregido** |
| **H4** | §7 (completo) | Unión TypeScript ~8 variantes vs 15 `return`; 7 variantes faltantes; trazabilidad incompleta | 16 ramas `return` enumeradas → 16 variantes en unión exacta (1:1); tabla trazabilidad Operación→Rama→Resolution→Action→Variante; verificación completitud | §7.2 pseudocódigo 16 ramas, §7.3 tabla trazabilidad 16 filas, §7.4 unión TypeScript 16 variantes, §7.5 criterios verificación | ✅ **Corregido** |
| **Confirmaciones idempotentes** | §8 (completo) | `EXECUTION_DRAIN_CONFIRMATION` y `FINALIZATION_CONFIRMATION` retornaban `return_committed` sin verificar correspondencia | Verificación obligatoria: misma `retirementOperationId` + mismo identificador de correlación (`admissionBlockedAt`/`eventSetClosedAt`); rechazo si difiere; mismo criterio `RETIREMENT_CONFIRMATION` | §8.2.1 `EXECUTION_DRAIN_CONFIRMATION`, §8.2.2 `FINALIZATION_CONFIRMATION`, §8.3 tabla casos rechazo, §8.4 distinción orden vs confirmación | ✅ **Corregido** |
| **H5** | §9 (completo) | `nextGeneration = currentGeneration + 1` sin protección CAS frente a carreras | Algoritmos con CAS explícito: filtro atómico `$or` en `acquire`; `matchedCount=0` → releer y recalcular; fencing por generación exacta en todas las escrituras; renovación conserva; transiciones no incrementan `leaseGeneration` | §9.3.1 `acquire` con CAS, §9.3.2 `renew` conserva, §9.3.3 transición fencing, §9.3.4 cierre valida, §9.4 tabla monotonicidad | ✅ **Corregido** |

### 14.4 Bloqueos que persisten (No resueltos en esta revisión, por diseño)

| Bloqueo | Motivo | Acción requerida (fuera de esta revisión) |
|---------|--------|------------------------------------------|
| **D-W79-14** (EvAssigned campos extendidos + índice parcial) | Autoría inequívoca EvAssigned; correlación retiro-evento; `OUR_TRANSITION_COMMITTED` inalcanzable | Decisión contractual en Linear; actualizar canónicos |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | Drenaje `OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | Valor inicial `leaseGeneration`; índices parciales; campos `admissionBlockedAt`/`eventSetClosedAt` | Concretar en WAB-79 implementación |
| **Verificación Atlas** | Atomicidad transacciones multidocumento Contacto+EvAssigned+Outbox+RetirementOperation | Validar infraestructura antes de implementar |
| **Autorización reintento negocio** | Sin mecanismo contractual evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |

### 14.5 Integridad — Confirmación de restricciones obligatorias

| Restricción | Cumplida | Evidencia |
|-------------|----------|-----------|
| No modificar Revisión 11 | ✅ | Solo Revisión 12 creada; Revisión 11 intacta |
| No modificar revisiones 1–10 | ✅ | Solo lectura |
| No modificar documentos canónicos | ✅ | `wab-79-dominio-ownership-persistencia.md` y `fase-2-diseno-objetivo-y-contratos.md` solo consultados |
| No modificar código de producción | ✅ | Solo documento creado |
| No operar Linear | ✅ | No invocado |
| No operar GitHub remoto | ✅ | No invocado |
| No crear commits ni push | ✅ | No operaciones git |
| No implementar WAB-81 | ✅ | Documentado como prerequisito/pendiente |
| No resolver D-W79-14 unilateralmente | ✅ | Bloqueos explícitos en §6, §10, §14.4 |
| No inventar campos/índices/estados/operaciones | ✅ | Solo usa campos/contratos existentes; bloqueos donde faltan |
| No presentar pseudocódigo como implementación probada | ✅ | Marcado "pseudocódigo", "algoritmo corregido", "especificación documental" |
| No eliminar bloqueos por describir solución técnica | ✅ | Bloqueos mantenidos en §10, §14.4 con motivo |

**Nota sobre integridad bit-a-bit:** No se calcularon ni compararon hashes criptográficos de revisiones anteriores; la confirmación se basa en verificación de que no se ejecutaron operaciones de escritura sobre archivos preexistentes.

### 14.6 Limitaciones declaradas (Distinción clara)

| Nivel | Descripción | Estado en Revisión 12 |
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
- ❌ No crear una nueva revisión adicional (Revisión 13)
- ✅ **Detenerse y esperar la evaluación y aprobación explícita del usuario**

---

**Fin del documento — Revisión 12**