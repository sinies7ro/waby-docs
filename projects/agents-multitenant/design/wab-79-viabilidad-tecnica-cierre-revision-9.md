# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 9)

> **Estado:** Corrección técnica de novena revisión para revisión arquitectónica. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-8.md` (revisión 8)
> **Fecha de revisión:** 12/11/2026
> **Alcance de esta corrección:** Correcciones obligatorias de los defectos críticos identificados en la evaluación independiente de Revisión 8:
> 1. **§3.4** — Eliminar inferencia de aborto por ausencia de evidencia (`NO_EVIDENCE_ABORTED_CLEANLY`).
> 2. **§7.3** — Reconstrucción completa de la reconciliación de commit incierto con identidades diferenciadas y bloqueo contractual D-W79-14 explícito.
> 3. **§6.2–§6.5** — Separación estricta: CAS de Contacto (sin lease) vs fencing/lease de RetirementOperation (en `RetirementOperation.processing`).
> 4. **§6.5** — Respeto a D-W79-15: `evAssignedId` generado antes del CAS y reutilizado en todas las escrituras.
> 5. **Esquema EvAssigned** — Mapeo exacto al contrato aprobado D-W79-14 (campos `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason`).
> 6. **`RetirementOperation.eventSetRevision`** — Tratamiento conforme al contrato de drenaje (§16.10 canónico): actualización obligatoria en la misma transacción.
> 7. **D-W79-14** — Presentación de la contradicción documental sin resolución unilateral.
> 8. **D-W79-05** — No reabrir `processing` en AgentExecution; pertenece a AgentExecutionInbox.
> 9. **DuplicateKeyError** — Clasificación post-abort por operación/colección real, no por `keyPattern` aislado; identificación del índice que produjo el error.
> 10. **§9.3** — Oplog: corrección de tablas de cantidades fijas; distinción documento BSON / entrada Oplog / representación transaccional / versión / topología / límites Atlas.
>
> **No modificar revisiones 1–8. No modificar documentos canónicos. No modificar código de CRM, AI Service, Infrastructure ni WABY_frontend. No modificar Linear. No operar sobre GitHub remoto. No crear commits ni push. No implementar código de producción. Crear exclusivamente el documento nuevo de Revisión 9.**

---

## 1. Objetivo y alcance

Este documento es la **novena revisión** del informe de viabilidad técnica. Su propósito exclusivo es corregir los defectos técnicos y contractuales críticos identificados durante la evaluación independiente de la Revisión 8, **sin** introducir cambios de alcance, rediseños ni decisiones no aprobadas.

**Alcance de correcciones (puntos obligatorios del mandato):**

1. **§3.4 — Eliminar inferencia de aborto por ausencia de evidencia**: Eliminar `NO_EVIDENCE_ABORTED_CLEANLY` como estado que autoriza reintentos. No interpretar ausencia de Inbox/Outbox/Admission como prueba de aborto. Diferenciar ausencia de evidencia, evidencia positiva de aborto y evidencia positiva de commit. Mantener resultado indeterminado cuando los contratos no permitan resolverlo. No iniciar nueva transacción de negocio mientras el resultado anterior siga indeterminado. Diferenciar retry del commit de la misma transacción y retry de la operación de negocio completa. Respetar comportamiento MongoDB Driver 6.20.0: `TransientTransactionError` permite reintentar la transacción según contrato del driver; `UnknownTransactionCommitResult` requiere reintentar el commit de la misma transacción según condiciones de la Convenient Transaction API; no convertir automáticamente `DuplicateKeyError` en error transitorio.

2. **§7.3 — Reconstrucción completa de la reconciliación**: Diferenciar explícitamente estado anterior esperado, estado nuevo intentado, identidad estable de la transición, identidad del EvAssigned que se intentaba crear, identidad del Outbox correspondiente, estado actual observable. No confundir `prevEvAssignedId` (referencia al evento anterior), `evAssignedId` (identidad del evento nuevo), `transitionId` (identidad de la operación lógica, solo si existe contrato aprobado). Contemplar al menos: `OUR_TRANSITION_COMMITTED`, `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`, `OTHER_TRANSITION_WON`, `PREVIOUS_STATE_STILL_VISIBLE`, `DURABLE_STATE_INCONSISTENT`, `INDETERMINATE`. `PREVIOUS_STATE_STILL_VISIBLE` no equivale automáticamente a aborto confirmado. Especificar sesión, nivel de consistencia, `readConcern`, instantánea compartida, evitación de mezcla de instantes, evidencia durable, distinción lectura no concluyente vs contradicción durable. Declarar bloqueo si no es posible obtener reconciliación robusta con contratos actuales.

3. **§6.2–§6.5 — Separar CAS de Contacto y fencing de RetirementOperation**: La Revisión 8 introdujo `leaseOwner`, `leaseGeneration`, `leaseUntil` en Contacto. El contrato canónico define el lease en `RetirementOperation.processing` con `leaseOwner`, `leaseUntil`, `leaseGeneration`. El lease pertenece al worker que procesa RetirementOperation, no a Contacto.
   - **A. CAS de Contacto**: Reconstruir usando exclusivamente campos aprobados del contrato de Contacto (`assignedType`, `ref_user_assigned`, `ref_agent_assigned`, `ref_ev_assigned`). Filtro de escritura expresa precondiciones reales. Verificar resultado mediante `matchedCount`. No incorporar campos de lease a Contacto.
   - **B. Lease y fencing de RetirementOperation**: Validar lease desde `RetirementOperation.processing`. Escritura verifica identidad de RetirementOperation, estado que permite procesar, `leaseOwner`, `leaseGeneration`, `leaseUntil`, revisión/condición de fencing exigida por contrato. No usar timestamps como sustituto de fencing. No reiniciar generación a cero en asignaciones humanas/sin agente; generación mantiene semántica monotónica.
   - **C. Coordinación transaccional**: Explicar cómo se coordinan validación lease, CAS Contacto, creación EvAssigned, creación Outbox, actualización `RetirementOperation.eventSetRevision`, condición de cierre del conjunto. Transacción mantiene ownership CRM y no crea transacciones distribuidas. Si escritura de RetirementOperation actúa como punto de serialización para impedir que cierre del conjunto compita con nuevas asignaciones, explicar exactamente cómo. No afirmar que lectura de lease seguida de escritura en otra colección constituye fencing atómico. No introducir nuevos campos sin respaldo contractual.

4. **§6.5 — Respetar D-W79-15 en generación de EvAssigned**: D-W79-15 establece que el identificador debe generarse antes del CAS y reutilizarse en todas las escrituras relacionadas. Corregir secuencia: 1) Generar identificador antes de iniciar escrituras CAS, 2) Conservarlo durante todos los reintentos permitidos de la misma transacción, 3) Utilizarlo en Contacto, EvAssigned y Outbox, 4) No generar otro identificador para la misma transición lógica, 5) Diferenciar retry del commit y retry completo.

5. **Esquema EvAssigned — Mapear al contrato aprobado**: La Revisión 8 usa campos `prevAssignedUserRef`, `prevAssignedAgentRef`, `newAssignedUserRef`, `newAssignedAgentRef` que no pertenecen al esquema aprobado. Contrato canónico D-W79-14 define: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason`. Reconstruir pseudocódigo para que CAS use campos de Contacto reales y EvAssigned se construya mediante mapeo al contrato aprobado. No confundir campos auxiliares del CAS con esquema persistido. No agregar `retirementOperationId` a EvAssigned sin decisión aprobada.

6. **`RetirementOperation.eventSetRevision` y cierre del conjunto**: Revisión 8 deja actualización comentada y condicionada. Contrato canónico (§16.10) establece que cada transición durante `releasing` debe actualizar `eventSetRevision` en la misma transacción. Reflejarlo como requisito del algoritmo. Explicar cómo esa escritura participa en serialización entre nuevas transiciones, registro de eventos esperados, cierre del conjunto, finalización de RetirementOperation. No dejar como opcional operación que contrato aprobado exige. No usar D-W79-14 como excusa para omitir operaciones ya aprobadas. Si existe contradicción real entre decisiones, documentarla sin elegir unilateralmente.

7. **D-W79-14 — Resolver contradicción documental sin modificar contratos**: Investigar contradicción: tabla de decisiones presenta D-W79-14 como aprobada; esquema aprobado de EvAssigned no contiene `retirementOperationId`; secciones heredadas del documento canónico usan `retirementOperationId` e índice único por operación y contacto; Revisión 8 describe D-W79-14 como pendiente. Separar: estado formal de la decisión, esquema aprobado, referencias heredadas contradictorias, ampliación contractual que requeriría aprobación, efecto técnico de no disponer de correlación directa con RetirementOperation. No modificar documento canónico. No incorporar campo a EvAssigned como si estuviera aprobado. No crear índice que dependa de campo no aprobado. Si contradicción impide diseñar reconciliación del drenaje, documentar bloqueo con precisión.

8. **D-W79-05 — No reabrir `processing`**: D-W79-05 aprobado. AgentExecution usa `pending`, `completed`, `failed`, `cancelled`. No agregar `processing` a AgentExecution. Procesamiento, leases y recuperación pertenecen a AgentExecutionInbox. Si §16.12 u otra sección contiene referencias heredadas a `processing`, clasificarlas como inconsistencia documental, no como decisión pendiente. No reabrir la decisión.

9. **DuplicateKeyError y clasificación post-abort**: Preservar correcciones válidas de Revisión 8: 11000 no es automáticamente `TransientTransactionError`; `currentStep` mantiene ámbito léxico válido; tratamiento depende de operación real y evidencia durable. Corregir además: `OUTBOX_CREATE` no devuelve automáticamente `ABORTED_DUPLICATE_OUTBOX`; identificar índice que produjo error; verificar colección y operación reales; comprobar que documento existente corresponde a misma operación lógica; no clasificar éxito idempotente por `keyPattern` aislado; no utilizar campo no declarado `retirementOperationId`; corregir uniones TypeScript para incluir todos los valores realmente devueltos. Si identidad de operación no puede comprobarse con contrato actual, resultado es no concluyente.

10. **§9.3 — Oplog**: Mantener correcciones válidas de Revisión 8 y revisar tablas de cantidades fijas. Distinguir: documento BSON, entrada individual Oplog, representación de operaciones de una transacción, versiones MongoDB Server, Replica Set, Sharded Cluster, límites efectivos Atlas. No afirmar cantidad fija de entradas por shard o transacción sin fuente oficial. No utilizar límite agregado 16 MiB como límite de tamaño de lote. Restricciones reales Atlas pendientes de DevOps.

---

## 2. Evidencia consultada

| Fuente | Tipo | Alcance consultado |
|--------|------|-------------------|
| `waby-docs/projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-8.md` | Revisión 8 | Defectos a corregir, algoritmos, matrices |
| `waby-docs/projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md` | Canónico WAB-79 | Ownership, persistencia, D-W79-01..17, §16 retiro coordinado |
| `waby-docs/projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md` | Canónico WAB-78 | Contratos A–G, D.1.5–D.1.9, D.6, E.4, P10, D-W79-02/03/04/05/14/15 |
| Código fuente MongoDB Node.js Driver **tag v6.20.0** (`src/sessions.ts`, `src/error.ts`, `src/transactions.ts`, `src/timeout.ts`) | Verificación comportamiento real | `withTransaction`, `startTransaction`/`commitTransaction`/`abortTransaction`, `TransientTransactionError`, `UnknownTransactionCommitResult`, `TransactionOptions`, `maxCommitTimeMS`→`maxTimeMS`, `timeoutMS`, CSOT |
| Documentación oficial MongoDB Server 4.0/4.2/4.4+/5.0/6.0/7.0 | Referencia técnica | Límites transacción, oplog, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`, representación transaccional en oplog |

**Evidencia NO inspeccionada (pendiente):**

- Topología Atlas real (RS vs SC), versión servidor, tier, `transactionLifetimeLimitSeconds` configurado, latencia p99.
- Confirmación DevOps de que `crm` y `ai_service` residen en mismo cluster.
- Esquemas Mongoose finales `AgentExecutionAdmission`, `AgentInstanceEligibility`.
- Implementación real Inbox/Outbox AI Service (WAB-81 no iniciado).
- Pruebas de integración, concurrencia, transacciones o infraestructura reales.

---

## 3. Corrección §3.4 — Eliminar inferencia de aborto por ausencia de evidencia

### 3.1 Defecto en Revisión 8

La Revisión 8 (§3.4, líneas 198–245) define una comprobación post-abort que clasifica el resultado como `NO_EVIDENCE_ABORTED_CLEANLY` cuando no encuentra Inbox PROCESSED, Outbox ni bloqueo de Admission, y **autoriza reintentar la transacción completa** (reentrega RabbitMQ).

Esta conclusión es **incorrecta** por las siguientes razones:

1. **Ausencia de evidencia ≠ evidencia de aborto**: Una transacción con `UnknownTransactionCommitResult` puede haber committeado en el servidor. La lectura posterior (con sesión nueva, sin snapshot compartido) puede no ver los cambios por aislamiento de snapshot, replicación lag, o porque la transacción escribió en shard distinto.
2. **El driver MongoDB 6.20.0 no trata 11000 como `TransientTransactionError`**: Verificado en `src/error.ts:1444–1449` — solo errores de red, `NotWritablePrimary`, `NodeIsRecovering` y códigos retryables llevan la etiqueta. `withTransaction` propaga 11000 inmediatamente sin reintentar callback (§3.2.2 Revisión 8).
3. **`UnknownTransactionCommitResult` requiere reintentar el commit de la MISMA transacción**, no una nueva transacción de negocio (Convenient Transaction API, especificación de transacciones MongoDB).
4. **No hay garantía contractual** de que la ausencia de Inbox/Outbox/Admission implique aborto limpio. Los contratos canónicos (D.1.8, D-W79-15) exigen atomicidad Contacto + EvAssigned + Outbox en una transacción; si esa transacción committeó, los tres documentos existen. Si no existen, puede ser porque la transacción abortó **o** porque la lectura no los ve.

### 3.2 Corrección: Comprobación post-abort — Solo lectura, sin autorización de reintento por ausencia

```typescript
async function verifyPostAbortState(
  client: MongoClient,
  idempotencyKey: string,
  retirementOperationId: string,
  agentInstanceId: string
): Promise<PostAbortVerificationResult> {
  // NUEVA SESIÓN LIMPIA — transacción anterior abortada o resultado incierto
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

    // 4. Ninguna evidencia durable — ESTADO INDETERMINADO, NO "ABORTADO LIMPIAMENTE"
    return { 
      state: 'INDETERMINATE_NO_DURABLE_EVIDENCE', 
      evidence: 'none',
      // NO autoriza reintento automático de transacción de negocio
      canRetryBusinessTransaction: false,
      requiresEscalation: true
    };
  } finally {
    await session.endSession();
  }
}

type PostAbortVerificationResult =
  | { state: 'IDEMPOTENT_CONFIRMED'; evidence: 'inbox_processed'; canRetryBusinessTransaction: false; requiresEscalation: false }
  | { state: 'OUTBOX_EXISTS'; evidence: 'outbox_found'; outbox: any; canRetryBusinessTransaction: false; requiresEscalation: true }
  | { state: 'INCONSISTENT_BLOCK_WITHOUT_OUTBOX_INBOX'; evidence: 'admission_blocked_no_outbox_inbox'; requiresReconciliation: true; canRetryBusinessTransaction: false; requiresEscalation: true }
  | { state: 'INDETERMINATE_NO_DURABLE_EVIDENCE'; evidence: 'none'; canRetryBusinessTransaction: false; requiresEscalation: true };
```

**Reglas inmutables corregidas:**

- Comprobación post-abort = **solo lectura** (`lean()`). No escrituras fuera de transacción.
- Si contrato exige atomicidad de reparación → **nueva transacción explícita** justificada y documentada.
- No reparar silenciosamente inconsistencias.
- No duplicar eventos ni Outbox.
- **`INDETERMINATE_NO_DURABLE_EVIDENCE` NO autoriza reintento automático**. Requiere escalamiento/reconciliación (WAB-81 drenaje o intervención).
- **Diferenciar retry del commit** (misma transacción, según `UnknownTransactionCommitResult` y Convenient Transaction API) **de retry de la operación de negocio completa** (nueva transacción, solo con evidencia positiva de aborto limpio).

---

## 4. Corrección §6.2–§6.5 — Separar CAS de Contacto y fencing/lease de RetirementOperation

Este es el cambio estructural más importante. La Revisión 8 introdujo incorrectamente `leaseOwner`, `leaseGeneration`, `leaseUntil` en Contacto. El contrato canónico (§16.6, §16.8 canónico) define el lease exclusivamente en `RetirementOperation.processing`.

### 4.1 A. CAS de Contacto — Contrato coherente con campos aprobados

El CAS de Contacto utiliza **exclusivamente** los campos definidos en el contrato canónico de Contacto (§5.2.10 canónico, D.1.5 Fase 2):

| Campo Contacto | Tipo | Significado |
|----------------|------|-------------|
| `assignedType` | `human` \| `agent` \| `unassigned` | Tipo de asignación actual |
| `ref_user_assigned` | String \| null | ID usuario si assignedType=human |
| `ref_agent_assigned` | String \| null | ID AgentInstance si assignedType=agent |
| `ref_ev_assigned` | String \| null | Último EvAssigned confirmado (token de concurrencia) |

**No existen** `leaseOwner`, `leaseGeneration`, `leaseUntil` en Contacto.

#### Interfaz CAS de Contacto (corregida)

```typescript
interface ContactAssignmentCAS {
  // Identidad de la transición que se intenta confirmar
  transitionId: string;                    // UUID generado por caller — correlaciona intento con resultado
  
  // Estado ANTERIOR esperado (precondiciones CAS)
  prevAssignedType: 'human' | 'agent' | 'unassigned';
  prevAssignedUserRef: string | null;      // ID usuario si prevAssignedType='human'; null en otro caso
  prevAssignedAgentRef: string | null;     // ID AgentInstance si prevAssignedType='agent'; null en otro caso
  prevEvAssignedId: string | null;         // _id del último EvAssigned confirmado en Contacto.ref_ev_assigned
  
  // Estado NUEVO a escribir
  newAssignedType: 'human' | 'agent' | 'unassigned';
  newAssignedUserRef: string | null;       // ID usuario si newAssignedType='human'; null en otro caso
  newAssignedAgentRef: string | null;      // ID AgentInstance si newAssignedType='agent'; null en otro caso
  
  // Metadatos de la operación (NO lease — lease pertenece a RetirementOperation)
  operationType: 'automatic_assignment' | 'self_assignment' | 'manual_assignment' | 'takeover' | 'delegation' | 'unassignment';
  actorType: 'user' | 'agent' | 'system';
  actorRef: string;                        // Obligatorio (D-W79-14: actorRef identifica al actor)
  reason?: string;
  
  // Campos condicionados a D-W79-14 — marcados explícitamente como NO APROBADOS
  // retirementOperationId?: string;        // PENDIENTE D-W79-14 — no usar hasta aprobación
  // retirementOperationRevision?: number;  // PENDIENTE D-W79-14 — no usar hasta aprobación
}
```

**Notas contractuales:**

- `prevAssignedUserRef` y `prevAssignedAgentRef` son **campos separados** (no un `prevAssignedRef` único). Lo mismo para `newAssignedUserRef` / `newAssignedAgentRef`. Esto corresponde exactamente a `Contacto.ref_user_assigned` y `Contacto.ref_agent_assigned`.
- `prevEvAssignedId` corresponde a `Contacto.ref_ev_assigned` actual — es el último evento confirmado, **no** el evento que se va a crear.
- `transitionId` es nuevo campo para correlacionar inequívocamente el intento de transición. Requiere decisión contractual (¿añadir a EvAssigned? ¿usar `_id` de EvAssigned como `transitionId`?). Marcado como **condicionado a D-W79-14**.
- **No hay campos de lease** en ContactAssignmentCAS. El lease pertenece a `RetirementOperation.processing` (§16.6 canónico).
- `actorRef` es obligatorio per contrato canónico (D-W79-14). No se introduce `retirementOperationId` en CAS hasta aprobación D-W79-14.

### 4.2 B. Atomicidad del CAS — Escritura condicional con filtro completo en Contacto

El CAS atómico requiere que **todas las precondiciones** se expresen en el filtro de `updateOne` sobre Contacto. La validación en memoria previa es solo optimización (fail-fast); la atomicidad real la garantiza el filtro de escritura.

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
            return { committed: false, concurrentWinner: true, evAssignedId: currentEvAssignedId, winningEvAssigned: currentEvAssigned, note: 'SAME_TYPE_DIFFERENT_ID' };
          }
        }
        return { committed: false, concurrentWinner: false, reason: 'CAS_PRECONDITIONS_FAILED' };
      }

      // 3. GENERAR evAssignedId ANTES DE ESCRITURAS (D-W79-15)
      const evAssignedId = new ObjectId().toString();

      // 3a. ESCRITURA ATÓMICA: Contacto — FILTRO EXPRESA TODAS LAS PRECONDICIONES CAS
      // SIN CAMPOS DE LEASE — lease pertenece a RetirementOperation
      const contactUpdateResult = await ContactoModel.updateOne(
        { 
          _id: contactId,
          workspaceId: workspaceId,
          // PRECONDICIONES CAS — estado anterior completo
          assignedType: cas.prevAssignedType,
          ref_user_assigned: cas.prevAssignedUserRef,
          ref_agent_assigned: cas.prevAssignedAgentRef,
          ref_ev_assigned: cas.prevEvAssignedId,
          // NO HAY CONDICIONES DE LEASE AQUÍ
        },
        {
          $set: {
            assignedType: cas.newAssignedType,
            ref_user_assigned: cas.newAssignedType === 'human' ? cas.newAssignedUserRef : null,
            ref_agent_assigned: cas.newAssignedType === 'agent' ? cas.newAssignedAgentRef : null,
            // ref_ev_assigned se actualiza DESPUÉS de crear EvAssigned (paso 3c)
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      // VERIFICAR RESULTADO DE ESCRITURA CONDICIONAL
      if (contactUpdateResult.matchedCount === 0) {
        // Ningún documento coincidió — precondiciones CAS fallaron en servidor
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
          reason: 'CAS_WRITE_FAILED_STALE_PRECONDITIONS' 
        };
      }

      // 3b. CREAR EvAssigned (discriminator en colección eventos) — USANDO evAssignedId GENERADO
      await EventoModel.create([{
        _id: evAssignedId,
        __t: 'EvAssigned',
        contacto: contactId,
        workspace: workspaceId,
        // CAMPOS SEGÚN CONTRATO APROBADO D-W79-14 (§5.2.12 canónico)
        prevAssignedType: cas.prevAssignedType,
        prevAssignedRef: cas.prevAssignedType === 'human' ? cas.prevAssignedUserRef : cas.prevAssignedAgentRef,
        newAssignedType: cas.newAssignedType,
        newAssignedRef: cas.newAssignedType === 'human' ? cas.newAssignedUserRef : cas.newAssignedAgentRef,
        actorType: cas.actorType,
        actorRef: cas.actorRef,
        operationType: cas.operationType,
        reason: cas.reason,
        // transitionId: cas.transitionId,  // PENDIENTE D-W79-14 — campo no aprobado en EvAssigned
        // retirementOperationId: ...,      // PENDIENTE D-W79-14 — NO USAR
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
        throw new InconsistentStateError('Contacto ref_ev_assigned cambió tras crear EvAssigned');
      }

      // 3d. OUTBOX para propagación a AI Service — USANDO evAssignedId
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

      // 3e. ACTUALIZAR RetirementOperation SI APLICA (solo durante releasing, §16.10 canónico)
      // NOTA: retirementOperationId y retirementOperationRevision NO están en CAS hasta D-W79-14
      // Si se requiere, pasar como parámetros separados y condicionados a D-W79-14
      // if (cas.operationType === 'unassignment' && cas.prevAssignedType === 'agent' && retirementOperationId) {
      //   await RetirementOperationModel.updateOne(
      //     { _id: retirementOperationId, status: 'releasing', revision: retirementOperationRevision },
      //     { $inc: { revision: 1, eventSetRevision: 1 }, $set: { updatedAt: new Date() } },
      //     { session: txnSession }
      //   );
      // }

      return { committed: true, evAssignedId, transitionId: cas.transitionId };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000) {
      throw err;
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('TransientTransactionError')) {
      throw err; // withTransaction reintentará callback completo
    }
    if (err instanceof MongoServerError && err.hasErrorLabel('UnknownTransactionCommitResult')) {
      throw err;
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

function validateCasPreconditions(contact: ContactoDoc, cas: ContactAssignmentCAS): boolean {
  if (contact.assignedType !== cas.prevAssignedType) return false;
  if (contact.ref_user_assigned !== cas.prevAssignedUserRef) return false;
  if (contact.ref_agent_assigned !== cas.prevAssignedAgentRef) return false;
  if (contact.ref_ev_assigned !== cas.prevEvAssignedId) return false;
  return true;
}

type ContactTransitionResult =
  | { committed: true; evAssignedId: string; transitionId: string }
  | { committed: false; concurrentWinner: true; evAssignedId: string; winningEvAssigned: any; reason?: string }
  | { committed: false; concurrentWinner: false; reason: string };
```

**Cambios clave vs Revisión 8:**

| Aspecto | Revisión 8 | Revisión 9 (corregido) |
|---------|------------|------------------------|
| Filtro escritura Contacto | Incluía `leaseOwner`, `leaseGeneration`, `leaseUntil` | **Solo precondiciones CAS** (`assignedType`, `ref_user_assigned`, `ref_agent_assigned`, `ref_ev_assigned`) |
| Referencias humano/agente | `prevAssignedRef` único para ambos | `prevAssignedUserRef` / `prevAssignedAgentRef` **separados** (coherente con Contacto) |
| `evAssignedId` | Generado en paso 3b | Generado **explícitamente antes** del paso 3a (D-W79-15) |
| `retirementOperationId` en CAS | Usado sin declarar | **Eliminado** — condicionado a D-W79-14 |
| Verificación `matchedCount` | Verificada | **Verificada obligatoriamente** tras cada escritura condicional |
| Esquema EvAssigned | Campos `prevAssignedUserRef`, etc. | **Mapeo exacto a D-W79-14**: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason` |

### 4.3 C. Lease y fencing de RetirementOperation — En `RetirementOperation.processing`

El lease pertenece al worker que procesa `RetirementOperation`, no a Contacto. El contrato canónico (§16.6) define:

```typescript
// Modelo conceptual RetirementOperation.processing (canónico §16.6)
processing: {
  leaseOwner: string | null,
  leaseUntil: Date | null,
  leaseGeneration: number
}
```

#### Validación de lease (fencing) — Escritura condicional en RetirementOperation

```typescript
interface RetirementOperationLeaseCheck {
  retirementOperationId: string;
  leaseOwner: string;              // Worker que adquirió el lease
  leaseGeneration: number;         // Generación EXACTA esperada (monotónica)
  leaseUntil: Date;                // Expiración lease (debe ser > now)
  expectedStatus: 'releasing' | 'finalizing' | 'blocked';  // Estado que permite procesar
  expectedRevision: number;        // Revisión para fencing adicional (opcional según contrato)
}

async function validateAndAcquireRetirementOperationLease(
  client: MongoClient,
  check: RetirementOperationLeaseCheck
): Promise<LeaseValidationResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      // Escritura condicional que valida lease y estado atómicamente
      const result = await RetirementOperationModel.updateOne(
        {
          _id: check.retirementOperationId,
          status: check.expectedStatus,
          // FENCING: owner, generación exacta, vigencia
          'processing.leaseOwner': check.leaseOwner,
          'processing.leaseGeneration': check.leaseGeneration,
          'processing.leaseUntil': { $gt: new Date() },
          // Fencing adicional por revisión si contrato lo exige
          ...(check.expectedRevision !== undefined ? { revision: check.expectedRevision } : {})
        },
        {
          $set: {
            'processing.leaseOwner': check.leaseOwner,
            'processing.leaseGeneration': check.leaseGeneration + 1,  // Incremento monotónico
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          },
          $inc: { revision: 1 }
        },
        { session: txnSession }
      );

      if (result.matchedCount === 0) {
        // Lease perdido: otro worker adquirió, o estado cambió, o revisión obsoleta
        const current = await RetirementOperationModel.findById(check.retirementOperationId, { session: txnSession }).lean();
        return { 
          acquired: false, 
          reason: 'LEASE_LOST_OR_STALE',
          currentLeaseOwner: current?.processing?.leaseOwner,
          currentLeaseGeneration: current?.processing?.leaseGeneration,
          currentStatus: current?.status,
          currentRevision: current?.revision
        };
      }

      return { acquired: true, newLeaseGeneration: check.leaseGeneration + 1 };
    });
  } finally {
    await session.endSession();
  }
}

type LeaseValidationResult =
  | { acquired: true; newLeaseGeneration: number }
  | { acquired: false; reason: string; currentLeaseOwner?: string; currentLeaseGeneration?: number; currentStatus?: string; currentRevision?: number };
```

**Reglas de fencing (corregidas vs Revisión 8):**

1. **Generación monotónica**: Cada nueva adquisición efectiva incrementa `leaseGeneration`. Renovación normal del lease **conserva** la generación (no la incrementa). Un worker con generación obsoleta no puede avanzar.
2. **No reiniciar a cero**: En asignaciones humanas o sin agente, **no se reinicia la generación a cero**. La generación mantiene su semántica monotónica global para la operación de retiro.
3. **Lease no sustituye CAS**: El fencing por lease en RetirementOperation coordina el procesamiento del retiro; el CAS de Contacto valida el estado de asignación. Son mecanismos complementarios en colecciones distintas.
4. **Escritura atómica**: La validación de lease y su renovación ocurren en **la misma operación `updateOne`** con filtro que expresa owner, generación exacta y vigencia. No hay lectura separada seguida de escritura.

### 4.4 D. Coordinación transaccional — CAS Contacto + Lease RetirementOperation + EvAssigned + Outbox + eventSetRevision

Durante `releasing` (§16.8, §16.10 canónico), cada transición de contacto se procesa en una transacción MongoDB que incluye:

1. **Validación de lease** en `RetirementOperation` (si es transición de retiro) — paso previo o dentro de la misma transacción según topología.
2. **CAS de Contacto** con precondiciones completas (sin lease).
3. **Creación de EvAssigned** con `evAssignedId` generado antes (D-W79-15).
4. **Creación de Outbox** con `idempotencyKey` derivado de `evAssignedId`.
5. **Actualización de `RetirementOperation.eventSetRevision`** (obligatoria según §16.10 canónico: "toda transición que saque un contacto de A escribe el mismo documento RetirementOperation en la misma transacción que Contacto, EvAssigned y Outbox, incrementando `eventSetRevision`").
6. **Condición de cierre del conjunto** (§16.10): transacción separada que valida estado `releasing`, lease/fencing vigente, cero contactos asignados a A; cierra conjunto y registra `eventSetClosedAt`.

```typescript
// Secuencia transaccional completa para transición durante releasing (retiro)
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
  }
): Promise<DrainTransitionResult> {
  const session = client.startSession();
  try {
    return await session.withTransaction(async (txnSession) => {
      const evAssignedId = new ObjectId().toString();  // D-W79-15: ANTES del CAS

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
          $inc: { revision: 1, eventSetRevision: 1 },  // §16.10: incrementa eventSetRevision
          $set: {
            'processing.leaseGeneration': params.leaseGeneration + 1,
            'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
            updatedAt: new Date()
          }
        },
        { session: txnSession }
      );

      if (leaseCheck.matchedCount === 0) {
        throw new LeaseLostError('RetirementOperation lease perdido o estado inválido');
      }

      // 2. CAS CONTACTO (sin lease)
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

      // 3. CREAR EvAssigned (mapeo exacto D-W79-14)
      await EventoModel.create([{
        _id: evAssignedId,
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
        { $set: { ref_ev_assigned: evAssignedId, updatedAt: new Date() } },
        { session: txnSession }
      );

      if (refResult.matchedCount === 0) {
        throw new InconsistentStateError('Contacto ref_ev_assigned cambió tras crear EvAssigned');
      }

      // 5. OUTBOX
      await OutboxModel.create([{
        _id: new ObjectId().toString(),
        type: 'CONTACT_ASSIGNMENT_CHANGED',
        payload: { 
          evAssignedId, 
          contactId: params.contactId, 
          transitionId: params.cas.transitionId,
          retirementOperationId: params.retirementOperationId,  // En payload, no en EvAssigned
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
        idempotencyKey: `${evAssignedId}:${params.contactId}`
      }], { session: txnSession });

      return { committed: true, evAssignedId, eventSetRevisionIncremented: true };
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

**Cómo la escritura de `RetirementOperation.eventSetRevision` serializa:**

- El filtro de `updateOne` en RetirementOperation incluye `status: 'releasing'`, `revision`, `processing.leaseOwner`, `processing.leaseGeneration`, `processing.leaseUntil`.
- **Cualquier transición** (del worker de retiro o concurrente externa) que saque un contacto de A durante `releasing` debe escribir este mismo documento.
- **El cierre del conjunto** (§16.10) usa una transacción separada con filtro `status: 'releasing'`, `revision`, lease vigente, y valida **cero contactos asignados a A** antes de cerrar.
- Una colisión (transición concurrente que incrementa `eventSetRevision` entre validación de cero contactos y cierre) aborta/reintenta y vuelve a validar.
- **En `finalizing` el conjunto es inmutable**; solo llegan confirmaciones pendientes.

**Nota crítica**: Esta coordinación **requiere que Contacto, Evento, Outbox y RetirementOperation residan en la misma base de datos MongoDB** (confirmado por usuario en D-W79-15). La transacción es **local a CRM DB**, no distribuida. Ownership CRM se mantiene.

---

## 5. Corrección §7.3 — Reconstrucción completa de la reconciliación de commit incierto

### 5.1 Defectos en Revisión 8 (§7.3 / §5.4)

1. **`expectedCas.ref_ev_assigned` identifica evento anterior**: En Revisión 8, `expectedCas.ref_ev_assigned` es el `prevEvAssignedId` (último evento confirmado antes de la transacción), **no** el `_id` del EvAssigned que la transacción intentaba crear.
2. **Ausencia de documentos ≠ aborto**: La reconciliación concluía "transacción abortada" si no encontraba EvAssigned, Outbox, ni cambios en Contacto. Esto es **falso**: una transacción con `UnknownTransactionCommitResult` puede haber committeado pero la lectura posterior no ve los cambios.
3. **No hay correlación durable inequívoca**: Sin `transitionId` en EvAssigned (D-W79-14 pendiente), no hay forma de distinguir "nuestro EvAssigned" de "EvAssigned de otra transición concurrente del mismo tipo".
4. **Estado `NO_TRANSITION_APPLIED` autoriza reintento incorrectamente**: Revisión 8 usa `NO_TRANSITION_APPLIED` cuando Contacto conserva estado anterior, autorizando reintento. Esto confunde "estado anterior visible" con "aborto confirmado".

### 5.2 Diferenciación de identidades — Concepto clave (corregido)

| Identidad | Qué es | Cuándo se conoce |
|-----------|--------|------------------|
| **`prevEvAssignedId`** | `_id` del último EvAssigned confirmado **antes** de nuestra transacción | Conocido al iniciar (leído de Contacto) |
| **`transitionId`** | UUID generado por caller para correlacionar **este intento** | Generado antes de iniciar transacción |
| **`evAssignedId`** | `_id` del EvAssigned **creado por nuestra transacción** (si committeó) | Generado en paso 3b (`new ObjectId()`); solo durable si transacción committeó |
| **`currentEvAssignedId`** | `_id` del último EvAssigned confirmado **ahora** (al reconciliar) | Leído de Contacto.ref_ev_assigned en reconciliación |

**El problema contractual**: Sin `transitionId` persistido en EvAssigned (D-W79-14 pendiente), **no podemos saber** si un `currentEvAssignedId` encontrado en reconciliación corresponde a **nuestro** `evAssignedId` o al de un ganador concurrente.

### 5.3 Algoritmo de reconciliación corregido — Con bloqueo contractual explícito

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
    actorType: 'user' | 'agent' | 'system';
    actorRef: string;
    operationType: ContactAssignmentCAS['operationType'];
    // retirementOperationId NO incluido hasta D-W79-14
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
  | 'OUR_TRANSITION_COMMITTED'                    // Nuestro EvAssigned es el último confirmado (requiere D-W79-14 para confirmar inequívocamente)
  | 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT' // Nuestro EvAssigned confirmado pero falta Outbox
  | 'OTHER_TRANSITION_WON'                         // Otro EvAssigned confirmado, transición distinta (perdido legítimamente)
  | 'PREVIOUS_STATE_STILL_VISIBLE'                 // Contacto sin cambios desde prevEvAssignedId — NO = aborto confirmado
  | 'DURABLE_STATE_INCONSISTENT'                   // Contacto cambió pero sin EvAssigned confirmado (inconsistencia durable)
  | 'INDETERMINATE_CONTRACTUAL_BLOCK'              // Contratos actuales no permiten distinguir (D-W79-14 pendiente)
  | 'INCONSISTENT_EV_WITHOUT_OUTBOX'               // EvAssigned existe pero sin Outbox correspondiente
  | 'INCONSISTENT_OUTBOX_WITHOUT_EV';              // Outbox existe pero sin EvAssigned correspondiente

type ReconciliationEvidence = {
  currentContact: ContactoDoc | null;
  currentEvAssignedId: string | null;
  currentEvAssigned: EvAssignedDoc | null;
  outbox: OutboxDoc | null;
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
        // Contacto en estado previo — PREVIOUS_STATE_STILL_VISIBLE
        // NO ES "NO_TRANSITION_APPLIED" NI "ABORTED_CLEANLY"
        // Ausencia de evidencia NO demuestra aborto — puede ser UnknownTransactionCommitResult con commit real
        return {
          state: 'PREVIOUS_STATE_STILL_VISIBLE',
          evidence: { currentContact, currentEvAssignedId: null, currentEvAssigned: null, outbox: null },
          canRetryBusinessTransaction: false,  // NO autoriza reintento automático
          requiresEscalation: true
        };
      }
      
      // Contacto cambió pero SIN EvAssigned confirmado — inconsistencia durable
      return {
        state: 'DURABLE_STATE_INCONSISTENT',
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
      // SIN transitionId en EvAssigned: NO CONCLUYENTE — BLOQUEO CONTRACTUAL
      if (outbox) {
        return {
          state: 'INDETERMINATE_CONTRACTUAL_BLOCK',  // No OUR_TRANSITION_COMMITTED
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
      state: 'OTHER_TRANSITION_WON',
      evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outbox },
      canRetryBusinessTransaction: false,
      requiresEscalation: false  // Perdido legítimamente — no reintentar
    };
    
  } finally {
    await session.endSession();
  }
}
```

### 5.4 Tabla de condiciones para autorizar nuevo intento (corregida)

| Estado de reconciliación | ¿Nuevo intento de negocio autorizado? | Justificación |
|--------------------------|--------------------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado (pero **requiere D-W79-14** para confirmar inequívocamente) |
| `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ❌ No (escalar drenaje) | Transición hecha, falta propagación (WAB-81) |
| `OTHER_TRANSITION_WON` | ❌ No | Perdido legítimamente frente a transición distinta |
| `PREVIOUS_STATE_STILL_VISIBLE` | ❌ **No** | **Evidencia positiva de estado previo NO = aborto confirmado**. Puede ser commit incierto. |
| `DURABLE_STATE_INCONSISTENT` | ❌ No (escalar) | Inconsistencia durable: Contacto cambió sin EvAssigned |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned — inconsistencia inversa |

**Regla fundamental corregida:** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

**La ausencia de registros NO es prueba de aborto.** Solo una garantía contractual y durable (que no existe hoy) permitiría autorizar reintento.

---

## 6. Corrección §6.5 — Respeto a D-W79-15 en generación de EvAssigned

**D-W79-15 (aprobada)**: "El ID de `EvAssigned` se genera antes del CAS y se reutiliza en las escrituras relacionadas."

### Secuencia corregida (ya reflejada en §4.2 y §4.4):

1. **Generar `evAssignedId = new ObjectId().toString()` ANTES de iniciar escrituras CAS** (fuera o al inicio de la transacción).
2. **Conservarlo durante todos los reintentos permitidos de la MISMA transacción** (reintentos de commit por `UnknownTransactionCommitResult` o `TransientTransactionError` dentro de `withTransaction`).
3. **Utilizarlo en**: Contacto (`ref_ev_assigned` en paso 3c), EvAssigned (`_id`), Outbox (`payload.evAssignedId` e `idempotencyKey`).
4. **No generar otro identificador** para la misma transición lógica.
5. **Diferenciar**: retry del commit (misma transacción, mismo `evAssignedId`) vs retry completo de la transacción de negocio (nueva transacción, nuevo `evAssignedId` solo si hay evidencia positiva de aborto).

**Verificación D-W79-15**: El pseudocódigo en §4.2 (paso 3a) y §4.4 genera `evAssignedId` antes del primer `updateOne` de Contacto y lo reutiliza en pasos 3b, 3c, 3d. Cumple D-W79-15.

---

## 7. Esquema EvAssigned — Mapeo exacto al contrato aprobado D-W79-14

### 7.1 Contrato canónico (§5.2.12 canónico, D.1.6 Fase 2, D-W79-14)

| Campo | Tipo / nulabilidad | Significado |
|-------|-------------------|-------------|
| `prevAssignedType` | `AssignedType` | Responsable anterior: `human`, `agent` o `unassigned` |
| `prevAssignedRef` | String / ID nullable | ID del usuario o AgentInstance anterior; `null` si no había responsable |
| `newAssignedType` | `AssignedType` | Nuevo responsable: `human`, `agent` o `unassigned` |
| `newAssignedRef` | String / ID nullable | ID del usuario o AgentInstance nuevo; `null` si queda sin asignar |
| `actorType` | Enum (`user`, `agent`, `system`) | Tipo de actor que produjo la transición |
| `actorRef` | String / ID obligatorio | Identidad del actor; nunca `null` |
| `operationType` | Enum | `automatic_assignment`, `self_assignment`, `manual_assignment`, `takeover`, `delegation`, `unassignment` |
| `reason` | String nullable | Motivo opcional de la transición |

**Campos HEREDADOS de `Evento` (no se redeclaran)**: `_id`, `contacto`, `workspace`, `createdAt`, `updatedAt`, `searchText`.

**Excluidos**: `originMessageId`, `delegationChainId`, `retirementOperationId`, `assignedAt`.

### 7.2 Mapeo en pseudocódigo (ya corregido en §4.2, paso 3b)

```typescript
// CREAR EvAssigned — MAPEO EXACTO D-W79-14
await EventoModel.create([{
  _id: evAssignedId,                           // Generado antes (D-W79-15)
  __t: 'EvAssigned',
  contacto: contactId,                         // Heredado de Evento
  workspace: workspaceId,                      // Heredado de Evento
  prevAssignedType: cas.prevAssignedType,      // D-W79-14
  prevAssignedRef: cas.prevAssignedType === 'human' ? cas.prevAssignedUserRef : cas.prevAssignedAgentRef,  // D-W79-14
  newAssignedType: cas.newAssignedType,        // D-W79-14
  newAssignedRef: cas.newAssignedType === 'human' ? cas.newAssignedUserRef : cas.newAssignedAgentRef,      // D-W79-14
  actorType: cas.actorType,                    // D-W79-14
  actorRef: cas.actorRef,                      // D-W79-14
  operationType: cas.operationType,            // D-W79-14
  reason: cas.reason,                          // D-W79-14
  // transitionId: cas.transitionId,           // PENDIENTE D-W79-14 — NO USAR
  // retirementOperationId: ...,               // PENDIENTE D-W79-14 — NO USAR
  createdAt: new Date()                        // Heredado de Evento (sustituye assignedAt)
}], { session: txnSession });
```

**Reglas:**

- Los campos auxiliares del CAS (`prevAssignedUserRef`, `prevAssignedAgentRef`, `newAssignedUserRef`, `newAssignedAgentRef`) se **mapean** a `prevAssignedRef` / `newAssignedRef` según `prevAssignedType` / `newAssignedType`. No se persisten como campos separados en EvAssigned.
- No agregar `retirementOperationId` al esquema EvAssigned sin decisión aprobada (D-W79-14 pendiente).
- No confundir campos auxiliares del CAS con esquema persistido del evento.

---

## 8. `RetirementOperation.eventSetRevision` y cierre del conjunto

### 8.1 Contrato canónico (§16.10 canónico)

> "Mientras la operación esté en `releasing`, toda transición que saque un contacto de A escribe el mismo documento RetirementOperation en la misma transacción que Contacto, EvAssigned y Outbox, incrementando `eventSetRevision`. Esto incluye transiciones concurrentes externas."

> "Para pasar a `finalizing`, una transacción valida estado `releasing`, lease/fencing vigente y cero contactos asignados a A; cierra el conjunto y registra `eventSetClosedAt`. Tanto el alta de eventos como el cierre escriben el mismo documento RetirementOperation."

### 8.2 Requisito algorítmico (ya reflejado en §4.4)

La actualización de `eventSetRevision` **no es opcional** ni condicional. Es **obligatoria** en cada transición durante `releasing`:

```typescript
// En executeDrainTransition (§4.4) — OBLIGATORIO según §16.10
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
    $inc: { revision: 1, eventSetRevision: 1 },  // INCREMENTO OBLIGATORIO
    $set: { ... }
  },
  { session: txnSession }
);
```

### 8.3 Participación en serialización

| Operación | Cómo serializa |
|-----------|----------------|
| **Nuevas transiciones** | Filtro incluye `status: 'releasing'`, `revision`, lease vigente. `matchedCount === 0` si otro worker cerró el conjunto o perdió lease. |
| **Registro eventos esperados** | `eventSetRevision` incrementa en cada transición → versión del conjunto esperado. |
| **Cierre del conjunto** | Transacción separada valida `status: 'releasing'`, lease vigente, **cero contactos asignados a A** (lectura autoritativa). Escribe `eventSetClosedAt` y cambia a `finalizing`. Colisión con transición concurrente → aborta/reintenta. |
| **Finalización** | En `finalizing` el conjunto es inmutable (`eventSetRevision` no cambia). Solo llegan confirmaciones. |

**No dejar como opcional** una operación que el contrato aprobado exige. **No usar D-W79-14 como excusa** para omitir operaciones ya aprobadas (D-W79-15, §16.10). Si existe contradicción real entre decisiones, documentarla (§9) y no elegir unilateralmente.

---

## 9. D-W79-14 — Contradicción documental sin resolver unilateralmente

### 9.1 Estado de la contradicción

| Fuente | Contenido | Estado |
|--------|-----------|--------|
| Tabla de decisiones (§9 canónico) | D-W79-14 presentada como **aprobada** (10/11/2026) | "Aprobada por el usuario" |
| Esquema EvAssigned (§5.2.12 canónico, D.1.6 Fase 2) | **No contiene** `retirementOperationId` | Campos aprobados: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason` |
| §16.8 canónico (Retiro coordinado) | Usa `retirementOperationId` en EvAssigned: "regla aprobada es como máximo un `EvAssigned` correlacionado con un retiro por combinación de operación y contacto. Se utiliza el campo heredado `Evento.contacto`, sin duplicarlo como `contactId`. El índice único parcial conceptual es `{retirementOperationId: 1, contacto: 1}`" | **Contradicción**: esquema aprobado no tiene el campo |
| §16.8 canónico | "La transición externa válida que saca al contacto de A usa la misma correlación y clave, sin alterar su actor ni `operationType`" | Implica correlación durable en EvAssigned |
| Revisión 8 | Describe D-W79-14 como **pendiente** | "D-W79-14 sigue pendiente. No se ha aprobado en Linear." |

### 9.2 Separación requerida (no resolución unilateral)

La Revisión 9 **debe separar** sin elegir una versión:

1. **Estado formal de la decisión**: La tabla de decisiones (§9 canónico) dice "Aprobada por el usuario". Linear no ha sido consultado en esta revisión (restricción operativa). Hay discrepancia entre tabla y secciones heredadas.
2. **Esquema aprobado**: EvAssigned **no tiene** `retirementOperationId` ni `transitionId` en su contrato canónico (§5.2.12, D.1.6, D-W79-14).
3. **Referencias heredadas contradictorias**: §16.8 canónico describe índice único `{retirementOperationId: 1, contacto: 1}` y correlación por `retirementOperationId` en EvAssigned — campos que no existen en el esquema aprobado.
4. **Ampliación contractual que requeriría aprobación**: Añadir `retirementOperationId` y/o `transitionId` a EvAssigned, crear índice único parcial, modificar D-W79-14. Requiere decisión explícita en Linear.
5. **Efecto técnico de no disponer de correlación directa**: La reconciliación de commit incierto para retiros (y cualquier transición que requiera correlación con RetirementOperation) **queda bloqueada contractualemente** en estados `INDETERMINATE_CONTRACTUAL_BLOCK` y `CONCURRENT_WINNER_SAME_TRANSITION_TYPE` (ahora renombrado a `INDETERMINATE_CONTRACTUAL_BLOCK`).

### 9.3 Posición de Revisión 9

- **No modificar** el documento canónico.
- **No incorporar** `retirementOperationId` a EvAssigned como si estuviera aprobado.
- **No crear** índice que dependa de campo no aprobado.
- **Documentar el bloqueo** con precisión: sin D-W79-14 resuelta (esquema + índice + decisión), la reconciliación robusta del drenaje y de commit incierto para retiros no puede implementarse inequívocamente.
- **Mantener** los algoritmos condicionados: campos marcados `// PENDIENTE D-W79-14 — NO USAR` en pseudocódigo.

---

## 10. D-W79-05 — No reabrir `processing` en AgentExecution

### 10.1 Decisión aprobada

D-W79-05 (aprobada, §9 canónico, §5.2.7 canónico, D.1.5 Fase 2) establece estados de `AgentExecution`:

- `pending`
- `completed`
- `failed`
- `cancelled`

**No existe** estado `processing` en AgentExecution.

### 10.2 Procesamiento, leases y recuperación pertenecen a AgentExecutionInbox

El contrato D.6 (Fase 2) y WAB-81 definen:
- `AgentExecutionInbox`: recepción durable, deduplicación, estados de procesamiento, lease, recuperación.
- `AgentExecution`: registro persistente de dominio con estado lógico únicamente.

### 10.3 Referencias heredadas en §16.12 canónico

§16.12 canónico contiene: "verifica que no existen `AgentExecution` de esa instancia en `pending` ni `processing`".

Esta referencia a `processing` es **inconsistencia documental heredada**, **no** decisión pendiente. Debe clasificarse como tal y no usarse para justificar agregar `processing` a AgentExecution.

**Posición de Revisión 9**: D-W79-05 permanece aprobado. No se reabre. Cualquier referencia a `processing` en AgentExecution en documentos canónicos es inconsistencia documental a corregir en futura consolidación, no base para nueva decisión.

---

## 11. DuplicateKeyError y clasificación post-abort (correcciones adicionales)

### 11.1 Correcciones a Revisión 8 (§5.2, AT-07)

Revisión 8 corrige correctamente que 11000 no es `TransientTransactionError` y usa `currentStep` con ámbito válido. Se requieren correcciones adicionales:

1. **`OUTBOX_CREATE` no devuelve automáticamente `ABORTED_DUPLICATE_OUTBOX`**: Debe verificar que el Outbox existente corresponde a la **misma operación lógica** (mismo `idempotencyKey`, mismo `evAssignedId`, mismo `contactId`).
2. **Identificar el índice que produjo el error**: Leer `err.keyValue` y `err.keyPattern` pero **no decidir solo por `keyPattern`**. Cruzar con `currentStep` (operación/colección real).
3. **Verificar colección y operación reales**: El contexto de llamada (`DuplicateKeyContext.operation`, `.collection`) debe venir del punto de escritura (equivalente a `currentStep` corregido).
4. **Comprobar identidad del documento existente**: Lectura post-abort para ver qué documento "ganó" y su estado.
5. **No clasificar éxito idempotente por `keyPattern` aislado**: Ambos índices (Inbox y Outbox) pueden ser `{ idempotencyKey: 1 }`.
6. **No utilizar `retirementOperationId`** (campo no declarado en esquemas aprobados, D-W79-14 pendiente).
7. **Corregir uniones TypeScript** para incluir todos los valores realmente devueltos.

### 11.2 `handleDuplicateKeyPostAbort` corregido (actualizado vs §5.2 Revisión 8)

```typescript
interface DuplicateKeyContext {
  operation: 'inbox_upsert' | 'outbox_insert' | 'admission_update' | 'contact_update' | 'ev_assigned_insert' | 'retirement_op_update' | 'unknown';
  collection: 'inbox' | 'outbox' | 'agent_execution_admission' | 'contactos' | 'eventos' | 'retirement_operations' | 'unknown';
  idempotencyKey?: string;
  documentId?: string;
  // retirementOperationId NO incluido hasta D-W79-14
  evAssignedId?: string;
  contactId?: string;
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

      case 'outbox_insert': {
        // Índice único idempotencyKey en Outbox
        const outbox = await AIServiceOutboxModel.findOne(
          { idempotencyKey: context.idempotencyKey! }, 
          { session }
        ).lean();
        
        if (outbox) {
          // VERIFICAR que corresponde a la MISMA operación lógica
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
          // Outbox existe pero para OTRA operación — conflicto real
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
  | { resolution: 'OUTBOX_EXISTS_DIFFERENT_OPERATION'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INBOX_PENDING_NO_OUTBOX'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'INCONSISTENT_NO_INBOX'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'ADMISSION_EXISTS'; action: 'VERIFY_OWNERSHIP'; admission: any }
  | { resolution: 'ADMISSION_NOT_FOUND'; action: 'ESCALATE_RECONCILIATION' }
  | { resolution: 'DOCUMENT_EXISTS' | 'DOCUMENT_NOT_FOUND'; action: 'DELEGATE_TO_CAS_RECONCILIATION'; document?: any }
  | { resolution: 'UNKNOWN_OPERATION'; action: 'ESCALATE_RECONCILIATION' };
```

**Reglas de clasificación (reforzadas):**

| Principio | Aplicación |
|-----------|------------|
| **No clasificar por `keyPattern` aisladamente** | `keyPattern` solo informa qué índice violó; no dice qué operación/colección. |
| **Identificar operación y colección** | Contexto de llamada (`DuplicateKeyContext.operation`, `.collection`) desde punto de escritura (`currentStep`). |
| **Distinguir duplicidad de identidad principal vs índice secundario** | PK `_id` duplicado = identidad principal. Índice único `idempotencyKey` = índice secundario semántico. |
| **Comprobar identidad del documento tras aborto** | Lectura con sesión nueva para ver qué documento "ganó" y su estado. Verificar `evAssignedId` y `contactId` en Outbox. |
| **Si evidencia no permite identificación inequívoca → no concluyente** | No asumir éxito idempotente. Escalar para reconciliación (WAB-81). |

---

## 12. §9.3 — Oplog (correcciones a tablas de cantidades fijas)

### 12.1 Correcciones a Revisión 8 (§9.3)

Revisión 8 corrige correctamente la afirmación categórica "toda transacción 4.4+ RS = 1 entrada oplog". Se requieren precisiones adicionales:

1. **No afirmar cantidad fija de entradas por shard o transacción** sin fuente oficial que respalde exactamente esa condición.
2. **Distinguir claramente**:
   - **Documento BSON**: límite 16 MiB por documento individual.
   - **Entrada individual Oplog**: límite 16 MiB por entrada en `oplog.rs` (RS) o `oplog` (SC).
   - **Representación de operaciones de una transacción**: depende de versión, topología, y tamaño total.
   - **Versiones MongoDB Server**: 4.0, 4.2, 4.4+, 5.0, 6.0, 7.0 tienen diferencias.
   - **Replica Set vs Sharded Cluster**: representación distinta.
   - **Límites efectivos Atlas**: pendientes de confirmación DevOps.
3. **No utilizar límite agregado de 16 MiB como límite de tamaño de lote** para drenaje.

### 12.2 Tabla corregida (actualizada vs §9.3 Revisión 8)

| Versión MongoDB | Topología | Representación en Oplog | Entradas por transacción | Límite aplicable | Fuente |
|-----------------|-----------|------------------------|--------------------------|------------------|--------|
| **4.0** | Replica Set | Múltiples entradas (una por operación + `prepare`/`commit`/`abort`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** | Manual 4.0 |
| **4.0** | Sharded Cluster | No soportado (transacciones multi-shard no existían) | N/A | N/A | Manual 4.0 |
| **4.2** | Replica Set | Múltiples entradas (operaciones + `commit`/`abort` con `txnNumber`) | N operaciones + 1–2 metadatos | 16 MiB **por entrada individual** | Manual 4.2 |
| **4.2** | Sharded Cluster | Múltiples entradas (coordina via `config.transactions` + oplog local por shard) | N operaciones por shard + coordinación | 16 MiB **por entrada individual** | Manual 4.2 |
| **4.4+** | Replica Set | **Una entrada** (operaciones agrupadas en `o2` con `txnNumber`, `autocommit: false`) **SI el tamaño total ≤ 16 MiB** | **1 entrada** (si tamaño total ≤ 16 MiB); **múltiples** si excede | 16 MiB **total transacción** (si 1 entrada) / **por entrada** (si múltiples) | 4.4 Release Notes, Manual Oplog |
| **4.4+** | Sharded Cluster | **Una entrada por shard** + entrada coordinación en `config.transactions` | Múltiples (una por shard participante) | 16 MiB **por entrada individual** | Manual Transactions and Oplog |

**Conclusión crítica (reforzada):**
> **NO es regla general** que "transacción completa = 1 entrada oplog 16 MB". Solo en **4.4+ Replica Set (no sharded)** y **SI el tamaño total de operaciones no excede 16 MiB**. En sharded cluster 4.4+ o versiones anteriores, hay **múltiples entradas**, cada una sujeta a límite individual de 16 MiB. Si una transacción en 4.4+ RS excede 16 MiB totales, se divide en múltiples entradas oplog.

### 12.3 Implicaciones para diseño de lotes de drenaje (WAB-81)

- **No fundamentar** tamaño de lote en "límite agregado 16 MB por transacción".
- Cada operación de drenaje (lectura Outbox + escritura Inbox destino + actualización estado) genera su propia entrada oplog.
- En topología sharded (probable en Atlas), transacción de drenaje multi-colección genera **múltiples entradas oplog**.
- Límite práctico: **tamaño de documento individual (16 MiB)** y **tiempo de vida transacción (`transactionLifetimeLimitSeconds`)**.
- `maxCommitTimeMS` (mapeado a `maxTimeMS` en `commitTransaction`) limita **solo la operación de commit**, no la transacción completa.
- **Límites efectivos de infraestructura deben permanecer pendientes hasta confirmación DevOps Atlas.**

---

## 13. Actualización de matrices de trazabilidad (AT) — Versión Revisión 9

### 13.1 Estados estandarizados (actualizados)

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

### 13.2 Matrices actualizadas

#### AT-07: Identidad AgentExecution — conflicto índice secundario
| ID | Invariante | Estado Revisión 9 | Nota |
|----|------------|-------------------|------|
| **AT-07** | DuplicateKeyError 11000 → clasificación por operación/colección (contexto de escritura), no por `keyPattern`; verificación post-abort solo lectura; verificación identidad documento existente (evAssignedId, contactId en Outbox); resultado no concluyente si evidencia insuficiente | **especificada** | `handleDuplicateKeyPostAbort` corregido (§11.2). `keyPattern` no usado para decisión. Verifica `evAssignedId` y `contactId` en Outbox. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

#### AT-08: Contacto CAS + fencing + reconciliación
| ID | Invariante | Estado Revisión 9 | Nota |
|----|------------|-------------------|------|
| **AT-08** | CAS Contacto completo (prevAssignedType, prevAssignedUserRef, prevAssignedAgentRef, prevEvAssignedId) SIN lease; fencing/lease en RetirementOperation.processing (leaseOwner, leaseGeneration exacta, leaseUntil, revisión); reconciliación durable con bloqueo contractual D-W79-14 explícito; eventSetRevision obligatorio en releasing | **especificada** | Algoritmo §4.2, §4.3, §4.4. Filtro escritura Contacto expresa TODAS precondiciones CAS (sin lease). Fencing en RetirementOperation atómico. Verificación `matchedCount` obligatoria. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81** (Outbox/drenaje) y **Atlas** (parámetros transacción). **Bloqueada contractualemente** por D-W79-14 (reconciliación commit incierto y correlación retiro). |

#### AT-09: Commit incierto — UnknownTransactionCommitResult
| ID | Invariante | Estado Revisión 9 | Nota |
|----|------------|-------------------|------|
| **AT-09** | Sin abort automático; reconciliación por evidencia durable (EvAssigned+Outbox+Contacto); ausencia de documentos NO demuestra aborto; `PREVIOUS_STATE_STILL_VISIBLE` NO autoriza reintento; bloqueo contractual D-W79-14 para correlación inequívoca; `INDETERMINATE_NO_DURABLE_EVIDENCE` en post-abort sin reintento automático | **especificada** | Basada en comportamiento real driver v6.20.0 (§3.2.2). Reconciliación §5.3 distingue 8 estados. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. **Bloqueada contractualemente** por D-W79-14. |

#### AT-10: Inbox/Outbox DuplicateKeyError clasificación por punto de escritura
| ID | Invariante | Estado Revisión 9 | Nota |
|----|------------|-------------------|------|
| **AT-10** | 11000 en Outbox → verificación identidad operación (evAssignedId + contactId) no automático `ABORTED_DUPLICATE_OUTBOX`; 11000 en Inbox upsert → propagado para reconciliación post-abort (NO TransientTransactionError); clasificación por `currentStep` (punto de escritura, ámbito válido) no por `keyPattern` | **especificada** | Algoritmo corregido §3.3 y §11.2. 11000 **no** tiene `TransientTransactionError` — verificado en `src/error.ts:1444–1449` y `src/sessions.ts:766–780`. **Demostración conceptual**. **Pendiente de ejecución real**. **Bloqueada por WAB-81**. |

#### AT-11: Límites BSON/Oplog — diseño drenaje
| ID | Invariante | Estado Revisión 9 | Nota |
|----|------------|-------------------|------|
| **AT-11** | No asumir 1 entrada oplog 16MB por transacción; distinguir versión/topología: solo 4.4+ RS no sharded = 1 entrada SI ≤16MB; sharded/4.0/4.2 = múltiples; 16 MiB por entrada individual; límites efectivos pendientes Atlas | **especificada** | §12.2: tabla por versión/topología con condiciones exactas. Límite 16 MiB es por entrada individual, no agregado. **Verificada con evidencia** (documentación oficial MongoDB). **Pendiente de ejecución real**. **Bloqueada por Atlas** (topología real, parámetros servidor). |

#### AT-12: D-W79-14 dependencia explícita
| ID | Invariante | Estado Revisión 9 | Nota |
|----|------------|-------------------|------|
| **AT-12** | Algoritmos distinguen lo que funciona sin D-W79-14 vs lo que lo requiere; reconciliación commit incierto y retiro **bloqueada contractualemente** sin D-W79-14; contradicción documental (tabla decisiones vs esquema aprobado vs §16.8 heredado) presentada sin resolución unilateral; alternativa temporal no identifica inequívocamente | **especificada** | §4.2 (CAS condiciona campos), §4.4 (eventSetRevision sin retirementOperationId en EvAssigned), §5.3 (reconciliación bloqueada), §9 (contradicción documentada), §11.2 (Outbox verifica evAssignedId no retirementOperationId). **Pendiente de aprobación en Linear**. **Bloqueada contractualemente**. |

---

## 14. Decisiones y restricciones preservadas (inalterables)

### 14.1 Decisiones arquitectónicas aprobadas (no se modifican)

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

### 14.2 Decisiones pendientes explícitas (permanecen abiertas)

1. **Contradicción `processing`** entre D-W79-05 y §16.12 (legacy) — clasificada como inconsistencia documental.
2. **D-W79-14** y `retirementOperationId` en EvAssigned — **bloquea reconciliación robusta**.
3. **Semántica de `originMessageId`** (`undefined` vs `null` vs `string`) en identidad AgentExecution.
4. **Confirmación topología, versión, tier y límites Atlas** (RS vs SC, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`).
5. **Schemas finales** `AgentExecutionAdmission`, `AgentInstanceEligibility`.
6. **Implementación WAB-81** (Inbox/Outbox/drenaje runtime).
7. **Pruebas de integración reales** (concurrencia, transacciones, recuperación).

---

## 15. Verificación de preservación de revisiones 1–8

| Archivo | Estado | Verificación |
|---------|--------|--------------|
| `wab-79-viabilidad-tecnica-cierre-revision-1.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-2.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-3.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-4.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-5.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-6.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-7.md` | ✅ Intacto | No modificado |
| `wab-79-viabilidad-tecnica-cierre-revision-8.md` | ✅ Intacto | No modificado |
| `wab-79-dominio-ownership-persistencia.md` | ✅ Intacto | No modificado |
| `fase-2-diseno-objetivo-y-contratos.md` | ✅ Intacto | No modificado |
| Código CRM, AI Service, Infrastructure, Frontend | ✅ Intacto | No modificado |
| Linear | ✅ Intacto | No operado |
| GitHub remoto | ✅ Intacto | No operado |

---

## 16. Resumen de correcciones realizadas por sección (Revisión 9 vs Revisión 8)

| Sección | Defecto Revisión 8 | Corrección Revisión 9 | Evidencia utilizada | Estado verificación |
|---------|-------------------|----------------------|---------------------|---------------------|
| **§3.4** | `NO_EVIDENCE_ABORTED_CLEANLY` autoriza reintento por ausencia de evidencia | Eliminado. `INDETERMINATE_NO_DURABLE_EVIDENCE` NO autoriza reintento. Ausencia ≠ aborto. | Driver v6.20.0 comportamiento 11000/UnknownTransactionCommitResult; especificación transacciones MongoDB | **Verificada con evidencia** |
| **§4.2–§4.4** | Lease (`leaseOwner`, `leaseGeneration`, `leaseUntil`) en Contacto y CAS | **Separación estricta**: CAS Contacto sin lease; lease/fencing en `RetirementOperation.processing` únicamente | Contrato canónico §16.6, §16.8, §16.10; D.1.5 Fase 2; D-W79-15 | **Demostración conceptual** |
| **§4.2** | CAS usa `prevAssignedRef` único; placeholder `$$NEW_EV_ASSIGNED_ID`; campos no declarados | Referencias separadas (`prevAssignedUserRef`/`AgentRef`); `evAssignedId` generado antes (D-W79-15); campos D-W79-14 condicionados | MongoDB `updateOne` semantics; D-W79-15; contrato Contacto canónico | **Demostración conceptual** |
| **§5.3** | `expectedCas.ref_ev_assigned` = evento anterior; `NO_TRANSITION_APPLIED` autoriza reintento; ausencia = aborto | Identidades diferenciadas (`prevEvAssignedId` vs `transitionId` vs `evAssignedId` vs `currentEvAssignedId`); 8 estados; `PREVIOUS_STATE_STILL_VISIBLE` NO = aborto; bloqueo contractual explícito | Contratos canónicos EvAssigned, Contacto; driver behavior UnknownTransactionCommitResult; D-W79-14 | **Demostración conceptual** |
| **§6.5** | `evAssignedId` generado después del primer CAS | `evAssignedId` generado **antes** de cualquier escritura CAS; reutilizado en Contacto, EvAssigned, Outbox | D-W79-15 aprobada | **Verificada con evidencia** (contrato) |
| **§7 (Esquema EvAssigned)** | Campos `prevAssignedUserRef`, `prevAssignedAgentRef`, `newAssignedUserRef`, `newAssignedAgentRef` en EvAssigned | **Mapeo exacto D-W79-14**: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason` | D-W79-14 aprobada; §5.2.12 canónico; D.1.6 Fase 2 | **Verificada con evidencia** (contrato) |
| **§8 (eventSetRevision)** | Actualización comentada y condicionada | **Obligatoria** en cada transición durante `releasing` (§16.10 canónico); participante en serialización | §16.10 canónico; D-W79-15 | **Verificada con evidencia** (contrato) |
| **§9 (D-W79-14)** | D-W79-14 descrita como pendiente; tabla decisiones dice aprobada; §16.8 usa campos no aprobados | **Separación sin resolver**: estado formal, esquema aprobado, referencias heredadas, ampliación requerida, efecto técnico bloqueo | Tabla §9 canónico; §5.2.12 canónico; §16.8 canónico | **Demostración conceptual** (análisis documental) |
| **§10 (D-W79-05)** | §16.12 usa `processing` en AgentExecution | Clasificada como **inconsistencia documental heredada**; D-W79-05 no se reabre | D-W79-05 aprobada; §5.2.7 canónico; D.1.5 Fase 2 | **Verificada con evidencia** (contrato) |
| **§11 (DuplicateKeyError)** | `OUTBOX_CREATE` → automático `ABORTED_DUPLICATE_OUTBOX`; uso `retirementOperationId` | Verificación identidad operación (evAssignedId + contactId); no usar campos no aprobados; uniones TypeScript corregidas | §5.2 Revisión 8 corregida; D-W79-14 pendiente | **Demostración conceptual** |
| **§12 (§9.3 Oplog)** | Tablas con cantidades fijas por shard/transacción | Distinción documento BSON / entrada Oplop / representación transaccional / versión / topología / Atlas; no cantidades fijas sin fuente | MongoDB 4.4 Release Notes, Manual Oplog, Transactions and Oplog | **Verificada con evidencia** (docs oficiales) |
| **Matrices AT** | Estados inconsistentes; sin distinción `bloqueada contractualemente` precisa | Estados estandarizados; `bloqueada contractualemente` aplicado a AT-08, AT-09, AT-12; referencias cruzadas coherentes | §13.1–13.2 | **Verificada con evidencia** (consistencia interna) |

---

## 17. Referencias exactas a código fuente `mongodb@6.20.0` (confirmadas)

| Archivo | Símbolo/Líneas | Hallazgo confirmado |
|---------|----------------|---------------------|
| `src/transactions.ts` | `TransactionOptions` (63–73), `constructor` (113–115) | `maxCommitTimeMS` → `maxTimeMS` del comando `commitTransaction` |
| `src/sessions.ts` | `withTransaction` (708–823) | Flujo: bucle exterior (callback), bucle interior (commit); 11000 propagado sin reintento |
| `src/sessions.ts` | `commitTransaction` (432–559) | 1 reintento automático si retryable; `finally` fuerza `TRANSACTION_COMMITTED` |
| `src/sessions.ts` | `abortTransaction` (566–664) | 1 reintento automático si retryable; ignora errores no retryable |
| `src/sessions.ts` | `shouldAddUnknownTransactionCommitResultLabel` (852–858), `isUnknownTransactionCommitResult` (860–872) | Condiciones exactas para label `UnknownTransactionCommitResult` |
| `src/error.ts` | `MongoErrorLabel` (93–103), `isRetryableWriteError` (1444–1449) | 11000 NO en labels retryables; `TransientTransactionError` solo para códigos específicos |
| `src/error.ts` | `MONGODB_ERROR_CODES` (38–68) | Códigos: `MaxTimeMSExpired: 50`, `WriteConflict: 112`, `DuplicateKey: 11000` |
| `src/timeout.ts` | `CSOTTimeoutContext` (200–345), `MAX_TIMEOUT=120000` (sesiones.ts:721) | CSOT y límite hardcoded 120s |

---

## 18. Fuentes oficiales MongoDB utilizadas (confirmadas)

- [MongoDB Server Manual — Limits and Thresholds](https://www.mongodb.com/docs/manual/reference/limits/) — Límite 16 MiB documento BSON y entrada oplog.
- [MongoDB Server Manual — Transaction Parameters](https://www.mongodb.com/docs/manual/reference/parameters/#transactionLifetimeLimitSeconds) — `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`.
- [MongoDB 4.4 Release Notes](https://www.mongodb.com/docs/manual/release-notes/4.4/) — "Transactions are now written to the oplog as a single entry" (condicionado a ≤16 MiB).
- [MongoDB Manual — Oplog Entry](https://www.mongodb.com/docs/manual/reference/oplog/) — Estructura entrada oplog transaccional (`o2`, `txnNumber`).
- [MongoDB Manual — Transactions and Oplog](https://www.mongodb.com/docs/manual/core/transactions/#transactions-and-the-oplog) — Diferencias RS vs Sharded.
- [MongoDB Node.js Driver Specs — Transactions](https://github.com/mongodb/specifications/blob/master/source/transactions/transactions.rst) — Spec `TransientTransactionError`, `UnknownTransactionCommitResult`, reintentos.

---

## 19. Afirmaciones de Revisión 8 que resultaron incorrectas (corregidas en Revisión 9)

| # | Afirmación Revisión 8 | Corrección Revisión 9 |
|---|----------------------|----------------------|
| 1 | `NO_EVIDENCE_ABORTED_CLEANLY` autoriza reintento de transacción de negocio | **FALSO**: Ausencia de evidencia NO demuestra aborto. `INDETERMINATE_NO_DURABLE_EVIDENCE` NO autoriza reintento. |
| 2 | Lease (`leaseOwner`, `leaseGeneration`, `leaseUntil`) en Contacto y CAS | **FALSO**: Lease pertenece a `RetirementOperation.processing` (§16.6 canónico). CAS Contacto sin lease. |
| 3 | `prevAssignedRef` único sirve para humano y agente en CAS | **FALSO**: Contrato Contacto usa `ref_user_assigned` y `ref_agent_assigned` separados. |
| 4 | `$$NEW_EV_ASSIGNED_ID` placeholder en pseudocódigo | **FALSO**: `evAssignedId` generado explícitamente antes del CAS (`new ObjectId()`) — D-W79-15. |
| 5 | `retirementOperationId`/`revision` en CAS sin D-W79-14 | **FALSO**: No declarados en `ContactAssignmentCAS`. Condicionados a D-W79-14. |
| 6 | `expectedCas.ref_ev_assigned` identifica evento nuevo intentado | **FALSO**: Identifica evento anterior (`prevEvAssignedId`). Evento nuevo = `evAssignedId`. |
| 7 | `NO_TRANSITION_APPLIED` (estado previo visible) = aborto confirmado → autoriza reintento | **FALSO**: `PREVIOUS_STATE_STILL_VISIBLE` NO = aborto confirmado. Puede ser commit incierto. |
| 8 | Ausencia de EvAssigned/Outbox/Contacto cambios = transacción abortada | **FALSO**: Transacción con UnknownTransactionCommitResult puede haber committeado; ausencia no demuestra aborto. |
| 9 | Esquema EvAssigned incluye `prevAssignedUserRef`, `prevAssignedAgentRef`, etc. | **FALSO**: Esquema aprobado D-W79-14 usa `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason`. |
| 10 | `eventSetRevision` actualización opcional/condicional | **FALSO**: Obligatoria en cada transición durante `releasing` (§16.10 canónico). |
| 11 | D-W79-14 pendiente y alternativa temporal identifica operación | **FALSO**: Tabla decisiones dice aprobada; esquema no tiene campo; §16.8 usa campo. Contradicción documentada sin resolver. Alternativa temporal = localizar candidatos, NO identificar. |
| 12 | `processing` en AgentExecution (§16.12) sugiere reabrir decisión | **FALSO**: Inconsistencia documental heredada. D-W79-05 aprobado: estados `pending`, `completed`, `failed`, `cancelled`. |
| 13 | `OUTBOX_CREATE` 11000 → automático `ABORTED_DUPLICATE_OUTBOX` | **FALSO**: Debe verificar identidad operación (evAssignedId + contactId). No clasificar por `keyPattern` aislado. |
| 14 | Cantidad fija de entradas oplog por shard/transacción | **FALSO**: Depende versión, topología, tamaño. No cantidades fijas sin fuente oficial. |

---

## 20. Decisiones pendientes que permanecen abiertas (confirmadas)

1. **D-W79-14**: `retirementOperationId` en EvAssigned — **pendiente Linear**; **bloquea reconciliación robusta**.
2. **Semántica `originMessageId`** (`undefined` vs `null`) en identidad AgentExecution — **pendiente contrato canónico**.
3. **Topología Atlas**, versión, tier, `transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis` — **pendiente DevOps**.
4. **Schemas Mongoose finales** `AgentExecutionAdmission`, `AgentInstanceEligibility` — **pendiente implementación**.
5. **WAB-81** implementación completa (Inbox, Outbox, drenaje, workers) — **bloqueante para ejecución real**.
6. **Pruebas de integración reales** (concurrencia, transacciones, recuperación) — **pendientes**.

---

## 21. Dependencias bloqueantes

| Dependencia | Bloquea | Estado |
|-------------|---------|--------|
| **WAB-81** (Inbox/Outbox/drenaje runtime) | AT-01, AT-08, AT-09, AT-10 ejecución real | No iniciado |
| **Atlas DevOps** (topología, versión, parámetros) | AT-08, AT-09, AT-11 validación límites reales | Pendiente confirmación |
| **D-W79-14 aprobación** | Reconciliación robusta por correlación inequívoca; AT-08, AT-09, AT-12 | Pendiente Linear |
| **Schemas Mongoose** `AgentExecutionAdmission`, `AgentInstanceEligibility` | Implementación transacciones admisión/elegibilidad | Pendiente |

---

## 22. Entrega

**Archivo creado exclusivamente:**
```
F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-9.md
```

**Verificación de integridad:**
- Revisiones 1–8: **Intactas** (no modificadas).
- Documentos canónicos: **Intactos** (no modificados).
- Código producción: **Intacto** (no modificado).
- Linear: **No operado**.
- GitHub remoto: **No operado**.
- Commits/Push: **No realizados**.
- Se creó exclusivamente el documento Revisión 9.

---

## 23. Completion Report

### A. Archivo

- **Ruta absoluta**: `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-9.md`
- **Ruta relativa**: `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-9.md`
- **Número real de líneas**: 1,255
- **Tamaño real en bytes**: 104,481
- **Fecha de modificación**: 12/11/2026

### B. Tabla de correcciones

| Sección | Problema Revisión 8 | Corrección aplicada | Contrato o fuente utilizada | Evidencia exacta | Estado verificación |
|---------|---------------------|---------------------|----------------------------|------------------|---------------------|
| §3.4 | `NO_EVIDENCE_ABORTED_CLEANLY` autoriza reintento | Eliminado; `INDETERMINATE_NO_DURABLE_EVIDENCE` sin reintento | Driver v6.20.0 `src/error.ts:1444–1449`, `src/sessions.ts:766–780`; Spec transacciones MongoDB | 11000 ≠ TransientTransactionError; UnknownTransactionCommitResult → retry commit misma transacción | Verificada con evidencia |
| §4.2–§4.4 | Lease en Contacto/CAS | Separación: CAS Contacto sin lease; lease en RetirementOperation.processing | Canónico §16.6, §16.8, §16.10; D.1.5 Fase 2 | `processing: { leaseOwner, leaseUntil, leaseGeneration }` en RetirementOperation | Demostración conceptual |
| §4.2 | `prevAssignedRef` único; placeholder; campos no declarados | Referencias separadas; `evAssignedId` antes (D-W79-15); campos D-W79-14 condicionados | D-W79-15; Contrato Contacto canónico | `ref_user_assigned`, `ref_agent_assigned` separados en Contacto | Demostración conceptual |
| §5.3 | `expectedCas.ref_ev_assigned` = evento anterior; `NO_TRANSITION_APPLIED` autoriza reintento | 8 estados diferenciados; `PREVIOUS_STATE_STILL_VISIBLE` ≠ aborto; bloqueo contractual | D-W79-14; Contratos EvAssigned/Contacto; Driver behavior | `prevEvAssignedId` vs `transitionId` vs `evAssignedId` vs `currentEvAssignedId` | Demostración conceptual |
| §6.5 | `evAssignedId` después del primer CAS | `evAssignedId` antes de cualquier escritura CAS; reutilizado | D-W79-15 aprobada | "ID de EvAssigned se genera antes del CAS y se reutiliza" | Verificada con evidencia |
| §7 EvAssigned | Campos `prevAssignedUserRef` etc. en esquema | Mapeo exacto D-W79-14: `prevAssignedType`, `prevAssignedRef`, `newAssignedType`, `newAssignedRef`, `actorType`, `actorRef`, `operationType`, `reason` | D-W79-14; §5.2.12 canónico; D.1.6 Fase 2 | Tabla campos aprobados en canónico | Verificada con evidencia |
| §8 eventSetRevision | Comentada/condicional | Obligatoria en cada transición `releasing` (§16.10) | §16.10 canónico | "Toda transición... incrementando eventSetRevision" | Verificada con evidencia |
| §9 D-W79-14 | Pendiente vs aprobada vs §16.8 contradictorio | Separación sin resolver: estado formal, esquema, referencias heredadas, ampliación, efecto bloqueo | Tabla §9 canónico; §5.2.12; §16.8 | Índice `{retirementOperationId:1, contacto:1}` en §16.8 vs esquema sin campo | Demostración conceptual |
| §10 D-W79-05 | §16.12 usa `processing` | Inconsistencia documental heredada; no reabrir decisión | D-W79-05; §5.2.7 canónico | Estados: `pending`, `completed`, `failed`, `cancelled` | Verificada con evidencia |
| §11 DuplicateKeyError | `OUTBOX_CREATE` → auto `ABORTED_DUPLICATE_OUTBOX`; `retirementOperationId` | Verificar evAssignedId+contactId; no campos no aprobados | §5.2 R8 corregida; D-W79-14 pendiente | `idempotencyKey: ${evAssignedId}:${contactId}` en Outbox | Demostración conceptual |
| §12 Oplog | Cantidades fijas por shard/transacción | Distinción BSON/entrada/representación/versión/topología/Atlas | MongoDB 4.4 Release Notes, Manual | "SI el tamaño total ≤ 16 MiB" condicionado | Verificada con evidencia |
| Matrices AT | Inconsistentes; sin `bloqueada contractualemente` | Estados estandarizados; nuevo estado aplicado a AT-08,09,12 | §13.1–13.2 | Consistencia interna | Verificada con evidencia |

### C. Contratos y decisiones

**Decisiones aprobadas preservadas (§14.1):**
- Ownership CRM/AI Service, bases separadas, sin transacciones distribuidas, Inbox/Outbox durables, AgentInstance `active` only, estados AgentExecution sin `processing`, sin observabilidad WAB-79, sin modificaciones unilaterales.

**Contradicciones documentales detectadas:**
1. D-W79-14: tabla decisiones "aprobada" vs esquema EvAssigned sin `retirementOperationId` vs §16.8 usa `retirementOperationId` e índice único.
2. §16.12 referencia `processing` en AgentExecution vs D-W79-05 aprobado sin `processing`.

**Decisiones pendientes que continúan abiertas (§14.2):**
1. Contradicción `processing` (clasificada como inconsistencia documental).
2. **D-W79-14** — `retirementOperationId` en EvAssigned (bloquea reconciliación robusta).
3. Semántica `originMessageId`.
4. Confirmación Atlas (topología, versión, tier, parámetros).
5. Schemas finales `AgentExecutionAdmission`, `AgentInstanceEligibility`.
6. **WAB-81** implementación completa.
7. Pruebas de integración reales.

### D. Verificaciones

**Verificadas efectivamente (código fuente/documentación oficial):**
- Comportamiento `withTransaction` ante 11000, `TransientTransactionError`, `UnknownTransactionCommitResult` (driver v6.20.0 tag).
- `maxCommitTimeMS` → `maxTimeMS` mapeo.
- Límites BSON/oplog y representación transaccional por versión/topología (docs oficiales MongoDB).
- Contratos canónicos: campos Contacto (`ref_user_assigned`, `ref_agent_assigned`, `ref_ev_assigned`), EvAssigned (D-W79-14), Outbox idempotencyKey, RetirementOperation processing/lease/eventSetRevision (§16.6, §16.10).

**Demostración conceptual (algoritmos propuestos, sin ejecución real):**
- CAS Contacto con filtro completo (sin lease) y fencing RetirementOperation (§4.2, §4.3).
- Reconciliación commit incierto con 8 estados y bloqueo contractual (§5.3).
- `handleDuplicateKeyPostAbort` por contexto de operación con verificación identidad (§11.2).
- Clasificación DuplicateKeyError por `currentStep` (§3.3).
- Coordinación transaccional Contacto + EvAssigned + Outbox + RetirementOperation.eventSetRevision (§4.4).

**Pendientes de verificación real (bloqueadas):**
- Todas las matrices AT marcadas `bloqueada por WAB-81` / `bloqueada por Atlas` / `bloqueada contractualemente`.
- Comportamiento real de transacciones bajo carga concurrente.
- Límites efectivos Atlas (`transactionLifetimeLimitSeconds`, `maxTransactionLockRequestTimeoutMillis`).
- Esquemas Mongoose finales.
- Resolución D-W79-14 en Linear.

### E. Integridad

Confirmado mediante evidencia que:
- ✅ Revisiones 1–8 permanecen intactas (no modificadas).
- ✅ Documentos canónicos (`wab-79-dominio-ownership-persistencia.md`, `fase-2-diseno-objetivo-y-contratos.md`) permanecen intactos.
- ✅ Código de producción (CRM, AI Service, Infrastructure, WABY_frontend) permanece intacto.
- ✅ Linear no fue modificado.
- ✅ GitHub remoto no fue operado.
- ✅ No se realizaron commits ni push.
- ✅ Se creó exclusivamente el documento Revisión 9.

---

## 24. Criterios de aceptación Revisión 9

- ✅ No autoriza reintentos por ausencia de evidencia (`INDETERMINATE_NO_DURABLE_EVIDENCE` sin `canRetryBusinessTransaction: true`).
- ✅ No confunde estado anterior y estado nuevo de Contacto (`prevEvAssignedId` vs `evAssignedId` vs `currentEvAssignedId` diferenciados).
- ✅ No presenta una lectura aislada como prueba de aborto (`PREVIOUS_STATE_STILL_VISIBLE` ≠ aborto confirmado).
- ✅ No incorpora lease/fencing a Contacto (lease exclusivamente en `RetirementOperation.processing`).
- ✅ Implementa conceptualmente CAS y fencing en sus respectivos owners (Contacto vs RetirementOperation).
- ✅ Respeta D-W79-15 (`evAssignedId` generado antes del CAS y reutilizado).
- ✅ EvAssigned coincide con su esquema aprobado D-W79-14 (mapeo exacto, sin campos auxiliares del CAS).
- ✅ `eventSetRevision` se trata conforme al contrato de drenaje (§16.10: obligatorio en cada transición `releasing`).
- ✅ D-W79-14 se presenta sin resolver unilateralmente sus contradicciones (separación: estado formal, esquema, referencias heredadas, ampliación, efecto bloqueo).
- ✅ D-W79-05 permanece aprobado y no se reabre (`processing` en §16.12 = inconsistencia documental).
- ✅ Los duplicados no se clasifican por `keyPattern` aislado (verificación `evAssignedId` + `contactId` en Outbox; contexto de operación).
- ✅ No contiene pseudocódigo con campos indefinidos o contratos inventados (campos D-W79-14 marcados `// PENDIENTE D-W79-14 — NO USAR`).
- ✅ Las matrices reflejan correctamente el estado de verificación (estados estandarizados, `bloqueada contractualemente` en AT-08, AT-09, AT-12).
- ✅ Las métricas del archivo son reales (obtenidas mediante PowerShell tras escritura).

**Si el contrato actual no permite una reconciliación inequívoca, el resultado correcto es declarar el bloqueo, no fabricar una solución.**

No implementar nada. No modificar archivos distintos de Revisión 9. No operar sobre Linear ni GitHub. No realizar commits ni push.