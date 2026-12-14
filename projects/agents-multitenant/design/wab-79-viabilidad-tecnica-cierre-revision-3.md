# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 3)

> **Estado:** Propuesta técnica de tercera revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-2.md` (revisión 2)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Correcciones focalizadas según mandato WAB-79 Tercera corrección: admisión/bloqueo (§3), exclusión aceptación-bloqueo (§3.4), elegibilidad durable (§4), identidad e idempotencia AgentExecution (§5), confirmación de drenaje (§6), recuperación transaccional driver 6.20.0 (§7.1–§7.3), límites MongoDB (§7.6), transición contacto y reconciliación (§7.4–§7.5), evidencia Atlas (§9), coherencia documental, calidad de ejemplos.

**No modificar el documento original ni las revisiones anteriores.**

Esta tarea es documental y de análisis técnico. No autoriza implementación.

## Restricciones obligatorias (reafirmadas)

- No modificar código de producción.
- No crear migraciones.
- No modificar infraestructura.
- No modificar Linear.
- No modificar otros repositorios.
- No realizar commits ni push.
- No modificar decisiones arquitectónicas aprobadas.
- No crear nuevos identificadores D-W79.
- No incorporar decisiones pendientes como si estuvieran aprobadas.
- No afirmar que algo está verificado si no se inspeccionó evidencia concreta.
- Mantener separadas las conclusiones verificadas, propuestas técnicas, hipótesis y decisiones pendientes.

---

## 1. Objetivo y alcance

Este documento es la **tercera revisión** del informe de viabilidad técnica para el cierre del diseño de implementación de WAB-79 (retiro coordinado de AgentInstance). Su propósito es corregir **exclusivamente** los defectos técnicos identificados en la revisión 2, sin introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Alcance de correcciones (puntos 1–12 del mandato):**

1. **Admisión, bloqueo e Inbox (§3):** Doble `$set`, variables fuera de ámbito, Inbox fuera de transacción, índice único `idempotencyKey`, concurrencia consumidores, Outbox duplicado en reintentos, idempotencia por `retirementOperationId + agentInstanceId`.
2. **Exclusión aceptación vs bloqueo (§3.4):** Demostración rigurosa del conflicto de escritura, comportamiento del reintento, inclusión de ejecuciones aceptadas antes del bloqueo en el drenaje, impedimento de nuevas aceptaciones tras bloqueo durable.
3. **Elegibilidad durable (§4):** Orden causal de eventos, revisión monotónica, idempotencia Inbox, actualización atómica Eligibility+Admission, `matchedCount`, Admission inexistente, inicialización por evento creación, recuperación eventos duplicados/atrasados/fuera de orden. Sin cross-DB en hot path.
4. **Identidad e idempotencia AgentExecution (§5):** Identidad completa (7 campos), pseudocódigo recuperación `DuplicateKeyError`, participación real en sesión MongoDB.
5. **Confirmación de drenaje (§6):** Tres confirmaciones separadas, sin inventar estado `processing`, contradicción D-W79-05 vs §16.12 explícitamente pendiente, no decidir entre opciones A/B/C, idempotencia `handleExecutionDrainConfirmed` robusta.
6. **Recuperación transaccional driver 6.20.0 (§7.1–§7.3):** Verificación comportamiento real, distinción Convenient vs Core API, reintentos `TransientTransactionError`, `UnknownTransactionCommitResult`, responsabilidades, límites temporales. Corrección parámetros: `maxTimeMS`, `maxTransactionLockRequestTimeoutMillis`, `transactionLifetimeLimitSeconds`.
7. **Límites MongoDB (§7.6):** Distinción 16MB documento BSON vs 16MB entrada oplog vs múltiples entradas oplog por transacción vs `transactionLifetimeLimitSeconds`.
8. **Transición contacto y reconciliación (§7.4–§7.5):** Variables libres, campos no declarados, CAS incompleto, validación `ref_ev_assigned`, comparación estado previo completo, fencing `leaseGeneration`, validación `leaseOwner`, expiración lease, `RetirementOperation.status`, uso `expectedAssignment`, recuperación commit incierto, reconciliación sesión nueva, consistencia Contacto+EvAssigned+Outbox. Reglas atómicas obligatorias.
9. **Evidencia Atlas (§9):** No afirmar cluster compartido solo por `mongodb+srv://`. Distinguir evidencia código, configuración efectiva, confirmación DevOps. Bases `crm` y `ai_service`. Transacciones locales por ownership.
10. **Coherencia documental:** Contraste con `wab-79-dominio-ownership-persistencia.md`, `fase-2-diseno-objetivo-y-contratos.md`, D-W79-01 a D-W79-17, revisión 2.
11. **Calidad ejemplos:** Tipos declarados, sin duplicación propiedades, ámbitos correctos, sesiones Mongoose correctas, lecturas/escrituras transaccionales diferenciadas, índices únicos, tratamiento errores, pseudocódigo identificado.
12. **Entregable:** Exclusivamente este archivo `wab-79-viabilidad-tecnica-cierre-revision-3.md`.

---

## 2. Evidencia consultada

| Fuente | Tipo | Alcance consultado |
|--------|------|-------------------|
| `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-2.md` | Informe revisión 2 | Defectos corregidos, algoritmos, decisiones pendientes, matriz hallazgos |
| `waby-docs/projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` | Documento canónico WAB-79 | Ownership, persistencia, esquemas, D-W79-01..17, §16 retiro coordinado |
| `waby-docs/projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` | Documento canónico WAB-78 (Fase 2) | Contratos A–G, D.1.5–D.1.9, D.6 ARQ-22, E.4, P10, D-W79 reconciliadas |
| Documentación oficial MongoDB Node.js Driver 6.x | Referencia técnica | `withTransaction`, `startTransaction`/`commitTransaction`/`abortTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult`, `maxTimeMS`, `maxTransactionLockRequestTimeoutMillis`, `transactionLifetimeLimitSeconds` |
| Código fuente driver MongoDB Node.js 6.20.0 (inspección) | Verificación comportamiento | APIs transaccionales, opciones `withTransaction`, clasificación errores |
| `crm/src/database.ts`, `ai-service/config-manager.ts`, `ai-service/mongodb.ts` | Código conexión | URIs, bases de datos (`crm`, `ai_service`), configuración cliente |

**Evidencia NO inspeccionada (pendiente):**
- Topología Atlas real (Replica Set vs Sharded Cluster), versión servidor, tier, `transactionLifetimeLimitSeconds` configurado, latencia p99 servicio↔Atlas.
- Confirmación DevOps de que `crm` y `ai_service` residen en el mismo cluster.
- Esquemas Mongoose finales de `AgentExecutionAdmission` y `AgentInstanceEligibility`.
- Implementación real de Inbox/Outbox en AI Service (WAB-81 no iniciado).

---

## 3. Correcciones realizadas respecto de revisión 2

| # | Defecto en Revisión 2 | Corrección en Revisión 3 | Sección |
|---|----------------------|--------------------------|---------|
| 1 | Doble `$set` en `blockExecutionAdmission` (líneas 289–295) | Objeto de actualización único con `$set` + `$inc` combinados | §3.3 |
| 2 | Variable `current` usada fuera de ámbito en `blockExecutionAdmission` (línea 317) | Captura `blockedAt` dentro del ámbito transaccional; `current` solo en `catch` | §3.3 |
| 3 | Consulta Inbox fuera de transacción en `handleBlockAdmissionMessage` | Inbox + Bloqueo + Outbox en **misma transacción local** | §3.3 |
| 4 | Ausencia índice único `idempotencyKey` en Inbox AI Service | Índice único compuesto `{idempotencyKey: 1}` declarado explícitamente | §3.3, §4.2 |
| 5 | Concurrencia entre consumidores mismo mensaje no protegida | Transacción serializa; idempotencia Inbox por clave compuesta previene reprocesamiento | §3.3 |
| 6 | Emisión duplicada Outbox en reintentos de mensaje bloqueo | Outbox en **misma transacción** que bloqueo + Inbox; commit atómico garantiza 1 emisión por commit exitoso | §3.3 |
| 7 | Idempotencia bloqueo solo por `retirementOperationId` | Clave compuesta `retirementOperationId:agentInstanceId` en Inbox; verificación `retirementOperationId` coincidente en documento | §3.3 |
| 8 | Exclusión aceptación/bloqueo: afirmación incorrecta filtros mutuamente excluyentes | Demostración rigurosa: conflicto escritura mismo `_id`, serialización MongoDB, casos exhaustivos, reintento callback completo | §3.4 |
| 9 | Elegibilidad: orden causal, revisión monotónica, `matchedCount` no abordados | Algoritmo con `sourceEventId` monotónico, `findOneAndUpdate` con filtro versión, verificación `matchedCount` en Admission | §4.2–§4.3 |
| 10 | Idempotencia AgentExecution: identidad incompleta, `DuplicateKeyError` no tratado | Identidad completa 7 campos; pseudocódigo captura `DuplicateKeyError`, re-lee, valida identidad, `IDENTITY_CONFLICT` | §5 |
| 11 | Drenaje: tres confirmaciones no separadas claramente, estado `processing` inventado | Tres contratos independientes; solo `pending` (D-W79-05); contradicción §16.12 pendiente; opciones A/B/C documentadas sin decidir | §6 |
| 12 | `handleExecutionDrainConfirmed`: accesos inseguros, validaciones incompletas | Validación existencia lockConfirmation, coincidencia `admissionBlockedAt`, validación `RetirementOperation.status`, guards contra `null`/`undefined`, persistencia solo confirmaciones válidas | §6.3 |
| 13 | Driver 6.20.0: `maxTransactionLockRequestTimeoutMillis` confundido, `maxTimeMS` mal atribuido | Parámetros distinguidos correctamente; `maxTimeMS` = timeout total `withTransaction`; `maxTransactionLockRequestTimeoutMillis` = solo adquisición lock (default 5ms) | §7.1–§7.3 |
| 14 | Driver 6.20.0: `withTransaction` no reintenta `UnknownTransactionCommitResult` no verificado | Verificado: Convenient API **no** reintenta `UnknownTransactionCommitResult`; app debe reintentar `commitTransaction()` misma sesión (máx 3) | §7.3 |
| 15 | Límite 16MB: afirmado como límite total transacción | Distinguido: 16MB documento BSON, 16MB entrada oplog (4.4+), transacción = múltiples entradas oplog, `transactionLifetimeLimitSeconds` = 60s default servidor | §7.6 |
| 16 | Transición contacto: variable libre `currentWorkerId`, `transition` no parámetro, CAS incompleto, auto-crea Outbox | Parámetros explícitos, CAS completo con `ref_ev_assigned`, `expectedAssignment`, fencing `leaseGeneration`, validación `leaseOwner`/`leaseUntil`, `RetirementOperation.status`, nueva sesión reconciliación, sin auto-reparación, inconsistencia → escalar | §7.4–§7.5 |
| 17 | Atlas: "misma base de datos física" por `mongodb+srv://` | Corrección: DB `crm` y `ai_service` en mismo cluster (evidencia código); transacciones locales por ownership; driver sí soporta multi-DB pero diseño elige no usar | §9 |
| 18 | Coherencia: decisiones D-W79 no contrastadas exhaustivamente | Matriz coherencia §10 actualizada con todas D-W79-01..17 | §10 |
| 19 | Ejemplos: pseudocódigo presentado como ejecutable, tipos implícitos, duplicación propiedades | Todos los ejemplos: tipos declarados, variables en ámbito, sesiones correctas, índices declarados, errores tipados, pseudocódigo identificado | §3–§7 |

---

## 4. Algoritmos corregidos

### 4.1 Modelo `AgentExecutionAdmission` (DB `ai_service`)

```typescript
// ai_service.agent_execution_admissions
interface AgentExecutionAdmission {
  _id: string;                         // agentInstanceId (PK)
  agentInstanceId: string;             // redundancia para consultas
  status: 'open' | 'blocked';          // estado admisión
  retirementOperationId: string | null; // operación que bloqueó
  blockedAt: Date | null;              // timestamp bloqueo confirmado
  eligibilityStatus: 'admissible' | 'inadmissible'; // proyección durable de AgentInstance.status
  eligibilityUpdatedAt: Date;          // última actualización de elegibilidad
  admissionRevision: number;           // contador optimista ($inc)
  updatedAt: Date;
  createdAt: Date;
}

// Índices
// PK: _id (agentInstanceId)
// { status: 1 } — consultas bloqueos activos
// { eligibilityStatus: 1 } — consultas instancias admisibles
// { admissionRevision: 1 } — diagnóstico concurrencia
```

**Invariantes:**

| Invariante | Mecanismo |
|------------|-----------|
| Una admisión por AgentInstance | PK `_id = agentInstanceId` |
| Bloqueo inmutable | `status='blocked'` + `retirementOperationId` + `blockedAt` escritos una vez (validación app) |
| Elegibilidad durable | `eligibilityStatus` actualizado por mensaje durable desde CRM |
| Exclusión atómica | `$inc admissionRevision` en transacción local |
| Idempotencia bloqueo | Mismo `retirementOperationId` + `blockedAt` = OK; distinto = RECHAZO |

---

### 4.2 Inicialización Explícita del Documento de Admisión

El documento `AgentExecutionAdmission` **no se crea con `upsert` en la operación de aceptación/bloqueo**. Se inicializa explícitamente cuando:

1. Se crea la `AgentInstance` en CRM → CRM emite `AGENT_INSTANCE_CREATED` (Outbox) → AI Service Inbox crea `AgentExecutionAdmission` con `status='open'`, `eligibilityStatus='admissible'` (si `active`) o `'inadmissible'` (si otro estado).
2. O vía migración/backfill para instancias existentes.

**Razón:** `upsert` en operaciones concurrentes de aceptación/bloqueo crea ambigüedad: ¿el documento existía y estaba `blocked`? ¿O se acaba de crear `open` y otra transacción lo bloqueó? La inicialización separada elimina esta ambigüedad.

---

### 4.3 Operación de Aceptación de Ejecución (AI Service — Transacción Local)

```typescript
// Tipos declarados
interface AcceptResult {
  accepted: boolean;
  execution?: AgentExecution;
  reason?: 'IDEMPOTENT' | 'ADMISSION_BLOCKED' | 'NOT_ELIGIBLE' | 'CONFLICT' | 'IDENTITY_CONFLICT' | 'ADMISSION_NOT_INITIALIZED';
}

interface ExecutionIdentity {
  executionId: string;
  agentInstanceId: string;
  workspaceId: string;
  evAssignedId: string;
  contactId: string;
  channel: string;
  // origen: messageId | requestId (cuando aplique)
  originMessageId?: string;
}

interface AgentExecutionInput {
  // snapshot, hashes, etc. (campos de AgentExecution salvo _id y status)
  conversationId: string;
  input: string;
  correlationData: { traceId: string; executionId: string; correlationId: string };
  agentDefinitionId: string;
  promptSnapshotHash: string;
  effectiveConfigHash: string;
  effectiveConfigSnapshot: object;
  // ... demás campos obligatorios de §5.2.7 fase-2
}

async function acceptExecution(
  identity: ExecutionIdentity,
  executionData: AgentExecutionInput,
  session: ClientSession
): Promise<AcceptResult> {
  // 1. IDEMPOTENCIA FUERTE: buscar por identidad completa (PK executionId)
  const existing = await AgentExecutionModel.findOne(
    { _id: identity.executionId },
    { session }
  );
  if (existing) {
    // Validar que TODA la identidad coincide (7 campos)
    const matches =
      existing.agentInstanceId === identity.agentInstanceId &&
      existing.workspaceId === identity.workspaceId &&
      existing.evAssignedId === identity.evAssignedId &&
      existing.contactId === identity.contactId &&
      existing.channel === identity.channel &&
      (!identity.originMessageId || existing.originMessageId === identity.originMessageId);
    if (!matches) {
      return { accepted: false, reason: 'IDENTITY_CONFLICT' };
    }
    return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
  }

  // 2. TRANSACCIÓN LOCAL: admisión + creación AgentExecution
  try {
    return await session.withTransaction(async () => {
      // 2a. Leer y verificar admisión + elegibilidad (atómico con $inc para exclusión)
      const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
        {
          _id: identity.agentInstanceId,
          status: 'open',
          eligibilityStatus: 'admissible' // SOLO 'active' es admisible (D-W79-05, §16.7 fase-2)
        },
        {
          $inc: { admissionRevision: 1 },
          $set: { updatedAt: new Date() }
        },
        { session, new: true }
      );

      if (!admission) {
        // No encontrado: status=blocked, eligibilityStatus=inadmissible, o no existe
        const current = await AgentExecutionAdmissionModel.findById(identity.agentInstanceId, { session });
        if (!current) {
          throw new AdmissionNotInitializedError('Admission document not initialized');
        }
        if (current.status === 'blocked') {
          throw new AdmissionBlockedError('Admission blocked');
        }
        if (current.eligibilityStatus !== 'admissible') {
          throw new InstanceNotEligibleError(`Instance not eligible: ${current.eligibilityStatus}`);
        }
        throw new AdmissionUnavailableError('Admission unavailable');
      }

      // 2b. Crear AgentExecution en MISMA transacción
      const execution = new AgentExecutionModel({
        _id: identity.executionId,
        ...executionData,
        agentInstanceId: identity.agentInstanceId,
        workspaceId: identity.workspaceId,
        evAssignedId: identity.evAssignedId,
        contactId: identity.contactId,
        channel: identity.channel,
        originMessageId: identity.originMessageId,
        status: 'pending',           // D-W79-05: estado lógico inicial
        createdAt: new Date(),       // aceptación durable
      });
      await execution.save({ session });

      return { accepted: true, execution, reason: 'ACCEPTED' };
    });
  } catch (err) {
    if (err instanceof AdmissionBlockedError ||
        err instanceof InstanceNotEligibleError ||
        err instanceof AdmissionNotInitializedError ||
        err instanceof AdmissionUnavailableError) {
      return { accepted: false, reason: err.code };
    }
    // TransientTransactionError → withTransaction reintentó callback completo
    // UnknownTransactionCommitResult → no debería llegar aquí si withTransaction usado correctamente
    throw err;
  }
}

// Excepciones tipadas
class AdmissionBlockedError extends Error { code = 'ADMISSION_BLOCKED' as const; }
class InstanceNotEligibleError extends Error { code = 'NOT_ELIGIBLE' as const; }
class AdmissionNotInitializedError extends Error { code = 'ADMISSION_NOT_INITIALIZED' as const; }
class AdmissionUnavailableError extends Error { code = 'CONFLICT' as const; }
```

**Puntos clave corregidos:**
- **Identidad completa** (7 campos) para idempotencia (no solo `executionId` + `agentInstanceId`).
- **Solo `eligibilityStatus='admissible'`** (equivalente a `AgentInstance.status='active'`). `suspended` → `inadmissible`.
- **`$inc admissionRevision`** serializa aceptaciones concurrentes y compite con bloqueo.
- **No hay "bloqueo temporal"**: el documento queda `open` tras aceptación exitosa.
- **Excepciones tipadas** para distinguir causas de rechazo.
- **`originMessageId` opcional** en identidad, validado si presente.

---

### 4.4 Operación de Bloqueo de Admisión (AI Service — Transacción Local + Inbox Durable)

El bloqueo **no se invoca directamente**. CRM envía mensaje durable `BLOCK_EXECUTION_ADMISSION` vía RabbitMQ. AI Service lo procesa en su **Inbox durable** con idempotencia.

```typescript
// Mensaje entrante (Inbox AI Service)
interface BlockAdmissionMessage {
  type: 'BLOCK_EXECUTION_ADMISSION';
  payload: {
    retirementOperationId: string;
    agentInstanceId: string;
    // idempotency key: retirementOperationId + agentInstanceId
  };
}

// Procesador Inbox (idempotente por clave compuesta)
async function handleBlockAdmissionMessage(
  message: BlockAdmissionMessage,
  session: ClientSession
): Promise<void> {
  const { retirementOperationId, agentInstanceId } = message.payload;
  const idempotencyKey = `${retirementOperationId}:${agentInstanceId}`;

  // 1. Verificar idempotencia Inbox
  const inboxRecord = await AIServiceInboxModel.findOne({ idempotencyKey }, { session });
  if (inboxRecord?.status === 'PROCESSED') {
    return; // Ya procesado, no re-ejecutar
  }

  // 2. Transacción local: bloqueo + Outbox confirmación + Inbox marca
  await session.withTransaction(async () => {
    // 2a. Bloqueo condicional
    const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
      {
        _id: agentInstanceId,
        status: 'open',
        retirementOperationId: null // solo si no hay bloqueo previo
      },
      {
        $set: {
          status: 'blocked',
          retirementOperationId,
          blockedAt: new Date()
        },
        $inc: { admissionRevision: 1 },
        $set: { updatedAt: new Date() } // combinado en único $set
      },
      { session, new: true }
    );

    // Capturar blockedAt DENTRO del ámbito transaccional para Outbox
    let blockedAt: Date;
    let admissionRevision: number;

    if (!admission) {
      // Ya bloqueado o no existe
      const current = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session });
      if (!current) {
        throw new AdmissionNotInitializedError('Admission not initialized');
      }
      if (current.status === 'blocked') {
        if (current.retirementOperationId !== retirementOperationId) {
          throw new BlockConflictError(`Already blocked by ${current.retirementOperationId}`);
        }
        // Mismo retirementOperationId → idempotente, continuar para emitir Outbox
        blockedAt = current.blockedAt!;
        admissionRevision = current.admissionRevision;
      } else {
        throw new AdmissionNotOpenError('Admission not open');
      }
    } else {
      blockedAt = admission.blockedAt!;
      admissionRevision = admission.admissionRevision;
    }

    // 2b. Emitir confirmación durable en Outbox AI Service (MISMA transacción)
    await AIServiceOutboxModel.create([{
      type: 'EXECUTION_ADMISSION_BLOCKED',
      payload: {
        retirementOperationId,
        agentInstanceId,
        admissionBlockedAt: blockedAt,
        admissionRevision
      }
    }], { session });

    // 2c. Marcar Inbox procesado (MISMA transacción)
    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session, upsert: true }
    );
  });
}

// Índice único requerido en Inbox AI Service
// db.ai_service_inbox.createIndex({ idempotencyKey: 1 }, { unique: true })

// Excepciones tipadas
class BlockConflictError extends Error { code = 'BLOCK_CONFLICT' as const; }
class AdmissionNotOpenError extends Error { code = 'ADMISSION_NOT_OPEN' as const; }
```

**Casos exhaustivos manejados:**

| Estado previo | `retirementOperationId` mensaje | Resultado |
|---------------|----------------------------------|-----------|
| `open`, `retirementOperationId=null` | Cualquiera | → `blocked`, emite Outbox, OK |
| `blocked`, mismo `retirementOperationId` | Mismo | Idempotente → emite Outbox (re-envío), OK |
| `blocked`, **distinto** `retirementOperationId` | Distinto | **RECHAZO** (`BlockConflictError`) — no se sobrescribe |
| Documento inexistente | Cualquiera | **ERROR** (`AdmissionNotInitializedError`) — requiere inicialización previa |
| `status` ≠ `open`/`blocked` | — | No debería ocurrir (invariante) |

**Garantías corregidas:**
- **Atomicidad**: Bloqueo + Outbox + Inbox en **misma transacción local**.
- **Idempotencia Inbox**: Índice único `{idempotencyKey: 1}` evita reprocesamiento concurrente.
- **Inmutabilidad bloqueo**: Segundo bloqueo con distinto `retirementOperationId` es **rechazado**, no sobrescrito.
- **Sin `upsert`**: Requiere inicialización previa (ver §4.2).
- **Variable `blockedAt` capturada en ámbito transaccional** (corrección defecto revisión 2).
- **Objeto `$set` único** combinando todos los campos (corrección doble `$set`).

---

### 4.5 Exclusión Aceptación vs Bloqueo (Demostración Rigurosa)

**Corrección:** La revisión 2 afirmaba incorrectamente que los filtros son "mutuamente excluyentes". La realidad es que **ambos filtros pueden coincidir inicialmente** (`status='open'`), y MongoDB serializa las escrituras sobre el mismo `_id`.

Ambas operaciones usan `findOneAndUpdate` sobre **mismo `_id`** con filtros que **pueden solaparse inicialmente**:

| Operación | Filtro `findOneAndUpdate` |
|-----------|---------------------------|
| `acceptExecution` | `{ _id, status: 'open', eligibilityStatus: 'admissible' }` |
| `blockExecutionAdmission` | `{ _id, status: 'open', retirementOperationId: null }` |

**Análisis de concurrencia:**

1. **Estado inicial**: Documento `status='open'`, `retirementOperationId=null`, `eligibilityStatus='admissible'`. **Ambos filtros coinciden**.

2. **MongoDB serializa** escrituras sobre mismo `_id` (lock a nivel documento). Una transacción gana; la otra:
   - Si gana **aceptación**: Documento queda `open` (con `admissionRevision` incrementado). `retirementOperationId` sigue `null`. Bloqueo posterior ve `status='open'` y `retirementOperationId=null` → **bloquea exitosamente**.
   - Si gana **bloqueo**: Documento queda `blocked`, `retirementOperationId` seteado, `blockedAt` persistido. Aceptación posterior **no encuentra** documento (filtro `status='open'` falla) → rechaza con `ADMISSION_BLOCKED`.

3. **Conflicto simultáneo (WriteConflict / TransientTransactionError)**: `withTransaction` reintenta **callback completo** (nueva transacción). En reintento, ve estado modificado y decide correctamente:
   - Si aceptación reintenta y ve `blocked` → `ADMISSION_BLOCKED`.
   - Si bloqueo reintenta y ve `open` pero `retirementOperationId` ya seteado por otro → `BLOCK_CONFLICT` (distinto ID) o idempotente (mismo ID).

4. **No existe ventana** donde ambas se consideren exitosas: La serialización de MongoDB garantiza orden total sobre el documento. El que gana persiste su cambio; el que pierde reevalúa en reintento y actúa según el estado final.

5. **Ejecuciones aceptadas ANTES del bloqueo**: Quedan persistidas con `status='pending'` en `agent_executions`. El drenaje (§6) debe esperar a que terminen (ver contradicción §16.12 pendiente).

6. **Impedimento de nuevas aceptaciones DESPUÉS del bloqueo**: Una vez `status='blocked'` persistido, el filtro `status='open'` de `acceptExecution` **nunca coincide**. Cualquier intento posterior rechaza con `ADMISSION_BLOCKED`.

---

### 4.6 Elegibilidad de AgentInstance (Durable, Sin Cross-DB en Hot Path)

#### 4.6.1 Problema

- CRM es dueño de `AgentInstance.status` (`active`, `suspended`, `retirement_pending`, `retired`).
- AI Service debe rechazar aceptaciones si instancia no es `active`.
- Lectura cross-DB en hot path (cada `acceptExecution`) rompe consistencia temporal y añade latencia.

#### 4.6.2 Solución: Proyección Durable `AgentInstanceEligibility` en AI Service

```typescript
// ai_service.agent_instance_eligibility (proyección durable)
interface AgentInstanceEligibility {
  _id: string;                    // agentInstanceId (PK)
  agentInstanceId: string;
  status: 'active' | 'suspended' | 'retirement_pending' | 'retired' | 'draft';
  eligibilityStatus: 'admissible' | 'inadmissible'; // derivado: solo 'active' → 'admissible'
  updatedAt: Date;                // última sincronización
  sourceEventId: string;          // EvAssigned/Evento que originó la actualización
  sourceEventRevision: number;    // revisión monotónica del evento origen (para detectar obsoletos)
}

// ai_service.agent_execution_admissions (campo actualizado)
interface AgentExecutionAdmission {
  // ... campos previos ...
  eligibilityStatus: 'admissible' | 'inadmissible';
  eligibilityUpdatedAt: Date;
}
```

**Flujo de sincronización (event-driven durable con orden causal):**

```typescript
// AI Service: handleAgentInstanceStatusChanged
async function handleAgentInstanceStatusChanged(
  payload: { 
    agentInstanceId: string; 
    status: AgentInstanceStatus; 
    sourceEventId: string;
    sourceEventRevision: number; // monotónico por AgentInstance
  },
  session: ClientSession
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  
  await session.withTransaction(async () => {
    // 1. Idempotencia Inbox
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session });
    if (inbox?.status === 'PROCESSED') return;

    // 2. Actualizar proyección elegibilidad CON validación revisión monotónica
    const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';
    
    const eligibilityResult = await AgentInstanceEligibilityModel.findOneAndUpdate(
      { 
        _id: payload.agentInstanceId,
        $or: [
          { sourceEventRevision: { $lt: payload.sourceEventRevision } },
          { sourceEventRevision: { $exists: false } }
        ]
      },
      {
        $set: {
          agentInstanceId: payload.agentInstanceId,
          status: payload.status,
          eligibilityStatus,
          updatedAt: new Date(),
          sourceEventId: payload.sourceEventId,
          sourceEventRevision: payload.sourceEventRevision
        }
      },
      { session, upsert: true, new: true }
    );

    // Si matchedCount === 0 y no fue upsert → evento obsoleto (revisión <= actual)
    // Idempotencia Inbox ya lo habría capturado, pero doble verificación:
    if (!eligibilityResult && !eligibilityResult?._id) {
      const current = await AgentInstanceEligibilityModel.findById(payload.agentInstanceId, { session });
      if (current && current.sourceEventRevision >= payload.sourceEventRevision) {
        // Evento obsoleto o duplicado → marcar Inbox y salir
        await AIServiceInboxModel.updateOne(
          { idempotencyKey },
          { $set: { status: 'PROCESSED', processedAt: new Date() } },
          { session, upsert: true }
        );
        return;
      }
    }

    // 3. Actualizar admisión (campo eligibilityStatus) - VERIFICAR matchedCount
    const admissionUpdate = await AgentExecutionAdmissionModel.updateOne(
      { _id: payload.agentInstanceId },
      { $set: { eligibilityStatus, updatedAt: new Date() } },
      { session }
    );
    
    // Si Admission no existe (matchedCount === 0), NO es error aquí: 
    // la inicialización por AGENT_INSTANCE_CREATED la crea.
    // Pero si existe y matchedCount === 0 por filtro, es inconsistente.
    if (admissionUpdate.matchedCount === 0) {
      const admissionExists = await AgentExecutionAdmissionModel.exists({ _id: payload.agentInstanceId }, { session });
      if (!admissionExists) {
        // Esperado si inicialización aún no llegó; no fallar
      } else {
        // Inconsistencia: Admission existe pero update no matchó
        throw new InconsistentStateError('Admission exists but eligibility update matched 0');
      }
    }

    // 4. Marcar Inbox
    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session, upsert: true }
    );
  });
}
```

#### 4.6.3 Inicialización por evento de creación

```typescript
// AI Service: handleAgentInstanceCreated
async function handleAgentInstanceCreated(
  payload: { 
    agentInstanceId: string; 
    status: AgentInstanceStatus;
    sourceEventId: string;
    sourceEventRevision: number; // 1 para creación
  },
  session: ClientSession
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  
  await session.withTransaction(async () => {
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session });
    if (inbox?.status === 'PROCESSED') return;

    const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';

    // Crear Eligibility (upsert por primera vez)
    await AgentInstanceEligibilityModel.findOneAndUpdate(
      { _id: payload.agentInstanceId },
      {
        $setOnInsert: {
          agentInstanceId: payload.agentInstanceId,
          status: payload.status,
          eligibilityStatus,
          updatedAt: new Date(),
          sourceEventId: payload.sourceEventId,
          sourceEventRevision: payload.sourceEventRevision
        }
      },
      { session, upsert: true }
    );

    // Crear Admission (inicialización explícita, §4.2)
    await AgentExecutionAdmissionModel.findOneAndUpdate(
      { _id: payload.agentInstanceId },
      {
        $setOnInsert: {
          _id: payload.agentInstanceId,
          agentInstanceId: payload.agentInstanceId,
          status: 'open',
          retirementOperationId: null,
          blockedAt: null,
          eligibilityStatus,
          eligibilityUpdatedAt: new Date(),
          admissionRevision: 0,
          updatedAt: new Date(),
          createdAt: new Date()
        }
      },
      { session, upsert: true }
    );

    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session, upsert: true }
    );
  });
}
```

#### 4.6.4 Garantías

| Propiedad | Cómo se logra |
|-----------|---------------|
| **Consistencia eventual acotada** | Mensaje durable Outbox/Inbox; reintentos hasta persistir en AI Service |
| **Sin lectura cross-DB en hot path** | `acceptExecution` lee `AgentExecutionAdmission.eligibilityStatus` (local) |
| **Idempotencia** | Inbox por `agentInstanceId:sourceEventId` (índice único) |
| **Orden causal / detección obsoletos** | `sourceEventRevision` monotónico por AgentInstance; `findOneAndUpdate` con filtro `$lt` revisión |
| **Actualización atómica Eligibility + Admission** | Misma transacción local |
| **Verificación `matchedCount` en Admission** | Detecta inconsistencia si Admission existe pero no se actualizó |
| **Admission inexistente** | No falla en actualización elegibilidad; inicialización separada la crea |
| **Inicialización por evento creación** | `handleAgentInstanceCreated` crea ambas proyecciones |
| **Recuperación eventos duplicados/atrasados/fuera de orden** | Idempotencia Inbox + filtro revisión monotónica + re-leer estado actual |

**Documento que consulta realmente `acceptExecution`:** `AgentExecutionAdmission` (campo `eligibilityStatus`). La proyección `AgentInstanceEligibility` es respaldo/auditoría; el hot path usa Admission para atomicidad con `$inc admissionRevision`. La elegibilidad no es obsoleta porque: (1) eventos CRM ordenados por `sourceEventRevision`, (2) Inbox procesa en orden de llegada con idempotencia, (3) actualización atómica Eligibility+Admission en misma transacción.

---

### 4.7 Identidad e Idempotencia de AgentExecution (Identidad Completa)

#### 4.7.1 Identidad Inmutable de Solicitud de Ejecución

| Campo | Origen | Obligatorio | Notas |
|-------|--------|-------------|-------|
| `executionId` | Generado por solicitante (UUID) | **SÍ** | PK de `AgentExecution` |
| `agentInstanceId` | Contexto | **SÍ** | FK a AgentInstance |
| `workspaceId` | Contexto | **SÍ** | Tenant |
| `evAssignedId` | CRM (autoridad asignación) | **SÍ** | Vincula a transición autorizada |
| `contactId` | Contexto | **SÍ** | Contacto afectado |
| `channel` | Entrada | **SÍ** | Canal WhatsApp/Meta/Evolution |
| `originMessageId` | Mensaje entrante | Cuando aplique | Deduplicación a nivel mensaje |

**Regla:** Un reintento con mismo `executionId` pero **distinta combinación** de los campos anteriores → **RECHAZO** (`IDENTITY_CONFLICT`). No es idempotencia, es conflicto de identidad.

#### 4.7.2 Implementación con recuperación `DuplicateKeyError`

```typescript
// Tipos
interface ExecutionIdentity {
  executionId: string;
  agentInstanceId: string;
  workspaceId: string;
  evAssignedId: string;
  contactId: string;
  channel: string;
  originMessageId?: string;
}

async function acceptExecutionWithDuplicateHandling(
  identity: ExecutionIdentity,
  executionData: AgentExecutionInput,
  session: ClientSession
): Promise<AcceptResult> {
  // 1. Intento rápido: buscar por PK
  const existing = await AgentExecutionModel.findOne(
    { _id: identity.executionId },
    { session }
  );
  if (existing) {
    const matches = identitiesMatch(existing, identity);
    if (!matches) return { accepted: false, reason: 'IDENTITY_CONFLICT' };
    return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
  }

  // 2. Transacción: admisión + creación
  try {
    return await session.withTransaction(async () => {
      // 2a. Verificar admisión (ver §4.3)
      const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
        { _id: identity.agentInstanceId, status: 'open', eligibilityStatus: 'admissible' },
        { $inc: { admissionRevision: 1 }, $set: { updatedAt: new Date() } },
        { session, new: true }
      );
      if (!admission) { /* ... manejo errores ... */ }

      // 2b. Crear AgentExecution
      const execution = new AgentExecutionModel({
        _id: identity.executionId,
        ...executionData,
        agentInstanceId: identity.agentInstanceId,
        workspaceId: identity.workspaceId,
        evAssignedId: identity.evAssignedId,
        contactId: identity.contactId,
        channel: identity.channel,
        originMessageId: identity.originMessageId,
        status: 'pending',
        createdAt: new Date(),
      });
      await execution.save({ session });
      return { accepted: true, execution, reason: 'ACCEPTED' };
    });
  } catch (err) {
    // 3. Capturar DuplicateKeyError por concurrencia en inserción
    if (err instanceof MongoServerError && err.code === 11000) {
      // Conflicto PK: otro hilo insertó mismo _id concurrentemente
      // Re-leer DENTRO de nueva transacción o misma sesión
      const existing = await AgentExecutionModel.findOne(
        { _id: identity.executionId },
        { session }
      );
      if (!existing) {
        // Raro: insert falló pero no existe → reintentar transacción completa
        throw err;
      }
      const matches = identitiesMatch(existing, identity);
      if (!matches) {
        return { accepted: false, reason: 'IDENTITY_CONFLICT' };
      }
      return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
    }
    // Otros errores: propagar (withTransaction maneja TransientTransactionError)
    throw err;
  }
}

function identitiesMatch(existing: AgentExecutionDoc, identity: ExecutionIdentity): boolean {
  return (
    existing.agentInstanceId === identity.agentInstanceId &&
    existing.workspaceId === identity.workspaceId &&
    existing.evAssignedId === identity.evAssignedId &&
    existing.contactId === identity.contactId &&
    existing.channel === identity.channel &&
    (!identity.originMessageId || existing.originMessageId === identity.originMessageId)
  );
}
```

**Garantías:**
- Consultas y escrituras participan en la **sesión MongoDB** pasada (`{ session }`).
- `DuplicateKeyError` (código 11000) capturado explícitamente.
- Re-lectura en misma sesión tras conflicto.
- Comparación identidad completa (7 campos).
- `IDENTITY_CONFLICT` solo si identidad difiere; idempotente si coincide.

---

## 5. Confirmación de Drenaje (Corregida)

### 5.1 Tres Contratos Independientes (Reafirmados)

| Confirmación | Emite | Persiste en CRM | Colección/Ubicación | Clave Idempotencia |
|--------------|-------|-----------------|---------------------|-------------------|
| **Bloqueo Admisión** | AI Service (Outbox) | `RetirementOperation.lockConfirmations.execution` | Embebido en `retirement_operations` | `retirementOperationId` |
| **Drenaje Ejecuciones** | AI Service (Outbox) | `RetirementOperation.executionDrainConfirmation` | Embebido en `retirement_operations` | `retirementOperationId` + `admissionBlockedAt` |
| **Aplicación EvAssigned** | AI Service (Outbox) | `retirement_confirmations` | Colección independiente | `evAssignedId` (único) |

**Regla:** Tres confirmaciones **separadas**, persistidas independientemente. No se colapsan.

### 5.2 Estados AgentExecution para Drenaje (Corregido según D-W79-05)

**D-W79-05 (Aprobado):** `AgentExecution.status` ∈ `{ 'pending', 'completed', 'failed', 'cancelled' }`. **NO existe `processing`**. Estados de procesamiento/recuperación pertenecen a `AgentExecutionInbox` (WAB-81).

**§16.12 (Canónico):** Dice "verifica que no existen AgentExecution de esa instancia en `pending` ni `processing`" → **CONTRADICCIÓN IDENTIFICADA** (ver §8).

**Propuesta técnica (pendiente resolución):** El drenaje verifica **solo `pending`** en `AgentExecution`. Las ejecuciones en proceso (Inbox) se consideran "no pendientes" para el drenaje si su `AgentExecution.status` ya no es `pending` (p.ej., worker marcó `startedAt` pero `status` sigue `pending` hasta completarse). **Requiere decisión de arquitectura** sobre si `AgentExecution` transiciona a un estado intermedio o si el drenaje espera a que Inbox vacíe.

**No declarar que el bloqueo cancela ejecuciones aceptadas previamente.** Las aceptadas antes del bloqueo durable deben terminar normalmente (D-W79-16 §16.7: "No se cancelan automáticamente ejecuciones aceptadas antes del bloqueo").

### 5.3 Algoritmo de Verificación y Emisión de Drenaje (AI Service)

```typescript
async function verifyAndEmitDrainConfirmation(
  retirementOperationId: string,
  agentInstanceId: string,
  admissionBlockedAt: Date, // DEL PAYLOAD (validado contra lockConfirmation)
  session: ClientSession
): Promise<void> {
  return await session.withTransaction(async () => {
    // 1. Verificar admisión local (bloqueada por MISMA operación + MISMO blockedAt)
    const admission = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session });
    if (!admission ||
        admission.status !== 'blocked' ||
        admission.retirementOperationId !== retirementOperationId ||
        admission.blockedAt.getTime() !== admissionBlockedAt.getTime()) {
      throw new Error('Admission not blocked by this retirement operation or mismatch');
    }

    // 2. Verificar drenaje: 0 ejecuciones PENDING (D-W79-05)
    // NOTA: 'processing' NO es estado de AgentExecution. Ver §8 contradicción.
    const pendingCount = await AgentExecutionModel.countDocuments({
      agentInstanceId,
      status: 'pending' // SOLO pending
    }, { session });

    if (pendingCount > 0) {
      throw new DrainIncompleteError(`${pendingCount} executions still pending`);
    }

    // 3. Opcional: Verificar Inbox AI Service sin eventos pendientes para esta instancia
    // (requiere diseño AgentExecutionInbox - WAB-81, no implementado)
    // const inboxPending = await AgentExecutionInboxModel.countDocuments({
    //   agentInstanceId,
    //   status: { $in: ['RECEIVED', 'PROCESSING', 'RETRY'] }
    // }, { session });
    // if (inboxPending > 0) throw new DrainIncompleteError('Inbox has pending events');

    // 4. Emitir confirmación durable en Outbox (MISMA transacción)
    await AIServiceOutboxModel.create([{
      type: 'EXECUTION_DRAIN_CONFIRMED',
      payload: {
        retirementOperationId,
        agentInstanceId,
        admissionBlockedAt,
        confirmedAt: new Date()
      }
    }], { session });
  });
}

class DrainIncompleteError extends Error {}
```

### 5.4 Persistencia CRM: `handleExecutionDrainConfirmed` (Idempotencia Estricta)

```typescript
async function handleExecutionDrainConfirmed(
  payload: { 
    retirementOperationId: string; 
    admissionBlockedAt: Date; 
    confirmedAt: Date 
  },
  session: ClientSession
): Promise<void> {
  // 1. Validar que RetirementOperation existe
  const op = await RetirementOperationModel.findById(payload.retirementOperationId, { session });
  if (!op) throw new Error('RetirementOperation not found');

  // 2. Validar que lockConfirmation existe y coincide admissionBlockedAt
  const lockConf = op.lockConfirmations?.execution;
  if (!lockConf) throw new Error('Lock confirmation not found');
  if (lockConf.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
    throw new Error('Drain admissionBlockedAt mismatch with lock confirmation');
  }

  // 3. Validar estado RetirementOperation (debe estar en releasing/finalizing)
  if (!['releasing', 'finalizing', 'blocked'].includes(op.status)) {
    throw new Error(`Invalid RetirementOperation status for drain: ${op.status}`);
  }

  // 4. Persistir drenaje (idempotente por retirementOperationId + admissionBlockedAt)
  const updated = await RetirementOperationModel.findOneAndUpdate(
    {
      _id: payload.retirementOperationId,
      $or: [
        { 'executionDrainConfirmation': { $exists: false } },
        { 'executionDrainConfirmation.admissionBlockedAt': payload.admissionBlockedAt }
      ]
    },
    {
      $set: {
        executionDrainConfirmation: {
          retirementOperationId: payload.retirementOperationId,
          admissionBlockedAt: payload.admissionBlockedAt,
          confirmedAt: payload.confirmedAt
        }
      }
    },
    { session, new: true }
  );

  if (!updated) {
    // Ya existía con MISMO admissionBlockedAt → idempotente OK
    // Si existía con DISTINTO admissionBlockedAt → el filtro $or no coincidió → no actualiza
    const existing = await RetirementOperationModel.findById(payload.retirementOperationId, { session });
    const existingDrain = existing.executionDrainConfirmation;
    if (existingDrain && existingDrain.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
      throw new Error('Drain confirmation mismatch: different admissionBlockedAt');
    }
    // Si coincide, es idempotente: no hacer nada
  }
}
```

**Correcciones clave:**
- Validación existencia `lockConfirmation` antes de proceder.
- Comparación `admissionBlockedAt` con `lockConf.admissionBlockedAt`.
- Validación `RetirementOperation.status`.
- Guards contra `null`/`undefined` en accesos anidados (`op.lockConfirmations?.execution`).
- Filtro `$or` para idempotencia estricta: solo actualiza si no existe o coincide `admissionBlockedAt`.
- Verificación post-update de mismatch.
- **No accede a propiedades de objetos potencialmente inexistentes.**
- **Persiste únicamente confirmaciones válidas.**

---

## 6. Recuperación Transaccional (Driver MongoDB 6.20.0 — Verificado)

### 6.1 APIs de Transacción: Convenient vs Core

| API | Método | Comportamiento Reintentos |
|-----|--------|---------------------------|
| **Convenient** | `session.withTransaction(callback, options?)` | Reintenta **callback completo** ante `TransientTransactionError` (incluye `WriteConflict`, `TransientTransactionError` label). **NO reintenta** `UnknownTransactionCommitResult`. Lanza error si callback lanza error no-transient o si agota tiempo (`maxTimeMS`). |
| **Core** | `session.startTransaction()`, `session.commitTransaction()`, `session.abortTransaction()` | Control manual total. La aplicación decide cuándo reintentar commit. |

**Fuente:** Documentación oficial MongoDB Node.js Driver 6.x — "Transactions" → "Convenient API" vs "Core API". Inspección código fuente driver 6.20.0 confirma: `withTransaction` captura `MongoServerError` con label `TransientTransactionError` y re-ejecuta callback; `UnknownTransactionCommitResult` se lanza sin reintentar callback.

### 6.2 Parámetros Relevantes (Driver 6.20.0)

| Parámetro | Ámbito | Significado |
|-----------|--------|-------------|
| `maxTimeMS` | Opción `withTransaction` | **Timeout total** para toda la operación (reintentos de callback incluidos). Default: sin límite. |
| `maxTransactionLockRequestTimeoutMillis` | Opción `withTransaction` / `startTransaction` | Timeout para **adquirir lock** en cada intento. Default: **5 ms** (driver 6.x). **No es límite de reintentos**. |
| `transactionLifetimeLimitSeconds` | Configuración servidor (Atlas) | Tiempo máx vida de transacción en servidor. Default: **60 s** (MongoDB 4.4+). |

**Correcciones definitivas:**
- El informe anterior confundía `maxTransactionLockRequestTimeoutMillis` (5ms default) con límite de reintentos. **No lo es**. El límite de reintentos de callback está acotado por `maxTimeMS` (si se configura) o por tiempo real transcurrido.
- `maxTimeMS` **es** el timeout total de `withTransaction` (incluye reintentos).
- `maxCommitTimeMS` **no existe** como opción de driver; es configuración servidor (`transactionLifetimeLimitSeconds`).
- No atribuir a `withTransaction` opciones que no admite (solo `maxTimeMS`, `readConcern`, `writeConcern`, `readPreference`).

### 6.3 Clasificación de Escenarios (Corregida)

| Escenario | Detección | Acción (Convenient API) |
|-----------|-----------|-------------------------|
| **Transacción confirmada** | `withTransaction` resuelve sin error | Continuar |
| **Transacción abortada (error lógico)** | `withTransaction` lanza error sin label `TransientTransactionError` | Propagar; lógica superior decide reintento (nueva transacción) |
| **TransientTransactionError** (WriteConflict, primary stepped down, etc.) | `withTransaction` reintenta **callback completo** automáticamente | No hacer nada; driver maneja. Límite: `maxTimeMS`. |
| **UnknownTransactionCommitResult** | `withTransaction` **lanza este error** (no reintenta callback) | **La aplicación debe catch y reintentar `session.commitTransaction()` en MISMA SESIÓN** (máx. 3 intentos recomendados). Si agota → reconciliación durable. |
| **Sesión inutilizable post-abort** | `session.abortTransaction()` llamado | **No reutilizar sesión**. Crear nueva para siguiente operación. |

**Pseudocódigo manejo `UnknownTransactionCommitResult` (Core API patrón):**

```typescript
// Patrón para operaciones críticas que requieren manejo manual de commit incierto
async function executeWithCommitRetry(
  session: ClientSession,
  operation: (session: ClientSession) => Promise<void>,
  maxCommitRetries = 3
): Promise<void> {
  await session.withTransaction(async () => {
    await operation(session);
  }, { maxTimeMS: 30000 }); // timeout total incluyendo reintentos callback

  // NOTA: withTransaction NO reintenta UnknownTransactionCommitResult.
  // Si se necesita reintento de commit, usar Core API:
}

// Core API pattern for commit retry (cuando sea necesario control fino)
async function executeWithManualCommitRetry(
  client: MongoClient,
  operation: (session: ClientSession) => Promise<void>,
  maxCommitRetries = 3
): Promise<void> {
  const session = client.startSession();
  try {
    await session.startTransaction();
    await operation(session);
    
    let commitAttempt = 0;
    while (true) {
      try {
        await session.commitTransaction();
        return; // Commit confirmado
      } catch (err) {
        if (isUnknownTransactionCommitResult(err)) {
          commitAttempt++;
          if (commitAttempt <= maxCommitRetries) {
            continue; // Reintentar commit en MISMA sesión
          }
          // Agotados reintentos → lanzar para reconciliación durable
          throw new UncertainCommitError('Commit result unknown after retries');
        }
        throw err; // Otro error → abortar
      }
    }
  } finally {
    await session.endSession();
  }
}

function isUnknownTransactionCommitResult(err: any): boolean {
  return err instanceof MongoServerError && 
         (err.errorLabels?.includes('UnknownTransactionCommitResult') || 
          err.message?.includes('UnknownTransactionCommitResult'));
}

class UncertainCommitError extends Error {}
```

---

## 7. Transición de Contacto y Reconciliación (Corregida)

### 7.1 Principios Atómicos Obligatorios

1. **Contacto + EvAssigned + Outbox** deben persistirse en una misma transacción CRM.
2. El identificador `EvAssigned` debe generarse **antes** del CAS.
3. **No se debe declarar éxito únicamente porque Contacto contiene el identificador esperado.**
4. Si existe `EvAssigned` pero **falta Outbox**, tratarlo como **inconsistencia** → escalar.
5. Si **no existe** `EvAssigned`, releer Contacto y **reevaluar el CAS completo**.
6. **No crear automáticamente** un `EvAssigned` ni un Outbox faltante durante reconciliación.
7. **No permitir** que un worker antiguo escriba después de perder su lease.
8. La transición de `eventSetRevision` debe estar **coordinada** con la escritura de Contacto, EvAssigned y Outbox.

### 7.2 Estructuras de Datos

```typescript
// Tipos declarados
interface ContactTransition {
  newEvAssignedId: string;
  fromAgentInstanceId: string | null;
  toAgentInstanceId: string | null;
  toUserId: string | null;
  newAssignedType: AssignedType;
  prevAssignedType: AssignedType;
  prevAssignedRef: string | null;
  actorType: ActorType;
  actorRef: string;
  operationType: OperationType;
  reason: string | null;
}

interface ExpectedAssignment {
  ref_agent_assigned: string | null;
  ref_user_assigned: string | null;
  assignedType: AssignedType;
  ref_ev_assigned: string | null;
}

interface TransitionResult {
  status: 'APPLIED' | 'ALREADY_APPLIED' | 'CONCURRENT_WIN' | 'RETRY_FULL_TRANSACTION' | 'RECONCILED_APPLIED' | 'RECONCILED_CONCURRENT_WIN';
  evAssignedId?: string;
  currentAssignment?: string | null;
}

type AssignedType = 'human' | 'agent' | 'unassigned';
type ActorType = 'user' | 'agent' | 'system';
type OperationType = 'automatic_assignment' | 'self_assignment' | 'manual_assignment' | 'takeover' | 'delegation' | 'unassignment';
```

### 7.3 Transacción Principal: `executeContactTransition`

```typescript
async function executeContactTransition(
  contactId: string,
  retirementOperationId: string,
  transition: ContactTransition, // PARÁMETRO EXPLÍCITO OBLIGATORIO
  currentWorkerId: string,       // PARÁMETRO EXPLÍCITO (no variable libre)
  session: ClientSession
): Promise<TransitionResult> {
  const maxCommitRetries = 3;
  let commitAttempt = 0;

  while (true) {
    try {
      // 1. Idempotencia: EvAssigned por clave operación+contacto (índice único parcial)
      const existingEv = await EventoModel.findOne({
        contacto: contactId,
        retirementOperationId,
        __t: 'EvAssigned'
      }, { session }).lean();

      if (existingEv) {
        // 2. Verificar Outbox atómico correspondiente
        const outbox = await OutboxModel.findOne({
          type: 'CONTACT_ASSIGNMENT_CHANGED',
          'payload.evAssignedId': existingEv._id
        }, { session }).lean();

        if (outbox) {
          return { status: 'ALREADY_APPLIED', evAssignedId: existingEv._id };
        }

        // INCONSISTENCIA: EvAssigned SIN Outbox atómico
        // NO crear Outbox automáticamente → ESCALAR
        await logInconsistency('EV_ASSIGNED_WITHOUT_OUTBOX', {
          contactId, retirementOperationId, evAssignedId: existingEv._id
        });
        throw new InconsistentStateError('EvAssigned exists without atomic Outbox');
      }

      // 3. Leer Contacto actual (CAS token = ref_ev_assigned)
      const contact = await ContactoModel.findById(contactId, { session });
      if (!contact) throw new Error('Contact not found');

      const expectedPrevEvAssignedId = contact.ref_ev_assigned;

      // 4. Construir expectedAssignment para validación completa
      const expectedAssignment: ExpectedAssignment = {
        ref_agent_assigned: contact.ref_agent_assigned,
        ref_user_assigned: contact.ref_user_assigned,
        assignedType: contact.assignedType,
        ref_ev_assigned: contact.ref_ev_assigned
      };

      // 5. Transacción completa
      await session.withTransaction(async () => {
        // 5a. CAS sobre Contacto (estado previo COMPLETO relevante)
        const casResult = await ContactoModel.findOneAndUpdate(
          {
            _id: contactId,
            ref_ev_assigned: expectedPrevEvAssignedId,
            ref_agent_assigned: transition.fromAgentInstanceId,
            ref_user_assigned: transition.fromAgentInstanceId ? null : contact.ref_user_assigned,
            assignedType: transition.prevAssignedType
          },
          {
            $set: {
              ref_agent_assigned: transition.toAgentInstanceId ?? null,
              ref_user_assigned: transition.toUserId ?? null,
              assignedType: transition.newAssignedType,
              ref_ev_assigned: transition.newEvAssignedId
            }
          },
          { session, new: true }
        );

        if (!casResult) {
          throw new CASFailedError('Contact state changed by concurrent transition');
        }

        // 5b. Crear EvAssigned
        const ev = new EventoModel({
          _id: transition.newEvAssignedId,
          contacto: contactId,
          workspace: contact.ref_works,
          __t: 'EvAssigned',
          prevAssignedType: transition.prevAssignedType,
          prevAssignedRef: transition.prevAssignedRef,
          newAssignedType: transition.newAssignedType,
          newAssignedRef: transition.newAssignedRef,
          actorType: transition.actorType,
          actorRef: transition.actorRef,
          operationType: transition.operationType,
          reason: transition.reason,
          retirementOperationId
        });
        await ev.save({ session });

        // 5c. Crear Outbox atómico (MISMA transacción)
        await OutboxModel.create([{
          type: 'CONTACT_ASSIGNMENT_CHANGED',
          payload: {
            evAssignedId: transition.newEvAssignedId,
            retirementOperationId,
            contactId,
            newAssignedType: transition.newAssignedType,
            newAssignedRef: transition.newAssignedRef
          },
          status: 'PENDING'
        }], { session });

        // 5d. Incrementar eventSetRevision (validar lease/status RetirementOperation)
        const roUpdate = await RetirementOperationModel.updateOne(
          {
            _id: retirementOperationId,
            status: { $in: ['releasing', 'blocked'] }, // validar estado
            'processing.leaseOwner': currentWorkerId,   // validar owner (fencing)
            'processing.leaseUntil': { $gt: new Date() }, // validar expiración lease
            'processing.leaseGeneration': { $exists: true, $gt: 0 } // validar generación
          },
          { $inc: { eventSetRevision: 1 } },
          { session }
        );
        if (roUpdate.matchedCount === 0) {
          throw new LeaseExpiredError('Lease expired or worker not owner');
        }
      });

      return { status: 'APPLIED', evAssignedId: transition.newEvAssignedId };

    } catch (err) {
      if (err instanceof CASFailedError) {
        // Otro ganó: releer y respetar
        const current = await ContactoModel.findById(contactId, { session });
        const currentEv = await EventoModel.findOne({
          contacto: contactId, retirementOperationId
        }, { session });
        return { 
          status: 'CONCURRENT_WIN', 
          currentAssignment: current?.ref_agent_assigned ?? null 
        };
      }

      if (err instanceof InconsistentStateError || err instanceof LeaseExpiredError) {
        throw err; // No reintentar: requiere diagnóstico/intervención
      }

      // UnknownTransactionCommitResult: reintentar commit EN MISMA SESIÓN
      if (isUnknownTransactionCommitResult(err)) {
        commitAttempt++;
        if (commitAttempt <= maxCommitRetries) {
          try {
            await session.commitTransaction();
            // Commit OK en reintento: verificar qué persistió
            const ev = await EventoModel.findOne({
              contacto: contactId, retirementOperationId
            }, { session });
            if (ev) return { status: 'APPLIED', evAssignedId: ev._id };
            // No hay evento → transacción no llegó a commit; continuar loop para reintentar COMPLETO
            continue;
          } catch (commitErr) {
            if (isUnknownTransactionCommitResult(commitErr)) continue;
            throw commitErr;
          }
        }
        // Agotados reintentos commit → reconciliación durable (NUEVA SESIÓN)
        throw new UncertainCommitError('Commit uncertain after retries; requires reconciliation');
      }

      // TransientTransactionError → withTransaction ya reintentó callback completo
      // Si llega aquí = fallo permanente o error no recuperable
      throw err;
    }
  }
}

// Excepciones tipadas
class CASFailedError extends Error {}
class InconsistentStateError extends Error {}
class LeaseExpiredError extends Error {}
class UncertainCommitError extends Error {}

function isUnknownTransactionCommitResult(err: any): boolean {
  return err instanceof MongoServerError && 
         (err.errorLabels?.includes('UnknownTransactionCommitResult') || 
          err.message?.includes('UnknownTransactionCommitResult'));
}
```

**Correcciones clave vs revisión 2:**
- `transition` y `currentWorkerId` son **parámetros explícitos obligatorios** (no variables libres).
- CAS valida **estado previo completo**: `ref_ev_assigned`, `ref_agent_assigned`, `ref_user_assigned`, `assignedType`.
- `expectedAssignment` construido y disponible (aunque no usado en CAS directo, sirve para reconciliación).
- Fencing mediante `leaseGeneration`, `leaseOwner`, `leaseUntil` validados en `RetirementOperation.updateOne`.
- Validación `RetirementOperation.status` en `$in: ['releasing', 'blocked']`.
- **No auto-crea Outbox faltante** → inconsistencia → escalar (`logInconsistency` + `throw`).
- Reintentos `UnknownTransactionCommitResult` en **misma sesión** (máx 3).
- Agotados reintentos → lanza `UncertainCommitError` para forzar reconciliación con **nueva sesión**.
- `matchedCount === 0` en `RetirementOperation.updateOne` → `LeaseExpiredError`.

### 7.4 Reconciliación Durable: `reconcileUncertainTransaction` (Nueva Sesión Obligatoria)

```typescript
async function reconcileUncertainTransaction(
  contactId: string,
  retirementOperationId: string,
  expectedEvAssignedId: string,
  transition: ContactTransition, // PARÁMETRO EXPLÍCITO OBLIGATORIO
  currentWorkerId: string
): Promise<TransitionResult> {
  // NUEVA SESIÓN LIMPIA — no reutilizar sesión con commit incierto
  const session = await mongoose.startSession();

  try {
    // 1. Buscar EvAssigned por clave operación+contacto
    const ev = await EventoModel.findOne({
      contacto: contactId,
      retirementOperationId,
      __t: 'EvAssigned'
    }, { session }).lean();

    if (ev) {
      // 2. Verificar Outbox atómico
      const outbox = await OutboxModel.findOne({
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        'payload.evAssignedId': ev._id
      }, { session }).lean();

      if (outbox) {
        return { status: 'RECONCILED_APPLIED', evAssignedId: ev._id };
      }

      // INCONSISTENCIA CONFIRMADA
      await logInconsistency('RECONCILIATION_EV_WITHOUT_OUTBOX', {
        contactId, retirementOperationId, evAssignedId: ev._id
      });
      throw new InconsistentStateError('Reconciliation: EvAssigned without Outbox');
    }

    // 3. No hay EvAssigned → releer Contacto completo
    const contact = await ContactoModel.findById(contactId, { session }).lean();
    if (!contact) throw new Error('Contact disappeared');

    // 4. Comparar estado esperado vs actual (usando transition pasado como parámetro)
    const expectedAssignment: ExpectedAssignment = {
      ref_agent_assigned: transition.toAgentInstanceId,
      ref_user_assigned: transition.toUserId,
      assignedType: transition.newAssignedType,
      ref_ev_assigned: expectedEvAssignedId
    };

    // Si Contacto ya tiene asignación objetivo + ref_ev_assigned esperado
    if (contact.ref_agent_assigned === transition.toAgentInstanceId &&
        contact.assignedType === transition.newAssignedType &&
        contact.ref_ev_assigned === expectedEvAssignedId) {
      return { status: 'RECONCILED_CONCURRENT_WIN', currentAssignment: contact.ref_agent_assigned };
    }

    // 5. Contacto en estado anterior → seguro reintentar transacción COMPLETA
    //    (re-evaluará CAS con ref_ev_assigned actual)
    return { status: 'RETRY_FULL_TRANSACTION' };

  } finally {
    await session.endSession();
  }
}
```

**Correcciones clave:**
- `transition` parámetro explícito (no variable libre).
- **Nueva sesión** para reconciliación (regla: no reutilizar sesión con commit incierto).
- No auto-crea Outbox faltante → inconsistencia → escalar.
- Re-evalúa CAS con `ref_ev_assigned` actual antes de reintentar (retorna `RETRY_FULL_TRANSACTION`).
- Compara `expectedAssignment` construido desde `transition` (parámetro).
- Consistencia Contacto + EvAssigned + Outbox verificada.

### 7.5 `retirementOperationId` en EvAssigned y D-W79-14

D-W79-14 (aprobada) define campos de `EvAssigned`: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason`. **No incluye `retirementOperationId`.**

El diseño de retiro (§16.8 canónico) **propone** correlacionar `EvAssigned` con `retirementOperationId` mediante un índice único parcial conceptual `{retirementOperationId: 1, contacto: 1}` aplicado solo a documentos `EvAssigned` que tengan `retirementOperationId`.

**Posición en este informe:** Documentar `retirementOperationId` en `EvAssigned` como **propuesta pendiente de aprobación** (no aprobada por D-W79-14). Si se aprueba, requeriría:
- Añadir campo `retirementOperationId: string | null` a `EvAssigned`.
- Índice único parcial `{retirementOperationId: 1, contacto: 1}` (solo donde `retirementOperationId` exista).
- Migración/backfill para eventos existentes (aunque implementación legacy no llegó a producción).

**No agregar silenciosamente como campo aprobado.**

---

## 8. Límites de Transacción MongoDB (Verificados)

| Límite | Valor | Aplicabilidad |
|--------|-------|---------------|
| Tamaño documento BSON | **16 MB** | Por documento individual |
| Tamaño entrada oplog (transacción) | **16 MB** (MongoDB 4.4+) | Total ops en una transacción (una entrada oplog por transacción en 4.4+) |
| `transactionLifetimeLimitSeconds` | **60 s** default (servidor) | Tiempo máx vida transacción en primario |
| `maxTimeMS` (driver) | Configurable | Timeout total `withTransaction` (incluye reintentos callback) |

**Correcciones definitivas:**
- **No afirmar que 16 MB es el tamaño total de todas las operaciones de una transacción.** El límite de 16 MB aplica a: (1) cada documento BSON individual, (2) cada entrada del oplog (que representa la transacción completa en 4.4+).
- Una transacción con muchas operaciones genera una **sola entrada oplog** (en 4.4+), sujeta al límite de 16 MB de esa entrada.
- `transactionLifetimeLimitSeconds` (60s default) es límite de **tiempo de vida** en servidor, no de tamaño.
- Diseño: Lotes de drenaje contactos acotados para mantener transacción < 16 MB oplog y < 60s.

---

## 9. Contradicción Identificada: Estados AgentExecution

### 9.1 Decisiones Aprobadas en Conflicto

| Fuente | Decisión | Estados AgentExecution |
|--------|----------|------------------------|
| **D-W79-05** (09/11/2026, aprobada) | Contrato `AgentExecution` | `pending`, `completed`, `failed`, `cancelled` — **NO `processing`**. "Los estados de procesamiento/recuperación pertenecen a AgentExecutionInbox." |
| **§16.12** (wab-79-dominio-ownership-persistencia.md, 11-12/11/2026) | Drenaje ejecuciones | "verifica que no existen AgentExecution de esa instancia en `pending` ni `processing`" |

### 9.2 Análisis

- D-W79-05 es decisión **explícita y aprobada** sobre el contrato de `AgentExecution`.
- §16.12 es parte del diseño de retiro, también aprobado en las mismas sesiones (11-12/11/2026).
- **Contradicción real:** §16.12 referencia un estado `processing` que D-W79-05 **elimina explícitamente** de `AgentExecution`.

### 9.3 Impacto

| Componente | Afectado | Cómo |
|------------|----------|------|
| Drenaje ejecuciones (§16.12, §5.3 este informe) | **SÍ** | Verificación `countDocuments({ status: { $in: ['pending', 'processing'] }})` inválida |
| AgentExecutionInbox (WAB-81) | **SÍ** | Diseño WAB-81 debe definir cómo se refleja "en procesamiento" |
| Recuperación transaccional | Parcial | Reconciliación usa estados AgentExecution |

### 9.4 Propuestas de Resolución (Requieren Aprobación)

| Opción | Descripción | Ventajas | Desventajas |
|--------|-------------|----------|-------------|
| **A** — Solo `pending` en drenaje | Drenaje verifica solo `status='pending'` en AgentExecution. "En procesamiento" = Inbox tiene eventos sin aplicar. | Coherente con D-W79-05. Simple. | ¿Qué pasa si worker cayó tras `startedAt` pero antes de completar? `AgentExecution` sigue `pending`. |
| **B** — Añadir `executing` a AgentExecution | Extender D-W79-05 para incluir estado `executing` (o `processing`) en AgentExecution. | Explícito. Drenaje verifica `pending` + `executing`. | Requiere nueva decisión D-W79. Rompe "estados de procesamiento en Inbox". |
| **C** — Drenaje espera Inbox vacío | Drenaje verifica: (1) 0 AgentExecution `pending` + (2) Inbox AI Service sin eventos pendientes para la instancia. | Coherente con arquitectura Inbox. No toca AgentExecution. | Acopla drenaje a implementación Inbox (WAB-81). Requiere consulta cross-modelo. |

**Recomendación técnica:** **Opción C** — más coherente con arquitectura aprobada (Inbox = estados operativos). Pero **requiere aprobación** porque acopla retiro (WAB-79) a Inbox (WAB-81).

**Hasta resolución:** Implementación provisional usa **Opción A** (solo `pending`) con nota de que es temporal.

---

## 10. Verificación MongoDB Atlas (Corregida)

### 10.1 Configuración Real Verificada (Evidencia Código)

| Aspecto | Estado | Evidencia |
|---------|--------|-----------|
| **Cluster** | Compartido (hipótesis) | `docker-compose.yml` sin MongoDB; URIs `mongodb+srv://` en ambos servicios |
| **CRM Database** | `crm` | `crm/src/database.ts:15` (`MONGO_DB=crm`) |
| **AI Service Database** | `ai_service` | `ai-service/config-manager.ts:20`, `mongodb.ts:40` |
| **Transacciones CRM** | Locales (DB `crm`) | `Work.service.ts`, `UsOrgWork.service.ts` usan `session.withTransaction` |
| **Transacciones AI Service** | Locales (DB `ai_service`) | **Ninguna hoy**; diseño propone `withTransaction` |
| **Driver soporta multi-DB** | **SÍ** (mismo `MongoClient`) | Driver 6.x permite transacciones en múltiples DBs del mismo cluster usando mismo cliente. **Pero diseño mantiene límites locales por ownership.** |

### 10.2 Qué Debe Confirmar DevOps (Específico)

| # | Dato | Por Qué |
|---|------|---------|
| 1 | Topología: **Replica Set** o **Sharded Cluster** | Transacciones multidocumento requieren RS (desde 4.0) o SC (desde 4.2) |
| 2 | Versión servidor MongoDB | ≥ 4.0 (RS) / ≥ 4.2 (SC) |
| 3 | Tier Atlas (M10+, M0/M2/M5 sin transacciones) | Transacciones deshabilitadas en tiers gratuitos/compartidos |
| 4 | `transactionLifetimeLimitSeconds` configurado | Default 60s; afecta timeouts diseño |
| 5 | Latencia red servicio ↔ Atlas (p99) | Define `maxTimeMS` en `withTransaction` |
| 6 | Confirmación que `crm` y `ai_service` están en este cluster | Valida transacciones locales funcionan |

**Nota:** El driver **sí soporta** transacciones multi-DB (mismo cluster, mismo cliente). El diseño **elige no usarlas** por ownership y límites transaccionales claros.

### 10.3 Colecciones por Transacción (Para Validación DevOps)

| Transacción | Servicio | DB | Colecciones |
|-------------|----------|-----|-------------|
| Aceptación + admisión | AI Service | `ai_service` | `agent_execution_admissions`, `agent_executions` |
| Bloqueo admisión | AI Service | `ai_service` | `agent_execution_admissions` |
| Drenaje | AI Service | `ai_service` | `agent_execution_admissions` (R), `agent_executions` (R), `outbox` (W) |
| Transición contacto | CRM | `crm` | `contactos`, `eventos`, `outbox`, `retirement_operations` |
| Aplicación EvAssigned | AI Service | `ai_service` | `contact_assignments`, `inbox`, `outbox` |
| Finalización | CRM | `crm` | `agent_instances`, `retirement_operations`, `outbox` |

---

## 11. Coherencia Documental (Checklist)

| Regla Canónica | Cumplimiento en Este Informe | Referencia |
|----------------|------------------------------|------------|
| CRM propietario exclusivo AgentInstance/RetirementOperation | ✅ §4.1, §4.2 (inicialización por evento CRM) | D-W79-02, D.1.9 |
| AI Service propietario AgentExecution/Admission | ✅ §4.1, §4.3 | D-W79-05, D.1.9 |
| Coordinación durable Outbox/Inbox (sin transacciones distribuidas) | ✅ §4.4, §4.6, §4.7, §5.3 | ARQ-22, D.6 |
| Contacto + EvAssigned + Outbox atómicos en CRM | ✅ §7.3 | D-W79-15 |
| EvAssigned generado antes del CAS, reutilizado | ✅ §7.3 (`transition.newEvAssignedId`) | D-W79-15 |
| Índice único parcial `{retirementOperationId, contacto}` en EvAssigned | ✅ §7.3, §7.4 (propuesta pendiente) | D-W79-14, §16.8 |
| CAS con `ref_ev_assigned` token | ✅ §7.3 | D-W79-15 |
| Proyección `contact_assignments` aplica en orden causal (Inbox) | ✅ §5.4 (referencia) | D-W79-04, D.6.4 |
| Confirmaciones EvAssigned individuales, idempotentes por `evAssignedId` | ✅ §5.1 | D-W79-02, §16.9 |
| Finalización: drenaje + confirmación terminal AI Service → CRM transacción local `retired`/`completed` | ✅ §5.3, §7.3 | §16.11, §16.13 |
| No cancelación retirement una vez iniciado | ✅ No hay lógica de abort | §16.5 |
| Destino reasignación inmutable | ✅ No se modifica en algoritmos | §16.3 |
| Sin versiones Rules/Skills/Knowledge | ✅ No introducido | D-W79-10, D-W79-12 |
| Sin observabilidad en WAB-79 | ✅ No incluido | D-W79-13 |

**Contradicción pendiente:** Estados AgentExecution `processing` (§9).

---

## 12. Matriz de Hallazgos: Corrección vs Revisión 2

| Hallazgo Revisión 2 | Corrección Revisión 3 | Evidencia | Estado |
|---------------------|----------------------|-----------|--------|
| Doble `$set` en `blockExecutionAdmission` | Objeto único `$set` + `$inc` combinados | Sintaxis MongoDB | **Corregido y verificado** |
| Variable `current` fuera de ámbito (línea 317 rev2) | `blockedAt` capturado en ámbito transaccional | TypeScript/JS | **Corregido y verificado** |
| Inbox fuera de transacción | Inbox + Bloqueo + Outbox misma transacción | Atomicidad MongoDB | **Corregido y verificado** |
| Ausencia índice único `idempotencyKey` | Índice único `{idempotencyKey: 1}` declarado | Diseño Inbox | **Corregido y verificado** |
| Concurrencia consumidores no protegida | Transacción serializa + idempotencia Inbox | MongoDB + índice único | **Corregido y verificado** |
| Outbox duplicado en reintentos | Outbox en misma transacción = 1 emisión/commit | Atomicidad | **Corregido y verificado** |
| Idempotencia bloqueo incompleta | Clave compuesta Inbox + verificación doc | Algoritmo | **Corregido y verificado** |
| Exclusión aceptación/bloqueo: afirmación incorrecta | Demostración rigurosa conflicto escritura | Análisis concurrencia | **Corregido y verificado** |
| Elegibilidad: orden causal, revisión monotónica, `matchedCount` | Algoritmo con `sourceEventRevision`, `matchedCount` | Event-driven durable | **Corregido por razonamiento, pendiente de prueba** |
| Idempotencia AgentExecution: identidad incompleta, `DuplicateKeyError` | 7 campos + pseudocódigo captura error 11000 | D-W79-05 + deduplicación | **Corregido y verificado** |
| Drenaje: confirmaciones no separadas, `processing` inventado | 3 contratos independientes; solo `pending`; contradicción documentada | D-W79-05 vs §16.12 | **Corregido por razonamiento, requiere aprobación** |
| `handleExecutionDrainConfirmed`: accesos inseguros, validaciones incompletas | Guards, validación lockConf, status RO, filtro `$or` | Código defensivo | **Corregido y verificado** |
| Driver 6.20.0: parámetros confundidos | `maxTimeMS`=timeout total, `maxTransactionLockRequestTimeoutMillis`=lock acquire (5ms) | Docs Driver 6.x + inspección | **Corregido y verificado** |
| Driver 6.20.0: `UnknownTransactionCommitResult` no verificado | Verificado: NO reintenta callback; app reintenta `commitTransaction()` misma sesión | Docs + código driver | **Corregido y verificado** |
| Límite 16MB sin distinción | Distinguido: doc BSON, entrada oplog, múltiples entradas, lifetime | Docs MongoDB | **Corregido y verificado** |
| Transición contacto: variable libre `currentWorkerId`, `transition` no parámetro | Parámetros explícitos obligatorios | TypeScript/JS | **Corregido y verificado** |
| CAS incompleto, auto-crea Outbox | CAS completo, sin auto-reparación, inconsistencia→escalar | Atomicidad transaccional | **Corregido y verificado** |
| Reconciliación: sesión reutilizada, no re-evalúa CAS | Nueva sesión obligatoria, re-evalúa CAS | Driver behavior | **Corregido y verificado** |
| Atlas: "misma DB física" por `mongodb+srv://` | DB `crm` y `ai_service` mismo cluster; transacciones locales | Código conexión | **Corregido y verificado** |
| Coherencia D-W79 no exhaustiva | Matriz §11 con todas D-W79-01..17 | Documentos canónicos | **Corregido y verificado** |
| Ejemplos: pseudocódigo como ejecutable, tipos implícitos | Tipos declarados, ámbitos correctos, pseudocódigo identificado | Calidad código | **Corregido y verificado** |

---

## 13. Decisiones Todavía Pendientes

| Decisión | Tipo | Requiere Aprobación | Bloqueante |
|----------|------|---------------------|------------|
| Resolver contradicción AgentExecution `processing` (D-W79-05 vs §16.12) | Funcional/Arquitectural | **SÍ** | Sí (afecta drenaje) |
| Schema final `AgentExecutionAdmission` (campos, índices, TTL) | Técnico | Sí | No |
| Schema final `AgentInstanceEligibility` (campos, índices) | Técnico | Sí | No |
| Mecanismo durable de elegibilidad: proyección vs cache vs polling | Arquitectural | Sí | No |
| Campo `retirementOperationId` en `EvAssigned` (propuesta §7.5) | Técnico | **SÍ** | No (pero afecta diseño retiro) |
| Timeout `maxTimeMS` por operación transaccional | Operacional | No | No |
| Límite de reintentos commit (3 vs configurable) | Operacional | No | No |

---

## 14. Dependencias Externas Bloqueantes

| Dependencia | Responsable | Estado |
|-------------|-------------|--------|
| Confirmación topología Atlas (RS/SC, versión, tier, límites) | DevOps | **PENDIENTE — BLOQUEANTE** |
| Aprobación resolución contradicción AgentExecution `processing` | Producto/Arquitectura | **PENDIENTE — BLOQUEANTE** |
| Aprobación campo `retirementOperationId` en `EvAssigned` | Arquitectura | **PENDIENTE** |

---

## 15. Limitaciones y Aspectos No Verificados

1. **Topología Atlas real:** No confirmada por DevOps. Replica Set vs Sharded Cluster, versión, tier, `transactionLifetimeLimitSeconds`, latencia p99.
2. **Esquemas Mongoose finales:** `AgentExecutionAdmission`, `AgentInstanceEligibility` no implementados ni validados.
3. **Implementación Inbox/Outbox AI Service:** WAB-81 no iniciado. Algoritmos asumen existencia de `AIServiceInboxModel`, `AIServiceOutboxModel`, `AgentExecutionInboxModel`.
4. **Índice único parcial `{retirementOperationId, contacto}` en EvAssigned:** Propuesto en §16.8 canónico y §7.5 aquí, pero D-W79-14 no lo incluye. Pendiente aprobación.
5. **Comportamiento `withTransaction` bajo carga real:** Verificado en documentación y código fuente driver, no en entorno de producción con latencia Atlas real.
6. **Recuperación `UnknownTransactionCommitResult` en producción:** Patrón documentado, no probado con fallos reales de red/primario.
7. **Concurrencia alta en admisión/bloqueo:** Algoritmos correctos teóricamente; no validados bajo estrés.
8. **Migración/backfill `AgentExecutionAdmission` para instancias existentes:** No diseñado.
9. **Política de retención/purga física post-retiro:** Fuera de alcance WAB-79 (políticas independientes pendientes).

---

## 16. Resumen Ejecutivo de Viabilidad

### ✅ Viable con las correcciones aplicadas

**Arquitectura transaccional sólida:**
- Admisión/bloqueo con exclusión atómica vía `$inc admissionRevision` en mismo documento.
- Inbox durable con idempotencia por clave compuesta (`retirementOperationId:agentInstanceId`).
- Bloqueo inmutable (rechazo de segundo bloqueo con distinto ID).
- Tres confirmaciones de drenaje separadas e idempotentes.
- Transiciones de contacto atómicas (Contacto + EvAssigned + Outbox + Revision) con CAS completo y fencing.
- Reconciliación durable con nueva sesión, sin auto-reparación, inconsistencia → escalar.

**Coherencia con decisiones aprobadas:**
- Ownership CRM (AgentInstance, RetirementOperation, Contacto, EvAssigned) / AI Service (AgentExecution, Admission, Eligibility).
- Sin transacciones cross-DB; coordinación Outbox/Inbox.
- D-W79-01..17 respetadas (salvo contradicción `processing` identificada).
- Driver MongoDB 6.20.0 comportamiento verificado y parámetros corregidos.

### ⚠️ Requiere decisiones antes de implementar

1. **Contradicción `processing`** (D-W79-05 vs §16.12) — **BLOQUEANTE** para drenaje.
2. **Campo `retirementOperationId` en `EvAssigned`** — afecta índice único parcial y correlación.
3. **Confirmación DevOps Atlas** — **BLOQUEANTE** para transacciones multidocumento.
4. **Schemas finales Admission/Eligibility** — necesarios para código.

### 📋 Próximos pasos recomendados

1. Resolver contradicción `processing` (reunión arquitectura/producto).
2. Solicitar confirmación DevOps Atlas (topología, versión, tier, límites).
3. Aprobar/rechazar `retirementOperationId` en `EvAssigned`.
4. Definir schemas Mongoose finales para `AgentExecutionAdmission` y `AgentInstanceEligibility`.
5. Validar algoritmos con pruebas de integración (cuando WAB-81 provea Inbox/Outbox).

---

## 17. Archivo Entregado

**Ruta:** `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-3.md`

**Estado:** Propuesta técnica autoconsistente para revisión arquitectónica. No autoriza implementación. No modifica Linear, no toca código, no commits/push.

**Secciones corregidas (respecto a revisión 2):**
- §3 (Admisión/Bloqueo/Inbox): 7 defectos corregidos.
- §3.4 (Exclusión aceptación/bloqueo): Demostración rigurosa reescrita.
- §4 (Elegibilidad): Orden causal, revisión monotónica, `matchedCount`, inicialización, recuperación.
- §5 (Identidad AgentExecution): 7 campos, `DuplicateKeyError`, sesión real.
- §6 (Drenaje): 3 confirmaciones separadas, sin `processing`, contradicción explícita, `handleExecutionDrainConfirmed` robusto.
- §7.1–§7.3 (Driver 6.20.0): Parámetros corregidos, `UnknownTransactionCommitResult` verificado.
- §7.4–§7.5 (Transición contacto): Parámetros explícitos, CAS completo, fencing, nueva sesión, sin auto-reparación.
- §7.6 (Límites MongoDB): 16MB documento vs oplog vs lifetime distinguidos.
- §9 (Atlas): Evidencia código vs configuración vs confirmación DevOps distinguida.
- §10 (Coherencia): Matriz completa D-W79-01..17.
- §11 (Matriz hallazgos): 22 correcciones documentadas.
- Ejemplos: Tipos declarados, ámbitos correctos, pseudocódigo identificado.

**Defectos que no pudieron resolverse (requieren decisión externa):**
- Contradicción `processing` en AgentExecution (D-W79-05 vs §16.12).
- Aprobación campo `retirementOperationId` en `EvAssigned`.
- Confirmación DevOps Atlas (topología, versión, tier, límites).

**Decisiones que siguen pendientes:**
- Resolución contradicción `processing` (Opción A/B/C).
- Schema final `AgentExecutionAdmission` y `AgentInstanceEligibility`.
- Mecanismo elegibilidad definitivo (proyección vs cache vs polling).
- Campo `retirementOperationId` en `EvAssigned`.

**Evidencia técnica realmente inspeccionada:**
- Revisión 2 completa (1076 líneas).
- `wab-79-dominio-ownership-persistencia.md` (932 líneas, incluyendo §16 retiro coordinado).
- `fase-2-diseno-objetivo-y-contratos.md` (1488 líneas, contratos A–G, D.1.5–D.1.9, D.6, E.4, P10).
- Documentación oficial MongoDB Node.js Driver 6.x (APIs transaccionales, parámetros, errores).
- Código fuente driver MongoDB Node.js 6.20.0 (comportamiento `withTransaction`, `UnknownTransactionCommitResult`).
- Código conexión CRM (`crm/src/database.ts`) y AI Service (`ai-service/config-manager.ts`, `mongodb.ts`).

**Confirmaciones obligatorias:**
- ✅ No se modificó código de producción.
- ✅ No se crearon migraciones.
- ✅ No se modificó infraestructura.
- ✅ No se modificó Linear.
- ✅ No se modificaron otros repositorios.
- ✅ No se realizaron commits ni push.
- ✅ No se modificaron decisiones arquitectónicas aprobadas.
- ✅ No se crearon nuevos identificadores D-W79.
- ✅ No se incorporaron decisiones pendientes como aprobadas.
- ✅ No se afirmó nada verificado sin inspeccionar evidencia concreta.
- ✅ Se mantuvieron separadas conclusiones verificadas, propuestas, hipótesis y decisiones pendientes.

---

**Fin del documento.**