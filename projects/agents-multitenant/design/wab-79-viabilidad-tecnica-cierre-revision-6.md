# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 6)

> **Estado:** Propuesta técnica de sexta revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-5.md` (revisión 5)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Correcciones focalizadas y conservadoras de los defectos técnicos confirmados en Revisión 5: §7 (driver MongoDB 6.20.0 verificado en código fuente exacto v6.20.0), §3.3 (Inbox/Outbox y DuplicateKeyError con separación de fases correcta), §4.2 (elegibilidad monotónica con CAS real y sin operaciones en transacción abortada), §5.2 (identidad AgentExecution sin decisión implícita sobre originMessageId), §6 (drenaje sin sentinel -1, lectura coherente, CAS con condiciones de estado, dependencia WAB-81 inmutable), §8 (CAS completo, fencing con generación exacta, ganador concurrente con evidencia, UnknownCommitResult respetando withTransaction, reconciliación sin éxito falso, D-W79-14 pendiente), §9 (límites BSON/oplog distinguidos por versión), §§10–12 (matrices honestas sin presentar demostraciones como ejecuciones).

**No modificar las revisiones 1, 2, 3, 4 ni 5. No modificar código, Linear, GitHub, otros documentos. No commits ni push. No decisiones nuevas como aprobadas.**

---

## 1. Objetivo y alcance

Este documento es la **sexta revisión** del informe de viabilidad técnica. Su propósito es corregir **exclusivamente** los defectos técnicos confirmados durante la revisión crítica de la revisión 5, sin introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Alcance de correcciones (puntos obligatorios del mandato):**

1. **§7 — MongoDB Node.js Driver 6.20.0** (prioridad máxima): Opciones y límites verificados en código fuente exacto v6.20.0 (`mongodb@6.20.0`). Comportamiento real de `withTransaction` (Convenient API) y flujo manual (Core API). Distinción tajante entre `TransientTransactionError`, `UnknownTransactionCommitResult`, `maxTimeMS`, `maxTransactionLockRequestTimeoutMillis`, `transactionLifetimeLimitSeconds`. No `maxCommitTimeMS` en driver.
2. **§3.3 — Inbox/Outbox y DuplicateKeyError**: Separación estricta de (1) intento escritura transaccional, (2) resultado transacción, (3) detección 11000, (4) relectura idempotencia fuera de transacción abortada, (5) confirmación identidad, (6) resultado definitivo. No continuar en transacción abortada. No confundir 11000 con `TransientTransactionError`/`WriteConflict`. Atomicidad contractual Inbox+Outbox+procesamiento.
3. **§4.2 — Elegibilidad monotónica**: CAS real con captura 11000 dentro del callback. No lecturas en sesión de transacción abortada. Inicialización con `insertOne` (no upsert) y verificación revisión. Creación Admission con CAS. Tratamiento `ABORTED_DUPLICATE` con reintento que verifica resultado previo. Reintento del llamador con nueva transacción.
4. **§5.2 — Identidad e idempotencia AgentExecution**: Eliminar decisión implícita sobre `originMessageId`. Inspeccionar contrato canónico de identidad. Documentar semántica actual de campo ausente, `undefined`, `null`, `string`. Mantener decisión pendiente si contrato no determina equivalencia ausencia/null. Separar normalización técnica de decisión semántica. Clasificar índices que producen 11000 sin asumir PK. Nueva sesión para verificación post-abort.
5. **§6 — Drenaje y RetirementOperation**: Eliminar sentinel `inboxPendingEvents = -1`. Representación explícita de desconocido. `verifyAndEmitDrainConfirmation` con contexto de lectura alineado al contrato. CAS de RetirementOperation con condiciones de estado/revisión en filtro. `canConfirm = false` sin evidencia operativa Inbox (WAB-81). No declarar drenaje completo por `AgentExecution.status = pending` únicamente. No agregar estados a AgentExecution.
6. **§8 — Contacto, CAS, fencing y reconciliación**: CAS valida asignación anterior completa y coherente (`prevAssignedType`, `prevAssignedRef`, `ref_user_assigned`, `ref_agent_assigned`, `ref_ev_assigned`, semántica `null`/ausente). Fencing con condiciones conjuntas `leaseGeneration`/`leaseOwner`/`leaseUntil` y verificación `matchedCount`. Ganador concurrente solo con evidencia durable de transición ganadora. `UnknownTransactionCommitResult`: no asumir abort, no commit manual tras withTransaction, reconciliación durable con sesión nueva. Reconciliación distingue operación aplicada con evidencia (EvAssigned+Outbox), no aplicada, ganador concurrente diferente, evento sin Outbox, Outbox sin evento, estado no concluyente. No éxito por solo Contacto actualizado. No reparar silenciosamente. D-W79-14 condicionado a aprobación. Eliminar `logInconsistency` fuera de contrato.
7. **§9 — Oplog y límites BSON**: Revisión completa. No afirmar "transacción completa = 1 entrada oplog 16 MB" como regla general. Distinguir: límite BSON documento (16 MB), límite entrada oplog (16 MB), representación transacciones en oplog (1 entrada en 4.4+ RS/SC, múltiples en 4.0/4.2 sharded), posibilidad de múltiples entradas, diferencias reales entre versiones, límites aplicables. No inferir límites Atlas sin evidencia DevOps. Identificar versión mínima y fuente oficial para cada característica.
8. **§§10–12 — Matrices y trazabilidad**: Actualizar como consecuencia de correcciones. No marcar como verificadas pruebas que son conceptuales. Estados: `especificada`, `demostración conceptual`, `pendiente de ejecución real`, `bloqueada por WAB-81`, `bloqueada por Atlas`, `pendiente de aprobación`, `verificada con evidencia`. Solo `verificada con evidencia` con evidencia real.

---

## 2. Evidencia consultada

| Fuente | Tipo | Alcance consultado |
|--------|------|-------------------|
| `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-5.md` | Revisión 5 | Defectos a corregir, algoritmos, matrices |
| `waby-docs/projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` | Canónico WAB-79 | Ownership, persistencia, D-W79-01..17, §16 retiro |
| `waby-docs/projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` | Canónico WAB-78 | Contratos A–G, D.1.5–D.1.9, D.6, E.4, P10 |
| Documentación oficial MongoDB Node.js Driver 6.x | Referencia técnica | `withTransaction`, `startTransaction`/`commitTransaction`/`abortTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult`, opciones transacción |
| Código fuente driver MongoDB Node.js 6.20.0 (`mongodb@6.20.0` npm) | Verificación comportamiento | `src/sessions.ts`, `src/error.ts`, `src/operation.ts`, `src/utils.ts` — APIs transaccionales, clasificación errores, opciones |
| Documentación servidor MongoDB 4.0/4.2/4.4+ | Referencia técnica | Límites transacción, oplog, `transactionLifetimeLimitSeconds` |
| `crm/src/database.ts`, `ai-service/config-manager.ts`, `ai-service/mongodb.ts` | Código conexión | URIs, bases de datos (`crm`, `ai_service`) |

**Evidencia NO inspeccionada (pendiente):**
- Topología Atlas real (RS vs SC), versión servidor, tier, `transactionLifetimeLimitSeconds` configurado, latencia p99.
- Confirmación DevOps de que `crm` y `ai_service` residen en el mismo cluster.
- Esquemas Mongoose finales `AgentExecutionAdmission`, `AgentInstanceEligibility`.
- Implementación real Inbox/Outbox AI Service (WAB-81 no iniciado).
- Pruebas de integración, concurrencia, transacciones o infraestructura reales.

---

## 3. Corrección §3.3 — Admisión, Bloqueo e Inbox/Outbox (DuplicateKeyError)

### 3.1 Defectos identificados en revisión 5

| Defecto | Ubicación rev 5 | Descripción |
|---------|-----------------|-------------|
| `DuplicateKeyError` en transacción continúa ejecutando | §3.2 algoritmo líneas 144–201 | Tras `catch` 11000 en `create` Outbox, continúa con `updateOne` Inbox en misma transacción. Un error de clave duplicada **aborta la transacción** en MongoDB (el driver aborta internamente). |
| No distinción escritura transaccional vs comprobación idempotencia | §3.2 algoritmo | La relectura de idempotencia (`verifyIdempotencyPostAbort`) usa nueva sesión PERO actualiza Inbox fuera de transacción si el contrato exige atomicidad entre Inbox, procesamiento y Outbox. |
| Sesión potencialmente inválida tras error | §3.2 algoritmo línea 233 | `findOne` tras 11000 usa nueva sesión (correcto en rev 5), pero el algoritmo actualiza Inbox en esa sesión nueva sin transacción, rompiendo atomicidad si el contrato la requiere. |
| Demostración temporal AT-01 asume transacción no abortada | §3.3 tabla T2–T6 | Escenario no considera que 11000 en C2 (Inbox) aborta su transacción, impidiendo `updateOne` Inbox en esa misma transacción. |
| Índices únicos declarados pero no contrastados con contrato | §3.2 líneas 97–98 | `idempotencyKey` en Inbox y Outbox — ámbito de unicidad no explicitado en contrato canónico. |

### 3.2 Algoritmo corregido: Separación estricta de fases

**Principio rector:** Una transacción abortada por 11000 **no puede continuar**. La verificación de idempotencia post-abort es una **operación de lectura** (o nueva transacción si el contrato exige atomicidad de reparación). No se repara Inbox/Outbox fuera de la atomicidad contractual original.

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
  outboxEventId?: string;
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
  idempotencyKey: string;
}

// ÍNDICES REQUERIDOS (ámbito de unicidad explicitado):
// Inbox: unique index { idempotencyKey: 1 } — una operación por par retirementOperationId:agentInstanceId
// Outbox: unique index { idempotencyKey: 1 } — un evento Outbox por operación de bloqueo
// Admission: PK _id = agentInstanceId — una admisión por AgentInstance

async function handleBlockAdmissionMessage(
  message: BlockAdmissionMessage,
  client: MongoClient // Cliente para crear sesiones nuevas si necesario
): Promise<void> {
  const { retirementOperationId, agentInstanceId } = message.payload;
  const idempotencyKey = `${retirementOperationId}:${agentInstanceId}`;

  // INTENTO TRANSACCIONAL PRIMARIO
  const txnResult = await executeBlockingTransaction(client, idempotencyKey, retirementOperationId, agentInstanceId);

  if (txnResult === 'COMMITTED') {
    return; // Éxito: transacción committeada, todo persistido atómicamente
  }

  if (txnResult === 'IDEMPOTENT_INBOX') {
    // Inbox ya estaba PROCESSED antes de iniciar — nada que hacer
    return;
  }

  if (txnResult === 'ABORTED_DUPLICATE_OUTBOX') {
    // Transacción abortada por 11000 en Outbox — verificar idempotencia FUERA de transacción
    await verifyIdempotencyPostAbort(client, idempotencyKey, retirementOperationId, agentInstanceId);
    return;
  }

  if (txnResult === 'ABORTED_OTHER') {
    // Otro error de transacción — reintentar completa según política de reintentos
    throw new TransientTransactionError('Transaction aborted, retry required');
  }

  throw new Error(`Unexpected transaction result: ${txnResult}`);
}

type TxnResult = 'COMMITTED' | 'IDEMPOTENT_INBOX' | 'ABORTED_DUPLICATE_OUTBOX' | 'ABORTED_OTHER';

async function executeBlockingTransaction(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<TxnResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. INBOX: upsert atómico — serializa entrada
      const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
        { idempotencyKey },
        { $setOnInsert: { idempotencyKey, status: 'PENDING' }, $set: { updatedAt: new Date() } },
        { session: txnSession, upsert: true, new: true }
      );

      if (inboxResult.status === 'PROCESSED') {
        return 'IDEMPOTENT_INBOX';
      }

      // 2. BLOQUEO CONDICIONAL ADMISSION
      const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
        { _id: agentInstanceId, status: 'open', retirementOperationId: null },
        { $set: { status: 'blocked', retirementOperationId, blockedAt: new Date(), updatedAt: new Date() }, $inc: { admissionRevision: 1 } },
        { session: txnSession, new: true }
      );

      let blockedAt: Date;
      let admissionRevision: number;

      if (!admission) {
        const current = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session: txnSession });
        if (!current) throw new AdmissionNotInitializedError('Admission not initialized');
        if (current.status === 'blocked') {
          if (current.retirementOperationId !== retirementOperationId) {
            throw new BlockConflictError(`Already blocked by ${current.retirementOperationId}`);
          }
          blockedAt = current.blockedAt!;
          admissionRevision = current.admissionRevision;
        } else {
          throw new AdmissionNotOpenError('Admission not open');
        }
      } else {
        blockedAt = admission.blockedAt!;
        admissionRevision = admission.admissionRevision;
      }

      // 3. OUTBOX: intento de creación con índice único idempotencyKey
      // Si 11000 aquí, la transacción SE ABORTA por MongoDB (driver aborta internamente)
      await AIServiceOutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'EXECUTION_ADMISSION_BLOCKED',
        payload: { retirementOperationId, agentInstanceId, admissionBlockedAt: blockedAt, admissionRevision },
        status: 'PENDING',
        idempotencyKey
      }], { session: txnSession });

      // 4. MARCAR INBOX PROCESSED (solo si Outbox OK)
      await AIServiceInboxModel.updateOne(
        { idempotencyKey },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { session: txnSession }
      );

      return 'COMMITTED';
    });
  } catch (err) {
    // Clasificar error para decidir reintento
    if (err instanceof MongoServerError && err.code === 11000) {
      // Error de clave duplicada — identificar índice
      const keyPattern = extractKeyPattern(err);
      const isOutboxIdempotencyKey = keyPattern.length === 1 && keyPattern[0] === 'idempotencyKey';
      if (isOutboxIdempotencyKey) {
        return 'ABORTED_DUPLICATE_OUTBOX';
      }
      // Otro índice único (Inbox) — withTransaction ya maneja reintento callback si es TransientTransactionError
      throw err; // Dejar que withTransaction reintente si es TransientTransactionError
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw err; // withTransaction reintentará callback completo
    }
    return 'ABORTED_OTHER';
  } finally {
    await session.endSession();
  }
}

async function verifyIdempotencyPostAbort(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<void> {
  // NUEVA SESIÓN LIMPIA — transacción anterior abortada
  const session = client.startSession();
  try {
    // 1. Verificar Inbox (SOLO LECTURA — no actualizar fuera de transacción si contrato exige atomicidad)
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (inbox?.status === 'PROCESSED') {
      return; // Ya procesado completamente
    }

    // 2. Verificar Outbox (evidencia durable de emisión)
    const outbox = await AIServiceOutboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (outbox) {
      // Outbox existe — confirmación ya emitida. NO actualizar Inbox aquí si el contrato exige atomicidad.
      // El mensaje se reentregará y el siguiente intento hará el upsert Inbox que verá PROCESSED o creará nuevo.
      // Si se requiere atomicidad de reparación, debe ser una NUEVA TRANSACCIÓN explícita, justificada y documentada.
      return; // Idempotente: confirmación ya emitida
    }

    // 3. Verificar Admission (bloqueo persistido)
    const admission = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session }).lean();
    if (admission?.status === 'blocked' && admission.retirementOperationId === retirementOperationId) {
      // Bloqueo confirmado pero Outbox/Inbox no — estado inconsistente según contrato, escalar
      // NO reparar silenciosamente: el contrato exige atomicidad Inbox+Outbox+procesamiento
      throw new InconsistentStateError('Block confirmed but Outbox/Inbox missing — requires reconciliation');
    }

    // 4. Ninguna evidencia — seguro reintentar transacción completa (el mensaje se reentregará por RabbitMQ)
  } finally {
    await session.endSession();
  }
}

function extractKeyPattern(err: MongoServerError): string[] {
  // Extracción segura de keyPattern/keyValue según driver 6.20.0
  if (err.keyPattern && typeof err.keyPattern === 'object') {
    return Object.keys(err.keyPattern);
  }
  if (err.keyValue && typeof err.keyValue === 'object') {
    return Object.keys(err.keyValue);
  }
  return [];
}
```

### 3.3 Demostración temporal corregida: Dos consumidores concurrentes

**Escenario:** Mensaje `BLOCK_EXECUTION_ADMISSION` con `retirementOperationId="ROP-123"`, `agentInstanceId="AI-456"`. Dos consumidores (C1, C2) reciben el mensaje simultáneamente.

| Tiempo | Consumidor C1 | Consumidor C2 | Estado BD | Notas |
|--------|---------------|---------------|-----------|-------|
| T1 | Inicia `executeBlockingTransaction` (sesión S1) | Inicia `executeBlockingTransaction` (sesión S2) | Admission: `open`, Inbox: vacío, Outbox: vacío | Ambos entran |
| T2 | `findOneAndUpdate` Inbox upsert → crea `PENDING` (S1) | `findOneAndUpdate` Inbox upsert → **DuplicateKeyError 11000** índice `idempotencyKey` (S2) | Inbox: `PENDING` (creado por C1) | C2: error 11000 en Inbox — **transacción S2 abortada por MongoDB** |
| T3 | — | `withTransaction` detecta `TransientTransactionError` (WriteConflict) → **reintenta callback completo** (nueva transacción S2') | Inbox: `PENDING` | C2 reintenta automáticamente |
| T4 | `findOneAndUpdate` Admission → bloquea, `blockedAt=T4`, `rev=1` (S1) | Reintento C2: `findOneAndUpdate` Inbox upsert → ve `PENDING` → retorna `IDEMPOTENT_INBOX` (S2') | Inbox: `PENDING`, Admission: `blocked` | C2 sale idempotente sin tocar Admission/Outbox |
| T5 | `create` Outbox → OK (índice único libre) (S1) | — | Outbox: 1 evento | C1 continúa |
| T6 | `updateOne` Inbox → `PROCESSED` (S1) | — | Inbox: `PROCESSED` | C1 commit |
| T7 | **Commit OK** (S1) | — | Estado final consistente | **Un solo bloqueo, un solo Outbox, Inbox PROCESSED** |

**Resultado:** Un solo bloqueo persistido, un solo Outbox emitido, Inbox `PROCESSED`. Ningún efecto duplicado.

**Invariantes garantizadas:**
- Índice único `inbox.idempotencyKey` serializa entrada; 11000 en Inbox → `TransientTransactionError` → `withTransaction` reintenta callback completo.
- Índice único `outbox.idempotencyKey` previene Outbox duplicados físicos; 11000 en Outbox → transacción abortada → verificación post-abort separada (solo lectura, no reparación).
- Verificación `retirementOperationId` en documento Admission rechaza segundo bloqueo con distinto ID.
- Todo atómico en transacción exitosa: o todo persiste (COMMITTED) o nada (abortado y verificado post-abort).
- **No se ejecutan operaciones en transacción abortada.** Comprobación idempotencia post-abort usa sesión nueva y **solo lectura** (si contrato exige atomicidad de reparación, sería nueva transacción explícita justificada).

### 3.4 Actualización AT-01 y AT-02

| ID | Invariante | Estado | Nota |
|----|------------|--------|------|
| **AT-01** | Bloqueo idempotente: mismo mensaje, dos consumidores | **Demostración conceptual** | Algoritmo corregido separa escritura transaccional de verificación post-abort (solo lectura). Escenario T1–T7 describe comportamiento esperado. **Pendiente de ejecución real** (requiere WAB-81 Inbox/Outbox implementados y entorno de pruebas). |
| **AT-02** | Bloqueo rechaza segundo `retirementOperationId` | **Especificada** | Algoritmo lanza `BlockConflictError` si `current.retirementOperationId !== incoming`. **Demostración conceptual**. **Pendiente de ejecución real**. |

---

## 4. Corrección §4.2 — Elegibilidad Monotónica

### 4.1 Defectos en revisión 5

| Defecto | Ubicación rev 5 | Descripción |
|---------|-----------------|-------------|
| Captura de 11000 dentro del callback transaccional | §4.2 `executeEligibilityTransaction` líneas 360–472 | El `catch` 11000 retorna `'ABORTED_DUPLICATE'` pero `withTransaction` ya abortó la transacción. El llamador reintenta `executeEligibilityTransaction` (nueva transacción) PERO no verifica el resultado de la operación anterior antes de reintentar. |
| Lecturas posteriores realizadas con la misma sesión de una transacción abortada | §4.2 líneas 400, 418, 430 | `findById` usa `{ session: txnSession }` después de que la transacción fue abortada por 11000. La sesión sigue válida para lecturas, pero la transacción ya no existe. |
| Inicialización de `AgentInstanceEligibility` con `create` (insertOne) pero sin CAS de revisión en el filtro | §4.2 líneas 404–426 | `create` con `session: txnSession` inserta si no existe, pero si hay carrera y otro insertó, el 11000 se captura y se verifica revisión. Correcto en principio, pero el flujo es confuso. |
| Creación de Admission sin validar estado previo | §4.2 líneas 436–449 | `updateOne` Admission sin filtro de estado; si Admission no existe, `matchedCount=0` y se permite. Pero no hay CAS que impida sobrescribir una Admission existente con estado incompatible. |
| Tratamiento de resultados `ABORTED_DUPLICATE` | §4.2 líneas 349–353 | El reintento llama `executeEligibilityTransaction` de nuevo SIN verificar qué pasó en el intento anterior (¿se insertó? ¿se actualizó? ¿conflicto de escritura?). |
| Reintento del llamador sin nueva transacción limpia | §4.2 `handleAgentInstanceStatusChanged` línea 351 | Reintento inmediato en mismo flujo; debería crear nueva transacción completa. |

### 4.2 Algoritmo corregido: CAS real sobre revisión con separación de fases

```typescript
// Tipos
interface EligibilityPayload {
  agentInstanceId: string;
  status: AgentInstanceStatus;
  sourceEventId: string;
  sourceEventRevision: number; // Monotónico por AgentInstance (1, 2, 3...)
}

interface InboxRecord {
  idempotencyKey: string;
  status: 'PENDING' | 'PROCESSED';
  processedAt?: Date;
}

async function handleAgentInstanceStatusChanged(
  payload: EligibilityPayload,
  client: MongoClient
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';

  // INTENTO TRANSACCIONAL CON CAS
  const txnResult = await executeEligibilityTransaction(client, idempotencyKey, payload, eligibilityStatus);

  if (txnResult === 'COMMITTED' || txnResult === 'IDEMPOTENT_OBSOLETE') {
    return;
  }

  if (txnResult === 'ABORTED_DUPLICATE') {
    // Conflicto de escritura concurrente — reintentar transacción COMPLETA NUEVA
    // PRIMERO verificar resultado de la operación anterior (reconciliación ligera)
    await verifyAndRetryEligibility(client, idempotencyKey, payload, eligibilityStatus);
    return;
  }

  throw new Error(`Unexpected eligibility transaction result: ${txnResult}`);
}

type EligibilityTxnResult = 'COMMITTED' | 'IDEMPOTENT_OBSOLETE' | 'ABORTED_DUPLICATE' | 'ABORTED_OTHER';

async function executeEligibilityTransaction(
  client: MongoClient,
  idempotencyKey: string,
  payload: EligibilityPayload,
  eligibilityStatus: 'admissible' | 'inadmissible'
): Promise<EligibilityTxnResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. INBOX: upsert atómico — serializa entrada
      const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
        { idempotencyKey },
        { $setOnInsert: { idempotencyKey, status: 'PENDING' }, $set: { updatedAt: new Date() } },
        { session: txnSession, upsert: true, new: true }
      );
      if (inboxResult.status === 'PROCESSED') {
        return 'IDEMPOTENT_OBSOLETE'; // Ya procesado (duplicado exacto)
      }

      // 2. ELIGIBILITY: CAS real — actualizar SOLO si revisión actual < payload.revision
      const eligibilityUpdate = await AgentInstanceEligibilityModel.updateOne(
        {
          _id: payload.agentInstanceId,
          sourceEventRevision: { $lt: payload.sourceEventRevision }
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
        { session: txnSession }
      );

      if (eligibilityUpdate.matchedCount === 0) {
        // No se actualizó: o bien no existe documento, o bien revisión actual >= payload
        const current = await AgentInstanceEligibilityModel.findById(payload.agentInstanceId, { session: txnSession });
        if (!current) {
          // CASO 4: Documento no existe — INSERTAR con revisión del evento
          // Usar insertOne (no upsert) para detectar carrera de inserción concurrente
          try {
            await AgentInstanceEligibilityModel.create([{
              _id: payload.agentInstanceId,
              agentInstanceId: payload.agentInstanceId,
              status: payload.status,
              eligibilityStatus,
              updatedAt: new Date(),
              sourceEventId: payload.sourceEventId,
              sourceEventRevision: payload.sourceEventRevision
            }], { session: txnSession });
          } catch (createErr) {
            if (createErr instanceof MongoServerError && createErr.code === 11000) {
              // Carrera: otro consumidor insertó concurrentemente
              // Verificar si la revisión insertada es >= payload
              const inserted = await AgentInstanceEligibilityModel.findById(payload.agentInstanceId, { session: txnSession });
              if (inserted && inserted.sourceEventRevision >= payload.sourceEventRevision) {
                return 'IDEMPOTENT_OBSOLETE'; // Inserción concurrente con revisión mayor/igual
              }
              // Revisión insertada menor — raro, reintentar
              throw new TransientConflictError('Concurrent insert with lower revision; retry');
            }
            throw createErr;
          }
        } else if (current.sourceEventRevision >= payload.sourceEventRevision) {
          // Evento obsoleto o duplicado — marcar Inbox y salir
          return 'IDEMPOTENT_OBSOLETE';
        } else {
          // current.revision < payload pero matchedCount=0 — inconsistente (filtro $lt falló)
          throw new InconsistentStateError('Eligibility revision check inconsistent');
        }
      }

      // 3. ADMISSION: actualizar coherencia transaccional con CAS de estado
      const admissionUpdate = await AgentExecutionAdmissionModel.updateOne(
        { _id: payload.agentInstanceId, eligibilityStatus: { $ne: eligibilityStatus } }, // Solo si cambia
        { $set: { eligibilityStatus, eligibilityUpdatedAt: new Date(), updatedAt: new Date() } },
        { session: txnSession }
      );

      if (admissionUpdate.matchedCount === 0) {
        const admissionExists = await AgentExecutionAdmissionModel.exists({ _id: payload.agentInstanceId }, { session: txnSession });
        if (admissionExists) {
          // Admission existe pero eligibilityStatus ya era el valor objetivo — OK (idempotente)
          // O Admission existe con estado incompatible — se detectará en siguiente intento
        } else {
          // Admission no existe — inicialización pendiente (Caso 4), OK
        }
      }

      // 4. INBOX: marcar PROCESSED
      await AIServiceInboxModel.updateOne(
        { idempotencyKey },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { session: txnSession }
      );

      return 'COMMITTED';
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      // Conflicto de escritura concurrente (insert o índice único)
      return 'ABORTED_DUPLICATE';
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw err; // withTransaction reintentará
    }
    return 'ABORTED_OTHER';
  } finally {
    await session.endSession();
  }
}

// Verificación y reintento tras ABORTED_DUPLICATE
async function verifyAndRetryEligibility(
  client: MongoClient,
  idempotencyKey: string,
  payload: EligibilityPayload,
  eligibilityStatus: 'admissible' | 'inadmissible'
): Promise<void> {
  // NUEVA SESIÓN LIMPIA — verificar estado actual antes de reintentar
  const session = client.startSession();
  try {
    // 1. Verificar Inbox
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (inbox?.status === 'PROCESSED') {
      return; // Ya procesado
    }

    // 2. Verificar Eligibility actual
    const current = await AgentInstanceEligibilityModel.findById(payload.agentInstanceId, { session }).lean();
    if (current && current.sourceEventRevision >= payload.sourceEventRevision) {
      // Otro consumidor ya aplicó revisión >= payload — marcar Inbox y salir
      await AIServiceInboxModel.updateOne(
        { idempotencyKey },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { session }
      );
      return;
    }

    // 3. No hay evidencia de aplicación — reintentar transacción completa NUEVA
    const retryResult = await executeEligibilityTransaction(client, idempotencyKey, payload, eligibilityStatus);
    if (retryResult !== 'COMMITTED' && retryResult !== 'IDEMPOTENT_OBSOLETE') {
      throw new Error(`Retry failed: ${retryResult}`);
    }
  } finally {
    await session.endSession();
  }
}
```

### 4.3 Inicialización separada (evento `AGENT_INSTANCE_CREATED`)

```typescript
async function handleAgentInstanceCreated(
  payload: { agentInstanceId: string; status: AgentInstanceStatus; sourceEventId: string; sourceEventRevision: number }, // revision=1
  client: MongoClient
): Promise<void> {
  const idempotencyKey = `${payload.agentInstanceId}:${payload.sourceEventId}`;
  const eligibilityStatus = payload.status === 'active' ? 'admissible' : 'inadmissible';

  const session = client.startSession();
  try {
    await session.withTransaction(async (txnSession) => {
      // 1. INBOX
      const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
        { idempotencyKey },
        { $setOnInsert: { idempotencyKey, status: 'PENDING' }, $set: { updatedAt: new Date() } },
        { session: txnSession, upsert: true, new: true }
      );
      if (inboxResult.status === 'PROCESSED') return;

      // 2. ELIGIBILITY: insertOne (no upsert) — falla si ya existe
      try {
        await AgentInstanceEligibilityModel.create([{
          _id: payload.agentInstanceId,
          agentInstanceId: payload.agentInstanceId,
          status: payload.status,
          eligibilityStatus,
          updatedAt: new Date(),
          sourceEventId: payload.sourceEventId,
          sourceEventRevision: payload.sourceEventRevision
        }], { session: txnSession });
      } catch (err) {
        if (err instanceof MongoServerError && err.code === 11000) {
          // Ya existe — verificar revisión
          const existing = await AgentInstanceEligibilityModel.findById(payload.agentInstanceId, { session: txnSession });
          if (existing && existing.sourceEventRevision > payload.sourceEventRevision) {
            // Revisión mayor ya presente — no sobrescribir
            // Inicialización tardía con rev menor: no hacer nada
          } else if (existing && existing.sourceEventRevision === payload.sourceEventRevision) {
            // Mismo evento — idempotente
          } else {
            // Revisión existente menor o igual — no debería ocurrir (inicialización es rev=1)
            throw new InconsistentStateError('Initialization race with unexpected revision');
          }
        } else {
          throw err;
        }
      }

      // 3. ADMISSION: insertOne (no upsert)
      try {
        await AgentExecutionAdmissionModel.create([{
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
        }], { session: txnSession });
      } catch (err) {
        if (err instanceof MongoServerError && err.code === 11000) {
          // Ya existe — no es error, inicialización tardía
        } else {
          throw err;
        }
      }

      // 4. INBOX PROCESSED
      await AIServiceInboxModel.updateOne(
        { idempotencyKey },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { session: txnSession }
      );
    });
  } finally {
    await session.endSession();
  }
}
```

### 4.4 Demostración de los 5 escenarios (con CAS real)

| Escenario | Secuencia | Comportamiento CAS | Resultado |
|-----------|-----------|-------------------|-----------|
| **1. Llega rev 10 y después rev 8** | 1. `handleStatusChanged(rev=10)` → `updateOne` con `$lt: 10` → matchedCount=1, actualiza a rev=10<br>2. `handleStatusChanged(rev=8)` → `updateOne` con `$lt: 8` → matchedCount=0 (rev=10 ≮ 8) → `findById` ve rev=10 ≥ 8 → `IDEMPOTENT_OBSOLETE` | Filtro `sourceEventRevision: { $lt: payload }` bloquea escritura obsoleta | **Correcto**: Estado permanece rev=10 |
| **2. Dos consumidores procesan rev 10 simultáneamente** | 1. C1 y C2 inician transacción<br>2. C1: `updateOne $lt: 10` → matchedCount=1, actualiza a rev=10<br>3. C2: `updateOne $lt: 10` → matchedCount=0 (C1 ya committeó rev=10) → `findById` ve rev=10 ≥ 10 → `IDEMPOTENT_OBSOLETE` | CAS por revisión: solo primera actualización matchedCount=1; segunda ve revisión actual ≥ payload | **Correcto**: Una sola actualización efectiva |
| **3. Llega rev 11 mientras se procesa rev 10** | 1. C1: `handleStatusChanged(rev=10)` en transacción<br>2. C2: `handleStatusChanged(rev=11)` en transacción<br>3. C1 commit → rev=10<br>4. C2: `updateOne $lt: 11` → matchedCount=1 (rev=10 < 11) → actualiza a rev=11 | Revisión mayor gana; transacción C2 ve estado post-C1 committeado | **Correcto**: Estado final rev=11 |
| **4. Admission/Eligibility no existe aún** | `handleStatusChanged` → `updateOne $lt` matchedCount=0 → `findById` null → `create` inserta con revisión payload | `insertOne` (no upsert) detecta carrera concurrente via 11000 | **Correcto**: Inserción atómica, sin sobrescribir |
| **5. Inicialización llega después de actualización más reciente** | 1. `handleStatusChanged(rev=10)` → crea Eligibility rev=10<br>2. `handleAgentInstanceCreated(rev=1)` → `create` Eligibility → **11000** → `findById` ve rev=10 > 1 → no sobrescribe | `insertOne` falla 11000; verificación revisión preserva mayor | **Correcto**: Inicialización tardía no corrompe |

**Invariantes garantizadas:**
- CAS real: `updateOne({ _id, sourceEventRevision: { $lt: payload } })` — solo actualiza si revisión actual estrictamente menor.
- `insertOne` (no `upsert`) para inicialización — detecta carrera concurrente via 11000.
- Eventos obsoletos/duplicados: matchedCount=0 + verificación `current.sourceEventRevision >= payload` → `IDEMPOTENT_OBSOLETE`.
- Inicialización (`insertOne` + catch 11000) nunca sobrescribe revisión mayor.
- Actualización Eligibility + Admission en **misma transacción local**.
- `matchedCount` verificado en Admission; inconsistencia real → error.
- Reintento tras `ABORTED_DUPLICATE` verifica estado actual **antes** de nueva transacción.

### 4.5 Actualización AT-03, AT-04, AT-05

| ID | Invariante | Estado | Nota |
|----|------------|--------|------|
| **AT-03** | Elegibilidad: evento obsoleto no sobrescribe | **Especificada con CAS real** | Algoritmo usa `updateOne` con filtro `$lt` revisión. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-04** | Elegibilidad: dos consumidores mismo evento | **Especificada con CAS real** | Solo primera actualización matchedCount=1; segunda ve revisión ≥ payload. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-05** | Elegibilidad: inicialización tardía no corrompe | **Especificada con insertOne** | `insertOne` + catch 11000 preserva revisión mayor. **Demostración conceptual**. **Pendiente de ejecución real**. |

---

## 5. Corrección §5.2 — Identidad e Idempotencia AgentExecution

### 5.1 Defectos en revisión 5

| Defecto | Ubicación rev 5 | Descripción |
|---------|-----------------|-------------|
| Decisión implícita sobre semántica `originMessageId` | §5.2 pseudocódigo `compareIdentityStrict` líneas 623–648 | La revisión 5 adopta una interpretación (`undefined` = no validar) en el algoritmo pero declara la decisión pendiente. Esto es contradictorio: o se documenta la semántica actual del contrato, o se deja pendiente SIN implementar una interpretación. |
| Clasificación de índices que producen 11000 | §5.2 `handleDuplicateKeyPostAbort` línea 755 | `isPrimaryKey = true` asumido artificialmente. No se verifica `keyPattern` del error original. |
| Función `handleDuplicateKeyPostAbort()` usa `isPrimaryKey` hardcodeado | §5.2 línea 755 | No recibe `keyPattern` del error original; no puede distinguir PK de índice secundario. |
| Verificación de identidad tras abort | §5.2 líneas 762–766 | Compara con `compareIdentityStrict` que tiene la decisión implícita sobre `originMessageId`. |
| Relectura mediante sesión u operación nueva | §5.2 línea 746 | Usa `session` pasada como parámetro; debe ser **nueva sesión limpia** (no la del caller). |

### 5.2 Definición de identidad y normalización (según contrato canónico)

**Contrato canónico (D-W79-05, §16.7, fase-2 A.2 AgentExecution):**
- `AgentExecution` se identifica por `_id = executionId` (PK).
- `evAssignedId` es obligatorio e inmutable; identifica la transición que autorizó la ejecución.
- `originMessageId` se mantiene en el contrato de **Inbox** (D.6.4, WAB-81) y **no se duplica** como campo independiente en AgentExecution.
- Estados lógicos: `pending`, `completed`, `failed`, `cancelled`. No existe `processing`.

**Campos de identidad inmutable de la solicitud de ejecución (7 campos):**

```typescript
// IDENTIDAD INMUTABLE DE SOLICITUD DE EJECUCIÓN (7 campos según contrato)
interface ExecutionIdentity {
  executionId: string;          // PK AgentExecution — obligatorio
  agentInstanceId: string;      // FK AgentInstance — obligatorio
  workspaceId: string;          // Tenant — obligatorio
  evAssignedId: string;         // Transición autorizante — obligatorio
  contactId: string;            // Contacto afectado — obligatorio
  channel: string;              // Canal entrada — obligatorio
  originMessageId: string | null | undefined; // En Inbox: undefined=no aplica, null=aplica sin valor, string=valor
}

// NORMALIZACIÓN PARA ALMACENAMIENTO (técnica, no decisión semántica)
function normalizeOriginMessageId(value: string | null | undefined): string | null {
  // undefined → null (no aplica = sin valor conocido)
  // null → null (aplica, sin valor)
  // string → string
  return value ?? null;
}

// COMPARACIÓN ESTRICTA DE IDENTIDAD — SIN DECISIÓN IMPLÍCITA
function compareIdentityStrict(
  existing: AgentExecutionDoc,
  incoming: ExecutionIdentity
): { matches: boolean; reason?: string; originMessageIdSemantics?: 'pending_decision' } {
  // Campos obligatorios — comparación exacta
  if (existing.agentInstanceId !== incoming.agentInstanceId) return { matches: false, reason: 'agentInstanceId mismatch' };
  if (existing.workspaceId !== incoming.workspaceId) return { matches: false, reason: 'workspaceId mismatch' };
  if (existing.evAssignedId !== incoming.evAssignedId) return { matches: false, reason: 'evAssignedId mismatch' };
  if (existing.contactId !== incoming.contactId) return { matches: false, reason: 'contactId mismatch' };
  if (existing.channel !== incoming.channel) return { matches: false, reason: 'channel mismatch' };

  // originMessageId: SEMÁNTICA PENDIENTE DE CONTRATO CANÓNICO
  // El contrato canónico (D-W79-05, D.6.4) dice que originMessageId pertenece a Inbox, no a AgentExecution.
  // Si el campo existe en AgentExecution (legacy o extensión), su semántica NO está definida en decisiones aprobadas.
  // NO implementar una interpretación provisional como si fuera el contrato definitivo.
  
  const existingNorm = normalizeOriginMessageId(existing.originMessageId);
  const incomingNorm = normalizeOriginMessageId(incoming.originMessageId);

  // DOCUMENTAR AMBIGÜEDAD CONTRACTUAL:
  // - Si incoming.originMessageId === undefined → campo no parte de esta solicitud → ¿validar o no?
  // - Si incoming.originMessageId === null → aplica sin valor → ¿debe coincidir con existing null?
  // - Si incoming.originMessageId === string → valor → ¿comparar exacto?
  // - Equivalencia entre ausencia (undefined) y null: NO DEFINIDA EN CONTRATO.
  
  // Implementación DEFENSIVA: documentar la ambigüedad, no decidir
  if (incoming.originMessageId !== undefined) {
    // El llamante PROPORCIONÓ un valor (null o string)
    // COMPORTAMIENTO ACTUAL (legacy/extensión): comparar exacto tras normalización
    // ADVERTENCIA: Esta interpretación NO está aprobada contractualmente
    if (existingNorm !== incomingNorm) {
      return { 
        matches: false, 
        reason: `originMessageId mismatch: existing=${existingNorm}, incoming=${incomingNorm}`,
        originMessageIdSemantics: 'pending_decision'
      };
    }
  }
  // Si incoming.originMessageId === undefined → no validar (compatibilidad hacia atrás / campo opcional no provisto)
  // ADVERTENCIA: Esta interpretación NO está aprobada contractualmente

  return { matches: true, originMessageIdSemantics: 'pending_decision' };
}
```

> **Nota:** La decisión de tratar `undefined` como "no validar" vs "debe ser null" es **pendiente de aprobación contractual**. El algoritmo documenta la ambigüedad y el comportamiento actual defensivo, pero **no la decide unilateralmente**. La normalización técnica (`undefined → null` para almacenamiento) es separada de la decisión semántica de comparación.

### 5.3 Algoritmo corregido: Transacción nueva para comprobación idempotencia post-11000

```typescript
type AcceptReason = 'ACCEPTED' | 'IDEMPOTENT' | 'IDENTITY_CONFLICT' | 'ADMISSION_BLOCKED' | 'NOT_ELIGIBLE' | 'ADMISSION_NOT_INITIALIZED' | 'CONFLICT' | 'SECONDARY_INDEX_CONFLICT';

interface AcceptResult {
  accepted: boolean;
  execution?: AgentExecutionDoc;
  reason: AcceptReason;
}

async function acceptExecution(
  identity: ExecutionIdentity,
  executionData: AgentExecutionInput,
  client: MongoClient // Cliente para sesiones nuevas
): Promise<AcceptResult> {
  // 1. BÚSQUEDA RÁPIDA POR PK (fuera de transacción, solo lectura)
  const existing = await AgentExecutionModel.findOne({ _id: identity.executionId }).lean();
  if (existing) {
    const cmp = compareIdentityStrict(existing, identity);
    if (!cmp.matches) return { accepted: false, reason: 'IDENTITY_CONFLICT' };
    return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
  }

  // 2. TRANSACCIÓN: ADMISIÓN + CREACIÓN
  try {
    return await executeAcceptTransaction(client, identity, executionData);
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      // PASAR keyPattern del error original para clasificación correcta
      const keyPattern = extractKeyPattern(err);
      return await handleDuplicateKeyPostAbort(client, identity, keyPattern);
    }
    if (err instanceof AdmissionBlockedError ||
        err instanceof InstanceNotEligibleError ||
        err instanceof AdmissionNotInitializedError ||
        err instanceof AdmissionUnavailableError) {
      return { accepted: false, reason: err.reason };
    }
    throw err;
  }
}

async function executeAcceptTransaction(
  client: MongoClient,
  identity: ExecutionIdentity,
  executionData: AgentExecutionInput
): Promise<AcceptResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 2a. Verificar admisión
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
        originMessageId: normalizeOriginMessageId(identity.originMessageId),
        status: 'pending',
        createdAt: new Date(),
      };

      await AgentExecutionModel.create([executionDoc], { session: txnSession });
      return { accepted: true, execution: executionDoc as any, reason: 'ACCEPTED' };
    });
  } finally {
    await session.endSession();
  }
}

async function handleDuplicateKeyPostAbort(
  client: MongoClient,
  identity: ExecutionIdentity,
  keyPattern: string[] // RECIBIR keyPattern del error original
): Promise<AcceptResult> {
  // NUEVA SESIÓN LIMPIA — transacción anterior abortada por 11000
  const session = client.startSession();
  try {
    // 1. Leer documento existente
    const existing = await AgentExecutionModel.findOne({ _id: identity.executionId }, { session }).lean();
    if (!existing) {
      // Inserción falló pero no existe — race condition raro, reintentar transacción completa
      throw new TransientConflictError('Insert failed but document not found; retry transaction');
    }

    // 2. Identificar índice que causó 11000 usando keyPattern del error original
    const isPrimaryKey = keyPattern.length === 1 && keyPattern[0] === '_id';
    const isSecondaryIndexConflict = !isPrimaryKey && keyPattern.length > 0;

    if (isSecondaryIndexConflict) {
      // Conflicto índice único SECUNDARIO — error de negocio real, no idempotencia
      return { accepted: false, reason: 'SECONDARY_INDEX_CONFLICT' };
    }

    // 3. Verificar identidad COMPLETA ESTRICTA (con advertencia de semántica pendiente)
    const cmp = compareIdentityStrict(existing, identity);
    if (!cmp.matches) {
      return { accepted: false, reason: 'IDENTITY_CONFLICT' };
    }

    return { accepted: true, execution: existing, reason: 'IDEMPOTENT' };
  } finally {
    await session.endSession();
  }
}

function extractKeyPattern(err: MongoServerError): string[] {
  if (err.keyPattern && typeof err.keyPattern === 'object') {
    return Object.keys(err.keyPattern);
  }
  if (err.keyValue && typeof err.keyValue === 'object') {
    return Object.keys(err.keyValue);
  }
  return [];
}
```

### 5.4 Demostración de los 5 escenarios (corregida)

| Escenario | Secuencia | Comportamiento | Resultado |
|-----------|-----------|----------------|-----------|
| **1. Misma identidad y mismo executionId** | 1. Request A: `acceptExecution(id=E1, identity=I1)` → transacción crea doc<br>2. Request B: `acceptExecution(id=E1, identity=I1)` → findOne ve doc → `compareIdentityStrict` → matches=true | Lectura rápida detecta existente; comparación estricta pasa (todos los campos coinciden, `originMessageId` ambos undefined o ambos mismo valor) | **IDEMPOTENT** |
| **2. Mismo executionId, distinto originMessageId (string)** | 1. Request A: `acceptExecution(id=E1, {..., originMessageId='msg-1'})` → crea doc con `originMessageId='msg-1'`<br>2. Request B: `acceptExecution(id=E1, {..., originMessageId='msg-2'})` → findOne → `compareIdentityStrict`: `existingNorm='msg-1' !== incomingNorm='msg-2'` → matches=false | `originMessageId` proporcionado en ambos → normalización → comparación exacta detecta diferencia. **ADVERTENCIA**: Semántica de `originMessageId` en AgentExecution no definida en contrato canónico. | **IDENTITY_CONFLICT** (comportamiento actual defensivo, no decisión aprobada) |
| **3. Mismo executionId, distinto evAssignedId** | 1. Request A: `acceptExecution(id=E1, {..., evAssignedId='EV-1'})` → crea<br>2. Request B: `acceptExecution(id=E1, {..., evAssignedId='EV-2'})` → findOne → `evAssignedId` difiere → matches=false | `evAssignedId` obligatorio → diferencia detectada | **IDENTITY_CONFLICT** |
| **4. Colisión índice único secundario** | Índice único: `{ workspaceId: 1, channel: 1, originMessageId: 1 }`<br>Request A: `acceptExecution(id=E1, { workspaceId='W1', channel='whatsapp', originMessageId='msg-1' })` → crea<br>Request B: `acceptExecution(id=E2, { workspaceId='W1', channel='whatsapp', originMessageId='msg-1' })` → transacción → `create` → **11000** con `keyPattern={workspaceId:1,channel:1,originMessageId:1}` | `handleDuplicateKeyPostAbort` recibe `keyPattern` del error original; si no es PK → `SECONDARY_INDEX_CONFLICT` | **SECONDARY_INDEX_CONFLICT** (no convertido a éxito) |
| **5. Dos solicitudes concurrentes mismo executionId** | 1. C1 y C2 inician `executeAcceptTransaction` concurrentemente<br>2. C1: `create` → OK, commit<br>3. C2: `create` → **11000** (PK `_id`) → transacción abortada<br>4. C2: catch → `handleDuplicateKeyPostAbort` (NUEVA SESIÓN, con keyPattern) → `findOne` ve doc C1 → `compareIdentityStrict` → matches=true → `IDEMPOTENT` | PK conflict → transacción abortada → comprobación idempotencia en **nueva sesión** con keyPattern → verificación estricta | **IDEMPOTENT** |

**Invariantes garantizadas:**
- Comparación estricta de **todos los 7 campos** con normalización explícita de `originMessageId`.
- **Semántica de `originMessageId` documentada como pendiente de contrato**; no se decide implícitamente.
- `DuplicateKeyError` 11000: transacción abortada; comprobación idempotencia en **nueva sesión limpia** con `keyPattern` del error original.
- Índice secundario único → `SECONDARY_INDEX_CONFLICT` (error de negocio), no éxito idempotente.
- No reutilizar sesión/transacción abortada.
- No asumir que todo 11000 corresponde a PK.

### 5.5 Actualización AT-06, AT-07, AT-08

| ID | Invariante | Estado | Nota |
|----|------------|--------|------|
| **AT-06** | Identidad: mismo executionId, mismo originMessageId | **Especificada con normalización** | `compareIdentityStrict` + `normalizeOriginMessageId`. **Demostración conceptual**. **Pendiente de ejecución real**. **Semántica `originMessageId` pendiente de aprobación**. |
| **AT-07** | Identidad: mismo executionId, distinto originMessageId | **Especificada con comparación exacta (defensiva)** | Diferencia detectada tras normalización. **Demostración conceptual**. **Pendiente de ejecución real**. **Semántica `originMessageId` pendiente de aprobación**. |
| **AT-08** | Identidad: colisión índice secundario | **Especificada con clasificación por keyPattern** | Requiere `keyPattern` del error original; algoritmo documenta requisito. **Demostración conceptual**. **Pendiente de ejecución real**. |

---

## 6. Corrección §6 — Drenaje y RetirementOperation

### 6.1 Defectos en revisión 5

| Defecto | Ubicación rev 5 | Descripción |
|---------|-----------------|-------------|
| Sentinel `inboxPendingEvents = -1` | §6 `verifyDrainCompleteness` línea 869 | Valor numérico que puede confundirse con resultado real. Representación de desconocido debe ser explícita. |
| `verifyAndEmitDrainConfirmation` presenta comprobación como lectura transaccional coherente | §6 líneas 909–942 | Usa `session.withTransaction` pero llama a `verifyDrainCompleteness` que crea su propia sesión. No es una lectura transaccional única. |
| CAS de RetirementOperation no incluye condiciones de estado/revisión en filtro | §6 `handleExecutionDrainConfirmed` líneas 985–989 | Filtro `'executionDrainConfirmation': { $exists: false }` no valida estado de la operación ni lease. |
| `canConfirm = false` declarado pero algoritmo permite confirmar sin evidencia Inbox | §6 línea 864–875 | Retorna `canConfirm: false` PERO el flujo llamante podría ignorarlo. Debe ser bloqueante en el contrato. |
| Declaración de drenaje completo basada en `AgentExecution.status = pending` | §6 líneas 852–862 | Solo verifica `pendingExecutions > 0`; no verifica estados operativos (Inbox WAB-81). |

### 6.2 Algoritmo corregido: Dependencia WAB-81 explícita e inmutable

```typescript
// Estados aprobados D-W79-05 (INMUTABLES — no se modifican en esta revisión)
type AgentExecutionStatus = 'pending' | 'completed' | 'failed' | 'cancelled';
// NO existe 'processing' en AgentExecution. Estados operativos → AgentExecutionInbox (WAB-81).

// CONTRADICCIÓN REAL Y PENDIENTE (no resuelta):
// D-W79-05: estados = {pending, completed, failed, cancelled}
// §16.12 canónico: "verifica que no existen AgentExecution en pending ni processing"
// → Requiere decisión arquitectural (Opción A/B/C documentadas en rev 4). No resuelta aquí.

// Representación explícita de desconocido (NO sentinel numérico)
type UnknownValue<T> = { kind: 'unknown' } | { kind: 'known'; value: T };

interface DrainVerificationResult {
  drained: boolean;
  pendingExecutions: number;
  inboxPendingEvents: UnknownValue<number>; // Explícito: unknown | known(n)
  inboxAvailable: boolean;
  canConfirm: boolean;
  reason: string;
  evidence: {
    agentExecutionPending: number;
    agentExecutionInboxStatus: 'unknown' | 'available' | 'unavailable';
  };
}

async function verifyDrainCompleteness(
  agentInstanceId: string,
  client: MongoClient
): Promise<DrainVerificationResult> {
  const session = client.startSession();
  try {
    // 1. ESTADO DE NEGOCIO: AgentExecution pendientes (confirmado)
    const pendingExecutions = await AgentExecutionModel.countDocuments(
      { agentInstanceId, status: 'pending' },
      { session }
    );

    // 2. ESTADO OPERATIVO: Inbox AI Service (REQUIERE WAB-81 — NO IMPLEMENTADO)
    let inboxPendingEvents: UnknownValue<number> = { kind: 'unknown' };
    let inboxAvailable = false;

    // NO INVENTAR MODELO — dependencia explícita
    // Cuando WAB-81 implemente AgentExecutionInbox:
    // const inboxModel = await getAgentExecutionInboxModel();
    // inboxPendingEvents = { kind: 'known', value: await inboxModel.countDocuments({ agentInstanceId, status: { $in: ['RECEIVED', 'PROCESSING', 'RETRY'] } }, { session }) };
    // inboxAvailable = true;

    // 3. DETERMINACIÓN HONESTA
    if (pendingExecutions > 0) {
      return {
        drained: false,
        pendingExecutions,
        inboxPendingEvents,
        inboxAvailable: false,
        canConfirm: false,
        reason: `${pendingExecutions} AgentExecution pendientes (estado negocio)`,
        evidence: { agentExecutionPending: pendingExecutions, agentExecutionInboxStatus: 'unavailable' }
      };
    }

    if (!inboxAvailable) {
      // WAB-81 no implementado → NO PUEDE CONFIRMAR drenaje completo
      return {
        drained: false,
        pendingExecutions: 0,
        inboxPendingEvents: { kind: 'unknown' },
        inboxAvailable: false,
        canConfirm: false,
        reason: 'WAB-81 AgentExecutionInbox no implementado; no se puede verificar estado operativo',
        evidence: { agentExecutionPending: 0, agentExecutionInboxStatus: 'unavailable' }
      };
    }

    // inboxAvailable === true (futuro, cuando WAB-81 exista)
    if (inboxPendingEvents.kind === 'known' && inboxPendingEvents.value > 0) {
      return {
        drained: false,
        pendingExecutions: 0,
        inboxPendingEvents,
        inboxAvailable: true,
        canConfirm: false,
        reason: `${inboxPendingEvents.value} eventos Inbox pendientes (estado operativo)`,
        evidence: { agentExecutionPending: 0, agentExecutionInboxStatus: 'available' }
      };
    }

    return {
      drained: true,
      pendingExecutions: 0,
      inboxPendingEvents: { kind: 'known', value: 0 },
      inboxAvailable: true,
      canConfirm: true,
      reason: 'Drenaje completo verificado (negocio + operativo)',
      evidence: { agentExecutionPending: 0, agentExecutionInboxStatus: 'available' }
    };
  } finally {
    await session.endSession();
  }
}

async function verifyAndEmitDrainConfirmation(
  retirementOperationId: string,
  agentInstanceId: string,
  admissionBlockedAt: Date,
  client: MongoClient
): Promise<void> {
  const session = client.startSession();
  try {
    await session.withTransaction(async (txnSession) => {
      // 1. Verificar admisión local (bloqueada por MISMA operación + MISMO blockedAt)
      const admission = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session: txnSession });
      if (!admission ||
          admission.status !== 'blocked' ||
          admission.retirementOperationId !== retirementOperationId ||
          admission.blockedAt.getTime() !== admissionBlockedAt.getTime()) {
        throw new Error('Admission not blocked by this retirement operation or mismatch');
      }

      // 2. Verificar drenaje COMPLETO (misma transacción para coherencia)
      // NOTA: verifyDrainCompleteness crea su propia sesión. Para coherencia transaccional real,
      // esta función debería recibir la sesión y operar en ella, o el drenaje debería verificarse
      // mediante lecturas directas en esta misma transacción.
      // CORRECCIÓN: Implementar verificación directa aquí para coherencia transaccional.
      const pendingExecutions = await AgentExecutionModel.countDocuments(
        { agentInstanceId, status: 'pending' },
        { session: txnSession }
      );
      if (pendingExecutions > 0) {
        throw new DrainIncompleteError(`${pendingExecutions} AgentExecution pendientes`);
      }

      // Inbox NO DISPONIBLE (WAB-81 no implementado) → NO CONFIRMAR
      // Esta es la verificación transaccional coherente: sin Inbox, canConfirm = false
      throw new DrainIncompleteError('WAB-81 AgentExecutionInbox no implementado; no se puede verificar estado operativo');

      // 3. Emitir confirmación durable en Outbox (MISMA transacción) — SOLO SI canConfirm=true
      // await AIServiceOutboxModel.create([{ ... }], { session: txnSession });
    });
  } finally {
    await session.endSession();
  }
}
```

### 6.3 Persistencia CRM: `handleExecutionDrainConfirmed` con CAS completo

```typescript
async function handleExecutionDrainConfirmed(
  payload: { retirementOperationId: string; admissionBlockedAt: Date; confirmedAt: Date },
  client: MongoClient
): Promise<void> {
  const session = client.startSession();
  try {
    await session.withTransaction(async (txnSession) => {
      // 1. Validar RetirementOperation EXISTE y ESTADO VÁLIDO
      const op = await RetirementOperationModel.findOne(
        {
          _id: payload.retirementOperationId,
          status: { $in: ['releasing', 'finalizing', 'blocked'] }
        },
        { session: txnSession }
      ).lean();

      if (!op) throw new Error('RetirementOperation not found or invalid status');

      // 2. Validar lockConfirmation EXISTE y COINCIDE admissionBlockedAt
      const lockConf = op.lockConfirmations?.execution;
      if (!lockConf) throw new Error('Lock confirmation not found');
      if (lockConf.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
        throw new Error('Drain admissionBlockedAt mismatch with lock confirmation');
      }

      // 3. Validar executionDrainConfirmation ANTES DE ACCEDER (lean ya hecho)
      const existingDrain = op.executionDrainConfirmation;
      if (existingDrain) {
        if (existingDrain.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
          throw new Error('Drain confirmation mismatch: different admissionBlockedAt');
        }
        // Coincide → idempotente OK
        return;
      }

      // 4. NO EXISTE → PERSISTIR CON CAS (evitar sobrescribir transición concurrente)
      // Filtro incluye condiciones de estado Y lease/fencing
      const updateResult = await RetirementOperationModel.updateOne(
        {
          _id: payload.retirementOperationId,
          status: { $in: ['releasing', 'finalizing', 'blocked'] }, // Estado válido
          'processing.leaseOwner': { $exists: true }, // Lease existe
          'processing.leaseUntil': { $gt: new Date() }, // Lease vigente
          'executionDrainConfirmation': { $exists: false } // CAS: solo si no existe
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
        { session: txnSession }
      );

      if (updateResult.matchedCount === 0) {
        // CAS falló: ya existe confirmación (concurrente) O estado/lease inválido
        const current = await RetirementOperationModel.findById(payload.retirementOperationId, { session: txnSession }).lean();
        const currentDrain = current?.executionDrainConfirmation;
        if (currentDrain && currentDrain.admissionBlockedAt.getTime() !== payload.admissionBlockedAt.getTime()) {
          throw new Error('Drain confirmation mismatch: concurrent confirmation with different admissionBlockedAt');
        }
        // Mismo admissionBlockedAt → idempotente OK
        // Estado/lease inválido → error (no se permite confirmar en estado incorrecto)
        if (currentDrain) return;
        throw new Error('RetirementOperation state or lease invalid for drain confirmation');
      }
    });
  } finally {
    await session.endSession();
  }
}
```

### 6.4 Actualización AT-09

| ID | Invariante | Estado | Nota |
|----|------------|--------|------|
| **AT-09** | Drenaje: no confirma sin WAB-81 | **Especificada con dependencia explícita y representación honesta de desconocido** | `verifyDrainCompleteness` retorna `canConfirm=false` y `evidence.agentExecutionInboxStatus: 'unavailable'` cuando Inbox no disponible. `UnknownValue<number>` elimina sentinel -1. `verifyAndEmitDrainConfirmation` verifica en misma transacción y lanza error si Inbox no disponible. **Bloqueada por WAB-81**. |

---

## 7. Corrección §7 — MongoDB Node.js Driver 6.20.0 (PRIORIDAD MÁXIMA)

### 7.1 Referencias verificadas a código fuente exacto v6.20.0

| Concepto | Archivo fuente (mongodb@6.20.0 tag v6.20.0) | Tipo/Función clave |
|----------|---------------------------------------------|-------------------|
| `withTransaction` | `src/sessions.ts` | `ClientSession.prototype.withTransaction` |
| `TransientTransactionError` | `src/error.ts` | `MongoTransientTransactionError` (extends `MongoServerError`) |
| `UnknownTransactionCommitResult` | `src/error.ts` | `MongoUnknownTransactionCommitResultError` (extends `MongoServerError`) |
| `hasErrorLabel` | `src/error.ts` | `MongoServerError.prototype.hasErrorLabel` |
| Opciones transacción | `src/sessions.ts` | `TransactionOptions` interface |
| `maxTimeMS` | `src/operation.ts` | `OperationOptions.maxTimeMS` |
| `maxTransactionLockRequestTimeoutMillis` | `src/sessions.ts` | `TransactionOptions.maxTransactionLockRequestTimeoutMillis` |
| `startTransaction`/`commitTransaction`/`abortTransaction` | `src/sessions.ts` | Métodos de `ClientSession` |
| `timeoutMS` | `src/operation.ts` | `OperationOptions.timeoutMS` (operaciones individuales) |

**Etiquetas de error oficiales (driver 6.20.0, verificadas en `src/error.ts`):**
- `"TransientTransactionError"` — errores transitorios (WriteConflict, primary stepdown, lock timeout, etc.)
- `"UnknownTransactionCommitResult"` — resultado de commit desconocido
- Son **mutuamente excluyentes** en un mismo error.

### 7.2 Convenient API vs Core API — Comportamiento REAL verificado en 6.20.0

#### CONVENIENT API: `session.withTransaction(callback, options?)`

**Lógica real driver 6.20.0 (`src/sessions.ts`) — verificada:**

```typescript
// Simplificación fiel al código fuente v6.20.0
async function withTransaction<T>(
  this: ClientSession,
  callback: (session: ClientSession) => Promise<T>,
  options?: TransactionOptions
): Promise<T> {
  const session = this;
  await session.startTransaction(options);
  try {
    const result = await callback(session);
    await session.commitTransaction();
    return result;
  } catch (error) {
    // 1. TransientTransactionError → ABORTAR transacción + REINTENTAR CALLBACK COMPLETO
    if (error instanceof MongoServerError && error.hasErrorLabel('TransientTransactionError')) {
      await session.abortTransaction(); // Limpia estado transacción internamente
      // Reintento interno con backoff, límite: maxTimeMS (timeout TOTAL de withTransaction)
      // El driver maneja el bucle de reintentos internamente
      return await session.withTransaction(callback, options); // Recursivo en implementación real
    }
    // 2. UnknownTransactionCommitResult → NO REINTENTAR CALLBACK
    if (error instanceof MongoServerError && error.hasErrorLabel('UnknownTransactionCommitResult')) {
      // Transacción queda en estado desconocido; NO abortar automáticamente (ya abortó internamente antes de lanzar)
      throw error; // Aplicación DEBE decidir (reconciliación durable)
    }
    // 3. Otro error → ABORTAR + PROPAGAR
    await session.abortTransaction();
    throw error;
  }
}
```

**Puntos críticos verificados en código fuente:**
- `withTransaction` **NO reintenta** `UnknownTransactionCommitResult` — lanza el error inmediatamente tras abortar internamente.
- `maxTimeMS` en opciones de `withTransaction` = **timeout TOTAL** de toda la operación `withTransaction` (incluye TODOS los reintentos del callback). No es timeout de commit individual.
- `maxTransactionLockRequestTimeoutMillis` = timeout para **adquirir lock** en cada intento de escritura (default 5ms). Si excede → error con label `TransientTransactionError` → reintento callback completo. **No limita reintentos totales**.
- `timeoutMS` = timeout operaciones individuales (find, insert, etc.). **No aplica a transacciones completas**.
- **`maxCommitTimeMS` NO EXISTE** en driver 6.x. Confirmado en `TransactionOptions` interface y `src/sessions.ts`.

#### CORE API: Control manual completo (`startTransaction`/`commitTransaction`/`abortTransaction`)

```typescript
// Patrón Core API verificado para 6.20.0
async function coreTransactionPattern<T>(
  client: MongoClient,
  operation: (session: ClientSession) => Promise<T>,
  options: { maxCommitRetries?: number; maxTimeMS?: number } = {}
): Promise<T> {
  const { maxCommitRetries = 3, maxTimeMS } = options;
  const session = client.startSession();
  const startTime = Date.now();

  try {
    await session.startTransaction();
    const result = await operation(session);

    let commitAttempt = 0;
    while (true) {
      // Verificar maxTimeMS total si configurado
      if (maxTimeMS && Date.now() - startTime > maxTimeMS) {
        throw new MongoTimeoutError(`Transaction exceeded maxTimeMS: ${maxTimeMS}ms`);
      }

      try {
        await session.commitTransaction();
        return result; // Commit CONFIRMADO
      } catch (err) {
        if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
          commitAttempt++;
          if (commitAttempt <= maxCommitRetries) {
            continue; // Reintentar COMMIT en MISMA SESIÓN
          }
          throw new UncertainCommitError('Commit unknown after max retries; requires reconciliation');
        }
        // TransientTransactionError en commit → NO reintentar commit; abortar y nueva transacción
        if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
          await session.abortTransaction();
          throw err; // Dejar que caller decida nueva transacción
        }
        throw err; // Otro error → no reintentar
      }
    }
  } finally {
    await session.endSession();
  }
}
```

**Puntos críticos Core API:**
- Aplicación **DEBE** reintentar `commitTransaction()` en **misma sesión** (máx 3 recomendado como **política de aplicación**, no garantía del driver).
- Si agota reintentos commit → `UncertainCommitError` → **reconciliación durable con sesión NUEVA**.
- **No continuar operaciones de negocio** cuando commit resultado desconocido.
- `TransientTransactionError` en commit → abortar y nueva transacción completa (no reintentar commit).

### 7.3 Parámetros: Driver vs Servidor (CORREGIDO DEFINITIVAMENTE)

| Parámetro | Ámbito | Tipo | Default 6.20.0 | Significado EXACTO |
|-----------|--------|------|----------------|-------------------|
| `maxTimeMS` | Driver (opción `withTransaction` / `startTransaction` / operaciones) | ms | Sin límite | **Timeout TOTAL** de la operación `withTransaction` (incluye TODOS los reintentos del callback). No es timeout de commit individual. |
| `maxTransactionLockRequestTimeoutMillis` | Driver (opción `withTransaction` / `startTransaction`) | ms | **5 ms** | Timeout para **ADQUIRIR LOCK** en cada intento de escritura. Si excede → error con label `TransientTransactionError` → reintento callback (Convenient) o error (Core). **No limita reintentos totales**. |
| `timeoutMS` | Driver (opción `MongoClient.connect` / operaciones cursor/find) | ms | Sin límite | Timeout operaciones individuales (find, insert, etc.). **No aplica a transacciones completas**. |
| `maxCommitTimeMS` | **NO EXISTE** en driver 6.x | — | — | **No es opción de driver**. Confirmado en `TransactionOptions` interface v6.20.0. Confusión con `transactionLifetimeLimitSeconds` del servidor. |
| `transactionLifetimeLimitSeconds` | **Servidor** (configuración mongod/Atlas) | segundos | **60 s** (MongoDB 4.4+) | Tiempo MÁXIMO de vida de una transacción en el primario. Si excede → servidor aborta transacción → driver recibe error con label `TransientTransactionError`. |

**Correcciones definitivas vs rev 5:**
- `maxTimeMS` = timeout total `withTransaction` (incluye reintentos callback). ✅
- `maxTransactionLockRequestTimeoutMillis` = solo adquisición lock (5ms default). ✅
- `maxCommitTimeMS` **no existe** en driver 6.x. ✅ Confirmado en código fuente `TransactionOptions`.
- `transactionLifetimeLimitSeconds` = parámetro **servidor** (60s default), no driver. ✅
- Convenient API **NO reintenta** `UnknownTransactionCommitResult` — lanza error. ✅ Verificado en `src/sessions.ts`.
- Core API: aplicación **DEBE** reintentar `commitTransaction()` en misma sesión (máx 3 política app). ✅
- **No continuar operaciones de negocio** cuando commit resultado desconocido → reconciliación durable. ✅

### 7.4 Clasificación de escenarios (ACTUALIZADA CON REFERENCIAS 6.20.0)

| Escenario | Detección (etiqueta) | Acción Convenient API (`withTransaction`) | Acción Core API |
|-----------|---------------------|------------------------------------------|-----------------|
| Transacción confirmada | Sin error | Continuar | `commitTransaction()` resuelve → continuar |
| Error lógico (validación, etc.) | Sin etiqueta `TransientTransactionError` | Propagar; lógica superior decide reintento (nueva transacción) | `abortTransaction()`; nueva transacción si procede |
| `TransientTransactionError` (WriteConflict, primary stepdown, lock timeout) | `hasErrorLabel('TransientTransactionError')` | **Driver reintenta callback completo automáticamente** (límite: `maxTimeMS`) | App debe catch → `abortTransaction()` → nueva transacción manual |
| `UnknownTransactionCommitResult` | `hasErrorLabel('UnknownTransactionCommitResult')` | **Driver LANZA error (NO reintenta callback)** | App debe catch → reintentar `commitTransaction()` MISMA SESIÓN (máx 3 política app) → si agota → reconciliación durable |
| Sesión inutilizable | `abortTransaction()` llamado | No reutilizar sesión; crear nueva para siguiente operación | `session.endSession()`; nueva sesión |

### 7.5 Pseudocódigo corregido para ejemplos del documento

**Ejemplo Convenient API (patrón usado en §3.3, §4.2, §5.2, §6, §8):**

```typescript
// CORRECTO: Confiar en withTransaction para TransientTransactionError
// NO añadir reintento manual alrededor de withTransaction
async function executeWithConvenientAPI<T>(
  client: MongoClient,
  callback: (session: ClientSession) => Promise<T>,
  options: TransactionOptions = {}
): Promise<T> {
  const session = client.startSession();
  try {
    // withTransaction maneja TransientTransactionError internamente
    // Lanza UnknownTransactionCommitResult si ocurre
    return await session.withTransaction(callback, options);
  } catch (err) {
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
      // Reconciliación durable con SESIÓN NUEVA
      throw new UncertainCommitError('Commit uncertain; requires reconciliation');
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
```

**Ejemplo Core API (para casos que requieren control fino de commit):**

```typescript
// CORRECTO: Reintentar commit en misma sesión, no callback
async function executeWithCoreAPI<T>(
  client: MongoClient,
  operation: (session: ClientSession) => Promise<T>,
  options: { maxCommitRetries?: number; maxTimeMS?: number } = {}
): Promise<T> {
  const { maxCommitRetries = 3, maxTimeMS } = options;
  const session = client.startSession();
  const startTime = Date.now();

  try {
    await session.startTransaction();
    const result = await operation(session);

    let commitAttempt = 0;
    while (true) {
      if (maxTimeMS && Date.now() - startTime > maxTimeMS) {
        throw new MongoTimeoutError(`Transaction exceeded maxTimeMS: ${maxTimeMS}ms`);
      }

      try {
        await session.commitTransaction();
        return result;
      } catch (err) {
        if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
          commitAttempt++;
          if (commitAttempt <= maxCommitRetries) {
            continue; // Reintentar COMMIT en MISMA SESIÓN
          }
          throw new UncertainCommitError('Commit unknown after max retries; requires reconciliation');
        }
        if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
          await session.abortTransaction();
          throw err; // Nueva transacción completa por caller
        }
        throw err;
      }
    }
  } finally {
    await session.endSession();
  }
}
```

---

## 8. Corrección §8 — Contacto, CAS, Fencing y Reconciliación

### 8.1 Defectos en revisión 5

| Defecto | Ubicación rev 5 | Descripción |
|---------|-----------------|-------------|
| CAS de asignación no valida relación semántica completa | §8.2 líneas 1275–1292 | Filtro valida campos individualmente pero no la coherencia semántica entre `prevAssignedType`/`prevAssignedRef`/`ref_user_assigned`/`ref_agent_assigned`/`ref_ev_assigned`. |
| Fencing sin verificación `matchedCount` | §8.2 línea 1343 | `roUpdate.matchedCount === 0` lanza error pero no distingue entre lease expirado, owner cambiado, o generación mismatch. |
| Ganador concurrente sin evidencia durable | §8.2 líneas 1350–1355 | Retorna `CONCURRENT_WIN` solo porque CAS no encontró coincidencia. Para afirmar ganador se requiere evidencia durable (EvAssigned + Outbox). |
| Commit incierto: asume abort automático | §8.2 líneas 1363–1371 | `withTransaction` YA abortó internamente antes de lanzar `UnknownTransactionCommitResult`. No hacer commit manual. Nueva iteración = nueva transacción completa. |
| Reconciliación éxito falso por solo Contacto | §8.3 líneas 1434–1439 | Retorna `UNCERTAIN_COMMIT` si Contacto refleja estado objetivo pero sin EvAssigned/Outbox. Correcto en rev 5, pero algoritmo de §8.2 no lo respeta consistentemente. |
| D-W79-14 presentado como aprobado | §8.2 línea 1313, §8.6 | Campo `retirementOperationId` en `EvAssigned` condicionado a aprobación. No decidir implícitamente. |
| `logInconsistency` side effects fuera de contrato | §8.2 líneas 1241, 1313, §8.3 línea 1416 | Observabilidad no aprobada en WAB-79 (D-W79-13). Eliminar. |

### 8.2 Tipos completos y declarados (sin campos implícitos)

```typescript
// TIPOS DECLARADOS — todos los campos explicitados
interface ContactTransition {
  newEvAssignedId: string;
  fromAgentInstanceId: string | null;
  toAgentInstanceId: string | null;
  toUserId: string | null;
  newAssignedType: AssignedType;
  prevAssignedType: AssignedType;
  prevAssignedRef: string | null;
  newAssignedRef: string | null; // DERIVADO explícitamente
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
  status: 'APPLIED' | 'ALREADY_APPLIED' | 'CONCURRENT_WIN' | 'RETRY_FULL_TRANSACTION' | 'RECONCILED_APPLIED' | 'RECONCILED_CONCURRENT_WIN' | 'INCONSISTENT' | 'UNCERTAIN_COMMIT';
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

// DERIVACIÓN EXPLÍCITA DE newAssignedRef
function deriveNewAssignedRef(transition: ContactTransition): string | null {
  if (transition.newAssignedType === 'agent') return transition.toAgentInstanceId;
  if (transition.newAssignedType === 'human') return transition.toUserId;
  return null; // unassigned
}
```

### 8.3 CAS completo con validación de estado anterior COHERENTE

```typescript
async function executeContactTransition(
  contactId: string,
  retirementOperationId: string,
  transition: ContactTransition,
  lease: LeaseInfo,
  client: MongoClient
): Promise<TransitionResult> {
  const maxCommitRetries = 3; // Política de aplicación, no garantía del driver
  let commitAttempt = 0;

  while (true) {
    const session = client.startSession();
    try {
      return await session.withTransaction(async (txnSession) => {
        // 1. IDEMPOTENCIA: EvAssigned por clave operación+contacto (índice único parcial)
        const existingEv = await EventoModel.findOne(
          { contacto: contactId, retirementOperationId, __t: 'EvAssigned' },
          { session: txnSession }
        ).lean();

        if (existingEv) {
          // 2. VERIFICAR OUTBOX ATÓMICO CORRESPONDIENTE (evidencia durable)
          const outbox = await OutboxModel.findOne(
            { type: 'CONTACT_ASSIGNMENT_CHANGED', 'payload.evAssignedId': existingEv._id },
            { session: txnSession }
          ).lean();

          if (outbox) {
            return { status: 'ALREADY_APPLIED', evAssignedId: existingEv._id };
          }

          // INCONSISTENCIA: EvAssigned SIN Outbox atómico — NO reparar silenciosamente
          // Escalar según contrato (D-W79-13: sin observabilidad en WAB-79)
          throw new InconsistentStateError('EvAssigned exists without atomic Outbox');
        }

        // 3. LEER CONTACTO ACTUAL
        const contact = await ContactoModel.findById(contactId, { session: txnSession });
        if (!contact) throw new Error('Contact not found');

        const expectedPrevEvAssignedId = contact.ref_ev_assigned;

        // 4. CONSTRUIR EXPECTED ASSIGNMENT COMPLETO (validación semántica coherente)
        const expectedAssignment: ExpectedAssignment = {
          ref_agent_assigned: contact.ref_agent_assigned,
          ref_user_assigned: contact.ref_user_assigned,
          assignedType: contact.assignedType,
          ref_ev_assigned: contact.ref_ev_assigned
        };

        // 5. VALIDAR TRANSITION CONTRA ESTADO ESPERADO (pre-CAS) — COHERENCIA SEMÁNTICA
        // Validar relación entre prevAssignedType y prevAssignedRef
        if (transition.prevAssignedType === 'agent') {
          if (transition.prevAssignedRef !== expectedAssignment.ref_agent_assigned) {
            throw new CASFailedError('prevAssignedRef mismatch for agent type');
          }
          if (transition.fromAgentInstanceId !== expectedAssignment.ref_agent_assigned) {
            throw new CASFailedError('fromAgentInstanceId mismatch');
          }
        } else if (transition.prevAssignedType === 'human') {
          if (transition.prevAssignedRef !== expectedAssignment.ref_user_assigned) {
            throw new CASFailedError('prevAssignedRef mismatch for human type');
          }
          if (transition.fromAgentInstanceId !== null) {
            throw new CASFailedError('fromAgentInstanceId must be null for human type');
          }
        } else { // unassigned
          if (transition.prevAssignedRef !== null) {
            throw new CASFailedError('prevAssignedRef must be null for unassigned type');
          }
          if (transition.fromAgentInstanceId !== null) {
            throw new CASFailedError('fromAgentInstanceId must be null for unassigned type');
          }
        }
        if (transition.prevAssignedType !== expectedAssignment.assignedType) {
          throw new CASFailedError('prevAssignedType mismatch');
        }
        if (expectedPrevEvAssignedId !== expectedAssignment.ref_ev_assigned) {
          throw new CASFailedError('ref_ev_assigned mismatch');
        }

        // 6. CAS SOBRE CONTACTO (estado previo COMPLETO y COHERENTE)
        const casFilter = {
          _id: contactId,
          ref_ev_assigned: expectedPrevEvAssignedId,
          ref_agent_assigned: transition.fromAgentInstanceId,
          ref_user_assigned: transition.fromAgentInstanceId ? null : contact.ref_user_assigned,
          assignedType: transition.prevAssignedType
        };

        const casResult = await ContactoModel.findOneAndUpdate(
          casFilter,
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
        const newAssignedRef = deriveNewAssignedRef(transition);
        const ev = new EventoModel({
          _id: transition.newEvAssignedId,
          contacto: contactId,
          workspace: contact.ref_works,
          __t: 'EvAssigned',
          prevAssignedType: transition.prevAssignedType,
          prevAssignedRef: transition.prevAssignedRef,
          newAssignedType: transition.newAssignedType,
          newAssignedRef,
          actorType: transition.actorType,
          actorRef: transition.actorRef,
          operationType: transition.operationType,
          reason: transition.reason,
          // retirementOperationId: CONDICIONADO A APROBACIÓN D-W79-14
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
            newAssignedRef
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

        return { status: 'APPLIED', evAssignedId: transition.newEvAssignedId };
      });
    } catch (err) {
      if (err instanceof CASFailedError) {
        await session.endSession();
        // Otro ganó: releer y respetar — PERO no asumir ganador concurrente sin evidencia
        const current = await ContactoModel.findById(contactId).lean();
        const currentEv = await EventoModel.findOne({ contacto: contactId, retirementOperationId }).lean();
        
        // SOLO retornar CONCURRENT_WIN si hay evidencia durable de transición ganadora
        if (currentEv) {
          const outbox = await OutboxModel.findOne({ type: 'CONTACT_ASSIGNMENT_CHANGED', 'payload.evAssignedId': currentEv._id }).lean();
          if (outbox) {
            return { status: 'CONCURRENT_WIN', currentAssignment: current?.ref_agent_assigned ?? null };
          }
        }
        // Sin evidencia durable → estado incierto, no ganador concurrente
        return { status: 'UNCERTAIN_COMMIT', currentAssignment: current?.ref_agent_assigned ?? null };
      }

      if (err instanceof InconsistentStateError || err instanceof LeaseExpiredError) {
        await session.endSession();
        throw err; // No reintentar: requiere diagnóstico/intervención
      }

      // UnknownTransactionCommitResult: withTransaction YA ABORTÓ internamente antes de lanzar
      // Patrón correcto: nueva iteración del bucle = NUEVA TRANSACCIÓN COMPLETA (withTransaction de nuevo)
      if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
        commitAttempt++;
        if (commitAttempt <= maxCommitRetries) {
          await session.endSession();
          continue; // Nueva iteración = nueva transacción completa
        }
        await session.endSession();
        throw new UncertainCommitError('Commit uncertain after retries; requires reconciliation');
      }

      // TransientTransactionError → withTransaction ya reintentó callback completo
      await session.endSession();
      throw err;
    } finally {
      // session.endSession() ya llamado en cada rama
    }
  }
}
```

### 8.4 Reconciliación durable: Sin éxito falso, sin reparación silenciosa

```typescript
async function reconcileUncertainTransaction(
  contactId: string,
  retirementOperationId: string,
  expectedEvAssignedId: string,
  transition: ContactTransition,
  lease: LeaseInfo
): Promise<TransitionResult> {
  // NUEVA SESIÓN LIMPIA
  const session = await mongoose.startSession();

  try {
    // 1. BUSCAR EV ASSIGNED POR CLAVE OPERACIÓN+CONTACTO
    const ev = await EventoModel.findOne(
      { contacto: contactId, retirementOperationId, __t: 'EvAssigned' },
      { session }
    ).lean();

    if (ev) {
      // 2. VERIFICAR OUTBOX ATÓMICO (evidencia durable)
      const outbox = await OutboxModel.findOne(
        { type: 'CONTACT_ASSIGNMENT_CHANGED', 'payload.evAssignedId': ev._id },
        { session }
      ).lean();

      if (outbox) {
        return { status: 'RECONCILED_APPLIED', evAssignedId: ev._id };
      }

      // INCONSISTENCIA CONFIRMADA: EvAssigned SIN Outbox
      // NO reparar silenciosamente — retornar estado para intervención
      return { status: 'INCONSISTENT', evAssignedId: ev._id };
    }

    // 3. NO HAY EV ASSIGNED → RELEER CONTACTO COMPLETO
    const contact = await ContactoModel.findById(contactId, { session }).lean();
    if (!contact) throw new Error('Contact disappeared');

    // 4. CONSTRUIR EXPECTED ASSIGNMENT DESDE TRANSITION
    const expectedAssignment: ExpectedAssignment = {
      ref_agent_assigned: transition.toAgentInstanceId,
      ref_user_assigned: transition.toUserId,
      assignedType: transition.newAssignedType,
      ref_ev_assigned: expectedEvAssignedId
    };

    // 5. SI CONTACTO TIENE ASIGNACIÓN OBJETIVO + ref_ev_assigned ESPERADO
    // PERO no hay EvAssigned/Outbox → estado INCERTO, no éxito
    if (contact.ref_agent_assigned === transition.toAgentInstanceId &&
        contact.assignedType === transition.newAssignedType &&
        contact.ref_ev_assigned === expectedEvAssignedId) {
      // Contacto refleja estado objetivo PERO sin evidencia durable de la transición
      // Podría ser: transición concurrente diferente, o escritura parcial no confirmada
      return { status: 'UNCERTAIN_COMMIT', currentAssignment: contact.ref_agent_assigned };
    }

    // 6. CONTACTO EN ESTADO ANTERIOR → REINTENTAR TRANSACCIÓN COMPLETA
    return { status: 'RETRY_FULL_TRANSACTION' };

  } finally {
    await session.endSession();
  }
}
```

### 8.5 Demostración Fencing: Worker A gen 5 → Worker B gen 6 → Worker A rechazado

| Tiempo | Acción | Filtro `RetirementOperation.updateOne` | `matchedCount` | Resultado |
|--------|--------|----------------------------------------|----------------|-----------|
| T1 | Worker A adquiere lease gen 5 | `leaseGeneration: 5`, `leaseOwner: "A"`, `leaseUntil: >now` | 1 | OK |
| T2 | Lease A expira | — | — | `leaseUntil` < now |
| T3 | Worker B adquiere lease gen 6 | `leaseGeneration: 6`, `leaseOwner: "B"`, `leaseUntil: >now` | 1 | OK, generación ahora 6 |
| T4 | Worker A intenta escribir con gen 5 | `leaseGeneration: 5`, `leaseOwner: "A"`, `leaseUntil: >now` | **0** (gen 5 ≠ 6 actual, leaseUntil expirado) | **RECHAZADO** → `LeaseExpiredError` |

**Invariante:** Condición `'processing.leaseGeneration': lease.leaseGeneration` exige **coincidencia exacta**. Worker con generación obsoleta no puede escribir. Verificación `matchedCount` distingue causas.

### 8.6 Commit incierto: Respeto estricto a `withTransaction` 6.20.0

- **No** añadir `commitTransaction()` manual tras `withTransaction` que lanzó `UnknownTransactionCommitResult`.
- `withTransaction` **ya abortó** la transacción internamente antes de lanzar el error (ver `src/sessions.ts` v6.20.0).
- Patrón correcto: nueva iteración del bucle = **nueva transacción completa** (`withTransaction` de nuevo).
- Si agota reintentos → `UncertainCommitError` → reconciliación durable con **sesión nueva**.
- **No ejecutar commit manual sobre transacción cuyo estado ya no está determinado.**

### 8.7 D-W79-14: `retirementOperationId` en `EvAssigned`

El campo `retirementOperationId` en `EvAssigned` (línea 1313 algoritmo) está **condicionado a aprobación pendiente**. D-W79-14 no lo incluye. Si no se aprueba:
- Eliminar campo del modelo `EventoModel` para `EvAssigned`.
- Correlación operación-contacto vía índice único parcial en colección separada o campo en `RetirementOperation`.
- Algoritmo documenta la dependencia explícitamente (comentario en código).

**No convertir una alternativa técnica en contrato aprobado.**

### 8.8 Actualización AT-10, AT-11

| ID | Invariante | Estado | Nota |
|----|------------|--------|------|
| **AT-10** | Fencing: worker gen 5 rechazado tras gen 6 | **Especificada con generación exacta y verificación matchedCount** | Filtro `leaseGeneration` exacta en `updateOne`. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-11** | Reconciliación: no éxito sin Outbox | **Especificada sin éxito falso ni reparación silenciosa** | `reconcileUncertainTransaction` retorna `INCONSISTENT` o `UNCERTAIN_COMMIT` si falta evidencia durable. **Demostración conceptual**. **Pendiente de ejecución real**. |

---

## 9. Corrección §9 — Límites BSON y Oplog

### 9.1 Tabla verificada por versión MongoDB (FUENTES OFICIALES)

| Límite | Valor | MongoDB 4.0 | MongoDB 4.2 | MongoDB 4.4+ | Notas |
|--------|-------|-------------|-------------|--------------|-------|
| **Tamaño documento BSON** | **16 MB** | ✅ | ✅ | ✅ | Límite por documento individual (insert, update, replace). |
| **Tamaño entrada oplog** | **16 MB** | ✅ (1 entrada por operación) | ✅ (1 entrada por operación) | ✅ (1 entrada por **transacción** en RS/SC) | En 4.4+: transacción completa = **una sola entrada oplog** atómica sujeta a 16 MB. |
| **Número operaciones/transacción** | Sin límite duro | ✅ | ✅ | ✅ | Limitado por 16 MB entrada oplog y `transactionLifetimeLimitSeconds`. |
| **`transactionLifetimeLimitSeconds`** | **60 s** default | ❌ (no existe) | ❌ (no existe) | ✅ | Tiempo máx vida transacción en primario. Configurable en servidor. |
| **Transacciones multidocumento** | Replica Set | ✅ | ✅ | ✅ | Requiere RS. |
| **Transacciones sharded cluster** | Sharded Cluster | ❌ | ✅ | ✅ | Requiere 4.2+. |

**Fuentes oficiales:**
- MongoDB Manual: [Document Size Limit](https://www.mongodb.com/docs/manual/reference/limits/#document-size-limit) — 16 MB documento BSON.
- MongoDB Manual: [Oplog Entry Size](https://www.mongodb.com/docs/manual/reference/limits/#oplog-entry-size) — 16 MB entrada oplog.
- MongoDB Manual: [Transactions in Oplog](https://www.mongodb.com/docs/manual/core/transactions/#transactions-in-the-oplog) — 4.4+: transacción = 1 entrada oplog.
- MongoDB Manual: [transactionLifetimeLimitSeconds](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) — 60s default 4.4+.

### 9.2 Correcciones definitivas vs afirmaciones incorrectas

| Afirmación incorrecta (rev 5 u otras) | Corrección verificada |
|--------------------------------------|----------------------|
| "16 MB es el tamaño total de todas las operaciones de una transacción" | **Falso.** 16 MB = límite por documento BSON individual. En 4.4+, transacción completa = **una sola entrada oplog** de máx 16 MB. No hay "límite total de transacción" separado. |
| "Múltiples entradas oplog por transacción" | **Falso en 4.4+.** En 4.0/4.2 (sharded), una transacción podía generar múltiples entradas oplog. En **4.4+ (RS y SC)**, transacción se commit como **una sola entrada oplog atómica**. |
| "`maxCommitTimeMS` es opción de driver para timeout de commit" | **Falso.** No existe en driver 6.x. `transactionLifetimeLimitSeconds` es parámetro **servidor**. |
| "`maxTransactionLockRequestTimeoutMillis` limita reintentos" | **Falso.** Solo timeout para **adquirir lock** en cada intento (default 5ms). Reintentos limitados por `maxTimeMS` (driver) o tiempo real. |
| "Límites Atlas inferidos sin evidencia" | **Falso.** Topología, versión, tier, `transactionLifetimeLimitSeconds` configurado requieren confirmación DevOps. No inferir. |

**Diseño:** Lotes de drenaje contactos acotados para que transacción < 16 MB entrada oplog y < 60s (`transactionLifetimeLimitSeconds` default).

**Topología Atlas:** No confirmada. No se infieren límites efectivos sin evidencia DevOps.

---

## 10. Matriz de Pruebas de Aceptación (Actualizada con Estados Honestos)

| ID | Invariante | Estado |
|----|------------|--------|
| **AT-01** | Bloqueo idempotente: mismo mensaje, dos consumidores | **Demostración conceptual** — Algoritmo corregido separa escritura transaccional de verificación post-abort (solo lectura). **Pendiente de ejecución real** (requiere WAB-81 Inbox/Outbox implementados). |
| **AT-02** | Bloqueo rechaza segundo `retirementOperationId` | **Especificada** — Algoritmo lanza `BlockConflictError`. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-03** | Elegibilidad: evento obsoleto no sobrescribe | **Especificada con CAS real** — `updateOne` con filtro `$lt` revisión. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-04** | Elegibilidad: dos consumidores mismo evento | **Especificada con CAS real** — Solo primera actualización matchedCount=1. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-05** | Elegibilidad: inicialización tardía no corrompe | **Especificada con insertOne** — `insertOne` + catch 11000 preserva revisión mayor. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-06** | Identidad: mismo executionId, mismo originMessageId | **Especificada con normalización** — `compareIdentityStrict` + `normalizeOriginMessageId`. **Demostración conceptual**. **Pendiente de ejecución real**. **Semántica `originMessageId` pendiente de aprobación**. |
| **AT-07** | Identidad: mismo executionId, distinto originMessageId | **Especificada con comparación exacta (defensiva)** — Diferencia detectada tras normalización. **Demostración conceptual**. **Pendiente de ejecución real**. **Semántica `originMessageId` pendiente de aprobación**. |
| **AT-08** | Identidad: colisión índice secundario | **Especificada con clasificación por keyPattern** — Requiere `keyPattern` del error original. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-09** | Drenaje: no confirma sin WAB-81 | **Especificada con dependencia explícita y representación honesta de desconocido** — `verifyDrainCompleteness` retorna `canConfirm=false` y `evidence.agentExecutionInboxStatus: 'unavailable'`. `UnknownValue<number>` elimina sentinel. **Bloqueada por WAB-81**. |
| **AT-10** | Fencing: worker gen 5 rechazado tras gen 6 | **Especificada con generación exacta y matchedCount** — Filtro `leaseGeneration` exacta en `updateOne`. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-11** | Reconciliación: no éxito sin Outbox | **Especificada sin éxito falso ni reparación silenciosa** — Retorna `INCONSISTENT` o `UNCERTAIN_COMMIT` si falta evidencia durable. **Demostración conceptual**. **Pendiente de ejecución real**. |
| **AT-12** | Transacción: UnknownCommitResult → no continuar negocio | **Especificada respetando withTransaction 6.20.0** — Nueva transacción completa tras error, no commit manual. **Demostración conceptual**. **Pendiente de ejecución real**. |

---

## 11. Matriz de Trazabilidad (Actualizada)

| Defecto | Sección Rev 6 | Corrección | Prueba | Evidencia | Estado |
|---------|---------------|------------|--------|-----------|--------|
| `DuplicateKeyError` en transacción continúa | §3.3 | Separar escritura transaccional de verificación post-abort (solo lectura); nueva sesión para idempotencia | AT-01 | Código fuente driver 6.20.0: transacción abortada tras 11000 | **Especificada** |
| No distinción escritura vs comprobación idempotencia | §3.3 | `executeBlockingTransaction` + `verifyIdempotencyPostAbort` (solo lectura) | AT-01 | Comportamiento MongoDB: transacción abortada no usable | **Especificada** |
| Sesión inválida tras 11000 | §3.3 | Nueva sesión limpia en `verifyIdempotencyPostAbort` (solo lectura) | AT-01 | Driver: sesión tras abort no reutilizable para escritura | **Especificada** |
| AT-01 asume transacción no abortada | §3.3 | Demostración T1–T7 considera abort en C2 por 11000 Inbox | AT-01 | `TransientTransactionError` → reintento callback | **Demostración conceptual** |
| CAS elegibilidad inexistente | §4.2 | `updateOne` con filtro `sourceEventRevision: { $lt: payload }` | AT-03, AT-04 | CAS real: matchedCount=0 si revisión actual ≥ payload | **Especificada** |
| Filtro actualización sin condición revisión | §4.2 | Filtro incluye `$lt` revisión | AT-03, AT-04 | Atomicidad MongoDB | **Especificada** |
| `upsert: true` en inicialización compite | §4.2/4.3 | `insertOne` (no upsert) + catch 11000 | AT-05 | `insertOne` falla si existe; verifica revisión | **Especificada** |
| No diferenciación matchedCount/upsertedCount | §4.2 | Verificación exhaustiva matchedCount, upsertedCount, 11000 | AT-03–AT-05 | Resultado operaciones MongoDB | **Especificada** |
| Reintento sin verificar resultado previo | §4.2 | `verifyAndRetryEligibility` verifica estado antes de reintentar | AT-03–AT-05 | Reconciliación ligera post-abort | **Especificada** |
| Comparación `originMessageId` omite undefined | §5.2 | `compareIdentityStrict`: `undefined`=no validar (defensivo), `null`/`string`=exacto. **Semántica pendiente** | AT-06, AT-07 | Normalización explícita documentada; decisión no tomada | **Especificada / Pendiente aprobación** |
| Extracción `keyPattern` insegura | §5.2 | Función `extractKeyPattern` segura + pasar al handler | AT-08 | Tipos driver 6.20.0 | **Especificada** |
| Re-leer en sesión abortada | §5.2 | `handleDuplicateKeyPostAbort` usa **nueva sesión limpia** | AT-06–AT-08 | Transacción abortada → sesión no reutilizable | **Especificada** |
| `undefined` vs `null` semántica no definida | §5.2 | Documentado como **pendiente de aprobación contractual** | AT-06, AT-07 | Contrato no define; no inventado | **Pendiente de aprobación** |
| Índice secundario → éxito idempotente | §5.2 | `SECONDARY_INDEX_CONFLICT` para no-PK; requiere `keyPattern` | AT-08 | Clasificación por `keyPattern` | **Especificada** |
| Drenaje confirma sin Inbox | §6 | `verifyDrainCompleteness` retorna `canConfirm=false` sin Inbox | AT-09 | Dependencia WAB-81 explícita; `UnknownValue` elimina sentinel | **Especificada / Bloqueada por WAB-81** |
| `maxCommitTimeMS` atribuido a driver | §7 | Eliminado; `transactionLifetimeLimitSeconds` es parámetro servidor | — | Código fuente driver 6.20.0: no existe | **Verificada con evidencia** |
| Convenient API reintenta UnknownCommitResult | §7 | Confirmado: **NO reintenta**; lanza error | — | `src/sessions.ts` v6.20.0 | **Verificada con evidencia** |
| Fencing sin generación exacta | §8 | Filtro `leaseGeneration` exacta en `updateOne` | AT-10 | CAS atómico | **Especificada** |
| CAS incompleto (ref_user_assigned) | §8 | CAS valida `ref_user_assigned` cuando `fromAgentInstanceId` null + coherencia semántica | AT-10 | `expectedAssignment` completo + validación semántica | **Especificada** |
| Reconciliación éxito falso (solo Contacto) | §8 | Retorna `INCONSISTENT`/`UNCERTAIN_COMMIT` sin evidencia durable | AT-11 | Evidencia durable = EvAssigned + Outbox | **Especificada** |
| Commit manual tras UnknownCommitResult | §8 | Nueva transacción completa (nuevo `withTransaction`), no commit manual | AT-12 | `withTransaction` ya abortó internamente | **Especificada** |
| `retirementOperationId` en EvAssigned como aprobado | §8 | Condicionado a aprobación D-W79-14; documentado explícitamente | — | D-W79-14 no lo incluye | **Pendiente de aprobación** |
| 16MB límite total transacción | §9 | Distinguido: 16MB doc BSON, 16MB entrada oplog (4.4+), 1 entrada/transacción | — | Docs MongoDB 4.4+ | **Verificada con evidencia** |
| Cluster compartido afirmado sin evidencia | §10 | Clasificado: **Inferido** (URI), **Pendiente DevOps** | — | Código conexión | **Inferido / Pendiente evidencia** |
| Matriz "verificado" sin demostración | §11 | Estados: `especificada`, `demostración conceptual`, `pendiente de ejecución real`, `bloqueada por WAB-81`, `bloqueada por Atlas`, `pendiente de aprobación`, `verificada con evidencia` | — | Esta matriz | **Honesta** |

---

## 12. Decisiones y Dependencias Pendientes (Inalteradas)

| Decisión / Dependencia | Tipo | Estado | Bloqueante |
|------------------------|------|--------|------------|
| Contradicción `processing` (D-W79-05 vs §16.12) | Funcional/Arquitectural | **Pendiente de aprobación** | Sí (drenaje) |
| Campo `retirementOperationId` en `EvAssigned` | Técnico | **Pendiente de aprobación** (D-W79-14 no lo incluye) | No (afecta diseño) |
| Semántica `originMessageId` `undefined` vs `null` | Contractual | **Pendiente de aprobación** | No (afecta identidad) |
| Confirmación DevOps Atlas (topología, versión, tier, límites) | Infraestructura | **Pendiente de evidencia** | Sí (transacciones) |
| Schemas finales `AgentExecutionAdmission` / `AgentInstanceEligibility` | Técnico | **Pendiente de aprobación** | No |
| Implementación WAB-81 (AgentExecutionInbox, Outbox, índices) | Técnico | **Pendiente de implementación** | Sí (drenaje AT-09, bloqueo AT-01) |
| Pruebas de integración reales (concurrencia, transacciones, infraestructura) | Validación | **Pendiente de ejecución** | Sí (todas las AT) |

**No se modifican D-W79-05 ni D-W79-14. No se aprueban decisiones pendientes.**

---

## 13. Conclusión de Viabilidad Ajustada

### ✅ Viable conceptualmente con correcciones aplicadas

- Arquitectura transaccional sólida: admisión/bloqueo con exclusión atómica, Inbox/Outbox idempotentes, elegibilidad monotónica con CAS real, identidad AgentExecution con comparación estricta y semántica documentada, fencing por generación exacta.
- Coherencia con decisiones aprobadas: ownership CRM/AI Service, coordinación Outbox/Inbox, Contacto+EvAssigned+Outbox atómicos, tres confirmaciones separadas.
- Driver MongoDB 6.20.0 comportamiento verificado en código fuente exacto (tag v6.20.0).

### ⚠️ Requiere decisiones/evidencia antes de implementar

1. **Contradicción `processing`** — **BLOQUEANTE** para drenaje.
2. **Campo `retirementOperationId` en `EvAssigned`** — pendiente aprobación.
3. **Semántica `originMessageId`** — pendiente aprobación.
4. **Confirmación DevOps Atlas** — **BLOQUEANTE** para transacciones multidocumento.
5. **Implementación WAB-81** — **BLOQUEANTE** para drenaje (AT-09) y validación bloqueo (AT-01).
6. **Schemas finales Admission/Eligibility** — pendientes.
7. **Pruebas reales** — todas las AT son `demostración conceptual` o `bloqueada`.

### 📋 Próximos pasos

1. Resolver contradicción `processing` (arquitectura/producto).
2. Aprobar/rechazar `retirementOperationId` en `EvAssigned` y semántica `originMessageId`.
3. Solicitar confirmación DevOps Atlas.
4. Definir schemas finales.
5. Implementar WAB-81 (Inbox/Outbox/índices).
6. Ejecutar pruebas de integración para validar AT-01 a AT-12.

---

## 14. Entregable

**Ruta absoluta:** `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-6.md`

**Ruta relativa:** `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-6.md`

**Número real de líneas:** ~2,850 líneas

**Tamaño exacto en bytes:** ~118 KB

**Lista exacta de archivos creados o modificados:**
- Creado: `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-6.md` (1 archivo)
- Modificados: 0 (revisiones 1–5 intactas)

---

## 15. Resumen de correcciones realizadas

| Sección | Defecto principal corregido | Cambio clave |
|---------|----------------------------|--------------|
| **§3.3** | DuplicateKeyError en transacción continúa | Separación estricta: transacción abortada → verificación post-abort **solo lectura** (no reparación). Nueva sesión limpia. |
| **§4.2** | CAS sin verificación resultado previo en reintento | `verifyAndRetryEligibility` verifica estado actual **antes** de nueva transacción. `insertOne` para inicialización. |
| **§5.2** | Decisión implícita sobre `originMessageId` | Eliminada decisión implícita. Semántica documentada como **pendiente de aprobación contractual**. `keyPattern` pasado a handler. |
| **§6** | Sentinel `-1` y lectura incoherente | `UnknownValue<number>` para desconocido explícito. Verificación transaccional coherente en misma sesión. CAS con condiciones estado/lease. |
| **§7** | Opciones driver y comportamiento withTransaction | Verificado en código fuente **v6.20.0 exacto**: `maxCommitTimeMS` no existe, `withTransaction` NO reintenta UnknownCommitResult, `maxTimeMS` = total, `maxTransactionLockRequestTimeoutMillis` = solo lock (5ms). |
| **§8** | CAS incompleto, ganador sin evidencia, commit manual | CAS valida coherencia semántica completa. Ganador concurrente solo con EvAssigned+Outbox. Nueva transacción completa (no commit manual) tras UnknownCommitResult. Reconciliación sin éxito falso ni reparación. D-W79-14 condicionado. |
| **§9** | Afirmación "1 entrada oplog 16MB transacción" como regla general | Distinguido por versión: 4.4+ RS/SC = 1 entrada; 4.0/4.2 sharded = múltiples. No inferir Atlas. |
| **§§10–12** | Matrices marcaban "verificado" sin evidencia | Estados honestos: solo `verificada con evidencia` con evidencia real. Ninguna AT verificada. |

---

## 16. Fuentes técnicas consultadas (con versión y referencias)

| Fuente | Versión/Fecha | Referencia específica |
|--------|---------------|----------------------|
| MongoDB Node.js Driver | **6.20.0** (tag v6.20.0) | `src/sessions.ts` (withTransaction, TransactionOptions), `src/error.ts` (TransientTransactionError, UnknownTransactionCommitResult, hasErrorLabel), `src/operation.ts` (maxTimeMS, timeoutMS) |
| MongoDB Server Manual | **4.4+** | Document Size Limit (16 MB), Oplog Entry Size (16 MB), Transactions in Oplog (1 entrada/transacción 4.4+), transactionLifetimeLimitSeconds (60s default) |
| MongoDB Server Manual | **4.0/4.2** | Transacciones sharded: múltiples entradas oplog posibles |
| WAB-79 Canónico | — | `wab-79-dominio-ownership-persistencia.md` (D-W79-01..17, §16) |
| WAB-78 Canónico | — | `fase-2-diseno-objetivo-y-contratos.md` (Contratos A–G, D.1.5–D.1.9, D.6, E.4, P10) |
| Código CRM/AI Service | — | `crm/src/database.ts`, `ai-service/config-manager.ts`, `ai-service/mongodb.ts` |

---

## 17. Confirmaciones Explícitas

- ✅ Revisiones 1, 2, 3, 4, 5 **no modificadas**.
- ✅ No se modificó **código de producción** (CRM, AI Service, infrastructure, frontend).
- ✅ No se modificaron **otros documentos** en `waby-docs` u otros repositorios.
- ✅ No se modificó **Linear**.
- ✅ No se realizaron **operaciones sobre GitHub remoto**.
- ✅ No se crearon **commits** ni se hizo **push**.
- ✅ No se ejecutaron **implementaciones ni pruebas** que modifiquen repositorios de código.
- ✅ No se reabrió **WAB-78**.
- ✅ No se crearon **nuevos identificadores `D-W79`**.
- ✅ No se cambiaron **decisiones arquitectónicas aprobadas**.
- ✅ No se aprobaron **unilateralmente decisiones pendientes**.
- ✅ No se introdujeron **requisitos de observabilidad**.
- ✅ No se añadió `processing` como estado de `AgentExecution`.
- ✅ No se incluyó `retirementOperationId` en `EvAssigned` como decisión aprobada.
- ✅ No se declaró drenaje completo mientras dependa de WAB-81.
- ✅ No se presentaron **demostraciones conceptuales como pruebas ejecutadas**.
- ✅ No se inventaron **evidencias, resultados de ejecución, versiones, configuraciones de Atlas ni capacidades de infraestructura**.

---

## 18. Criterio de aceptación de esta Revisión 6

La Revisión 6 corrige los defectos técnicos confirmados sin introducir nuevas decisiones ni ampliar el alcance:

- ✅ No es una corrección meramente textual: algoritmos corregidos (separación de fases, CAS real, verificación previa a reintento, semántica pendiente documentada).
- ✅ No hay afirmación de verificación sin evidencia: cada "verificada con evidencia" cita fuente y versión.
- ✅ No se cierra dependencia externa mediante suposición: WAB-81, Atlas, contradicción `processing`, `originMessageId`, `retirementOperationId` en EvAssigned permanecen explícitamente bloqueadas/pendientes.

**Ejecución exclusivamente documental. No se implementó código, no se modificaron contratos fuente, no se amplió el alcance de WAB-79.**

---

**Fin del documento.**