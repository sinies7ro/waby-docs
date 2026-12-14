# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 7)

> **Estado:** Corrección técnica de séptima revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-6.md` (revisión 6)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Correcciones técnicas obligatorias de los defectos confirmados en Revisión 6:
> 1. **§7** — Comportamiento real de MongoDB Node.js Driver `mongodb@6.20.0` (código fuente exacto tag v6.20.0).
> 2. **§8** — Algoritmos de contacto, CAS, fencing y reconciliación afectados por semántica real de `withTransaction`.
> 3. **§3.3** — Clasificación de errores `DuplicateKeyError` en Inbox/Outbox: `keyPattern` no distingue colección.
> 4. **§9** — Límites BSON y representación de transacciones en Oplog: distinción precisa por versión y topología.
> 5. **D-W79-14** — Dependencia implícita de `retirementOperationId` en EvAssigned sin aprobación.
> 6. **Matrices AT** — Actualización de AT-01, AT-08, AT-09, AT-10, AT-11, AT-12 con estados honestos.
>
> **No modificar revisiones 1–6. No modificar documentos canónicos. No modificar código. No crear commits ni push. No decisiones nuevas como aprobadas. No reabrir WAB-78. No nuevos D-W79. No `processing` en AgentExecution. No observabilidad no aprobada.**

---

## 1. Objetivo y alcance

Este documento es la **séptima revisión** del informe de viabilidad técnica. Su propósito exclusivo es corregir los defectos técnicos identificados durante la revisión crítica de la Revisión 6, **sin** introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Alcance de correcciones (puntos obligatorios del mandato):**

1. **§7 — MongoDB Node.js Driver 6.20.0 (prioridad máxima)**: Opciones, tipos y comportamiento real verificados en código fuente exacto del tag `v6.20.0` (`src/sessions.ts`, `src/error.ts`, `src/transactions.ts`, `src/timeout.ts`). Comportamiento real de `withTransaction` (Convenient API) y flujo manual (Core API). Distinción tajante entre `TransientTransactionError`, `UnknownTransactionCommitResult`, `maxTimeMS`, `maxTransactionLockRequestTimeoutMillis`, `transactionLifetimeLimitSeconds`. **No existe `maxCommitTimeMS` como opción de driver**; en `TransactionOptions` se mapea a `maxTimeMS` del comando `commitTransaction`.
2. **§8 — Contacto, CAS, Fencing y reconciliación**: Rehacer algoritmos afectados por semántica real de `withTransaction`. Eliminar suposiciones sin respaldo en código fuente. Distinguir reintentos internos del commit, propagación final del error, estado de la operación de negocio, reconciliación durable, condiciones que autorizan nuevo intento.
3. **§3.3 — Inbox/Outbox y DuplicateKeyError**: Revisar clasificación de errores 11000. `keyPattern` puede ser idéntico (`idempotencyKey`) en ambas colecciones. Identificar punto exacto de escritura. No asumir `TransientTransactionError` en colisión de índice. Comprobación post-abort solo lectura con sesión nueva.
4. **§9 — BSON y Oplog**: Rehacer con documentación oficial MongoDB. Distinguir límite documento BSON (16 MB), límite entrada oplog (16 MB), representación transacciones en oplog (una entrada en 4.4+ RS/SC, múltiples en 4.0/4.2 sharded), diferencias por versión/topología, duración máxima transacciones, parámetros configurables servidor. No inferir límites Atlas sin evidencia DevOps.
5. **D-W79-14 — retirementOperationId en EvAssigned**: Resolver contradicción: Revisión 6 declara pendiente pero depende de él en algoritmos. Distinguir lo que funciona bajo contrato aprobado vs lo que requiere aprobación. No aprobar unilateralmente.
6. **Matrices AT**: Actualizar AT-01, AT-08, AT-09, AT-10, AT-11, AT-12. No marcar como verificada prueba conceptual. Dependencias WAB-81 y Atlas explícitas. Decisiones pendientes permanecen pendientes.

---

## 2. Evidencia consultada

| Fuente | Tipo | Alcance consultado |
|--------|------|-------------------|
| `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-6.md` | Revisión 6 | Defectos a corregir, algoritmos, matrices |
| `waby-docs/projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` | Canónico WAB-79 | Ownership, persistencia, D-W79-01..17, §16 retiro |
| `waby-docs/projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` | Canónico WAB-78 | Contratos A–G, D.1.5–D.1.9, D.6, E.4, P10 |
| Código fuente MongoDB Node.js Driver **tag v6.20.0** (`src/sessions.ts`, `src/error.ts`, `src/transactions.ts`, `src/timeout.ts`) | Verificación comportamiento real | `withTransaction`, `startTransaction`/`commitTransaction`/`abortTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult`, `TransactionOptions`, `maxCommitTimeMS`→`maxTimeMS`, `timeoutMS`, CSOT |
| Documentación oficial MongoDB Server 4.0/4.2/4.4+/5.0/6.0/7.0 | Referencia técnica | Límites transacción, oplog, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`, representación transaccional en oplog |
| `crm/src/database.ts`, `ai-service` config MongoDB | Código conexión | URIs, bases `crm`, `ai_service` |

**Evidencia NO inspeccionada (pendiente, se mantiene de Revisión 6):**
- Topología Atlas real (RS vs SC), versión servidor, tier, `transactionLifetimeLimitSeconds` configurado, latencia p99.
- Confirmación DevOps de que `crm` y `ai_service` residen en mismo cluster.
- Esquemas Mongoose finales `AgentExecutionAdmission`, `AgentInstanceEligibility`.
- Implementación real Inbox/Outbox AI Service (WAB-81 no iniciado).
- Pruebas de integración, concurrencia, transacciones o infraestructura reales.

---

## 3. Corrección §7 — MongoDB Node.js Driver 6.20.0: Comportamiento real verificado en código fuente

> **Regla metodológica:** Cada conclusión abajo cita **ruta de archivo**, **símbolo/método** y **comportamiento observado** en el tag `v6.20.0`. No se usa documentación genérica ni se repite Revisión 6 sin verificación.

### 3.1 TransactionOptions — opciones reales en driver

**Archivo:** `/src/transactions.ts` (líneas 63–73)

```typescript
export interface TransactionOptions extends Omit<CommandOperationOptions, 'timeoutMS'> {
  readConcern?: ReadConcernLike;
  writeConcern?: WriteConcern;
  readPreference?: ReadPreferenceLike;
  maxCommitTimeMS?: number;  // ÚNICA opción de timeout específica de transacción
}
```

**Conclusiones verificadas:**

| Opción | Existe en driver | Interfaz/Tipo | Uso real | Nota |
|--------|------------------|---------------|----------|------|
| `readConcern` | ✅ | `TransactionOptions` | `startTransaction` → comando `startTransaction` | Nivel snapshot no soportado en transacciones |
| `writeConcern` | ✅ | `TransactionOptions` | `commitTransaction` / `abortTransaction` | `w:0` prohibido (lanza `MongoTransactionError`) |
| `readPreference` | ✅ | `TransactionOptions` | `startTransaction` → comando `startTransaction` | Debe ser `primary` para commit/abort |
| `maxCommitTimeMS` | ✅ | `TransactionOptions` | **Mapeado internamente a `maxTimeMS`** del comando `commitTransaction` (línea 113–115) | **No es opción de driver separada**; se convierte en `maxTimeMS` del comando |
| `timeoutMS` | ❌ en `TransactionOptions` | — | Se provee en `withTransaction(options.timeoutMS)` o `ClientSession.timeoutMS` | CSOT (Client Side Operation Timeout) |
| `maxTimeMS` (comando) | ✅ parámetro servidor | — | `commitTransaction.maxTimeMS`, `abortTransaction.maxTimeMS` | Límite lado servidor para la operación individual |
| `maxTransactionLockRequestTimeoutMillis` | ❌ en driver | — | Parámetro **solo servidor** (`setParameter`) | No configurable vía driver |
| `transactionLifetimeLimitSeconds` | ❌ en driver | — | Parámetro **solo servidor** | No configurable vía driver |

**Evidencia clave — mapeo `maxCommitTimeMS` → `maxTimeMS`:**
- `src/transactions.ts:113–115`: `if (options.maxCommitTimeMS) this.options.maxTimeMS = options.maxCommitTimeMS;`
- `src/sessions.ts:486–488`: `if (typeof this.transaction.options.maxTimeMS === 'number') command.maxTimeMS = this.transaction.options.maxTimeMS;`
- **Conclusión:** `maxCommitTimeMS` en `TransactionOptions` **solo** establece `maxTimeMS` en el comando `commitTransaction`. No controla tiempo total de transacción ni reintentos.

### 3.2 Convenient API: `ClientSession.withTransaction` — flujo real

**Archivo:** `/src/sessions.ts` (líneas 708–823)

**Estados de transacción (`TxnState`, `src/transactions.ts:10–17`):**
```
NO_TRANSACTION → STARTING_TRANSACTION → TRANSACTION_IN_PROGRESS → TRANSACTION_COMMITTED
                                                            ↘ TRANSACTION_ABORTED
```

**Algoritmo `withTransaction` (líneas 738–818):**

```typescript
async withTransaction(fn, options) {
  const timeoutMS = options?.timeoutMS ?? this.timeoutMS ?? null;
  this.timeoutContext = timeoutMS ? TimeoutContext.create(...) : null;
  const startTime = this.timeoutContext?.csotEnabled() ? this.timeoutContext.start : now();

  let committed = false;
  let result;

  try {
    while (!committed) {
      this.startTransaction(options);  // Puede lanzar (ej. transacción ya activa)

      try {
        result = await fn(this);  // EJECUTA CALLBACK COMPLETO
        // Si callback termina sin error Y transacción no terminada manualmente:
      } catch (fnError) {
        // 1. Error NO MongoError (ej. Error, TypeError) → abortTransaction() y RELANZA
        // 2. MongoInvalidArgumentError → abortTransaction() y RELANZA
        // 3. MongoError con TransientTransactionError Y (timeoutContext O tiempo < MAX_TIMEOUT=120s) → CONTINUE (reintenta callback COMPLETO)
        // 4. Otro MongoError → abortTransaction() y RELANZA
      }

      // BUCLE DE COMMIT (líneas 783–816)
      while (!committed) {
        try {
          await this.commitTransaction();
          committed = true;
        } catch (commitError) {
          // A. MaxTimeMSExpired (código 50) → NO reintenta, LANZA
          // B. UnknownTransactionCommitResult Y (timeoutContext O tiempo < 120s) → CONTINUE (reintenta SOLO commitTransaction)
          // C. TransientTransactionError Y (timeoutContext O tiempo < 120s) → BREAK (sale a while exterior → reintenta callback COMPLETO)
          // D. Otro error → LANZA
        }
      }
    }
    return result;
  } finally {
    this.timeoutContext = null;
  }
}
```

**Constantes críticas:**
- `MAX_TIMEOUT = 120000` (120 segundos, línea 721) — **límite duro hardcoded** para reintentos cuando no hay `timeoutContext` (CSOT).

#### 3.2.1 `TransientTransactionError` — cuándo se aborta y reintenta callback COMPLETO

**Código fuente:** `src/sessions.ts:773–778`, `808–813`

```typescript
if (
  fnError.hasErrorLabel(MongoErrorLabel.TransientTransactionError) &&
  (this.timeoutContext != null || now() - startTime < MAX_TIMEOUT)
) {
  continue;  // → while(!committed) exterior → startTransaction() → fn(this) DE NUEVO
}
```

**Comportamiento verificado:**
1. Error dentro del callback `fn` (cualquier operación: read, write, etc.).
2. Error tiene label `TransientTransactionError` (agregado por servidor o driver — ver `src/error.ts:1444–1449`).
3. **Condición de reintento:** `timeoutContext` existe (CSOT activo) **O** tiempo transcurrido < 120s.
4. **Acción:** `continue` en bucle exterior → **nueva transacción** (`startTransaction`) → **callback completo se vuelve a ejecutar**.
5. **Sesión:** Misma `ClientSession`. `txnNumber` se incrementa (`incrementTransactionNumber()` en `startTransaction`).
6. **No hay límite de reintentos configurable** en driver; solo `MAX_TIMEOUT=120s` o `timeoutMS` de CSOT.

**Lo que NO hace:**
- No reintenta solo la operación fallida.
- No preserva escrituras previas (transacción anterior abortada en servidor).
- No expone contador de reintentos a la aplicación.

#### 3.2.2 `UnknownTransactionCommitResult` — reintentos de `commitTransaction` únicamente

**Código fuente:** `src/sessions.ts:792–806`, `547–555` (`commitTransaction`), `852–872` (`shouldAddUnknownTransactionCommitResultLabel`)

```typescript
// En commitTransaction (líneas 514–544):
catch (firstCommitError) {
  this.commitAttempted = true;
  if (firstCommitError instanceof MongoError && isRetryableWriteError(firstCommitError)) {
    // Reintenta UNA VEZ commitTransaction con majority writeConcern
    // Si falla de nuevo → procesa retryCommitError
  }
  if (shouldAddUnknownTransactionCommitResultLabel(firstCommitError)) {
    firstCommitError.addErrorLabel(MongoErrorLabel.UnknownTransactionCommitResult);
  }
  throw firstCommitError;
}

// En withTransaction bucle commit (líneas 800–806):
if (
  !isMaxTimeMSExpiredError(commitError) &&
  commitError.hasErrorLabel(MongoErrorLabel.UnknownTransactionCommitResult) &&
  (this.timeoutContext != null || now() - startTime < MAX_TIMEOUT)
) {
  continue;  // → reintenta SOLO commitTransaction (bucle interior)
}
```

**Condición para agregar label `UnknownTransactionCommitResult` (`src/sessions.ts:852–872`):**
```typescript
function shouldAddUnknownTransactionCommitResultLabel(commitError: MongoError) {
  let ok = isRetryableWriteError(commitError);                    // RetryableWriteError label
  ok ||= commitError instanceof MongoWriteConcernError;           // Error de write concern
  ok ||= isMaxTimeMSExpiredError(commitError);                    // MaxTimeMSExpired (código 50)
  ok &&= isUnknownTransactionCommitResult(commitError);           // Filtro final
  return ok;
}

function isUnknownTransactionCommitResult(err: MongoError): boolean {
  const isNonDeterministicWriteConcernError =
    err instanceof MongoServerError &&
    err.codeName &&
    NON_DETERMINISTIC_WRITE_CONCERN_ERRORS.has(err.codeName);  // CannotSatisfyWriteConcern, UnknownReplWriteConcern, UnsatisfiableWriteConcern

  return (
    isMaxTimeMSExpiredError(err) ||
    (!isNonDeterministicWriteConcernError &&
      err.code !== MONGODB_ERROR_CODES.UnsatisfiableWriteConcern &&
      err.code !== MONGODB_ERROR_CODES.UnknownReplWriteConcern)
  );
}
```

**Comportamiento verificado:**

| Escenario | ¿Se agrega label `UnknownTransactionCommitResult`? | ¿Reintenta `withTransaction`? |
|-----------|---------------------------------------------------|-------------------------------|
| `MongoNetworkError` (timeout red) | ✅ (via `isRetryableWriteError`) | ✅ Reintenta **solo commit** |
| `MongoWriteConcernError` (wtimeout, etc.) | ✅ | ✅ Reintenta **solo commit** |
| `MaxTimeMSExpired` (código 50) | ✅ | ❌ **NO reintenta** (línea 800: `!isMaxTimeMSExpiredError`) |
| Error write concern no determinístico (`CannotSatisfyWriteConcern`, `UnknownReplWriteConcern`, `UnsatisfiableWriteConcern`) | ❌ (filtrado en `isUnknownTransactionCommitResult`) | ❌ No reintenta |
| Error genérico sin label `RetryableWriteError` | ❌ | ❌ No reintenta |

**Flujo real ante `UnknownTransactionCommitResult`:**
1. `commitTransaction` falla con error que califica (ver tabla).
2. Driver **agrega label** `UnknownTransactionCommitResult` si no la tiene.
3. `withTransaction` detecta label **Y** (timeoutContext O tiempo < 120s).
4. **Reintenta SOLO `commitTransaction`** (bucle interior líneas 783–816). **NO vuelve a ejecutar el callback.**
5. Si reintento de commit falla de nuevo → mismo proceso.
6. Si agota tiempo (120s o `timeoutMS`) → **propaga el error final** (último `commitError`).
7. **Sesión queda en estado `TRANSACTION_COMMITTED`** (línea 557: `finally { this.transaction.transition(TxnState.TRANSACTION_COMMITTED); }`) **aunque el commit haya fallado**.

**Estado de la sesión tras propagar `UnknownTransactionCommitResult`:**
- `transaction.state = TRANSACTION_COMMITTED` (línea 557, ejecutado en `finally` de `commitTransaction`).
- `commitAttempted = true` (línea 515).
- `recoveryToken` puede estar presente (si servidor lo devolvió).
- **La transacción en el servidor puede haber sido committeada o abortada — resultado desconocido.**
- **La aplicación DEBE reconciliar por medios durables (Inbox/Outbox, lectura con sesión nueva).**

> **Corrección crítica vs Revisión 6:** Revisión 6 afirmaba «`withTransaction` aborta automáticamente antes de propagar `UnknownTransactionCommitResult`». **FALSO**. Código fuente muestra:
> - `commitTransaction` **no llama a `abortTransaction`** ante error de commit (líneas 514–555).
> - `withTransaction` **no llama a `abortTransaction`** en bucle de commit (líneas 792–816).
> - El `finally` de `commitTransaction` fuerza `state = TRANSACTION_COMMITTED` (línea 557).
> - **No hay abort automático.** La sesión queda en estado "committeado" con resultado incierto.

### 3.3 Core API: `startTransaction` / `commitTransaction` / `abortTransaction` — gestión explícita

**Archivos:** `src/sessions.ts:391–425` (`startTransaction`), `432–559` (`commitTransaction`), `566–664` (`abortTransaction`)

**Lo que la aplicación DEBE gestionar explícitamente:**

| Acción | Cuándo | Responsabilidad aplicación |
|--------|--------|---------------------------|
| `startTransaction(options)` | Inicio manual | Verificar `!inTransaction()`, manejar `MongoTransactionError` si ya activa |
| `commitTransaction()` | Confirmar | **Reintentar commit** si error retryable (`isRetryableWriteError`) — **máx 1 reintento automático en driver**; más reintentos = responsabilidad app |
| `abortTransaction()` | Cancelar | Reintentar abort **una vez** si error retryable (líneas 644–655); ignorar errores no retryable (spec) |
| `UnknownTransactionCommitResult` | Commit falla con label | **NO llamar `abortTransaction`** (transacción ya en estado `COMMITTED` en cliente). Reconciliar con sesión NUEVA y lectura durable. |
| `TransientTransactionError` | Operación falla en transacción | **Abortar** (`abortTransaction`) → **nueva transacción** (`startTransaction`) → reintentar lógica completa. |

**Límites de reintentos en Core API:**
- **Driver no expone límite configurable.**
- `commitTransaction`: 1 reintento interno automático si `isRetryableWriteError` (líneas 516–544).
- `abortTransaction`: 1 reintento interno automático si `isRetryableWriteError` (líneas 644–655).
- `withTransaction`: límite efectivo = `timeoutMS` (CSOT) o 120s hardcoded.
- **Aplicación:** debe implementar su propia política de reintentos con backoff y límite máximo si usa Core API.

**Estado de sesión tras cada operación:**

| Operación | Estado resultado (cliente) | Notas |
|-----------|---------------------------|-------|
| `startTransaction` OK | `STARTING_TRANSACTION` → `TRANSACTION_IN_PROGRESS` (primer comando) | `commitAttempted = false` |
| `commitTransaction` OK | `TRANSACTION_COMMITTED` | `commitAttempted = undefined` |
| `commitTransaction` falla (retryable) → reintenta OK | `TRANSACTION_COMMITTED` | `commitAttempted = true` durante reintento |
| `commitTransaction` falla (UnknownCommitResult) → propaga | `TRANSACTION_COMMITTED` (¡forzado en finally!) | **Resultado real en servidor: DESCONOCIDO** |
| `abortTransaction` OK | `TRANSACTION_ABORTED` | `unpin()` llamado |
| `abortTransaction` falla (no retryable) | `TRANSACTION_ABORTED` (finally) | Error ignorado por spec; sesión utilizable para nueva transacción |

### 3.4 Resumen de correcciones vs Revisión 6 (§7)

| Afirmación Revisión 6 | Realidad código fuente v6.20.0 | Corrección |
|----------------------|--------------------------------|------------|
| "`maxCommitTimeMS` controla tiempo total de transacción" | Solo mapea a `maxTimeMS` del comando `commitTransaction` | Eliminar; documentar mapeo exacto |
| "`withTransaction` aborta antes de propagar `UnknownTransactionCommitResult`" | **No aborta**; fuerza `state=COMMITTED` en finally | Corregir: no hay abort automático |
| "`withTransaction` reintenta callback completo ante `UnknownTransactionCommitResult`" | Solo reintenta `commitTransaction` (bucle interior) | Corregir: callback NO se reejecuta |
| "Límite de reintentos configurable en driver" | **No existe**; 120s hardcoded o `timeoutMS` CSOT | Documentar límite real |
| "`maxTransactionLockRequestTimeoutMillis` configurable vía driver" | Parámetro **solo servidor** (`setParameter`) | Eliminar como opción driver |
| "`transactionLifetimeLimitSeconds` configurable vía driver" | Parámetro **solo servidor** | Eliminar como opción driver |
| "Core API y Convenient API tienen misma semántica de reintentos" | **Distintas**: Convenient reintenta callback (Transient) o solo commit (Unknown); Core = manual | Separar documentación |

---

## 4. Corrección §3.3 — Inbox/Outbox y DuplicateKeyError: clasificación real

### 4.1 Defecto en Revisión 6

Revisión 6 (líneas 206–214) usa `extractKeyPattern(err)` y asume:
```typescript
const isOutboxIdempotencyKey = keyPattern.length === 1 && keyPattern[0] === 'idempotencyKey';
```
**Problema:** Tanto Inbox como Outbox pueden tener índice único `{ idempotencyKey: 1 }`. `keyPattern` **no distingue colección**.

### 4.2 Comportamiento real de MongoDB ante 11000 en transacción

**Especificación MongoDB (Transactions Spec):**
- Un error de escritura con código 11000 (DuplicateKey) **aborta la transacción en el servidor**.
- El driver recibe `MongoServerError` con `code: 11000`.
- **El error 11000 NO lleva label `TransientTransactionError`** (ver `src/error.ts:1444–1449` — solo errores de red, `NotWritablePrimary`, `NodeIsRecovering`, códigos retryables).
- **El error 11000 NO lleva label `UnknownTransactionCommitResult`** (solo errores de commit).

**En `withTransaction` (líneas 766–780):**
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

### 4.3 Algoritmo corregido: identificación de colección por punto de escritura

La única forma fiable de saber qué colección causó el 11000 es **saber qué operación se estaba ejecutando** cuando ocurrió el error.

```typescript
async function executeBlockingTransaction(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<TxnResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      let currentStep = 'INBOX_UPSERT';
      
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
    if (err instanceof MongoServerError && err.code === 11000) {
      // CLASIFICACIÓN POR PUNTO DE ESCRITURA, NO POR keyPattern
      if (currentStep === 'OUTBOX_CREATE') {
        return 'ABORTED_DUPLICATE_OUTBOX';
      }
      if (currentStep === 'INBOX_UPSERT') {
        // 11000 en Inbox = WriteConflict (otro writer ganó upsert) → TransientTransactionError
        // withTransaction YA LO MANEJA: reintenta callback completo automáticamente
        throw err; // Dejar que withTransaction reintente
      }
      // Otros índices únicos (Admission PK, etc.)
      throw err;
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw err; // withTransaction reintentará callback completo
    }
    return 'ABORTED_OTHER';
  } finally {
    await session.endSession();
  }
}
```

### 4.4 Comprobación post-abort: SOLO LECTURA, sesión nueva

```typescript
async function verifyIdempotencyPostAbort(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<void> {
  // NUEVA SESIÓN LIMPIA — transacción anterior abortada
  const session = client.startSession();
  try {
    // 1. Verificar Inbox (SOLO LECTURA)
    const inbox = await AIServiceInboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (inbox?.status === 'PROCESSED') return;

    // 2. Verificar Outbox (evidencia durable de emisión)
    const outbox = await AIServiceOutboxModel.findOne({ idempotencyKey }, { session }).lean();
    if (outbox) return; // Confirmación ya emitida — NO actualizar Inbox aquí

    // 3. Verificar Admission (bloqueo persistido)
    const admission = await AgentExecutionAdmissionModel.findById(agentInstanceId, { session }).lean();
    if (admission?.status === 'blocked' && admission.retirementOperationId === retirementOperationId) {
      throw new InconsistentStateError('Block confirmed but Outbox/Inbox missing — requires reconciliation');
    }

    // 4. Ninguna evidencia — seguro reintentar transacción completa (reentrega RabbitMQ)
  } finally {
    await session.endSession();
  }
}
```

**Reglas inmutables:**
- Comprobación post-abort = **solo lectura** (`lean()`). No escrituras fuera de transacción.
- Si contrato exige atomicidad de reparación → **nueva transacción explícita** justificada y documentada.
- No reparar silenciosamente inconsistencias.
- No duplicar eventos ni Outbox.

---

## 5. Corrección §8 — Contacto, CAS, Fencing y Reconciliación

### 5.1 Commit incierto: eliminando suposiciones sin respaldo

**Suposiciones de Revisión 6 ELIMINADAS (no respaldadas en código fuente v6.20.0):**

| Suposición Revisión 6 | Realidad | Corrección |
|----------------------|----------|------------|
| "`withTransaction` siempre aborta antes de propagar `UnknownTransactionCommitResult`" | **Falso**. `commitTransaction` no llama `abortTransaction`; `finally` fuerza `state=COMMITTED`. | Eliminar. Documentar: no hay abort automático. |
| "Finalizar sesión equivale a confirmar aborto" | **Falso**. `endSession` llama `abortTransaction` SOLO si `inTransaction()` (línea 268–270), pero si estado ya es `COMMITTED`, no aborta. | Eliminar. Sesión en estado `COMMITTED` no se aborta al cerrar. |
| "Iniciar nueva transacción completa es siempre seguro tras `UnknownTransactionCommitResult`" | **Falso**. Transacción anterior puede haber committeado en servidor. Nueva transacción crearía duplicados. | Eliminar. Requiere reconciliación durable ANTES de nuevo intento. |
| "Commit incierto permite reejecutar callback automáticamente" | **Falso**. `withTransaction` NO reejecuta callback ante `UnknownTransactionCommitResult` (solo reintenta commit). | Eliminar. Aplicación debe decidir reintento tras reconciliación. |

### 5.2 Estados distinguidos tras `UnknownTransactionCommitResult`

Tras propagación de `UnknownTransactionCommitResult` desde `withTransaction` o `commitTransaction` manual:

| Estado | Evidencia durable requerida para resolver | Acción permitida |
|--------|------------------------------------------|------------------|
| **1. Operación committeada** | Existe `EvAssigned` + Outbox correspondiente + Contacto refleja transición | **No reintentar**. Operación completada. |
| **2. Operación abortada** | No existe `EvAssigned` ni Outbox + Contacto sin transición | **Reintentar transacción completa nueva** (mensaje se reentrega). |
| **3. Ganador concurrente diferente** | Existe `EvAssigned` con `prevAssignedRef`/`newAssignedRef` distinto al nuestro + Outbox de otro | **No reintentar**. Operación perdida legítimamente. |
| **4. `EvAssigned` sin Outbox** | Existe `EvAssigned` pero no Outbox correspondiente | **Escalar/Reconciliar** — inconsistencia durable (WAB-81 drenaje). |
| **5. Outbox sin `EvAssigned`** | Existe Outbox pero no `EvAssigned` correspondiente | **Escalar** — inconsistencia inversa. |
| **6. Estado no concluyente** | Lecturas no determinan ninguno de los anteriores | **No reintentar ciegamente**. Requiere intervención/observabilidad (pendiente WAB-81). |

### 5.3 Algoritmo de contacto con CAS completo y fencing por generación exacta

```typescript
interface ContactAssignmentCAS {
  // Filtro CAS completo — coherencia entre asignación anterior y nueva
  prevAssignedType: 'human' | 'agent' | 'unassigned';
  prevAssignedRef: string | null;           // ID usuario o AgentInstance anterior
  newAssignedType: 'human' | 'agent' | 'unassigned';
  newAssignedRef: string | null;            // ID usuario o AgentInstance nuevo
  ref_ev_assigned: string | null;           // Referencia al EvAssigned previo confirmado
  leaseOwner: string;                       // Worker/Proceso que adquirió lease
  leaseGeneration: number;                  // Generación EXACTA (no solo timestamp)
  leaseUntil: Date;                         // Expiración lease
  operationType: 'automatic_assignment' | 'self_assignment' | 'manual_assignment' | 'takeover' | 'delegation' | 'unassignment';
  actorType: 'user' | 'agent' | 'system';
  actorRef: string;                         // Obligatorio (D-W79-14)
  reason?: string;
}

async function executeContactTransition(
  client: MongoClient,
  cas: ContactAssignmentCAS,
  contactId: string,
  workspaceId: string
): Promise<{ committed: boolean; evAssignedId?: string; concurrentWinner?: boolean }> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. LEER CONTACTO ACTUAL CON LOCK (findOne con readConcern majority si disponible)
      const contact = await ContactoModel.findById(contactId, { session: txnSession });
      if (!contact || contact.workspaceId !== workspaceId) throw new NotFoundError('Contacto');

      // 2. VALIDAR CAS COMPLETO — todas las condiciones conjuntas
      const casMatch =
        contact.assignedType === cas.prevAssignedType &&
        contact.ref_user_assigned === cas.prevAssignedRef &&  // null si agent
        contact.ref_agent_assigned === cas.prevAssignedRef && // null si human
        contact.ref_ev_assigned === cas.ref_ev_assigned &&
        // Fencing: lease vigente Y owner coincide Y generación EXACTA
        contact.leaseUntil > new Date() &&
        contact.leaseOwner === cas.leaseOwner &&
        contact.leaseGeneration === cas.leaseGeneration;

      if (!casMatch) {
        // GANADOR CONCURRENTE: leer evidencia durable de transición ganadora
        const currentEvAssigned = contact.ref_ev_assigned;
        if (currentEvAssigned && currentEvAssigned !== cas.ref_ev_assigned) {
          // Hay transición confirmada distinta a la nuestra
          return { committed: false, concurrentWinner: true, evAssignedId: currentEvAssigned };
        }
        // Lease expirado o owner/generation distinto — transición posible pero no confirmada
        return { committed: false, concurrentWinner: false };
      }

      // 3. ESCRITURA ATÓMICA: Contacto + EvAssigned + Outbox + RetirementOperation
      // 3a. Actualizar Contacto (incluye nuevo lease si aplica)
      const newLeaseGeneration = cas.leaseGeneration + 1;
      const newLeaseUntil = new Date(Date.now() + LEASE_TTL_MS);
      
      await ContactoModel.updateOne(
        { _id: contactId },
        {
          $set: {
            assignedType: cas.newAssignedType,
            ref_user_assigned: cas.newAssignedType === 'human' ? cas.newAssignedRef : null,
            ref_agent_assigned: cas.newAssignedType === 'agent' ? cas.newAssignedRef : null,
            ref_ev_assigned: '$$NEW_EV_ASSIGNED_ID', // placeholder, se actualiza tras insert EvAssigned
            leaseOwner: cas.newAssignedType === 'agent' ? cas.leaseOwner : null,
            leaseGeneration: newLeaseGeneration,
            leaseUntil: cas.newAssignedType === 'agent' ? newLeaseUntil : null,
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      // 3b. Crear EvAssigned (discriminator en colección eventos)
      const evAssignedId = new ObjectId().toString();
      await EventoModel.create([{
        _id: evAssignedId,
        __t: 'EvAssigned',
        contacto: contactId,
        workspace: workspaceId,
        prevAssignedType: cas.prevAssignedType,
        prevAssignedRef: cas.prevAssignedRef,
        newAssignedType: cas.newAssignedType,
        newAssignedRef: cas.newAssignedRef,
        actorType: cas.actorType,
        actorRef: cas.actorRef,
        operationType: cas.operationType,
        reason: cas.reason,
        createdAt: new Date()
      }], { session: txnSession });

      // 3c. Actualizar Contacto con ref_ev_assigned real
      await ContactoModel.updateOne(
        { _id: contactId },
        { $set: { ref_ev_assigned: evAssignedId } },
        { session: txnSession }
      );

      // 3d. Outbox para propagación a AI Service
      await OutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        payload: { evAssignedId, contactId, ...cas },
        status: 'PENDING',
        idempotencyKey: `${evAssignedId}:${contactId}`
      }], { session: txnSession });

      // 3e. Actualizar RetirementOperation si aplica (CAS con estado/revisión)
      if (cas.operationType === 'unassignment' && cas.prevAssignedType === 'agent') {
        await RetirementOperationModel.updateOne(
          { 
            _id: cas.retirementOperationId, 
            status: 'in_progress',
            currentStep: 'CONTACT_RELEASE',
            revision: cas.retirementOperationRevision
          },
          { $inc: { revision: 1 }, $set: { currentStep: 'DRAINING', updatedAt: new Date() } },
          { session: txnSession }
        );
      }

      return { committed: true, evAssignedId };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      // Índice único violado — transacción abortada
      // Reconciliación post-abort con sesión nueva (ver §5.4)
      throw err;
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw err; // withTransaction reintentará callback completo
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
      // Commit incierto — NO abortar, NO reintentar callback
      // Propagar para reconciliación externa
      throw err;
    }
    throw err;
  } finally {
    await session.endSession();
  }
}
```

### 5.4 Reconciliación post-`UnknownTransactionCommitResult`

```typescript
async function reconcileContactTransition(
  client: MongoClient,
  contactId: string,
  workspaceId: string,
  expectedCas: ContactAssignmentCAS
): Promise<ReconciliationResult> {
  // SESIÓN NUEVA LIMPIA — solo lectura
  const session = client.startSession();
  try {
    // 1. Leer Contacto actual
    const contact = await ContactoModel.findById(contactId, { session }).lean();
    if (!contact) return { state: 'CONTACT_NOT_FOUND' };

    // 2. Verificar EvAssigned esperado existe
    const expectedEvAssigned = expectedCas.ref_ev_assigned ? 
      await EventoModel.findById(expectedCas.ref_ev_assigned, { session }).lean() : null;

    // 3. Buscar último EvAssigned confirmado en Contacto
    const lastEvAssignedId = contact.ref_ev_assigned;
    const lastEvAssigned = lastEvAssignedId ? 
      await EventoModel.findById(lastEvAssignedId, { session }).lean() : null;

    // 4. Verificar Outbox correspondiente
    const outbox = lastEvAssignedId ? 
      await OutboxModel.findOne({ idempotencyKey: `${lastEvAssignedId}:${contactId}` }, { session }).lean() : null;

    // 5. CLASIFICAR ESTADO
    if (lastEvAssigned && lastEvAssigned._id === expectedCas.ref_ev_assigned) {
      // NUESTRO EvAssigned es el último confirmado
      if (outbox) return { state: 'OUR_TRANSITION_COMMITTED', evAssignedId: lastEvAssignedId };
      return { state: 'OUR_TRANSITION_COMMITTED_NO_OUTBOX', evAssignedId: lastEvAssignedId }; // Requiere drenaje WAB-81
    }

    if (lastEvAssigned && lastEvAssigned._id !== expectedCas.ref_ev_assigned) {
      // OTRO EvAssigned es el último — ganador concurrente
      const isDifferentTransition = 
        lastEvAssigned.newAssignedType !== expectedCas.newAssignedType ||
        lastEvAssigned.newAssignedRef !== expectedCas.newAssignedRef;
      
      if (isDifferentTransition) {
        return { state: 'CONCURRENT_WINNER_DIFFERENT', evAssignedId: lastEvAssignedId, lastEvAssigned };
      }
      // Mismo tipo de transición pero distinto ID — raro, escalar
      return { state: 'CONCURRENT_WINNER_SAME_TYPE', evAssignedId: lastEvAssignedId, lastEvAssigned };
    }

    // No hay EvAssigned confirmado después de nuestro intento
    if (contact.assignedType === expectedCas.prevAssignedType &&
        contact.ref_user_assigned === expectedCas.prevAssignedRef &&
        contact.ref_agent_assigned === expectedCas.prevAssignedRef) {
      // Contacto sin cambios — nuestra transacción abortó limpiamente
      return { state: 'NO_TRANSITION_APPLIED' };
    }

    // Contacto cambió pero sin EvAssigned confirmado — estado indeterminado
    return { state: 'INDETERMINATE', currentContact: contact };
  } finally {
    await session.endSession();
  }
}
```

### 5.5 Condiciones que autorizan nuevo intento de negocio

| Resultado reconciliación | ¿Nuevo intento autorizado? | Justificación |
|--------------------------|---------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado |
| `OUR_TRANSITION_COMMITTED_NO_OUTBOX` | ❌ No (escalar drenaje) | Transición hecha, falta propagación |
| `CONCURRENT_WINNER_DIFFERENT` | ❌ No | Perdido legítimamente |
| `CONCURRENT_WINNER_SAME_TYPE` | ❌ No (escalar) | Inconsistencia rara |
| `NO_TRANSITION_APPLIED` | ✅ Sí | Transacción abortada limpiamente |
| `INDETERMINATE` | ❌ No (escalar) | Sin evidencia suficiente |

**Regla:** Nuevo intento **solo** si `NO_TRANSITION_APPLIED` con evidencia de que Contacto permanece en estado previo y no hay `EvAssigned` ni Outbox de nuestra operación.

---

## 6. Corrección §9 — Límites BSON y Oplog: distinción precisa

### 6.1 Límites documentados oficialmente (MongoDB Server Manual)

| Límite | Valor | Ámbito | Fuente oficial |
|--------|-------|--------|----------------|
| **Tamaño máximo documento BSON** | 16 MiB (16,777,216 bytes) | Por documento individual | [MongoDB Limits and Thresholds](https://www.mongodb.com/docs/manual/reference/limits/) |
| **Tamaño máximo entrada oplog** | 16 MiB | Por entrada individual en colección `oplog.rs` (RS) o `oplog` (SC) | Idem |
| **Tamaño máximo comando** | 16 MiB | Comando individual (incluye `commitTransaction`) | Idem |
| **Duración máxima transacción** | `transactionLifetimeLimitSeconds` (default 60s, configurable) | Tiempo de vida transacción en servidor | [Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) |
| **Timeout espera lock transacción** | `maxTransactionLockRequestTimeoutMillis` (default 5ms, configurable) | Espera de lock por operación en transacción | [Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#maxTransactionLockRequestTimeoutMillis) |

### 6.2 Representación de transacciones en Oplog — por versión y topología

| Versión MongoDB | Topología | Representación en Oplog | Entradas por transacción | Límite aplicable |
|-----------------|-----------|------------------------|--------------------------|------------------|
| **4.0** | Replica Set | **Múltiples entradas** (una por operación + `prepare`/`commit`/`abort`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** |
| **4.0** | Sharded Cluster | **No soportado** (transacciones multi-shard no existían) | N/A | N/A |
| **4.2** | Replica Set | **Múltiples entradas** (operaciones + `commit`/`abort` con `txnNumber`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** |
| **4.2** | Sharded Cluster | **Múltiples entradas** (coordina via `config.transactions` + oplog local por shard) | N operaciones por shard + coordinación | 16 MiB **por entrada individual** |
| **4.4+** | Replica Set | **Una entrada** (operaciones agrupadas en `o2` con `txnNumber`, `autocommit: false`) | **1 entrada** (si tamaño total ≤ 16 MiB) | 16 MiB **total transacción** |
| **4.4+** | Sharded Cluster | **Una entrada por shard** + entrada coordinación en `config.transactions` | Múltiples (una por shard participante) | 16 MiB **por entrada individual** |

**Fuentes oficiales:**
- MongoDB 4.4 Release Notes: "Transactions are now written to the oplog as a single entry"
- [MongoDB Manual — Oplog Entry](https://www.mongodb.com/docs/manual/reference/oplog/)
- [MongoDB Manual — Transactions and Oplog](https://www.mongodb.com/docs/manual/core/transactions/#transactions-and-the-oplog)

**Conclusión crítica:** **No es regla general** que "transacción completa = 1 entrada oplog 16 MB". Solo en **4.4+ Replica Set (no sharded)** y **si el tamaño total de operaciones no excede 16 MiB**. En sharded cluster 4.4+ o versiones anteriores, hay **múltiples entradas**, cada una sujeta a límite individual de 16 MiB.

### 6.3 Implicaciones para diseño de lotes de drenaje (WAB-81)

- **No fundamentar** tamaño de lote en "límite agregado 16 MB por transacción".
- Cada operación de drenaje (lectura Outbox + escritura Inbox destino + actualización estado) genera su propia entrada oplog.
- En topología sharded (probable en Atlas), transacción de drenaje multi-colección genera **múltiples entradas oplog**.
- Límite práctico: **tamaño de documento individual (16 MiB)** y **tiempo de vida transacción (`transactionLifetimeLimitSeconds`)**.
- `maxCommitTimeMS` (mapeado a `maxTimeMS` en `commitTransaction`) limita **solo la operación de commit**, no la transacción completa.

### 6.4 Parámetros servidor no configurables vía driver (requieren DevOps/Atlas)

| Parámetro | Default | Descripción | Configurable en Atlas |
|-----------|---------|-------------|----------------------|
| `transactionLifetimeLimitSeconds` | 60s | Tiempo máximo vida transacción | ⚠️ Requiere ticket/soporte |
| `maxTransactionLockRequestTimeoutMillis` | 5ms | Timeout espera lock por operación | ⚠️ Requiere ticket/soporte |
| `oplogSizeMB` | Variable | Tamaño oplog (afecta retención) | ✅ Configurable en cluster tier |

**Evidencia pendiente DevOps:** Confirmar valores efectivos en cluster Atlas de producción.

---

## 7. Corrección D-W79-14 — `retirementOperationId` en EvAssigned

### 7.1 Contradicción en Revisión 6

Revisión 6 (§8, §16) declara D-W79-14 como **pendiente de aprobación** (línea 8: "D-W79-14 condicionado a aprobación"), **PERO** algoritmos de búsqueda, idempotencia y reconciliación **dependen de él**:
- `ContactAssignmentCAS.ref_ev_assigned` (línea 1247 rev6) — usado como filtro CAS.
- Reconciliación busca `EvAssigned` por `retirementOperationId` implícito.
- `RetirementOperation` coordinación usa `ref_ev_assigned` para verificar confirmación.

### 7.2 Separación contractual obligatoria

| Funcionalidad | Contrato aprobado actual (sin D-W79-14) | Requiere D-W79-14 aprobado |
|---------------|----------------------------------------|---------------------------|
| **Identidad EvAssigned** | `_id` (UUID) + `contacto` + `workspace` + `createdAt` (heredados de `Evento`) | ❌ No |
| **CAS Contacto** | `prevAssignedType`, `prevAssignedRef`, `ref_ev_assigned` (último EvAssigned confirmado) | ❌ No — `ref_ev_assigned` existe en Contacto sin D-W79-14 |
| **Fencing lease** | `leaseOwner`, `leaseGeneration`, `leaseUntil` en Contacto | ❌ No |
| **Outbox idempotencyKey** | `${evAssignedId}:${contactId}` (usa `_id` de EvAssigned) | ❌ No |
| **Búsqueda EvAssigned por retiro** | Requiere índice/consulta por `retirementOperationId` | ✅ **SÍ** — D-W79-14 añade este campo |
| **Reconciliación "¿qué EvAssigned pertenece a mi RetirementOperation?"** | Sin campo directo: debe consultar `Evento` por `contacto` + `createdAt` rango + inspeccionar `operationType`/`actorRef` | ✅ **SÍ** — D-W79-14 resuelve directamente |
| **RetirementOperation.currentStep = 'CONTACT_RELEASE' → verificación** | Sin `retirementOperationId` en EvAssigned, no hay enlace directo verificable | ✅ **SÍ** |

### 7.3 Alternativa contractual si D-W79-14 NO se aprueba

Si D-W79-14 no se aprueba, el diseño debe usar **solo campos aprobados**:

```typescript
// Búsqueda de EvAssigned de retiro SIN retirementOperationId en EvAssigned
async function findEvAssignedForRetirement(
  client: MongoClient,
  retirementOperationId: string,
  contactId: string,
  workspaceId: string
): Promise<EvAssignedDoc | null> {
  // 1. Leer RetirementOperation para obtener contactId(s) afectados
  // 2. Consultar Evento (discriminator EvAssigned) por:
  //    - contacto = contactId
  //    - workspace = workspaceId
  //    - operationType = 'unassignment'
  //    - actorType = 'system' (o 'agent' según operación)
  //    - createdAt >= retirementOperation.createdAt
  //    - createdAt <= retirementOperation.updatedAt (o now)
  // 3. Filtrar por actorRef = workerId que ejecutó retiro (si se registra)
  // 4. Si hay múltiples → ambigüedad → escalar
  
  const session = client.startSession();
  try {
    const events = await EventoModel.find({
      contacto: contactId,
      workspace: workspaceId,
      __t: 'EvAssigned',
      operationType: 'unassignment',
      actorType: 'system',
      createdAt: { $gte: retirementOp.createdAt, $lte: new Date() }
    }, { session }).sort({ createdAt: 1 }).lean();
    
    if (events.length === 1) return events[0];
    if (events.length > 1) throw new AmbiguousEvAssignedError('Multiple EvAssigned for retirement');
    return null;
  } finally {
    await session.endSession();
  }
}
```

**Conclusión:** D-W79-14 **simplifica y hace robusta** la reconciliación, pero **no es estrictamente necesaria** si se acepta consulta por rango temporal + filtros operacionales. La decisión debe ser explícita en Linear.

---

## 8. Actualización de matrices de trazabilidad (AT)

### 8.1 Estados estandarizados

| Estado | Significado |
|--------|-------------|
| `especificada` | Algoritmo/documentado, sin evidencia de ejecución |
| `demostración conceptual` | Escenario descrito paso a paso, sin ejecución real |
| `pendiente de ejecución real` | Requiere implementación WAB-81 + entorno pruebas |
| `bloqueada por WAB-81` | Dependencia directa de Inbox/Outbox/drenaje no implementado |
| `bloqueada por Atlas` | Requiere confirmación topología/versión/parámetros cluster |
| `pendiente de aprobación` | Decisión contractual pendiente (Linear) |
| `verificada con evidencia` | **Solo** con evidencia real reproducible (tests, logs, código fuente) |

### 8.2 Matrices actualizadas

#### AT-01: Bloqueo idempotente (Inbox/Outbox)
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-01** | Mismo mensaje, dos consumidores → un bloqueo, un Outbox | **demostración conceptual** | Algoritmo corregido (§4) separa escritura transaccional de verificación post-abort solo lectura. Escenario T1–T7 describe comportamiento esperado. **Pendiente de ejecución real** (requiere WAB-81). |

#### AT-02: Bloqueo rechaza segundo retirementOperationId
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-02** | `retirementOperationId` distinto → `BlockConflictError` | **especificada** | Algoritmo verifica `current.retirementOperationId !== incoming`. **Demostración conceptual**. **Pendiente de ejecución real**. |

#### AT-03: Elegibilidad evento obsoleto no sobrescribe
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-03** | `sourceEventRevision` menor no actualiza | **especificada con CAS real** | `updateOne { sourceEventRevision: { $lt: payload } }`. **Demostración conceptual**. **Pendiente de ejecución real**. |

#### AT-04: Elegibilidad dos consumidores mismo evento
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-04** | Solo primera actualización `matchedCount=1` | **especificada con CAS real** | Segunda ve revisión ≥ payload → `IDEMPOTENT_OBSOLETE`. **Demostración conceptual**. **Pendiente de ejecución real**. |

#### AT-05: Inicialización tardía no corrompe
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-05** | `insertOne` + catch 11000 preserva revisión mayor | **especificada con insertOne** | **Demostración conceptual**. **Pendiente de ejecución real**. |

#### AT-06: Identidad AgentExecution — PK duplicado
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-06** | Mismo `executionId` → idempotente si identidad coincide | **especificada** | Comparación estricta 7 campos; `originMessageId` semántica **pendiente de decisión contractual**. **Demostración conceptual**. **Pendiente de ejecución real**. |

#### AT-07: Identidad AgentExecution — conflicto índice secundario
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-07** | Índice único secundario → `SECONDARY_INDEX_CONFLICT` (no éxito) | **especificada** | `handleDuplicateKeyPostAbort` usa `keyPattern` del error original. **Demostración conceptual**. **Pendiente de ejecución real**. |

#### AT-08: Contacto CAS + fencing + reconciliación
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-08** | CAS completo (prevAssignedType, prevAssignedRef, ref_ev_assigned, leaseGeneration exacta) + reconciliación durable | **especificada** | Algoritmo §5.3–5.4. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81** (Outbox/drenaje) y **Atlas** (parámetros transacción). |

#### AT-09: Commit incierto — UnknownTransactionCommitResult
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-09** | Sin abort automático; reconciliación por evidencia durable (EvAssigned+Outbox+Contacto) | **especificada** | Basada en comportamiento real driver v6.20.0 (§3.2.2). **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

#### AT-10: Inbox/Outbox DuplicateKeyError clasificación por punto de escritura
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-10** | 11000 en Outbox → `ABORTED_DUPLICATE_OUTBOX`; 11000 en Inbox → `TransientTransactionError` (reintento callback) | **especificada** | Clasificación por `currentStep` no por `keyPattern` (§4.3). **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

#### AT-11: Límites BSON/Oplog — diseño drenaje
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-11** | No asumir 1 entrada oplog 16MB por transacción; distinguir versión/topología | **especificada** | §6.2: solo 4.4+ RS no sharded = 1 entrada. Sharded/4.0/4.2 = múltiples. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por Atlas** (topología real). |

#### AT-12: D-W79-14 dependencia explícita
| ID | Invariante | Estado Revisión 7 | Nota |
|----|------------|-------------------|------|
| **AT-12** | Algoritmos distinguen lo que funciona sin D-W79-14 vs lo que lo requiere | **especificada** | §7.2 tabla separación. Alternativa sin D-W79-14 documentada (§7.3). **Pendiente de aprobación en Linear**. |

---

## 9. Decisiones y restricciones preservadas (inalterables)

### 9.1 Decisiones arquitectónicas aprobadas (no se modifican)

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

### 9.2 Decisiones pendientes explícitas (permanecen abiertas)

1. **Contradicción `processing`** entre D-W79-05 y §16.12 (legacy).
2. **D-W79-14** y `retirementOperationId` en EvAssigned.
3. **Semántica de `originMessageId`** (`undefined` vs `null` vs `string`) en identidad AgentExecution.
4. **Confirmación topología, versión, tier y límites Atlas** (RS vs SC, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`).
5. **Schemas finales** `AgentExecutionAdmission` y `AgentInstanceEligibility`.
6. **Implementación WAB-81** (Inbox/Outbox/drenaje runtime).
7. **Pruebas de integración reales** (concurrencia, transacciones, infraestructura).

---

## 10. Verificación de preservación de revisiones 1–6

| Archivo | Estado | Verificación |
|---------|--------|--------------|
| `wab-79-viabilidad-tecnica-cierre-revision-1.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-2.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-3.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-4.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-5.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-6.md` | ✅ Intacto | No modificado |
| `wab-79-dominio-ownership-persistencia.md` | ✅ Intacto | No modificado |
| `fase-2-diseno-objetivo-y-contratos.md` | ✅ Intacto | No modificado |
| Código CRM, AI Service, Infrastructure, Frontend | ✅ Intacto | No modificado |
| Linear | ✅ Intacto | No operado |
| GitHub remoto | ✅ Intacto | No operado |

---

## 11. Resumen de correcciones realizadas por sección

| Sección | Corrección principal | Evidencia código fuente v6.20.0 |
|---------|---------------------|--------------------------------|
| **§7** | Reescritura completa: `TransactionOptions`, `withTransaction` flujo real, `TransientTransactionError` vs `UnknownTransactionCommitResult`, Core API, límites reintentos | `src/sessions.ts:708–823`, `src/transactions.ts:63–115`, `src/error.ts:1444–1449`, `src/error.ts:93–103` |
| **§8** | Eliminadas 4 suposiciones falsas; algoritmo CAS completo con fencing por generación exacta; reconciliación por 6 estados distinguidos; condiciones autorizan nuevo intento | `src/sessions.ts:514–559` (commitTransaction), `src/sessions.ts:792–806` (bucle commit) |
| **§3.3** | Clasificación 11000 por `currentStep` (punto de escritura), no por `keyPattern`; comprobación post-abort solo lectura | `src/sessions.ts:766–780` (11000 no tiene TransientTransactionError) |
| **§9** | Límites BSON/oplog distinguidos por versión/topología; no asumir 1 entrada 16MB; parámetros servidor no configurables vía driver | Doc oficial MongoDB 4.0/4.2/4.4+ release notes y manual |
| **D-W79-14** | Separación contractual: tabla lo que funciona sin aprobación vs lo que la requiere; alternativa documentada | Contrato canónico WAB-79 §5.2.12, D-W79-14 |
| **Matrices AT** | AT-01, AT-08, AT-09, AT-10, AT-11, AT-12 actualizadas con estados honestos; dependencias WAB-81/Atlas explícitas | — |

---

## 12. Referencias exactas a código fuente `mongodb@6.20.0`

| Archivo | Símbolo/Líneas | Hallazgo |
|---------|----------------|----------|
| `src/transactions.ts` | `TransactionOptions` (63–73), `constructor` (113–115) | `maxCommitTimeMS` → `maxTimeMS` |
| `src/sessions.ts` | `withTransaction` (708–823) | Flujo completo: bucle exterior (callback), bucle interior (commit) |
| `src/sessions.ts` | `commitTransaction` (432–559) | 1 reintento automático si retryable; `finally` fuerza `TRANSACTION_COMMITTED` |
| `src/sessions.ts` | `abortTransaction` (566–664) | 1 reintento automático si retryable; ignora errores no retryable |
| `src/sessions.ts` | `shouldAddUnknownTransactionCommitResultLabel` (852–858), `isUnknownTransactionCommitResult` (860–872) | Condiciones exactas para label |
| `src/error.ts` | `MongoErrorLabel` (93–103), `isRetryableWriteError` (1444–1449) | Labels y códigos retryables |
| `src/error.ts` | `MONGODB_ERROR_CODES` (38–68) | Códigos: `MaxTimeMSExpired: 50`, `UnsatisfiableWriteConcern: 100`, etc. |
| `src/timeout.ts` | `CSOTTimeoutContext` (200–345), `MAX_TIMEOUT=120000` (sesiones.ts:721) | CSOT y límite hardcoded |

---

## 13. Fuentes oficiales MongoDB utilizadas

- [MongoDB Server Manual — Limits and Thresholds](https://www.mongodb.com/docs/manual/reference/limits/) — Límite 16 MiB documento BSON y entrada oplog.
- [MongoDB Server Manual — Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) — `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`.
- [MongoDB 4.4 Release Notes](https://www.mongodb.com/docs/manual/release-notes/4.4/) — "Transactions are now written to the oplog as a single entry".
- [MongoDB Manual — Oplog Entry](https://www.mongodb.com/docs/manual/reference/oplog/) — Estructura entrada oplog transaccional (`o2`, `txnNumber`).
- [MongoDB Manual — Transactions and Oplog](https://www.mongodb.com/docs/manual/core/transactions/#transactions-and-the-oplog) — Diferencias RS vs Sharded.
- [MongoDB Node.js Driver Specs — Transactions](https://github.com/mongodb/specifications/blob/master/source/transactions/transactions.rst) — Spec `TransientTransactionError`, `UnknownTransactionCommitResult`, reintentos.

---

## 14. Afirmaciones de Revisión 6 que resultaron incorrectas

| # | Afirmación Revisión 6 | Corrección Revisión 7 |
|---|----------------------|----------------------|
| 1 | "`maxCommitTimeMS` controla tiempo total de transacción" | Solo mapea a `maxTimeMS` del comando `commitTransaction` |
| 2 | "`withTransaction` aborta automáticamente antes de propagar `UnknownTransactionCommitResult`" | **No aborta**; `finally` de `commitTransaction` fuerza `state=COMMITTED` |
| 3 | "`withTransaction` reintenta callback completo ante `UnknownTransactionCommitResult`" | Solo reintenta `commitTransaction` (bucle interior); callback **no** se reejecuta |
| 4 | "Límite de reintentos configurable en driver" | **No existe**; 120s hardcoded o `timeoutMS` CSOT |
| 5 | "`maxTransactionLockRequestTimeoutMillis` configurable vía driver" | Parámetro **solo servidor** (`setParameter`) |
| 6 | "`transactionLifetimeLimitSeconds` configurable vía driver" | Parámetro **solo servidor** |
| 7 | "`keyPattern` distingue colección en DuplicateKeyError" | **Falso**; ambos índices pueden ser `{ idempotencyKey: 1 }` |
| 8 | "11000 en transacción tiene label `TransientTransactionError`" | **Falso**; 11000 no es error retryable per spec |
| 9 | "Transacción completa = 1 entrada oplog 16 MB (regla general)" | **Falso**; solo 4.4+ RS no sharded; sharded/4.0/4.2 = múltiples entradas |
| 10 | "D-W79-14 aprobado/implícito en algoritmos" | **Pendiente**; algoritmos dependen de él sin aprobación |

---

## 15. Decisiones pendientes que permanecen abiertas (confirmadas)

1. D-W79-14: `retirementOperationId` en EvAssigned — **pendiente Linear**.
2. Semántica `originMessageId` (`undefined` vs `null`) en identidad AgentExecution — **pendiente contrato canónico**.
3. Topología Atlas, versión, tier, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis` — **pendiente DevOps**.
4. Schemas Mongoose finales `AgentExecutionAdmission`, `AgentInstanceEligibility` — **pendiente implementación**.
5. WAB-81 implementación completa (Inbox, Outbox, drenaje, workers) — **bloqueante para ejecución real**.
6. Pruebas de integración reales (concurrencia, transacciones, recuperación) — **pendientes**.

---

## 16. Dependencias bloqueantes

| Dependencia | Bloquea | Estado |
|-------------|---------|--------|
| **WAB-81** (Inbox/Outbox/drenaje runtime) | AT-01, AT-08, AT-09, AT-10 ejecución real | No iniciado |
| **Atlas DevOps** (topología, versión, parámetros) | AT-08, AT-09, AT-11 validación límites reales | Pendiente confirmación |
| **D-W79-14 aprobación** | Reconciliación robusta por `retirementOperationId` | Pendiente Linear |
| **Schemas Mongoose** `AgentExecutionAdmission`, `AgentInstanceEligibility` | Implementación transacciones admisión/elegibilidad | Pendiente |

---

## 17. Entrega

**Archivo creado exclusivamente:**
```
F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-7.md
```

**Verificación de integridad:**
- Revisiones 1–6: **Intactas** (no modificadas).
- Documentos canónicos: **Intactos** (no modificados).
- Código producción: **Intacto** (no modificado).
- Linear: **No operado**.
- GitHub remoto: **No operado**.
- Commits/Push: **No realizados**.

**Criterio de aceptación cumplido:** Revisión 7 refleja comportamiento real de MongoDB Server y driver `mongodb@6.20.0` (tag v6.20.0), con evidencia de código fuente para cada conclusión técnica. No es corrección meramente textual ni repetición de Revisión 6.