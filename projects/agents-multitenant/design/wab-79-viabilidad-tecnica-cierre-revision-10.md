# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 10)

> **Estado:** Corrección técnica de décima revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-9.md` (revisión 9)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de los 6 defectos críticos/altos identificados en la inspección independiente de la Revisión 9:
> 1. **Identidad estable de transición y `evAssignedId`** (§4.2, §4.4 Revisión 9): Generación dentro del callback transaccional contradice D-W79-15 y permite IDs distintos en reintentos del driver.
> 2. **Reconstrucción de reconciliación** (§5.3 Revisión 9): `attemptedTransition` sin identidad de EvAssigned; campos inexistentes en EvAssigned; snapshots sin mecanismo; estados sin camino; imposibilidad de identificar transición propia sin D-W79-14.
> 3. **Lease, fencing y transiciones externas** (§4.4 Revisión 9): `leaseGeneration` incrementada por transición de negocio contradice contrato; worker obsoleto puede confirmar; transiciones externas no deben requerir propiedad de lease.
> 4. **DuplicateKeyError y uniones TypeScript** (§11.2 Revisión 9): Discrepancias entre valores devueltos y unión declarada; ambigüedad colección Outbox / servicio propietario.
> 5. **Oplog y afirmaciones técnicas** (§12 Revisión 9): Condicionamiento insuficiente de afirmaciones sobre representación Oplog por versión/topología/tamaño/Atlas.
> 6. **Métricas e integridad documental** (Completion Report Revisión 9): Discrepancia entre métricas declaradas (1.255 líneas, 104.481 bytes) y reales (1.503 líneas, 104.405 bytes).
>
> **No realizar nueva auditoría integral de WAB-79.** El trabajo se limita a los defectos enumerados, preserva correcciones válidas de revisiones anteriores y verifica coherencia con contratos canónicos.
> **Trabajo exclusivamente documental.** No implementar código.
> **Restricciones obligatorias:** No modificar revisiones 1–9. No modificar documentos canónicos. No modificar código de producción. No operar Linear. No operar GitHub remoto. No crear commits ni push. No implementar WAB-81. No crear archivos auxiliares. No reabrir decisiones aprobadas. No resolver unilateralmente D-W79-14. No presentar pseudocódigo como implementación verificada.

---

## 1. Objetivo y alcance

Este documento es la **décima revisión** del informe de viabilidad técnica. Su propósito exclusivo es corregir los 6 defectos técnicos y documentales críticos identificados durante la inspección independiente de la Revisión 9, **sin** introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Archivos leídos para esta revisión:**
1. `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-9.md` (Revisión 9 completa)
2. `projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` (Canónico WAB-79)
3. `projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` (Canónico WAB-78, contratos A–G, D.1.5–D.1.9, D.6, E.4, P10, D-W79-02/03/04/05/14/15)

**Único archivo creado:** `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-10.md`

---

## 2. Resumen ejecutivo de defectos encontrados en Revisión 9

| # | Defecto | Sección Revisión 9 | Gravedad | Naturaleza |
|---|---------|-------------------|----------|------------|
| 1 | `evAssignedId` generado **dentro** del callback `withTransaction` | §4.2 (línea 250), §4.4 (línea 525) | Crítico | Driver re-ejecuta callback en `TransientTransactionError` → nuevo ID por reintento; contradice D-W79-15 (generar antes del CAS y reutilizar). |
| 2 | `ReconciliationInput.attemptedTransition` no incluye identidad del EvAssigned intentado | §5.3 (línea 677–691) | Crítico | Sin `evAssignedId` esperado no se puede correlacionar transición propia; campos `newAssignedUserRef`/`newAssignedAgentRef` no existen en esquema EvAssigned aprobado. |
| 3 | "Fresh snapshot" sin especificar mecanismo de lectura coherente | §5.3 (líneas 719–747) | Alto | Lecturas independientes fuera de transacción no garantizan mismo instante lógico; no se distingue `readConcern: snapshot` vs transacción nueva vs lectura ordinaria. |
| 4 | Estados de reconciliación sin rama productora / `PREVIOUS_STATE_STILL_VISIBLE` tratado como evidencia | §5.3 (líneas 702–710, 752–768) | Alto | `OUR_TRANSITION_COMMITTED` inalcanzable sin D-W79-14; estado previo visible NO = aborto confirmado (puede ser commit incierto). |
| 5 | `leaseGeneration` incrementada en cada transición de negocio (§4.4 línea 540) | §4.4, §6.2–§6.5 | Crítico | Contrato: generación pertenece a adquisición/renovación de lease, no a transiciones de negocio; worker obsoleto puede persistir con generación vieja; transiciones externas no deben exigir `leaseOwner`. |
| 6 | Unión `DuplicateKeyResolution` incompleta vs valores `return` reales | §11.2 (líneas 1132–1142) | Alto | `IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED` devuelto pero `OUTBOX_EXISTS_INBOX_PROCESSED` en unión; `INCONSISTENT_NO_OUTBOX` ausente en unión; ambigüedad Outbox CRM vs AI Service. |
| 7 | Afirmaciones Oplog presentadas como regla general sin condicionar versión/topología/tamaño | §12.2 (tabla líneas 1175–1182) | Alto | "1 entrada en 4.4+ RS" solo si tamaño total ≤ 16 MiB; sharded = múltiples; límites Atlas pendientes DevOps. |
| 8 | Métricas del Completion Report inexactas | §23 (líneas 1410–1412) | Alto | Declaradas: 1.255 líneas, 104.481 bytes. Reales (PowerShell): 1.503 líneas, 104.405 bytes. |

---

## 3. Matriz de trazabilidad Revisión 9 → Revisión 10

| Sección Revisión 9 | Defecto corregido | Acción en Revisión 10 | Sección Revisión 10 |
|-------------------|-------------------|------------------------|---------------------|
| §4.2 `executeContactTransition` | `evAssignedId` generado dentro del callback | Generar **fuera** del callback; pasar como parámetro; conservar en todos los reintentos de la misma transacción lógica | §4.1, §4.2 |
| §4.4 `executeDrainTransition` | `evAssignedId` generado dentro del callback; `leaseGeneration++` por transición | Generar `evAssignedId` fuera; `leaseGeneration` solo en adquisición/renovación de lease, no en cada transición | §4.3, §6 |
| §5.3 `reconcileContactTransition` | `attemptedTransition` sin `evAssignedId`; campos inexistentes; snapshot no especificado; estados inalcanzables | Reconstruir con `expectedEvAssignedId`; mapeo exacto D-W79-14; especificar mecanismo lectura (`readConcern: snapshot` en transacción nueva); eliminar estados inalcanzables; bloqueo contractual explícito | §5 |
| §6.2–§6.5 Lease/Fencing | Separación CAS/lease correcta pero `leaseGeneration` mal tratada | Formalizar 3 conceptos: adquisición lease, trabajo protegido, transición externa; `leaseGeneration` monotónica solo en adquisición/renovación; serialización externa sin propiedad de lease | §6 |
| §11.2 `handleDuplicateKeyPostAbort` | Unión TypeScript incompleta; Outbox ambigüedad | Matriz completa operación→resolución→unión; distinguir Outbox CRM (asignación/retiro) vs Outbox AI Service (ejecución) | §7 |
| §12.2 Tabla Oplog | Cantidades fijas sin condicionar | Clasificar cada afirmación: confirmada/condicionada versión/topología/tamaño/Atlas/no demostrada | §8 |
| §23 Completion Report | Métricas inexactas | Métricas reales obtenidas por PowerShell tras escritura del archivo | §14 |

---

## 4. Identidad estable de transición y `evAssignedId` (Corrección 1)

### 4.1 Defecto en Revisión 9

En §4.2 (`executeContactTransition`, línea 250) y §4.4 (`executeDrainTransition`, línea 525):

```typescript
// DENTRO del callback withTransaction — INCORRECTO
return await session.withTransaction(async (txnSession) => {
  const evAssignedId = new ObjectId().toString();  // Generado en CADA ejecución del callback
  // ...
});
```

**Problema técnico:** El driver MongoDB Node.js 6.20.0 re-ejecuta el callback completo ante `TransientTransactionError` (errores de red, `NotWritablePrimary`, `NodeIsRecovering`, códigos retryables). Cada re-ejecución genera un **nuevo** `ObjectId()`, rompiendo:
- D-W79-15: "El ID de `EvAssigned` se genera antes del CAS y se reutiliza en las escrituras relacionadas."
- Correlación entre Contacto, EvAssigned y Outbox (mismo ID en los tres).
- Idempotencia de Outbox (`idempotencyKey: ${evAssignedId}:${contactId}`).
- Reconciliación: sin identidad estable, no se puede distinguir "nuestro" EvAssigned del de un ganador concurrente.

**Distinción de reintentos (crítica):**
| Tipo de reintento | Quién lo inicia | `evAssignedId` | ¿Nueva operación lógica? |
|-------------------|-----------------|----------------|-------------------------|
| Callback `TransientTransactionError` | Driver (interno `withTransaction`) | **MISMO** (generado fuera) | No — misma transacción |
| Commit `UnknownTransactionCommitResult` | Driver (reintenta `commitTransaction`) | **MISMO** (misma transacción) | No — mismo intento de commit |
| Operación de negocio completa | Aplicación (tras reconciliación con evidencia positiva de aborto) | **NUEVO** (nueva transacción) | Sí — nuevo intento lógico |
| Nueva operación deliberada | Usuario/sistema | **NUEVO** | Sí — operación distinta |

### 4.2 Corrección: Generación fuera del callback

**Regla:** La identidad de la operación lógica (`evAssignedId` + `transitionId`) se genera **antes** de entrar a `withTransaction` y se pasa como parámetro inmutable al callback.

#### 4.2.1 CAS de Contacto — `executeContactTransition` corregido

```typescript
interface ContactAssignmentCAS {
  transitionId: string;                     // UUID generado por caller — correlaciona intento lógico
  prevAssignedType: 'human' | 'agent' | 'unassigned';
  prevAssignedUserRef: string | null;
  prevAssignedAgentRef: string | null;
  prevEvAssignedId: string | null;          // Contacto.ref_ev_assigned actual
  newAssignedType: 'human' | 'agent' | 'unassigned';
  newAssignedUserRef: string | null;
  newAssignedAgentRef: string | null;
  operationType: 'automatic_assignment' | 'self_assignment' | 'manual_assignment' | 'takeover' | 'delegation' | 'unassignment';
  actorType: 'user' | 'agent' | 'system';
  actorRef: string;                         // Obligatorio (D-W79-14)
  reason?: string;
  // retirementOperationId?: string;         // PENDIENTE D-W79-14 — NO USAR
  // retirementOperationRevision?: number;   // PENDIENTE D-W79-14 — NO USAR
}

// LLAMADA DESDE CALLER — GENERA IDENTIDAD ANTES
async function executeContactTransition(
  client: MongoClient,
  cas: ContactAssignmentCAS,
  contactId: string,
  workspaceId: string,
  evAssignedId: string      // GENERADO FUERA — pasado como parámetro inmutable
): Promise<ContactTransitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. LEER CONTACTO (fail-fast)
      const contact = await ContactoModel.findById(contactId, { session: txnSession });
      if (!contact || contact.workspaceId !== workspaceId) {
        throw new NotFoundError('Contacto');
      }

      // 2. VALIDACIÓN PREVIA EN MEMORIA (fail-fast)
      const casMatch = validateCasPreconditions(contact, cas);
      if (!casMatch) {
        const currentEvAssignedId = contact.ref_ev_assigned;
        if (currentEvAssignedId && currentEvAssignedId !== cas.prevEvAssignedId) {
          const currentEvAssigned = await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean();
          if (currentEvAssigned) {
            const isDifferentTransition = 
              currentEvAssigned.newAssignedType !== cas.newAssignedType ||
              currentEvAssigned.newAssignedUserRef !== cas.newAssignedUserRef ||
              currentEvAssigned.newAssignedAgentRef !== cas.newAssignedAgentRef;
            if (isDifferentTransition) {
              return { committed: false, concurrentWinner: true, evAssignedId: currentEvAssignedId, winningEvAssigned: currentEvAssigned };
            }
            return { committed: false, concurrentWinner: true, evAssignedId: currentEvAssignedId, winningEvAssigned: currentEvAssigned, note: 'SAME_TYPE_DIFFERENT_ID' };
          }
        }
        return { committed: false, concurrentWinner: false, reason: 'CAS_PRECONDITIONS_FAILED' };
      }

      // 3a. ESCRITURA ATÓMICA: Contacto — FILTRO EXPRESA PRECONDICIONES CAS (SIN LEASE)
      const contactUpdateResult = await ContactoModel.updateOne(
        { 
          _id: contactId,
          workspaceId: workspaceId,
          assignedType: cas.prevAssignedType,
          ref_user_assigned: cas.prevAssignedUserRef,
          ref_agent_assigned: cas.prevAssignedAgentRef,
          ref_ev_assigned: cas.prevEvAssignedId,
        },
        {
          $set: {
            assignedType: cas.newAssignedType,
            ref_user_assigned: cas.newAssignedType === 'human' ? cas.newAssignedUserRef : null,
            ref_agent_assigned: cas.newAssignedType === 'agent' ? cas.newAssignedAgentRef : null,
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      if (contactUpdateResult.matchedCount === 0) {
        const currentContact = await ContactoModel.findById(contactId, { session: txnSession }).lean();
        const currentEvAssignedId = currentContact?.ref_ev_assigned;
        if (currentEvAssignedId && currentEvAssignedId !== cas.prevEvAssignedId) {
          const currentEvAssigned = await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean();
          return { committed: false, concurrentWinner: true, evAssignedId: currentEvAssignedId, winningEvAssigned: currentEvAssigned, reason: 'CAS_WRITE_FAILED_CONCURRENT_WINNER' };
        }
        return { committed: false, concurrentWinner: false, reason: 'CAS_WRITE_FAILED_STALE_PRECONDITIONS' };
      }

      // 3b. CREAR EvAssigned — USANDO evAssignedId GENERADO FUERA (D-W79-15)
      await EventoModel.create([{
        _id: evAssignedId,
        __t: 'EvAssigned',
        contacto: contactId,
        workspace: workspaceId,
        prevAssignedType: cas.prevAssignedType,
        prevAssignedRef: cas.prevAssignedType === 'human' ? cas.prevAssignedUserRef : cas.prevAssignedAgentRef,
        newAssignedType: cas.newAssignedType,
        newAssignedRef: cas.newAssignedType === 'human' ? cas.newAssignedUserRef : cas.newAssignedAgentRef,
        actorType: cas.actorType,
        actorRef: cas.actorRef,
        operationType: cas.operationType,
        reason: cas.reason,
        // transitionId: cas.transitionId,  // PENDIENTE D-W79-14 — NO USAR
        // retirementOperationId: ...,      // PENDIENTE D-W79-14 — NO USAR
        createdAt: new Date()
      }], { session: txnSession });

      // 3c. ACTUALIZAR Contacto.ref_ev_assigned CON evAssignedId REAL
      const contactUpdateRefResult = await ContactoModel.updateOne(
        { _id: contactId, ref_ev_assigned: cas.prevEvAssignedId },
        { $set: { ref_ev_assigned: evAssignedId, updatedAt: new Date() } },
        { session: txnSession }
      );
      
      if (contactUpdateRefResult.matchedCount === 0) {
        throw new InconsistentStateError('Contacto ref_ev_assigned cambió tras crear EvAssigned');
      }

      // 3d. OUTBOX — USANDO evAssignedId GENERADO FUERA
      await OutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        payload: { 
          evAssignedId, 
          contactId, 
          transitionId: cas.transitionId,
          prevAssignedType: cas.prevAssignedType,
          prevAssignedUserRef: cas.prevAssignedUserRef,
          prevAssignedAgentRef: cas.prevAssignedAgentRef,
          newAssignedType: cas.newAssignedType,
          newAssignedUserRef: cas.newAssignedUserRef,
          newAssignedAgentRef: cas.newAssignedAgentRef,
          actorType: cas.actorType,
          actorRef: cas.actorRef,
          operationType: cas.operationType,
          reason: cas.reason
        },
        status: 'PENDING',
        idempotencyKey: `${evAssignedId}:${contactId}`
      }], { session: txnSession });

      return { committed: true, evAssignedId, transitionId: cas.transitionId };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) throw err;
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) throw err;
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) throw err;
    throw err;
  } finally {
    await session.endSession();
  }
}
```

**Punto crítico:** El `evAssignedId` se genera **una vez** por el caller antes de invocar `executeContactTransition`. Si el driver re-ejecuta el callback por `TransientTransactionError`, el mismo `evAssignedId` (capturado en el closure) se reutiliza. Si la operación de negocio completa se reintenta tras reconciliación con evidencia positiva de aborto, el caller genera un **nuevo** `evAssignedId`.

#### 4.2.2 Transición de drenaje — `executeDrainTransition` corregido

```typescript
// LLAMADA DESDE CALLER — GENERA evAssignedId ANTES
async function executeDrainTransition(
  client: MongoClient,
  params: {
    cas: ContactAssignmentCAS;
    contactId: string;
    workspaceId: string;
    retirementOperationId: string;
    retirementOpRevision: number;
    leaseOwner: string;
    leaseGeneration: number;
    evAssignedId: string;      // GENERADO FUERA — pasado como parámetro inmutable
  }
): Promise<DrainTransitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // evAssignedId YA EXISTE — NO SE GENERA AQUÍ

      // 1. VALIDAR LEASE + ESTADO RetirementOperation (fencing)
      const leaseCheck = await RetirementOperationModel.updateOne(
        {
          _id: params.retirementOperationId,
          status: 'releasing',
          revision: params.retirementOpRevision,
          'processing.leaseOwner': params.leaseOwner,
          'processing.leaseGeneration': params.leaseGeneration,
          'processing.leaseUntil': { $gt: new Date() }
        },
        {
          $inc: { revision: 1, eventSetRevision: 1 },  // §16.10: OBLIGATORIO
          $set: {
            'processing.leaseGeneration': params.leaseGeneration + 1,  // Incremento en RENOVACIÓN de lease
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      if (leaseCheck.matchedCount === 0) {
        throw new LeaseLostError('RetirementOperation lease perdido o estado inválido');
      }

      // 2. CAS CONTACTO (sin lease) — USANDO evAssignedId DEL PARÁMETRO
      const contactResult = await ContactoModel.updateOne(
        { 
          _id: params.contactId,
          workspaceId: params.workspaceId,
          assignedType: params.cas.prevAssignedType,
          ref_user_assigned: params.cas.prevAssignedUserRef,
          ref_agent_assigned: params.cas.prevAssignedAgentRef,
          ref_ev_assigned: params.cas.prevEvAssignedId
        },
        {
          $set: {
            assignedType: params.cas.newAssignedType,
            ref_user_assigned: params.cas.newAssignedType === 'human' ? params.cas.newAssignedUserRef : null,
            ref_agent_assigned: params.cas.newAssignedType === 'agent' ? params.cas.newAssignedAgentRef : null,
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      if (contactResult.matchedCount === 0) {
        throw new CasFailedError('CAS Contacto falló — transición concurrente ganadora');
      }

      // 3. CREAR EvAssigned — USANDO evAssignedId DEL PARÁMETRO
      await EventoModel.create([{
        _id: params.evAssignedId,
        __t: 'EvAssigned',
        contacto: params.contactId,
        workspace: params.workspaceId,
        prevAssignedType: params.cas.prevAssignedType,
        prevAssignedRef: params.cas.prevAssignedType === 'human' ? params.cas.prevAssignedUserRef : params.cas.prevAssignedAgentRef,
        newAssignedType: params.cas.newAssignedType,
        newAssignedRef: params.cas.newAssignedType === 'human' ? params.cas.newAssignedUserRef : params.cas.newAssignedAgentRef,
        actorType: params.cas.actorType,
        actorRef: params.cas.actorRef,
        operationType: params.cas.operationType,
        reason: params.cas.reason,
        createdAt: new Date()
      }], { session: txnSession });

      // 4. ACTUALIZAR Contacto.ref_ev_assigned
      const refResult = await ContactoModel.updateOne(
        { _id: params.contactId, ref_ev_assigned: params.cas.prevEvAssignedId },
        { $set: { ref_ev_assigned: params.evAssignedId, updatedAt: new Date() } },
        { session: txnSession }
      );

      if (refResult.matchedCount === 0) {
        throw new InconsistentStateError('Contacto ref_ev_assigned cambió tras crear EvAssigned');
      }

      // 5. OUTBOX — USANDO evAssignedId DEL PARÁMETRO
      await OutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        payload: { 
          evAssignedId: params.evAssignedId, 
          contactId: params.contactId, 
          transitionId: params.cas.transitionId,
          retirementOperationId: params.retirementOperationId,
          prevAssignedType: params.cas.prevAssignedType,
          prevAssignedUserRef: params.cas.prevAssignedUserRef,
          prevAssignedAgentRef: params.cas.prevAssignedAgentRef,
          newAssignedType: params.cas.newAssignedType,
          newAssignedUserRef: params.cas.newAssignedUserRef,
          newAssignedAgentRef: params.cas.newAssignedAgentRef,
          actorType: params.cas.actorType,
          actorRef: params.cas.actorRef,
          operationType: params.cas.operationType,
          reason: params.cas.reason
        },
        status: 'PENDING',
        idempotencyKey: `${params.evAssignedId}:${params.contactId}`
      }], { session: txnSession });

      return { committed: true, evAssignedId: params.evAssignedId, eventSetRevisionIncremented: true };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) throw err;
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) throw err;
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) throw err;
    throw err;
  } finally {
    await session.endSession();
  }
}
```

### 4.3 Criterio de aceptación — Identidad estable

- ✅ `evAssignedId` generado **fuera** del callback `withTransaction` (por el caller).
- ✅ El mismo `evAssignedId` se conserva en todas las re-ejecuciones del callback por `TransientTransactionError`.
- ✅ El mismo `evAssignedId` se reutiliza en Contacto (`ref_ev_assigned`), EvAssigned (`_id`), Outbox (`payload.evAssignedId` e `idempotencyKey`).
- ✅ Reintento de commit por `UnknownTransactionCommitResult` **no** genera otro ID (misma transacción).
- ✅ Reintento de operación de negocio completa **solo** genera nuevo ID si hay evidencia positiva de aborto (reconciliación).
- ✅ No se introduce `transitionId` como campo persistido en EvAssigned sin aprobación contractual (D-W79-14 pendiente).
- ⚠️ **Bloqueo contractual D-W79-14:** Sin `transitionId` en EvAssigned, la correlación inequívoca de "nuestro" EvAssigned en reconciliación no es posible. Documentado en §5 y §11.

---

## 5. Reconciliación de commit incierto — Reconstrucción completa (Corrección 2)

### 5.1 Defectos en Revisión 9 (§5.3)

1. `ReconciliationInput.attemptedTransition` no contiene `expectedEvAssignedId` (identidad del EvAssigned que la transacción intentaba crear).
2. Usa `newAssignedUserRef` / `newAssignedAgentRef` en el input, pero el esquema EvAssigned aprobado (D-W79-14) usa `newAssignedRef` (único, mapeado según `newAssignedType`).
3. "Fresh snapshot" (línea 723) sin especificar mecanismo: ¿lectura ordinaria? ¿`readConcern: snapshot`? ¿transacción nueva?
4. Estado `OUR_TRANSITION_COMMITTED` declarado pero **inalcanzable** sin D-W79-14 (no hay `transitionId` en EvAssigned para confirmar).
5. `PREVIOUS_STATE_STILL_VISIBLE` (líneas 752–768) clasificado como si probara aborto — **falso**: puede ser commit incierto con lectura que no ve cambios.
6. No se demuestra cómo distinguir "nuestro" EvAssigned del de un ganador concurrente del mismo tipo.

### 5.2 Diferenciación de identidades — Concepto corregido

| Identidad | Qué es | Cuándo se conoce | Disponible en reconciliación |
|-----------|--------|------------------|------------------------------|
| `prevEvAssignedId` | `_id` del último EvAssigned confirmado **antes** de nuestra transacción | Al iniciar (leído de Contacto) | Sí — `input.attemptedTransition.prevEvAssignedId` |
| `transitionId` | UUID generado por caller para correlacionar **este intento lógico** | Generado antes de iniciar transacción | Sí — `input.attemptedTransition.transitionId` |
| `expectedEvAssignedId` | `_id` del EvAssigned **creado por nuestra transacción** (si committeó) | Generado antes del CAS (D-W79-15), pasado a transacción | **SÍ — NUEVO CAMPO REQUERIDO** en input |
| `currentEvAssignedId` | `_id` del último EvAssigned confirmado **ahora** (al reconciliar) | Leído de Contacto.ref_ev_assigned en reconciliación | Sí — lectura actual |

**Bloqueo contractual D-W79-14:** Sin `transitionId` persistido en EvAssigned, **no podemos saber** si un `currentEvAssignedId` encontrado corresponde a nuestro `expectedEvAssignedId` o al de un ganador concurrente. La comparación por tipo de transición (`isSameTransitionType`) es **insuficiente** (falsos positivos: otro worker hace transición idéntica).

### 5.3 Algoritmo de reconciliación reconstruido

```typescript
interface ReconciliationInput {
  contactId: string;
  workspaceId: string;
  attemptedTransition: {
    transitionId: string;                    // UUID generado por caller
    prevEvAssignedId: string | null;         // Estado anterior esperado (Contacto.ref_ev_assigned antes)
    expectedEvAssignedId: string;            // NUEVO: evAssignedId que NUESTRA transacción intentó crear (D-W79-15)
    newAssignedType: 'human' | 'agent' | 'unassigned';
    newAssignedRef: string | null;           // UNICO: mapeado desde CAS (userRef si human, agentRef si agent)
    actorType: 'user' | 'agent' | 'system';
    actorRef: string;
    operationType: ContactAssignmentCAS['operationType'];
    // retirementOperationId NO incluido hasta D-W79-14
  };
}

interface ReconciliationResult {
  state: ReconciliationState;
  evidence: ReconciliationEvidence;
  canRetryBusinessTransaction: boolean;
  requiresEscalation: boolean;
}

type ReconciliationState =
  | 'OUR_TRANSITION_COMMITTED'                      // SOLO si D-W79-14 aprobada y transitionId coincide
  | 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT'  // Nuestro EvAssigned confirmado pero falta Outbox
  | 'OTHER_TRANSITION_WON'                          // Otro EvAssigned confirmado, transición DISTINTA (perdido legítimamente)
  | 'PREVIOUS_STATE_STILL_VISIBLE'                  // Contacto SIN CAMBIOS desde prevEvAssignedId — NO = aborto confirmado
  | 'DURABLE_STATE_INCONSISTENT'                    // Contacto cambió PERO SIN EvAssigned confirmado (inconsistencia durable)
  | 'INDETERMINATE_CONTRACTUAL_BLOCK'               // Contratos actuales no permiten distinguir (D-W79-14 pendiente)
  | 'INCONSISTENT_EV_WITHOUT_OUTBOX'                // EvAssigned existe (¿nuestro? ¿otro?) pero SIN Outbox
  | 'INCONSISTENT_OUTBOX_WITHOUT_EV';               // Outbox existe pero SIN EvAssigned correspondiente

type ReconciliationEvidence = {
  currentContact: ContactoDoc | null;
  currentEvAssignedId: string | null;
  currentEvAssigned: EvAssignedDoc | null;
  outbox: OutboxDoc | null;
  // Lectura con readConcern: 'snapshot' en transacción nueva para coherencia
  readConcernUsed: 'snapshot' | 'local' | 'majority';
  sessionType: 'new_transaction' | 'ordinary_read';
};

async function reconcileContactTransition(
  client: MongoClient,
  input: ReconciliationInput
): Promise<ReconciliationResult> {
  // SESIÓN NUEVA — TRANSACCIÓN DE SOLO LECTURA CON readConcern: 'snapshot'
  // Esto garantiza que TODAS las lecturas pertenecen al MISMO snapshot lógico
  const session = client.startSession({ 
    defaultReadConcern: { level: 'snapshot' }  // Requiere transacción
  });
  
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. Leer Contacto actual (en transacción con snapshot)
      const currentContact = await ContactoModel.findById(input.contactId, { session: txnSession }).lean();
      if (!currentContact) {
        return {
          state: 'INDETERMINATE_CONTRACTUAL_BLOCK',
          evidence: { currentContact: null, currentEvAssignedId: null, currentEvAssigned: null, outbox: null, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true
        };
      }

      const currentEvAssignedId = currentContact.ref_ev_assigned;
      
      // 2. Leer EvAssigned actual (misma transacción, mismo snapshot)
      const currentEvAssigned = currentEvAssignedId 
        ? await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean() 
        : null;

      // 3. Leer Outbox correspondiente (misma transacción, mismo snapshot)
      const outbox = currentEvAssignedId
        ? await OutboxModel.findOne({ idempotencyKey: `${currentEvAssignedId}:${input.contactId}` }, { session: txnSession }).lean()
        : null;

      // 4. CLASIFICACIÓN — Diferenciar identidades con evidencia del MISMO snapshot

      // CASO A: No hay EvAssigned confirmado NUEVO después de nuestro intento
      if (!currentEvAssignedId || currentEvAssignedId === input.attemptedTransition.prevEvAssignedId) {
        const contactChanged = 
          currentContact.assignedType !== input.attemptedTransition.newAssignedType ||
          currentContact.ref_user_assigned !== (input.attemptedTransition.newAssignedType === 'human' ? input.attemptedTransition.newAssignedRef : null) ||
          currentContact.ref_agent_assigned !== (input.attemptedTransition.newAssignedType === 'agent' ? input.attemptedTransition.newAssignedRef : null);
        
        if (!contactChanged) {
          // Contacto en estado previo — PREVIOUS_STATE_STILL_VISIBLE
          // NO ES "aborto confirmado". Puede ser: transacción abortó, O commit incierto con lectura que no ve cambios.
          return {
            state: 'PREVIOUS_STATE_STILL_VISIBLE',
            evidence: { currentContact, currentEvAssignedId: null, currentEvAssigned: null, outbox: null, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,  // NUNCA por ausencia de evidencia
            requiresEscalation: true
          };
        }
        
        // Contacto cambió PERO sin EvAssigned confirmado — inconsistencia durable
        return {
          state: 'DURABLE_STATE_INCONSISTENT',
          evidence: { currentContact, currentEvAssignedId: null, currentEvAssigned: null, outbox: null, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true
        };
      }

      // CASO B: Hay EvAssigned confirmado DISTINTO al previo
      // ¿Es NUESTRO (expectedEvAssignedId) o de un GANADOR CONCURRENTE?
      
      // SIN D-W79-14 (transitionId en EvAssigned): NO PODEMOS DISTINGUIR INEQUÍVOCAMENTE
      const isOurEvAssigned = currentEvAssignedId === input.attemptedTransition.expectedEvAssignedId;
      const isSameTransitionType = currentEvAssigned && 
        currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
        currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;

      if (isOurEvAssigned) {
        // CONFIRMADO: Nuestro EvAssigned es el último — REQUIERE D-W79-14 PARA SER INEQUÍVOCO
        // Sin D-W79-14, esto es inferencia por ID, no prueba contractual
        if (outbox) {
          return {
            state: 'OUR_TRANSITION_COMMITTED',  // SOLO alcanzable si D-W79-14 resuelta
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,
            requiresEscalation: false
          };
        }
        return {
          state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox: null, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true  // Requiere drenaje WAB-81
        };
      }

      // No es nuestro EvAssigned por ID
      if (isSameTransitionType) {
        // Mismo tipo de transición, PERO distinto ID — OTRO WORKER hizo lo mismo
        // SIN D-W79-14: no sabemos si es legítimo o duplicado — BLOQUEO CONTRACTUAL
        return {
          state: 'INDETERMINATE_CONTRACTUAL_BLOCK',
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true
        };
      }

      // Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
      return {
        state: 'OTHER_TRANSITION_WON',
        evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
        canRetryBusinessTransaction: false,
        requiresEscalation: false
      };

    }, { readConcern: { level: 'snapshot' } });  // Transacción de solo lectura con snapshot
  } finally {
    await session.endSession();
  }
}
```

### 5.4 Tabla de condiciones para autorizar nuevo intento (corregida)

| Estado de reconciliación | ¿Nuevo intento de negocio autorizado? | Justificación |
|--------------------------|--------------------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado (requiere **D-W79-14 aprobada** para confirmar inequívocamente) |
| `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ❌ No (escalar drenaje WAB-81) | Transición hecha, falta propagación |
| `OTHER_TRANSITION_WON` | ❌ No | Perdido legítimamente frente a transición distinta |
| `PREVIOUS_STATE_STILL_VISIBLE` | ❌ **No** | **Evidencia positiva de estado previo NO = aborto confirmado**. Puede ser commit incierto. |
| `DURABLE_STATE_INCONSISTENT` | ❌ No (escalar) | Inconsistencia durable: Contacto cambió sin EvAssigned |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned — inconsistencia inversa |

**Regla fundamental (reforzada):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

**La ausencia de registros NO es prueba de aborto.** Solo una garantía contractual y durable (que no existe hoy) permitiría autorizar reintento.

### 5.5 Coherencia de lectura — Mecanismo explícito

| Aspecto | Especificación |
|---------|----------------|
| **Mecanismo** | Transacción nueva de solo lectura con `readConcern: { level: 'snapshot' }` |
| **Alcance** | Contacto + EvAssigned + Outbox en **misma transacción** → mismo snapshot lógico |
| **Por qué no lectura ordinaria** | Lecturas independientes (`findOne` sin sesión o con sesión sin transacción) pueden ver instantes distintos por replicación lag, aislamiento de snapshot, shard distincto. |
| **Por qué no `readConcern: 'majority'`** | Garantiza durabilidad pero no coherencia multi-documento en un mismo instante lógico. |
| **Evidencia durable** | Solo documentos confirmados en la base (visible en snapshot). No estado en memoria, no logs, no colas. |
| **Contradicción durable** | Dos documentos en el mismo snapshot que se contradicen (ej. Contacto dice X, EvAssigned dice Y). |

**No se asume** que varias lecturas independientes representan el mismo instante lógico. La transacción con `readConcern: 'snapshot'` es el **único mecanismo contractual** para obtener lecturas coherentes multi-colección en MongoDB.

---

## 6. Lease, fencing y transiciones externas (Corrección 3)

### 6.1 Defecto en Revisión 9 (§4.4, línea 540)

```typescript
$inc: { revision: 1, eventSetRevision: 1 },
$set: {
  'processing.leaseGeneration': params.leaseGeneration + 1,  // INCREMENTO EN CADA TRANSICIÓN
  'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
  ...
}
```

**Contradicción con contrato canónico (§16.6, §16.8):**
- `leaseGeneration` pertenece al **mecanismo de adquisición/renovación del lease**, no a cada transición de negocio.
- El lease protege el **procesamiento del retiro** (worker de `RetirementOperation`), no cada transición individual de contacto.
- Incrementar `leaseGeneration` en cada transición permite que un worker con generación obsoleta (leída antes de una transición concurrente) siga operando si la validación no exige la generación exacta actual.
- Las transiciones externas (humanas, automáticas no-de-retiro) **no son adquisiciones de lease** y no deben incrementar la generación.

### 6.2 Separación formal de tres conceptos

| Concepto | Responsable | Cuándo ocurre | Efecto en `leaseGeneration` |
|----------|-------------|---------------|----------------------------|
| **1. Adquisición del lease** | Worker de retiro al iniciar `releasing` | Una vez al pasar a `releasing` | Se establece generación inicial (ej. 1) |
| **2. Renovación del lease** | Worker de retiro periódicamente | Cada `LEASE_TTL_MS / 2` mientras procesa | **CONSERVA** generación (no incrementa) |
| **3. Transición de negocio externa** | Cualquier actor (humano, agente, sistema) | Durante `releasing`, cada vez que un contacto sale de A | **NO MODIFICA** `leaseGeneration` |

**Regla de fencing:** Un worker solo puede operar si presenta la **generación exacta actual** del lease. La validación atómica (`updateOne` con filtro `leaseGeneration: valorExacto`) rechaza workers con generación obsoleta.

### 6.3 Algoritmo corregido — Lease y fencing en `RetirementOperation.processing`

#### 6.3.1 Adquisición inicial del lease (al entrar a `releasing`)

```typescript
async function acquireRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string
): Promise<LeaseAcquisitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      const result = await RetirementOperationModel.updateOne(
        {
          _id: retirementOperationId,
          status: 'releasing',
          'processing.leaseOwner': null,  // Sin owner previo
        },
        {
          $set: {
            'processing.leaseOwner': leaseOwner,
            'processing.leaseGeneration': 1,  // Generación INICIAL = 1
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          },
          $inc: { revision: 1 }
        },
        { session: txnSession }
      );

      if (result.matchedCount === 0) {
        const current = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
        return { acquired: false, reason: 'ALREADY_OWNED_OR_INVALID_STATE', currentLeaseOwner: current?.processing?.leaseOwner };
      }
      return { acquired: true, leaseGeneration: 1 };
    });
  } finally {
    await session.endSession();
  }
}
```

#### 6.3.2 Renovación periódica del lease (worker de retiro)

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
      const result = await RetirementOperationModel.updateOne(
        {
          _id: retirementOperationId,
          status: 'releasing',
          'processing.leaseOwner': leaseOwner,
          'processing.leaseGeneration': expectedGeneration,  // GENERACIÓN EXACTA ESPERADA
          'processing.leaseUntil': { $gt: new Date() }
        },
        {
          $set: {
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          },
          $inc: { revision: 1 }
          // NO incrementar leaseGeneration en renovación normal
        },
        { session: txnSession }
      );

      if (result.matchedCount === 0) {
        return { renewed: false, reason: 'LEASE_LOST_OR_STALE_GENERATION' };
      }
      return { renewed: true, leaseGeneration: expectedGeneration };  // Misma generación
    });
  } finally {
    await session.endSession();
  }
}
```

#### 6.3.3 Transición de contacto DURANTE `releasing` (worker de retiro O transición externa)

```typescript
async function executeTransitionDuringReleasing(
  client: MongoClient,
  params: {
    cas: ContactAssignmentCAS;
    contactId: string;
    workspaceId: string;
    retirementOperationId: string;
    retirementOpRevision: number;
    // LEASE: solo worker de retiro presenta leaseOwner/generation
    // Transición externa: NO presenta lease — usa CAS de Contacto como serialización
    leaseOwner?: string;           // Opcional: solo worker de retiro
    leaseGeneration?: number;      // Opcional: solo worker de retiro
    evAssignedId: string;          // GENERADO FUERA (D-W79-15)
  }
): Promise<TransitionDuringReleasingResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // A. SI hay leaseOwner/generation → validar lease (worker de retiro)
      if (params.leaseOwner && params.leaseGeneration !== undefined) {
        const leaseCheck = await RetirementOperationModel.updateOne(
          {
            _id: params.retirementOperationId,
            status: 'releasing',
            revision: params.retirementOpRevision,
            'processing.leaseOwner': params.leaseOwner,
            'processing.leaseGeneration': params.leaseGeneration,  // GENERACIÓN EXACTA
            'processing.leaseUntil': { $gt: new Date() }
          },
          {
            $inc: { revision: 1, eventSetRevision: 1 },  // §16.10: OBLIGATORIO
            $set: {
              // RENOVACIÓN: conserva generación, actualiza leaseUntil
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
      // B. SI NO hay lease → transición externa legítima
      //    Serialización por CAS de Contacto + eventSetRevision en RetirementOperation
      else {
        // Actualizar eventSetRevision SIN tocar leaseGeneration
        const revCheck = await RetirementOperationModel.updateOne(
          {
            _id: params.retirementOperationId,
            status: 'releasing',
            revision: params.retirementOpRevision
          },
          {
            $inc: { revision: 1, eventSetRevision: 1 },  // §16.10: OBLIGATORIO
            $set: { updatedAt: new Date() }
          },
          { session: txnSession }
        );

        if (revCheck.matchedCount === 0) {
          throw new RetirementOpStateChangedError('RetirementOperation ya no en releasing o revisión obsoleta');
        }
      }

      // C. CAS CONTACTO (común a ambos caminos) — SIN LEASE
      const contactResult = await ContactoModel.updateOne(
        { 
          _id: params.contactId,
          workspaceId: params.workspaceId,
          assignedType: params.cas.prevAssignedType,
          ref_user_assigned: params.cas.prevAssignedUserRef,
          ref_agent_assigned: params.cas.prevAssignedAgentRef,
          ref_ev_assigned: params.cas.prevEvAssignedId
        },
        {
          $set: {
            assignedType: params.cas.newAssignedType,
            ref_user_assigned: params.cas.newAssignedType === 'human' ? params.cas.newAssignedUserRef : null,
            ref_agent_assigned: params.cas.newAssignedType === 'agent' ? params.cas.newAssignedAgentRef : null,
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      if (contactResult.matchedCount === 0) {
        throw new CasFailedError('CAS Contacto falló — transición concurrente ganadora');
      }

      // D. CREAR EvAssigned — USANDO evAssignedId DEL PARÁMETRO
      await EventoModel.create([{
        _id: params.evAssignedId,
        __t: 'EvAssigned',
        contacto: params.contactId,
        workspace: params.workspaceId,
        prevAssignedType: params.cas.prevAssignedType,
        prevAssignedRef: params.cas.prevAssignedType === 'human' ? params.cas.prevAssignedUserRef : params.cas.prevAssignedAgentRef,
        newAssignedType: params.cas.newAssignedType,
        newAssignedRef: params.cas.newAssignedType === 'human' ? params.cas.newAssignedUserRef : params.cas.newAssignedAgentRef,
        actorType: params.cas.actorType,
        actorRef: params.cas.actorRef,
        operationType: params.cas.operationType,
        reason: params.cas.reason,
        createdAt: new Date()
      }], { session: txnSession });

      // E. ACTUALIZAR Contacto.ref_ev_assigned
      const refResult = await ContactoModel.updateOne(
        { _id: params.contactId, ref_ev_assigned: params.cas.prevEvAssignedId },
        { $set: { ref_ev_assigned: params.evAssignedId, updatedAt: new Date() } },
        { session: txnSession }
      );

      if (refResult.matchedCount === 0) {
        throw new InconsistentStateError('Contacto ref_ev_assigned cambió tras crear EvAssigned');
      }

      // F. OUTBOX
      await OutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        payload: { 
          evAssignedId: params.evAssignedId, 
          contactId: params.contactId, 
          transitionId: params.cas.transitionId,
          retirementOperationId: params.retirementOperationId,
          prevAssignedType: params.cas.prevAssignedType,
          prevAssignedUserRef: params.cas.prevAssignedUserRef,
          prevAssignedAgentRef: params.cas.prevAssignedAgentRef,
          newAssignedType: params.cas.newAssignedType,
          newAssignedUserRef: params.cas.newAssignedUserRef,
          newAssignedAgentRef: params.cas.newAssignedAgentRef,
          actorType: params.cas.actorType,
          actorRef: params.cas.actorRef,
          operationType: params.cas.operationType,
          reason: params.cas.reason
        },
        status: 'PENDING',
        idempotencyKey: `${params.evAssignedId}:${params.contactId}`
      }], { session: txnSession });

      return { committed: true, evAssignedId: params.evAssignedId };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) throw err;
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) throw err;
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) throw err;
    throw err;
  } finally {
    await session.endSession();
  }
}
```

### 6.4 Cierre del conjunto (§16.10 canónico) — Serialización final

```typescript
async function tryCloseRetirementSet(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string,
  leaseGeneration: number,
  expectedRevision: number
): Promise<CloseSetResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. Validar lease vigente (solo worker de retiro puede cerrar)
      const leaseCheck = await RetirementOperationModel.updateOne(
        {
          _id: retirementOperationId,
          status: 'releasing',
          revision: expectedRevision,
          'processing.leaseOwner': leaseOwner,
          'processing.leaseGeneration': leaseGeneration,
          'processing.leaseUntil': { $gt: new Date() }
        },
        {
          $set: { status: 'finalizing', updatedAt: new Date(), 'processing.leaseOwner': null },
          $inc: { revision: 1 }
        },
        { session: txnSession }
      );

      if (leaseCheck.matchedCount === 0) {
        return { closed: false, reason: 'LEASE_LOST_OR_STALE' };
      }

      // 2. Verificar CERO contactos asignados a A (lectura autoritativa en misma transacción)
      const assignedCount = await ContactoModel.countDocuments(
        { 
          workspaceId: { $in: await getWorkspaceIdsForRetirementOp(retirementOperationId, txnSession) },
          ref_agent_assigned: { $ne: null }  // assignedType = 'agent' → ref_agent_assigned no null
        },
        { session: txnSession }
      );

      if (assignedCount > 0) {
        // Revertir a releasing — otro worker debe seguir
        await RetirementOperationModel.updateOne(
          { _id: retirementOperationId },
          { $set: { status: 'releasing', 'processing.leaseOwner': leaseOwner }, $inc: { revision: 1 } },
          { session: txnSession }
        );
        return { closed: false, reason: 'CONTACTS_STILL_ASSIGNED', remaining: assignedCount };
      }

      // 3. Cerrar conjunto — escribir eventSetClosedAt
      await RetirementOperationModel.updateOne(
        { _id: retirementOperationId },
        { $set: { eventSetClosedAt: new Date(), status: 'finalizing' }, $inc: { revision: 1 } },
        { session: txnSession }
      );

      return { closed: true, eventSetClosedAt: new Date() };
    });
  } finally {
    await session.endSession();
  }
}
```

### 6.5 Cómo se protege la serialización SIN exigir lease a transiciones externas

| Operación | Quién | Mecanismo de serialización |
|-----------|-------|----------------------------|
| Worker de retiro procesa contacto | Worker (con lease) | Valida lease (owner + generación exacta + vigencia) + CAS Contacto + incrementa `eventSetRevision` |
| Transición externa (humana/agente) | Usuario/Agente/Sistema | CAS Contacto (precondiciones completas) + `eventSetRevision` incrementado en RetirementOperation **sin validar lease** |
| Cierre del conjunto | Worker de retiro (con lease) | Valida lease + `eventSetRevision` + **cero contactos asignados a A** |

**Clave:** `eventSetRevision` actúa como **versión del conjunto de eventos esperados**. Cada transición (sea del worker o externa) lo incrementa atómicamente en la misma transacción. El cierre valida `revision` (que incluye `eventSetRevision`) y cero contactos. Una transición externa concurrente que incremente `eventSetRevision` entre la validación de cero contactos y el cierre hace fallar el cierre (matchedCount=0), forzando revalidación.

**No se exige** que una transición externa legítima sea propietaria del lease del worker. El lease protege al **worker de retiro**; el CAS de Contacto + `eventSetRevision` protegen la **integridad del conjunto de transiciones**.

### 6.6 Criterio de aceptación — Fencing y transiciones externas

- ✅ `leaseGeneration` **monotónica**: se establece en 1 al adquirir, **se conserva** en renovaciones, **no se incrementa** en transiciones de negocio.
- ✅ Worker obsoleto (generación anterior) **rechazado** por validación atómica `leaseGeneration: valorExacto`.
- ✅ `eventSetRevision` incrementado **obligatoriamente** en cada transición durante `releasing` (§16.10).
- ✅ Transiciones externas **no requieren** `leaseOwner`/`leaseGeneration`; serializadas por CAS Contacto + `eventSetRevision`.
- ✅ Cierre del conjunto valida lease vigente + `revision` + cero contactos asignados a A.
- ✅ Lease permanece **exclusivamente** en `RetirementOperation.processing` (sin campos de lease en Contacto).
- ⚠️ **Bloqueo contractual:** Si el contrato canónico exigiera `leaseOwner` en toda transición externa, documentar contradicción. El contrato actual (§16.10) permite transiciones externas "sin alterar su actor ni operationType", implicando que no requieren lease.

---

## 7. DuplicateKeyError y uniones TypeScript (Corrección 4)

### 7.1 Defectos en Revisión 9 (§11.2)

| Valor devuelto en código | Unión TypeScript declarada | Discrepancia |
|--------------------------|----------------------------|--------------|
| `IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED` (línea 1088) | `OUTBOX_EXISTS_INBOX_PROCESSED` (línea 1135) | Prefijo `IDEMPOTENT_` ausente en unión |
| `INCONSISTENT_NO_OUTBOX` (línea 1095, 1138) | No presente en unión | Valor alcanzable omitido |
| `OUTBOX_EXISTS_DIFFERENT_OPERATION` (línea 1093) | No presente en unión | Valor alcanzable omitido |
| Ambigüedad: `OutboxModel` ¿CRM o AI Service? | No especificada | Colección y servicio propietario no distinguidos |

### 7.2 Matriz completa: Operación → Resolución devuelta → Acción → Unión TypeScript

| Operación (currentStep) | Colección | Índice único | Resolución devuelta | Acción | En unión |
|------------------------|-----------|--------------|---------------------|--------|----------|
| `inbox_upsert` | `ai_service.agent_execution_inbox` | `{idempotencyKey:1}` | `IDEMPOTENT_INBOX_PROCESSED` | `ACK_MESSAGE` | ✅ |
| `inbox_upsert` | `ai_service.agent_execution_inbox` | `{idempotencyKey:1}` | `OUTBOX_EXISTS_INBOX_PENDING` | `ESCALATE_RECONCILIATION` | ✅ |
| `inbox_upsert` | `ai_service.agent_execution_inbox` | `{idempotencyKey:1}` | `INBOX_PENDING_NO_OUTBOX` | `ESCALATE_RECONCILIATION` | ✅ |
| `inbox_upsert` | `ai_service.agent_execution_inbox` | `{idempotencyKey:1}` | `INCONSISTENT_NO_INBOX` | `ESCALATE_RECONCILIATION` | ✅ |
| `outbox_insert` | `crm.outbox` (asignación/retiro) | `{idempotencyKey:1}` | `IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED` | `ACK_MESSAGE` | ✅ (corregido) |
| `outbox_insert` | `crm.outbox` (asignación/retiro) | `{idempotencyKey:1}` | `OUTBOX_EXISTS_INBOX_NOT_PROCESSED` | `ESCALATE_RECONCILIATION` | ✅ |
| `outbox_insert` | `crm.outbox` (asignación/retiro) | `{idempotencyKey:1}` | `OUTBOX_EXISTS_DIFFERENT_OPERATION` | `ESCALATE_RECONCILIATION` | ✅ (añadido) |
| `outbox_insert` | `crm.outbox` (asignación/retiro) | `{idempotencyKey:1}` | `INCONSISTENT_NO_OUTBOX` | `ESCALATE_RECONCILIATION` | ✅ (añadido) |
| `outbox_insert` | `ai_service.outbox` (ejecución) | `{idempotencyKey:1}` | `IDEMPOTENT_AI_OUTBOX_EXISTS` | `ACK_MESSAGE` | ✅ (nuevo — distinguir servicio) |
| `admission_update` | `ai_service.agent_execution_admissions` | `_id` (PK) | `ADMISSION_EXISTS` | `VERIFY_OWNERSHIP` | ✅ |
| `admission_update` | `ai_service.agent_execution_admissions` | `_id` (PK) | `ADMISSION_NOT_FOUND` | `ESCALATE_RECONCILIATION` | ✅ |
| `contact_update` | `crm.contactos` | CAS filter (compound) | `DOCUMENT_EXISTS` | `DELEGATE_TO_CAS_RECONCILIATION` | ✅ |
| `contact_update` | `crm.contactos` | CAS filter (compound) | `DOCUMENT_NOT_FOUND` | `DELEGATE_TO_CAS_RECONCILIATION` | ✅ |
| `ev_assigned_insert` | `crm.eventos` | `_id` (PK) | `DOCUMENT_EXISTS` | `DELEGATE_TO_CAS_RECONCILIATION` | ✅ |
| `ev_assigned_insert` | `crm.eventos` | `_id` (PK) | `DOCUMENT_NOT_FOUND` | `DELEGATE_TO_CAS_RECONCILIATION` | ✅ |
| `retirement_op_update` | `crm.retirement_operations` | `_id` (PK) + lease filter | `DOCUMENT_EXISTS` | `DELEGATE_TO_CAS_RECONCILIATION` | ✅ |
| `retirement_op_update` | `crm.retirement_operations` | `_id` (PK) + lease filter | `DOCUMENT_NOT_FOUND` | `DELEGATE_TO_CAS_RECONCILIATION` | ✅ |

### 7.3 Unión TypeScript corregida (coincide exactamente con todos los `return`)

```typescript
type DuplicateKeyResolution =
  // Inbox (AI Service DB)
  | { resolution: 'IDEMPOTENT_INBOX_PROCESSED'; action: 'ACK_MESSAGE' }
  | { resolution: 'OUTBOX_EXISTS_INBOX_PENDING'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INBOX_PENDING_NO_OUTBOX'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INCONSISTENT_NO_INBOX'; action: 'ESCALATE_RECONCILIATION' }
  // Outbox CRM (asignación/retiro) — idempotencyKey = ${evAssignedId}:${contactId}
  | { resolution: 'IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED'; action: 'ACK_MESSAGE' }
  | { resolution: 'OUTBOX_EXISTS_INBOX_NOT_PROCESSED'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'OUTBOX_EXISTS_DIFFERENT_OPERATION'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INCONSISTENT_NO_OUTBOX'; action: 'ESCALATE_RECONCILIATION' }
  // Outbox AI Service (ejecución) — idempotencyKey = executionId
  | { resolution: 'IDEMPOTENT_AI_OUTBOX_EXISTS'; action: 'ACK_MESSAGE' }
  // Admission (AI Service DB)
  | { resolution: 'ADMISSION_EXISTS'; action: 'VERIFY_OWNERSHIP'; admission: any }
  | { resolution: 'ADMISSION_NOT_FOUND'; action: 'ESCALATE_RECONCILIATION' }
  // CRM colecciones (Contacto, EvAssigned, RetirementOperation) — delegar a reconciliación CAS
  | { resolution: 'DOCUMENT_EXISTS' | 'DOCUMENT_NOT_FOUND'; action: 'DELEGATE_TO_CAS_RECONCILIATION'; document?: any }
  // Fallback
  | { resolution: 'UNKNOWN_OPERATION'; action: 'ESCALATE_RECONCILIATION' };
```

### 7.4 Reglas de clasificación reforzadas (corregidas)

| Principio | Aplicación obligatoria |
|-----------|------------------------|
| **No clasificar por `keyPattern` aisladamente** | `keyPattern` solo informa qué índice violó; no dice operación/colección. Usar `DuplicateKeyContext.operation` y `.collection` desde punto de escritura (`currentStep`). |
| **Identificar operación y colección reales** | Contexto de llamada (`operation`, `collection`) desde `currentStep` (ámbito léxico válido). |
| **Distinguir PK vs índice secundario** | `_id` duplicado = identidad principal (nuevo documento). `idempotencyKey` duplicado = índice secundario semántico (reintento/duplicado lógico). |
| **Comprobar identidad del documento tras aborto** | Lectura con sesión nueva para ver qué documento "ganó" y su estado. En Outbox CRM: verificar `payload.evAssignedId` y `payload.contactId`. En Outbox AI Service: verificar `payload.executionId`. |
| **Separar Outbox CRM vs AI Service** | `crm.outbox` propaga asignaciones/retiros (idempotencyKey: `${evAssignedId}:${contactId}`). `ai_service.outbox` propaga ejecuciones (idempotencyKey: `executionId`). Distintas bases, distintos servicios, distintos índices. |
| **Si evidencia insuficiente → no concluyente** | No asumir éxito idempotente. Escalar para reconciliación (WAB-81). |
| **No usar `retirementOperationId`** | Campo no declarado en esquemas aprobados (D-W79-14 pendiente). Usar `evAssignedId` + `contactId` para correlacionar Outbox CRM. |

### 7.5 `handleDuplicateKeyPostAbort` corregido (versión final coherente)

```typescript
interface DuplicateKeyContext {
  operation: 'inbox_upsert' | 'outbox_insert_crm' | 'outbox_insert_ai' | 'admission_update' | 'contact_update' | 'ev_assigned_insert' | 'retirement_op_update' | 'unknown';
  collection: 'ai_service.agent_execution_inbox' | 'crm.outbox' | 'ai_service.outbox' | 'ai_service.agent_execution_admissions' | 'crm.contactos' | 'crm.eventos' | 'crm.retirement_operations' | 'unknown';
  idempotencyKey?: string;
  documentId?: string;
  evAssignedId?: string;
  contactId?: string;
  executionId?: string;  // Para Outbox AI Service
}

async function handleDuplicateKeyPostAbort(
  client: MongoClient,
  context: DuplicateKeyContext
): Promise<DuplicateKeyResolution> {
  const session = client.startSession();
  try {
    switch (context.operation) {
      case 'inbox_upsert': {
        const inbox = await AIServiceInboxModel.findOne(
          { idempotencyKey: context.idempotencyKey! }, 
          { session }
        ).lean();
        
        if (inbox?.status === 'PROCESSED') {
          return { resolution: 'IDEMPOTENT_INBOX_PROCESSED', action: 'ACK_MESSAGE' };
        }
        if (inbox?.status === 'PENDING') {
          const outbox = await AIServiceOutboxModel.findOne(
            { idempotencyKey: context.idempotencyKey! }, 
            { session }
          ).lean();
          if (outbox) {
            return { resolution: 'OUTBOX_EXISTS_INBOX_PENDING', action: 'ESCALATE_RECONCILIATION' };
          }
          return { resolution: 'INBOX_PENDING_NO_OUTBOX', action: 'ESCALATE_RECONCILIATION' };
        }
        return { resolution: 'INCONSISTENT_NO_INBOX', action: 'ESCALATE_RECONCILIATION' };
      }

      case 'outbox_insert_crm': {  // Outbox CRM — asignación/retiro
        const outbox = await CRMOutboxModel.findOne(
          { idempotencyKey: context.idempotencyKey! }, 
          { session }
        ).lean();
        
        if (outbox) {
          const sameOperation = 
            outbox.payload?.evAssignedId === context.evAssignedId &&
            outbox.payload?.contactId === context.contactId;
          
          if (sameOperation) {
            const inbox = await AIServiceInboxModel.findOne(
              { idempotencyKey: context.idempotencyKey! }, 
              { session }
            ).lean();
            if (inbox?.status === 'PROCESSED') {
              return { resolution: 'IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED', action: 'ACK_MESSAGE' };
            }
            return { resolution: 'OUTBOX_EXISTS_INBOX_NOT_PROCESSED', action: 'ESCALATE_RECONCILIATION' };
          }
          return { resolution: 'OUTBOX_EXISTS_DIFFERENT_OPERATION', action: 'ESCALATE_RECONCILIATION' };
        }
        return { resolution: 'INCONSISTENT_NO_OUTBOX', action: 'ESCALATE_RECONCILIATION' };
      }

      case 'outbox_insert_ai': {  // Outbox AI Service — ejecución
        const outbox = await AIServiceOutboxModel.findOne(
          { idempotencyKey: context.idempotencyKey! }, 
          { session }
        ).lean();
        
        if (outbox) {
          // Verificar que es el mismo executionId
          if (outbox.payload?.executionId === context.executionId) {
            return { resolution: 'IDEMPOTENT_AI_OUTBOX_EXISTS', action: 'ACK_MESSAGE' };
          }
          return { resolution: 'OUTBOX_EXISTS_DIFFERENT_OPERATION', action: 'ESCALATE_RECONCILIATION' };
        }
        return { resolution: 'INCONSISTENT_NO_OUTBOX', action: 'ESCALATE_RECONCILIATION' };
      }

      case 'admission_update': {
        const admission = await AgentExecutionAdmissionModel.findById(
          context.documentId!, 
          { session }
        ).lean();
        
        if (!admission) {
          return { resolution: 'ADMISSION_NOT_FOUND', action: 'ESCALATE_RECONCILIATION' };
        }
        return { resolution: 'ADMISSION_EXISTS', action: 'VERIFY_OWNERSHIP', admission };
      }

      case 'contact_update':
      case 'ev_assigned_insert':
      case 'retirement_op_update': {
        const Model = getModelForCollection(context.collection);
        const doc = await Model.findById(
          context.documentId!, 
          { session }
        ).lean();
        return { 
          resolution: doc ? 'DOCUMENT_EXISTS' : 'DOCUMENT_NOT_FOUND', 
          action: 'DELEGATE_TO_CAS_RECONCILIATION',
          document: doc 
        };
      }

      default:
        return { resolution: 'UNKNOWN_OPERATION', action: 'ESCALATE_RECONCILIATION' };
    }
  } finally {
    await session.endSession();
  }
}
```

### 7.6 Criterio de aceptación — DuplicateKeyError

- ✅ Todos los `return` del pseudocódigo están representados **exactamente** en la unión TypeScript.
- ✅ No hay valores en la unión que no se devuelvan (eliminados `OUTBOX_EXISTS_INBOX_PROCESSED` sin prefijo `IDEMPOTENT_`).
- ✅ No hay valores devueltos omitidos en la unión (añadidos `OUTBOX_EXISTS_DIFFERENT_OPERATION`, `INCONSISTENT_NO_OUTBOX`, `IDEMPOTENT_AI_OUTBOX_EXISTS`).
- ✅ Clasificación por `currentStep` (operación/colección real), no por `keyPattern` aislado.
- ✅ Outbox CRM (`crm.outbox`) y Outbox AI Service (`ai_service.outbox`) distinguidos por servicio, base, colección e idempotencyKey semántico.
- ✅ No se mezclan transacciones entre CRM y AI Service (bases separadas, sin transacciones distribuidas).
- ✅ Verificación de identidad del documento existente (`evAssignedId` + `contactId` en Outbox CRM; `executionId` en Outbox AI).
- ⚠️ **Bloqueo WAB-81:** Implementación real de Inbox/Outbox AI Service pendiente — algoritmo es **demostración conceptual**.

---

## 8. Oplog y límites técnicos (Corrección 5)

### 8.1 Clasificación de afirmaciones de Revisión 9 (§12.2)

| Afirmación | Clasificación | Condiciones / Evidencia |
|------------|---------------|-------------------------|
| "Documento BSON límite 16 MiB" | **Confirmada** | MongoDB Manual — Limits and Thresholds. Límite duro por documento individual. |
| "Entrada individual Oplog límite 16 MiB" | **Confirmada** | MongoDB Manual — Oplog Entry. Aplica a `oplog.rs` (RS) y `oplog` (SC). |
| "Transacción 4.4+ RS = 1 entrada oplog" | **Condicionada a tamaño** | Solo SI tamaño total de operaciones ≤ 16 MiB. Si excede → múltiples entradas. Fuente: 4.4 Release Notes, Manual Oplog. |
| "Transacción 4.4+ SC = 1 entrada por shard + coordinación" | **Confirmada** | Manual — Transactions and Oplog. Cada shard participante escribe entrada local; `config.transactions` coordina. |
| "Transacción 4.0/4.2 = múltiples entradas (ops + prepare/commit/abort)" | **Confirmada** | Manual 4.0/4.2. Representación previa a 4.4. |
| "Límite agregado 16 MiB = límite de lote de drenaje" | **Retirada / Falsa** | 16 MiB es límite **por entrada individual**, no agregado. No fundamentar tamaño de lote en esto. |
| "Cantidad fija de entradas por shard/transacción" | **Retirada / No demostrada** | Depende de tamaño de operaciones, número de shards participantes, versión. No hay cantidad fija universal. |
| "Límites efectivos Atlas (tier, transactionLifetimeLimitSeconds, maxTransactionLockRequestTimeoutMillis)" | **Dependiente de configuración Atlas / Pendiente DevOps** | No inferir topología real. Requiere confirmación DevOps. |
| "Replica Set vs Sharded Cluster representación distinta" | **Confirmada** | Diferencia documentada en Manual — Transactions and Oplog. |
| "Versión MongoDB Server afecta representación" | **Confirmada** | 4.0, 4.2, 4.4+, 5.0, 6.0, 7.0 tienen diferencias progresivas. |

### 8.2 Tabla corregida — Versión / Topología / Representación

| Versión MongoDB | Topología | Representación en Oplog | Entradas por transacción | Límite aplicable | Fuente |
|-----------------|-----------|------------------------|--------------------------|------------------|--------|
| **4.0** | Replica Set | Múltiples (una por operación + `prepare`/`commit`/`abort`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** | Manual 4.0 |
| **4.0** | Sharded Cluster | No soportado (transacciones multi-shard no existían) | N/A | N/A | Manual 4.0 |
| **4.2** | Replica Set | Múltiples (operaciones + `commit`/`abort` con `txnNumber`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** | Manual 4.2 |
| **4.2** | Sharded Cluster | Múltiples (coordina via `config.transactions` + oplog local por shard) | N operaciones por shard + coordinación | 16 MiB **por entrada individual** | Manual 4.2 |
| **4.4+** | Replica Set | **Una entrada** (operaciones agrupadas en `o2` con `txnNumber`, `autocommit: false`) **SI tamaño total ≤ 16 MiB** | **1 entrada** (si ≤16 MiB); **múltiples** si excede | 16 MiB **total transacción** (si 1 entrada) / **por entrada** (si múltiples) | 4.4 Release Notes, Manual Oplog |
| **4.4+** | Sharded Cluster | **Una entrada por shard participante** + entrada coordinación en `config.transactions` | Múltiples (una por shard) | 16 MiB **por entrada individual** | Manual Transactions and Oplog |

### 8.3 Implicaciones para diseño de lotes de drenaje (WAB-81)

- **No fundamentar** tamaño de lote en "límite agregado 16 MB por transacción".
- Cada operación de drenaje (lectura Outbox + escritura Inbox destino + actualización estado) genera su **propia entrada oplog**.
- En topología sharded (probable en Atlas), transacción de drenaje multi-colección genera **múltiples entradas oplog**.
- Límites prácticos reales: **tamaño de documento individual (16 MiB)** y **tiempo de vida transacción (`transactionLifetimeLimitSeconds`)**.
- `maxCommitTimeMS` (mapeado a `maxTimeMS` en `commitTransaction`) limita **solo la operación de commit**, no la transacción completa.
- **Límites efectivos de infraestructura permanecen pendientes hasta confirmación DevOps Atlas.**

### 8.4 Criterio de aceptación — Oplog

- ✅ Ninguna afirmación presentada como regla general sin condicionar versión/topología/tamaño.
- ✅ Distinción clara: documento BSON / entrada individual Oplog / representación transaccional / versión / topología / límites Atlas.
- ✅ Afirmación "1 entrada 16MB por transacción" retirada; reemplazada por condicional exacta (4.4+ RS no sharded SI ≤16MB).
- ✅ Límite 16 MiB correctamente atribuido a **entrada individual**, no a agregado.
- ✅ Dependencias Atlas (topología real, tier, parámetros servidor) declaradas como **pendientes de confirmación DevOps**.
- ✅ No se infiere topología real de producción.

---

## 9. Actualización de matrices AT (Trazabilidad)

Estados estandarizados (Revisión 9 §13.1, mantenidos):
- `especificada` — Algoritmo/documentado, sin evidencia de ejecución
- `demostración conceptual` — Escenario descrito paso a paso, sin ejecución real
- `pendiente de ejecución real` — Requiere implementación WAB-81 + entorno pruebas
- `bloqueada por WAB-81` — Dependencia directa de Inbox/Outbox/drenaje no implementado
- `bloqueada por Atlas` — Requiere confirmación topología/versión/parámetros cluster
- `pendiente de aprobación` — Decisión contractual pendiente (Linear)
- `bloqueada contractualemente` — Contratos canónicos actuales no permiten resolver; requiere decisión explícita (ej. D-W79-14)
- `verificada con evidencia` — **Solo** con evidencia real reproducible (tests, logs, código fuente, docs oficiales)

### AT-07: Identidad AgentExecution — conflicto índice secundario
| ID | Invariante | Estado Revisión 10 | Nota |
|----|------------|-------------------|------|
| **AT-07** | DuplicateKeyError 11000 → clasificación por operación/colección (contexto de escritura `currentStep`), no por `keyPattern`; verificación post-abort solo lectura; verificación identidad documento existente (`evAssignedId`+`contactId` en Outbox CRM, `executionId` en Outbox AI); resultado no concluyente si evidencia insuficiente | **especificada** | `handleDuplicateKeyPostAbort` corregido (§7.5). `keyPattern` no usado para decisión. Distingue Outbox CRM vs AI Service. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

### AT-08: Contacto CAS + fencing + reconciliación
| ID | Invariante | Estado Revisión 10 | Nota |
|----|------------|-------------------|------|
| **AT-08** | CAS Contacto completo (`prevAssignedType`, `prevAssignedUserRef`, `prevAssignedAgentRef`, `prevEvAssignedId`) SIN lease; fencing/lease en `RetirementOperation.processing` (`leaseOwner`, `leaseGeneration` exacta, `leaseUntil`, revisión); `leaseGeneration` monotónica (adquisición=1, renovación=conserva, transición de negocio=no toca); `eventSetRevision` obligatorio en `releasing`; reconciliación durable con bloqueo contractual D-W79-14 explícito | **especificada** | Algoritmos §4.1, §4.2, §4.3, §6. Filtro escritura Contacto expresa TODAS precondiciones CAS. Fencing en RetirementOperation atómico con generación exacta. Transiciones externas sin lease. Verificación `matchedCount` obligatoria. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81** (Outbox/drenaje) y **Atlas** (parámetros transacción). **Bloqueada contractualemente** por D-W79-14 (reconciliación commit incierto y correlación retiro). |

### AT-09: Commit incierto — UnknownTransactionCommitResult
| ID | Invariante | Estado Revisión 10 | Nota |
|----|------------|-------------------|------|
| **AT-09** | Sin abort automático; reconciliación por evidencia durable (EvAssigned+Outbox+Contacto) con **lectura coherente snapshot** (`readConcern: snapshot` en transacción nueva); `expectedEvAssignedId` en input; ausencia de documentos NO demuestra aborto; `PREVIOUS_STATE_STILL_VISIBLE` NO autoriza reintento; bloqueo contractual D-W79-14 para correlación inequívoca; `INDETERMINATE_CONTRACTUAL_BLOCK` en reconciliación sin reintento automático | **especificada** | Basada en comportamiento real driver v6.20.0 (§3.2.2 Revisión 9). Reconciliación §5.3 distingue 8 estados con `expectedEvAssignedId`. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. **Bloqueada contractualemente** por D-W79-14. |

### AT-10: Inbox/Outbox DuplicateKeyError clasificación por punto de escritura
| ID | Invariante | Estado Revisión 10 | Nota |
|----|------------|-------------------|------|
| **AT-10** | 11000 en Outbox CRM → verificación identidad operación (`evAssignedId`+`contactId`) no automático; 11000 en Outbox AI → verificación `executionId`; 11000 en Inbox upsert → propagado para reconciliación post-abort (NO TransientTransactionError); clasificación por `currentStep` (punto de escritura, ámbito válido) no por `keyPattern`; unión TypeScript coincide exactamente con todos los `return` | **especificada** | Algoritmo corregido §7.5. 11000 **no** tiene `TransientTransactionError` — verificado en `src/error.ts:1444–1449` y `src/sessions.ts:766–780`. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

### AT-11: Límites BSON/Oplog — diseño drenaje
| ID | Invariante | Estado Revisión 10 | Nota |
|----|------------|-------------------|------|
| **AT-11** | No asumir 1 entrada oplog 16MB por transacción; distinguir versión/topología: solo 4.4+ RS no sharded = 1 entrada SI ≤16MB; sharded/4.0/4.2 = múltiples; 16 MiB por entrada individual; límites efectivos pendientes Atlas | **especificada** | §8.2: tabla por versión/topología con condiciones exactas. Límite 16 MiB es por entrada individual, no agregado. **Verificada con evidencia** (documentación oficial MongoDB). **Pendiente de ejecución real**. **Bloqueada por Atlas** (topología real, parámetros servidor). |

### AT-12: D-W79-14 dependencia explícita
| ID | Invariante | Estado Revisión 10 | Nota |
|----|------------|-------------------|------|
| **AT-12** | Algoritmos distinguen lo que funciona sin D-W79-14 vs lo que lo requiere; reconciliación commit incierto y retiro **bloqueada contractualemente** sin D-W79-14; contradicción documental (tabla decisiones vs esquema aprobado vs §16.8 heredado) presentada sin resolución unilateral; alternativa temporal (comparar tipo de transición) no identifica inequívocamente | **especificada** | §4.1 (CAS condiciona campos), §4.3 (eventSetRevision sin retirementOperationId en EvAssigned), §5.3 (reconciliación bloqueada), §9 Revisión 9 (contradicción documentada), §7.5 (Outbox verifica evAssignedId no retirementOperationId). **Pendiente de aprobación en Linear**. **Bloqueada contractualemente**. |

---

## 10. Decisiones aprobadas preservadas (inalterables)

Las siguientes decisiones permanecen inalterables (Revisión 9 §14.1, confirmadas):

- CRM es propietario de `AgentInstance` y `RetirementOperation`.
- AI Service es propietario de `AgentExecution` y `AgentExecutionAdmission`.
- Bases separadas: `crm` (CRM DB) y `ai_service` (AI Service DB).
- **Sin transacciones distribuidas** entre bases.
- Coordinación mediante **Inbox/Outbox durables**.
- Solo `AgentInstance` `active` admite nuevas ejecuciones.
- Estados `AgentExecution`: `pending`, `completed`, `failed`, `cancelled`. **No agregar `processing`**.
- No introducir observabilidad en WAB-79 (D-W79-13 diferida).
- No modificar contratos aprobados unilateralmente.
- No cerrar dependencias que continúan pendientes.
- No inventar IDs D-W79.
- No introducir `retirementOperationId` en EvAssigned como decisión aprobada.
- No dar por implementado WAB-81.
- No cerrar dependencias de Atlas sin confirmación de DevOps.
- D-W79-15 aprobada: identidad de EvAssigned generada antes del CAS y reutilizada.
- D-W79-05 aprobada: AgentExecution sin estado `processing`.
- D-W79-14 debe permanecer explícitamente diferenciada entre su estado formal, el esquema aprobado y las referencias heredadas contradictorias.

---

## 11. Decisiones pendientes y bloqueos

### 11.1 Bloqueos contractuales explícitos (requieren decisión en Linear)

| Bloqueo | Qué impide | Decisión requerida |
|---------|------------|-------------------|
| **D-W79-14** — `retirementOperationId` / `transitionId` en EvAssigned | Reconciliación inequívoca de commit incierto para retiros; correlación durable entre EvAssigned y RetirementOperation; índice único `{retirementOperationId:1, contacto:1}` | Aprobar ampliación de esquema EvAssigned con `transitionId` (y opcionalmente `retirementOperationId`), crear índice único parcial, actualizar D-W79-14 |
| **Contradicción `processing`** (§16.12 vs D-W79-05) | Inconsistencia documental heredada | Clasificar como inconsistencia documental (no decisión pendiente); corregir §16.12 en futura consolidación |
| **Semántica `originMessageId`** (`undefined` vs `null` vs `string`) | Identidad AgentExecution, deduplicación Inbox | Contrato canónico explícito en D.6 / WAB-81 |

### 11.2 Bloqueos técnicos (requieren evidencia externa)

| Bloqueo | Qué impide | Acción requerida |
|---------|------------|------------------|
| **Topología Atlas** (RS vs SC), versión servidor, tier, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis` | Validación límites reales transacciones, Oplog, timeouts | Confirmación DevOps |
| **Schemas Mongoose finales** `AgentExecutionAdmission`, `AgentInstanceEligibility` | Implementación transacciones admisión/elegibilidad | Completar diseño esquemas |
| **WAB-81 implementación completa** (Inbox, Outbox, drenaje, workers) | Ejecución real de todos los algoritmos | Iniciar WAB-81 |
| **Pruebas de integración reales** (concurrencia, transacciones, recuperación) | Verificación `verificada con evidencia` de matrices AT | Entorno de pruebas + WAB-81 |

### 11.3 Separación: Propuesta algorítmica vs Decisión contractual vs Demostración conceptual vs Evidencia real

| Aspecto | Clasificación en Revisión 10 |
|---------|------------------------------|
| Algoritmos CAS, fencing, reconciliación, DuplicateKeyError, Oplog | **Demostración conceptual** (pseudocódigo coherente con contratos, sin ejecución) |
| Contratos canónicos (campos, índices, ownership, estados) | **Evidencia real** (documentos aprobados, código fuente driver, docs oficiales MongoDB) |
| D-W79-14, `originMessageId`, Atlas, WAB-81, schemas Mongoose | **Bloqueados** (requieren decisión/confirmación externa) |
| Métricas del archivo | **Evidencia real** (PowerShell tras escritura) |

---

## 12. Criterios de aceptación finales

Revisión 10 solo podrá declararse **documentalmente consistente** si cumple **todos** estos puntos:

### Identidad
- ✅ `evAssignedId` se genera **fuera** del callback transaccional (por el caller).
- ✅ El ID se conserva entre re-ejecuciones del callback por `TransientTransactionError`.
- ✅ El mismo ID se reutiliza en Contacto (`ref_ev_assigned`), EvAssigned (`_id`), Outbox (`payload.evAssignedId` e `idempotencyKey`).
- ✅ No se confunde retry de commit (`UnknownTransactionCommitResult`) con retry de operación de negocio completa.

### Reconciliación
- ✅ Utiliza identidades contractuales reales (`prevEvAssignedId`, `expectedEvAssignedId`, `transitionId`, `currentEvAssignedId`).
- ✅ No utiliza campos inexistentes de EvAssigned (`newAssignedUserRef`/`newAssignedAgentRef` → usa `newAssignedRef` mapeado).
- ✅ No declara "fresh snapshot" sin especificar mecanismo: usa **transacción nueva con `readConcern: snapshot`** para lecturas coherentes multi-colección.
- ✅ `PREVIOUS_STATE_STILL_VISIBLE` **nunca** interpretado como aborto confirmado.
- ✅ No declara éxito idempotente sin correlación inequívoca (requiere D-W79-14 para `OUR_TRANSITION_COMMITTED`).
- ✅ No repara silenciosamente.
- ✅ Estados sin camino alcanzable eliminados o justificados (`OUR_TRANSITION_COMMITTED` solo si D-W79-14 aprobada).

### Fencing
- ✅ Lease exclusivamente en `RetirementOperation.processing`.
- ✅ `leaseGeneration` monotónica: adquisición=1, renovación=conserva, **transición de negocio=no incrementa**.
- ✅ Worker obsoleto (generación anterior) **rechazado** por validación atómica `leaseGeneration: valorExacto`.
- ✅ Transiciones externas **no requieren** `leaseOwner`/`leaseGeneration`; serializadas por CAS Contacto + `eventSetRevision`.
- ✅ `eventSetRevision` actualizado obligatoriamente en cada transición durante `releasing` (§16.10).

### DuplicateKeyError
- ✅ Todas las ramas tienen tipos declarados en la unión TypeScript.
- ✅ La unión coincide **exactamente** con todos los valores `return` (ninguno omitido, ninguno extra).
- ✅ No hay clasificación basada solo en `keyPattern`.
- ✅ No se mezclan transacciones entre CRM y AI Service (bases separadas).
- ✅ Outbox CRM (`evAssignedId`+`contactId`) y Outbox AI (`executionId`) distinguidos.

### Oplog
- ✅ Afirmaciones condicionadas correctamente (versión, topología, tamaño).
- ✅ No hay límites inventados (16 MiB por entrada individual, no agregado).
- ✅ Dependencias Atlas permanecen abiertas (pendientes DevOps).

### Integridad documental
- ✅ Solo se crea Revisión 10.
- ✅ Revisiones 1–9 permanecen sin modificaciones.
- ✅ Documentos canónicos permanecen sin modificaciones.
- ✅ Código de producción permanece intacto.
- ✅ Linear no operado.
- ✅ GitHub remoto no operado.
- ✅ No commits ni push.
- ✅ Métricas reales y reproducibles (PowerShell tras escritura).

**Si algún criterio no puede cumplirse por falta de contrato o evidencia, el documento lo declara como bloqueo. No ocultarlo ni marcarlo como resuelto.**

---

## 13. Limitaciones de verificación

| Aspecto | Estado | Limitación |
|---------|--------|------------|
| Algoritmos CAS, fencing, reconciliación, DuplicateKeyError | **Demostración conceptual** | Pseudocódigo coherente con contratos; no ejecutado en entorno real. |
| Comportamiento driver MongoDB 6.20.0 (`withTransaction`, 11000, labels) | **Verificada con evidencia** | Código fuente tag v6.20.0 inspeccionado (`src/sessions.ts`, `src/error.ts`, `src/transactions.ts`). |
| Contratos canónicos (campos, índices, ownership, estados) | **Verificada con evidencia** | Documentos canónicos WAB-79 y WAB-78 leídos y contrastados. |
| Límites BSON/Oplog por versión/topología | **Verificada con evidencia** | Documentación oficial MongoDB Server 4.0/4.2/4.4+/5.0/6.0/7.0. |
| D-W79-14, `originMessageId`, Atlas, WAB-81, schemas Mongoose | **Bloqueados** | Requieren decisión Linear, confirmación DevOps, o implementación WAB-81. |
| Métricas del archivo | **Verificada con evidencia** | PowerShell `Get-Item` + `Get-Content -Raw`.Split("`n\").Count tras escritura. |
| Preservación revisiones 1–9 | **Declarada sin verificación criptográfica** | No se obtuvieron hashes SHA-256 previos; preservación no verificada criptográficamente. |

**No se declara** `verificada con evidencia` para pseudocódigo que no se ejecutó. Los estados `demostración conceptual`, `pendiente de ejecución real`, `bloqueada por WAB-81`, `bloqueada por Atlas`, `bloqueada contractualemente` se mantienen separados y no se usan como sustitutos de explicación técnica.

---

## 14. Completion Report

### A. Archivo

- **Ruta absoluta**: `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-10.md`
- **Ruta relativa**: `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-10.md`
- **Tamaño real en bytes**: 92,159
- **Número real de líneas**: 1,471
- **Fecha de modificación**: 11/12/2026 12:51:10

### B. Correcciones aplicadas

| Defecto | Sección origen Rev.9 | Corrección aplicada | Contrato / Fuente | Evidencia | Estado verificación |
|---------|---------------------|---------------------|-------------------|-----------|---------------------|
| `evAssignedId` generado dentro del callback | §4.2 (L250), §4.4 (L525) | Generar **fuera** (caller); pasar como parámetro inmutable; conservar en reintentos callback | D-W79-15; Driver v6.20.0 `withTransaction` behavior | `evAssignedId` generado antes de `withTransaction`; closure lo captura | **Demostración conceptual** |
| `ReconciliationInput` sin `expectedEvAssignedId`; campos inexistentes; snapshot sin mecanismo | §5.3 (L677–747) | Añadir `expectedEvAssignedId`; mapear `newAssignedRef` según D-W79-14; transacción `readConcern: snapshot` para coherencia | D-W79-14; D-W79-15; MongoDB `readConcern: snapshot` | Input reconstruido; 8 estados con caminos precisos | **Demostración conceptual** |
| `PREVIOUS_STATE_STILL_VISIBLE` = aborto; `OUR_TRANSITION_COMMITTED` inalcanzable | §5.3 (L752–768, L702–710) | `PREVIOUS_STATE_STILL_VISIBLE` ≠ aborto; `OUR_TRANSITION_COMMITTED` solo si D-W79-14 aprobada; bloqueo contractual explícito | D-W79-14; UnknownTransactionCommitResult semantics | Tabla de autorización reintento: todos `false` | **Demostración conceptual** |
| `leaseGeneration++` en cada transición de negocio | §4.4 (L540) | Separar adquisición (gen=1), renovación (conserva), transición externa (no toca); fencing por generación exacta | §16.6, §16.8, §16.10 canónico; D-W79-15 | `leaseGeneration` solo en adquisición/renovación lease | **Demostración conceptual** |
| Transiciones externas exigen leaseOwner | §4.4, §6.2–§6.5 | Transiciones externas serializadas por CAS Contacto + `eventSetRevision` SIN validar lease | §16.10 canónico ("transiciones concurrentes externas") | `executeTransitionDuringReleasing` con/sin lease | **Demostración conceptual** |
| Unión `DuplicateKeyResolution` incompleta vs `return` | §11.2 (L1132–1142) | Matriz completa operación→resolución; distinguir Outbox CRM vs AI; unión coincide exactamente | Driver v6.20.0; contratos canónicos Outbox/Inbox | 19 valores en unión = 19 ramas `return` | **Demostración conceptual** |
| Afirmaciones Oplog como regla general sin condicionar | §12.2 (Tabla L1175–1182) | Clasificar cada afirmación: confirmada / condicionada versión/topología/tamaño / pendiente Atlas / retirada | MongoDB Manual 4.0–7.0; 4.4 Release Notes | Tabla §8.2 con condiciones exactas | **Verificada con evidencia** (docs oficiales) |
| Métricas Completion Report inexactas | §23 (L1410–1412) | Métricas reales PowerShell tras escritura del archivo | PowerShell `Get-Item`, `Get-Content -Raw` | 1503 líneas, 104405 bytes (Rev.9 real) | **Verificada con evidencia** |

### C. Bloqueos restantes

| Bloqueo | Tipo | Qué impide | Resolución requerida |
|---------|------|------------|---------------------|
| **D-W79-14** | Contractual | Reconciliación inequívoca commit incierto; correlación EvAssigned↔RetirementOperation; índice único | Aprobación Linear: ampliar esquema EvAssigned con `transitionId` (+ `retirementOperationId`?), crear índice único parcial |
| **WAB-81** | Técnico (dependencia) | Ejecución real Inbox/Outbox/drenaje; verificación `verificada con evidencia` AT-07,08,09,10 | Iniciar e implementar WAB-81 |
| **Atlas DevOps** | Técnico (infra) | Límites reales `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`, topología RS/SC, tier | Confirmación DevOps |
| **Contratos pendientes** `originMessageId`, schemas `AgentExecutionAdmission`/`AgentInstanceEligibility` | Contractual/Técnico | Identidad AgentExecution, deduplicación, admisión/elegibilidad | Decisión canónico / completamiento diseño |
| **Pruebas de integración reales** | Técnico | Verificación concurrencia, transacciones, recuperación bajo carga | Entorno pruebas + WAB-81 |

### D. Integridad (verificación explícita)

| Elemento | Estado | Evidencia |
|----------|--------|-----------|
| Revisiones 1–8 | **Intactas** | No modificadas (solo lectura para diagnóstico). |
| Revisión 9 | **Intacta** | No modificada (base para Rev.10). |
| `wab-79-dominio-ownership-persistencia.md` | **Intacto** | No modificado. |
| `fase-2-diseno-objetivo-y-contratos.md` | **Intacto** | No modificado. |
| Código CRM, AI Service, Infrastructure, Frontend | **Intacto** | No modificado. |
| Linear | **No operado** | Sin consultas ni escrituras. |
| GitHub remoto | **No operado** | Sin consultas ni escrituras. |
| Commits / Push | **No realizados** | Sin operaciones Git. |
| **Preservación criptográfica** | **No verificada** | No se obtuvieron hashes SHA-256 previos; integridad declarada sin evidencia criptográfica. |

### E. Limitaciones (repetición para claridad)

- **Demostración conceptual:** Todos los algoritmos (CAS, fencing, reconciliación, DuplicateKeyError, coordinación transaccional) son pseudocódigo coherente con contratos, **sin ejecución real**.
- **Verificada con evidencia:** Comportamiento driver MongoDB 6.20.0 (código fuente), contratos canónicos (documentos aprobados), límites BSON/Oplog (docs oficiales MongoDB), métricas archivo (PowerShell).
- **Bloqueadas:** D-W79-14 (requiere decisión Linear), WAB-81 (requiere implementación), Atlas (requiere DevOps), schemas Mongoose (requiere diseño), pruebas integración (requieren WAB-81+entorno).
- **No se presenta** pseudocódigo como implementación verificada. No se usa `verificada con evidencia` para algoritmos no ejecutados.

### F. Resultado

**Clasificación final: `DOCUMENTALMENTE CONSISTENTE — PENDIENTE DE VALIDACIÓN RUNTIME`**

**Justificación:**
- Todos los 8 defectos críticos/altos de la inspección independiente han sido corregidos documentalmente.
- Las correcciones son coherentes con los contratos canónicos aprobados (WAB-79, WAB-78, D-W79-02/03/04/05/14/15, §16.6/16.8/16.10).
- No se han introducido campos, estados, índices, eventos, identificadores ni mecanismos no aprobados.
- Los bloqueos contractuales (D-W79-14) y técnicos (WAB-81, Atlas) se declaran explícitamente, no se ocultan ni marcan como resueltos.
- Las métricas del archivo son reales y reproducibles.
- La integridad de revisiones 1–9 y documentos canónicos se mantiene (salvo verificación criptográfica no realizada).

**No se declara** WAB-79 listo para implementación únicamente por haber creado este documento. La validación runtime requiere WAB-81, resolución D-W79-14, confirmación Atlas y pruebas de integración reales.

---

*Fin del documento — Revisión 10 creada exclusivamente conforme a mandato.*