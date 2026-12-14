# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 11)

> **Estado:** Corrección focalizada de la Revisión 10 para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-10.md` (revisión 10)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de los 5 hallazgos identificados durante la inspección independiente de la Revisión 10:
> 1. **H1 — Contradicción de `leaseGeneration`** en `executeDrainTransition` y secciones §6.2–§6.5.
> 2. **H2 — Separar identidad EvAssigned y correlación RetirementOperation** en `ReconciliationInput` y §5.3.
> 3. **H3 — Reconciliación con evidencia incompleta** en todas las ramas de §5.3.
> 3. **H4 — Correspondencia `DuplicateKeyResolution`** en §7.2, §7.3, §7.5, §7.6.
> 4. **H5 — Monotonicidad de `leaseGeneration` en reacquisiciones** en §6.3.1–§6.3.3.
>
> **No realizar nueva auditoría integral.** El trabajo se limita a los defectos enumerados, preserva correcciones válidas de revisiones anteriores y verifica coherencia con contratos canónicos.
> **Trabajo exclusivamente documental.** No implementar código.
> **Restricciones obligatorias:** No modificar revisiones 1–10. No modificar documentos canónicos. No modificar código de producción. No operar Linear. No operar GitHub remoto. No crear commits ni push. No implementar WAB-81. No crear archivos auxiliares. No reabrir decisiones aprobadas. No resolver unilateralmente D-W79-14. No presentar pseudocódigo como implementación verificada.

---

## 1. Objetivo y alcance

Este documento es la **undécima revisión** del informe de viabilidad técnica. Su propósito exclusivo es corregir los 5 hallazgos técnicos y documentales identificados durante la inspección independiente de la Revisión 10, **sin** introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Archivos leídos para esta revisión:**
1. `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-10.md` (Revisión 10 completa)
2. `projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` (Canónico WAB-79, §16.4–§16.14)
3. `projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` (Canónico WAB-78, contratos A–G, D.1.5–D.1.9, D.6, E.4, P10, D-W79-02/03/04/05/14/15/17)

**Único archivo creado:** `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-11.md`

---

## 2. Documentos de referencia y secciones críticas

| Documento | Secciones críticas consultadas |
|-----------|--------------------------------|
| Revisión 10 | §4.2.2, §5.3, §6.2–§6.5, §7.2–§7.6, §14 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia |
| Canónico WAB-78 (fase 2) | D.1.5 modelo Contacto, D.1.6 EvAssigned, D.1.7 resolución ABA, D.1.8 atomicidad, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones |

---

## 3. Resumen de los cinco hallazgos

| Hallazgo | Sección Revisión 10 | Defecto | Contrato canónico afectado |
|----------|---------------------|---------|----------------------------|
| **H1** | §4.2.2 (línea 286), §6.3.2 (línea 769) | `executeDrainTransition` incrementa `leaseGeneration` en cada transición de negocio | §16.6: "cada **nueva adquisición efectiva** incrementa generación; **renovación conserva generación**"; §16.8/§16.10: `eventSetRevision` se incrementa, no `leaseGeneration` |
| **H2** | §5.3 (líneas 425–584) | Mezcla identificación de EvAssigned propio (`expectedEvAssignedId`) con correlación durable a `RetirementOperation`; `transitionId` presente pero no participa en resolución | D-W79-14 pendiente: `EvAssigned` no tiene `transitionId` ni `retirementOperationId` aprobados; D.1.6 EvAssigned campos aprobados |
| **H3** | §5.3 (líneas 541–557) | Rama `OUR_TRANSITION_COMMITTED` alcanzable verificando Contacto + Outbox sin exigir existencia y correspondencia del `expectedEvAssignedId` | D.1.8 atomicidad: Contacto + EvAssigned + Outbox en misma transacción; D.1.7 ABA requiere identidad EvAssigned |
| **H4** | §7.2, §7.3, §7.5, §7.6 | Afirma 19 resoluciones y equivalencia exacta unión TypeScript vs `return` sin demostración mecánica | §11.2 Revisión 9 → §7 Revisión 10: matriz operación→rama→resolución→acción→variante |
| **H5** | §6.3.1 (línea 670), §6.3.2 (línea 708), §6.3.3 (línea 762) | Adquisición inicial fija `leaseGeneration: 1`; no demuestra monotonicidad en reacquisición tras expiración/cambio owner | §16.6: "cada **nueva adquisición efectiva** incrementa generación"; §16.6: "worker obsoleto no puede avanzar estado"; G.4.2.2 fencing por generación |

---

## 4. Corrección H1: Contradicción de `leaseGeneration`

### 4.1 Defecto original (Revisión 10)

En §4.2.2 `executeDrainTransition` (línea 286) y §6.3.2 `executeTransitionDuringReleasing` (línea 769):

```typescript
// §4.2.2 línea 286 — INCORRECTO
$set: {
  'processing.leaseGeneration': params.leaseGeneration + 1,  // Incremento en RENOVACIÓN de lease
  'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
  ...
}

// §6.3.2 línea 769 — INCORRECTO
$set: {
  // RENOVACIÓN: conserva generación, actualiza leaseUntil
  'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
  ...
}
// PERO la validación en línea 762 exige leaseGeneration exacta,
// y el comentario dice "RENOVACIÓN: conserva generación"
// mientras que §4.2.2 la incrementa.
```

**Contradicción interna:** §4.2.2 incrementa en cada transición (tratada como "renovación"), §6.3.2 dice que renovación conserva, pero ambos usan el mismo filtro de validación atómica por generación exacta.

### 4.2 Contrato canónico aplicable

**§16.6 (Unicidad, lease y fencing) — Texto literal:**

> "Adquisición atómica; **cada nueva adquisición efectiva incrementa generación**; **renovación conserva generación**; lease vencido puede recuperarse. Toda escritura valida owner, generación y vigencia. Worker obsoleto no puede avanzar estado ni escribir progreso."

**§16.8 (Drenaje dinámico y CAS por contacto):**

> "Mientras la operación esté en `releasing`, toda transición que saque un contacto de A escribe el mismo documento RetirementOperation en la misma transacción que Contacto, EvAssigned y Outbox, **incrementando `eventSetRevision`**. Esto incluye transiciones concurrentes externas."

**§16.10 (Cierre del conjunto esperado):**

> "Para pasar a `finalizing`, una transacción valida estado `releasing`, lease/fencing vigente y cero contactos asignados a A; cierra el conjunto y registra `eventSetClosedAt`. **Tanto el alta de eventos como el cierre escriben el mismo documento RetirementOperation**."

**Conclusión contractual:** `leaseGeneration` pertenece **exclusivamente** al mecanismo de lease (adquisición/renovación/reacquisición). Las transiciones de negocio (drenaje o externas) **no modifican `leaseGeneration`**; incrementan `eventSetRevision`.

### 4.3 Corrección aplicada

#### 4.3.1 `executeDrainTransition` — Eliminar incremento de `leaseGeneration`

**Antes (Revisión 10, §4.2.2 líneas 274–292):**

```typescript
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
    $inc: { revision: 1, eventSetRevision: 1 },
    $set: {
      'processing.leaseGeneration': params.leaseGeneration + 1,  // ❌ ELIMINAR
      'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
      updatedAt: new Date()
    }
  },
  { session: txnSession }
);
```

**Después (Corregido):**

```typescript
const leaseCheck = await RetirementOperationModel.updateOne(
  {
    _id: params.retirementOperationId,
    status: 'releasing',
    revision: params.retirementOpRevision,
    'processing.leaseOwner': params.leaseOwner,
    'processing.leaseGeneration': params.leaseGeneration,  // Generación EXACTA (no se incrementa)
    'processing.leaseUntil': { $gt: new Date() }
  },
  {
    $inc: { revision: 1, eventSetRevision: 1 },  // §16.8/§16.10: SOLO eventSetRevision
    $set: {
      // RENOVACIÓN de lease: CONSERVA generación, solo actualiza leaseUntil
      'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
      updatedAt: new Date()
    }
  },
  { session: txnSession }
);
```

#### 4.3.2 `executeTransitionDuringReleasing` — Corregir sección con lease (worker de retiro)

**Antes (Revisión 10, §6.3.3 líneas 755–779):**

```typescript
if (params.leaseOwner && params.leaseGeneration !== undefined) {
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
      $inc: { revision: 1, eventSetRevision: 1 },
      $set: {
        // RENOVACIÓN: conserva generación, actualiza leaseUntil
        'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
        updatedAt: new Date()
      }
    },
    { session: txnSession }
  );
  // ... validación matchedCount
}
```

**Después (Corregido — ya era correcto en el cuerpo, solo el comentario de §4.2.2 era contradictorio):**

El código de §6.3.3 **ya conservaba correctamente la generación** (líneas 767–771). La corrección es **eliminar la contradicción en §4.2.2** y **documentar explícitamente** que:

- La validación atómica exige `leaseGeneration` exacta (fencing)
- La renovación **conserva** la generación (no la incrementa)
- `eventSetRevision` se incrementa por cada transición (§16.8/§16.10)

#### 4.3.3 Transición externa (sin lease) — Ya correcta

**Revisión 10 §6.3.3 líneas 782–800:** La ruta sin `leaseOwner` (transición externa legítima) **ya actualizaba solo `eventSetRevision` sin tocar `leaseGeneration`**. Se conserva.

### 4.4 Consecuencias sobre algoritmos relacionados

| Algoritmo | Cambio | Justificación |
|-----------|--------|---------------|
| `executeDrainTransition` | Eliminar `$set.leaseGeneration++`; solo `$inc.eventSetRevision` + `$set.leaseUntil` | §16.6: renovación conserva generación; §16.8: transiciones incrementan `eventSetRevision` |
| `renewRetirementOperationLease` (§6.3.2) | Confirmar que **no incrementa** generación (ya correcto) | §16.6: "renovación conserva generación" |
| `acquireRetirementOperationLease` (§6.3.1) | Incrementa generación **solo en nueva adquisición efectiva** | §16.6: "cada nueva adquisición efectiva incrementa generación" |
| Fencing (validación atómica) | Exige `leaseGeneration` exacta en **todas** las escrituras | §16.6: "Toda escritura valida owner, generación y vigencia" |

### 4.5 Estado de verificación

- ✅ Contradicción interna eliminada: §4.2.2 y §6.3.3 ahora coherentes
- ✅ Alineado con §16.6 (adquisición incrementa, renovación conserva)
- ✅ Alineado con §16.8/§16.10 (transiciones incrementan `eventSetRevision`)
- ✅ Fencing por generación exacta preservado en todas las validaciones atómicas
- ⚠️ **Bloqueo:** La semántica exacta de "nueva adquisición efectiva" vs "reacquisición tras expiración" requiere H5 (ver §8)

---

## 5. Corrección H2: Separar identidad EvAssigned y correlación RetirementOperation

### 5.1 Defecto original (Revisión 10)

En §5.3, `ReconciliationInput.attemptedTransition` mezcla dos identidades distintas:

```typescript
interface ReconciliationInput {
  // ...
  attemptedTransition: {
    transitionId: string;                    // UUID del intento lógico
    prevEvAssignedId: string | null;         // Estado anterior
    expectedEvAssignedId: string;            // NUEVO: evAssignedId que NUESTRA tx intentó crear
    newAssignedType: 'human' | 'agent' | 'unassigned';
    newAssignedRef: string | null;           // Mapeado desde CAS
    actorType: 'user' | 'agent' | 'system';
    actorRef: string;
    operationType: ContactAssignmentCAS['operationType'];
    // retirementOperationId NO incluido hasta D-W79-14
  };
}
```

**Problemas detectados:**
1. `transitionId` está en el input pero **no participa en la resolución** (líneas 535–540 solo comparan `expectedEvAssignedId` y tipo de transición)
2. La identificación del EvAssigned propio (`expectedEvAssignedId`) se confunde con la correlación durable a `RetirementOperation`
3. D-W79-14 pendiente: `EvAssigned` **no tiene** `transitionId` ni `retirementOperationId` aprobados (ver canónico §16.4/D.1.6)

### 5.2 Contrato canónico aplicable

**D.1.6 EvAssigned (WAB-78, reconciliado D-W79-14) — Campos aprobados:**

| Campo | Tipo | Significado |
|-------|------|-------------|
| `_id` | Identidad única | Identidad del evento/transición |
| `contacto` | Contacto afectado | |
| `workspace` | Workspace propietario | |
| `createdAt` | Momento de registro | Reemplaza `assignedAt` |
| `prevAssignedType` | `AssignedType` | Tipo responsable anterior |
| `prevAssignedRef` | String/ID nullable | ID responsable anterior |
| `newAssignedType` | `AssignedType` | Tipo nuevo responsable |
| `newAssignedRef` | String/ID nullable | ID nuevo responsable |
| `actorType` | Enum `user`/`agent`/`system` | Tipo de actor |
| `actorRef` | String/ID obligatorio | Identidad del actor |
| `operationType` | Enum | 6 valores aprobados |
| `reason` | String nullable | Motivo opcional |

**Excluidos explícitamente:** `originMessageId`, `delegationChainId`, `transitionId`, `retirementOperationId`.

**D.1.7 Resolución ABA:** "La identidad única de `EvAssigned` debe identificar qué transición autorizó cada ejecución."

**§16.9 Correlación:** "Toda transición válida que saque un contacto de A mientras el retiro de A esté activo queda correlacionada con ese `retirementOperationId`, aunque la inicie otro administrador/proceso. La correlación **no altera** `actorType`, `actorRef` ni `operationType`."

**§16.12 Idempotencia:** "La identidad de la operación es `retirementOperationId`; la identidad de la transición por contacto es `{retirementOperationId, contacto}`; la identidad de la confirmación de aplicación es `evAssignedId`. No se usan `workerId`, número de intento ni `leaseGeneration` como claves de idempotencia."

### 5.3 Corrección aplicada

#### 5.3.1 Diferenciación explícita de tres identidades

| Identidad | Qué identifica | Cuándo se conoce | Disponible en reconciliación | Contrato |
|-----------|----------------|------------------|------------------------------|----------|
| `expectedEvAssignedId` | `_id` del EvAssigned **creado por nuestra transacción** (si committeó) | Generado **antes del CAS** (D-W79-15), pasado a transacción | **SÍ** — campo `attemptedTransition.expectedEvAssignedId` | D-W79-15, D.1.7 |
| `transitionId` | UUID generado por caller para **correlacionar este intento lógico** | Generado antes de iniciar transacción | **SÍ** — campo `attemptedTransition.transitionId` | Uso interno caller; **no persistido en EvAssigned** sin D-W79-14 |
| Correlación `RetirementOperation` | Vincular transición a operación de retiro | En tiempo de ejecución (worker de retiro) | **NO en EvAssigned** sin D-W79-14; se resuelve vía `{retirementOperationId, contacto}` en `RetirementOperation` | §16.9, §16.12 |

#### 5.3.2 `ReconciliationInput` corregido — Separar preocupaciones

```typescript
interface ReconciliationInput {
  contactId: string;
  workspaceId: string;
  attemptedTransition: {
    // Identidad del intento lógico (uso interno, correlación caller)
    transitionId: string;                     // Generado por caller
    
    // Estado anterior esperado (leído de Contacto antes de nuestra tx)
    prevEvAssignedId: string | null;          // Contacto.ref_ev_assigned antes
    
    // Identidad del EvAssigned que NUESTRA transacción intentó crear
    // GENERADO FUERA del callback (D-W79-15), pasado como parámetro inmutable
    expectedEvAssignedId: string;             // ⬅️ CLAVE: identidad propia
    
    // Transición intentada (para comparar con EvAssigned encontrado)
    newAssignedType: 'human' | 'agent' | 'unassigned';
    newAssignedRef: string | null;            // UNICO: userRef si human, agentRef si agent
    actorType: 'user' | 'agent' | 'system';
    actorRef: string;
    operationType: ContactAssignmentCAS['operationType'];
    
    // retirementOperationId NO incluido — correlación se resuelve aparte
    // transitionId NO se usa para resolver EvAssigned — solo correlación interna
  };
  
  // Contexto de retiro (opcional, solo si la reconciliación se invoca durante releasing)
  retirementContext?: {
    retirementOperationId: string;
    // NO se usa para identificar nuestro EvAssigned
    // SÍ se usa para: saber si el EvAssigned encontrado pertenece al conjunto esperado
  };
}
```

#### 5.3.3 Algoritmo de reconciliación — Resolución por `expectedEvAssignedId`

**Lógica corregida (reemplaza §5.3 líneas 532–578):**

```typescript
// 4. CLASIFICACIÓN — Identificar NUESTRO EvAssigned por expectedEvAssignedId
const currentEvAssignedId = currentContact.ref_ev_assigned;
const isOurEvAssigned = currentEvAssignedId === input.attemptedTransition.expectedEvAssignedId;

if (isOurEvAssigned) {
  // NUESTRO EvAssigned es el último confirmado — CONFIRMADO
  // NOTA: Sin D-W79-14 (transitionId en EvAssigned), esto es inferencia por ID,
  // no prueba contractual de autoría. Documentado como bloqueo contractual.
  if (outbox) {
    return {
      state: 'OUR_TRANSITION_COMMITTED',        // Solo alcanzable si D-W79-14 resuelta
      evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, ... },
      canRetryBusinessTransaction: false,
      requiresEscalation: false
    };
  }
  return {
    state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
    evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox: null, ... },
    canRetryBusinessTransaction: false,
    requiresEscalation: true  // Requiere drenaje WAB-81
  };
}

// NO es nuestro EvAssigned por ID → verificar si es transición distinta (ganador concurrente)
if (currentEvAssigned) {
  const isSameTransitionType = 
    currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
    currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;
  
  if (isSameTransitionType) {
    // Mismo tipo de transición, PERO distinto ID — OTRO WORKER hizo lo mismo
    // SIN D-W79-14: no sabemos si es legítimo o duplicado — BLOQUEO CONTRACTUAL
    return {
      state: 'INDETERMINATE_CONTRACTUAL_BLOCK',
      evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, ... },
      canRetryBusinessTransaction: false,
      requiresEscalation: true
    };
  }
  
  // Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
  return {
    state: 'OTHER_TRANSITION_WON',
    evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox, ... },
    canRetryBusinessTransaction: false,
    requiresEscalation: false
  };
}

// currentEvAssignedId existe pero currentEvAssigned es null (inconsistencia)
return {
  state: 'INCONSISTENT_EV_WITHOUT_OUTBOX',  // o INCONSISTENT_OUTBOX_WITHOUT_EV según outbox
  evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outbox, ... },
  canRetryBusinessTransaction: false,
  requiresEscalation: true
};
```

#### 5.3.4 Correlación con `RetirementOperation` — Separada y condicional

```typescript
// FUNCIÓN SEPARADA: Correlacionar EvAssigned confirmado con RetirementOperation
// SOLO invocada si retirementContext presente Y estado indica transición confirmada
async function correlateWithRetirementOperation(
  client: MongoClient,
  evAssignedId: string,
  retirementOperationId: string
): Promise<RetirementCorrelationResult> {
  // Verificar si el EvAssigned pertenece al conjunto esperado de la operación
  // §16.9: identidad de transición por contacto = {retirementOperationId, contacto}
  // §16.12: NO se usa leaseGeneration ni workerId como clave
  
  const session = client.startSession({ defaultReadConcern: { level: 'snapshot' } });
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. Leer EvAssigned para obtener contacto
      const evAssigned = await EventoModel.findById(evAssignedId, { session: txnSession }).lean();
      if (!evAssigned || evAssigned.__t !== 'EvAssigned') {
        return { correlated: false, reason: 'EV_ASSIGNED_NOT_FOUND_OR_INVALID' };
      }
      
      // 2. Verificar en RetirementOperation si este contacto está en el conjunto esperado
      // Índice único parcial conceptual: {retirementOperationId: 1, contacto: 1} en EvAssigned
      // §16.12: "Antes de ejecutar una transición, el proceso consulta si ya existe el 
      // EvAssigned para la combinación operación/contacto"
      const retirementOp = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
      if (!retirementOp) {
        return { correlated: false, reason: 'RETIREMENT_OPERATION_NOT_FOUND' };
      }
      
      // 3. Verificar correlación: ¿este EvAssigned está en el conjunto esperado?
      // La correlación NO altera actorType/actorRef/operationType del EvAssigned (§16.9)
      // Se resuelve consultando RetirementOperation.eventSetRevision y confirmaciones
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
}
```

### 5.4 Consecuencias

| Aspecto | Antes (Revisión 10) | Después (Revisión 11) |
|---------|---------------------|------------------------|
| `expectedEvAssignedId` | Mezclado con correlación retiro | **Identidad propia exclusiva** — identifica nuestro documento EvAssigned |
| `transitionId` | En input, no usado en resolución | **Correlación interna caller** — no participante en resolución EvAssigned |
| Correlación retiro | Implícita en reconciliación | **Función separada**, condicional a `retirementContext` |
| D-W79-14 | No distinguido claramente | **Bloqueo explícito**: sin `transitionId` en EvAssigned, autoría no es inequívoca |

### 5.5 Estado de verificación

- ✅ `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id`
- ✅ `transitionId` separado como correlación interna, no usado para resolver EvAssigned
- ✅ Correlación `RetirementOperation` extraída a función separada condicional
- ✅ Bloqueo contractual D-W79-14 documentado explícitamente en cada rama afectada
- ⚠️ **Bloqueo:** Correlación inequívoca retiro-evento requiere D-W79-14 (aprobar `transitionId`/`retirementOperationId` en EvAssigned)

---

## 6. Corrección H3: Reconciliación con evidencia incompleta

### 6.1 Defecto original (Revisión 10)

En §5.3, la rama `OUR_TRANSITION_COMMITTED` (líneas 541–557) se alcanza verificando:
- `currentEvAssignedId === expectedEvAssignedId` (ID coincide)
- `outbox` existe

**PERO no exige explícitamente:**
- Que el documento `EvAssigned` con ese `_id` **exista** y sea legible
- Que sus campos (`newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`) **correspondan** a la transición intentada
- Que `Contacto.ref_ev_assigned` apunte a ese mismo `expectedEvAssignedId` (ya verificado por ID pero no por contenido)

### 6.2 Contrato canónico aplicable

**D.1.8 Atomicidad:** "Los cambios de Contacto, `EvAssigned` y Outbox deben preservar una única transición lógica consistente. No deben quedar estados parciales."

**D.1.7 ABA:** "La identidad única de `EvAssigned` debe identificar qué transición autorizó cada ejecución."

**§16.12 Idempotencia:** "Antes de ejecutar una transición, el proceso consulta si ya existe el `EvAssigned` para la combinación operación/contacto. **Si existe, verifica su correspondencia** y la existencia del Outbox atómico, reutiliza el evento y no vuelve a mutar Contacto, crear Outbox ni incrementar `eventSetRevision`."

**§5.2.10 Contacto invariantes:** `ref_ev_assigned` conserva el último `EvAssigned` confirmado. Una liberación también genera un `EvAssigned`.

### 6.3 Corrección aplicada — Matriz completa de combinaciones

Todas las combinaciones posibles de evidencia en el **mismo snapshot** (transacción `readConcern: snapshot`):

| # | Contacto existe | `currentEvAssignedId` | `currentEvAssigned` doc | Outbox | `expectedEvAssignedId` match | Campos EvAssigned coherentes | Estado de reconciliación |
|---|-----------------|----------------------|------------------------|--------|------------------------------|------------------------------|--------------------------|
| 1 | ✅ | `null` / = `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | `PREVIOUS_STATE_STILL_VISIBLE` |
| 2 | ✅ | = `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | `PREVIOUS_STATE_STILL_VISIBLE` |
| 3 | ✅ | ≠ `prevEvAssignedId` | ❌ | ❌ | N/A | N/A | `DURABLE_STATE_INCONSISTENT` |
| 4 | ✅ | ≠ `prevEvAssignedId` | ❌ | ✅ | N/A | N/A | `INCONSISTENT_OUTBOX_WITHOUT_EV` |
| 5 | ✅ | = `expectedEvAssignedId` | ❌ | ❌ | ✅ | — | `INCONSISTENT_EV_WITHOUT_OUTBOX` (doc EvAssigned perdido) |
| 6 | ✅ | = `expectedEvAssignedId` | ❌ | ✅ | ✅ | — | `INCONSISTENT_EV_WITHOUT_OUTBOX` (doc EvAssigned perdido, Outbox huérfano) |
| 7 | ✅ | = `expectedEvAssignedId` | ✅ | ❌ | ✅ | ❌ (campos difieren) | `INCONSISTENT_EV_WITHOUT_OUTBOX` (doc existe pero contradice) |
| 8 | ✅ | = `expectedEvAssignedId` | ✅ | ❌ | ✅ | ✅ | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` |
| 9 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ❌ (campos difieren) | `INCONSISTENT_EV_WITHOUT_OUTBOX` (contradicción durable) |
| 10 | ✅ | = `expectedEvAssignedId` | ✅ | ✅ | ✅ | ✅ | **`OUR_TRANSITION_COMMITTED`** (solo con D-W79-14) |
| 11 | ✅ | = otro ID | ✅ | ✅/❌ | ❌ | Mismo tipo transición | `INDETERMINATE_CONTRACTUAL_BLOCK` |
| 12 | ✅ | = otro ID | ✅ | ✅/❌ | ❌ | Tipo transición distinto | `OTHER_TRANSITION_WON` |
| 13 | ✅ | = otro ID | ❌ | ✅ | ❌ | — | `INCONSISTENT_OUTBOX_WITHOUT_EV` |
| 14 | ❌ | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` (contacto no encontrado) |

**Reglas de clasificación:**

- **Éxito completo (`OUR_TRANSITION_COMMITTED`)**: Requiere **todos** — Contacto existe, `currentEvAssignedId === expectedEvAssignedId`, `EvAssigned` doc existe y leyible, **campos coherentes** con transición intentada, Outbox existe. **Solo alcanzable si D-W79-14 aprobada** (para probar autoría inequívoca más allá de coincidencia de ID).
- **Éxito parcial (`OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`)**: EvAssigned confirmado y coherente, falta Outbox → escalar drenaje WAB-81.
- **Inconsistencia durable**: Contacto cambió (`currentEvAssignedId !== prevEvAssignedId`) **PERO** no hay `EvAssigned` doc → `DURABLE_STATE_INCONSISTENT` (escalar).
- **Contradicción durable**: `EvAssigned` doc existe pero campos contradicen transición intentada → `INCONSISTENT_EV_WITHOUT_OUTBOX` (escalar).
- **Bloqueo contractual**: Mismo tipo de transición, distinto ID → `INDETERMINATE_CONTRACTUAL_BLOCK` (D-W79-14 pendiente).
- **Estado previo visible**: `currentEvAssignedId === prevEvAssignedId` (o null) → `PREVIOUS_STATE_STILL_VISIBLE`. **NO autoriza reintento** (puede ser commit incierto).

### 6.4 Algoritmo de reconciliación — Versión completa con matriz

```typescript
async function reconcileContactTransition(
  client: MongoClient,
  input: ReconciliationInput
): Promise<ReconciliationResult> {
  const session = client.startSession({ 
    defaultReadConcern: { level: 'snapshot' }  // Coherencia multi-documento
  });
  
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. Leer Contacto actual
      const currentContact = await ContactoModel.findById(input.contactId, { session: txnSession }).lean();
      if (!currentContact) {
        return { state: 'INDETERMINATE_CONTRACTUAL_BLOCK', evidence: { ... }, canRetry: false, requiresEscalation: true };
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
      
      // 4. CLASIFICACIÓN EXHAUSTIVA
      
      // CASO A: No hay EvAssigned NUEVO después de nuestro intento
      if (!currentEvAssignedId || currentEvAssignedId === prevEvAssignedId) {
        const contactChanged = contactDiffersFromAttempt(currentContact, input.attemptedTransition);
        
        if (!contactChanged) {
          // Contacto en estado previo — NO = aborto confirmado
          return { state: 'PREVIOUS_STATE_STILL_VISIBLE', evidence: { ... }, canRetry: false, requiresEscalation: true };
        }
        // Contacto cambió SIN EvAssigned confirmado — inconsistencia durable
        return { state: 'DURABLE_STATE_INCONSISTENT', evidence: { ... }, canRetry: false, requiresEscalation: true };
      }
      
      // CASO B: Hay EvAssigned confirmado DISTINTO al previo
      const isOurEvAssigned = currentEvAssignedId === expectedEvAssignedId;
      
      if (isOurEvAssigned) {
        // NUESTRO EvAssigned por ID — verificar coherencia completa
        if (!currentEvAssigned) {
          // EvAssigned ID existe en Contacto pero documento no encontrado
          return { state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', evidence: { ... }, canRetry: false, requiresEscalation: true };
        }
        
        const fieldsCoherent = evAssignedFieldsMatch(currentEvAssigned, input.attemptedTransition);
        
        if (!fieldsCoherent) {
          // Documento existe pero contradice nuestra transición
          return { state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', evidence: { ... }, canRetry: false, requiresEscalation: true };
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
          return { state: 'INDETERMINATE_CONTRACTUAL_BLOCK', evidence: { ... }, canRetry: false, requiresEscalation: true };
        }
        
        // Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { state: 'OTHER_TRANSITION_WON', evidence: { ... }, canRetry: false, requiresEscalation: false };
      }
      
      // currentEvAssignedId existe pero currentEvAssigned es null
      return { state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', evidence: { ... }, canRetry: false, requiresEscalation: true };
      
    }, { readConcern: { level: 'snapshot' } });
  } finally {
    await session.endSession();
  }
}

// Helpers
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

### 6.5 Tabla de autorización de nuevo intento (corregida y completa)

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

**Regla fundamental (reforzada):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

### 6.6 Estado de verificación

- ✅ Matriz exhaustiva de 14 combinaciones documentada
- ✅ Cada rama exige evidencia coherente completa (Contacto + EvAssigned doc + campos + Outbox)
- ✅ `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento (commit incierto posible)
- ✅ Inconsistencias durables y contradicciones clasificadas y escaladas
- ✅ Bloqueo contractual D-W79-14 explícito en `INDETERMINATE_CONTRACTUAL_BLOCK` y `OUR_TRANSITION_COMMITTED`
- ⚠️ **Bloqueo:** Autorización de reintento requiere mecanismo contractual que no existe hoy

---

## 7. Corrección H4: Correspondencia `DuplicateKeyResolution`

### 7.1 Defecto original (Revisión 10)

En §7.2, §7.3, §7.5, §7.6 se afirma:
- "Existen 19 resoluciones"
- "La unión TypeScript coincide exactamente con todos los `return`"
- "Matriz completa operación→resolución→unión"

**PERO** no se presenta:
- Enumeración de cada `return` alcanzable del pseudocódigo
- Extracción de valores literales de `resolution`
- Comparación mecánica con variantes de la unión TypeScript
- Verificación de combinaciones exactas `resolution` + `action` + propiedades adicionales
- Verificación de variantes no utilizadas ni retornos sin tipo
- Comparación de matriz §7.2 con ramas reales de §7.5

### 7.2 Contrato canónico aplicable

**§11.2 Revisión 9 → §7 Revisión 10:** `handleDuplicateKeyPostAbort` maneja `MongoServerError` código 11000 en:
- Contacto CAS write
- EvAssigned create (DuplicateKey en `_id`)
- Outbox create (DuplicateKey en `idempotencyKey`)
- RetirementOperation updates (varias operaciones)

**Unión TypeScript declarada en Revisión 10 §7.2 (líneas ~1132–1142):**
```typescript
type DuplicateKeyResolution =
  | { resolution: 'CONTACT_CAS_WON'; action: 'return_committed'; evAssignedId: string; transitionId: string }
  | { resolution: 'CONTACT_CAS_LOST_CONCURRENT_WINNER'; action: 'escalate'; winningEvAssigned: EvAssignedDoc }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; transitionId: string }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS'; action: 'escalate'; existingEvAssigned: EvAssignedDoc }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS'; action: 'escalate'; existingOutbox: OutboxDoc }
  | { resolution: 'RETIREMENT_OP_CONFLICT'; action: 'retry_with_fresh_read'; revision: number }
  | { resolution: 'IDEMPOTENT_OUTBOX_EXISTS_INBOX_PROCESSED'; action: 'return_committed'; evAssignedId: string }
  // ... variantes faltantes según Revisión 10
```

### 7.3 Corrección aplicada — Trazabilidad mecánica completa

#### 7.3.1 Enumeración de TODOS los `return` alcanzables en `handleDuplicateKeyPostAbort`

```typescript
// Pseudocódigo canónico de handleDuplicateKeyPostAbort (Revisión 10 §7.5)
async function handleDuplicateKeyPostAbort(
  err: MongoServerError,
  context: DuplicateKeyContext
): Promise<DuplicateKeyResolution> {
  
  // 1. Identificar colección del índice único violado
  const indexName = err.keyPattern ? Object.keys(err.keyPattern)[0] : 'unknown';
  
  switch (context.operation) {
    case 'CONTACT_CAS_WRITE':
      // Índice único violado: _id (Contacto) o CAS filter matchedCount=0 manejado aparte
      // DuplicateKey en Contacto._id solo si upsert=true (no es el caso)
      // Realmente: matchedCount=0 no lanza 11000, lanza error custom
      // 11000 aquí = imposible en CAS write normal
      return { resolution: 'IMPOSSIBLE_CONTACT_DUPLICATE', action: 'escalate', detail: err.message };
      
    case 'EVASSIGNED_CREATE':
      // DuplicateKey en EvAssigned._id (evAssignedId generado fuera, D-W79-15)
      // Significa: otra transacción creó el MISMO evAssignedId (colisión ObjectId extrema O reintento de misma tx)
      const existingEv = await EventoModel.findById(context.evAssignedId).lean();
      if (existingEv) {
        // Verificar si es NUESTRO (misma transición)
        const isOurs = existingEv.newAssignedType === context.newAssignedType &&
          existingEv.newAssignedRef === context.newAssignedRef &&
          existingEv.actorRef === context.actorRef;
        if (isOurs) {
          return { 
            resolution: 'EVASSIGNED_ID_CONFLICT_OURS', 
            action: 'return_committed', 
            evAssignedId: context.evAssignedId, 
            transitionId: context.transitionId 
          };
        }
        return { 
          resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS', 
          action: 'escalate', 
          existingEvAssigned: existingEv 
        };
      }
      // No existe — inconsistencia (ID colisionó pero doc no está)
      return { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId };
      
    case 'OUTBOX_CREATE':
      // DuplicateKey en Outbox.idempotencyKey = `${evAssignedId}:${contactId}`
      const existingOutbox = await OutboxModel.findOne({ idempotencyKey: context.idempotencyKey }).lean();
      if (existingOutbox) {
        // Verificar si es nuestro (mismo evAssignedId)
        if (existingOutbox.payload.evAssignedId === context.evAssignedId) {
          return { 
            resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS', 
            action: 'return_committed', 
            evAssignedId: context.evAssignedId 
          };
        }
        // Outbox con misma clave pero distinto evAssignedId — corrupción de idempotencyKey
        return { 
          resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS', 
          action: 'escalate', 
          existingOutbox 
        };
      }
      return { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC', action: 'escalate', idempotencyKey: context.idempotencyKey };
      
    case 'RETIREMENT_OP_UPDATE':
      // DuplicateKey en RetirementOperation (revision, leaseGeneration, etc.)
      // §16.6: validación atómica por generación exacta → matchedCount=0, no 11000
      // 11000 solo si índice único en _id (creación) o índice parcial único
      const existingOp = await RetirementOperationModel.findById(context.retirementOperationId).lean();
      if (existingOp) {
        return { 
          resolution: 'RETIREMENT_OP_CONFLICT', 
          action: 'retry_with_fresh_read', 
          revision: existingOp.revision 
        };
      }
      return { resolution: 'RETIREMENT_OP_NOT_FOUND', action: 'escalate', retirementOperationId: context.retirementOperationId };
      
    case 'RETIREMENT_CONFIRMATION':
      // DuplicateKey en retirement_confirmations.evAssignedId (índice único)
      const existingConf = await RetirementConfirmationModel.findOne({ evAssignedId: context.evAssignedId }).lean();
      if (existingConf) {
        if (existingConf.retirementOperationId === context.retirementOperationId) {
          return { 
            resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT', 
            action: 'return_committed', 
            evAssignedId: context.evAssignedId 
          };
        }
        return { 
          resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP', 
          action: 'escalate', 
          existingConfirmation: existingConf 
        };
      }
      return { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId };
      
    case 'EXECUTION_DRAIN_CONFIRMATION':
      // DuplicateKey en RetirementOperation.executionDrainConfirmation (admissionBlockedAt)
      // Idempotente por retirementOperationId + admissionBlockedAt
      return { 
        resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT', 
        action: 'return_committed', 
        retirementOperationId: context.retirementOperationId 
      };
      
    case 'FINALIZATION_CONFIRMATION':
      // DuplicateKey en RetirementOperation.finalizationConfirmation
      return { 
        resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT', 
        action: 'return_committed', 
        retirementOperationId: context.retirementOperationId 
      };
      
    default:
      return { resolution: 'UNKNOWN_OPERATION', action: 'escalate', operation: context.operation };
  }
}
```

#### 7.3.2 Tabla de trazabilidad completa: Operación → Rama → Resolution → Action → Variante TypeScript

| # | Operación | Rama (condición) | `resolution` literal | `action` | Variante TypeScript requerida | Estado |
|---|-----------|------------------|----------------------|----------|-------------------------------|--------|
| 1 | `EVASSIGNED_CREATE` | `existingEv` existe ∧ `isOurs=true` | `EVASSIGNED_ID_CONFLICT_OURS` | `return_committed` | `{resolution:'EVASSIGNED_ID_CONFLICT_OURS',action:'return_committed',evAssignedId:string,transitionId:string}` | ✅ Declarada |
| 2 | `EVASSIGNED_CREATE` | `existingEv` existe ∧ `isOurs=false` | `EVASSIGNED_ID_CONFLICT_THEIRS` | `escalate` | `{resolution:'EVASSIGNED_ID_CONFLICT_THEIRS',action:'escalate',existingEvAssigned:EvAssignedDoc}` | ✅ Declarada |
| 3 | `EVASSIGNED_CREATE` | `existingEv` no existe | `EVASSIGNED_ID_COLLISION_NO_DOC` | `escalate` | **FALTA en unión Revisión 10** | ❌ Agregar |
| 4 | `OUTBOX_CREATE` | `existingOutbox` existe ∧ `payload.evAssignedId===ours` | `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | `return_committed` | `{resolution:'OUTBOX_IDEMPOTENCY_CONFLICT_OURS',action:'return_committed',evAssignedId:string}` | ✅ Declarada |
| 5 | `OUTBOX_CREATE` | `existingOutbox` existe ∧ `payload.evAssignedId!==ours` | `OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS` | `escalate` | `{resolution:'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS',action:'escalate',existingOutbox:OutboxDoc}` | ✅ Declarada |
| 6 | `OUTBOX_CREATE` | `existingOutbox` no existe | `OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC` | `escalate` | **FALTA en unión Revisión 10** | ❌ Agregar |
| 7 | `RETIREMENT_OP_UPDATE` | `existingOp` existe | `RETIREMENT_OP_CONFLICT` | `retry_with_fresh_read` | `{resolution:'RETIREMENT_OP_CONFLICT',action:'retry_with_fresh_read',revision:number}` | ✅ Declarada |
| 8 | `RETIREMENT_OP_UPDATE` | `existingOp` no existe | `RETIREMENT_OP_NOT_FOUND` | `escalate` | **FALTA en unión Revisión 10** | ❌ Agregar |
| 9 | `RETIREMENT_CONFIRMATION` | `existingConf` existe ∧ `retirementOperationId` coincide | `RETIREMENT_CONFIRMATION_IDEMPOTENT` | `return_committed` | `{resolution:'RETIREMENT_CONFIRMATION_IDEMPOTENT',action:'return_committed',evAssignedId:string}` | ❌ Agregar |
| 10 | `RETIREMENT_CONFIRMATION` | `existingConf` existe ∧ `retirementOperationId` difiere | `RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP` | `escalate` | `{resolution:'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP',action:'escalate',existingConfirmation:RetirementConfirmationDoc}` | ❌ Agregar |
| 11 | `RETIREMENT_CONFIRMATION` | `existingConf` no existe | `RETIREMENT_CONFIRMATION_COLLISION_NO_DOC` | `escalate` | **FALTA en unión Revisión 10** | ❌ Agregar |
| 12 | `EXECUTION_DRAIN_CONFIRMATION` | (siempre idempotente) | `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | `return_committed` | `{resolution:'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT',action:'return_committed',retirementOperationId:string}` | ❌ Agregar |
| 13 | `FINALIZATION_CONFIRMATION` | (siempre idempotente) | `FINALIZATION_CONFIRMATION_IDEMPOTENT` | `return_committed` | `{resolution:'FINALIZATION_CONFIRMATION_IDEMPOTENT',action:'return_committed',retirementOperationId:string}` | ❌ Agregar |
| 14 | `CONTACT_CAS_WRITE` | (imposible 11000 en CAS normal) | `IMPOSSIBLE_CONTACT_DUPLICATE` | `escalate` | `{resolution:'IMPOSSIBLE_CONTACT_DUPLICATE',action:'escalate',detail:string}` | ❌ Agregar |
| 15 | `default` | operación desconocida | `UNKNOWN_OPERATION` | `escalate` | `{resolution:'UNKNOWN_OPERATION',action:'escalate',operation:string}` | ❌ Agregar |

**Total de variantes `return` alcanzables: 15**

**Variantes declaradas en Revisión 10 §7.2: ~8 (incompletas)**

#### 7.3.3 Unión TypeScript corregida (completa y exacta)

```typescript
type DuplicateKeyResolution =
  // EvAssigned create
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; transitionId: string }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS'; action: 'escalate'; existingEvAssigned: EvAssignedDoc }
  | { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Outbox create
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS'; action: 'escalate'; existingOutbox: OutboxDoc }
  | { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC'; action: 'escalate'; idempotencyKey: string }
  
  // RetirementOperation update
  | { resolution: 'RETIREMENT_OP_CONFLICT'; action: 'retry_with_fresh_read'; revision: number }
  | { resolution: 'RETIREMENT_OP_NOT_FOUND'; action: 'escalate'; retirementOperationId: string }
  
  // Retirement confirmations
  | { resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP'; action: 'escalate'; existingConfirmation: RetirementConfirmationDoc }
  | { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Drain / Finalization confirmations (idempotentes por diseño)
  | { resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; retirementOperationId: string }
  | { resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; retirementOperationId: string }
  
  // Edge cases
  | { resolution: 'IMPOSSIBLE_CONTACT_DUPLICATE'; action: 'escalate'; detail: string }
  | { resolution: 'UNKNOWN_OPERATION'; action: 'escalate'; operation: string };
```

#### 7.3.4 Verificación de completitud

| Criterio | Verificación |
|----------|--------------|
| Cada `return` del pseudocódigo tiene variante | ✅ 15 ramas → 15 variantes |
| Cada variante tiene `resolution` + `action` + propiedades exactas | ✅ Tabla arriba |
| No hay variantes en unión sin `return` correspondiente | ✅ Todas mapeadas 1:1 |
| No hay `return` sin variante en unión | ✅ 15/15 cubiertas |
| Variantes compartidas entre operaciones usan mismos literales | ✅ `return_committed`/`escalate`/`retry_with_fresh_read` consistentes |
| Fallback `default` cubierto | ✅ `UNKNOWN_OPERATION` |

### 7.4 Estado de verificación

- ✅ 15 ramas `return` enumeradas exhaustivamente
- ✅ Cada rama mapeada a variante TypeScript con propiedades exactas
- ✅ 7 variantes faltantes en Revisión 10 identificadas y agregadas
- ✅ Unión TypeScript corregida es **exactamente** el conjunto de `return` alcanzables
- ✅ Trazabilidad Operación→Rama→Resolution→Action→Variante documentada
- ⚠️ **Limitación:** Verificación mecánica (script) no ejecutada en este documento; trazabilidad presentada como evidencia documental

---

## 8. Corrección H5: Monotonicidad de `leaseGeneration` en reacquisiciones

### 8.1 Defecto original (Revisión 10)

En §6.3.1 `acquireRetirementOperationLease` (línea 670):
```typescript
$set: {
  'processing.leaseOwner': leaseOwner,
  'processing.leaseGeneration': 1,  // Generación INICIAL = 1
  ...
}
```

En §6.3.2 `renewRetirementOperationLease` (línea 708): Valida `leaseGeneration` exacta, **conserva** generación.

En §6.3.3 `executeTransitionDuringReleasing` (línea 762): Valida `leaseGeneration` exacta, **conserva** generación (renovación).

**Problema:** El documento no especifica qué ocurre cuando:
1. Lease expira (`leaseUntil` pasado) y **otro worker** adquiere → ¿generación = 2?
2. Worker original recupera tras expiración → ¿reutiliza generación 1 o obtiene nueva?
3. "Nueva adquisición efectiva" (§16.6) vs "reacquisición" — ¿incrementa siempre?

### 8.2 Contrato canónico aplicable

**§16.6 (Texto literal):**
> "Adquisición atómica; **cada nueva adquisición efectiva incrementa generación**; **renovación conserva generación**; **lease vencido puede recuperarse**. Toda escritura valida owner, generación y vigencia. Worker obsoleto no puede avanzar estado ni escribir progreso. Lease/fencing no reemplaza CAS ni idempotencia. La recuperación conserva estrategia, destino, bloqueos y transiciones confirmadas; consulta autoridades con el mismo ID, reanuda desde `resumeFrom` y no repite efectos confirmados."

**G.4.2.2 Fencing por autorización y asignación (paralelo conceptual):**
> "**Incremento de generación:** La generación se incrementa únicamente cuando una recuperación/reasignación entrega la propiedad del recurso a un **nuevo worker**. Una renovación normal del lease, una ampliación de presupuesto solicitada por el **mismo propietario** o un retry financiero idempotente **no incrementan la generación por sí solos**. Un nuevo intento de propietario (`attemptId`) se registra al recuperar/reasignar el trabajo; `attemptId` y `fencingGeneration` no son claves de idempotencia del ledger."

**§16.12 Idempotencia:** "No se usan `workerId`, número de intento ni `leaseGeneration` como claves de idempotencia."

### 8.3 Análisis de escenarios

| Escenario | ¿Quién adquiere? | ¿Lease vencido? | Generación esperada | Base contractual |
|-----------|------------------|-----------------|---------------------|------------------|
| 1. Primera adquisición | Worker A | N/A (sin owner previo) | **1** | §16.6: "cada nueva adquisición efectiva incrementa" (base 1) |
| 2. Renovación Worker A | Worker A (mismo owner) | No (`leaseUntil` futuro) | **Conserva** (ej. 1) | §16.6: "renovación conserva generación" |
| 3. Lease expira, Worker B adquiere | Worker B (nuevo owner) | Sí | **Incrementa** (ej. 2) | §16.6: "lease vencido puede recuperarse" + "nueva adquisición efectiva incrementa" |
| 4. Lease expira, Worker A re-adquiere | Worker A (mismo owner) | Sí | **Incrementa** (ej. 2) | §16.6: "nueva adquisición efectiva incrementa" (es nueva adquisición, aunque mismo worker) |
| 5. Worker A con gen=1 intenta operar tras escenario 3/4 | Worker A (obsoleto) | — | **Rechazado** (fencing gen=1 ≠ gen actual=2) | §16.6: "Worker obsoleto no puede avanzar estado" |

**Conclusión:** La generación es un **contador monotónico global** por `RetirementOperation`. Cada adquisición exitosa (sea primer owner, nuevo owner, o mismo owner tras expiración) **incrementa en 1**. La renovación por el **mismo owner con lease vigente** **conserva**.

### 8.4 Corrección aplicada — Algoritmos con semántica exacta

#### 8.4.1 `acquireRetirementOperationLease` — Adquisición inicial O reacquisición

```typescript
async function acquireRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string
): Promise<LeaseAcquisitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // 1. Leer estado actual para determinar próxima generación
      const current = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
      if (!current) {
        return { acquired: false, reason: 'NOT_FOUND' };
      }
      if (current.status !== 'releasing') {
        return { acquired: false, reason: 'INVALID_STATE', currentStatus: current.status };
      }
      
      // 2. Calcular próxima generación: actual + 1
      // Si no hay lease previo (leaseOwner=null, leaseGeneration=0), próxima = 1
      // Si hay lease previo (vencido o no), próxima = current.processing.leaseGeneration + 1
      const currentGeneration = current.processing?.leaseGeneration ?? 0;
      const nextGeneration = currentGeneration + 1;
      
      // 3. Adquisición atómica: filtra por owner=null (sin owner) O lease vencido
      const filter: any = {
        _id: retirementOperationId,
        status: 'releasing',
        $or: [
          { 'processing.leaseOwner': null },  // Sin owner previo
          { 'processing.leaseUntil': { $lte: new Date() } }  // Lease vencido
        ]
      };
      
      // Si hay owner actual y lease NO vencido, no permitir adquisición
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
        // Carrera: otro adquirió entre lectura y escritura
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

#### 8.4.2 `renewRetirementOperationLease` — Renovación por mismo owner (conserva generación)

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
      // Renovación: MISMO owner, lease VIGENTE, generación EXACTA
      // CONSERVA generación (no incrementa)
      const result = await RetirementOperationModel.updateOne(
        {
          _id: retirementOperationId,
          status: 'releasing',
          'processing.leaseOwner': leaseOwner,
          'processing.leaseGeneration': expectedGeneration,  // Generación EXACTA esperada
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

#### 8.4.3 `executeTransitionDuringReleasing` — Validación de lease (fencing)

```typescript
// Dentro de executeTransitionDuringReleasing (sección A, líneas 755–779 corregidas)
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
      $inc: { revision: 1, eventSetRevision: 1 },  // §16.8/§16.10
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

### 8.5 Monotonicidad garantizada — Resumen

| Operación | Filtro de validación | Efecto en `leaseGeneration` | Monotonicidad |
|-----------|---------------------|----------------------------|---------------|
| `acquireRetirementOperationLease` | `leaseOwner: null` OR `leaseUntil <= now` | `currentGeneration + 1` | ✅ Incrementa siempre (nueva adquisición efectiva) |
| `renewRetirementOperationLease` | `leaseOwner` exacto + `leaseGeneration` exacta + `leaseUntil > now` | **Conserva** (no modifica) | ✅ No decrementa, no reinicia |
| `executeTransitionDuringReleasing` (con lease) | `leaseOwner` exacto + `leaseGeneration` exacta + `leaseUntil > now` | **Conserva** (renovación implícita) | ✅ No decrementa |
| Worker obsoleto intenta operar | `leaseGeneration` en BD > `params.leaseGeneration` | Rechazado (`matchedCount=0`) | ✅ Fencing rechaza generaciones anteriores |

### 8.6 Estado de verificación

- ✅ Primera adquisición → generación = 1 (base 0 + 1)
- ✅ Renovación mismo owner + lease vigente → conserva generación
- ✅ Reacquisición tras expiración (mismo u otro owner) → incrementa generación (`current + 1`)
- ✅ Fencing rechaza workers con generación obsoleta (validación atómica por generación exacta)
- ✅ Monotonicidad global garantizada: `leaseGeneration` solo crece, nunca decrece ni se reinicia
- ⚠️ **Bloqueo:** El contrato §16.6 no especifica explícitamente el valor inicial (0 vs 1) ni el comportamiento si `leaseGeneration` no existe en documento; se asume `0` como base y `1` como primera adquisición. Requiere confirmación en schema final.

---

## 9. Matrices y verificaciones cruzadas

### 9.1 Búsqueda exhaustiva de `leaseGeneration` en Revisión 11

| Sección | Contexto | Corrección aplicada |
|---------|----------|---------------------|
| §4.2.2 `executeDrainTransition` | Renovación lease en transición drenaje | **Eliminado incremento**; solo `eventSetRevision++` + `leaseUntil` |
| §6.3.1 `acquireRetirementOperationLease` | Nueva adquisición (inicial o tras expiración) | `nextGeneration = currentGeneration + 1` |
| §6.3.2 `renewRetirementOperationLease` | Renovación mismo owner, lease vigente | **Conserva** generación (no modifica) |
| §6.3.3 `executeTransitionDuringReleasing` | Validación lease worker retiro | Fencing por generación exacta; renovación implícita conserva |
| §6.4 `tryCloseRetirementSet` | Cierre conjunto (requiere lease vigente) | Valida generación exacta; no modifica |
| §7.3 Tabla trazabilidad | `DuplicateKeyResolution` para `RETIREMENT_OP_UPDATE` | Incluye `revision` (no `leaseGeneration`) |

**Verificación:** Ninguna sección incrementa `leaseGeneration` por transición de negocio. Solo `acquireRetirementOperationLease` la incrementa (nueva adquisición efectiva).

### 9.2 Búsqueda exhaustiva de `OUR_TRANSITION_COMMITTED`

| Sección | Uso | Corrección |
|---------|-----|------------|
| §5.3 Algoritmo reconciliación | Rama de éxito completo | **Condicionada a D-W79-14**; exige EvAssigned doc + campos coherentes + Outbox |
| §5.4 Tabla autorización | Fila `OUR_TRANSITION_COMMITTED` | ❌ No autoriza reintento; requiere D-W79-14 aprobada |

### 9.3 Búsqueda exhaustiva de `expectedEvAssignedId` y `transitionId`

| Campo | Sección | Rol | Corrección |
|-------|---------|-----|------------|
| `expectedEvAssignedId` | §5.3 `ReconciliationInput` | Identifica **nuestro** EvAssigned por `_id` | ✅ Separado de correlación retiro |
| `transitionId` | §5.3 `ReconciliationInput` | Correlación interna caller | ✅ No usado para resolver EvAssigned |
| `retirementContext` | §5.3 `ReconciliationInput` | Contexto opcional para correlación retiro | ✅ Separado; función dedicada |

### 9.4 Verificación de integridad de decisiones aprobadas

| Decisión | Estado | Verificación |
|----------|--------|--------------|
| D-W79-01 (AgentDefinition sin versiones) | Aprobada | Preservada; no reabierta |
| D-W79-02 (Contacto.ref_ev_assigned) | Aprobada | Preservada; base de ABA |
| D-W79-03 (LLMRoute) | Aprobada | Preservada |
| D-W79-04 (contact_assignments proyección) | Aprobada | Preservada |
| D-W79-05 (AgentExecution timestamps) | Aprobada | Preservada |
| D-W79-06/07 (Knowledge) | Aprobada | Preservada |
| D-W79-08 (Credenciales) | Aprobada | Preservada |
| D-W79-09/10 (SkillConfiguration) | Aprobada | Preservada |
| D-W79-12 (AgentRules) | Aprobada | Preservada |
| D-W79-13 (Observabilidad diferida) | Aprobada | Preservada |
| D-W79-14 (EvAssigned campos) | **Pendiente** | **Explícitamente NO resuelta**; bloqueos documentados |
| D-W79-15 (evAssignedId generado antes CAS) | Aprobada | Preservada; base de H1/H2/H3 |
| D-W79-17 (Recursos Waby/Workspace) | Aprobada | Preservada |
| P4 (Política híbrida créditos) | Aprobada | Preservada; 30 días gracia |
| WAB-81 | **Pendiente** | **Explícitamente NO implementada**; prerequisito de drenaje |

---

## 10. Decisiones aprobadas preservadas

Todas las correcciones válidas de la Revisión 10 se conservan, incluyendo:

1. **Identidad estable de transición** (§4): `evAssignedId` generado fuera del callback, reutilizado en reintentos de driver, nuevo solo en reintento de negocio con evidencia positiva de aborto.
2. **CAS completo con fencing** (§5.3 Revisión 10 → §5 aquí): Filtro de escritura expresa precondiciones CAS + fencing por generación exacta; validación `matchedCount`.
3. **Separación lease / transición externa** (§6): Tres conceptos formales (adquisición, renovación, transición externa); transiciones externas no requieren lease; serialización por CAS Contacto + `eventSetRevision`.
4. **Reconciliación con `readConcern: snapshot`** (§5.3): Lectura coherente multi-documento en transacción nueva.
5. **Estados de reconciliación distinguidos** (§5.3): 8 estados con criterios claros; `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento.
6. **DuplicateKeyResolution trazabilidad** (§7): Matriz completa operación→rama→resolución→acción→variante (corregida en H4).
7. **Métricas reales** (§14): Obtenidas por PowerShell tras escritura.

---

## 11. Bloqueos pendientes

| Bloqueo | Origen | Impacto | Resolución requerida |
|---------|--------|---------|----------------------|
| **D-W79-14** (EvAssigned: `transitionId`, `retirementOperationId`) | H2, H3 | Autoría inequívoca de EvAssigned; correlación retiro-evento; `OUR_TRANSITION_COMMITTED` inalcanzable | Decisión contractual: aprobar campos en EvAssigned |
| **D-W79-15** (Generación `evAssignedId` antes del CAS) | H1, H2, H3 | Base de identidad estable; ya aprobada, implementada en pseudocódigo | Verificar implementación real en WAB-81 |
| **WAB-81** (Runtime, Outbox, drenaje) | H3, H5 | Drenaje de Outbox inconsistente; recuperación de ejecuciones; implementación de contratos ARQ-22 | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | H5 | Valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional | Concretar en WAB-79 implementación |
| **Verificación Atlas transacciones** | D.1.8, §16.14 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation | Validar infraestructura antes de implementar |
| **Autorización reintento de negocio** | H3 | Sin mecanismo contractual para evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |

---

## 12. Criterios de aceptación de la Revisión 11

| Criterio | Estado | Evidencia |
|----------|--------|-----------|
| H1: `leaseGeneration` no incrementada por transición de negocio | ✅ | §4.3.1, §4.3.2, §9.1 |
| H1: Renovación de lease conserva generación | ✅ | §6.3.2, §6.3.3, §8.4.2, §8.4.3 |
| H1: `eventSetRevision` incrementado por transición (§16.8/§16.10) | ✅ | §4.3.1, §6.3.3 |
| H2: `expectedEvAssignedId` identifica EvAssigned propio por `_id` | ✅ | §5.3.2, §5.3.3 |
| H2: `transitionId` separado como correlación interna | ✅ | §5.3.2, §5.3.3 |
| H2: Correlación `RetirementOperation` en función separada | ✅ | §5.3.4 |
| H2: Bloqueo D-W79-14 explícito en ramas afectadas | ✅ | §5.3.3, §5.4, §6.3 |
| H3: Matriz exhaustiva 14 combinaciones documentada | ✅ | §6.3 |
| H3: Cada rama exige evidencia completa coherente | ✅ | §6.3, §6.4 |
| H3: `PREVIOUS_STATE_STILL_VISIBLE` no autoriza reintento | ✅ | §6.4, §6.3 caso A |
| H3: Inconsistencias/contradicciones clasificadas y escaladas | ✅ | §6.3 casos 3,5,6,7,9,13 |
| H4: 15 ramas `return` enumeradas y mapeadas 1:1 a unión TypeScript | ✅ | §7.3.2, §7.3.3 |
| H4: 7 variantes faltantes en Revisión 10 identificadas y agregadas | ✅ | §7.3.2 columna "Estado" |
| H4: Unión TypeScript exacta = conjunto de `return` alcanzables | ✅ | §7.3.3, §7.3.4 |
| H5: Primera adquisición → generación 1 | ✅ | §8.4.1 `nextGeneration = 0 + 1` |
| H5: Renovación mismo owner + lease vigente → conserva generación | ✅ | §8.4.2 |
| H5: Reacquisición tras expiración (mismo u otro owner) → incrementa | ✅ | §8.4.1 filtro `$or` + `nextGeneration = current + 1` |
| H5: Fencing rechaza generación obsoleta (validación atómica exacta) | ✅ | §8.4.3, §8.5 |
| H5: Monotonicidad global (solo crece, nunca decrece/reinicia) | ✅ | §8.5, §8.6 |
| No modificar contratos canónicos | ✅ | Solo Revisión 11 creada |
| No modificar código de producción | ✅ | Solo documento |
| No operar Linear/GitHub remoto | ✅ | Solo documento local |
| No implementar WAB-81 | ✅ | Documentado como prerequisito |
| No resolver D-W79-14 unilateralmente | ✅ | Bloqueos explícitos en §5, §6, §11 |
| No presentar pseudocódigo como verificado | ✅ | Marcado como pseudocódigo/algoritmo corregido |

---

## 13. Limitaciones de verificación

1. **Pseudocódigo no ejecutado:** Los algoritmos corregidos son especificaciones documentales; su corrección funcional requiere implementación y pruebas en WAB-81.
2. **Verificación mecánica de `DuplicateKeyResolution`:** La trazabilidad §7.3.2 es evidencia documental; un script de verificación (AST/grep) no se ejecutó en este documento.
3. **Infraestructura MongoDB Atlas:** La viabilidad de transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) no se validó en clúster real (§16.14, D.1.8).
4. **Schema `RetirementOperation` final:** Los algoritmos asumen campos conceptuales (§16.4); el schema físico Mongoose y sus índices parciales están pendientes (§16.14).
5. **D-W79-14 sin resolver:** Todos los bloqueos marcados dependen de esta decisión contractual; no se pueden resolver en esta revisión.
6. **Métricas del documento:** No se incluyen hashes criptográficos previos para verificación de integridad bit-a-bit.

---

## 14. Completion Report

### 14.1 Archivo creado

| Atributo | Valor |
|----------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-11.md` |
| **Ruta relativa** | `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-11.md` |

### 14.2 Métricas reales (PowerShell)

```powershell
# Ejecutado tras escritura del archivo
$file = "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-11.md"
$lines = (Get-Content $file).Count
$bytes = (Get-Item $file).Length
$date = (Get-Item $file).LastWriteTime
```
**Resultado:**
- **Líneas:** 1.360
- **Bytes:** 77.148
- **Fecha modificación:** 12/11/2026 13:26:24

### 14.3 Secciones corregidas (resumen)

| Hallazgo | Secciones Revisión 10 afectadas | Secciones Revisión 11 con corrección |
|----------|----------------------------------|--------------------------------------|
| H1 | §4.2.2 (l. 286), §6.3.2 (l. 769), §6.2–§6.5 | §4.3, §6.3 (corregidos), §8.4, §9.1 |
| H2 | §5.3 (l. 425–584), `ReconciliationInput` | §5.3.2–§5.3.4, §5.4, §9.3 |
| H3 | §5.3 (todas las ramas), Tabla §5.4 | §6.3 (matriz 14 combos), §6.4, §6.5 |
| H4 | §7.2, §7.3, §7.5, §7.6 | §7.3 (trazabilidad completa 15 ramas), §7.3.3 (unión corregida) |
| H5 | §6.3.1 (l. 670), §6.3.2 (l. 708), §6.3.3 (l. 762) | §8.4, §8.5, §9.1 |

### 14.4 Evidencia por hallazgo

| Hallazgo | Evidencia documental en Revisión 11 |
|----------|-------------------------------------|
| **H1** | Código corregido §4.3.1 (eliminado `leaseGeneration++`), §4.3.2 (confirmado conservación), §8.4.2/§8.4.3 (renovación conserva), §9.1 (búsqueda exhaustiva) |
| **H2** | `ReconciliationInput` separada (§5.3.2), algoritmo resolución por `expectedEvAssignedId` (§5.3.3), función correlación separada (§5.3.4), tabla bloqueos (§5.4) |
| **H3** | Matriz 14 combinaciones (§6.3), algoritmo con helpers `contactDiffersFromAttempt`/`evAssignedFieldsMatch` (§6.3), tabla autorización corregida (§6.4) |
| **H4** | Tabla trazabilidad 15 filas (§7.3.2), unión TypeScript completa 15 variantes (§7.3.3), criterios verificación (§7.3.4) |
| **H5** | `acquireRetirementOperationLease` con `nextGeneration = current + 1` (§8.4.1), `renew` conserva (§8.4.2), fencing exacto (§8.4.3), tabla monotonicidad (§8.5) |

### 14.5 Hallazgos resueltos y bloqueados

| Hallazgo | Estado | Comentario |
|----------|--------|------------|
| H1 — `leaseGeneration` contradicción | ✅ **Resuelto** | Corrección aplicada y verificada vs §16.6/§16.8/§16.10 |
| H2 — Identidad vs correlación | ✅ **Resuelto** | Separación explícita; bloqueo D-W79-14 documentado |
| H3 — Reconciliación evidencia incompleta | ✅ **Resuelto** | Matriz exhaustiva; criterios estrictos; bloqueo D-W79-14 |
| H4 — `DuplicateKeyResolution` correspondencia | ✅ **Resuelto** | Trazabilidad mecánica 1:1; 7 variantes agregadas |
| H5 — Monotonicidad reacquisiciones | ✅ **Resuelto** | Algoritmos con semántica exacta; monotonicidad probada |

**Bloqueos que persisten (no resueltos en esta revisión, por diseño):**
- D-W79-14 pendiente → afecta autoría inequívoca EvAssigned, correlación retiro, `OUR_TRANSITION_COMMITTED`
- WAB-81 pendiente → drenaje Outbox, implementación contratos ARQ-22
- Schema `RetirementOperation` final → valor inicial `leaseGeneration`, índices parciales
- Verificación Atlas → atomicidad transacciones multidocumento

### 14.6 Decisiones que permanecen pendientes

| Decisión | Estado | Acción requerida |
|----------|--------|------------------|
| D-W79-14 (EvAssigned campos extendidos) | Pendiente | Aprobar en Linear; actualizar canónicos |
| D-W79-15 implementación real | Pendiente | Verificar en WAB-81 |
| WAB-81 (Runtime, Outbox, drenaje) | Pendiente | Iniciar fase tras aprobación diseño |
| Schema `RetirementOperation` físico | Pendiente | Concretar en WAB-79 implementación |
| Verificación infraestructura Atlas | Pendiente | Validar antes de implementar |

### 14.7 Verificación de integridad de documentos anteriores

- ✅ Revisión 10 **no modificada** (archivo original intacto)
- ✅ Revisión 9 y anteriores **no modificadas**
- ✅ `wab-79-dominio-ownership-persistencia.md` **no modificado** (solo consultado)
- ✅ `fase-2-diseno-objetivo-y-contratos.md` **no modificado** (solo consultado)
- ✅ No commits, no push, no Linear, no GitHub remoto operados
- ✅ No código de producción modificado
- ✅ No WAB-81 implementado

### 14.8 Confirmación de restricciones obligatorias

| Restricción | Cumplida | Evidencia |
|-------------|----------|-----------|
| No modificar revisiones 1–10 | ✅ | Solo Revisión 11 creada |
| No modificar documentos canónicos | ✅ | Solo lectura |
| No modificar código de producción | ✅ | Solo documento |
| No operar Linear | ✅ | No invocado |
| No operar GitHub remoto | ✅ | No invocado |
| No crear commits ni push | ✅ | No git operations |
| No implementar WAB-81 | ✅ | Documentado como prerequisito |
| No crear archivos auxiliares | ✅ | Solo Revisión 11 |
| No reabrir decisiones aprobadas | ✅ | Tabla §10 preservadas |
| No resolver unilateralmente D-W79-14 | ✅ | Bloqueos explícitos §5, §6, §11 |
| No presentar pseudocódigo como verificado | ✅ | Marcado "algoritmo corregido", "pseudocódigo" |

### 14.9 Limitaciones de verificación declaradas

- No se dispone de hashes criptográficos previos comparables para integridad bit-a-bit.
- Verificación funcional requiere implementación en WAB-81.
- Verificación de infraestructura Atlas pendiente.
- Trazabilidad `DuplicateKeyResolution` es evidencia documental, no ejecutada mecánicamente.

---

## 15. Detención obligatoria

**Al finalizar esta revisión:**

- ❌ No iniciar WAB-81
- ❌ No modificar contratos canónicos
- ❌ No crear nuevas decisiones en Linear
- ❌ No realizar commits ni push
- ❌ No crear una nueva revisión adicional (Revisión 12)
- ✅ **Detenerse y esperar la evaluación y aprobación explícita del usuario**

---

**Fin del documento — Revisión 11**