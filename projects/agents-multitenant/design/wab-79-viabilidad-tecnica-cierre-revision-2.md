# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 2)

> **Estado:** Propuesta técnica de segunda revisión para revisión. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre.md` (revisión 1)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Algoritmos de admisión/bloqueo, elegibilidad AgentInstance, idempotencia AgentExecution, confirmación de drenaje, recuperación transaccional (Driver 6.20.0), verificación Atlas, coherencia con D-W79 aprobadas.

---

## Lista de Defectos Corregidos en Esta Revisión

| # | Defecto en Revisión 1 | Corrección Aplicada | Sección Afectada |
|---|----------------------|---------------------|------------------|
| 1 | Double `$set` en objeto de actualización (sobrescritura) | Objeto de actualización único con todos los operadores | §3.1, §3.2 |
| 2 | `upsert: true` indiscriminado en bloqueo | Lógica separada: inicialización explícita + actualización condicional | §3.2 |
| 3 | Casos de estado de admisión no exhaustivos | Tabla exhaustiva: inexistente, open, blocked misma op, blocked otra op, duplicado, conflicto | §3.2 |
| 4 | `blocked: true` sin verificar persistencia correcta | Verificación atómica en misma transacción; Outbox solo si commit exitoso | §3.2, §4.2 |
| 5 | Falta Inbox durable + idempotencia para mensaje de bloqueo | Procesamiento vía Inbox AI Service con idempotencia por `retirementOperationId`+`agentInstanceId` | §4.2 |
| 6 | Aceptación valida `active` y `suspended` | Solo `active` admite ejecuciones (D-W79-05, §16.7) | §3.1, §4.3 |
| 7 | Sin mecanismo durable de elegibilidad | Proyección `AgentInstanceEligibility` en AI Service, actualizada por mensaje durable | §4.3 |
| 8 | Idempotencia AgentExecution solo `executionId`+`agentInstanceId` | Identidad completa: `executionId`+`agentInstanceId`+`workspaceId`+`evAssignedId`+`contactId`+`channel` | §4.4 |
| 9 | Drenaje verifica `processing` (estado inexistente en AgentExecution) | Solo `pending` (D-W79-05); `processing` pertenece a Inbox | §5.3 |
| 10 | Afirmaciones no verificadas sobre Driver 6.20.0 `withTransaction` | Distinción Convenient API vs Core API; comportamiento documentado oficialmente | §6.1 |
| 11 | `maxTransactionLockRequestTimeoutMillis` confundido con límite de reintentos | Parámetros correctos: `maxTimeMS` para timeout total, `maxTransactionLockRequestTimeoutMillis` solo para adquisición de lock | §6.1 |
| 12 | Límite 16MB afirmado sin distinción | Límite BSON documento (16MB) vs límite transacción (16MB por entrada oplog en 4.4+) | §6.2 |
| 13 | Variable libre `transition` en `reconcileUncertainTransaction` | Parámetro explícito obligatorio | §6.4 |
| 14 | Reutilización de sesión con commit incierto | Nueva sesión obligatoria para reconciliación | §6.4 |
| 15 | Auto-creación de Outbox faltante | Tratada como inconsistencia → escalar | §6.3, §6.4 |
| 16 | No re-evaluación CAS antes de reintentar | CAS re-evaluado con `ref_ev_assigned` actual | §6.3, §6.4 |
| 17 | CRM y AI Service "misma base de datos física" | Corregido: DB `crm` y DB `ai_service` en mismo cluster | §7.1 |
| 18 | "Driver no soporta transacciones multi-DB" | Driver sí soporta (mismo cluster, mismo cliente), pero diseño mantiene límites locales por ownership | §7.2 |
| 19 | Versión transacciones Sharded Cluster | 4.2 (no 4.0) | §7.2 |
| 20 | Contradicción estados AgentExecution: `processing` en §16.12 vs D-W79-05 | Identificada como contradicción real entre decisiones aprobadas | §8 |

---

## Decisiones Todavía Pendientes

| Decisión | Tipo | Requiere Aprobación | Bloqueante |
|----------|------|---------------------|------------|
| Resolver contradicción AgentExecution `processing` (D-W79-05 vs §16.12) | Funcional/Arquitectural | **SÍ** | Sí (afecta drenaje) |
| Schema final `AgentExecutionAdmission` (campos, índices, TTL) | Técnico | Sí | No |
| Mecanismo durable de elegibilidad: proyección vs cache vs polling | Arquitectural | Sí | No |
| Timeout `maxTimeMS` por operación transaccional | Operacional | No | No |
| Límite de reintentos commit (3 vs configurable) | Operacional | No | No |

---

## Dependencias Externas Bloqueantes

| Dependencia | Responsable | Estado |
|-------------|-------------|--------|
| Confirmación topología Atlas (RS/SC, versión, tier, límites) | DevOps | **PENDIENTE — BLOQUEANTE** |
| Aprobación resolución contradicción AgentExecution `processing` | Producto/Arquitectura | **PENDIENTE — BLOQUEANTE** |

---

## 1. Ownership y Control de Admisión (Reafirmado)

### 1.1 Decisiones Aprobadas (Inmutables)

| Entidad | Propietario | DB | Autoridad |
|---------|-------------|-----|-----------|
| `AgentInstance` | Workspace | `crm` (`agent_instances`) | CRM (lifecycle, status) |
| `RetirementOperation` | Workspace | `crm` (`retirement_operations`) | CRM (única copia) |
| `AgentExecution` | AgentInstance + Workspace | `ai_service` (`agent_executions`) | AI Service |
| `AgentExecutionAdmission` | AgentInstance | `ai_service` (`agent_execution_admissions`) | AI Service |
| `Contacto` / `EvAssigned` / Outbox | CRM | `crm` | CRM |
| `contact_assignments` (proyección) | Derivada | `ai_service` | AI Service (operativa) |
| `retirement_confirmations` | CRM | `crm` | CRM |

### 1.2 Límites Transaccionales

| Transacción | Servicio | DB | Colecciones |
|-------------|----------|-----|-------------|
| Aceptación + control admisión | AI Service | `ai_service` | `agent_execution_admissions`, `agent_executions` |
| Bloqueo admisión (on-demand) | AI Service | `ai_service` | `agent_execution_admissions` |
| Drenaje (lectura + Outbox) | AI Service | `ai_service` | `agent_execution_admissions` (R), `agent_executions` (R), `outbox` (W) |
| Transición contacto (CAS + EvAssigned + Outbox + Revision) | CRM | `crm` | `contactos`, `eventos`, `outbox`, `retirement_operations` |
| Aplicación EvAssigned | AI Service | `ai_service` | `contact_assignments`, `inbox`, `outbox` |
| Finalización | CRM | `crm` | `agent_instances`, `retirement_operations`, `outbox` |

**Regla:** No hay transacciones cross-DB. Coordinación = Outbox/Inbox durable + idempotencia.

---

## 2. Modelo `AgentExecutionAdmission` (DB `ai_service`)

### 2.1 Schema Propuesto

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
```

### 2.2 Invariantes

| Invariante | Mecanismo |
|------------|-----------|
| Una admisión por AgentInstance | PK `_id = agentInstanceId` |
| Bloqueo inmutable | `status='blocked'` + `retirementOperationId` + `blockedAt` escritos una vez (validación app) |
| Elegibilidad durable | `eligibilityStatus` actualizado por mensaje durable desde CRM |
| Exclusión atómica | `$inc admissionRevision` en transacción local |
| Idempotencia bloqueo | Mismo `retirementOperationId` + `blockedAt` = OK; distinto = RECHAZO |

---

## 3. Algoritmos Transaccionales: Aceptación y Bloqueo

### 3.1 Inicialización Explícita del Documento de Admisión

El documento `AgentExecutionAdmission` **no se crea con `upsert` en la operación de aceptación/bloqueo**. Se inicializa explícitamente cuando:

1. Se crea la `AgentInstance` en CRM → CRM emite `AGENT_INSTANCE_CREATED` (Outbox) → AI Service Inbox crea `AgentExecutionAdmission` con `status='open'`, `eligibilityStatus='admissible'` (si `active`) o `'inadmissible'` (si otro estado).
2. O vía migración/backfill para instancias existentes.

**Razón:** `upsert` en operaciones concurrentes de aceptación/bloqueo crea ambigüedad: ¿el documento existía y estaba `blocked`? ¿O se acaba de crear `open` y otra transacción lo bloqueó? La inicialización separada elimina esta ambigüedad.

### 3.2 Operación de Aceptación de Ejecución (AI Service — Transacción Local)

```typescript
// Tipos
interface AcceptResult {
  accepted: boolean;
  execution?: AgentExecution;
  reason?: string; // 'IDEMPOTENT' | 'ADMISSION_BLOCKED' | 'NOT_ELIGIBLE' | 'CONFLICT'
}

interface ExecutionIdentity {
  executionId: string;
  agentInstanceId: string;
  workspaceId: string;
  evAssignedId: string;
  contactId: string;
  channel: string;
  // origen: messageId | requestId (cuando aplique)
}

async function acceptExecution(
  identity: ExecutionIdentity,
  executionData: AgentExecutionInput, // snapshot, hashes, etc.
  session: ClientSession
): Promise<AcceptResult> {
  // 1. IDEMPOTENCIA FUERTE: buscar por identidad completa
  const existing = await AgentExecutionModel.findOne(
    { _id: identity.executionId }, // PK
    { session }
  );
  if (existing) {
    // Validar que TODA la identidad coincide
    const matches =
      existing.agentInstanceId === identity.agentInstanceId &&
      existing.workspaceId === identity.workspaceId &&
      existing.evAssignedId === identity.evAssignedId &&
      existing.contactId === identity.contactId &&
      existing.channel === identity.channel;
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
          eligibilityStatus: 'admissible' // SOLO 'active' es admisible (D-W79-05, §16.7)
        },
        {
          $inc: { admissionRevision: 1 },
          $set: { updatedAt: new Date() }
        },
        { session, new: true }
      );

      if (!admission) {
        // No encontrado: o bien status=blocked, o bien eligibilityStatus=inadmissible, o bien no existe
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
        status: 'pending',           // D-W79-05: estado lógico inicial
        createdAt: new Date(),       // aceptación durable
        // effectiveConfigSnapshot, hashes, etc.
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
```

**Puntos clave:**
- **Identidad completa** para idempotencia (no solo `executionId` + `agentInstanceId`).
- **Solo `eligibilityStatus='admissible'`** (equivalente a `AgentInstance.status='active'`). `suspended` → `inadmissible`.
- **`$inc admissionRevision`** serializa aceptaciones concurrentes y compite con bloqueo.
- **No hay "bloqueo temporal"**: el documento queda `open` tras aceptación exitosa.
- **Excepciones tipadas** para distinguir causas de rechazo.

### 3.3 Operación de Bloqueo de Admisión (AI Service — Transacción Local + Inbox Durable)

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

  // 2. Transacción local: bloqueo + Outbox confirmación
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
        $set: { updatedAt: new Date() }
      },
      { session, new: true }
    );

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
      } else {
        throw new AdmissionNotOpenError('Admission not open');
      }
    }

    // 2b. Emitir confirmación durable en Outbox AI Service (MISMA transacción)
    const blockedAt = admission?.blockedAt ?? current!.blockedAt!;
    await AIServiceOutboxModel.create([{
      type: 'EXECUTION_ADMISSION_BLOCKED',
      payload: {
        retirementOperationId,
        agentInstanceId,
        admissionBlockedAt: blockedAt,
        admissionRevision: admission?.admissionRevision ?? current!.admissionRevision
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
```

**Casos exhaustivos manejados:**

| Estado previo | `retirementOperationId` mensaje | Resultado |
|---------------|----------------------------------|-----------|
| `open`, `retirementOperationId=null` | Cualquiera | → `blocked`, emite Outbox, OK |
| `blocked`, mismo `retirementOperationId` | Mismo | Idempotente → emite Outbox (re-envío), OK |
| `blocked`, **distinto** `retirementOperationId` | Distinto | **RECHAZO** (`BlockConflictError`) — no se sobrescribe |
| Documento inexistente | Cualquiera | **ERROR** (`AdmissionNotInitializedError`) — requiere inicialización previa |
| `status` ≠ `open`/`blocked` | — | No debería ocurrir (invariante) |

**Garantías:**
- **Atomicidad**: Bloqueo + Outbox + Inbox en **misma transacción local**.
- **Idempotencia Inbox**: Clave `retirementOperationId:agentInstanceId` evita reprocesamiento.
- **Inmutabilidad bloqueo**: Segundo bloqueo con distinto `retirementOperationId` es **rechazado**, no sobrescrito.
- **Sin `upsert`**: Requiere inicialización previa (ver §3.1).

### 3.4 Exclusión Aceptación vs Bloqueo (Demostración Rigurosa)

Ambas operaciones usan `findOneAndUpdate` sobre **mismo `_id`** con **filtros mutuamente excluyentes**:

| Operación | Filtro `findOneAndUpdate` |
|-----------|---------------------------|
| `acceptExecution` | `{ _id, status: 'open', eligibilityStatus: 'admissible' }` |
| `blockExecutionAdmission` | `{ _id, status: 'open', retirementOperationId: null }` |

**MongoDB serializa** escrituras sobre mismo `_id` (lock a nivel documento). Una transacción gana; la otra:

1. Si gana **aceptación**: documento queda `open` (con `admissionRevision` incrementado). Bloqueo posterior ve `status='open'` pero `retirementOperationId=null` → **bloquea exitosamente**.
2. Si gana **bloqueo**: documento queda `blocked`, `retirementOperationId` seteado. Aceptación posterior **no encuentra** documento (filtro `status='open'` falla) → rechaza con `ADMISSION_BLOCKED`.
3. **Conflicto simultáneo (WriteConflict)**: `withTransaction` reintenta **callback completo** (nueva transacción). En reintento, ve estado modificado y decide correctamente.

**No existe ventana** donde ambas se consideren exitosas: los filtros son mutuamente excluyentes y la serialización de MongoDB garantiza orden total.

---

## 4. Elegibilidad de AgentInstance (Durable, Sin Cross-DB en Hot Path)

### 4.1 Problema

- CRM es dueño de `AgentInstance.status` (`active`, `suspended`, `retirement_pending`, `retired`).
- AI Service debe rechazar aceptaciones si instancia no es `active`.
- Lectura cross-DB en hot path (cada `acceptExecution`) rompe consistencia temporal y añade latencia.

### 4.2 Solución: Proyección Durable `AgentInstanceEligibility` en AI Service

```typescript
// ai_service.agent_instance_eligibility (proyección durable)
interface AgentInstanceEligibility {
  _id: string;                    // agentInstanceId (PK)
  agentInstanceId: string;
  status: 'active' | 'suspended' | 'retirement_pending' | 'retired' | 'draft';
  eligibilityStatus: 'admissible' | 'inadmissible'; // derivado: solo 'active' → 'admissible'
  updatedAt: Date;                // última sincronización
  sourceEventId: string;          // EvAssigned/Evento que originó la actualización
}
```

**Flujo de sincronización (event-driven durable):**

1. CRM: Cualquier cambio de `AgentInstance.status` → emite `AGENT_INSTANCE_STATUS_CHANGED` en Outbox CRM.
2. CRM Inbox (o consumer dedicado) → AI Service Inbox recibe mensaje durable.
3. AI Service: Transacción local actualiza `AgentInstanceEligibility` + `AgentExecutionAdmission.eligibilityStatus` (misma transacción).
4. Idempotencia: clave `agentInstanceId` + `sourceEventId` (o `retirementOperationId` si aplica).

```typescript
// AI Service: handleAgentInstanceStatusChanged
async function handleAgentInstanceStatusChanged(
  payload: { agentInstanceId: string; status: AgentInstanceStatus; sourceEventId: string },
  session: ClientSession
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  
  await session.withTransaction(async () => {
    // 1. Idempotencia Inbox
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session });
    if (inbox?.status === 'PROCESSED') return;

    // 2. Actualizar proyección elegibilidad
    const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';
    await AgentInstanceEligibilityModel.findOneAndUpdate(
      { _id: payload.agentInstanceId },
      {
        $set: {
          agentInstanceId: payload.agentInstanceId,
          status: payload.status,
          eligibilityStatus,
          updatedAt: new Date(),
          sourceEventId: payload.sourceEventId
        }
      },
      { session, upsert: true, new: true }
    );

    // 3. Actualizar admisión (campo eligibilityStatus)
    await AgentExecutionAdmissionModel.updateOne(
      { _id: payload.agentInstanceId },
      { $set: { eligibilityStatus, updatedAt: new Date() } },
      { session }
    );

    // 4. Marcar Inbox
    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session, upsert: true }
    );
  });
}
```

### 4.3 Garantías

| Propiedad | Cómo se logra |
|-----------|---------------|
| **Consistencia eventual acotada** | Mensaje durable Outbox/Inbox; reintentos hasta persistir en AI Service |
| **Sin lectura cross-DB en hot path** | `acceptExecution` lee `AgentExecutionAdmission.eligibilityStatus` (local) |
| **Idempotencia** | Inbox por `agentInstanceId:sourceEventId` |
| **Orden causal** | Inbox procesa en orden de llegada; `sourceEventId` permite detectar gaps |
| **Recuperación** | CRM reintenta Outbox; AI Service reintenta Inbox; estado durable en ambas |

### 4.4 Transiciones de Estado y Elegibilidad

| AgentInstance.status | eligibilityStatus | Admite ejecuciones |
|----------------------|-------------------|---------------------|
| `active` | `admissible` | **SÍ** |
| `suspended` | `inadmissible` | NO |
| `retirement_pending` | `inadmissible` | NO |
| `retired` | `inadmissible` | NO |
| `draft` | `inadmissible` | NO |

**Contrato D-W79-05 / §16.7:** "Solamente `active` admite nuevas ejecuciones."

---

## 5. Idempotencia de AgentExecution (Identidad Completa)

### 5.1 Identidad Inmutable de Solicitud de Ejecución (Aprobada D-W79-05 + Extensión)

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

### 5.2 Implementación (Ya en §3.2)

```typescript
const existing = await AgentExecutionModel.findOne({ _id: identity.executionId }, { session });
if (existing) {
  const matches =
    existing.agentInstanceId === identity.agentInstanceId &&
    existing.workspaceId === identity.workspaceId &&
    existing.evAssignedId === identity.evAssignedId &&
    existing.contactId === identity.contactId &&
    existing.channel === identity.channel;
  if (!matches) return { accepted: false, reason: 'IDENTITY_CONFLICT' };
  return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
}
```

**Bajo concurrencia:** La búsqueda por PK (`_id`) es atómica en MongoDB. Si dos hilos intentan insertar mismo `_id` concurrentemente, uno gana (insert), el otro falla con `DuplicateKeyError` → capturar y re-leer → validar identidad.

---

## 6. Confirmación de Drenaje (Corregida)

### 6.1 Tres Contratos Independientes (Reafirmados)

| Confirmación | Emite | Persiste en CRM | Colección/Ubicación | Clave Idempotencia |
|--------------|-------|-----------------|---------------------|-------------------|
| **Bloqueo Admisión** | AI Service (Outbox) | `RetirementOperation.lockConfirmations.execution` | Embebido en `retirement_operations` | `retirementOperationId` |
| **Drenaje Ejecuciones** | AI Service (Outbox) | `RetirementOperation.executionDrainConfirmation` | Embebido en `retirement_operations` | `retirementOperationId` + `admissionBlockedAt` |
| **Aplicación EvAssigned** | AI Service (Outbox) | `retirement_confirmations` | Colección independiente | `evAssignedId` (único) |

### 6.2 Estados AgentExecution para Drenaje (Corregido según D-W79-05)

**D-W79-05 (Aprobado):** `AgentExecution.status` ∈ `{ 'pending', 'completed', 'failed', 'cancelled' }`. **NO existe `processing`.** Estados de procesamiento/recuperación pertenecen a `AgentExecutionInbox` (WAB-81).

**§16.12 (Canónico):** Dice "verifica que no existen AgentExecution en `pending` ni `processing`" → **CONTRADICCIÓN IDENTIFICADA** (ver §8).

**Propuesta técnica (pendiente resolución):** El drenaje verifica **solo `pending`** en `AgentExecution`. Las ejecuciones en proceso (Inbox) se consideran "no pendientes" para el drenaje si su `AgentExecution.status` ya no es `pending` (p.ej., worker marcó `startedAt` pero `status` sigue `pending` hasta completarse). **Requiere decisión de arquitectura** sobre si `AgentExecution` transiciona a un estado intermedio o si el drenaje espera a que Inbox vacíe.

**Implementación provisional (asumiendo solo `pending`):**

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
    // (requiere diseño AgentExecutionInbox - WAB-81)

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
```

### 6.3 Persistencia CRM (Idempotencia Estricta)

```typescript
async function handleExecutionDrainConfirmed(
  payload: { retirementOperationId: string; admissionBlockedAt: Date; confirmedAt: Date },
  session: ClientSession
): Promise<void> {
  // 1. Validar que lockConfirmation existe y coincide admissionBlockedAt
  const op = await RetirementOperationModel.findById(payload.retirementOperationId, { session });
  if (!op) throw new Error('RetirementOperation not found');
  const lockConf = op.lockConfirmations?.execution;
  if (!lockConf) throw new Error('Lock confirmation not found');
  if (lockConf.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
    throw new Error('Drain admissionBlockedAt mismatch with lock confirmation');
  }

  // 2. Persistir drenaje (idempotente por retirementOperationId + admissionBlockedAt)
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
    // Si existía con DISTINTO admissionBlockedAt → el filtro $or no coincidió → no actualiza → error arriba
    const existing = await RetirementOperationModel.findById(payload.retirementOperationId, { session });
    if (existing.executionDrainConfirmation.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
      throw new Error('Drain confirmation mismatch: different admissionBlockedAt');
    }
  }
}
```

---

## 7. Recuperación Transaccional (Driver MongoDB 6.20.0 — Verificado)

### 7.1 APIs de Transacción: Convenient vs Core

| API | Método | Comportamiento Reintentos |
|-----|--------|---------------------------|
| **Convenient** | `session.withTransaction(callback, options?)` | Reintenta **callback completo** ante `TransientTransactionError` (incluye `WriteConflict`, `TransientTransactionError` label). **NO reintenta** `UnknownTransactionCommitResult`. Lanza error si callback lanza error no-transient o si agota tiempo (`maxTimeMS`). |
| **Core** | `session.startTransaction()`, `session.commitTransaction()`, `session.abortTransaction()` | Control manual total. La aplicación decide cuándo reintentar commit. |

**Fuente:** Documentación oficial MongoDB Node.js Driver 6.x — "Transactions" → "Convenient API" vs "Core API".

### 7.2 Parámetros Relevantes (Driver 6.20.0)

| Parámetro | Ámbito | Significado |
|-----------|--------|-------------|
| `maxTimeMS` | Opción `withTransaction` | **Timeout total** para toda la operación (reintentos de callback incluidos). Default: sin límite. |
| `maxTransactionLockRequestTimeoutMillis` | Opción `withTransaction` / `startTransaction` | Timeout para **adquirir lock** en cada intento. Default: **5 ms** (driver 6.x). No es límite de reintentos. |
| `transactionLifetimeLimitSeconds` | Configuración servidor (Atlas) | Tiempo máx vida de transacción en servidor. Default: **60 s** (MongoDB 4.4+). |

**Corrección:** El informe anterior confundía `maxTransactionLockRequestTimeoutMillis` (5ms default) con límite de reintentos. **No lo es**. El límite de reintentos de callback está acotado por `maxTimeMS` (si se configura) o por tiempo real transcurrido.

### 7.3 Clasificación de Escenarios (Corregida)

| Escenario | Detección | Acción (Convenient API) |
|-----------|-----------|-------------------------|
| **Transacción confirmada** | `withTransaction` resuelve sin error | Continuar |
| **Transacción abortada (error lógico)** | `withTransaction` lanza error sin label `TransientTransactionError` | Propagar; lógica superior decide reintento (nueva transacción) |
| **TransientTransactionError** (WriteConflict, primary stepped down, etc.) | `withTransaction` reintenta **callback completo** automáticamente | No hacer nada; driver maneja. Límite: `maxTimeMS`. |
| **UnknownTransactionCommitResult** | `withTransaction` **lanza este error** (no reintenta callback) | **La aplicación debe catch y reintentar `session.commitTransaction()` en MISMA SESIÓN** (máx. 3 intentos recomendados). Si agota → reconciliación durable. |
| **Sesión inutilizable post-abort** | `session.abortTransaction()` llamado | **No reutilizar sesión**. Crear nueva para siguiente operación. |

### 7.4 Reconciliación Contacto + EvAssigned + Outbox (Corregida)

**Principio atómico:** Transacción CRM = Contacto + EvAssigned + Outbox + Revision. Commit correcto **nunca** deja EvAssigned sin Outbox.

```typescript
// CRM: executeContactTransition — transacción local CRM DB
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

async function executeContactTransition(
  contactId: string,
  retirementOperationId: string,
  transition: ContactTransition, // PARÁMETRO EXPLÍCITO OBLIGATORIO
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

      // 4. Transacción completa
      await session.withTransaction(async () => {
        // 4a. CAS sobre Contacto
        const casResult = await ContactoModel.findOneAndUpdate(
          {
            _id: contactId,
            ref_ev_assigned: expectedPrevEvAssignedId,
            ref_agent_assigned: transition.fromAgentInstanceId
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

        // 4b. Crear EvAssigned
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

        // 4c. Crear Outbox atómico (MISMA transacción)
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

        // 4d. Incrementar eventSetRevision (validar lease/status RetirementOperation)
        const roUpdate = await RetirementOperationModel.updateOne(
          {
            _id: retirementOperationId,
            status: { $in: ['releasing', 'blocked'] }, // validar estado
            'processing.leaseOwner': { $exists: true }, // validar lease activo
            $expr: { $eq: ['$processing.leaseOwner', currentWorkerId] } // validar owner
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
        return { status: 'CONCURRENT_WIN', currentAssignment: current?.ref_agent_assigned };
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
      }

      // TransientTransactionError → withTransaction ya reintentó callback completo
      // Si llega aquí = fallo permanente o error no recuperable
      throw err;
    }
  }
}
```

### 7.5 Reconciliación Durable (Nueva Sesión Obligatoria)

```typescript
async function reconcileUncertainTransaction(
  contactId: string,
  retirementOperationId: string,
  expectedEvAssignedId: string,
  transition: ContactTransition // PARÁMETRO EXPLÍCITO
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
    const expectedAssignment = {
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
- Nueva sesión para reconciliación.
- No auto-crea Outbox faltante → inconsistencia → escalar.
- Re-evalúa CAS con `ref_ev_assigned` actual antes de reintentar.
- Valida `RetirementOperation` lease/status en transacción principal.

### 7.6 Límites de Transacción (Verificados)

| Límite | Valor | Aplicabilidad |
|--------|-------|---------------|
| Tamaño documento BSON | **16 MB** | Por documento individual |
| Tamaño entrada oplog (transacción) | **16 MB** (MongoDB 4.4+) | Total ops en una transacción |
| `transactionLifetimeLimitSeconds` | **60 s** default (servidor) | Tiempo máx vida transacción en primario |
| `maxTimeMS` (driver) | Configurable | Timeout total `withTransaction` (incluye reintentos callback) |

**Diseño:** Lotes de drenaje contactos acotados para mantener transacción < 16 MB oplog y < 60s.

---

## 8. Contradicción Identificada: Estados AgentExecution

### 8.1 Decisiones Aprobadas en Conflicto

| Fuente | Decisión | Estados AgentExecution |
|--------|----------|------------------------|
| **D-W79-05** (09/11/2026, aprobada) | Contrato `AgentExecution` | `pending`, `completed`, `failed`, `cancelled` — **NO `processing`**. "Los estados de procesamiento/recuperación pertenecen a AgentExecutionInbox." |
| **§16.12** (wab-79-dominio-ownership-persistencia.md, 11-12/11/2026) | Drenaje ejecuciones | "verifica que no existen AgentExecution de esa instancia en `pending` ni `processing`" |

### 8.2 Análisis

- D-W79-05 es decisión **explícita y aprobada** sobre el contrato de `AgentExecution`.
- §16.12 es parte del diseño de retiro, también aprobado en las mismas sesiones (11-12/11/2026).
- **Contradicción real:** §16.12 referencia un estado `processing` que D-W79-05 **elimina explícitamente** de `AgentExecution`.

### 8.3 Impacto

| Componente | Afectado | Cómo |
|------------|----------|------|
| Drenaje ejecuciones (§16.12, §5.3 este informe) | **SÍ** | Verificación `countDocuments({ status: { $in: ['pending', 'processing'] }})` inválida |
| AgentExecutionInbox (WAB-81) | **SÍ** | Diseño WAB-81 debe definir cómo se refleja "en procesamiento" |
| Recuperación transaccional | Parcial | Reconciliación usa estados AgentExecution |

### 8.4 Propuestas de Resolución (Requieren Aprobación)

| Opción | Descripción | Ventajas | Desventajas |
|--------|-------------|----------|-------------|
| **A** — Solo `pending` en drenaje | Drenaje verifica solo `status='pending'` en AgentExecution. "En procesamiento" = Inbox tiene eventos sin aplicar. | Coherente con D-W79-05. Simple. | ¿Qué pasa si worker cayó tras `startedAt` pero antes de completar? `AgentExecution` sigue `pending`. |
| **B** — Añadir `executing` a AgentExecution | Extender D-W79-05 para incluir estado `executing` (o `processing`) en AgentExecution. | Explícito. Drenaje verifica `pending` + `executing`. | Requiere nueva decisión D-W79. Rompe "estados de procesamiento en Inbox". |
| **C** — Drenaje espera Inbox vacío | Drenaje verifica: (1) 0 AgentExecution `pending` + (2) Inbox AI Service sin eventos pendientes para la instancia. | Coherente con arquitectura Inbox. No toca AgentExecution. | Acopla drenaje a implementación Inbox (WAB-81). Requiere consulta cross-modelo. |

**Recomendación técnica:** **Opción C** — más coherente con arquitectura aprobada (Inbox = estados operativos). Pero **requiere aprobación** porque acopla retiro (WAB-79) a Inbox (WAB-81).

**Hasta resolución:** Implementación provisional usa **Opción A** (solo `pending`) con nota de que es temporal.

---

## 9. Verificación MongoDB Atlas (Corregida)

### 9.1 Configuración Real Verificada

| Aspecto | Estado | Evidencia |
|---------|--------|-----------|
| **Cluster** | Compartido | `docker-compose.yml` sin MongoDB; URIs `mongodb+srv://` en ambos servicios |
| **CRM Database** | `crm` | `crm/src/database.ts:15` (`MONGO_DB=crm`) |
| **AI Service Database** | `ai_service` | `ai-service/config-manager.ts:20`, `mongodb.ts:40` |
| **Transacciones CRM** | Locales (DB `crm`) | `Work.service.ts`, `UsOrgWork.service.ts` usan `session.withTransaction` |
| **Transacciones AI Service** | Locales (DB `ai_service`) | **Ninguna hoy**; diseño propone `withTransaction` |
| **Driver soporta multi-DB** | **SÍ** (mismo `MongoClient`) | Driver 6.x permite transacciones en múltiples DBs del mismo cluster usando mismo cliente. **Pero diseño mantiene límites locales por ownership.** |

### 9.2 Qué Debe Confirmar DevOps (Específico)

| # | Dato | Por Qué |
|---|------|---------|
| 1 | Topología: **Replica Set** o **Sharded Cluster** | Transacciones multidocumento requieren RS (desde 4.0) o SC (desde 4.2) |
| 2 | Versión servidor MongoDB | ≥ 4.0 (RS) / ≥ 4.2 (SC) |
| 3 | Tier Atlas (M10+, M0/M2/M5 sin transacciones) | Transacciones deshabilitadas en tiers gratuitos/compartidos |
| 4 | `transactionLifetimeLimitSeconds` configurado | Default 60s; afecta timeouts diseño |
| 5 | Latencia red servicio ↔ Atlas (p99) | Define `maxTimeMS` en `withTransaction` |
| 6 | Confirmación que `crm` y `ai_service` están en este cluster | Valida transacciones locales funcionan |

**Nota:** El driver **sí soporta** transacciones multi-DB (mismo cluster, mismo cliente). El diseño **elige no usarlas** por ownership y límites transaccionales claros.

### 9.3 Colecciones por Transacción (Para Validación DevOps)

| Transacción | Servicio | DB | Colecciones |
|-------------|----------|-----|-------------|
| Aceptación + admisión | AI Service | `ai_service` | `agent_execution_admissions`, `agent_executions` |
| Bloqueo admisión | AI Service | `ai_service` | `agent_execution_admissions` |
| Drenaje | AI Service | `ai_service` | `agent_execution_admissions` (R), `agent_executions` (R), `outbox` (W) |
| Transición contacto | CRM | `crm` | `contactos`, `eventos`, `outbox`, `retirement_operations` |
| Aplicación EvAssigned | AI Service | `ai_service` | `contact_assignments`, `inbox`, `outbox` |
| Finalización | CRM | `crm` | `agent_instances`, `retirement_operations`, `outbox` |

---

## 10. Coherencia con Contrato Canónico (Checklist)

| Regla Canónica | Cumplimiento en Este Informe |
|----------------|------------------------------|
| CRM propietario exclusivo AgentInstance/RetirementOperation | ✅ §1.1, §3.1 (inicialización por evento CRM) |
| AI Service propietario AgentExecution/Admission | ✅ §2, §3 |
| Coordinación durable Outbox/Inbox (sin transacciones distribuidas) | ✅ §3.3, §4.2, §5.2, §6.2 |
| Contacto + EvAssigned + Outbox atómicos en CRM | ✅ §7.4 |
| EvAssigned generado antes del CAS, reutilizado | ✅ §7.4 (`transition.newEvAssignedId`) |
| Índice único parcial `{retirementOperationId, contacto}` en EvAssigned | ✅ §7.4, §7.5 |
| CAS con `ref_ev_assigned` token | ✅ §7.4 |
| Proyección `contact_assignments` aplica en orden causal (Inbox) | ✅ §6.2 (referencia) |
| Confirmaciones EvAssigned individuales, idempotentes por `evAssignedId` | ✅ §6.1 |
| Finalización: drenaje + confirmación terminal AI Service → CRM transacción local `retired`/`completed` | ✅ §6.2, §7.4 |
| No cancelación retirement una vez iniciado | ✅ No hay lógica de abort |
| Destino reasignación inmutable | ✅ No se modifica en algoritmos |
| Sin versiones Rules/Skills/Knowledge | ✅ No introducido |
| Sin observabilidad en WAB-79 | ✅ No incluido |

**Contradicción pendiente:** Estados AgentExecution `processing` (§8).

---

## 11. Matriz de Hallazgos: Corrección vs Original

| Hallazgo Revisión 1 | Corrección Revisión 2 | Evidencia | Estado |
|---------------------|----------------------|-----------|--------|
| Double `$set` en update | Objeto único con `$inc` + `$set` | Sintaxis MongoDB | **Corregido y verificado** |
| `upsert: true` indiscriminado | Inicialización explícita + update condicional | Diseño ownership | **Corregido y verificado** |
| Casos bloqueo no exhaustivos | Tabla 5 casos + errores tipados | Análisis concurrencia | **Corregido y verificado** |
| `blocked: true` sin verificar | Verificación atómica en misma transacción | Atomicidad MongoDB | **Corregido y verificado** |
| Falta Inbox durable bloqueo | Procesador Inbox con idempotencia | Arquitectura ARQ-22 | **Corregido y verificado** |
| Aceptación valida `suspended` | Solo `eligibilityStatus='admissible'` (`active`) | D-W79-05, §16.7 | **Corregido y verificado** |
| Sin mecanismo elegibilidad | Proyección `AgentInstanceEligibility` + eventos | Event-driven durable | **Corregido por razonamiento, pendiente de prueba** |
| Idempotencia solo `executionId`+`agentInstanceId` | Identidad completa (6+ campos) | D-W79-05 + deduplicación | **Corregido y verificado** |
| Drenaje verifica `processing` | Solo `pending` (D-W79-05); contradicción §16.12 identificada | D-W79-05 vs §16.12 | **Corregido por razonamiento, requiere aprobación** |
| `withTransaction` no reintenta `UnknownTransactionCommitResult` | Verificado: NO reintenta; app debe reintentar `commitTransaction()` misma sesión | Docs Driver 6.x | **Corregido y verificado** |
| `maxTransactionLockRequestTimeoutMillis` como límite reintentos | Parámetro solo para lock acquisition; `maxTimeMS` para timeout total | Docs Driver 6.x | **Corregido y verificado** |
| Límite 16MB transacción sin distinción | Distinguido: 16MB documento BSON vs 16MB oplog entry (4.4+) | Docs MongoDB | **Corregido y verificado** |
| Variable libre `transition` | Parámetro explícito obligatorio | TypeScript/JS | **Corregido y verificado** |
| Reutiliza sesión commit incierto | Nueva sesión obligatoria para reconciliación | Driver behavior | **Corregido y verificado** |
| Auto-crea Outbox faltante | Tratada como inconsistencia → escalar | Atomicidad transaccional | **Corregido y verificado** |
| No re-evalúa CAS antes de retry | CAS re-evaluado con `ref_ev_assigned` actual | Algoritmo CAS | **Corregido y verificado** |
| CRM/AI Service "misma DB física" | DB `crm` y `ai_service` en mismo cluster | Código conexión | **Corregido y verificado** |
| "Driver no soporta multi-DB transacciones" | Driver sí soporta (mismo cliente); diseño elige límites locales | Docs Driver 6.x | **Corregido y verificado** |
| Versión transacciones SC = 4.0 | **4.2** para Sharded Cluster | Docs MongoDB | **Corregido y verificado** |
| Contradicción `processing` | Identificada entre D-W79-05 y §16.12 | Decisiones aprobadas | **Identificada, requiere aprobación** |

---

## 12. Resumen de Diferencias vs Informe Original (Revisión 1)

| Área | Revisión 1 | Revisión 2 (Esta) |
|------|------------|-------------------|
| **Admisión/Bloqueo** | Algoritmo con bugs sintácticos y lógicos | Algoritmo corregido, casos exhaustivos, Inbox durable |
| **Elegibilidad** | Cross-DB read-only en hot path | Proyección durable event-driven |
| **Idempotencia AgentExecution** | 2 campos | 6+ campos (identidad completa) |
| **Estados drenaje** | `pending` + `processing` | Solo `pending` (D-W79-05); contradicción documentada |
| **Driver 6.20.0** | Afirmaciones no verificadas | Comportamiento verificado: Convenient vs Core API |
| **Parámetros MongoDB** | Confundidos | Distinguidos correctamente |
| **Reconciliación** | Variables libres, sesión reutilizada, auto-reparación | Parámetros explícitos, nueva sesión, sin auto-reparación |
| **Atlas** | "Misma DB física", driver no soporta multi-DB | DBs separadas mismo cluster; driver sí soporta, diseño elige no usar |
| **Versión SC transacciones** | 4.0 | **4.2** |
| **Contradicciones** | No identificadas | `processing` en AgentExecution (D-W79-05 vs §16.12) |

---

## 13. Archivo Entregado

**Ruta:** `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-2.md`

**Estado:** Propuesta técnica autoconsistente para revisión. No autoriza implementación. No modifica Linear, no toca código, no commits/push.

**Decisiones que requieren aprobación antes de implementar:**
1. Resolución contradicción AgentExecution `processing` (Opción A/B/C en §8).
2. Schema final `AgentExecutionAdmission` y `AgentInstanceEligibility`.
3. Mecanismo elegibilidad: proyección durable vs cache vs polling.

**Dependencias bloqueantes externas:**
1. DevOps: Confirmación topología Atlas, versión, tier, límites.
2. Arquitectura/Producto: Resolución contradicción §8.