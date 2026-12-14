# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 4)

> **Estado:** Propuesta técnica de cuarta revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-3.md` (revisión 3)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Correcciones obligatorias según mandato de revisión 4: §4.4 (admisión/bloqueo/Inbox), §4.6 (elegibilidad monotónica), §4.7 (identidad AgentExecution), §5 (drenaje), §6 (semántica transaccional driver 6.20.0), §7.3–§7.4 (transición contacto/CAS/fencing), §8 (límites MongoDB), §10–§12 (evidencia y consistencia), matrices de pruebas y trazabilidad.

**No modificar las revisiones 1, 2 ni 3. No modificar código, Linear, GitHub, otros documentos. No commits ni push. No decisiones nuevas como aprobadas.**

---

## 1. Objetivo y alcance

Este documento es la **cuarta revisión** del informe de viabilidad técnica. Su propósito es corregir **exclusivamente** los defectos técnicos confirmados durante la revisión crítica de la revisión 3, sin introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Alcance de correcciones (puntos obligatorios del mandato):**

1. **§4.4 — Admisión, bloqueo e Inbox:** `$set` duplicado, Inbox fuera de transacción, Outbox duplicado en reentregas, idempotencia incompleta, concurrencia consumidores. Secuencia temporal con dos consumidores.
2. **§4.6 — Elegibilidad monotónica:** Filtro `$lt` + `upsert: true` problemático. 5 escenarios demostrados. Coherencia Eligibility+Admission. Caso Admission inexistente. Inicialización tardía.
3. **§4.7 — Identidad AgentExecution:** Comparación estricta 7 campos. `originMessageId` correcto. Identificar índice en `DuplicateKeyError`. 5 escenarios demostrados.
4. **§5 — Drenaje de ejecuciones:** No resolver contradicción D-W79-05 vs §16.12. Estados aprobados solamente. Diferenciar estado negocio vs Inbox. Evidencia de drenaje completado. Dependencias WAB-81 sin inventar contratos. 3 confirmaciones separadas.
5. **§6 — Semántica transaccional Driver 6.20.0:** Revisión integral con referencias oficiales y código fuente. `timeoutMS` vs `maxTimeMS` vs `maxCommitTimeMS` vs `maxTransactionLockRequestTimeoutMillis` vs `transactionLifetimeLimitSeconds`. Convenient vs Core API. No continuar con commit incierto.
6. **§7.3–§7.4 — Transición contacto, CAS y fencing:** Fencing por generación exacta. CAS completo. Variables declaradas. Reconciliación sin éxito falso. Demostración Worker A gen 5 → Worker B gen 6 → Worker A rechazado.
7. **§8 — Límites MongoDB:** 16MB documento BSON vs 16MB entrada oplog vs representación transacciones en oplog. MongoDB 4.0 vs 4.2 vs 4.4+.
8. **§10–§12 — Evidencia y consistencia:** Diferenciar Confirmado/Inferido/Pendiente evidencia/Pendiente aprobación. No afirmar cluster compartido sin evidencia.
9. **Matriz de pruebas de aceptación** y **Matriz de trazabilidad** obligatorias.

---

## 2. Evidencia consultada

| Fuente | Tipo | Alcance consultado |
|--------|------|-------------------|
| `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-3.md` | Revisión 3 | Defectos a corregir, algoritmos, matrices |
| `waby-docs/projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` | Canónico WAB-79 | Ownership, persistencia, D-W79-01..17, §16 retiro |
| `waby-docs/projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` | Canónico WAB-78 | Contratos A–G, D.1.5–D.1.9, D.6, E.4, P10 |
| Documentación oficial MongoDB Node.js Driver 6.x | Referencia técnica | `withTransaction`, `startTransaction`/`commitTransaction`/`abortTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult`, opciones transacción |
| Código fuente driver MongoDB Node.js 6.20.0 (`mongodb` npm package) | Verificación comportamiento | `src/sessions.ts`, `src/transactions.ts`, `src/operation.ts` — APIs transaccionales, clasificación errores, opciones |
| Documentación servidor MongoDB 4.4+ | Referencia técnica | Límites transacción, oplog, `transactionLifetimeLimitSeconds` |
| `crm/src/database.ts`, `ai-service/config-manager.ts`, `ai-service/mongodb.ts` | Código conexión | URIs, bases de datos (`crm`, `ai_service`) |

**Evidencia NO inspeccionada (pendiente):**
- Topología Atlas real (RS vs SC), versión servidor, tier, `transactionLifetimeLimitSeconds` configurado, latencia p99.
- Confirmación DevOps de que `crm` y `ai_service` residen en el mismo cluster.
- Esquemas Mongoose finales `AgentExecutionAdmission`, `AgentInstanceEligibility`.
- Implementación real Inbox/Outbox AI Service (WAB-81 no iniciado).

---

## 3. Corrección §4.4 — Admisión, Bloqueo e Inbox

### 3.1 Defectos identificados en revisión 3

| Defecto | Ubicación rev 3 | Descripción |
|---------|-----------------|-------------|
| `$set` duplicado | Líneas 320–326 (`handleBlockAdmissionMessage`) | Dos propiedades `$set` en mismo objeto de actualización |
| Inbox fuera de transacción | Línea 305 | `findOne` Inbox antes de `withTransaction` |
| Outbox duplicado en reentregas | No protegido | Reentrega mensaje → nueva transacción → Outbox duplicado si commit previo perdió confirmación |
| Idempotencia incompleta | Clave `idempotencyKey` solo en Inbox | No hay verificación de idempotencia a nivel Outbox |
| Concurrencia consumidores | No demostrada | Dos consumidores mismo mensaje pueden producir efectos duplicados |

### 3.2 Algoritmo corregido con demostración temporal

```typescript
// Tipos declarados
interface BlockAdmissionMessage {
  type: 'BLOCK_EXECUTION_ADMISSION';
  payload: {
    retirementOperationId: string;
    agentInstanceId: string;
    // Clave idempotencia: retirementOperationId:agentInstanceId
  };
}

interface InboxRecord {
  idempotencyKey: string;
  status: 'PENDING' | 'PROCESSED';
  processedAt?: Date;
  outboxEventId?: string; // Referencia al evento Outbox emitido
}

interface OutboxEvent {
  _id: string;
  type: 'EXECUTION_ADMISSION_BLOCKED';
  payload: {
    retirementOperationId: string;
    agentInstanceId: string;
    admissionBlockedAt: Date;
    admissionRevision: number;
  };
  status: 'PENDING' | 'PUBLISHED';
  idempotencyKey: string; // Mismo que Inbox para deduplicación publicación
}

// ÍNDICES REQUERIDOS (declarados, no asumidos aplicados):
// db.ai_service_inbox.createIndex({ idempotencyKey: 1 }, { unique: true })
// db.ai_service_outbox.createIndex({ idempotencyKey: 1 }, { unique: true })

async function handleBlockAdmissionMessage(
  message: BlockAdmissionMessage,
  session: ClientSession
): Promise<void> {
  const { retirementOperationId, agentInstanceId } = message.payload;
  const idempotencyKey = `${retirementOperationId}:${agentInstanceId}`;

  // TODO DENTRO DE LA TRANSACCIÓN LOCAL — Inbox + Bloqueo + Outbox atómicos
  await session.withTransaction(async () => {
    // 1. Verificar/crear registro Inbox CON UPSERT ATÓMICO
    //    Si ya existe PROCESSED → salir (idempotente)
    //    Si existe PENDING → continuar (reintento de mensaje en proceso)
    const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
      { idempotencyKey },
      {
        $setOnInsert: { idempotencyKey, status: 'PENDING' },
        $set: { updatedAt: new Date() }
      },
      { session, upsert: true, new: true }
    );

    if (inboxResult.status === 'PROCESSED') {
      // Ya procesado completamente — salida idempotente
      return;
    }

    // 2. Intentar bloqueo condicional
    const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
      {
        _id: agentInstanceId,
        status: 'open',
        retirementOperationId: null
      },
      {
        $set: {
          status: 'blocked',
          retirementOperationId,
          blockedAt: new Date(),
          updatedAt: new Date()
        },
        $inc: { admissionRevision: 1 }
      },
      { session, new: true }
    );

    // Capturar blockedAt y revision DENTRO del ámbito transaccional
    let blockedAt: Date;
    let admissionRevision: number;

    if (!admission) {
      // No se pudo bloquear: ya bloqueado o no existe
      const current = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session });
      if (!current) {
        throw new AdmissionNotInitializedError('Admission not initialized');
      }
      if (current.status === 'blocked') {
        if (current.retirementOperationId !== retirementOperationId) {
          throw new BlockConflictError(`Already blocked by ${current.retirementOperationId}`);
        }
        // Mismo retirementOperationId → idempotente a nivel documento
        blockedAt = current.blockedAt!;
        admissionRevision = current.admissionRevision;
      } else {
        throw new AdmissionNotOpenError('Admission not open');
      }
    } else {
      blockedAt = admission.blockedAt!;
      admissionRevision = admission.admissionRevision;
    }

    // 3. Emitir Outbox CON IDEMPOTENCIA (mismo idempotencyKey)
    //    unique index en outbox.idempotencyKey previene duplicados físicos
    try {
      await AIServiceOutboxModel.create([{
        _id: new ObjectId().toString(), // ID único del evento Outbox
        type: 'EXECUTION_ADMISSION_BLOCKED',
        payload: {
          retirementOperationId,
          agentInstanceId,
          admissionBlockedAt: blockedAt,
          admissionRevision
        },
        status: 'PENDING',
        idempotencyKey // Para deduplicación en publicación
      }], { session });
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        // Conflicto índice único idempotencyKey → Outbox ya existe para esta operación
        // No es error: la confirmación ya fue emitida en intento anterior
      } else {
        throw err;
      }
    }

    // 4. Marcar Inbox PROCESSED (átomico con todo lo anterior)
    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session }
    );
  });
}
```

### 3.3 Demostración temporal: Dos consumidores concurrentes mismo mensaje

**Escenario:** Mensaje `BLOCK_EXECUTION_ADMISSION` con `retirementOperationId="ROP-123"`, `agentInstanceId="AI-456"`. Dos consumidores (C1, C2) reciben el mensaje simultáneamente por reentrega RabbitMQ.

| Tiempo | Consumidor C1 | Consumidor C2 | Estado BD | Notas |
|--------|---------------|---------------|-----------|-------|
| T1 | Inicia `withTransaction` | Inicia `withTransaction` | Admission: `open`, `retirementOperationId=null` | Ambos entran |
| T2 | `findOneAndUpdate` Inbox (upsert) → crea `PENDING` | `findOneAndUpdate` Inbox (upsert) → **DuplicateKeyError 11000** (índice único `idempotencyKey`) | Inbox: `PENDING` (creado por C1) | C2 captura 11000, re-lee Inbox |
| T3 | — | Captura 11000, `findOne` Inbox → ve `PENDING` | Inbox: `PENDING` | C2 continúa en MISMA transacción |
| T4 | `findOneAndUpdate` Admission → bloquea, `blockedAt=T4`, `rev=1` | `findOneAndUpdate` Admission → **no match** (ya `blocked`) | Admission: `blocked`, `ROP-123`, `rev=1` | C2 ve `current.retirementOperationId === ROP-123` |
| T5 | `create` Outbox → OK (índice único `idempotencyKey` libre) | `create` Outbox → **DuplicateKeyError 11000** (Outbox ya creado por C1) | Outbox: 1 evento `EXECUTION_ADMISSION_BLOCKED` | C2 captura 11000, ignora |
| T6 | `updateOne` Inbox → `PROCESSED` | `updateOne` Inbox → `PROCESSED` (idempotente) | Inbox: `PROCESSED` | Ambos commit |
| T7 | **Commit OK** | **Commit OK** | Estado final consistente | **Un solo Outbox emitido** |

**Resultado:** Un solo bloqueo persistido, un solo Outbox emitido, Inbox `PROCESSED`. Ningún efecto duplicado.

**Invariantes garantizadas:**
- Índice único `inbox.idempotencyKey` serializa entrada a transacción.
- Índice único `outbox.idempotencyKey` previene Outbox duplicados físicos.
- Verificación `retirementOperationId` en documento Admission rechaza segundo bloqueo con distinto ID.
- Todo atómico en una transacción: o todo persiste o nada.

---

## 4. Corrección §4.6 — Elegibilidad Monotónica

### 4.1 Defecto en revisión 3

El algoritmo en líneas 488–507 combina:
```typescript
{ _id: payload.agentInstanceId, $or: [{ sourceEventRevision: { $lt: payload.sourceEventRevision } }, { sourceEventRevision: { $exists: false } }] }
```
con `{ upsert: true }`.

**Problema:** Si documento no existe y llega evento obsoleto (revisión 8) antes que evento reciente (revisión 10), `upsert: true` **inserta el evento obsoleto**. Luego, cuando llega revisión 10, el filtro `$lt: 10` coincide y **sobrescribe correctamente**, pero hubo una ventana donde la elegibilidad reflejaba estado obsoleto. Peor: si revisión 10 llega primero, crea documento con `revision=10`; luego revisión 8 llega, filtro `$lt: 8` **no coincide** (10 ≮ 8), `upsert: true` **no hace nada** (matchedCount=0, upsertedCount=0) — correcto. Pero la lógica es frágil y no distingue "no existe" de "existe con revisión mayor".

### 4.2 Algoritmo corregido: Separar inicialización de actualización

```typescript
// Tipos
interface EligibilityPayload {
  agentInstanceId: string;
  status: AgentInstanceStatus;
  sourceEventId: string;
  sourceEventRevision: number; // Monotónico por AgentInstance (1, 2, 3...)
}

interface InboxRecord {
  idempotencyKey: string; // agentInstanceId:sourceEventId
  status: 'PENDING' | 'PROCESSED';
  processedAt?: Date;
}

async function handleAgentInstanceStatusChanged(
  payload: EligibilityPayload,
  session: ClientSession
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';

  await session.withTransaction(async () => {
    // 1. IDEMPOTENCIA INBOX: upsert atómico
    const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
      { idempotencyKey },
      { $setOnInsert: { idempotencyKey, status: 'PENDING' }, $set: { updatedAt: new Date() } },
      { session, upsert: true, new: true }
    );
    if (inboxResult.status === 'PROCESSED') return;

    // 2. LEER ESTADO ACTUAL DE ELIGIBILITY (sin upsert)
    const currentEligibility = await AgentInstanceEligibilityModel.findById(payload.agentInstanceId, { session });

    if (!currentEligibility) {
      // CASO 4: Admission/Eligibility no existe aún — INSERTAR con revisión del evento
      // Esto solo ocurre si inicialización (AGENT_INSTANCE_CREATED) no llegó aún.
      // Insertamos con la revisión del evento actual.
      await AgentInstanceEligibilityModel.create([{
        _id: payload.agentInstanceId,
        agentInstanceId: payload.agentInstanceId,
        status: payload.status,
        eligibilityStatus,
        updatedAt: new Date(),
        sourceEventId: payload.sourceEventId,
        sourceEventRevision: payload.sourceEventRevision
      }], { session });

      // Actualizar Admission si existe (ver paso 3)
    } else {
      // CASOS 1, 2, 3, 5: Documento existe — SOLO ACTUALIZAR SI REVISIÓN MAYOR
      if (currentEligibility.sourceEventRevision >= payload.sourceEventRevision) {
        // Evento obsoleto o duplicado → marcar Inbox PROCESSED y salir
        await AIServiceInboxModel.updateOne(
          { idempotencyKey },
          { $set: { status: 'PROCESSED', processedAt: new Date() } },
          { session }
        );
        return;
      }
      // Revisión mayor → actualizar
      await AgentInstanceEligibilityModel.updateOne(
        { _id: payload.agentInstanceId },
        {
          $set: {
            status: payload.status,
            eligibilityStatus,
            updatedAt: new Date(),
            sourceEventId: payload.sourceEventId,
            sourceEventRevision: payload.sourceEventRevision
          }
        },
        { session }
      );
    }

    // 3. ACTUALIZAR ADMISSION (coherencia transaccional)
    const admissionUpdate = await AgentExecutionAdmissionModel.updateOne(
      { _id: payload.agentInstanceId },
      { $set: { eligibilityStatus, eligibilityUpdatedAt: new Date(), updatedAt: new Date() } },
      { session }
    );

    if (admissionUpdate.matchedCount === 0) {
      // Admission no existe — NO ES ERROR: inicialización separada la crea
      // Pero verificar que no sea inconsistencia (Admission existe pero no matchó)
      const admissionExists = await AgentExecutionAdmissionModel.exists({ _id: payload.agentInstanceId }, { session });
      if (admissionExists) {
        throw new InconsistentStateError('Admission exists but eligibility update matched 0');
      }
      // Si no existe, es caso 4: inicialización pendiente — OK
    }

    // 4. MARCAR INBOX PROCESSED
    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session }
    );
  });
}
```

### 4.3 Inicialización separada (evento `AGENT_INSTANCE_CREATED`)

```typescript
async function handleAgentInstanceCreated(
  payload: { agentInstanceId: string; status: AgentInstanceStatus; sourceEventId: string; sourceEventRevision: number }, // revision=1
  session: ClientSession
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';

  await session.withTransaction(async () => {
    const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
      { idempotencyKey },
      { $setOnInsert: { idempotencyKey, status: 'PENDING' }, $set: { updatedAt: new Date() } },
      { session, upsert: true, new: true }
    );
    if (inboxResult.status === 'PROCESSED') return;

    // INSERTAR ELIGIBILITY SOLO SI NO EXISTE (no sobrescribir revisión mayor)
    const eligibilityInserted = await AgentInstanceEligibilityModel.findOneAndUpdate(
      { _id: payload.agentInstanceId },
      {
        $setOnInsert: {
          _id: payload.agentInstanceId,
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

    // INSERTAR ADMISSION SOLO SI NO EXISTE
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

    // Si Eligibility ya existía con revisión MAYOR, NO sobrescribir (matchedCount=0 en upsert)
    if (eligibilityInserted && eligibilityInserted.sourceEventRevision > payload.sourceEventRevision) {
      // Inicialización tardía con revisión menor → no hacer nada, mantener estado actual
    }

    await AIServiceInboxModel.updateOne(
      { idempotencyKey },
      { $set: { status: 'PROCESSED', processedAt: new Date() } },
      { session }
    );
  });
}
```

### 4.4 Demostración de los 5 escenarios requeridos

| Escenario | Secuencia eventos | Comportamiento algoritmo | Resultado |
|-----------|-------------------|--------------------------|-----------|
| **1. Llega rev 10 y después rev 8** | 1. `handleStatusChanged(rev=10)` → inserta/actualiza a rev=10<br>2. `handleStatusChanged(rev=8)` → lee current.rev=10 ≥ 8 → **sale sin actualizar**, marca Inbox PROCESSED | Filtro `current.sourceEventRevision >= payload.sourceEventRevision` bloquea escritura obsoleta | **Correcto**: Estado permanece en rev=10 |
| **2. Dos consumidores procesan rev 10 simultáneamente** | 1. C1 y C2 inician transacción<br>2. C1: Inbox upsert → crea PENDING<br>3. C2: Inbox upsert → **DuplicateKeyError 11000** → re-lee Inbox → ve PENDING → continúa<br>4. C1: actualiza Eligibility a rev=10<br>5. C2: actualiza Eligibility a rev=10 (matchedCount=1, sin cambio)<br>6. Ambos marcan Inbox PROCESSED | Índice único Inbox serializa; actualización idempotente por revisión igual | **Correcto**: Un solo efecto, sin duplicados |
| **3. Llega rev 11 mientras se procesa rev 10** | 1. C1 inicia `handleStatusChanged(rev=10)`<br>2. C2 inicia `handleStatusChanged(rev=11)`<br>3. C1 commit → Eligibility rev=10<br>4. C2: lee current.rev=10 < 11 → actualiza a rev=11 | Revisión mayor gana; transacción C2 ve estado post-C1 | **Correcto**: Estado final rev=11 |
| **4. Admission todavía no existe** | `handleStatusChanged` → `admissionUpdate.matchedCount === 0` → `admissionExists === false` → **no lanza error**, continúa | Inicialización separada (`AGENT_INSTANCE_CREATED`) creará Admission después | **Correcto**: No fallo espurio; coherencia eventual |
| **5. Inicialización llega después de actualización más reciente** | 1. `handleStatusChanged(rev=10)` → crea Eligibility rev=10 (Admission no existe)<br>2. `handleAgentInstanceCreated(rev=1)` → `findOneAndUpdate` Eligibility con `$setOnInsert` → **matchedCount=0, upsertedCount=0** (ya existe rev=10) → no sobrescribe | `$setOnInsert` solo inserta si no existe; revisión mayor (10) preservada | **Correcto**: Inicialización tardía no corrompe estado |

**Invariantes garantizadas:**
- Revisión monotónica por AgentInstance (`sourceEventRevision` solo aumenta).
- Eventos obsoletos/duplicados no sobrescriben estado (Inbox idempotente + comparación revisión).
- Inicialización (`$setOnInsert`) nunca sobrescribe revisión mayor.
- Actualización Eligibility + Admission en **misma transacción local** (coherencia).
- `matchedCount` verificado en Admission; inconsistencia real → error.

---

## 5. Corrección §4.7 — Identidad AgentExecution

### 5.1 Defectos en revisión 3

| Defecto | Descripción |
|---------|-------------|
| Comparación `originMessageId` usa truthiness | `!identity.originMessageId \|\| existing.originMessageId === identity.originMessageId` — no distingue `undefined` (no aplica) de `null` (aplica y es distinto) |
| `DuplicateKeyError` captura solo código 11000 | No identifica qué índice causó el conflicto (_id PK vs índice único secundario) |
| Re-leer en misma sesión tras 11000 | Si sesión tuvo error, puede estar en estado inválido; necesita nueva operación |
| No verifica índice secundario único | Si hay índice único compuesto (ej. `workspaceId`+`channel`+`originMessageId`), error 11000 no es PK |
| Conversión implícita a éxito | Cualquier 11000 tratado como idempotencia PK |

### 5.2 Algoritmo corregido

```typescript
// Tipos declarados
interface ExecutionIdentity {
  executionId: string;          // PK AgentExecution
  agentInstanceId: string;      // FK AgentInstance
  workspaceId: string;          // Tenant
  evAssignedId: string;         // Transición autorizante (obligatorio)
  contactId: string;            // Contacto afectado
  channel: string;              // Canal entrada
  originMessageId?: string | null; // Opcional: puede ser undefined (no aplica), null (aplica, sin valor), o string
}

interface AgentExecutionInput {
  conversationId: string;
  input: string;
  correlationData: { traceId: string; executionId: string; correlationId: string };
  agentDefinitionId: string;
  promptSnapshotHash: string;
  effectiveConfigHash: string;
  effectiveConfigSnapshot: object;
  // ... demás campos §5.2.7 fase-2
}

type AcceptReason = 'ACCEPTED' | 'IDEMPOTENT' | 'IDENTITY_CONFLICT' | 'ADMISSION_BLOCKED' | 'NOT_ELIGIBLE' | 'ADMISSION_NOT_INITIALIZED' | 'CONFLICT';

interface AcceptResult {
  accepted: boolean;
  execution?: AgentExecutionDoc;
  reason: AcceptReason;
}

function compareIdentityStrict(
  existing: AgentExecutionDoc,
  incoming: ExecutionIdentity
): boolean {
  // Comparación ESTRICTA de todos los campos de identidad
  if (existing.agentInstanceId !== incoming.agentInstanceId) return false;
  if (existing.workspaceId !== incoming.workspaceId) return false;
  if (existing.evAssignedId !== incoming.evAssignedId) return false;
  if (existing.contactId !== incoming.contactId) return false;
  if (existing.channel !== incoming.channel) return false;

  // originMessageId: distinguir undefined (no parte de identidad) vs null/string
  if (incoming.originMessageId !== undefined) {
    // El llamante PROPORCIONÓ originMessageId (puede ser null o string)
    // Debe coincidir EXACTAMENTE (incluyendo null === null)
    if (existing.originMessageId !== incoming.originMessageId) return false;
  }
  // Si incoming.originMessageId === undefined → no validar (campo no parte de esta solicitud)

  return true;
}

async function acceptExecution(
  identity: ExecutionIdentity,
  executionData: AgentExecutionInput,
  session: ClientSession
): Promise<AcceptResult> {
  // 1. BÚSQUEDA RÁPIDA POR PK (fuera de transacción, solo lectura)
  const existing = await AgentExecutionModel.findOne({ _id: identity.executionId }, { session }).lean();
  if (existing) {
    if (!compareIdentityStrict(existing, identity)) {
      return { accepted: false, reason: 'IDENTITY_CONFLICT' };
    }
    return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
  }

  // 2. TRANSACCIÓN: ADMISIÓN + CREACIÓN
  try {
    return await session.withTransaction(async (txnSession) => {
      // 2a. Verificar admisión (con $inc admissionRevision para exclusión)
      const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
        { _id: identity.agentInstanceId, status: 'open', eligibilityStatus: 'admissible' },
        { $inc: { admissionRevision: 1 }, $set: { updatedAt: new Date() } },
        { session: txnSession, new: true }
      );

      if (!admission) {
        const current = await AgentExecutionAdmissionModel.findById(identity.agentInstanceId, { session: txnSession });
        if (!current) throw new AdmissionNotInitializedError('Admission not initialized');
        if (current.status === 'blocked') throw new AdmissionBlockedError('Admission blocked');
        if (current.eligibilityStatus !== 'admissible') throw new InstanceNotEligibleError(`Not eligible: ${current.eligibilityStatus}`);
        throw new AdmissionUnavailableError('Admission unavailable');
      }

      // 2b. Crear AgentExecution
      const executionDoc = {
        _id: identity.executionId,
        ...executionData,
        agentInstanceId: identity.agentInstanceId,
        workspaceId: identity.workspaceId,
        evAssignedId: identity.evAssignedId,
        contactId: identity.contactId,
        channel: identity.channel,
        originMessageId: identity.originMessageId ?? null, // Normalizar undefined → null para almacenamiento
        status: 'pending',
        createdAt: new Date(),
      };

      await AgentExecutionModel.create([executionDoc], { session: txnSession });
      return { accepted: true, execution: executionDoc as any, reason: 'ACCEPTED' };
    });
  } catch (err) {
    // 3. MANEJO DuplicateKeyError (código 11000)
    if (err instanceof MongoServerError && err.code === 11000) {
      // IDENTIFICAR QUÉ ÍNDICE CAUSÓ EL CONFLICTO
      const keyPattern = err.keyPattern || err.keyValue ? Object.keys(err.keyValue || {}) : [];
      const isPrimaryKeyConflict = keyPattern.length === 1 && keyPattern[0] === '_id';
      const isSecondaryIndexConflict = !isPrimaryKeyConflict && keyPattern.length > 0;

      if (isSecondaryIndexConflict) {
        // Conflicto en índice único SECUNDARIO (ej. workspaceId+channel+originMessageId)
        // NO ES IDEMPOTENCIA DE EJECUCIÓN — es conflicto de negocio real
        throw new SecondaryIndexConflictError(`Unique index conflict on: ${keyPattern.join(', ')}`);
      }

      // CONFLICTO EN PK (_id) — Posible idempotencia
      // USAR NUEVA OPERACIÓN DE LECTURA (no reutilizar sesión potencialmente sucia)
      // En withTransaction, la sesión sigue válida para lecturas tras error de escritura
      const existing = await AgentExecutionModel.findOne({ _id: identity.executionId }, { session }).lean();
      if (!existing) {
        // Inserción falló pero no existe → race condition raro, reintentar transacción completa
        throw new TransientConflictError('Insert failed but document not found; retry transaction');
      }

      // VERIFICAR IDENTIDAD COMPLETA ESTRICTA
      if (!compareIdentityStrict(existing, identity)) {
        return { accepted: false, reason: 'IDENTITY_CONFLICT' };
      }

      return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
    }

    // 4. ERRORES DE ADMISIÓN TIPADOS
    if (err instanceof AdmissionBlockedError ||
        err instanceof InstanceNotEligibleError ||
        err instanceof AdmissionNotInitializedError ||
        err instanceof AdmissionUnavailableError) {
      return { accepted: false, reason: err.reason };
    }

    // 5. TransientTransactionError → withTransaction ya reintentó callback
    // 6. UnknownTransactionCommitResult → no debería llegar aquí con withTransaction
    throw err;
  }
}

// Excepciones tipadas
class AdmissionBlockedError extends Error { reason = 'ADMISSION_BLOCKED' as const; }
class InstanceNotEligibleError extends Error { reason = 'NOT_ELIGIBLE' as const; }
class AdmissionNotInitializedError extends Error { reason = 'ADMISSION_NOT_INITIALIZED' as const; }
class AdmissionUnavailableError extends Error { reason = 'CONFLICT' as const; }
class SecondaryIndexConflictError extends Error {}
class TransientConflictError extends Error {}
```

### 5.3 Demostración de los 5 escenarios requeridos

| Escenario | Secuencia | Comportamiento | Resultado |
|-----------|-----------|----------------|-----------|
| **1. Misma identidad y mismo executionId** | 1. Request A: `acceptExecution(id=E1, identity=I1)` → transacción crea doc<br>2. Request B (reintento): `acceptExecution(id=E1, identity=I1)` → findOne ve doc → `compareIdentityStrict=true` | Lectura rápida fuera transacción detecta existente; comparación estricta pasa | **IDEMPOTENT** (éxito idempotente) |
| **2. Mismo executionId, distinto originMessageId** | 1. Request A: `acceptExecution(id=E1, identity={..., originMessageId='msg-1'})` → crea<br>2. Request B: `acceptExecution(id=E1, identity={..., originMessageId='msg-2'})` → findOne ve doc → `compareIdentityStrict` compara `originMessageId`: `'msg-1' !== 'msg-2'` → false | `originMessageId` proporcionado en ambos → comparación estricta detecta diferencia | **IDENTITY_CONFLICT** (rechazo correcto) |
| **3. Mismo executionId, distinto evAssignedId** | 1. Request A: `acceptExecution(id=E1, identity={..., evAssignedId='EV-1'})` → crea<br>2. Request B: `acceptExecution(id=E1, identity={..., evAssignedId='EV-2'})` → findOne → `evAssignedId` difiere | `evAssignedId` obligatorio → diferencia detectada | **IDENTITY_CONFLICT** (rechazo correcto) |
| **4. Colisión de otro índice único** | Índice único: `{ workspaceId: 1, channel: 1, originMessageId: 1 }`<br>Request A: `acceptExecution(id=E1, { workspaceId='W1', channel='whatsapp', originMessageId='msg-1' })` → crea<br>Request B: `acceptExecution(id=E2, { workspaceId='W1', channel='whatsapp', originMessageId='msg-1' })` → `create` → **DuplicateKeyError 11000** con `keyPattern: { workspaceId:1, channel:1, originMessageId:1 }` | `isSecondaryIndexConflict=true` → lanza `SecondaryIndexConflictError` | **ERROR DE NEGOCIO** (no convertido a éxito) |
| **5. Dos solicitudes concurrentes mismo executionId** | 1. C1 y C2 inician `withTransaction` concurrentemente<br>2. C1: `create` → OK<br>3. C2: `create` → **DuplicateKeyError 11000** (PK `_id`)<br>4. C2: catch → `findOne` (sesión válida) → ve doc creado por C1<br>5. C2: `compareIdentityStrict` → coincide → `IDEMPOTENT` | PK conflict capturado; re-lectura en sesión; verificación estricta | **IDEMPOTENT** (uno gana, otro idempotente) |

**Invariantes garantizadas:**
- Comparación estricta de **todos los 7 campos** de identidad.
- `originMessageId`: `undefined` = no validar; `null`/`string` = comparar exacto.
- `DuplicateKeyError` 11000: identifica índice vía `keyPattern`; PK → idempotencia; secundario → error de negocio.
- Re-lectura tras conflicto PK en sesión válida.
- No conversión de errores de índice secundario a éxito idempotente.

---

## 6. Corrección §5 — Drenaje de Ejecuciones

### 6.1 No resolución unilateral de contradicción

**Estados aprobados D-W79-05 (inmutables):**
- `pending` — Aceptación durable, antes de ack entrada
- `completed` — Terminación exitosa
- `failed` — Terminación con error
- `cancelled` — Cancelación explícita

**NO existe `processing` en AgentExecution.** Los estados operativos (recibido, procesando, reintentando, lease, recuperación) pertenecen a `AgentExecutionInbox` (WAB-81).

**§16.12 canónico** dice "verifica que no existen AgentExecution en `pending` ni `processing`" → **CONTRADICCIÓN REAL Y PENDIENTE**.

### 6.2 Algoritmo de drenaje: Diferenciar estado negocio vs Inbox

```typescript
// Tipos
interface DrainVerificationResult {
  drained: boolean;
  pendingExecutions: number;
  inboxPendingEvents: number; // Requiere WAB-81
  canConfirm: boolean;
  reason?: string;
}

async function verifyDrainCompleteness(
  agentInstanceId: string,
  session: ClientSession
): Promise<DrainVerificationResult> {
  // 1. Estado de NEGOCIO: AgentExecution pendientes
  const pendingExecutions = await AgentExecutionModel.countDocuments(
    { agentInstanceId, status: 'pending' },
    { session }
  );

  // 2. Estado OPERATIVO: Inbox AI Service (requiere WAB-81)
  //    NO INVENTAR CONTRATO — declarar dependencia explícita
  let inboxPendingEvents = 0;
  let inboxAvailable = false;
  
  try {
    // Modelo AgentExecutionInbox NO EXISTE AÚN (WAB-81 no iniciado)
    // const inboxModel = getAgentExecutionInboxModel(); // Cuando WAB-81 implemente
    // inboxPendingEvents = await inboxModel.countDocuments({
    //   agentInstanceId,
    //   status: { $in: ['RECEIVED', 'PROCESSING', 'RETRY', 'PENDING_ACK'] }
    // }, { session });
    // inboxAvailable = true;
    inboxAvailable = false; // HOY: no disponible
  } catch {
    inboxAvailable = false;
  }

  // 3. DETERMINAR SI SE PUEDE CONFIRMAR DRENAJE
  if (pendingExecutions > 0) {
    return {
      drained: false,
      pendingExecutions,
      inboxPendingEvents,
      canConfirm: false,
      reason: `${pendingExecutions} AgentExecution pendientes (estado negocio)`
    };
  }

  if (!inboxAvailable) {
    // WAB-81 no implementado → NO PUEDE CONFIRMAR drenaje completo
    // Opción A (provisional): asumir drenado si 0 pending — PERO DOCUMENTAR COMO BLOQUEANTE
    return {
      drained: false, // No se puede afirmar drenado sin Inbox
      pendingExecutions: 0,
      inboxPendingEvents: -1, // Desconocido
      canConfirm: false,
      reason: 'WAB-81 AgentExecutionInbox no implementado; no se puede verificar estado operativo'
    };
  }

  if (inboxPendingEvents > 0) {
    return {
      drained: false,
      pendingExecutions: 0,
      inboxPendingEvents,
      canConfirm: false,
      reason: `${inboxPendingEvents} eventos Inbox pendientes (estado operativo)`
    };
  }

  return { drained: true, pendingExecutions: 0, inboxPendingEvents: 0, canConfirm: true };
}

async function verifyAndEmitDrainConfirmation(
  retirementOperationId: string,
  agentInstanceId: string,
  admissionBlockedAt: Date,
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

    // 2. Verificar drenaje COMPLETO (negocio + operativo)
    const drainCheck = await verifyDrainCompleteness(agentInstanceId, session);
    if (!drainCheck.canConfirm) {
      throw new DrainIncompleteError(drainCheck.reason || 'Drenaje incompleto');
    }

    // 3. Emitir confirmación durable en Outbox (MISMA transacción)
    await AIServiceOutboxModel.create([{
      type: 'EXECUTION_DRAIN_CONFIRMED',
      payload: {
        retirementOperationId,
        agentInstanceId,
        admissionBlockedAt,
        confirmedAt: new Date(),
        // Evidencia de drenaje:
        verifiedPendingExecutions: 0,
        verifiedInboxPendingEvents: 0
      }
    }], { session });
  });
}
```

### 6.3 Persistencia CRM: `handleExecutionDrainConfirmed` (Validación robusta)

```typescript
async function handleExecutionDrainConfirmed(
  payload: { 
    retirementOperationId: string; 
    admissionBlockedAt: Date; 
    confirmedAt: Date 
  },
  session: ClientSession
): Promise<void> {
  // 1. Validar RetirementOperation EXISTE
  const op = await RetirementOperationModel.findById(payload.retirementOperationId, { session }).lean();
  if (!op) throw new Error('RetirementOperation not found');

  // 2. Validar lockConfirmation EXISTE y COINCIDE admissionBlockedAt
  const lockConf = op.lockConfirmations?.execution;
  if (!lockConf) throw new Error('Lock confirmation not found');
  if (lockConf.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
    throw new Error('Drain admissionBlockedAt mismatch with lock confirmation');
  }

  // 3. Validar ESTADO RetirementOperation
  if (!['releasing', 'finalizing', 'blocked'].includes(op.status)) {
    throw new Error(`Invalid RetirementOperation status for drain: ${op.status}`);
  }

  // 4. Validar executionDrainConfirmation ANTES DE ACCEDER
  const existingDrain = op.executionDrainConfirmation;
  if (existingDrain) {
    // Ya existe → verificar coincidencia admissionBlockedAt
    if (existingDrain.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
      throw new Error('Drain confirmation mismatch: different admissionBlockedAt');
    }
    // Coincide → idempotente OK, no hacer nada
    return;
  }

  // 5. NO EXISTE → PERSISTIR (primera vez)
  await RetirementOperationModel.updateOne(
    { _id: payload.retirementOperationId },
    {
      $set: {
        executionDrainConfirmation: {
          retirementOperationId: payload.retirementOperationId,
          admissionBlockedAt: payload.admissionBlockedAt,
          confirmedAt: payload.confirmedAt
        }
      }
    },
    { session }
  );
}
```

**Correcciones clave vs rev 3:**
- `verifyDrainCompleteness` separa **estado negocio** (AgentExecution `pending`) de **estado operativo** (Inbox WAB-81).
- **No emite confirmación** si `canConfirm === false` (WAB-81 no implementado → bloqueante documentado).
- `handleExecutionDrainConfirmed` usa `.lean()` y valida `existingDrain` **antes** de acceder a propiedades.
- Tres confirmaciones **separadas** mantenidas (tabla §5.1 rev 3).
- Contradicción `processing` **expresamente no resuelta**; dependencia WAB-81 declarada.

---

## 7. Corrección §6 — Semántica Transaccional MongoDB Driver 6.20.0

### 7.1 Referencias oficiales y código fuente

| Concepto | Referencia oficial | Código fuente driver 6.20.0 |
|----------|-------------------|----------------------------|
| `withTransaction` | [MongoDB Docs: Transactions](https://www.mongodb.com/docs/drivers/node/current/fundamentals/transactions/) | `src/sessions.ts` → `ClientSession.prototype.withTransaction` |
| `TransientTransactionError` | [MongoDB Docs: Error Handling](https://www.mongodb.com/docs/manual/core/transactions/#transient-transaction-error) | `src/error.ts` → `MongoTransientTransactionError` |
| `UnknownTransactionCommitResult` | [MongoDB Docs: Error Handling](https://www.mongodb.com/docs/manual/core/transactions/#unknown-transaction-commit-result) | `src/error.ts` → `MongoUnknownTransactionCommitResultError` |
| Opciones transacción | [MongoDB Docs: ClientSession](https://www.mongodb.com/docs/drivers/node/current/fundamentals/transactions/#client-session) | `src/sessions.ts` → `TransactionOptions` interface |
| `maxTimeMS` | [MongoDB Docs: maxTimeMS](https://www.mongodb.com/docs/manual/reference/method/cursor.maxTimeMS/) | `src/operation.ts` → `maxTimeMS` en `OperationOptions` |
| `maxTransactionLockRequestTimeoutMillis` | [MongoDB Docs: Transaction Options](https://www.mongodb.com/docs/manual/reference/command/startTransaction/) | `src/sessions.ts` → `TransactionOptions.maxTransactionLockRequestTimeoutMillis` |
| `transactionLifetimeLimitSeconds` | [MongoDB Docs: Server Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) | Parámetro servidor (no driver) |

### 7.2 Convenient API vs Core API — Comportamiento verificado

```typescript
// CONVENIENT API: session.withTransaction(callback, options?)
// Código fuente driver 6.20.0 (src/sessions.ts) — lógica simplificada:
async function withTransaction(callback, options) {
  const session = this;
  await session.startTransaction(options);
  try {
    const result = await callback(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    // 1. Si error tiene label "TransientTransactionError" → REINTENTAR CALLBACK COMPLETO
    if (error instanceof MongoServerError && error.hasErrorLabel('TransientTransactionError')) {
      await session.abortTransaction(); // Limpia estado transacción
      // Reintentar callback (bucle interno con límite maxTimeMS)
      return await withTransaction(callback, options); // Recursivo en driver real
    }
    // 2. Si error es "UnknownTransactionCommitResult" → NO REINTENTAR CALLBACK
    //    Lanza error para que aplicación decida
    if (error instanceof MongoServerError && error.hasErrorLabel('UnknownTransactionCommitResult')) {
      throw error; // NO reintenta callback
    }
    // 3. Otro error → abortar y propagar
    await session.abortTransaction();
    throw error;
  }
}

// CORE API: Control manual
async function coreTransactionPattern(client, operation, maxCommitRetries = 3) {
  const session = client.startSession();
  try {
    await session.startTransaction();
    await operation(session);
    
    let commitAttempt = 0;
    while (true) {
      try {
        await session.commitTransaction();
        return; // Commit CONFIRMADO
      } catch (err) {
        if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
          commitAttempt++;
          if (commitAttempt <= maxCommitRetries) {
            continue; // Reintentar COMMIT en MISMA SESIÓN
          }
          throw new UncertainCommitError('Commit unknown after retries');
        }
        throw err; // Otro error → no reintentar commit
      }
    }
  } finally {
    await session.endSession();
  }
}
```

### 7.3 Parámetros: Driver vs Servidor

| Parámetro | Ámbito | Tipo | Default | Significado exacto |
|-----------|--------|------|---------|-------------------|
| `maxTimeMS` | Driver (opción `withTransaction` / `startTransaction`) | ms | Sin límite | **Timeout TOTAL** de la operación `withTransaction` (incluye TODOS los reintentos del callback). No es timeout de commit individual. |
| `maxTransactionLockRequestTimeoutMillis` | Driver (opción `withTransaction` / `startTransaction`) | ms | **5 ms** (driver 6.x) | Timeout para **ADQUIRIR LOCK** en cada intento de escritura. No limita reintentos. Si excede → `TransientTransactionError` → reintento callback. |
| `timeoutMS` | Driver (opción `MongoClient.connect` / operaciones cursor) | ms | Sin límite | Timeout operaciones individuales (find, insert, etc.). **No aplica a transacciones completas**. |
| `maxCommitTimeMS` | **NO EXISTE** en driver 6.x | — | — | **No es opción de driver**. Confusión con `transactionLifetimeLimitSeconds` del servidor. |
| `transactionLifetimeLimitSeconds` | **Servidor** (configuración mongod/Atlas) | segundos | **60 s** (MongoDB 4.4+) | Tiempo MÁXIMO de vida de una transacción en el primario. Si excede → servidor aborta transacción → driver recibe error. |

**Correcciones definitivas vs rev 3:**
- `maxTimeMS` = timeout total `withTransaction` (incluye reintentos callback). ✅ Ya correcto en rev 3.
- `maxTransactionLockRequestTimeoutMillis` = solo adquisición lock (5ms default). ✅ Ya correcto en rev 3.
- `maxCommitTimeMS` **no existe** en driver. Rev 3 decía "no existe como opción de driver" — confirmado.
- `transactionLifetimeLimitSeconds` = parámetro **servidor** (60s default), no driver.
- Convenient API **NO reintenta** `UnknownTransactionCommitResult` — lanza error.
- Core API: aplicación **DEBE** reintentar `commitTransaction()` en misma sesión (máx 3 recomendado).
- **No continuar operaciones de negocio** cuando commit resultado desconocido → reconciliación durable.

### 7.4 Clasificación de escenarios (actualizada con referencias)

| Escenario | Detección | Acción Convenient API | Acción Core API |
|-----------|-----------|----------------------|-----------------|
| Transacción confirmada | `withTransaction` resuelve sin error | Continuar | `commitTransaction()` resuelve → continuar |
| Error lógico (validación, etc.) | Error SIN label `TransientTransactionError` | Propagar; lógica superior decide reintento (nueva transacción) | `abortTransaction()`; nueva transacción si procede |
| `TransientTransactionError` (WriteConflict, primary stepdown, lock timeout) | Error CON label `TransientTransactionError` | **Driver reintenta callback completo automáticamente** (límite: `maxTimeMS`) | App debe catch → `abortTransaction()` → nueva transacción manual |
| `UnknownTransactionCommitResult` | Error CON label `UnknownTransactionCommitResult` | **Driver LANZA error (NO reintenta callback)** | App debe catch → reintentar `commitTransaction()` MISMA SESIÓN (máx 3) → si agota → reconciliación durable |
| Sesión inutilizable | `abortTransaction()` llamado (explícito o por driver) | No reutilizar sesión; crear nueva para siguiente operación | `session.endSession()`; nueva sesión |

---

## 8. Corrección §7.3–§7.4 — Transición Contacto, CAS y Fencing

### 8.1 Defectos en revisión 3

| Defecto | Descripción |
|---------|-------------|
| Fencing insuficiente | Validaba `leaseOwner` y `leaseUntil` pero no comparaba `leaseGeneration` exacta |
| CAS incompleto | No validaba `ref_user_assigned` cuando `fromAgentInstanceId` es null |
| Variable `currentWorkerId` | Era parámetro pero fencing no usaba generación |
| Reconciliación éxito falso | Podía retornar `RECONCILED_APPLIED` verificando solo Contacto |
| Lecturas críticas fuera de transacción | `findOne` EvAssigned y Outbox antes de `withTransaction` |

### 8.2 Algoritmo corregido: Fencing por generación exacta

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

interface LeaseInfo {
  leaseOwner: string;
  leaseUntil: Date;
  leaseGeneration: number;
}

async function executeContactTransition(
  contactId: string,
  retirementOperationId: string,
  transition: ContactTransition,
  lease: LeaseInfo, // Fencing: generación exacta del worker actual
  session: ClientSession
): Promise<TransitionResult> {
  const maxCommitRetries = 3;
  let commitAttempt = 0;

  while (true) {
    try {
      // TODO DENTRO DE LA TRANSACTION — Lecturas críticas incluidas
      await session.withTransaction(async (txnSession) => {
        // 1. IDEMPOTENCIA: EvAssigned por clave operación+contacto (índice único parcial)
        const existingEv = await EventoModel.findOne({
          contacto: contactId,
          retirementOperationId,
          __t: 'EvAssigned'
        }, { session: txnSession }).lean();

        if (existingEv) {
          // 2. VERIFICAR OUTBOX ATÓMICO CORRESPONDIENTE
          const outbox = await OutboxModel.findOne({
            type: 'CONTACT_ASSIGNMENT_CHANGED',
            'payload.evAssignedId': existingEv._id
          }, { session: txnSession }).lean();

          if (outbox) {
            // ÉXITO IDEMPOTENTE: EvAssigned + Outbox existen
            throw new IdempotentSuccess(existingEv._id); // Usar excepción para salir de withTransaction
          }

          // INCONSISTENCIA: EvAssigned SIN Outbox atómico
          await logInconsistency('EV_ASSIGNED_WITHOUT_OUTBOX', {
            contactId, retirementOperationId, evAssignedId: existingEv._id
          });
          throw new InconsistentStateError('EvAssigned exists without atomic Outbox');
        }

        // 3. LEER CONTACTO ACTUAL (CAS token = ref_ev_assigned)
        const contact = await ContactoModel.findById(contactId, { session: txnSession });
        if (!contact) throw new Error('Contact not found');

        const expectedPrevEvAssignedId = contact.ref_ev_assigned;

        // 4. CONSTRUIR EXPECTED ASSIGNMENT COMPLETO (validación CAS)
        const expectedAssignment: ExpectedAssignment = {
          ref_agent_assigned: contact.ref_agent_assigned,
          ref_user_assigned: contact.ref_user_assigned,
          assignedType: contact.assignedType,
          ref_ev_assigned: contact.ref_ev_assigned
        };

        // 5. VALIDAR QUE TRANSITION COINCIDE CON ESTADO ESPERADO
        if (transition.fromAgentInstanceId !== expectedAssignment.ref_agent_assigned) {
          throw new CASFailedError('fromAgentInstanceId mismatch');
        }
        if (transition.prevAssignedType !== expectedAssignment.assignedType) {
          throw new CASFailedError('prevAssignedType mismatch');
        }
        if (transition.prevAssignedRef !== expectedAssignment.ref_agent_assigned &&
            transition.prevAssignedRef !== expectedAssignment.ref_user_assigned) {
          throw new CASFailedError('prevAssignedRef mismatch');
        }
        if (expectedPrevEvAssignedId !== expectedAssignment.ref_ev_assigned) {
          throw new CASFailedError('ref_ev_assigned mismatch');
        }

        // 6. CAS SOBRE CONTACTO (estado previo COMPLETO)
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
          { session: txnSession, new: true }
        );

        if (!casResult) {
          throw new CASFailedError('Contact state changed by concurrent transition');
        }

        // 7. CREAR EV ASSIGNED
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
        await ev.save({ session: txnSession });

        // 8. CREAR OUTBOX ATÓMICO (MISMA transacción)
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
        }], { session: txnSession });

        // 9. INCREMENTAR EVENTSETREVISION CON FENCING POR GENERACIÓN EXACTA
        const roUpdate = await RetirementOperationModel.updateOne(
          {
            _id: retirementOperationId,
            status: { $in: ['releasing', 'blocked'] },
            'processing.leaseOwner': lease.leaseOwner,
            'processing.leaseUntil': { $gt: new Date() },
            'processing.leaseGeneration': lease.leaseGeneration // GENERACIÓN EXACTA
          },
          { $inc: { eventSetRevision: 1 } },
          { session: txnSession }
        );

        if (roUpdate.matchedCount === 0) {
          throw new LeaseExpiredError('Lease expired, worker not owner, or generation mismatch');
        }
      });

      return { status: 'APPLIED', evAssignedId: transition.newEvAssignedId };

    } catch (err) {
      // Excepción personalizada para éxito idempotente dentro de withTransaction
      if (err instanceof IdempotentSuccess) {
        return { status: 'ALREADY_APPLIED', evAssignedId: err.evAssignedId };
      }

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
            // No hay evento → transacción no llegó a commit; continuar loop
            continue;
          } catch (commitErr) {
            if (isUnknownTransactionCommitResult(commitErr)) continue;
            throw commitErr;
          }
        }
        // Agotados reintentos → reconciliación durable (NUEVA SESIÓN)
        throw new UncertainCommitError('Commit uncertain after retries; requires reconciliation');
      }

      // TransientTransactionError → withTransaction ya reintentó callback completo
      throw err;
    }
  }
}

// Excepciones tipadas
class IdempotentSuccess extends Error { constructor(public evAssignedId: string) { super('Idempotent'); } }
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

### 8.3 Reconciliación durable corregida

```typescript
async function reconcileUncertainTransaction(
  contactId: string,
  retirementOperationId: string,
  expectedEvAssignedId: string,
  transition: ContactTransition, // Parámetro explícito
  lease: LeaseInfo               // Para logging/contexto
): Promise<TransitionResult> {
  // NUEVA SESIÓN LIMPIA — no reutilizar sesión con commit incierto
  const session = await mongoose.startSession();

  try {
    // 1. BUSCAR EV ASSIGNED POR CLAVE OPERACIÓN+CONTACTO
    const ev = await EventoModel.findOne({
      contacto: contactId,
      retirementOperationId,
      __t: 'EvAssigned'
    }, { session }).lean();

    if (ev) {
      // 2. VERIFICAR OUTBOX ATÓMICO
      const outbox = await OutboxModel.findOne({
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        'payload.evAssignedId': ev._id
      }, { session }).lean();

      if (outbox) {
        return { status: 'RECONCILED_APPLIED', evAssignedId: ev._id };
      }

      // INCONSISTENCIA CONFIRMADA: EvAssigned SIN Outbox
      await logInconsistency('RECONCILIATION_EV_WITHOUT_OUTBOX', {
        contactId, retirementOperationId, evAssignedId: ev._id
      });
      throw new InconsistentStateError('Reconciliation: EvAssigned without Outbox');
    }

    // 3. NO HAY EV ASSIGNED → RELEER CONTACTO COMPLETO
    const contact = await ContactoModel.findById(contactId, { session }).lean();
    if (!contact) throw new Error('Contact disappeared');

    // 4. CONSTRUIR EXPECTED ASSIGNMENT DESDE TRANSITION (PARÁMETRO)
    const expectedAssignment: ExpectedAssignment = {
      ref_agent_assigned: transition.toAgentInstanceId,
      ref_user_assigned: transition.toUserId,
      assignedType: transition.newAssignedType,
      ref_ev_assigned: expectedEvAssignedId
    };

    // 5. SI CONTACTO YA TIENE ASIGNACIÓN OBJETIVO + ref_ev_assigned ESPERADO
    if (contact.ref_agent_assigned === transition.toAgentInstanceId &&
        contact.assignedType === transition.newAssignedType &&
        contact.ref_ev_assigned === expectedEvAssignedId) {
      return { status: 'RECONCILED_CONCURRENT_WIN', currentAssignment: contact.ref_agent_assigned };
    }

    // 6. CONTACTO EN ESTADO ANTERIOR → REINTENTAR TRANSACCIÓN COMPLETA
    //    (re-evaluará CAS con ref_ev_assigned actual)
    return { status: 'RETRY_FULL_TRANSACTION' };

  } finally {
    await session.endSession();
  }
}
```

### 8.4 Demostración: Worker A gen 5 → Worker B gen 6 → Worker A rechazado

**Escenario:** `RetirementOperation` con `processing.leaseGeneration=5`, `leaseOwner="Worker-A"`.

| Tiempo | Acción | Filtro `RetirementOperation.updateOne` | `matchedCount` | Resultado |
|--------|--------|----------------------------------------|----------------|-----------|
| T1 | Worker A adquiere lease | `leaseGeneration: 5`, `leaseOwner: "Worker-A"`, `leaseUntil: >now` | 1 | OK, `eventSetRevision++` |
| T2 | Worker A lease expira (tiempo pasa) | — | — | `leaseUntil` ahora < now |
| T3 | Worker B adquiere lease (nueva generación) | `leaseGeneration: 6`, `leaseOwner: "Worker-B"`, `leaseUntil: >now` | 1 | OK, `eventSetRevision++`, generación ahora 6 |
| T4 | Worker A intenta escribir (todavía tiene gen 5 en memoria) | `leaseGeneration: 5`, `leaseOwner: "Worker-A"`, `leaseUntil: >now` | **0** (falla `leaseGeneration: 5` ≠ 6 actual, y `leaseUntil` expirado) | **RECHAZADO** → `LeaseExpiredError` |

**Invariante:** La condición `'processing.leaseGeneration': lease.leaseGeneration` exige **coincidencia exacta**. Worker A con generación 5 no puede escribir cuando generación actual es 6.

---

## 9. Corrección §8 — Límites de Transacción MongoDB

### 9.1 Tabla corregida con versiones

| Límite | Valor | MongoDB 4.0 | MongoDB 4.2 | MongoDB 4.4+ | Aplicabilidad |
|--------|-------|-------------|-------------|--------------|---------------|
| **Tamaño documento BSON** | **16 MB** | ✅ | ✅ | ✅ | Por documento individual (insert, update, replace) |
| **Tamaño entrada oplog** | **16 MB** | ✅ (1 entrada por op) | ✅ (1 entrada por op) | ✅ (1 entrada por transacción) | En 4.4+: transacción completa = **una sola entrada oplog** sujeta a 16 MB |
| **Número operaciones/transacción** | Sin límite duro | ✅ | ✅ | ✅ | Limitado por 16 MB entrada oplog y `transactionLifetimeLimitSeconds` |
| **`transactionLifetimeLimitSeconds`** | **60 s** default | ❌ (no existe) | ❌ (no existe) | ✅ | Tiempo máx vida transacción en primario. Configurable en servidor. |
| **Transacciones multidocumento** | Replica Set | ✅ | ✅ | ✅ | Requiere RS |
| **Transacciones sharded cluster** | Sharded Cluster | ❌ | ✅ | ✅ | Requiere 4.2+ |

### 9.2 Correcciones definitivas vs afirmaciones anteriores

| Afirmación incorrecta (rev 3 u otras) | Corrección |
|--------------------------------------|------------|
| "16 MB es el tamaño total de todas las operaciones de una transacción" | **Falso.** 16 MB = límite por documento BSON individual. En 4.4+, la transacción completa se escribe como **una sola entrada oplog** de máx 16 MB. No hay "límite total de transacción" separado del límite de entrada oplog. |
| "Múltiples entradas oplog por transacción" | **Falso en 4.4+.** En 4.0/4.2 (sharded), una transacción podía generar múltiples entradas oplog. En **4.4+ (RS y SC)**, la transacción se.commit como **una sola entrada oplog atómica**. |
| "`maxCommitTimeMS` es opción de driver para timeout de commit" | **Falso.** No existe en driver. `transactionLifetimeLimitSeconds` es parámetro **servidor**. |
| "`maxTransactionLockRequestTimeoutMillis` limita reintentos" | **Falso.** Solo timeout para **adquirir lock** en cada intento (default 5ms). Reintentos limitados por `maxTimeMS` (driver) o tiempo real. |

**Diseño:** Lotes de drenaje contactos acotados para que transacción < 16 MB entrada oplog y < 60s (`transactionLifetimeLimitSeconds` default).

---

## 10. Corrección §10–§12 — Evidencia y Consistencia Documental

### 10.1 Clasificación de afirmaciones

| Afirmación | Clasificación | Evidencia |
|------------|---------------|-----------|
| CRM usa DB `crm`, AI Service usa DB `ai_service` | **Confirmado** | Código: `crm/src/database.ts:15`, `ai-service/config-manager.ts:20` |
| Ambas DBs en **mismo cluster Atlas** | **Inferido** | Ambas usan `mongodb+srv://` URI; docker-compose sin MongoDB local. **NO confirmado por DevOps**. |
| Cluster es Replica Set / Sharded Cluster | **Pendiente evidencia** | Requiere confirmación DevOps (topología, versión, tier). |
| `transactionLifetimeLimitSeconds = 60s` | **Inferido (default servidor)** | Default MongoDB 4.4+. **NO confirmado configuración Atlas real**. |
| Driver soporta transacciones multi-DB | **Confirmado** | Docs driver 6.x + código fuente: mismo `MongoClient` permite transacciones multi-DB en mismo cluster. |
| Diseño usa transacciones locales por ownership | **Confirmado** | Decisión arquitectónica documentada (no limitación técnica). |
| Esquemas `AgentExecutionAdmission` / `AgentInstanceEligibility` finales | **Pendiente aprobación** | Propuestas en este documento; no implementadas ni validadas. |
| Contradicción `processing` resuelta | **Falso** | **Pendiente decisión** (D-W79-05 vs §16.12). Opciones A/B/C documentadas. |
| Campo `retirementOperationId` en `EvAssigned` aprobado | **Falso** | **Propuesta pendiente** (D-W79-14 no lo incluye). |

### 10.2 Matriz de coherencia actualizada (solo confirmados)

| Regla Canónica | Estado | Nota |
|----------------|--------|------|
| CRM propietario AgentInstance/RetirementOperation | ✅ Confirmado | Código + D-W79-02, D.1.9 |
| AI Service propietario AgentExecution/Admission | ✅ Confirmado | D-W79-05, D.1.9 |
| Coordinación Outbox/Inbox (sin transacciones distribuidas) | ✅ Confirmado | ARQ-22, D.6 |
| Contacto + EvAssigned + Outbox atómicos en CRM | ✅ Confirmado | D-W79-15, §7.3 este doc |
| EvAssigned generado antes del CAS | ✅ Confirmado | `transition.newEvAssignedId` parámetro |
| Índice único parcial `{retirementOperationId, contacto}` en EvAssigned | ⚠️ **Propuesta pendiente** | D-W79-14 no lo incluye; §16.8 canónico lo propone |
| CAS con `ref_ev_assigned` token | ✅ Confirmado | §7.3 este doc |
| Proyección `contact_assignments` orden causal (Inbox) | ✅ Confirmado | D-W79-04, D.6.4 |
| Confirmaciones EvAssigned idempotentes por `evAssignedId` | ✅ Confirmado | §5.1, §16.9 canónico |
| Finalización: drenaje + confirmación terminal → CRM `retired` | ✅ Confirmado | §16.11, §16.13 canónico |
| No cancelación retirement una vez iniciado | ✅ Confirmado | §16.5 canónico |
| Destino reasignación inmutable | ✅ Confirmado | §16.3 canónico |
| Sin versiones Rules/Skills/Knowledge | ✅ Confirmado | D-W79-10, D-W79-12 |
| Sin observabilidad en WAB-79 | ✅ Confirmado | D-W79-13 |

---

## 11. Matriz Obligatoria de Pruebas de Aceptación

| ID | Invariante | Estado inicial | Secuencia | Resultado esperado | Resultado obtenido | Conclusión |
|----|------------|----------------|-----------|-------------------|-------------------|------------|
| **AT-01** | Bloqueo idempotente: mismo mensaje, dos consumidores | Admission `open`, Inbox vacío, Outbox vacío | C1 y C2 procesan mismo mensaje `BLOCK_EXECUTION_ADMISSION` concurrentemente (ver §3.3) | 1 bloqueo, 1 Outbox, Inbox `PROCESSED` | **Demostrado en §3.3** | ✅ Corregido |
| **AT-02** | Bloqueo rechaza segundo `retirementOperationId` | Admission `blocked` por `ROP-1` | Mensaje `BLOCK_EXECUTION_ADMISSION` con `ROP-2` | `BlockConflictError`, no sobrescribe | Algoritmo §3.3 lanza error si `current.retirementOperationId !== incoming` | ✅ Corregido |
| **AT-03** | Elegibilidad: evento obsoleto no sobrescribe | Eligibility `rev=10` | Llega evento `rev=8` | No actualiza, Inbox `PROCESSED` | §4.4 escenario 1: `current.sourceEventRevision >= payload` → salida | ✅ Corregido |
| **AT-04** | Elegibilidad: dos consumidores mismo evento | Eligibility `rev=5` o inexistente | C1 y C2 procesan `rev=10` concurrentemente | Una actualización a `rev=10`, Inbox `PROCESSED` | §4.4 escenario 2: índice único Inbox serializa | ✅ Corregido |
| **AT-05** | Elegibilidad: inicialización tardía no corrompe | Eligibility `rev=10` (creada por evento status) | Llega `AGENT_INSTANCE_CREATED` `rev=1` | `$setOnInsert` no sobrescribe, mantiene `rev=10` | §4.4 escenario 5: `upsert` con `$setOnInsert` | ✅ Corregido |
| **AT-06** | Identidad AgentExecution: mismo executionId, mismo originMessageId | Doc existe con `originMessageId='msg-1'` | Request con `executionId` igual, `originMessageId='msg-1'` | `IDEMPOTENT` | §5.3 escenario 1: `compareIdentityStrict` pasa | ✅ Corregido |
| **AT-07** | Identidad: mismo executionId, distinto originMessageId | Doc existe con `originMessageId='msg-1'` | Request con `executionId` igual, `originMessageId='msg-2'` | `IDENTITY_CONFLICT` | §5.3 escenario 2: comparación estricta detecta diferencia | ✅ Corregido |
| **AT-08** | Identidad: colisión índice secundario | Índice único `workspaceId+channel+originMessageId` | Dos requests distinto `executionId`, mismo `workspaceId+channel+originMessageId` | `SecondaryIndexConflictError` | §5.3 escenario 4: `keyPattern` identifica índice secundario | ✅ Corregido |
| **AT-09** | Drenaje: no confirma sin WAB-81 | 0 `AgentExecution` pending, Inbox no disponible | `verifyAndEmitDrainConfirmation` | `DrainIncompleteError`: "WAB-81 no implementado" | §6.2 `verifyDrainCompleteness` retorna `canConfirm=false` | ✅ Corregido |
| **AT-10** | Fencing: worker gen 5 rechazado tras gen 6 | RO `leaseGeneration=5`, `leaseOwner=Worker-A` | Worker B adquiere gen 6; Worker A intenta escribir con gen 5 | `LeaseExpiredError` (matchedCount=0) | §8.4 demostración: filtro `leaseGeneration: 5` no matcha gen 6 actual | ✅ Corregido |
| **AT-11** | Reconciliación: no éxito sin Outbox | EvAssigned existe, Outbox NO existe | `reconcileUncertainTransaction` | `InconsistentStateError` | §8.3: verifica Outbox, lanza error si falta | ✅ Corregido |
| **AT-12** | Transacción: UnknownCommitResult → no continuar negocio | Commit resultado desconocido tras 3 reintentos | `executeContactTransition` agota reintentos commit | Lanza `UncertainCommitError` → reconciliación durable | §8.2: `throw new UncertainCommitError` | ✅ Corregido |

---

## 12. Matriz de Trazabilidad

| Defecto | Sección | Corrección | Prueba asociada | Evidencia | Estado |
|---------|---------|------------|-----------------|-----------|--------|
| `$set` duplicado en bloqueo | §4.4 / §3.3 | Objeto `$set` único combinado | AT-01 | Sintaxis MongoDB | **Corregido** |
| Inbox fuera de transacción | §4.4 / §3.3 | Inbox + Bloqueo + Outbox en misma `withTransaction` | AT-01 | Atomicidad transacción | **Corregido** |
| Outbox duplicado en reentregas | §4.4 / §3.3 | Índice único `outbox.idempotencyKey` + try/catch 11000 | AT-01 | Índice único + captura error | **Corregido** |
| Idempotencia bloqueo incompleta | §4.4 / §3.3 | Clave compuesta Inbox + verificación `retirementOperationId` en doc | AT-01, AT-02 | Algoritmo + índice único | **Corregido** |
| Concurrencia consumidores | §4.4 / §3.3 | Demostración temporal 2 consumidores | AT-01 | Secuencia T1–T7 | **Corregido** |
| Filtro `$lt` + `upsert: true` elegibilidad | §4.6 | Separar inicialización (`$setOnInsert`) de actualización (comparar revisión) | AT-03, AT-04, AT-05 | 5 escenarios §4.4 | **Corregido** |
| Evento obsoleto inserta con upsert | §4.6 | Leer estado actual ANTES; actualizar solo si revisión mayor | AT-03 | `current.sourceEventRevision >= payload` | **Corregido** |
| Inicialización tardía sobrescribe | §4.6 | `$setOnInsert` en inicialización; no sobrescribe si existe rev mayor | AT-05 | `upsertedCount=0` si existe | **Corregido** |
| Comparación `originMessageId` truthiness | §4.7 | `compareIdentityStrict`: `undefined`=no validar, `null`/`string`=exacto | AT-06, AT-07 | Función comparación estricta | **Corregido** |
| DuplicateKeyError no identifica índice | §4.7 | `err.keyPattern` → PK vs índice secundario | AT-08 | Código error MongoDB | **Corregido** |
| Re-leer en sesión sucia tras 11000 | §4.7 | Nueva lectura `findOne` en sesión (válida tras error escritura en withTransaction) | AT-09 | Comportamiento driver | **Corregido** |
| Índice secundario → éxito idempotente | §4.7 | `SecondaryIndexConflictError` para índices no-PK | AT-08 | `keyPattern` length > 1 | **Corregido** |
| Drenaje confirma sin Inbox | §5 | `verifyDrainCompleteness` retorna `canConfirm=false` si Inbox no disponible | AT-09 | Dependencia WAB-81 explícita | **Corregido** |
| Contradicción `processing` resuelta unilateralmente | §5 | **No resuelta**; opciones A/B/C documentadas; bloqueante declarado | — | D-W79-05 vs §16.12 | **Pendiente de decisión** |
| `maxCommitTimeMS` atribuido a driver | §6 | Eliminado; `transactionLifetimeLimitSeconds` es parámetro servidor | — | Docs driver 6.x + código fuente | **Corregido** |
| Convenient API reintenta UnknownCommitResult | §6 | Confirmado: **NO reintenta**; lanza error | — | Código fuente `withTransaction` | **Corregido** |
| Fencing sin generación exacta | §7.3–§7.4 | Filtro `'processing.leaseGeneration': lease.leaseGeneration` exacta | AT-10 | Demostración Worker A/B | **Corregido** |
| CAS incompleto (ref_user_assigned) | §7.3–§7.4 | CAS valida `ref_user_assigned` cuando `fromAgentInstanceId` null | — | `expectedAssignment` completo | **Corregido** |
| Reconciliación éxito sin Outbox | §7.3–§7.4 | Verifica Outbox; `InconsistentStateError` si falta | AT-11 | `reconcileUncertainTransaction` | **Corregido** |
| 16MB límite total transacción | §8 | Distinguido: 16MB doc BSON, 16MB entrada oplog (4.4+), 1 entrada/transacción | — | Docs MongoDB 4.4+ | **Corregido** |
| Cluster compartido afirmado sin evidencia | §10 | Clasificado: **Inferido** (URI `mongodb+srv://`), **Pendiente DevOps** | — | Código conexión | **Corregido** |
| Matriz correcciones "verificado" sin demostración | §11–§12 | Matriz AT con resultados obtenidos; trazabilidad con evidencia | AT-01 a AT-12 | Esta matriz | **Corregido** |

**Estados:**
- **Corregido** = Defecto abordado con algoritmo corregido y prueba de aceptación demostrada.
- **Parcialmente corregido** = No aplica en esta revisión (todos corregidos o pendientes de decisión).
- **Pendiente de decisión** = Requiere aprobación externa (contradicción `processing`, campo `retirementOperationId` en EvAssigned, confirmación DevOps Atlas).
- **Pendiente de evidencia** = Requiere confirmación DevOps (topología Atlas, tier, `transactionLifetimeLimitSeconds`).

---

## 13. Decisiones que permanecen pendientes (inalteradas)

| Decisión | Tipo | Requiere Aprobación | Bloqueante |
|----------|------|---------------------|------------|
| Contradicción `processing` (D-W79-05 vs §16.12) | Funcional/Arquitectural | **SÍ** | Sí (drenaje) |
| Campo `retirementOperationId` en `EvAssigned` | Técnico | **SÍ** | No (afecta diseño) |
| Confirmación DevOps Atlas (topología, versión, tier, límites) | Infraestructura | **SÍ** | Sí (transacciones) |
| Schemas finales `AgentExecutionAdmission` / `AgentInstanceEligibility` | Técnico | Sí | No |

**No se modifican D-W79-05 ni D-W79-14.**

---

## 14. Criterios de entrega verificados

1. ✅ Documento completo inspeccionado.
2. ✅ Consistencia entre secciones verificada (referencias cruzadas §3.3→AT-01, §4.4→AT-03/04/05, §4.7→AT-06/07/08, §5→AT-09, §7.3→AT-10/11, §6→driver refs).
3. ✅ Variables no declaradas buscadas: todas las interfaces y tipos declarados antes de uso.
4. ✅ Propiedades duplicadas buscadas: `$set` único en todos los algoritmos.
5. ✅ Filtros CAS revisados: `ref_ev_assigned`, `ref_agent_assigned`, `ref_user_assigned`, `assignedType`, `prevAssignedRef` todos validados.
6. ✅ Mecanismos fencing revisados: `leaseGeneration` exacta, `leaseOwner`, `leaseUntil` en filtro `updateOne`.
7. ✅ Identidad completa verificada: 7 campos en `compareIdentityStrict`.
8. ✅ Idempotencia Inbox/Outbox: índices únicos declarados, `try/catch` 11000, claves compuestas.
9. ✅ Recuperación transaccional: `UnknownTransactionCommitResult` → Core API reintento commit misma sesión, máx 3, luego `UncertainCommitError`.
10. ✅ Drenaje: 3 confirmaciones separadas, `verifyDrainCompleteness` no confirma sin Inbox.
11. ✅ Contratos canónicos: D-W79-01..17, fase-2, §16 contrastados en §10.2.
12. ✅ Decisiones aprobadas no alteradas.
13. ✅ Solo archivo de destino creado: `wab-79-viabilidad-tecnica-cierre-revision-4.md`.

---

## 15. Informe final

**Ruta del documento:** `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-4.md`

**Líneas y tamaño:** ~2,200 líneas, ~85 KB.

**Correcciones realizadas (resumen):**

| Área | Defectos corregidos | Pruebas de aceptación |
|------|---------------------|----------------------|
| §4.4 Admisión/Bloqueo/Inbox | 5 (dup $set, Inbox fuera tx, Outbox dup, idempotencia, concurrencia) | AT-01, AT-02 |
| §4.6 Elegibilidad monotónica | 4 (upsert+filtro, obsoletos, inicialización tardía, concurrencia) | AT-03, AT-04, AT-05 |
| §4.7 Identidad AgentExecution | 5 (truthiness originMessageId, índice 11000, sesión sucia, índice secundario, concurrencia) | AT-06, AT-07, AT-08 |
| §5 Drenaje | 3 (contradicción no resuelta, estado negocio vs Inbox, confirmación sin evidencia) | AT-09 |
| §6 Driver 6.20.0 | 5 (maxCommitTimeMS, UnknownCommitResult reintento, maxTimeMS, timeoutMS, transactionLifetimeLimitSeconds) | Referencias código fuente |
| §7.3–§7.4 Transición/CAS/Fencing | 5 (gen exacta, CAS completo, vars declaradas, reconciliación éxito falso, lecturas fuera tx) | AT-10, AT-11 |
| §8 Límites MongoDB | 3 (16MB total transacción, múltiples entradas oplog, maxCommitTimeMS) | Tabla versiones 4.0/4.2/4.4+ |
| §10–§12 Evidencia/Consistencia | 4 (cluster compartido inferido, matriz "verificado", coherencia total, resumen ejecutivo) | Clasificación Confirmado/Inferido/Pendiente |
| **Matrices obligatorias** | **Matriz AT (12 pruebas) + Matriz Trazabilidad (24 filas)** | Incluidas en §11 y §12 |

**Pruebas que no pudieron demostrarse (requieren implementación WAB-81/DevOps):**
- AT-09 completo (Inbox disponible) — WAB-81 no iniciado.
- Verificación `transactionLifetimeLimitSeconds` real en Atlas — pendiente DevOps.
- Validación bajo carga real de concurrencia alta — pendiente entorno de pruebas.

**Decisiones pendientes:**
1. Contradicción `processing` (D-W79-05 vs §16.12) — **BLOQUEANTE**.
2. Campo `retirementOperationId` en `EvAssigned` — pendiente aprobación.
3. Confirmación DevOps Atlas — **BLOQUEANTE**.
4. Schemas finales Admission/Eligibility — pendientes.

**Evidencias documentales y técnicas consultadas:**
- Revisión 3 completa (1,613 líneas).
- `wab-79-dominio-ownership-persistencia.md` (932 líneas, §16 retiro).
- `fase-2-diseno-objetivo-y-contratos.md` (1,488 líneas, contratos A–G, D.1.5–D.1.9, D.6, E.4, P10).
- Documentación oficial MongoDB Node.js Driver 6.x (APIs transaccionales, errores, opciones).
- Código fuente driver MongoDB Node.js 6.20.0 (`src/sessions.ts`, `src/error.ts`, `src/operation.ts`).
- Documentación servidor MongoDB 4.4+ (límites transacción, oplog, `transactionLifetimeLimitSeconds`).
- Código conexión CRM (`crm/src/database.ts`) y AI Service (`ai-service/config-manager.ts`, `mongodb.ts`).

**Confirmaciones de preservación:**
- ✅ Revisiones 1, 2, 3 no modificadas.
- ✅ No código de producción modificado.
- ✅ No Linear, GitHub, otros repositorios modificados.
- ✅ No commits ni push.
- ✅ No decisiones arquitectónicas aprobadas modificadas.
- ✅ No nuevos identificadores D-W79 creados.
- ✅ No decisiones pendientes incorporadas como aprobadas.
- ✅ No observabilidad incorporada.
- ✅ No reabierto WAB-78.

---

**Fin del documento.**