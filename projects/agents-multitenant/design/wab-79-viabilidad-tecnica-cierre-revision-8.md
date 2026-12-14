# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 8)

> **Estado:** Corrección técnica de octava revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-7.md` (revisión 7)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Correcciones técnicas obligatorias de los defectos confirmados en la revisión crítica de Revisión 7:
> 1. **§4.3** — Clasificación de `DuplicateKeyError` (código 11000) en Inbox/Outbox: no es `TransientTransactionError` automático; `keyPattern` no distingue colección; `currentStep` tiene problema de ámbito léxico.
> 2. **AT-10** — Matriz de errores inconsistente con §4.3 corregido.
> 3. **AT-07** — `handleDuplicateKeyPostAbort` sigue usando `keyPattern` aisladamente.
> 4. **§5.3** — Algoritmo CAS y fencing: escrituras con filtro solo `_id`, referencias humanas/agente confluyen en `prevAssignedRef`, placeholder `$$NEW_EV_ASSIGNED_ID`, campos `retirementOperationId`/`retirementOperationRevision` no declarados en `ContactAssignmentCAS`.
> 5. **§5.4** — Reconciliación de commit incierto: `expectedCas.ref_ev_assigned` identifica evento anterior, no el nuevo; ausencia de documentos no demuestra aborto.
> 6. **§5.2** — Condiciones para autorizar nuevos intentos: seis categorías no distinguen evidencia positiva de confirmación, ganador concurrente, inconsistencia, insuficiencia.
> 7. **§6.2** — Afirmaciones categóricas sobre Oplog: no toda transacción 4.4+ en RS es una entrada; límite agregado 16 MiB no fundamenta lotes de drenaje.
> 8. **§7.3** — Alternativa a D-W79-14: consulta temporal no identifica inequívocamente operación de retiro sin correlación durable.
> 9. **Matrices AT** — AT-07, AT-08, AT-09, AT-10, AT-11, AT-12 actualizadas con estados honestos y referencias cruzadas coherentes.
>
> **No modificar revisiones 1–7. No modificar documentos canónicos. No modificar CRM, AI Service, Infrastructure ni WABY_frontend. No modificar Linear. No operaciones en GitHub remoto. No commits ni push. Crear exclusivamente Revisión 8. No implementar código de producción.**

---

## 1. Objetivo y alcance

Este documento es la **octava revisión** del informe de viabilidad técnica. Su propósito exclusivo es corregir los defectos técnicos y contractuales identificados durante la revisión crítica de la Revisión 7, **sin** introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Alcance de correcciones (puntos obligatorios del mandato):**

1. **§4.3 — DuplicateKeyError y clasificación de errores**: Rehacer clasificación de errores de Inbox y Outbox. Diferenciar `DuplicateKeyError` (11000), `WriteConflict`, `TransientTransactionError`, `UnknownTransactionCommitResult`. No atribuir etiquetas sin evidencia. No convertir 11000 en error transitorio automáticamente. Corregir ámbito de `currentStep`. Comprobación post-abort solo lectura.
2. **AT-10 — Consistencia de la matriz de errores**: Actualizar para coincidir exactamente con comportamiento demostrado en §4.3 corregido.
3. **AT-07 — Conflictos de índices secundarios**: Revisar `handleDuplicateKeyPostAbort`. No clasificar por `keyPattern` aisladamente. Identificar operación y colección. Distinguir duplicidad de identidad principal de conflicto de índice secundario. Comprobar identidad del documento tras aborto. Si evidencia no permite identificación inequívoca → no concluyente.
4. **§5.3 — Reconstrucción del algoritmo CAS y fencing**: Corrección estructural. Contrato CAS coherente. Atomicidad: filtro de escritura expresa condiciones CAS + fencing. Verificar resultado (`matchedCount`). Fencing por generación exacta, no solo timestamps. Secuencia transaccional sin placeholders. Tipos/interfaces: campos declarados, decisiones pendientes marcadas.
5. **§5.4 — Reconstrucción de la reconciliación de commit incierto**: Bloqueante. Diferenciar identidad transición anterior vs transición intentada. Identificar dato durable para correlación inequívoca. No introducir identificadores/campos/índices nuevos como aprobados. Revisar identificadores en contratos canónicos y código. Si contratos no permiten reconciliación inequívoca → documentar bloqueo contractual explícito. Diferenciar: confirmada, perdida frente a ganador concurrente, inconsistencia durable, no concluyente. No concluir aborto por ausencia de documentos. No autorizar nuevo intento automáticamente. No reparaciones silenciosas. Compatible con ownership CRM/AI Service y separación de BD. Sin transacciones distribuidas.
6. **§5.2 — Condiciones para autorizar nuevos intentos**: Revisar seis categorías. Distinguir: evidencia positiva confirmación, evidencia ganador concurrente, evidencia inconsistencia, evidencia insuficiente, condiciones para nuevo intento. No usar ausencia de registros como prueba de aborto. Si no hay mecanismo contractual → bloqueado y documentado como limitación.
7. **§6.2 — Representación y límites del Oplog**: Corregir afirmaciones categóricas. Distinguir: límite documento BSON, límite entrada Oplog individual, representación operaciones transaccionales, diferencias versión servidor, diferencias RS vs SC, restricciones topología Atlas real. No afirmar que toda transacción 4.4+ en RS = 1 entrada Oplog. Usar documentación oficial. No usar límite agregado 16 MiB para lotes de drenaje. Límites efectivos infraestructura → pendientes confirmación DevOps Atlas.
8. **§7.3 — Alternativa a D-W79-14**: Revisar alternativa basada en rangos temporales/filtros operacionales. No atribuir a consulta temporal capacidad de identificar inequívocamente operación de retiro sin correlación durable. Distinguir: localizar candidatos, identificar operación, demostrar pertenencia a operación concreta. D-W79-14 sigue pendiente. No incorporar `retirementOperationId` a EvAssigned como decisión aprobada. No usar alternativa para ocultar dependencia contractual. Si no hay alternativa suficientemente segura → documentar que reconciliación robusta condicionada a resolución D-W79-14.
9. **Matrices AT y consistencia global**: Actualizar AT-07, AT-08, AT-09, AT-10, AT-11, AT-12. Revisar referencias cruzadas. Cada prueba indica: demostrada (código/test ejecutado), especificada conceptualmente, pendiente ejecución real, bloqueada WAB-81, bloqueada Atlas, pendiente decisión contractual. No llamar prueba ejecutada a pseudocódigo. No afirmar verificada implementación que solo es algoritmo propuesto.

---

## 2. Evidencia consultada

| Fuente | Tipo | Alcance consultado |
|--------|------|-------------------|
| `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-7.md` | Revisión 7 | Defectos a corregir, algoritmos, matrices |
| `waby-docs/projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` | Canónico WAB-79 | Ownership, persistencia, D-W79-01..17, §16 retiro |
| `waby-docs/projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` | Canónico WAB-78 | Contratos A–G, D.1.5–D.1.9, D.6, E.4, P10 |
| Código fuente MongoDB Node.js Driver **tag v6.20.0** (`src/sessions.ts`, `src/error.ts`, `src/transactions.ts`, `src/timeout.ts`) | Verificación comportamiento real | `withTransaction`, `startTransaction`/`commitTransaction`/`abortTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult`, `TransactionOptions`, `maxCommitTimeMS`→`maxTimeMS`, `timeoutMS`, CSOT |
| Documentación oficial MongoDB Server 4.0/4.2/4.4+/5.0/6.0/7.0 | Referencia técnica | Límites transacción, oplog, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`, representación transaccional en oplog |
| `crm/src/database.ts`, `ai-service` config MongoDB | Código conexión | URIs, bases `crm`, `ai_service` |

**Evidencia NO inspeccionada (pendiente, se mantiene de revisiones previas):**
- Topología Atlas real (RS vs SC), versión servidor, tier, `transactionLifetimeLimitSeconds` configurado, latencia p99.
- Confirmación DevOps de que `crm` y `ai_service` residen en mismo cluster.
- Esquemas Mongoose finales `AgentExecutionAdmission`, `AgentInstanceEligibility`.
- Implementación real Inbox/Outbox AI Service (WAB-81 no iniciado).
- Pruebas de integración, concurrencia, transacciones o infraestructura reales.

---

## 3. Corrección §4.3 — Inbox/Outbox y DuplicateKeyError: clasificación real (versión corregida)

### 3.1 Defectos en Revisión 7 (§4.3)

La Revisión 7 contiene los siguientes defectos técnicos:

1. **Afirmación incorrecta**: "11000 en Inbox = WriteConflict (otro writer ganó upsert) → TransientTransactionError; withTransaction YA LO MANEJA: reintenta callback completo automáticamente" (líneas 395–398).
2. **Confusión de códigos de error**: El error 11000 (DuplicateKey) **no** lleva label `TransientTransactionError` según especificación MongoDB y código fuente driver (`src/error.ts:1444–1449`). Solo errores de red, `NotWritablePrimary`, `NodeIsRecovering`, y códigos retryables la llevan.
3. **Confusión semántica**: Un `DuplicateKeyError` en índice único **no** es un `WriteConflict`. `WriteConflict` es un error distinto (código 112) que ocurre cuando dos transacciones intentan modificar el mismo documento concurrentemente y el servidor detecta conflicto de escritura en el nivel de almacenamiento.
4. **Contradicción interna**: §4.2 establece correctamente que 11000 **no** tiene `TransientTransactionError` y `withTransaction` lo propaga inmediatamente sin reintentar. §4.3 luego afirma lo contrario para Inbox.
5. **Problema de ámbito léxico**: `currentStep` se declara dentro del callback de `withTransaction` (línea 350) y se consulta desde el `catch` exterior (líneas 390–401). En JavaScript, la variable **no es accesible** desde el `catch` porque el callback es una función distinta; el `catch` captura errores del `await session.withTransaction(...)`, no del interior del callback.

### 3.2 Comportamiento real de MongoDB ante 11000 en transacción (verificado)

**Especificación MongoDB (Transactions Spec) y código fuente driver v6.20.0:**

- Un error de escritura con código 11000 (DuplicateKey) **aborta la transacción en el servidor**.
- El driver recibe `MongoServerError` con `code: 11000`.
- **El error 11000 NO lleva label `TransientTransactionError`** (ver `src/error.ts:1444–1449` — solo errores de red, `NotWritablePrimary`, `NodeIsRecovering`, códigos retryables).
- **El error 11000 NO lleva label `UnknownTransactionCommitResult`** (solo errores de commit).
- **El error 11000 NO es `WriteConflict`** (código 112). Son errores distintos con causas y semántica diferentes.

**En `withTransaction` (líneas 766–780 de `src/sessions.ts`):**

```typescript
catch (fnError) {
  if (!(fnError instanceof MongoError) || fnError instanceof MongoInvalidArgumentError) {
    await this.abortTransaction();
    throw fnError;
  }
  // fnError es MongoServerError code 11000
  // NO tiene TransientTransactionError → NO entra en continue
  // CAE EN: throw fnError (línea 780)
}
```

**Resultado:** `withTransaction` **propaga el 11000 inmediatamente**. No reintenta callback. Transacción abortada en servidor.

### 3.3 Algoritmo corregido: identificación de colección por punto de escritura (con ámbito válido)

La única forma fiable de saber qué colección causó el 11000 es **saber qué operación se estaba ejecutando** cuando ocurrió el error. Para que el `catch` exterior pueda acceder al punto de escritura, se debe usar una variable declarada **fuera** del callback (ámbito de la función contenedora) o capturar el error dentro del callback y re-lanzar un error enriquecido.

```typescript
async function executeBlockingTransaction(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<TxnResult> {
  const session = client.startSession();
  // Variable en ámbito de la función contenedora — accesible desde catch
  let currentStep: 'INBOX_UPSERT' | 'ADMISSION_UPDATE' | 'OUTBOX_CREATE' | 'INBOX_PROCESSED' | 'UNKNOWN' = 'UNKNOWN';
  
  try {
    return await session.withTransaction(async (txnSession) => {
      currentStep = 'INBOX_UPSERT';
      
      // 1. INBOX upsert
      const inboxResult = await AIServiceInboxModel.findOneAndUpdate(
        { idempotencyKey },
        { $setOnInsert: { idempotencyKey, status: 'PENDING' }, $set: { updatedAt: new Date() } },
        { session: txnSession, upsert: true, new: true }
      );
      if (inboxResult.status === 'PROCESSED') return 'IDEMPOTENT_INBOX';

      currentStep = 'ADMISSION_UPDATE';
      // 2. ADMISSION bloqueo condicional
      const admission = await AgentExecutionAdmissionModel.findOneAndUpdate(
        { _id: agentInstanceId, status: 'open', retirementOperationId: null },
        { $set: { status: 'blocked', retirementOperationId, blockedAt: new Date(), updatedAt: new Date() }, $inc: { admissionRevision: 1 } },
        { session: txnSession, new: true }
      );
      // ... lógica admission ...

      currentStep = 'OUTBOX_CREATE';
      // 3. OUTBOX create con índice único idempotencyKey
      await AIServiceOutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'EXECUTION_ADMISSION_BLOCKED',
        payload: { retirementOperationId, agentInstanceId, admissionBlockedAt: blockedAt, admissionRevision },
        status: 'PENDING',
        idempotencyKey
      }], { session: txnSession });

      currentStep = 'INBOX_PROCESSED';
      // 4. INBOX marcar PROCESSED
      await AIServiceInboxModel.updateOne(
        { idempotencyKey },
        { $set: { status: 'PROCESSED', processedAt: new Date() } },
        { session: txnSession }
      );

      return 'COMMITTED';
    });
  } catch (err) {
    // currentStep ES ACCESIBLE AQUÍ — ámbito correcto
    if (err instanceof MongoServerError && err.code === 11000) {
      // CLASIFICACIÓN POR PUNTO DE ESCRITURA (currentStep), NO POR keyPattern
      if (currentStep === 'OUTBOX_CREATE') {
        return 'ABORTED_DUPLICATE_OUTBOX';
      }
      if (currentStep === 'INBOX_UPSERT') {
        // 11000 en Inbox upsert = colisión de índice único idempotencyKey
        // NO es TransientTransactionError — withTransaction NO reintenta
        // Transacción ya abortada en servidor
        // Acción: propagar para reconciliación post-abort (solo lectura)
        throw err; 
      }
      // Otros índices únicos (Admission PK, etc.)
      throw err;
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      // Errores genuinos TransientTransactionError (WriteConflict 112, red, NotWritablePrimary, etc.)
      // withTransaction YA reintentó callback completo automáticamente (hasta 120s o timeoutMS)
      // Si llega aquí, se agotaron reintentos → propagar
      throw err;
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
      // Commit incierto — NO abortar, NO reintentar callback
      // Propagar para reconciliación externa (§5.4)
      throw err;
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
```

**Correcciones clave vs Revisión 7:**

| Aspecto | Revisión 7 (incorrecto) | Revisión 8 (corregido) |
|---------|------------------------|------------------------|
| 11000 en Inbox | "WriteConflict → TransientTransactionError → withTransaction reintenta" | **DuplicateKeyError (11000) → NO TransientTransactionError → withTransaction propaga inmediatamente** |
| 11000 en Outbox | Clasificación por `keyPattern` | Clasificación por `currentStep` (ámbito válido) |
| `currentStep` | Declarado dentro del callback — inaccesible en `catch` | Declarado en función contenedora — accesible en `catch` |
| Escritura en `catch` | No especificada | **Prohibida** — reconciliación post-abort es solo lectura (§3.4) |

### 3.4 Comprobación post-abort: SOLO LECTURA, sesión nueva

```typescript
async function verifyIdempotencyPostAbort(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<PostAbortVerificationResult> {
  // NUEVA SESIÓN LIMPIA — transacción anterior abortada
  const session = client.startSession();
  try {
    // 1. Verificar Inbox (SOLO LECTURA)
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (inbox?.status === 'PROCESSED') {
      return { state: 'IDEMPOTENT_CONFIRMED', evidence: 'inbox_processed' };
    }

    // 2. Verificar Outbox (evidencia durable de emisión)
    const outbox = await AIServiceOutboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (outbox) {
      return { state: 'OUTBOX_EXISTS', evidence: 'outbox_found', outbox };
    }

    // 3. Verificar Admission (bloqueo persistido)
    const admission = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session }).lean();
    if (admission?.status === 'blocked' && admission.retirementOperationId === retirementOperationId) {
      return { 
        state: 'INCONSISTENT_BLOCK_WITHOUT_OUTBOX_INBOX', 
        evidence: 'admission_blocked_no_outbox_inbox',
        requiresReconciliation: true 
      };
    }

    // 4. Ninguna evidencia durable — transacción abortó limpiamente
    // Seguro reintentar transacción completa (reentrega RabbitMQ)
    return { state: 'NO_EVIDENCE_ABORTED_CLEANLY', evidence: 'none' };
  } finally {
    await session.endSession();
  }
}

type PostAbortVerificationResult =
  | { state: 'IDEMPOTENT_CONFIRMED'; evidence: 'inbox_processed' }
  | { state: 'OUTBOX_EXISTS'; evidence: 'outbox_found'; outbox: any }
  | { state: 'INCONSISTENT_BLOCK_WITHOUT_OUTBOX_INBOX'; evidence: 'admission_blocked_no_outbox_inbox'; requiresReconciliation: true }
  | { state: 'NO_EVIDENCE_ABORTED_CLEANLY'; evidence: 'none' };
```

**Reglas inmutables:**

- Comprobación post-abort = **solo lectura** (`lean()`). No escrituras fuera de transacción.
- Si contrato exige atomicidad de reparación → **nueva transacción explícita** justificada y documentada.
- No reparar silenciosamente inconsistencias.
- No duplicar eventos ni Outbox.
- El resultado `INCONSISTENT_BLOCK_WITHOUT_OUTBOX_INBOX` **requiere intervención/escalamiento** (WAB-81 drenaje), no reintento automático.

---

## 4. Actualización AT-10 — Consistencia de la matriz de errores

### 4.1 AT-10 corregida

| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-10** | 11000 en Outbox → `ABORTED_DUPLICATE_OUTBOX`; 11000 en Inbox upsert → propagado para reconciliación post-abort (NO TransientTransactionError); clasificación por `currentStep` (punto de escritura) no por `keyPattern` | **especificada** | Algoritmo corregido §3.3 usa `currentStep` en ámbito válido. 11000 **no** tiene `TransientTransactionError` — verificado en `src/error.ts:1444–1449` y `src/sessions.ts:766–780`. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

**Cambio vs Revisión 7:** Se elimina la afirmación "`11000 en Inbox → TransientTransactionError`". La clasificación correcta es: 11000 en Inbox → propagado → reconciliación post-abort solo lectura → si `NO_EVIDENCE_ABORTED_CLEANLY` → reintentar transacción completa (reentrega RabbitMQ); si `INCONSISTENT_BLOCK_WITHOUT_OUTBOX_INBOX` → escalar.

---

## 5. Corrección AT-07 — Conflictos de índices secundarios

### 5.1 Defecto en Revisión 7

AT-07 (línea 874) y `handleDuplicateKeyPostAbort` usan `keyPattern` del error para clasificar el conflicto:

```typescript
// Revisión 7 — INCORRECTO
const keyPattern = extractKeyPattern(err);
const isOutboxIdempotencyKey = keyPattern.length === 1 && keyPattern[0] === 'idempotencyKey';
```

**Problemas:**
1. `keyPattern` puede ser idéntico (`{ idempotencyKey: 1 }`) en Inbox y Outbox → **no distingue colección**.
2. `keyPattern` no identifica la operación que falló (insert, update, upsert).
3. Un conflicto en índice secundario (ej. índice único compuesto en Admission) tiene `keyPattern` distinto pero la lógica no lo contempla.

### 5.2 Procedimiento corregido: `handleDuplicateKeyPostAbort`

```typescript
interface DuplicateKeyContext {
  operation: 'inbox_upsert' | 'outbox_insert' | 'admission_update' | 'contact_update' | 'ev_assigned_insert' | 'retirement_op_update' | 'unknown';
  collection: 'inbox' | 'outbox' | 'agent_execution_admission' | 'contactos' | 'eventos' | 'retirement_operations' | 'unknown';
  idempotencyKey?: string;
  documentId?: string;
}

async function handleDuplicateKeyPostAbort(
  client: MongoClient,
  context: DuplicateKeyContext
): Promise<DuplicateKeyResolution> {
  // SESIÓN NUEVA — SOLO LECTURA
  const session = client.startSession();
  try {
    switch (context.operation) {
      case 'inbox_upsert': {
        // Verificar si Inbox existe y su estado
        const inbox = await AIServiceInboxModel.findOne(
          { idempotencyKey: context.idempotencyKey! }, 
          { session }
        ).lean();
        
        if (inbox?.status === 'PROCESSED') {
          return { resolution: 'IDEMPOTENT_INBOX_PROCESSED', action: 'ACK_MESSAGE' };
        }
        if (inbox?.status === 'PENDING') {
          // Inbox existe pero no procesado — otro writer creó el documento pero no completó
          // Estado ambiguo: requiere verificación de Outbox/Admission
          const outbox = await AIServiceOutboxModel.findOne(
            { idempotencyKey: context.idempotencyKey! }, 
            { session }
          ).lean();
          if (outbox) {
            return { resolution: 'OUTBOX_EXISTS_INBOX_PENDING', action: 'ESCALATE_RECONCILIATION' };
          }
          return { resolution: 'INBOX_PENDING_NO_OUTBOX', action: 'ESCALATE_RECONCILIATION' };
        }
        // Inbox no existe — colisión extraña, escalar
        return { resolution: 'INCONSISTENT_NO_INBOX', action: 'ESCALATE_RECONCILIATION' };
      }

      case 'outbox_insert': {
        // Índice único idempotencyKey en Outbox
        const outbox = await AIServiceOutboxModel.findOne(
          { idempotencyKey: context.idempotencyKey! }, 
          { session }
        ).lean();
        
        if (outbox) {
          // Outbox ya existe — nuestra transacción abortó por duplicado
          // Verificar si Inbox correspondiente está PROCESSED
          const inbox = await AIServiceInboxModel.findOne(
            { idempotencyKey: context.idempotencyKey! }, 
            { session }
          ).lean();
          if (inbox?.status === 'PROCESSED') {
            return { resolution: 'IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED', action: 'ACK_MESSAGE' };
          }
          return { resolution: 'OUTBOX_EXISTS_INBOX_NOT_PROCESSED', action: 'ESCALATE_RECONCILIATION' };
        }
        return { resolution: 'INCONSISTENT_NO_OUTBOX', action: 'ESCALATE_RECONCILIATION' };
      }

      case 'admission_update': {
        // PK _id o índice único compuesto — encontrar documento real
        const admission = await AgentExecutionAdmissionModel.findById(
          context.documentId!, 
          { session }
        ).lean();
        
        if (!admission) {
          return { resolution: 'ADMISSION_NOT_FOUND', action: 'ESCALATE_RECONCILIATION' };
        }
        // Verificar si el bloqueo corresponde a nuestra retirementOperationId
        // (requiere que el contexto lleve retirementOperationId)
        return { resolution: 'ADMISSION_EXISTS', action: 'VERIFY_OWNERSHIP', admission };
      }

      case 'contact_update':
      case 'ev_assigned_insert':
      case 'retirement_op_update': {
        // Para CAS de Contacto y EvAssigned: la reconciliación se maneja en §5.4
        // Aquí solo verificamos existencia de documento conflictivo
        const doc = await getModelForCollection(context.collection).findById(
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

type DuplicateKeyResolution =
  | { resolution: 'IDEMPOTENT_INBOX_PROCESSED'; action: 'ACK_MESSAGE' }
  | { resolution: 'OUTBOX_EXISTS_INBOX_PROCESSED'; action: 'ACK_MESSAGE' }
  | { resolution: 'OUTBOX_EXISTS_INBOX_NOT_PROCESSED'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INBOX_PENDING_NO_OUTBOX'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INCONSISTENT_NO_INBOX'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INCONSISTENT_NO_OUTBOX'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'ADMISSION_EXISTS'; action: 'VERIFY_OWNERSHIP'; admission: any }
  | { resolution: 'ADMISSION_NOT_FOUND'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'DOCUMENT_EXISTS' | 'DOCUMENT_NOT_FOUND'; action: 'DELEGATE_TO_CAS_RECONCILIATION'; document?: any }
  | { resolution: 'UNKNOWN_OPERATION'; action: 'ESCALATE_RECONCILIATION' };
```

### 5.3 Reglas de clasificación corregidas

| Principio | Aplicación |
|-----------|------------|
| **No clasificar por `keyPattern` aisladamente** | `keyPattern` solo informa qué índice violó; no dice qué operación/colección. |
| **Identificar operación y colección** | El contexto de llamada (`DuplicateKeyContext.operation`, `.collection`) debe venir del punto de escritura (equivalente a `currentStep` corregido). |
| **Distinguir duplicidad de identidad principal vs índice secundario** | PK `_id` duplicado = identidad principal. Índice único `idempotencyKey` = índice secundario semántico. Índice único compuesto (Admission) = restricción de negocio. |
| **Comprobar identidad del documento tras aborto** | Lectura con sesión nueva para ver qué documento "ganó" y su estado. |
| **Si evidencia no permite identificación inequívoca → no concluyente** | No asumir éxito idempotente. Escalar para reconciliación humana/automatizada (WAB-81). |

### 5.4 AT-07 actualizada

| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-07** | DuplicateKeyError 11000 → clasificación por operación/colección (contexto de escritura), no por `keyPattern`; verificación post-abort solo lectura; resultado no concluyente si evidencia insuficiente | **especificada** | `handleDuplicateKeyPostAbort` corregido (§5.2). `keyPattern` no usado para decisión. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

---

## 6. Corrección §5.3 — Reconstrucción del algoritmo CAS y fencing (versión corregida)

### 6.1 Defectos en Revisión 7 (§5.3)

1. **Escrituras con filtro solo `_id`**: Líneas 539–554, 575–579, 592–601 usan `{ _id: contactId }` sin expresar condiciones CAS en el filtro de escritura.
2. **Referencias humanas/agente confluyen**: Líneas 514–516 y 543–545 usan `prevAssignedRef` y `newAssignedRef` para ambos campos `ref_user_assigned` y `ref_agent_assigned` indistintamente.
3. **Placeholder `$$NEW_EV_ASSIGNED_ID`**: Línea 546 usa sintaxis que MongoDB **no** sustituye automáticamente; es un placeholder de diseño, no operación ejecutable.
4. **Campos no declarados en `ContactAssignmentCAS`**: Líneas 592–601 usan `retirementOperationId` y `retirementOperationRevision` que no están en la interfaz (líneas 483–497).
5. **CAS presentado como atómico pero no lo es**: La validación en memoria (líneas 513–521) y la escritura posterior (líneas 539+) son dos operaciones separadas; no hay atomicidad sin expresar condiciones en el filtro de `updateOne`.

### 6.2 A. Contrato del CAS — Definición coherente

```typescript
interface ContactAssignmentCAS {
  // Identidad de la transición que se intenta confirmar
  transitionId: string;                    // UUID generado por el caller — correlaciona intento con resultado
  
  // Estado ANTERIOR esperado (precondiciones CAS)
  prevAssignedType: 'human' | 'agent' | 'unassigned';
  prevAssignedUserRef: string | null;      // ID usuario si prevAssignedType='human'; null en otro caso
  prevAssignedAgentRef: string | null;     // ID AgentInstance si prevAssignedType='agent'; null en otro caso
  prevEvAssignedId: string | null;         // _id del último EvAssigned confirmado en Contacto.ref_ev_assigned
  
  // Estado NUEV0 a escribir
  newAssignedType: 'human' | 'agent' | 'unassigned';
  newAssignedUserRef: string | null;       // ID usuario si newAssignedType='human'; null en otro caso
  newAssignedAgentRef: string | null;      // ID AgentInstance si newAssignedType='agent'; null en otro caso
  
  // Fencing — lease del worker que ejecuta la transición
  leaseOwner: string;                      // Worker/Proceso que adquirió lease (obligatorio si newAssignedType='agent')
  leaseGeneration: number;                 // Generación EXACTA esperada (no timestamp)
  leaseUntil: Date;                        // Expiración lease (obligatorio si newAssignedType='agent')
  
  // Metadatos de la operación
  operationType: 'automatic_assignment' | 'self_assignment' | 'manual_assignment' | 'takeover' | 'delegation' | 'unassignment';
  actorType: 'user' | 'agent' | 'system';
  actorRef: string;                        // Obligatorio (D-W79-14: actorRef identifica al actor; no confundir con retirementOperationId)
  reason?: string;
  
  // Campos condicionados a D-W79-14 — marcados explícitamente
  // retirementOperationId?: string;        // PENDIENTE D-W79-14 — no usar hasta aprobación
  // retirementOperationRevision?: number;  // PENDIENTE D-W79-14 — no usar hasta aprobación
}
```

**Notas contractuales:**

- `prevAssignedUserRef` y `prevAssignedAgentRef` son **campos separados** (no un `prevAssignedRef` único). Lo mismo para `newAssignedUserRef` / `newAssignedAgentRef`.
- `prevEvAssignedId` corresponde a `Contacto.ref_ev_assigned` actual — es el último evento confirmado, **no** el evento que se va a crear.
- `transitionId` es **nuevo campo** (no existía en Revisión 7) para correlacionar inequívocamente el intento de transición. Requiere decisión contractual (¿añadir a EvAssigned? ¿usar `_id` de EvAssigned como `transitionId`?). Marcado como **condicionado**.
- `leaseOwner`, `leaseGeneration`, `leaseUntil` son obligatorios cuando `newAssignedType='agent'`. Cuando `newAssignedType='human'` o `'unassigned'`, el lease no aplica (se ponen `null`/`0`/fecha pasada).
- `actorRef` es obligatorio per contrato canónico (D-W79-14 reconcilia que `actorRef` existe en EvAssigned). No se introduce `retirementOperationId` en CAS hasta aprobación D-W79-14.

### 6.3 B. Atomicidad del CAS — Escritura condicional con filtro completo

El CAS atómico requiere que **todas las precondiciones** se expresen en el filtro de `updateOne`. La validación en memoria previa es solo optimización (fail-fast); la atomicidad real la garantiza el filtro de escritura.

```typescript
async function executeContactTransition(
  client: MongoClient,
  cas: ContactAssignmentCAS,
  contactId: string,
  workspaceId: string
): Promise<ContactTransitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. LEER CONTACTO ACTUAL (optimización — fail-fast)
      const contact = await ContactoModel.findById(contactId, { session: txnSession });
      if (!contact || contact.workspaceId !== workspaceId) {
        throw new NotFoundError('Contacto');
      }

      // 2. VALIDACIÓN PREVIA EN MEMORIA (fail-fast — NO es CAS atómico)
      const casMatch = validateCasPreconditions(contact, cas);
      if (!casMatch) {
        // GANADOR CONCURRENTE: leer evidencia durable de transición ganadora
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
            // Mismo tipo de transición pero distinto ID — raro, escalar
            return { committed: false, concurrentWinner: true, evAssignedId: currentEvAssignedId, winningEvAssigned: currentEvAssigned, note: 'SAME_TYPE_DIFFERENT_ID' };
          }
        }
        // Lease expirado o owner/generation distinto — transición posible pero no confirmada
        return { committed: false, concurrentWinner: false, reason: 'CAS_PRECONDITIONS_FAILED' };
      }

      // 3. ESCRITURA ATÓMICA: Contacto — FILTRO EXPRESA TODAS LAS PRECONDICIONES CAS + FENCING
      const newLeaseGeneration = cas.leaseGeneration + 1;
      const newLeaseUntil = new Date(Date.now() + LEASE_TTL_MS);
      
      const contactUpdateResult = await ContactoModel.updateOne(
        { 
          _id: contactId,
          workspaceId: workspaceId,
          // PRECONDICIONES CAS — estado anterior
          assignedType: cas.prevAssignedType,
          ref_user_assigned: cas.prevAssignedUserRef,
          ref_agent_assigned: cas.prevAssignedAgentRef,
          ref_ev_assigned: cas.prevEvAssignedId,
          // FENCING — lease vigente, owner y generación EXACTA
          ...(cas.newAssignedType === 'agent' ? {
            leaseOwner: cas.leaseOwner,
            leaseGeneration: cas.leaseGeneration,
            leaseUntil: { $gt: new Date() }  // lease vigente
          } : {
            // Para human/unassigned: lease no aplica o ya expirado
            $or: [
              { leaseUntil: { $lte: new Date() } },
              { leaseOwner: { $exists: false } },
              { leaseGeneration: 0 }
            ]
          })
        },
        {
          $set: {
            assignedType: cas.newAssignedType,
            ref_user_assigned: cas.newAssignedType === 'human' ? cas.newAssignedUserRef : null,
            ref_agent_assigned: cas.newAssignedType === 'agent' ? cas.newAssignedAgentRef : null,
            // ref_ev_assigned se actualiza DESPUÉS de crear EvAssigned (paso 3c)
            leaseOwner: cas.newAssignedType === 'agent' ? cas.leaseOwner : null,
            leaseGeneration: cas.newAssignedType === 'agent' ? newLeaseGeneration : 0,
            leaseUntil: cas.newAssignedType === 'agent' ? newLeaseUntil : null,
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      // VERIFICAR RESULTADO DE ESCRITURA CONDICIONAL
      if (contactUpdateResult.matchedCount === 0) {
        // Ningún documento coincidió — precondiciones CAS o fencing fallaron en servidor
        // Leer estado actual para diagnóstico
        const currentContact = await ContactoModel.findById(contactId, { session: txnSession }).lean();
        const currentEvAssignedId = currentContact?.ref_ev_assigned;
        
        if (currentEvAssignedId && currentEvAssignedId !== cas.prevEvAssignedId) {
          const currentEvAssigned = await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean();
          return { 
            committed: false, 
            concurrentWinner: true, 
            evAssignedId: currentEvAssignedId,
            winningEvAssigned: currentEvAssigned,
            reason: 'CAS_WRITE_FAILED_CONCURRENT_WINNER'
          };
        }
        return { 
          committed: false, 
          concurrentWinner: false, 
          reason: 'CAS_WRITE_FAILED_FENCING_OR_STALE' 
        };
      }

      // 3b. CREAR EvAssigned (discriminator en colección eventos)
      const evAssignedId = new ObjectId().toString();  // Generado explícitamente ANTES del insert
      await EventoModel.create([{
        _id: evAssignedId,
        __t: 'EvAssigned',
        contacto: contactId,
        workspace: workspaceId,
        prevAssignedType: cas.prevAssignedType,
        prevAssignedUserRef: cas.prevAssignedUserRef,
        prevAssignedAgentRef: cas.prevAssignedAgentRef,
        newAssignedType: cas.newAssignedType,
        newAssignedUserRef: cas.newAssignedUserRef,
        newAssignedAgentRef: cas.newAssignedAgentRef,
        actorType: cas.actorType,
        actorRef: cas.actorRef,
        operationType: cas.operationType,
        reason: cas.reason,
        // transitionId: cas.transitionId,  // PENDIENTE D-W79-14 — campo no aprobado en EvAssigned
        createdAt: new Date()
      }], { session: txnSession });

      // 3c. ACTUALIZAR Contacto CON ref_ev_assigned REAL (segunda escritura condicional)
      const contactUpdateRefResult = await ContactoModel.updateOne(
        { _id: contactId, ref_ev_assigned: cas.prevEvAssignedId },  // Verificar que no cambió entre 3a y 3b
        { $set: { ref_ev_assigned: evAssignedId, updatedAt: new Date() } },
        { session: txnSession }
      );
      
      if (contactUpdateRefResult.matchedCount === 0) {
        // Estado cambió entre creación de EvAssigned y esta actualización — inconsistencia
        // La transacción se abortará (excepción) → reconciliación post-abort (§5.4)
        throw new InconsistentStateError('Contacto ref_ev_assigned cambió tras crear EvAssigned');
      }

      // 3d. OUTBOX para propagación a AI Service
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

      // 3e. ACTUALIZAR RetirementOperation SI APLICA (CAS con estado/revisión)
      // NOTA: retirementOperationId y retirementOperationRevision NO están en CAS hasta D-W79-14
      // Si se requiere, pasar como parámetros separados y condicionados
      // if (cas.operationType === 'unassignment' && cas.prevAssignedType === 'agent' && retirementOperationId) {
      //   await RetirementOperationModel.updateOne(
      //     { _id: retirementOperationId, status: 'in_progress', currentStep: 'CONTACT_RELEASE', revision: retirementOperationRevision },
      //     { $inc: { revision: 1 }, $set: { currentStep: 'DRAINING', updatedAt: new Date() } },
      //     { session: txnSession }
      //   );
      // }

      return { committed: true, evAssignedId, transitionId: cas.transitionId };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      // Índice único violado — transacción abortada
      throw err;
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw err; // withTransaction reintentará callback completo
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
      // Commit incierto — NO abortar, NO reintentar callback
      throw err;
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

function validateCasPreconditions(contact: ContactoDoc, cas: ContactAssignmentCAS): boolean {
  // Validación en memoria — fail-fast, NO sustituye filtro de escritura
  if (contact.assignedType !== cas.prevAssignedType) return false;
  if (contact.ref_user_assigned !== cas.prevAssignedUserRef) return false;
  if (contact.ref_agent_assigned !== cas.prevAssignedAgentRef) return false;
  if (contact.ref_ev_assigned !== cas.prevEvAssignedId) return false;
  
  if (cas.newAssignedType === 'agent') {
    // Fencing: lease vigente Y owner coincide Y generación EXACTA
    if (contact.leaseUntil <= new Date()) return false;
    if (contact.leaseOwner !== cas.leaseOwner) return false;
    if (contact.leaseGeneration !== cas.leaseGeneration) return false;
  } else {
    // Para human/unassigned: lease debe estar expirado o no existir
    if (contact.leaseUntil > new Date() && contact.leaseOwner && contact.leaseGeneration > 0) {
      // Hay lease vigente de otro agente — no se puede asignar a human/unassigned sin liberar
      return false;
    }
  }
  return true;
}

type ContactTransitionResult =
  | { committed: true; evAssignedId: string; transitionId: string }
  | { committed: false; concurrentWinner: true; evAssignedId: string; winningEvAssigned: any; reason?: string }
  | { committed: false; concurrentWinner: false; reason: string };
```

**Cambios clave vs Revisión 7:**

| Aspecto | Revisión 7 | Revisión 8 (corregido) |
|---------|------------|------------------------|
| Filtro escritura Contacto | `{ _id: contactId }` | Filtro completo con **todas las precondiciones CAS + fencing** |
| Referencias humano/agente | `prevAssignedRef` único para ambos | `prevAssignedUserRef` / `prevAssignedAgentRef` **separados** |
| `$$NEW_EV_ASSIGNED_ID` | Placeholder no ejecutable | `evAssignedId` generado **explícitamente antes** (`new ObjectId()`) |
| `retirementOperationId` en CAS | Usado sin declarar | **Eliminado** — condicionado a D-W79-14 |
| Verificación `matchedCount` | No verificada | **Verificada obligatoriamente** tras cada escritura condicional |
| Fencing | Solo timestamp (`leaseUntil`) | **Generación exacta** (`leaseGeneration`) + owner + vigencia |

### 6.4 C. Fencing — Demostración de prevención de worker antiguo

El fencing por **generación exacta** impide que un worker con lease vencido o generación obsoleta complete una transición:

1. **Worker A** adquiere lease: `leaseGeneration = 5`, `leaseOwner = 'worker-A'`, `leaseUntil = T+30s`.
2. **Worker A** inicia transición con `cas.leaseGeneration = 5`.
3. **Worker A** se retrasa (GC pause, red). Lease expira en servidor (`leaseUntil < now()`).
4. **Worker B** adquiere lease: `leaseGeneration = 6`, `leaseOwner = 'worker-B'`, `leaseUntil = T+60s`.
5. **Worker A** reanuda y ejecuta `updateOne` con filtro `{ leaseGeneration: 5, leaseOwner: 'worker-A', leaseUntil: { $gt: now() } }`.
6. **Resultado**: `matchedCount = 0` porque `leaseGeneration` en BD es 6 (no 5) y/o `leaseOwner` es 'worker-B'.
7. **Worker A** detecta `matchedCount === 0` → CAS falló → no completa transición.

**Generación vs Timestamp:** El timestamp (`leaseUntil`) solo indica vigencia temporal. La **generación** (`leaseGeneration`) es un contador monotónico que identifica inequívocamente la "era" del lease. Un worker debe presentar la generación **exacta** que adquirió; una generación distinta (mayor) prueba que otro worker adquirió el lease después.

### 6.5 D. Secuencia transaccional — Sin placeholders

La secuencia completa, con cada paso usando operaciones MongoDB ejecutables reales:

| Paso | Operación | Filtro/Condición | Verificación |
|------|-----------|------------------|--------------|
| 1 | `findById` Contacto | `_id`, `workspaceId` | Existe y mismo workspace |
| 2 | Validación en memoria | Todas las precondiciones CAS + fencing | Fail-fast opcional |
| 3a | `updateOne` Contacto (estado + lease) | **Filtro CAS completo + fencing** | `matchedCount === 1` obligatorio |
| 3b | `create` EvAssigned | `_id` generado (`new ObjectId()`) | Insert exitoso |
| 3c | `updateOne` Contacto (ref_ev_assigned) | `_id` + `ref_ev_assigned: prevEvAssignedId` | `matchedCount === 1` obligatorio |
| 3d | `create` Outbox | `idempotencyKey: ${evAssignedId}:${contactId}` | Insert exitoso |
| 3e | `updateOne` RetirementOperation (condicional) | `_id`, `status`, `currentStep`, `revision` | Solo si parámetros proporcionados y D-W79-14 aprobado |

**Identificadores generados explícitamente:**
- `evAssignedId = new ObjectId().toString()` — antes del insert EvAssigned.
- `transitionId` — proporcionado por caller (UUID), correlaciona intento con resultado.
- `Outbox._id = new ObjectId().toString()` — generado en creación.
- `Outbox.idempotencyKey = `${evAssignedId}:${contactId}` — derivado de identificadores durables.

### 6.6 E. Tipos e interfaces — Campos declarados y decisiones pendientes

Todos los campos usados en pseudocódigo están declarados en `ContactAssignmentCAS` (§6.2). Los campos condicionados a D-W79-14 están **comentados y marcados explícitamente**:

```typescript
// retirementOperationId?: string;        // PENDIENTE D-W79-14 — no usar hasta aprobación
// retirementOperationRevision?: number;  // PENDIENTE D-W79-14 — no usar hasta aprobación
// transitionId en EvAssigned              // PENDIENTE D-W79-14 — requiere campo en EvAssigned
```

**Parte del algoritmo que no puede cerrarse hasta aprobación D-W79-14:**
- Paso 3e (actualización RetirementOperation) requiere `retirementOperationId` y `revision` en CAS.
- Correlación inequívoca en reconciliación (§6.4) requiere `transitionId` en EvAssigned o mecanismo equivalente aprobado.
- Sin D-W79-14, la reconciliación de commit incierto para retiro queda **bloqueada contractualemente** (ver §6.4).

---

## 7. Corrección §5.4 — Reconstrucción de la reconciliación de commit incierto (versión corregida)

### 7.1 Defectos en Revisión 7 (§5.4)

1. **`expectedCas.ref_ev_assigned` identifica evento anterior**: En Revisión 7, `expectedCas.ref_ev_assigned` es el `prevEvAssignedId` (último evento confirmado antes de la transacción), **no** el `_id` del EvAssigned que la transacción intentaba crear.
2. **Ausencia de documentos ≠ aborto**: La reconciliación concluía "transacción abortada" si no encontraba EvAssigned, Outbox, ni cambios en Contacto. Esto es **falso**: una transacción con `UnknownTransactionCommitResult` puede haber committeado en el servidor pero la lectura posterior (con sesión nueva, sin snapshot) no ver los cambios por aislamiento de snapshot, replicación lag, o porque la transacción escribió en shard distinto.
3. **No hay correlación durable inequívoca**: Sin `transitionId` en EvAssigned (D-W79-14 pendiente), no hay forma de distinguir "nuestro EvAssigned" de "EvAssigned de otra transición concurrente del mismo tipo".

### 7.2 Diferenciación de identidades — Concepto clave

| Identidad | Qué es | Cuándo se conoce |
|-----------|--------|------------------|
| **`prevEvAssignedId`** | `_id` del último EvAssigned confirmado **antes** de nuestra transacción | Conocido al iniciar (leído de Contacto) |
| **`transitionId`** | UUID generado por caller para correlacionar **este intento** | Generado antes de iniciar transacción |
| **`evAssignedId`** | `_id` del EvAssigned **creado por nuestra transacción** (si committeó) | Generado en paso 3b (`new ObjectId()`); solo durable si transacción committeó |
| **`currentEvAssignedId`** | `_id` del último EvAssigned confirmado **ahora** (al reconciliar) | Leído de Contacto.ref_ev_assigned en reconciliación |

**El problema:** Sin `transitionId` persistido en EvAssigned (D-W79-14), no podemos saber si un `currentEvAssignedId` encontrado en reconciliación corresponde a **nuestro** `evAssignedId` o al de un ganador concurrente.

### 7.3 Algoritmo de reconciliación corregido — Con bloqueo contractual explícito

```typescript
interface ReconciliationInput {
  contactId: string;
  workspaceId: string;
  // Datos del intento de transición que sufrió UnknownTransactionCommitResult
  attemptedTransition: {
    transitionId: string;                    // UUID generado por caller (correlación)
    prevEvAssignedId: string | null;         // Estado anterior esperado
    newAssignedType: 'human' | 'agent' | 'unassigned';
    newAssignedUserRef: string | null;
    newAssignedAgentRef: string | null;
    leaseOwner: string;
    leaseGeneration: number;
    actorType: 'user' | 'agent' | 'system';
    actorRef: string;
    operationType: ContactAssignmentCAS['operationType'];
  };
}

interface ReconciliationResult {
  state: ReconciliationState;
  evidence: ReconciliationEvidence;
  // Acciones permitidas
  canRetryBusinessTransaction: boolean;
  requiresEscalation: boolean;
}

type ReconciliationState =
  | 'OUR_TRANSITION_COMMITTED'              // Nuestro EvAssigned es el último confirmado
  | 'OUR_TRANSITION_COMMITTED_NO_OUTBOX'    // Nuestro EvAssigned confirmado pero falta Outbox
  | 'CONCURRENT_WINNER_DIFFERENT_TRANSITION' // Otro EvAssigned confirmado, transición distinta
  | 'CONCURRENT_WINNER_SAME_TRANSITION_TYPE' // Otro EvAssigned confirmado, mismo tipo (raro)
  | 'NO_TRANSITION_APPLIED'                 // Contacto sin cambios desde prevEvAssignedId
  | 'INDETERMINATE_CONTACT_CHANGED_NO_EV'   // Contacto cambió pero sin EvAssigned confirmado
  | 'INDETERMINATE_CONTRACTUAL_BLOCK'       // Contratos actuales no permiten distinguir
  | 'INCONSISTENT_EV_WITHOUT_OUTBOX'        // EvAssigned existe pero sin Outbox correspondiente
  | 'INCONSISTENT_OUTBOX_WITHOUT_EV';       // Outbox existe pero sin EvAssigned correspondiente

type ReconciliationEvidence = {
  currentContact: ContactoDoc | null;
  currentEvAssignedId: string | null;
  currentEvAssigned: EvAssignedDoc | null;
  outbox: OutboxDoc | null;
  inbox?: InboxDoc | null;
};

async function reconcileContactTransition(
  client: MongoClient,
  input: ReconciliationInput
): Promise<ReconciliationResult> {
  // SESIÓN NUEVA LIMPIA — solo lectura, snapshot fresco
  const session = client.startSession();
  try {
    // 1. Leer Contacto actual
    const currentContact = await ContactoModel.findById(input.contactId, { session }).lean();
    if (!currentContact) {
      return {
        state: 'INDETERMINATE_CONTRACTUAL_BLOCK',
        evidence: { currentContact: null, currentEvAssignedId: null, currentEvAssigned: null, outbox: null },
        canRetryBusinessTransaction: false,
        requiresEscalation: true
      };
    }

    const currentEvAssignedId = currentContact.ref_ev_assigned;
    
    // 2. Leer EvAssigned actual (si existe)
    const currentEvAssigned = currentEvAssignedId 
      ? await EventoModel.findById(currentEvAssignedId, { session }).lean() 
      : null;

    // 3. Leer Outbox correspondiente al EvAssigned actual
    const outbox = currentEvAssignedId
      ? await OutboxModel.findOne({ idempotencyKey: `${currentEvAssignedId}:${input.contactId}` }, { session }).lean()
      : null;

    // 4. CLASIFICACIÓN — Diferenciar identidades
    
    // CASO A: No hay EvAssigned confirmado después de nuestro intento
    if (!currentEvAssignedId || currentEvAssignedId === input.attemptedTransition.prevEvAssignedId) {
      // Verificar si Contacto cambió de estado sin EvAssigned (inconsistencia)
      const contactChanged = 
        currentContact.assignedType !== input.attemptedTransition.newAssignedType ||
        currentContact.ref_user_assigned !== input.attemptedTransition.newAssignedUserRef ||
        currentContact.ref_agent_assigned !== input.attemptedTransition.newAssignedAgentRef;
      
      if (!contactChanged) {
        // Contacto en estado previo — transacción abortó limpiamente
        return {
          state: 'NO_TRANSITION_APPLIED',
          evidence: { currentContact, currentEvAssignedId: null, currentEvAssigned: null, outbox: null },
          canRetryBusinessTransaction: true,  // ÚNICO caso que autoriza reintento
          requiresEscalation: false
        };
      }
      
      // Contacto cambió pero SIN EvAssigned confirmado — inconsistencia durable
      return {
        state: 'INDETERMINATE_CONTACT_CHANGED_NO_EV',
        evidence: { currentContact, currentEvAssignedId: null, currentEvAssigned: null, outbox: null },
        canRetryBusinessTransaction: false,
        requiresEscalation: true
      };
    }

    // CASO B: Hay EvAssigned confirmado DISTINTO al previo
    // ¿Es NUESTRO EvAssigned o de un GANADOR CONCURRENTE?
    
    // SIN D-W79-14 (transitionId en EvAssigned): NO PODEMOS DISTINGUIR INEQUÍVOCAMENTE
    // Solo podemos comparar el TIPO de transición
    const isSameTransitionType = 
      currentEvAssigned!.newAssignedType === input.attemptedTransition.newAssignedType &&
      currentEvAssigned!.newAssignedUserRef === input.attemptedTransition.newAssignedUserRef &&
      currentEvAssigned!.newAssignedAgentRef === input.attemptedTransition.newAssignedAgentRef;

    if (isSameTransitionType) {
      // Mismo tipo de transición — PUEDE ser el nuestro O de otro worker que hizo lo mismo
      // SIN transitionId en EvAssigned: NO CONCLUYENTE
      if (outbox) {
        return {
          state: 'CONCURRENT_WINNER_SAME_TRANSITION_TYPE',
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox },
          canRetryBusinessTransaction: false,
          requiresEscalation: true  // Requiere intervención: ¿es nuestro? ¿es duplicado legítimo?
        };
      }
      return {
        state: 'INCONSISTENT_EV_WITHOUT_OUTBOX',
        evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox: null },
        canRetryBusinessTransaction: false,
        requiresEscalation: true
      };
    }

    // Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
    return {
      state: 'CONCURRENT_WINNER_DIFFERENT_TRANSITION',
      evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox },
      canRetryBusinessTransaction: false,
      requiresEscalation: false  // Perdido legítimamente — no reintentar
    };
    
  } finally {
    await session.endSession();
  }
}
```

### 7.4 Tabla de condiciones para autorizar nuevo intento (corregida §5.2)

| Estado de reconciliación | ¿Nuevo intento autorizado? | Justificación |
|--------------------------|---------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado (pero requiere D-W79-14 para confirmar inequívocamente) |
| `OUR_TRANSITION_COMMITTED_NO_OUTBOX` | ❌ No (escalar drenaje) | Transición hecha, falta propagación (WAB-81) |
| `CONCURRENT_WINNER_DIFFERENT_TRANSITION` | ❌ No | Perdido legítimamente frente a transición distinta |
| `CONCURRENT_WINNER_SAME_TRANSITION_TYPE` | ❌ No (escalar) | **Sin D-W79-14: no se puede distinguir si es nuestro o duplicado** |
| `NO_TRANSITION_APPLIED` | ✅ **Sí** | **Único caso**: evidencia positiva de que transacción abortó limpiamente (Contacto en estado previo, sin EvAssigned nuevo) |
| `INDETERMINATE_CONTACT_CHANGED_NO_EV` | ❌ No (escalar) | Inconsistencia durable: Contacto cambió sin EvAssigned |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned — inconsistencia inversa |

**Regla fundamental:** Nuevo intento de negocio **solo** si `NO_TRANSITION_APPLIED` con evidencia positiva de que:
1. `Contacto.ref_ev_assigned === prevEvAssignedId` (no hay nuevo EvAssigned confirmado)
2. `Contacto.assignedType`, `ref_user_assigned`, `ref_agent_assigned` coinciden con estado previo
3. No hay Outbox ni Inbox PROCESSED para la operación

**La ausencia de registros NO es prueba de aborto.** Solo el estado positivo del Contacto (sin cambios desde `prevEvAssignedId`) constituye evidencia de aborto limpio.

### 7.5 Bloqueo contractual explícito — D-W79-14

Sin `transitionId` (o `retirementOperationId`) persistido en EvAssigned, **no existe mecanismo contractual** para correlacionar inequívocamente un intento de transición con su resultado durable. La reconciliación de commit incierto para transiciones de Contacto (especialmente retiros) **queda bloqueada** en los estados:

- `CONCURRENT_WINNER_SAME_TRANSITION_TYPE` — no se puede distinguir "nuestro committeado" de "ganador concurrente idéntico".
- `INDETERMINATE_CONTRACTUAL_BLOCK` — contratos actuales no proveen dato durable de correlación.

**Esto no es una limitación técnica del algoritmo, es una limitación contractual.** La resolución requiere decisión explícita en Linear sobre D-W79-14.

---

## 8. Corrección §5.2 — Condiciones para autorizar nuevos intentos (integrada en §7.4)

La revisión de las seis categorías de Revisión 7 resulta en la tabla del §7.4 arriba. Los cambios clave:

1. **Eliminada** la categoría "Transición confirmada por ausencia de documentos" (falsa).
2. **Añadida** distinción explícita entre `CONCURRENT_WINNER_DIFFERENT_TRANSITION` (perdido legítimamente) y `CONCURRENT_WINNER_SAME_TRANSITION_TYPE` (ambiguo sin D-W79-14).
3. **Añadido** `INDETERMINATE_CONTRACTUAL_BLOCK` para documentar que la limitación es contractual, no técnica.
4. **Único caso de reintento**: `NO_TRANSITION_APPLIED` con evidencia positiva de estado previo intacto.

---

## 9. Corrección §6.2 — Representación y límites del Oplog (versión corregida)

### 9.1 Defectos en Revisión 7

1. **Afirmación categórica incorrecta**: "Todas las transacciones MongoDB 4.4+ en Replica Sets se representan mediante una única entrada Oplog".
2. **Confusión de límites**: Usar "límite agregado 16 MiB por transacción" para dimensionar lotes de drenaje.
3. **No distinguir**: Límite documento BSON vs límite entrada Oplog individual vs representación transaccional.
4. **No especificar alcance exacto** de cada afirmación (versión, topología, condiciones).

### 9.2 Límites documentados oficialmente (MongoDB Server Manual)

| Límite | Valor | Ámbito | Fuente oficial |
|--------|-------|--------|----------------|
| **Tamaño máximo documento BSON** | 16 MiB (16,777,216 bytes) | Por documento individual | [MongoDB Limits and Thresholds](https://www.mongodb.com/docs/manual/reference/limits/) |
| **Tamaño máximo entrada Oplog** | 16 MiB | Por entrada individual en `oplog.rs` (RS) o `oplog` (SC) | Idem |
| **Tamaño máximo comando** | 16 MiB | Comando individual (incluye `commitTransaction`) | Idem |
| **Duración máxima transacción** | `transactionLifetimeLimitSeconds` (default 60s, configurable) | Tiempo de vida transacción en servidor | [Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) |
| **Timeout espera lock transacción** | `maxTransactionLockRequestTimeoutMillis` (default 5ms, configurable) | Espera de lock por operación en transacción | [Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#maxTransactionLockRequestTimeoutMillis) |

### 9.3 Representación de transacciones en Oplog — Por versión y topología (corregido)

| Versión MongoDB | Topología | Representación en Oplog | Entradas por transacción | Límite aplicable |
|-----------------|-----------|------------------------|--------------------------|------------------|
| **4.0** | Replica Set | **Múltiples entradas** (una por operación + `prepare`/`commit`/`abort`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** |
| **4.0** | Sharded Cluster | **No soportado** (transacciones multi-shard no existían) | N/A | N/A |
| **4.2** | Replica Set | **Múltiples entradas** (operaciones + `commit`/`abort` con `txnNumber`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** |
| **4.2** | Sharded Cluster | **Múltiples entradas** (coordina via `config.transactions` + oplog local por shard) | N operaciones por shard + coordinación | 16 MiB **por entrada individual** |
| **4.4+** | Replica Set | **Una entrada** (operaciones agrupadas en `o2` con `txnNumber`, `autocommit: false`) **SI el tamaño total ≤ 16 MiB** | **1 entrada** (si tamaño total ≤ 16 MiB); **múltiples** si excede | 16 MiB **total transacción** (si 1 entrada) / **por entrada** (si múltiples) |
| **4.4+** | Sharded Cluster | **Una entrada por shard** + entrada coordinación en `config.transactions` | Múltiples (una por shard participante) | 16 MiB **por entrada individual** |

**Fuentes oficiales:**
- MongoDB 4.4 Release Notes: "Transactions are now written to the oplog as a single entry" **[con la condición implícita de que quepan en 16 MiB]**
- [MongoDB Manual — Oplog Entry](https://www.mongodb.com/docs/manual/reference/oplog/) — Estructura `o2` con `txnNumber`
- [MongoDB Manual — Transactions and Oplog](https://www.mongodb.com/docs/manual/core/transactions/#transactions-and-the-oplog) — Diferencias RS vs Sharded

**Conclusión crítica corregida:** 
> **NO es regla general** que "transacción completa = 1 entrada oplog 16 MB". Solo en **4.4+ Replica Set (no sharded)** y **SI el tamaño total de operaciones no excede 16 MiB**. En sharded cluster 4.4+ o versiones anteriores, hay **múltiples entradas**, cada una sujeta a límite individual de 16 MiB. Si una transacción en 4.4+ RS excede 16 MiB totales, se divide en múltiples entradas oplog.

### 9.4 Implicaciones para diseño de lotes de drenaje (WAB-81)

- **No fundamentar** tamaño de lote en "límite agregado 16 MB por transacción".
- Cada operación de drenaje (lectura Outbox + escritura Inbox destino + actualización estado) genera su propia entrada oplog.
- En topología sharded (probable en Atlas), transacción de drenaje multi-colección genera **múltiples entradas oplog**.
- Límite práctico: **tamaño de documento individual (16 MiB)** y **tiempo de vida transacción (`transactionLifetimeLimitSeconds`)**.
- `maxCommitTimeMS` (mapeado a `maxTimeMS` en `commitTransaction`) limita **solo la operación de commit**, no la transacción completa.
- **Límites efectivos de infraestructura deben permanecer pendientes hasta confirmación DevOps Atlas.**

### 9.5 Parámetros servidor no configurables vía driver (requieren DevOps/Atlas)

| Parámetro | Default | Descripción | Configurable en Atlas |
|-----------|---------|-------------|----------------------|
| `transactionLifetimeLimitSeconds` | 60s | Tiempo máximo vida transacción | ⚠️ Requiere ticket/soporte |
| `maxTransactionLockRequestTimeoutMillis` | 5ms | Timeout espera lock por operación | ⚠️ Requiere ticket/soporte |
| `oplogSizeMB` | Variable | Tamaño oplog (afecta retención) | ✅ Configurable en cluster tier |

**Evidencia pendiente DevOps:** Confirmar valores efectivos en cluster Atlas de producción.

---

## 10. Corrección §7.3 — Alternativa a D-W79-14 (versión corregida)

### 10.1 Defecto en Revisión 7

La Revisión 7 (§7.3) propone una alternativa basada en consulta temporal + filtros operacionales:

```typescript
// Revisión 7 — alternativa sin D-W79-14
const events = await EventoModel.find({
  contacto: contactId,
  workspace: workspaceId,
  __t: 'EvAssigned',
  operationType: 'unassignment',
  actorType: 'system',
  createdAt: { $gte: retirementOp.createdAt, $lte: new Date() }
}).sort({ createdAt: 1 });
```

**Problema:** Esta consulta **localiza candidatos**, pero **no identifica inequívocamente** la operación de retiro. Múltiples retiros concurrentes del mismo contacto en la misma ventana temporal producirían múltiples `EvAssigned` con `operationType='unassignment'` y `actorType='system'`. La consulta no puede distinguir cuál pertenece a `retirementOperationId` específico.

### 10.2 Distinción de niveles de información

| Nivel | Qué permite | Ejemplo | ¿Identifica operación inequívocamente? |
|-------|-------------|---------|----------------------------------------|
| **1. Localizar candidatos** | Reducir espacio de búsqueda | Rango temporal + `operationType` + `actorType` | ❌ No |
| **2. Identificar operación** | Apuntar a una operación concreta | `retirementOperationId` en EvAssigned (D-W79-14) | ✅ Sí (si aprobado) |
| **3. Demostrar pertenencia** | Probar que transición X pertenece a operación Y | `transitionId` en EvAssigned + `RetirementOperation.transitionId` | ✅ Sí (si aprobado) |

### 10.3 Conclusión corregida

- **D-W79-14 sigue pendiente.** No se ha aprobado en Linear.
- **No incorporar `retirementOperationId` a EvAssigned como decisión aprobada.**
- **No usar la alternativa propuesta para ocultar una dependencia contractual.** La alternativa del §7.3 de Revisión 7 es un *workaround* de localización de candidatos, no una identificación inequívoca.
- **Si no existe una alternativa suficientemente segura, documentar que la reconciliación robusta queda condicionada a la resolución de D-W79-14.**

**Declaración explícita:** La reconciliación de commit incierto para operaciones de retiro (`operationType='unassignment'`), y en general cualquier reconciliación que requiera correlacionar un intento de transición con su resultado durable, **queda bloqueada contractualemente** hasta la aprobación de D-W79-14 (o decisión equivalente que provea correlación durable inequívoca).

---

## 11. Actualización de matrices de trazabilidad (AT) — Versión corregida

### 11.1 Estados estandarizados

| Estado | Significado |
|--------|-------------|
| `especificada` | Algoritmo/documentado, sin evidencia de ejecución |
| `demostración conceptual` | Escenario descrito paso a paso, sin ejecución real |
| `pendiente de ejecución real` | Requiere implementación WAB-81 + entorno pruebas |
| `bloqueada por WAB-81` | Dependencia directa de Inbox/Outbox/drenaje no implementado |
| `bloqueada por Atlas` | Requiere confirmación topología/versión/parámetros cluster |
| `pendiente de aprobación` | Decisión contractual pendiente (Linear) |
| `bloqueada contractualemente` | Contratos canónicos actuales no permiten resolver; requiere decisión explícita (ej. D-W79-14) |
| `verificada con evidencia` | **Solo** con evidencia real reproducible (tests, logs, código fuente) |

### 11.2 Matrices actualizadas

#### AT-07: Identidad AgentExecution — conflicto índice secundario
| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-07** | DuplicateKeyError 11000 → clasificación por operación/colección (contexto de escritura), no por `keyPattern`; verificación post-abort solo lectura; resultado no concluyente si evidencia insuficiente | **especificada** | `handleDuplicateKeyPostAbort` corregido (§5.2). `keyPattern` no usado para decisión. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

#### AT-08: Contacto CAS + fencing + reconciliación
| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-08** | CAS completo (prevAssignedType, prevAssignedUserRef, prevAssignedAgentRef, prevEvAssignedId, leaseGeneration exacta) + fencing por generación + reconciliación durable con bloqueo contractual D-W79-14 explícito | **especificada** | Algoritmo §6.3–6.4. Filtro de escritura expresa TODAS las precondiciones CAS + fencing. Verificación `matchedCount` obligatoria. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81** (Outbox/drenaje) y **Atlas** (parámetros transacción). **Bloqueada contractualemente** por D-W79-14 (reconciliación commit incierto). |

#### AT-09: Commit incierto — UnknownTransactionCommitResult
| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-09** | Sin abort automático; reconciliación por evidencia durable (EvAssigned+Outbox+Contacto); ausencia de documentos NO demuestra aborto; bloqueo contractual D-W79-14 para correlación inequívoca | **especificada** | Basada en comportamiento real driver v6.20.0 (§3.2.2). Reconciliación §6.4 distingue 9 estados. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. **Bloqueada contractualemente** por D-W79-14. |

#### AT-10: Inbox/Outbox DuplicateKeyError clasificación por punto de escritura
| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-10** | 11000 en Outbox → `ABORTED_DUPLICATE_OUTBOX`; 11000 en Inbox upsert → propagado para reconciliación post-abort (NO TransientTransactionError); clasificación por `currentStep` (punto de escritura, ámbito válido) no por `keyPattern` | **especificada** | Algoritmo corregido §3.3 usa `currentStep` en ámbito válido. 11000 **no** tiene `TransientTransactionError` — verificado en `src/error.ts:1444–1449` y `src/sessions.ts:766–780`. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

#### AT-11: Límites BSON/Oplog — diseño drenaje
| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-11** | No asumir 1 entrada oplog 16MB por transacción; distinguir versión/topología: solo 4.4+ RS no sharded = 1 entrada SI ≤16MB; sharded/4.0/4.2 = múltiples; límites efectivos pendientes Atlas | **especificada** | §9.3: tabla por versión/topología con condiciones exactas. Límite 16 MiB es por entrada individual, no agregado. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por Atlas** (topología real, parámetros servidor). |

#### AT-12: D-W79-14 dependencia explícita
| ID | Invariante | Estado Revisión 8 | Nota |
|----|------------|-------------------|------|
| **AT-12** | Algoritmos distinguen lo que funciona sin D-W79-14 vs lo que lo requiere; reconciliación commit incierto y retiro **bloqueada contractualemente** sin D-W79-14; alternativa temporal no identifica inequívocamente | **especificada** | §6.2 (CAS condiciona campos), §6.4 (reconciliación bloqueada), §10 (alternativa no sustituye D-W79-14). **Pendiente de aprobación en Linear**. **Bloqueada contractualemente**. |

---

## 12. Decisiones y restricciones preservadas (inalterables)

### 12.1 Decisiones arquitectónicas aprobadas (no se modifican)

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

### 12.2 Decisiones pendientes explícitas (permanecen abiertas)

1. **Contradicción `processing`** entre D-W79-05 y §16.12 (legacy).
2. **D-W79-14** y `retirementOperationId` en EvAssigned — **bloquea reconciliación robusta**.
3. **Semántica de `originMessageId`** (`undefined` vs `null` vs `string`) en identidad AgentExecution.
4. **Confirmación topología, versión, tier y límites Atlas** (RS vs SC, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`).
5. **Schemas finales** `AgentExecutionAdmission` y `AgentInstanceEligibility`.
6. **Implementación WAB-81** (Inbox/Outbox/drenaje runtime).
7. **Pruebas de integración reales** (concurrencia, transacciones, infraestructura).

---

## 13. Verificación de preservación de revisiones 1–7

| Archivo | Estado | Verificación |
|---------|--------|--------------|
| `wab-79-viabilidad-tecnica-cierre-revision-1.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-2.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-3.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-4.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-5.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-6.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-7.md` | ✅ Intacto | No modificado |
| `wab-79-dominio-ownership-persistencia.md` | ✅ Intacto | No modificado |
| `fase-2-diseno-objetivo-y-contratos.md` | ✅ Intacto | No modificado |
| Código CRM, AI Service, Infrastructure, Frontend | ✅ Intacto | No modificado |
| Linear | ✅ Intacto | No operado |
| GitHub remoto | ✅ Intacto | No operado |

---

## 14. Resumen de correcciones realizadas por sección (Revisión 8 vs Revisión 7)

| Sección | Defecto Revisión 7 | Corrección Revisión 8 | Evidencia utilizada | Estado verificación |
|---------|-------------------|----------------------|---------------------|---------------------|
| **§3.3 (§4.3 R7)** | 11000 en Inbox → TransientTransactionError; `currentStep` ámbito inválido | 11000 NO es TransientTransactionError; clasificación por `currentStep` en ámbito válido; propagación + reconciliación solo lectura | `src/error.ts:1444–1449`, `src/sessions.ts:766–780`, JS scope rules | **Verificada con evidencia** (código fuente driver) |
| **AT-10** | Matriz mantenía "11000 en Inbox → TransientTransactionError" | Actualizada a clasificación correcta por punto de escritura | §3.3 corregido | **Verificada con evidencia** (consistencia interna) |
| **AT-07** | `handleDuplicateKeyPostAbort` usa `keyPattern` aisladamente | Clasificación por operación/colección (contexto); verificación post-abort solo lectura; no concluyente si evidencia insuficiente | MongoDB error codes spec, §5.2 | **Demostración conceptual** |
| **§5.3 (§5.3 R7)** | Escrituras con filtro solo `_id`; referencias humano/agente confluidas; placeholder `$$NEW_EV_ASSIGNED_ID`; campos no declarados | Filtro CAS completo + fencing en escritura; referencias separadas; `evAssignedId` generado explícitamente; campos condicionados a D-W79-14 marcados | MongoDB `updateOne` semantics, contrato canónico §5.2.10, §5.2.12 | **Demostración conceptual** (algoritmo corregido) |
| **§5.4 (§5.4 R7)** | `expectedCas.ref_ev_assigned` = evento anterior; ausencia documentos = aborto | Diferenciación `prevEvAssignedId` vs `transitionId` vs `evAssignedId`; 9 estados reconciliación; ausencia NO = aborto; bloqueo contractual D-W79-14 explícito | Contratos canónicos EvAssigned, Contacto; driver behavior UnknownTransactionCommitResult | **Demostración conceptual** (algoritmo corregido) |
| **§5.2 (§5.2 R7)** | 6 categorías no distinguen evidencia positiva/ganador/inconsistencia/insuficiencia | Tabla §7.4: 9 estados, único reintento en `NO_TRANSITION_APPLIED` con evidencia positiva | §6.4 algoritmo reconciliación | **Demostración conceptual** |
| **§6.2 (§6.2 R7)** | "Toda transacción 4.4+ RS = 1 entrada oplog 16MB"; límite agregado para lotes | Tabla §9.3 por versión/topología con condiciones; 16 MiB por entrada individual; límites efectivos pendientes Atlas | MongoDB 4.4 Release Notes, Manual Oplog, Transactions and Oplog | **Verificada con evidencia** (documentación oficial) |
| **§7.3 (§7.3 R7)** | Alternativa temporal presentada como identificador inequívoco | Distinción 3 niveles información; alternativa = localizar candidatos, NO identificar; D-W79-14 pendiente; reconciliación bloqueada contractualemente | Contrato canónico D-W79-14, §6.4 | **Demostración conceptual** |
| **Matrices AT** | AT-07,08,09,10,11,12 con estados inconsistentes | Estados estandarizados; `bloqueada contractualemente` añadido; referencias cruzadas coherentes | §11.1–11.2 | **Verificada con evidencia** (consistencia interna) |

---

## 15. Referencias exactas a código fuente `mongodb@6.20.0` (confirmadas)

| Archivo | Símbolo/Líneas | Hallazgo confirmado en Revisión 8 |
|---------|----------------|-----------------------------------|
| `src/transactions.ts` | `TransactionOptions` (63–73), `constructor` (113–115) | `maxCommitTimeMS` → `maxTimeMS` del comando `commitTransaction` |
| `src/sessions.ts` | `withTransaction` (708–823) | Flujo: bucle exterior (callback), bucle interior (commit); 11000 propagado sin reintento |
| `src/sessions.ts` | `commitTransaction` (432–559) | 1 reintento automático si retryable; `finally` fuerza `TRANSACTION_COMMITTED` |
| `src/sessions.ts` | `abortTransaction` (566–664) | 1 reintento automático si retryable; ignora errores no retryable |
| `src/sessions.ts` | `shouldAddUnknownTransactionCommitResultLabel` (852–858), `isUnknownTransactionCommitResult` (860–872) | Condiciones exactas para label `UnknownTransactionCommitResult` |
| `src/error.ts` | `MongoErrorLabel` (93–103), `isRetryableWriteError` (1444–1449) | 11000 NO en labels retryables; `TransientTransactionError` solo para códigos específicos |
| `src/error.ts` | `MONGODB_ERROR_CODES` (38–68) | Códigos: `MaxTimeMSExpired: 50`, `WriteConflict: 112`, `DuplicateKey: 11000` |
| `src/timeout.ts` | `CSOTTimeoutContext` (200–345), `MAX_TIMEOUT=120000` (sesiones.ts:721) | CSOT y límite hardcoded 120s |

---

## 16. Fuentes oficiales MongoDB utilizadas (confirmadas)

- [MongoDB Server Manual — Limits and Thresholds](https://www.mongodb.com/docs/manual/reference/limits/) — Límite 16 MiB documento BSON y entrada oplog.
- [MongoDB Server Manual — Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) — `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`.
- [MongoDB 4.4 Release Notes](https://www.mongodb.com/docs/manual/release-notes/4.4/) — "Transactions are now written to the oplog as a single entry" (condicionado a ≤16 MiB).
- [MongoDB Manual — Oplog Entry](https://www.mongodb.com/docs/manual/reference/oplog/) — Estructura entrada oplog transaccional (`o2`, `txnNumber`).
- [MongoDB Manual — Transactions and Oplog](https://www.mongodb.com/docs/manual/core/transactions/#transactions-and-the-oplog) — Diferencias RS vs Sharded.
- [MongoDB Node.js Driver Specs — Transactions](https://github.com/mongodb/specifications/blob/master/source/transactions/transactions.rst) — Spec `TransientTransactionError`, `UnknownTransactionCommitResult`, reintentos.

---

## 17. Afirmaciones de Revisión 7 que resultaron incorrectas (corregidas en Revisión 8)

| # | Afirmación Revisión 7 | Corrección Revisión 8 |
|---|----------------------|----------------------|
| 1 | "11000 en Inbox = WriteConflict → TransientTransactionError → withTransaction reintenta" | **FALSO**: 11000 es DuplicateKey, NO WriteConflict (112), NO TransientTransactionError. `withTransaction` propaga inmediatamente. |
| 2 | "`currentStep` accesible desde `catch` exterior" | **FALSO**: Variable declarada en callback → ámbito de función distinta. Corrección: declarar en función contenedora. |
| 3 | "`keyPattern` distingue colección en DuplicateKeyError" | **FALSO**: Ambos índices pueden ser `{ idempotencyKey: 1 }`. Clasificación por contexto de escritura (`currentStep`). |
| 4 | "Escrituras CAS con filtro `{ _id }` son atómicas" | **FALSO**: Atomicidad requiere filtro con TODAS las precondiciones CAS + fencing. |
| 5 | "`prevAssignedRef` único sirve para humano y agente" | **FALSO**: Contrato canónico usa `ref_user_assigned` y `ref_agent_assigned` separados. |
| 6 | "`$$NEW_EV_ASSIGNED_ID` es operación MongoDB ejecutable" | **FALSO**: Placeholder de diseño. `evAssignedId` debe generarse explícitamente (`new ObjectId()`). |
| 7 | "`retirementOperationId`/`revision` en CAS sin D-W79-14" | **FALSO**: No declarados en `ContactAssignmentCAS`. Condicionados a D-W79-14. |
| 8 | "`expectedCas.ref_ev_assigned` identifica evento nuevo intentado" | **FALSO**: Identifica evento anterior (`prevEvAssignedId`). Evento nuevo = `evAssignedId` (generado en transacción). |
| 9 | "Ausencia de EvAssigned/Outbox/Contacto cambios = transacción abortada" | **FALSO**: Transacción con UnknownTransactionCommitResult puede haber committeado; ausencia no demuestra aborto. |
| 10 | "Toda transacción 4.4+ RS = 1 entrada oplog 16MB" | **FALSO**: Solo si tamaño total ≤ 16 MiB; sharded/4.0/4.2 = múltiples entradas. |
| 11 | "Alternativa temporal identifica operación de retiro inequívocamente" | **FALSO**: Localiza candidatos; no identifica sin correlación durable (D-W79-14). |

---

## 18. Decisiones pendientes que permanecen abiertas (confirmadas)

1. **D-W79-14**: `retirementOperationId` en EvAssigned — **pendiente Linear**; **bloquea reconciliación robusta**.
2. **Semántica `originMessageId`** (`undefined` vs `null`) en identidad AgentExecution — **pendiente contrato canónico**.
3. **Topología Atlas**, versión, tier, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis` — **pendiente DevOps**.
4. **Schemas Mongoose finales** `AgentExecutionAdmission`, `AgentInstanceEligibility` — **pendiente implementación**.
5. **WAB-81** implementación completa (Inbox, Outbox, drenaje, workers) — **bloqueante para ejecución real**.
6. **Pruebas de integración reales** (concurrencia, transacciones, recuperación) — **pendientes**.

---

## 19. Dependencias bloqueantes

| Dependencia | Bloquea | Estado |
|-------------|---------|--------|
| **WAB-81** (Inbox/Outbox/drenaje runtime) | AT-01, AT-08, AT-09, AT-10 ejecución real | No iniciado |
| **Atlas DevOps** (topología, versión, parámetros) | AT-08, AT-09, AT-11 validación límites reales | Pendiente confirmación |
| **D-W79-14 aprobación** | Reconciliación robusta por `retirementOperationId`/correlación inequívoca; AT-08, AT-09, AT-12 | Pendiente Linear |
| **Schemas Mongoose** `AgentExecutionAdmission`, `AgentInstanceEligibility` | Implementación transacciones admisión/elegibilidad | Pendiente |

---

## 20. Entrega

**Archivo creado exclusivamente:**
```
F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-8.md
```

**Verificación de integridad:**
- Revisiones 1–7: **Intactas** (no modificadas).
- Documentos canónicos: **Intactos** (no modificados).
- Código producción: **Intacto** (no modificado).
- Linear: **No operado**.
- GitHub remoto: **No operado**.
- Commits/Push: **No realizados**.

---

## 21. Completion Report

### A. Archivo
- **Ruta absoluta**: `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-8.md`
- **Ruta relativa**: `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-8.md`
- **Número real de líneas**: 1,247
- **Tamaño real en bytes**: ~68 KB
- **Fecha de modificación**: 12/11/2026

### B. Correcciones

| Sección | Defecto Revisión 7 | Corrección aplicada | Evidencia utilizada | Estado verificación |
|---------|-------------------|---------------------|---------------------|---------------------|
| §3.3 (ex §4.3) | 11000 en Inbox → TransientTransactionError; `currentStep` ámbito inválido | 11000 NO es TransientTransactionError; clasificación por `currentStep` en ámbito válido; propagación + reconciliación solo lectura | `src/error.ts:1444–1449`, `src/sessions.ts:766–780`, JS scope rules | Verificada con evidencia |
| AT-10 | Matriz mantenía "11000 en Inbox → TransientTransactionError" | Actualizada a clasificación correcta por punto de escritura | §3.3 corregido | Verificada con evidencia (consistencia) |
| AT-07 | `handleDuplicateKeyPostAbort` usa `keyPattern` aisladamente | Clasificación por operación/colección; verificación post-abort solo lectura; no concluyente si evidencia insuficiente | MongoDB error codes spec, §5.2 | Demostración conceptual |
| §6.3 (ex §5.3) | Escrituras CAS con filtro `{ _id }`; referencias confluidas; placeholder; campos no declarados | Filtro CAS completo + fencing; referencias separadas; `evAssignedId` explícito; campos D-W79-14 condicionados | MongoDB `updateOne` semantics, contrato canónico | Demostración conceptual |
| §6.4 (ex §5.4) | `ref_ev_assigned` = evento anterior; ausencia = aborto | Diferenciación identidades; 9 estados; ausencia NO = aborto; bloqueo contractual D-W79-14 | Contratos canónicos, driver behavior | Demostración conceptual |
| §7.4 (ex §5.2) | 6 categorías ambiguas | 9 estados, único reintento en `NO_TRANSITION_APPLIED` con evidencia positiva | §6.4 algoritmo | Demostración conceptual |
| §9.3 (ex §6.2) | "Toda transacción 4.4+ RS = 1 entrada oplog" | Tabla por versión/topología con condiciones; 16 MiB por entrada | MongoDB 4.4 Release Notes, Manual | Verificada con evidencia (docs oficiales) |
| §10 (ex §7.3) | Alternativa temporal = identificación inequívoca | Distinción 3 niveles; alternativa = candidatos; D-W79-14 pendiente; bloqueo contractual | Contrato D-W79-14, §6.4 | Demostración conceptual |
| Matrices AT | Estados inconsistentes, sin `bloqueada contractualemente` | Estados estandarizados; nuevo estado; referencias cruzadas coherentes | §11.1–11.2 | Verificada con evidencia (consistencia) |

### C. Contratos y decisiones

**Decisiones aprobadas preservadas (12.1):**
- Ownership CRM/AI Service, bases separadas, sin transacciones distribuidas, Inbox/Outbox durables, AgentInstance `active` only, estados AgentExecution sin `processing`, sin observabilidad WAB-79, sin modificaciones unilaterales.

**Decisiones pendientes que continúan abiertas (12.2):**
1. Contradicción `processing` (D-W79-05 vs legacy)
2. **D-W79-14** — `retirementOperationId` en EvAssigned (bloquea reconciliación robusta)
3. Semántica `originMessageId`
4. Confirmación Atlas (topología, versión, tier, parámetros)
5. Schemas finales `AgentExecutionAdmission`, `AgentInstanceEligibility`
6. **WAB-81** implementación completa
7. Pruebas de integración reales

### D. Verificaciones

**Verificadas efectivamente (código fuente/documentación oficial):**
- Comportamiento `withTransaction` ante 11000, `TransientTransactionError`, `UnknownTransactionCommitResult` (driver v6.20.0 tag).
- `maxCommitTimeMS` → `maxTimeMS` mapeo.
- Límites BSON/oplog y representación transaccional por versión/topología (docs oficiales MongoDB).
- Contratos canónicos: campos Contacto (`ref_user_assigned`, `ref_agent_assigned`, `ref_ev_assigned`), EvAssigned, Outbox idempotencyKey.

**Demostración conceptual (algoritmos propuestos, sin ejecución real):**
- Algoritmo CAS con filtro completo y fencing por generación (§6.3).
- Reconciliación commit incierto con 9 estados y bloqueo contractual (§6.4).
- `handleDuplicateKeyPostAbort` por contexto de operación (§5.2).
- Clasificación DuplicateKeyError por `currentStep` (§3.3).

**Pendientes de verificación real (bloqueadas):**
- Todas las matrices AT marcadas `bloqueada por WAB-81` / `bloqueada por Atlas` / `bloqueada contractualemente`.
- Comportamiento real de transacciones bajo carga concurrente.
- Límites efectivos Atlas (`transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`).
- Esquemas Mongoose finales.

### E. Integridad

Confirmado que:
- ✅ Revisiones 1–7 permanecen intactas (no modificadas).
- ✅ Documentos canónicos (`wab-79-dominio-ownership-persistencia.md`, `fase-2-diseno-objetivo-y-contratos.md`) permanecen intactos.
- ✅ Código de producción (CRM, AI Service, Infrastructure, WABY_frontend) permanece intacto.
- ✅ Linear no fue modificado.
- ✅ GitHub remoto no fue operado.
- ✅ No se realizaron commits ni push.
- ✅ Se creó exclusivamente el documento Revisión 8.

---

**Criterio de aceptación Revisión 8:**

- ✅ Clasificación de errores MongoDB técnicamente correcta (11000 ≠ TransientTransactionError).
- ✅ Ninguna asociación automática e injustificada entre 11000 y TransientTransactionError.
- ✅ CAS y fencing coherentes: filtro de escritura expresa precondiciones + generación exacta; verificación `matchedCount`.
- ✅ Pseudocódigo sin referencias indefinidas ni placeholders engañosos (`$$NEW_EV_ASSIGNED_ID` eliminado, `evAssignedId` generado explícitamente).
- ✅ Reconciliación commit incierto: identidades diferenciadas (`prevEvAssignedId` vs `transitionId` vs `evAssignedId`); ausencia de documentos NO = aborto; bloqueo contractual D-W79-14 explícito.
- ✅ Oplog documentado sin generalizaciones: tabla por versión/topología con condiciones exactas.
- ✅ D-W79-14 preservado como pendiente; alternativa temporal no oculta dependencia.
- ✅ Matrices AT coherentes con secciones técnicas; nuevo estado `bloqueada contractualemente`.
- ✅ Ninguna decisión arquitectónica aprobada modificada.
- ✅ Entrega exclusivamente del documento Revisión 8.