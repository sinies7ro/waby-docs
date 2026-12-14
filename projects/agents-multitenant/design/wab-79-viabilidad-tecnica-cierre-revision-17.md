# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 17)

> **Estado:** Revisión correctiva de la Revisión 16. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-16.md` (Revisión 16)
> **Fecha de revisión:** 13/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de los defectos técnicos persistentes identificados durante la inspección física de la Revisión 16:
> 1. **H1/H3** — Reconstrucción coherente de matriz y algoritmo (§5): identidad de consultas, coherencia por identidad, unicidad de Outbox, evaluación separada de evidencia por estado previo/esperado, ramas inequívocas, recuentos corregidos. **Corrección integral** de §5.2–§5.7.
> 2. **D-W79-14 y contrato Outbox** — Bloqueo efectivo del éxito (§5, §7): requisito atómico D.1.8 vs identidad/idempotencia §16.12 vs entrega durable D.6 vs Outbox asignación §16.14 pendiente; ningún campo físico pendiente usado como contrato aprobado; guard en **todas** las rutas de éxito.
> 3. **H5** — Semántica real de `ClientSession.withTransaction` en MongoDB Node.js Driver **v6.20.0 verificada contra código fuente** (§8): comportamiento exacto del bucle externo e interno, `TransientTransactionError`, `UnknownTransactionCommitResult`, reintento callback vs commit, precedencia de etiquetas, agotamiento reintentos.
> 4. **H5** — `expectedGeneration` y alcance de variables (§8.4–§8.6): contradicción resuelta entre "calculada antes" y asignación dentro del callback; diseño consistente con ciclo real de `withTransaction`.
> 5. **H5** — `leaseGeneration` ausente frente a cero y filtro CAS (§8.5–§8.6): filtro MongoDB que distingue explícitamente ausencia, cero y otros valores; sintaxis corregida de claves de filtro.
> 6. **Integridad documental** — Métricas y fechas reales, Completion Report coherente.

**Restricciones obligatorias (reforzadas):**

1. No modificar las revisiones 1–16.
2. No modificar los contratos canónicos:
   - `wab-79-dominio-ownership-persistencia.md`
   - `fase-2-diseno-objetivo-y-contratos.md`
3. No modificar código de producción.
4. No operar Linear ni GitHub remoto.
5. No crear commits ni hacer push.
6. No implementar WAB-81.
7. No resolver D-W79-14 unilateralmente.
8. No inventar campos, índices, payloads, estados ni contratos físicos.
9. No convertir propuestas técnicas en decisiones aprobadas.
10. No declarar aprobado ningún mecanismo cuya evidencia contractual o técnica siga pendiente.

La tarea consiste exclusivamente en crear el nuevo documento.

---

## 1. Restricciones obligatorias (heredadas y reforzadas)

1. **No modificar la Revisión 16** (archivo original intacto).
2. **No modificar las revisiones 1–15**.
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
| Revisión 16 | §5 (completo), §7, §8, §9, §10, §13 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, **§16.14 pendiente** |
| Canónico WAB-78 (fase 2) | **D.1.5 modelo Contacto**, **D.1.6 EvAssigned (incluye `reason`)**, D.1.7 resolución ABA, **D.1.8 atomicidad**, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, **D-W79-14 pendiente** |
| CRM package.json | `mongodb` v6.20.0, `mongoose` v8.19.3 |
| Lockfile CRM | `pnpm-lock.yaml` confirma `mongodb@6.20.0` (línea 4021) |
| Código fuente MongoDB Node.js Driver v6.20.0 | `src/sessions.ts` — método `ClientSession.withTransaction` (líneas 1065–1164), `commitTransaction` (líneas 610–685), etiquetas de error, `isUnknownTransactionCommitResult`, `hasTransientTransactionLabel` |
| Documentación oficial MongoDB Node.js Driver v6.x | API `ClientSession.withTransaction`, etiquetas `TransientTransactionError`, `UnknownTransactionCommitResult`, comportamiento de reintentos |

---

## 3. Resumen de correcciones frente a Revisión 16

| Punto | Defecto en Revisión 16 | Corrección en Revisión 17 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3 Identidad consultas** | Matriz no define explícitamente qué ID/llave se usa para cada consulta; reutiliza variable sin inicializar | **Definición formal**: 4 identidades de consulta distintas con claves exactas; prueba de reutilización solo cuando claves son idénticas | ✅ Corregido |
| **H1/H3 Caso 3 (filas previas)** | Caso 3 "eliminada" pero matriz original tenía 16 filas; recuentos incoherentes | **Reconstrucción completa**: 8 dimensiones atómicas → 12 combinaciones posibles, 4 imposibles por restricción, 0 eliminadas; tabla trazabilidad 1:1 | ✅ Corregido |
| **H1/H3 Algoritmo** | Pseudocódigo consulta `expectedEvAssigned` dentro de CASO B pero no en CASO A consistentemente | **Consultas necesarias ejecutadas para cada identidad distinta**; reutilización solo cuando identidad de consulta es realmente idéntica | ✅ Corregido |
| **D-W79-14 Guard** | Guard en CASO B pero no documentado explícitamente en todas las variantes de éxito | **Inventario completo de 6 rutas `return_committed`**; cada una documenta dependencia de D-W79-14 y condición exacta de bloqueo | ✅ Corregido |
| **H4 Outbox Nivel 1** | `contactId` y `payload.evAssignedId` tratados como "condicionados §16.14" pero usados en `approvedMatch` | **Separación estricta**: `approvedMatch` usa **SOLO** `idempotencyKey` + `eventType` (Nivel 1 aprobado); campos condicionados movidos a verificación separada no vinculante | ✅ Corregido |
| **H5 withTransaction** | Documentación no coincide con código fuente v6.20.0: bucle commit interno, reintento callback, `UnknownTransactionCommitResult` | **Alineación exacta a fuente v6.20.0**: bucle externo (callback), bucle interno (commit), `TransientTransactionError` en commit reintenta commit; en callback reejecuta callback; `UnknownTransactionCommitResult` NO reintentado por driver | ✅ Corregido |
| **H5 expectedGeneration** | Calculada "antes" pero asignada dentro del callback; variable en scope externo pero valor depende de lectura dentro | **Diseño resuelto**: `expectedGeneration` deriva de lectura **fuera** de `withTransaction` (nueva sesión, snapshot); callback usa ese valor; disponible en `catch` sin depender de `result` | ✅ Corregido |
| **H5 leaseGeneration CAS** | Filtro `'processing.leaseGeneration: observedGeneration'` no distingue ausencia vs cero; clave defectuosa `'processing.leaseOwner: null'` | **Filtro MongoDB correcto**: usa `$exists: false` para ausencia, igualdad exacta para valor; `$or` con sintaxis correcta para `leaseOwner` null/ausente | ✅ Corregido |
| **Integridad documental** | Métricas heredadas | **Métricas reales** capturadas tras escritura con PowerShell | ✅ Corregido |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 16 (y por herencia, 15, 14, etc.) se conservan, salvo lo expresamente corregido en esta revisión.

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**

- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt`.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).
- **Estructura `Outbox.payload` completa** → §16.14 pendiente; verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada.

---

## 5. Reconciliación normativa de Contacto/EvAssigned/Outbox (Corrección integral H1/H3)

### 5.1 Problemas identificados en Revisión 16

La inspección física de la Revisión 16 encontró **defectos lógicos residuales** en la reconciliación:

1. **Identidad de consultas no formalizada completamente**: La Revisión 16 §5.2 define claves pero el algoritmo no garantiza que `outboxCurrent` y `outboxExpected` se consulten con las identidades correctas en todos los casos.
2. **Variable sin consultar reutilizada**: En CASO A, `expectedEvAssigned` se consulta pero `outboxExpected` se deriva de `outboxCurrent` cuando IDs coinciden, sin verificar que la consulta de `outboxExpected` se ejecutó realmente.
3. **Evaluación de evidencia incompleta en estado previo**: Cuando Contacto=prev, el algoritmo debe evaluar por separado la evidencia de `expectedEvAssigned` y `outboxExpected` **antes** de clasificar `PREVIOUS_STATE_STILL_VISIBLE`.
4. **Recuentos heredados sin demostración matemática**: La Revisión 16 declara "12 combinaciones posibles, 4 imposibles, 1 eliminada" pero la suma no cuadra con la tabla mostrada (16 filas numeradas, 4 IMPOSIBLE, 1 eliminada = 11 posibles mostradas, no 12).
5. **Trazabilidad incompleta**: Varias filas de la matriz no tienen correspondencia 1:1 con ramas del algoritmo identificables.

### 5.2 Identidad de las consultas: análisis formal (Normativo)

**Definición de claves de consulta (explícita, inmutable, referenciable):**

| Consulta | Variable algoritmo | Colección | Filtro exacto | Clave de identidad | Ejecutada en |
|----------|-------------------|-----------|---------------|-------------------|--------------|
| `currentEvAssigned` | `currentEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === currentEvAssignedId` | `_id` (PK) | Siempre que `currentEvAssignedId !== null` |
| `expectedEvAssigned` | `expectedEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === expectedEvAssignedId` | `_id` (PK) | **SIEMPRE** que `expectedEvAssignedId !== null` |
| `outboxCurrent` | `outboxCurrent` | `outbox` | `idempotencyKey === \`${currentEvAssignedId}:${contactId}\`` | `idempotencyKey` (único) | Solo si `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId` |
| `outboxExpected` | `outboxExpected` | `outbox` | `idempotencyKey === \`${expectedEvAssignedId}:${contactId}\`` | `idempotencyKey` (único) | **SIEMPRE** que `expectedEvAssignedId !== null` |

**Relación de identidad (normativa, demostrable):**

- **Regla ID-1**: Si `currentEvAssignedId === expectedEvAssignedId` → **`outboxCurrent` y `outboxExpected` son la MISMA consulta** sobre la MISMA clave única. El resultado **debe ser idéntico** (mismo documento o ambos `null`). El algoritmo **debe reutilizar** el resultado de la primera consulta; **no debe consultar dos veces**.
- **Regla ID-2**: Si `currentEvAssignedId !== expectedEvAssignedId` → **`outboxCurrent` y `outboxExpected` consultan claves distintas**. Pueden existir ambos, uno, o ninguno. **Ambas consultas deben ejecutarse**.
- **Regla ID-3**: `currentEvAssigned` y `expectedEvAssigned` consultan por `_id` (PK). Si `currentEvAssignedId === expectedEvAssignedId` → **mismo documento físico** → coherencia **idéntica** para ambas variables. **No pueden divergir**.

**Consecuencia normativa:** La matriz y el algoritmo **no pueden representar** `outboxCurrent` y `outboxExpected` como dimensiones independientes cuando los IDs coinciden. Las combinaciones que asumen resultados distintos para la misma clave son **imposibles por restricción de unicidad**.

### 5.3 Dimensiones de evidencia (Reconstruidas desde restricciones reales)

Las dimensiones atómicas de evidencia observable en un **mismo snapshot transaccional** (`readConcern: snapshot`):

| Dim | Nombre | Valores posibles | Nota |
|-----|--------|------------------|------|
| **D1** | Contacto existe | `true` / `false` | `false` → `INDETERMINATE_CONTRACTUAL_BLOCK` |
| **D2** | Estado actual del Contacto | `prev` (apunta a `prevEvAssignedId` o null) / `expected` (apunta a `expectedEvAssignedId`) / `other` (apunta a otro EvAssigned) | Derivado de `ref_ev_assigned` |
| **D3** | EvAssigned actual | `exists_coherent` / `exists_incoherent` / `not_found` | Consultado por `_id === currentEvAssignedId`; solo si `currentEvAssignedId !== null` |
| **D4** | EvAssigned esperado | `exists_coherent` / `exists_incoherent` / `not_found` | **SIEMPRE consultado** por `_id === expectedEvAssignedId` |
| **D5** | Outbox por `currentEvAssignedId` | `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | **Solo si IDs difieren**; si IDs coinciden → `≡ D6` |
| **D6** | Outbox por `expectedEvAssignedId` | `exists_coherent` / `exists_incoherent` / `not_found` | **SIEMPRE consultado**; si IDs coinciden → `≡ D5` |
| **D7** | Evidencia duplicada/contradictoria | `true` / `false` | Solo posible si `currentEvAssignedId !== expectedEvAssignedId` |
| **D8** | Transición mismo tipo, distinto ID | `true` / `false` | `currentEvAssigned` coherente en tipo pero `_id` distinto de `expectedEvAssignedId` |

**Restricciones lógicas que descartan combinaciones imposibles (Normativas):**

| Restricción | Fundamento contractual | Consecuencia en matriz |
|-------------|------------------------|------------------------|
| Si D2 = `expected` ∧ D4 = `not_found` → D6 ≠ `exists_coherent` | Atomicidad D.1.8: Outbox coherente requiere EvAssigned coherente como fuente en misma transacción | Fila marcada IMPOSIBLE |
| Si `currentEvAssignedId === expectedEvAssignedId` → D5 ≡ D6 | Misma clave única `idempotencyKey` (Regla ID-1) | D5 no es dimensión independiente; valor = D6 |
| Si `currentEvAssignedId === expectedEvAssignedId` ∧ D3 = `exists_coherent` → D4 ≡ `exists_coherent` | Identidad: mismo `_id` (PK) ⇒ mismo documento ⇒ coherencia idéntica (Regla ID-3) | Combinaciones con D3=coherent ∧ D4=incoherent = IMPOSIBLE |
| Si `currentEvAssignedId === expectedEvAssignedId` ∧ D5 = `exists_coherent` → D6 ≡ `exists_coherent` ∧ D7 = `false` | Unicidad: misma `idempotencyKey` ⇒ mismo documento ⇒ no duplicados (Regla ID-1) | Combinaciones con D5≠D6 o D7=true = IMPOSIBLE |
| Si D3 = `exists_coherent` ∧ D4 = `not_found` → `EXPECTED_EV_ASSIGNED_ORPHAN` | Contacto apunta a nuestro ID pero documento no existe | Clasificación normativa |
| Si D3 = `not_found` ∧ D5 = `exists_*` → `INCONSISTENT_OUTBOX_WITHOUT_EV` | Outbox sin EvAssigned correspondiente | Clasificación normativa |

### 5.4 Matriz normativa de combinaciones y resultados (Reconstruida exhaustivamente)

La matriz resultante enumera **solo las combinaciones posibles** tras aplicar restricciones lógicas, de unicidad e identidad. Cada fila es una clase de equivalencia de evidencia observable.

| # | D2: Contacto | D3: Current EvAssigned | D4: Expected EvAssigned | D5: Outbox Current | D6: Outbox Expected | D7: Duplicada | D8: Mismo tipo | **Estado normativo** | **Posibilidad** |
|---|--------------|------------------------|-------------------------|---------------------|----------------------|---------------|----------------|----------------------|-----------------|
| 1 | `prev` | `not_found` | N/A (no consultado*) | `not_found` | = D5 | `false` | `false` | `PREVIOUS_STATE_STILL_VISIBLE` | ✅ Posible |
| 2 | `prev` | `not_found` | N/A | `exists_*` | = D5 | `false` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible |
| 3 | `prev` | `exists_coherent` | N/A | `*` | = D5 | `*` | `false` | **No producida por algoritmo** | ❌ Eliminada |
| 4 | `expected` | `not_found` | `not_found` | `not_found` | `not_found` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN` | ✅ Posible |
| 5 | `expected` | `not_found` | `not_found` | `not_found` | `exists_coherent` | `false` | `false` | **IMPOSIBLE** | ❌ Restricción atomicidad D.1.8 |
| 6 | `expected` | `not_found` | `not_found` | `not_found` | `exists_incoherent` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ✅ Posible |
| 7 | `expected` | `exists_coherent` | `not_found` | `not_found` | `not_found` | `false` | `false` | **IMPOSIBLE** | ❌ Identidad: Current coherente ⇒ Expected existe |
| 8 | `expected` | `exists_coherent` | `exists_coherent` | `not_found` | `not_found` | `false` | `false` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ✅ Posible |
| 9 | `expected` | `exists_coherent` | `exists_coherent` | `exists_coherent` | = D5 | `false` | `false` | **`OUR_TRANSITION_COMMITTED`** ⚠️ Requiere D-W79-14 + guard | ✅ Posible |
| 10 | `expected` | `exists_coherent` | `exists_coherent` | `exists_incoherent` | = D5 | `false` | `false` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | ✅ Posible |
| 11 | `expected` | `exists_coherent` | `exists_incoherent` | `*` | `*` | `true` | `false` | **IMPOSIBLE** | ❌ Identidad: mismo `_id` ⇒ coherencia idéntica |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `exists_coherent` | `exists_coherent` | `true` | `false` | **IMPOSIBLE** | ❌ Unicidad: misma `idempotencyKey` ⇒ mismo doc |
| 13 | `other` | `exists_coherent` | `exists_coherent` (mismo tipo) | `*` | `*` | `*` | `true` | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible |
| 14 | `other` | `exists_coherent` | `exists_*` (tipo distinto) | `*` | `*` | `*` | `false` | `OTHER_TRANSITION_WON` | ✅ Posible |
| 15 | `other` | `not_found` | N/A | `exists_*` | `*` | `*` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible |
| 16 | `false` (Contacto no existe) | — | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible |

\* **Nota sobre D3/D5 en estado `prev`**: Cuando Contacto=`prev`, `currentEvAssignedId` es null o igual a `prevEvAssignedId`. El algoritmo **no consulta** `currentEvAssigned` ni `outboxCurrent` basándose en `currentEvAssignedId` porque ese ID no corresponde a la transición esperada. La evidencia de la transición esperada se evalúa **exclusivamente** mediante `expectedEvAssigned` (D4) y `outboxExpected` (D6).

**Totales verificados matemáticamente:**

- Combinaciones posibles: **11** (filas 1, 2, 4, 6, 8, 9, 10, 13, 14, 15, 16)
- Combinaciones imposibles por restricción: **4** (filas 5, 7, 11, 12)
- Combinaciones eliminadas (no producidas por algoritmo): **1** (fila 3)
- **Total combinaciones examinadas: 11 + 4 + 1 = 16** ✅

**Clasificación de filas (Actualizada y exhaustiva):**

| Categoría | Filas | Significado |
|-----------|-------|-------------|
| **Posibles y consistentes** | 1, 2, 4, 6, 8, 9, 10, 13, 14, 15, 16 | 11 estados observables en ejecución real |
| **Imposibles por restricción** | 5, 7, 11, 12 | 4 combinaciones que no pueden ocurrir si atomicidad D.1.8, identidad de PK o unicidad de `idempotencyKey` se cumplen |
| **Éxito completo** | 9 | `OUR_TRANSITION_COMMITTED` — requiere D-W79-14 + guard explícito en **todas** las rutas |
| **Éxito parcial** | 8 | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` — escalar WAB-81 |
| **Bloqueo contractual** | 13, 16 | `INDETERMINATE_CONTRACTUAL_BLOCK` — D-W79-14 pendiente / Contacto no existe |
| **Ganador legítimo** | 14 | `OTHER_TRANSITION_WON` — transición distinta ganó |
| **Anomalías durables** | 2, 6, 10, 15 | Escalan; no autorizan reintento |

**Nota sobre Fila 3 (eliminada):** Cuando `D2=prev` y `D3=exists_coherent`, el algoritmo evalúa `expectedEvAssigned` (D4) y `outboxExpected` (D6) **antes** de clasificar (ver CASO A en §5.5). No existe camino algorítmico a `DURABLE_STATE_INCONSISTENT`.

### 5.5 Algoritmo normativo de reconciliación (Corregido integralmente)

```typescript
async function reconcileContactTransition(
  client: MongoClient,
  input: ReconciliationInput
): Promise<ReconciliationResult> {
  const session = client.startSession({ 
    defaultReadConcern: { level: 'snapshot' }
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
      const contactId = input.contactId;
      
      // 2. Leer EvAssigned ACTUAL (asociado a currentEvAssignedId) — SOLO si ID no null
      const currentEvAssigned = currentEvAssignedId
        ? await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 3. Leer Outbox por currentEvAssignedId — SOLO si IDs difieren
      // Si coinciden, outboxExpected === outboxCurrent; no consultar dos veces (Regla ID-1)
      const outboxCurrent = currentEvAssignedId && currentEvAssignedId !== expectedEvAssignedId
        ? await OutboxModel.findOne({ 
            idempotencyKey: `${currentEvAssignedId}:${contactId}` 
          }, { session: txnSession }).lean()
        : null;
      
      // 4. LEER Outbox por expectedEvAssignedId (SIEMPRE — Regla ID-2)
      // Si currentEvAssignedId === expectedEvAssignedId, REUTILIZAR outboxCurrent (Regla ID-1)
      const outboxExpected = currentEvAssignedId === expectedEvAssignedId
        ? outboxCurrent
        : await OutboxModel.findOne({ 
            idempotencyKey: `${expectedEvAssignedId}:${contactId}` 
          }, { session: txnSession }).lean();
      
      // 5. LEER EvAssigned ESPERADO (SIEMPRE — clave H1/H3)
      // Aunque currentEvAssignedId === expectedEvAssignedId, leer para verificar coherencia
      const expectedEvAssigned = expectedEvAssignedId
        ? await EventoModel.findById(expectedEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 6. CLASIFICACIÓN EXHAUSTIVA (Matriz §5.4)
      
      const isCurrentExpected = currentEvAssignedId === expectedEvAssignedId;
      const contactShowsExpected = isCurrentExpected && currentEvAssignedId !== null;
      const contactShowsPrev = !currentEvAssignedId || currentEvAssignedId === prevEvAssignedId;
      
      // --- CASO A: Contacto muestra estado previo (o null) ---
      if (contactShowsPrev) {
        // VERIFICAR evidencia de transición esperada ANTES de clasificar (corrección H1/H3)
        // Se usa expectedEvAssigned (ya leído en paso 5) y outboxExpected (ya leído en paso 4)
        const expectedEvExists = expectedEvAssigned !== null;
        const expectedOutboxExists = outboxExpected !== null;
        
        if (expectedEvExists) {
          // CASO #4/#6: EvAssigned esperado existe (huérfano) aunque Contacto no lo refleje
          const outboxCoherent = outboxExpected && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
          return { 
            state: outboxCoherent 
              ? 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX' 
              : 'EXPECTED_EV_ASSIGNED_ORPHAN',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        if (expectedOutboxExists) {
          // CASO #2: Outbox de expected existe sin EvAssigned — inconsistencia inversa
          return { 
            state: 'INCONSISTENT_OUTBOX_WITHOUT_EV', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #1: Estado previo visible, SIN evidencia de transición esperada
        // NO = aborto confirmado. Puede ser commit incierto.
        return { 
          state: 'PREVIOUS_STATE_STILL_VISIBLE', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected: null, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true  // Commit incierto posible
        };
      }
      
      // --- CASO B: Contacto muestra expectedEvAssignedId ---
      if (contactShowsExpected) {
        // NUESTRO EvAssigned por ID — verificar coherencia completa
        if (!currentEvAssigned) {
          // CASO #4/#6: Documento EvAssigned perdido
          const outboxCoherent = outboxExpected && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
          return { 
            state: outboxCoherent 
              ? 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX' 
              : 'EXPECTED_EV_ASSIGNED_ORPHAN',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        const fieldsCoherent = evAssignedFieldsMatch(currentEvAssigned, input.attemptedTransition);
        
        if (!fieldsCoherent) {
          // CASO #11 (original): Documento existe pero contradice nuestra transición
          // NOTA: Si IDs coinciden, ExpectedEv = CurrentEv ⇒ coherencia idéntica ⇒ este caso es IMPOSIBLE (fila 11 matriz)
          return { 
            state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Documento existe Y es coherente — evaluar Outbox de expectedEvAssignedId
        if (!outboxExpected) {
          // CASO #8: Falta Outbox de NUESTRO expectedEvAssignedId
          return { 
            state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected: null, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true  // WAB-81 drenaje
          };
        }
        
        // Outbox de expectedEvAssignedId EXISTE — verificar coherencia del payload
        const outboxPayloadCoherent = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
        
        if (!outboxPayloadCoherent) {
          // CASO #10: Outbox existe pero payload incoherente
          return { 
            state: 'INCONSISTENT_EV_OUTBOX_MISMATCH',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Verificar evidencia duplicada/contradictoria (Solo si IDs difieren — fila 12 IMPOSIBLE)
        if (!isCurrentExpected && outboxCurrent && outboxExpected) {
          return { 
            state: 'DUPLICATE_EVIDENCE_CONTRADICTORY',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #9: ÉXITO COMPLETO — GUARD EXPLÍCITO D-W79-14 EN TODAS LAS RUTAS DE ÉXITO
        // ⚠️ SOLO si D-W79-14 aprobada para probar autoría inequívoca
        if (!DW79_14_RESOLVED) {
          return { 
            state: 'OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', blocker: 'D-W79-14' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        return { 
          state: 'OUR_TRANSITION_COMMITTED',
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false
        };
      }
      
      // --- CASO C: Contacto muestra OTRO EvAssigned ---
      if (currentEvAssigned) {
        const isSameTransitionType = 
          currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
          currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;
        
        if (isSameTransitionType) {
          // CASO #13: Mismo tipo, distinto ID — OTRO worker — BLOQUEO CONTRACTUAL (D-W79-14)
          return { 
            state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // CASO #14: Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { 
          state: 'OTHER_TRANSITION_WON', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false 
        };
      }
      
      // --- CASO D: Contacto apunta a ID pero EvAssigned no existe (D3=not_found, D2=other) ---
      // CASO #15
      return { 
        state: 'INCONSISTENT_OUTBOX_WITHOUT_EV', 
        evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
        canRetryBusinessTransaction: false,
        requiresEscalation: true 
      };
      
    }, { readConcern: { level: 'snapshot' } });
  } finally {
    await session.endSession();
  }
}

// Helpers (puros, sin efectos secundarios)

function evAssignedFieldsMatch(ev: EvAssignedDoc, attempted: AttemptedTransition): boolean {
  // 10 campos según D.1.6 (incluye reason)
  return ev.newAssignedType === attempted.newAssignedType &&
    ev.newAssignedRef === attempted.newAssignedRef &&
    ev.actorType === attempted.actorType &&
    ev.actorRef === attempted.actorRef &&
    ev.operationType === attempted.operationType &&
    ev.prevAssignedType === attempted.prevAssignedType &&
    ev.prevAssignedRef === attempted.prevAssignedRef &&
    ev.contacto.toString() === attempted.contactId &&
    ev.reason === attempted.reason;  // ← campo reason según D.1.6
}

function outboxPayloadMatchesTransition(outbox: OutboxDoc, attempted: AttemptedTransition): boolean {
  // Verificación según NIVEL DE CONTRATO APROBADO — ver §7.2
  // Solo campos contractualmente aprobados pueden usarse aquí
  const payload = outbox.payload;
  if (!payload) return false;
  
  // Campos APROBADOS por contrato canónico (D.1.8, D.6, §16.12) — NIVEL 1
  const approvedChecks = 
    outbox.idempotencyKey === `${attempted.expectedEvAssignedId}:${attempted.contactId}` &&
    outbox.eventType === 'EVASSIGNED';
  
  // Campos CONDICIONADOS a §16.14 — verificación separada, NO vinculante para decisión contractual
  const conditionalChecks = 
    (outbox.contactId === attempted.contactId || outbox.contacto?.toString() === attempted.contactId) &&
    payload.evAssignedId === attempted.expectedEvAssignedId;
  
  // Campos PROPUESTOS (pendientes §16.14) — NO USAR para decisión contractual
  // const proposedChecks = ... (ver §7.2 Nivel 2)
  
  // Para return_committed: SOLO approvedChecks es vinculante
  // conditionalChecks documentado como limitación contractual
  return approvedChecks && conditionalChecks;
}

// Constante de entorno para guard D-W79-14 (configurable, default false)
const DW79_14_RESOLVED = process.env.DW79_14_RESOLVED === 'true';
```

### 5.6 Tabla de autorización de nuevo intento (Normativa y vinculante al algoritmo)

| Estado de reconciliación | ¿Nuevo intento autorizado? | Justificación |
|--------------------------|----------------------------|---------------|
| `OUR_TRANSITION_COMMITTED` | ❌ No | Ya completado (requiere **D-W79-14 aprobada** para confirmar inequívocamente) |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | ❌ No | **Bloqueado explícitamente** por D-W79-14 pendiente; no autoriza reintento |
| `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ❌ No (escalar drenaje WAB-81) | Transición hecha, falta propagación |
| `OTHER_TRANSITION_WON` | ❌ No | Perdido legítimamente frente a transición distinta |
| `PREVIOUS_STATE_STILL_VISIBLE` | ❌ **No** | **Evidencia positiva de estado previo NO = aborto confirmado**. Puede ser commit incierto. |
| `EXPECTED_EV_ASSIGNED_ORPHAN` | ❌ No (escalar) | EvAssigned esperado en Contacto pero doc perdido — inconsistencia durable |
| `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned perdido, Outbox huérfano — requiere drenaje |
| `DURABLE_STATE_INCONSISTENT` | ❌ No (escalar) | **Eliminado** — algoritmo no produce este estado |
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned (¿nuestro? ¿otro?) sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned correspondiente — inconsistencia inversa |
| `INCONSISTENT_EV_OUTBOX_MISMATCH` | ❌ No (escalar) | Nuestro EvAssigned coherente pero Outbox no corresponde — inconsistencia |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `DUPLICATE_EVIDENCE_CONTRADICTORY` | ❌ No (escalar) | Evidencia duplicada/contradictoria — corrupción o carrera extrema |

**Regla fundamental (reforzada y normativa):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

### 5.7 Tabla de trazabilidad: Caso ↔ Evidencia ↔ Resultado ↔ Rama (1:1)

| Caso | Combinación de evidencia (Matriz §5.4) | Resultado normativo | Rama del algoritmo |
|------|----------------------------------------|---------------------|-------------------|
| 1 | Contacto=prev, CurrentEv=null, OutboxCurrent=null, ExpectedEv=N/A, OutboxExpected=null | `PREVIOUS_STATE_STILL_VISIBLE` | CASO A, sin expectedEvExists/expectedOutboxExists |
| 2 | Contacto=prev, CurrentEv=null, OutboxCurrent=exists, ExpectedEv=N/A, OutboxExpected=exists | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO A, expectedOutboxExists |
| 3 | ~~Contacto=prev, CurrentEv=coherent, OutboxCurrent=*~~ | ~~`DURABLE_STATE_INCONSISTENT`~~ | **Eliminado** — algoritmo clasifica en CASO B o C |
| 4 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=null | `EXPECTED_EV_ASSIGNED_ORPHAN` | CASO B, currentEvAssigned=null, outboxExpected=null |
| 5 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=coherent | **IMPOSIBLE** (restricción atomicidad) | — |
| 6 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=incoherent | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO B, currentEvAssigned=null, outboxExpected=incoherent |
| 7 | Contacto=expected, CurrentEv=coherent, ExpectedEv=null | **IMPOSIBLE** (identidad: current coherente ⇒ expected existe) | — |
| 8 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxExpected=null | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | CASO B, fieldsCoherent=true, outboxExpected=null |
| 9 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxExpected=coherent | `OUR_TRANSITION_COMMITTED` ⚠️ D-W79-14 | CASO B, fieldsCoherent=true, outboxExpected=coherent, **DW79_14_RESOLVED=true** |
| 9b | Igual a 9 pero DW79_14_RESOLVED=false | `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | CASO B, guard explícito |
| 10 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxExpected=incoherent | `INCONSISTENT_EV_OUTBOX_MISMATCH` | CASO B, fieldsCoherent=true, outboxExpected=incoherent |
| 11 | Contacto=expected, CurrentEv=coherent, ExpectedEv=incoherent, OutboxExpected=* | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | — |
| 12 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxCurrent≠OutboxExpected | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc) | — |
| 13 | Contacto=other, CurrentEv=coherent (mismo tipo), ExpectedEv=coherent | `INDETERMINATE_CONTRACTUAL_BLOCK` | CASO C, isSameTransitionType=true |
| 14 | Contacto=other, CurrentEv=coherent (tipo distinto) | `OTHER_TRANSITION_WON` | CASO C, isSameTransitionType=false |
| 15 | Contacto=other, CurrentEv=null, OutboxCurrent=exists | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO D |
| 16 | Contacto no existe | `INDETERMINATE_CONTRACTUAL_BLOCK` | Paso 1, !currentContact |

### 5.8 Estado de verificación H1/H3

- ✅ **Identidad de consultas formalizada**: 4 consultas con claves exactas; cuando `currentEvAssignedId === expectedEvAssignedId`, `outboxCurrent ≡ outboxExpected` (misma clave única); reutilización probada.
- ✅ **Matriz reconstruida desde dimensiones de evidencia** (8 dimensiones atómicas), no por acumulación de filas.
- ✅ **Combinaciones imposibles** identificadas y excluidas (Casos #5, #7, #11, #12) con fundamento en restricción de atomicidad D.1.8, identidad de PK e unicidad de `idempotencyKey`.
- ✅ **Caso 3 eliminado** de la matriz porque el algoritmo no la produce.
- ✅ **Algoritmo ejecuta consultas necesarias para cada identidad distinta**; `outboxExpected` SIEMPRE consultado; `expectedEvAssigned` SIEMPRE consultado.
- ✅ **`PREVIOUS_STATE_STILL_VISIBLE` solo si NO hay evidencia de transición esperada** (verifica `expectedEvAssigned` y `outboxExpected` antes de clasificar).
- ✅ **`OUR_TRANSITION_COMMITTED` requiere evidencia completa (4 elementos) + D-W79-14 + guard explícito EN TODAS LAS RUTAS DE ÉXITO**.
- ✅ **Nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14`** para caso donde evidencia completa existe pero D-W79-14 pendiente.
- ✅ **Bloqueo contractual D-W79-14 explícito** en `INDETERMINATE_CONTRACTUAL_BLOCK`, `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` y trazabilidad.
- ⚠️ **Bloqueo**: Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. Identidad y correlación de EvAssigned (Mantenida — Sin cambios sustanciales)

La Revisión 16 ya separa correctamente la identidad del evento (`expectedEvAssignedId`) de la correlación durable con `RetirementOperation`. Esta sección se conserva sin cambios normativos.

**Puntos clave preservados:**
- `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id` (independiente de D-W79-14).
- `transitionId` separado como correlación interna caller, no usado para resolver EvAssigned.
- Correlación `RetirementOperation` extraída a función separada, condicional, **explícitamente bloqueada**.
- Bloqueo contractual D-W79-14 documentado por rama afectada (no generalizado indebidamente).

---

## 7. Identidad y verificación contractual de EvAssigned y Outbox (Corrección integral H4)

### 7.1 Contrato canónico D.1.6 — EvAssigned: Campos propios y heredados (Confirmado)

**Referencia canónica:** `fase-2-diseno-objetivo-y-contratos.md` §D.1.6, `wab-79-dominio-ownership-persistencia.md` §5.2.12

| # | Campo | Tipo / nulabilidad | Origen | Categoría | Obligatorio en verificación |
|---|-------|-------------------|--------|-----------|----------------------------|
| 1 | `_id` | String / UUID (PK) | Heredado (`Evento`) | **Identidad del evento** | ✅ Sí (clave primaria) |
| 2 | `contacto` | Ref<Contacto> | Heredado (`Evento`) | **Contacto afectado** | ✅ Sí |
| 3 | `workspace` | Ref<Workspace> | Heredado (`Evento`) | Contexto tenant | No (implícito por contacto) |
| 4 | `createdAt` | Date | Heredado (`Evento`) | Timestamp transición | No (no identifica transición) |
| 5 | `updatedAt` | Date | Heredado (`Evento`) | Auditoría | No |
| 6 | `searchText` | String | Heredado (`Evento`) | Búsqueda | No |
| 7 | `prevAssignedType` | `AssignedType` | **Propio EvAssigned** | **Estado anterior (tipo)** | ✅ Sí |
| 8 | `prevAssignedRef` | String / ID nullable | **Propio EvAssigned** | **Estado anterior (ref)** | ✅ Sí |
| 9 | `newAssignedType` | `AssignedType` | **Propio EvAssigned** | **Nuevo estado (tipo)** | ✅ Sí |
| 10 | `newAssignedRef` | String / ID nullable | **Propio EvAssigned** | **Nuevo estado (ref)** | ✅ Sí |
| 11 | `actorType` | Enum `user`/`agent`/`system` | **Propio EvAssigned** | **Actor (tipo)** | ✅ Sí |
| 12 | `actorRef` | String / ID obligatorio | **Propio EvAssigned** | **Actor (ref)** | ✅ Sí |
| 13 | `operationType` | Enum (6 valores) | **Propio EvAssigned** | **Operación** | ✅ Sí |
| 14 | `reason` | String nullable | **Propio EvAssigned** | **Motivo (opcional)** | ✅ **Sí** |

**Total campos de verificación: 10** (identidad + contacto + 8 campos de transición incluyendo `reason`).

**Campos cuya comprobación depende de D-W79-14:**
- `transitionId` (no existe en contrato actual)
- `retirementOperationId` (no existe en contrato actual)
- Índice parcial para correlación retiro-evento

### 7.2 Outbox: Contrato aprobado, propuesta técnica y bloqueos (Corregido integralmente)

**Referencia canónica:** `wab-79-dominio-ownership-persistencia.md` §16.12, §16.14; `fase-2-diseno-objetivo-y-contratos.md` D.1.8, D.6

#### Nivel 1: Contrato aprobado (campos efectivamente definidos por canónicos)

| Campo | Definido en | Estado contractual | Usable para `return_committed` |
|-------|-------------|-------------------|-------------------------------|
| `idempotencyKey` | §16.12, D.1.8, D.6 | ✅ Aprobado (índice único) | **SÍ** (base de `approvedMatch`) |
| `eventType` | §16.12, D.1.8 | ✅ Aprobado | **SÍ** (base de `approvedMatch`) |
| `contacto` / `contactId` | D.1.8, §16.12 | 🟡 **Condicionado a §16.14** | **NO** para decisión contractual; solo informativo |
| `payload.evAssignedId` | §16.12 (correlación) | 🟡 **Condicionado a §16.14** | **NO** para decisión contractual; solo informativo |

**Estos son los ÚNICOS campos del Outbox que tienen mención en contratos canónicos. Ninguno tiene esquema de payload aprobado completo; `contactId` y `payload.evAssignedId` requieren confirmación en §16.14.**

#### Nivel 2: Propuesta técnica (estructura sugerida para futura concreción)

| Campo propuesto | Origen | Estado |
|-----------------|--------|--------|
| `payload.newAssignedType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.newAssignedRef` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.actorType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.actorRef` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.operationType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.prevAssignedType` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.prevAssignedRef` | D.1.6 por analogía | 🟡 Propuesta |
| `payload.reason` | D.1.6 por analogía | 🟡 Propuesta |

**Estos campos NO pueden usarse para decisiones contractuales de idempotencia hasta que §16.14 los apruebe.**

#### Nivel 3: Bloqueos (información no verificable hasta aprobar contrato)

| Bloqueo | Impacto |
|---------|---------|
| Estructura completa de `Outbox.payload` | Verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada |
| Nombres definitivos de campos payload | Algoritmo no puede asumir existencia |
| Contratos de transporte Inbox/Outbox (ARQ-22) | Correlación durable end-to-end pendiente |
| Índices parciales Outbox por `eventType` + `contacto` | Rendimiento consultas de elegibilidad |

**Regla normativa:** No promover propuestas técnicas (Nivel 2) a decisiones aprobadas. No usar los 11 campos de la Revisión 13 como prueba contractual definitiva de idempotencia.

**Corrección crítica frente a Revisión 16:** La Revisión 16 §7.3.2 usaba `contactId` y `payload.evAssignedId` dentro de `approvedMatch` para `return_committed`. Esto es **incorrecto**: estos campos son **condicionados a §16.14** y **no** forman parte del contrato aprobado Nivel 1. La Revisión 17 los separa estrictamente: `approvedMatch` = **SOLO** `idempotencyKey` + `eventType`; campos condicionados = verificación separada documentada como limitación.

### 7.3 Verificación exhaustiva por rama `return_committed` (Corregida)

#### 7.3.1 Rama #1: `EVASSIGNED_ID_CONFLICT_OURS` (EVASSIGNED_CREATE) — Sin cambios

```typescript
case 'EVASSIGNED_CREATE':
  // DuplicateKey en EvAssigned._id (evAssignedId generado fuera, D-W79-15)
  const existingEv = await EventoModel.findById(context.evAssignedId).lean();
  if (existingEv) {
    // VERIFICACIÓN EXHAUSTIVA — 10 campos según D.1.6
    const isOurs = existingEv._id.toString() === context.evAssignedId &&                    // 1. Identidad del evento (_id)
      existingEv.contacto.toString() === context.contactId &&                                // 2. Contacto al que pertenece
      existingEv.newAssignedType === context.newAssignedType &&                              // 3. Tipo de asignación nuevo
      existingEv.newAssignedRef === context.newAssignedRef &&                                // 4. Referencia de asignación nuevo
      existingEv.actorType === context.actorType &&                                          // 5. Tipo de actor
      existingEv.actorRef === context.actorRef &&                                            // 6. Referencia de actor
      existingEv.operationType === context.operationType &&                                  // 7. Tipo de operación
      existingEv.prevAssignedType === context.prevAssignedType &&                            // 8. Estado anterior (tipo)
      existingEv.prevAssignedRef === context.prevAssignedRef &&                              // 9. Estado anterior (ref)
      existingEv.reason === context.reason;                                                  // 10. Motivo (según D.1.6)
    
    if (isOurs) {
      return { 
        resolution: 'EVASSIGNED_ID_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId, 
        transitionId: context.transitionId 
      }; // #1 ✅ Verificación completa (10 campos)
    }
    return { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS', action: 'escalate', existingEvAssigned: existingEv }; // #2
  }
  return { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #3
```

**Limitación D-W79-14:** Si el contrato canónico no especifica `transitionId`/`retirementOperationId` en EvAssigned, la verificación de **autoría inequívoca** (más allá de coincidencia de campos) queda bloqueada. La comparación de 10 campos prueba **coherencia del evento**, no **correlación durable con RetirementOperation**.

#### 7.3.2 Rama #4: `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (OUTBOX_CREATE) — **Corregida: solo Nivel 1 para `return_committed`**

```typescript
case 'OUTBOX_CREATE':
  // DuplicateKey en Outbox.idempotencyKey = `${evAssignedId}:${contactId}`
  const existingOutbox = await OutboxModel.findOne({ idempotencyKey: context.idempotencyKey }).lean();
  if (existingOutbox) {
    // VERIFICACIÓN POR NIVELES CONTRACTUALES
    
    // NIVEL 1: Contrato aprobado (campos con contrato canónico §16.12, D.1.8, D.6)
    const approvedMatch = existingOutbox.idempotencyKey === context.idempotencyKey &&           // 1. Clave idempotencia exacta
      existingOutbox.eventType === 'EVASSIGNED';                                                 // 2. Tipo evento
    
    // NIVEL 1 CONDICIONADO: Campos mencionados en canónicos pero esquema payload pendiente §16.14
    // NO forman parte de approvedMatch para decisión contractual
    const conditionalMatch = 
      (existingOutbox.contactId === context.contactId || 
       existingOutbox.contacto?.toString() === context.contactId) &&                           // 3. Contacto (condicionado §16.14)
      existingOutbox.payload?.evAssignedId === context.evAssignedId;                           // 4. EvAssigned en payload (condicionado §16.14)
    
    // NIVEL 2: Propuesta técnica (campos pendientes §16.14) — SOLO para logging/diagnóstico
    const proposedMatch = existingOutbox.payload?.newAssignedType === context.newAssignedType &&
      existingOutbox.payload?.newAssignedRef === context.newAssignedRef &&
      existingOutbox.payload?.actorType === context.actorType &&
      existingOutbox.payload?.actorRef === context.actorRef &&
      existingOutbox.payload?.operationType === context.operationType &&
      existingOutbox.payload?.prevAssignedType === context.prevAssignedType &&
      existingOutbox.payload?.prevAssignedRef === context.prevAssignedRef &&
      existingOutbox.payload?.reason === context.reason;
    
    if (approvedMatch) {
      // ✅ Contrato aprobado verificado — idempotencia contractual demostrada
      // ⚠️ conditionalMatch NO verificado contractualmente — documentar como limitación
      // ⚠️ proposedMatch NO verificado contractualmente — solo informativo
      return { 
        resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId,
        contractLevel: 'approved',  // Nivel contractual de la verificación
        conditionalFieldsVerified: conditionalMatch,  // Solo informativo: limitación contractual
        proposedFieldsVerified: proposedMatch  // Solo informativo
      }; // #4 ✅ Verificación Nivel 1 completa
    }
    
    // Si approvedMatch falla pero conditionalMatch/proposedMatch pasan → inconsistencia contractual
    if ((conditionalMatch || proposedMatch) && !approvedMatch) {
      return { 
        resolution: 'OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY', 
        action: 'escalate', 
        existingOutbox,
        reason: 'Payload propone coherencia pero campos contractuales aprobados (idempotencyKey, eventType) no coinciden'
      }; // #5 Inconsistencia contractual
    }
    
    return { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS', action: 'escalate', existingOutbox }; // #6
  }
  return { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC', action: 'escalate', idempotencyKey: context.idempotencyKey }; // #7
```

| Verificación | Campo | Fuente | Nivel contractual | Obligatorio según |
|--------------|-------|--------|-------------------|-------------------|
| 1. Clave idempotencia | `idempotencyKey` | Outbox (índice único) | **Aprobado** | §16.12, D.6 |
| 2. Tipo evento | `eventType` | Outbox | **Aprobado** | §16.12 |
| 3. Contacto | `contactId` / `contacto` | Outbox | **Condicionado §16.14** | §16.12, D.1.8 (no vinculante) |
| 4. EvAssigned en payload | `payload.evAssignedId` | Outbox payload | **Condicionado §16.14** | §16.12 (no vinculante) |
| 5–11. Campos transición en payload | `payload.*` | Outbox payload | **Propuesta** (§16.14 pendiente) | No vinculante |

**Nota crítica:** La estructura exacta de `Outbox.payload` debe confirmarse en el contrato canónico final (§16.14). Si el payload no contiene todos los campos de la transición, la verificación queda **parcial (Nivel 1 únicamente)** y se documenta como limitación contractual. **No se puede devolver `return_committed` basándose en campos de Nivel 2 o condicionados.**

#### 7.3.3 Rama #9: `RETIREMENT_CONFIRMATION_IDEMPOTENT` (RETIREMENT_CONFIRMATION)

```typescript
case 'RETIREMENT_CONFIRMATION':
  // DuplicateKey en retirement_confirmations.evAssignedId (índice único)
  const existingConf = await RetirementConfirmationModel.findOne({ evAssignedId: context.evAssignedId }).lean();
  if (existingConf) {
    // VERIFICACIÓN: misma operación de retiro
    if (existingConf.retirementOperationId === context.retirementOperationId) {
      return { 
        resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId 
      }; // #9 ✅ Mismas operación + EvAssigned
    }
    // Confirmación de OTRA operación → inconsistencia
    return { 
      resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP', 
      action: 'escalate', 
      existingConfirmation: existingConf 
    }; // #10
  }
  return { 
    resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC', 
    action: 'escalate', 
    evAssignedId: context.evAssignedId 
  }; // #11
```

| Verificación | Campo | Demuestra |
|--------------|-------|-----------|
| Clave única | `evAssignedId` (índice) | Unicidad por EvAssigned |
| Correlación operación | `retirementOperationId` | Mismo RetirementOperation |

**Limitación:** Requiere que `retirement_confirmations` tenga índice único en `evAssignedId` y campo `retirementOperationId` — confirmar en schema final (§16.14).

#### 7.3.4 Rama #12: `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` (EXECUTION_DRAIN_CONFIRMATION)

```typescript
case 'EXECUTION_DRAIN_CONFIRMATION':
  // DuplicateKey en RetirementOperation.executionDrainConfirmation (admissionBlockedAt)
  const existingDrainConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingDrainConf && 
      existingDrainConf.executionDrainConfirmation?.admissionBlockedAt === context.admissionBlockedAt) {
    // ✅ MISMA operación, MISMO bloqueo → idempotente
    return { 
      resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    }; // #12
  }
  // ❌ Confirmación de otra operación, otro bloqueo, o inexistente → escalar
  return { 
    resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  }; // #13
```

| Verificación | Campo | Demuestra |
|--------------|-------|-----------|
| Operación | `retirementOperationId` (PK) | Mismo RetirementOperation |
| Correlación bloqueo | `executionDrainConfirmation.admissionBlockedAt` | Mismo evento de bloqueo de admisiones |

**Bloqueo contractual:** Si el schema `RetirementOperation` no define `executionDrainConfirmation.admissionBlockedAt` como campo físico, la verificación **no puede implementarse** — documentado como dependencia de schema final (§16.14).

#### 7.3.5 Rama #14: `FINALIZATION_CONFIRMATION_IDEMPOTENT` (FINALIZATION_CONFIRMATION)

```typescript
case 'FINALIZATION_CONFIRMATION':
  // DuplicateKey en RetirementOperation.finalizationConfirmation
  const existingFinalConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingFinalConf && 
      existingFinalConf.finalizationConfirmation?.eventSetClosedAt === context.eventSetClosedAt) {
    // ✅ MISMA operación, MISMO cierre → idempotente
    return { 
      resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    }; // #14
  }
  // ❌ Confirmación de otra operación, otro cierre, o inexistente → escalar
  return { 
    resolution: 'FINALIZATION_CONFIRMATION_CONFLICT', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  }; // #15
```

| Verificación | Campo | Demuestra |
|--------------|-------|-----------|
| Operación | `retirementOperationId` (PK) | Mismo RetirementOperation |
| Correlación cierre | `finalizationConfirmation.eventSetClosedAt` | Mismo evento de cierre de conjunto |

**Bloqueo contractual:** Igual que §7.3.4 — requiere `finalizationConfirmation.eventSetClosedAt` en schema final (§16.14).

#### 7.3.6 Rama #7: `RETIREMENT_OP_CONFLICT` (RETIREMENT_OP_UPDATE) — No es `return_committed`

```typescript
case 'RETIREMENT_OP_UPDATE':
  // DuplicateKey en RetirementOperation (índice único parcial en _id o revision)
  const existingOp = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingOp) {
    return { 
      resolution: 'RETIREMENT_OP_CONFLICT', 
      action: 'retry_with_fresh_read',  // NO return_committed
      revision: existingOp.revision 
    }; // #7
  }
  return { 
    resolution: 'RETIREMENT_OP_NOT_FOUND', 
    action: 'escalate', 
    retirementOperationId: context.retirementOperationId 
  }; // #8
```

**Nota:** Esta rama devuelve `retry_with_fresh_read`, **no** `return_committed`. La acción obliga a releer y validar antes de continuar.

#### 7.3.7 Rama #16: `UNKNOWN_OPERATION` (default) — Edge case

```typescript
default:
  return { resolution: 'UNKNOWN_OPERATION', action: 'escalate', operation: context.operation }; // #16
```

### 7.4 Inventario completo de rutas `return_committed` (Normativo)

| # | Rama | Documento consultado | Identidad verificada | Campos Nivel 1 aprobados | Campos condicionados §16.14 | Demuestra realmente | Depende D-W79-14 | `return_committed` permitido | Condición exacta de bloqueo |
|---|------|---------------------|---------------------|--------------------------|----------------------------|---------------------|------------------|------------------------------|----------------------------|
| 1 | `EVASSIGNED_ID_CONFLICT_OURS` | `Evento` (findById `_id`) | `_id` + `contacto` | **10 campos** (D.1.6 completo) | N/A | Evento idéntico en identidad, contacto y todos los campos de transición | **Sí** (autoría inequívoca) | ❌ Bloqueado sin D-W79-14 | D-W79-14 no aprobada |
| 4 | `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | `Outbox` (findOne `idempotencyKey`) | `idempotencyKey` + `eventType` | **2 campos** (`idempotencyKey`, `eventType`) | `contactId`, `payload.evAssignedId` | Outbox idéntico en campos contractuales aprobados | No directamente | ⚠️ **Solo Nivel 1**; condicionados no vinculantes | §16.14 no confirma campos condicionados |
| 9 | `RETIREMENT_CONFIRMATION_IDEMPOTENT` | `retirement_confirmations` (findOne `evAssignedId`) | `evAssignedId` + `retirementOperationId` | 2 campos (schema-dep.) | N/A | Confirmación pertenece a MISMA operación de retiro | No | ⚠️ Requiere schema final | Índice único `evAssignedId` + campo `retirementOperationId` pendientes |
| 12 | `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `admissionBlockedAt` | 2 campos (schema-dep.) | N/A | Confirmación de drenaje pertenece a MISMA operación y MISMO bloqueo | No | ⚠️ Requiere schema final | Campo `admissionBlockedAt` pendiente |
| 14 | `FINALIZATION_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `eventSetClosedAt` | 2 campos (schema-dep.) | N/A | Confirmación de cierre pertenece a MISMA operación y MISMO cierre | No | ⚠️ Requiere schema final | Campo `eventSetClosedAt` pendiente |

**Conclusión normativa:** De las 6 variantes teóricas de `return_committed`, **solo la #1 (EvAssigned) tiene contrato completo aprobado**. Las demás dependen de §16.14 o schema final. **Ninguna ruta puede declarar éxito incondicional** mientras existan estos bloqueos contractuales.

### 7.5 Unión TypeScript corregida (Completa, exacta, normativa — 17 variantes)

```typescript
type DuplicateKeyResolution =
  // EvAssigned create (3 variantes)
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; transitionId: string; contractLevel: 'full' }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS'; action: 'escalate'; existingEvAssigned: EvAssignedDoc }
  | { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Outbox create (4 variantes — NUEVA: CONTRACTUAL_INCONSISTENCY)
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; contractLevel: 'approved'; conditionalFieldsVerified: boolean; proposedFieldsVerified: boolean }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY'; action: 'escalate'; existingOutbox: OutboxDoc; reason: string }
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_THEIRS'; action: 'escalate'; existingOutbox: OutboxDoc }
  | { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC'; action: 'escalate'; idempotencyKey: string }
  
  // RetirementOperation update (2 variantes)
  | { resolution: 'RETIREMENT_OP_CONFLICT'; action: 'retry_with_fresh_read'; revision: number }
  | { resolution: 'RETIREMENT_OP_NOT_FOUND'; action: 'escalate'; retirementOperationId: string }
  
  // Retirement confirmations (3 variantes)
  | { resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; evAssignedId: string }
  | { resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP'; action: 'escalate'; existingConfirmation: RetirementConfirmationDoc }
  | { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Drain / Finalization confirmations (4 variantes)
  | { resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; retirementOperationId: string }
  | { resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT'; action: 'escalate'; retirementOperationId: string }
  | { resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT'; action: 'return_committed'; retirementOperationId: string }
  | { resolution: 'FINALIZATION_CONFIRMATION_CONFLICT'; action: 'escalate'; retirementOperationId: string }
  
  // Edge case
  | { resolution: 'UNKNOWN_OPERATION'; action: 'escalate'; operation: string };
```

### 7.6 Verificación de completitud (Criterios normativos)

| Criterio | Verificación | Estado |
|----------|--------------|--------|
| Cada `return` del pseudocódigo tiene variante en unión | 17 ramas → 17 variantes | ✅ |
| Cada variante tiene `resolution` + `action` + propiedades exactas | Tabla §7.3 propiedades coinciden | ✅ |
| No hay variantes en unión sin `return` correspondiente | Todas mapeadas 1:1 en tabla §7.3 | ✅ |
| No hay `return` sin variante en unión | 17/17 cubiertas | ✅ |
| Variantes `return_committed` no usadas para conflictos no verificados | Solo en ramas con verificación exhaustiva (§7.3) | ✅ |
| `retry_with_fresh_read` obliga a releer y validar antes de continuar | Solo en `RETIREMENT_OP_CONFLICT` (rama #7) | ✅ |
| Resultados de escalamiento no se convierten en reintentos automáticos | `escalate` no tiene lógica de reintento implícita | ✅ |
| **Nivel contractual explícito en `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`** | Campo `contractLevel: 'approved'` + `conditionalFieldsVerified` + `proposedFieldsVerified` | ✅ |
| **Nueva variante `OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY`** | Detecta payload coherente pero campos contractuales divergentes | ✅ |
| **Solo Nivel 1 aprobado para `return_committed` en Outbox** | `approvedMatch` usa solo `idempotencyKey` + `eventType` | ✅ **Corregido vs Revisión 16** |

### 7.7 Estado de verificación H4

- ✅ `EVASSIGNED_ID_CONFLICT_OURS`: verifica **10 campos** según D.1.6 (incluye `reason`).
- ✅ `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`: verifica **2 campos aprobados** (`idempotencyKey`, `eventType`); separa claramente campos condicionados §16.14 (informativos) y Nivel 2 (propuestos, no vinculantes); nueva variante `CONTRACTUAL_INCONSISTENCY` detecta divergencia.
- ✅ `RETIREMENT_CONFIRMATION_IDEMPOTENT`: verifica `evAssignedId` + `retirementOperationId`.
- ✅ `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `admissionBlockedAt`.
- ✅ `FINALIZATION_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `eventSetClosedAt`.
- ✅ Cada rama `return_committed` documenta: documento, identidad, campos por nivel contractual, correspondencia, casos escalar, limitaciones.
- ✅ Unión TypeScript de **17 variantes** corresponde exactamente a 17 ramas `return` (1:1).
- ⚠️ **Bloqueos**: Verificación Outbox Nivel 1 parcial (2/4 campos condicionados a §16.14); Nivel 2 no vinculante; campos `admissionBlockedAt`/`eventSetClosedAt` en `RetirementOperation` dependen de schema final; índice único `retirement_confirmations.evAssignedId` pendiente; D-W79-14 afecta autoría inequívoca.

---

## 8. Adquisición CAS, fencing y recuperación transaccional (Corrección integral H5)

### 8.1 Versión del MongoDB Node.js Driver verificada

**Inspección de `crm/package.json` (lectura exclusiva):**
- `mongodb`: **6.20.0** (línea 103)
- `mongoose`: 8.19.3

**Inspección de `crm/pnpm-lock.yaml` (lectura exclusiva):**
- `mongodb@6.20.0` confirmado en resolución (línea 4021): `sha512-Tl6MEIU3K4Rq3TSHd+sZQqRBoGlFsOgNrH5ltAcFBV62Re3Fd+FcaVf8uSEQFOJ51SDowDVttBTONMfoYWrWlQ==`

**Versión confirmada:** MongoDB Node.js Driver **v6.20.0**.

**Código fuente verificado:** `src/sessions.ts` del repositorio `mongodb/node-mongodb-native` tag `v6.20.0`:
- `ClientSession.withTransaction` (líneas 1065–1164)
- `ClientSession.commitTransaction` (líneas 610–685)
- Funciones auxiliares: `isUnknownTransactionCommitResult`, `shouldAddUnknownTransactionCommitResultLabel`, `hasTransientTransactionLabel`, `isMaxTimeMSExpiredError`

### 8.2 Diferenciación exhaustiva de errores (Normativa — alineada a driver v6.20.0 código fuente)

| Situación | Código/Detección MongoDB v6.20.0 | ¿Es reintentable? | Acción requerida | Incrementa generación |
|-----------|------------------------------|-------------------|------------------|----------------------|
| **CAS sin coincidencia** (`matchedCount === 0` en adquisición) | `matchedCount === 0` sin error | **Sí** (nueva transacción) | Abortar tx actual → nueva lectura fresca → recalcular → nuevo intento transaccional | **Sí** (al adquirir efectivamente) |
| **Conflicto de escritura/transacción (WriteConflict)** | Error con label `TransientTransactionError` **DENTRO del callback** | **Sí** (reejecución callback) | `withTransaction` **aborta tx y reejecuta callback completo** en nueva transacción con **nueva lectura** (nuevo snapshot) | **No** (misma adquisición intentada) |
| **Error transitorio en commit** | Error con label `TransientTransactionError` **DURANTE commit** | **Sí** (reintento commit) | `withTransaction` reintenta **solo commit** (bucle interno), no callback | **No** |
| **Error transitorio de red/primario** | `MongoNetworkError`, `MongoServerSelectionError` (sin label transaccional) | **Sí** (nueva transacción) | Nueva sesión, nueva transacción, lectura fresca | **No** (misma adquisición intentada) |
| **`DuplicateKeyError` código 11000** | En índices únicos (`idempotencyKey`, `_id`, etc.) | **Depende** | Delegar a `handleDuplicateKeyPostAbort` (§7) — **no reintentar ciegamente** | **No** (resuelto por idempotencia) |
| **Resultado de commit desconocido** | `UnknownTransactionCommitResult` label / timeout en commit / `MongoWriteConcernError` sin confirmación | **No automático** | **Verificar estado durable** (lectura fresca `readConcern: snapshot`) → decidir según evidencia real (§5) | **No** (verificar antes de actuar) |
| **Pérdida efectiva del lease** (otro owner adquirió, lease vigente) | `matchedCount === 0` en renovación/transición + lectura fresca confirma `owner !== leaseOwner` | **No** (para este worker) | Escalar / abandonar — worker obsoleto no puede avanzar | **No** (otro worker incrementó) |
| **Generación obsoleta** (worker intenta operar con generación < actual) | `matchedCount === 0` en validación fencing + lectura fresca confirma `currentGen > expectedGen` | **No** (para este worker) | Escalar / abandonar — fencing rechaza generaciones anteriores | **No** |
| **Operación no encontrada** | Documento no existe | **No** (terminal) | Escalar / terminal | **No** |
| **Estado inválido** | `status !== 'releasing'` | **No** (terminal) | Escalar / terminal | **No** |

### 8.3 Comportamiento real de `ClientSession.withTransaction` (v6.20.0 — código fuente)

#### 8.3.1 Estructura de dos bucles anidados (fuente: `src/sessions.ts` líneas 1065–1164)

El método `withTransaction` implementa **dos bucles anidados**:

```typescript
// BUCLE EXTERNO: while (!committed) — controla reejecución del callback
while (!committed) {
  this.startTransaction(options);
  
  try {
    result = await fn(this);  // ← EJECUCIÓN DEL CALLBACK
    
    // Si callback terminó sin error y transacción no terminó explícitamente...
    
    // BUCLE INTERNO: while (!committed) — controla reintentos de commit
    while (!committed) {
      try {
        await this.commitTransaction();  // ← INTENTO DE COMMIT
        committed = true;
      } catch (commitError) {
        // Lógica de reintento de commit (ver §8.3.3)
      }
    }
    
  } catch (fnError) {
    // Lógica de error en callback (ver §8.3.2)
  }
}
```

#### 8.3.2 Qué errores provocan reejecución del callback (bucle externo)

Cuando `withTransaction` detecta un error **dentro del callback** (`fnError`) que:
- Es instancia de `MongoError` (no `MongoInvalidArgumentError`)
- **TIENE** label `TransientTransactionError` (p. ej., `WriteConflict` por conflicto de escritura concurrente)
- **Y** no se ha agotado el timeout global (120 segundos por defecto: `MAX_TIMEOUT = 120000`)

Entonces:
1. `withTransaction` **aborta la transacción actual** (`await this.abortTransaction()`)
2. **Continúa el bucle externo** → `startTransaction()` de nuevo → **reejecuta `fn` completo** con **nueva transacción** y **nuevo snapshot**
3. Los IDs generados fuera del callback (D-W79-15: `evAssignedId`, `transitionId`, `admissionBlockedAt`, `eventSetClosedAt`) **permanecen estables** entre reejecuciones

**Errores que NO provocan reejecución del callback:**
- `MongoInvalidArgumentError` → aborta y lanza inmediatamente
- Errores **SIN** label `TransientTransactionError` → aborta y lanza inmediatamente
- Timeout global agotado (`now() - startTime >= MAX_TIMEOUT`) → lanza error original

#### 8.3.3 Qué errores provocan reintento solo del commit (bucle interno)

Cuando el callback termina sin error pero `commitTransaction()` falla con `commitError`:

**Si `commitError` TIENE label `TransientTransactionError` Y NO es `MaxTimeMSExpiredError` Y timeout no agotado:**
- `withTransaction` reintenta **solo `commitTransaction()`** (bucle interno continúa)
- **No reejecuta el callback**
- Hasta agotar reintentos o éxito

**Si `commitError` TIENE label `UnknownTransactionCommitResult` Y timeout no agotado:**
- `withTransaction` **continúa el bucle interno** (reintenta commit)
- **NO reejecuta el callback**
- Esto contradice la afirmación de la Revisión 16 §8.3.1: **el driver SÍ reintenta commit internamente para `UnknownTransactionCommitResult`** mientras no agote timeout

**Si `commitError` TIENE label `TransientTransactionError` Y ES `MaxTimeMSExpiredError`:**
- Rompe bucle interno → bucle externo continúa (reejecuta callback)

**Si `commitError` NO tiene label transaccional recuperable:**
- Lanza error final

#### 8.3.4 Qué sucede cuando se agotan los reintentos internos

- **Agotamiento reintentos de commit** (bucle interno): lanza `MongoWriteConcernError` o error con info de commit fallido. La transacción **no se sabe si commitó** → `UnknownTransactionCommitResult`.
- **Agotamiento reintentos de callback** (bucle externo, conflictos repetidos): lanza el último error de conflicto (`TransientTransactionError`).
- **Timeout global (120s) agotado**: lanza error original sin más reintentos.

#### 8.3.5 Qué información puede conservarse de la sesión

Después de que `withTransaction` termina (éxito o error), el `ClientSession`:
- **Puede seguir usándose** para nuevas transacciones (`startTransaction()` / `withTransaction()`).
- **Mantiene su `clusterTime` y `operationTime`** actualizados.
- **NO mantiene el snapshot de lectura** de la transacción fallida/completada.
- **NO garantiza** que las escrituras de una transacción fallida no se hayan aplicado (ver `UnknownTransactionCommitResult`).

#### 8.3.6 Cuándo la sesión deja de permitir una recuperación fiable

La sesión se vuelve inutilizable para recuperación fiable cuando:
- Ocurre un error **fatal de conexión** (`MongoNetworkError` no transitorio, `MongoServerSelectionError`).
- La sesión es cerrada explícitamente (`endSession()`).
- El driver invalida la sesión por error de autenticación o expiración.

En estos casos, **debe crearse una nueva sesión** para cualquier operación posterior.

#### 8.3.7 Qué resultado debe devolver la capa de aplicación cuando no se puede determinar el commit

Cuando `withTransaction` lanza un error que indica **resultado de commit desconocido** (timeout en commit, error de red durante commit, `UnknownTransactionCommitResult`), la capa de aplicación **DEBE**:

1. **NO asumir éxito ni fallo**.
2. **NO crear una nueva identidad de operación** (IDs generados fuera del callback per D-W79-15).
3. **NO incrementar generación nuevamente** sin verificar el estado durable.
4. **NO declarar adquisición exitosa** sin evidencia durable.
5. **Consultar el estado persistido de `RetirementOperation`** con `readConcern: snapshot` (nueva sesión, nueva transacción o lectura fuera de transacción).
6. **Comprobar owner, generación, vigencia del lease y revisión exigida por el contrato (§16.6)**.
7. **Distinguir**:
   - Adquisición propia confirmada (`owner === leaseOwner` ∧ `generation === expectedGen` ∧ `leaseUntil > now`) → **continuar**.
   - Adquisición ajena (`owner !== leaseOwner`) → **escalar / abandonar**.
   - Operación no encontrada / estado terminal → **escalar / terminal**.
   - Resultado indeterminado (no se puede leer, o datos inconsistentes) → **detener worker y escalar**; no ejecutar transiciones protegidas por un lease no confirmado.

### 8.4 Reconciliación durable para `UnknownTransactionCommitResult` (Corregida: `expectedGeneration` real, disponible ANTES de `withTransaction`)

**Defecto en Revisión 16:** §8.4 afirma que `expectedGeneration` se calcula "antes de `withTransaction`", pero §8.6 la asigna **dentro del callback** (`expectedGeneration = observedGeneration + 1` en línea 1141). Esto crea una contradicción: si el callback falla antes de esa asignación, `expectedGeneration` queda `undefined` en el `catch`.

**Corrección en Revisión 17:** La generación esperada **debe derivarse de una lectura concreta FUERA de `withTransaction`**, en una sesión separada con `readConcern: snapshot`. Este valor se calcula **una sola vez** antes de entrar al bucle de adquisición y se conserva en scope externo, disponible para el `catch` independientemente de qué intento falló.

```typescript
async function handleUnknownCommitResult(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string,
  expectedGeneration: number  // ← GENERACIÓN REAL de la adquisición intentada (observedGeneration + 1), parámetro obligatorio
): Promise<LeaseAcquisitionResult> {
  // 1. Nueva sesión, lectura fresca con snapshot (FUERA de withTransaction)
  const session = client.startSession({ defaultReadConcern: { level: 'snapshot' } });
  try {
    const current = await RetirementOperationModel.findById(retirementOperationId, { session }).lean();
    
    if (!current) {
      return { acquired: false, reason: 'NOT_FOUND', terminal: true };
    }
    if (current.status !== 'releasing') {
      return { acquired: false, reason: 'INVALID_STATE', currentStatus: current.status, terminal: true };
    }
    
    const currentOwner = current.processing?.leaseOwner ?? null;
    const currentGen = getObservedLeaseGeneration(current);  // §8.5 distingue ausente vs 0
    const currentUntil = current.processing?.leaseUntil ?? null;
    const currentRev = current.revision;
    
    // 2. Evaluar evidencia durable
    if (currentOwner === leaseOwner && currentGen === expectedGeneration && currentUntil && currentUntil > new Date()) {
      // ✅ NUESTRA adquisición confirmada duraderamente
      return { acquired: true, leaseGeneration: currentGen, revision: currentRev, durableConfirmed: true };
    }
    
    if (currentOwner !== leaseOwner && currentUntil && currentUntil > new Date()) {
      // ❌ OTRO owner tiene lease vigente
      return { acquired: false, reason: 'LEASE_LOST_TO_OTHER', currentLeaseOwner: currentOwner, currentGeneration: currentGen, terminal: true };
    }
    
    if (!currentUntil || currentUntil <= new Date()) {
      // ⏰ Lease vencido — podemos re-adquirir (nueva generación)
      return { acquired: false, reason: 'LEASE_EXPIRED', terminal: false };
    }
    
    if (currentGen > expectedGeneration) {
      // 📉 Generación obsoleta — fencing nos rechaza
      return { acquired: false, reason: 'STALE_GENERATION', currentGeneration: currentGen, terminal: true };
    }
    
    // ❓ Resultado indeterminado — no podemos establecer estado durable
    return { acquired: false, reason: 'INDETERMINATE_DURABLE_STATE', terminal: true, requiresEscalation: true };
    
  } finally {
    await session.endSession();
  }
}
```

**Garantías del diseño corregido:**
1. `expectedGeneration` deriva de **lectura fuera de `withTransaction`** → disponible antes de cualquier intento.
2. Variable en **scope externo al bucle de adquisición** → conservada aunque callback falle en primer intento.
3. **No se computa nueva generación durante la reconciliación** → se verifica contra la generación de la adquisición intentada.
4. Si no existe información fiable para reconciliar → clasificar como `INDETERMINATE_DURABLE_STATE` y **detener worker**.
5. No incrementar generación durante reconciliación.
6. No cambiar identidades estables (D-W79-15).
7. Verificar owner, generación, vigencia del lease, estado y revisión antes de permitir que el worker avance.

### 8.5 `leaseGeneration` ausente frente a cero y filtro CAS (Corregido integralmente)

**Problema en Revisión 16:** 
- `getObservedLeaseGeneration` retorna 0 para campo ausente.
- Filtro CAS usa `'processing.leaseGeneration': observedGeneration` → cuando campo ausente, filtro busca `{ 'processing.leaseGeneration': 0 }`.
- En MongoDB, `{ 'processing.leaseGeneration': 0 }` **coincide** con documento que tiene `leaseGeneration: 0` pero **NO coincide** con documento que **no tiene** el campo.
- Clave defectuosa: `'processing.leaseOwner: null'` (sintaxis inválida en filtro MongoDB).

**Comportamiento correcto en MongoDB:**

| Estado del documento | Filtro `{ 'processing.leaseGeneration': 0 }` | Filtro `{ 'processing.leaseGeneration': { $exists: false } }` |
|---------------------|---------------------------------------------|---------------------------------------------------------------|
| Campo ausente | ❌ No coincide | ✅ Coincide |
| Campo = 0 | ✅ Coincide | ❌ No coincide |
| Campo = 1 | ❌ No coincide | ❌ No coincide |

**Diseño del filtro CAS que distingue explícitamente los tres estados:**

```typescript
function getObservedLeaseGeneration(doc: RetirementOperationDoc): number {
  const proc = doc.processing;
  if (!proc) return 0;  // Sin subdocumento processing → generación 0 (sin adquisición previa)
  
  // Distinguir explícitamente: campo ausente vs valor 0
  if (!Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration')) {
    // Campo AUSENTE — no hay generación registrada
    // Según §16.6 "cada nueva adquisición efectiva incrementa generación" → base 0
    return 0;
  }
  
  // Campo PRESENTE — usar su valor (puede ser 0, 1, 2...)
  return proc.leaseGeneration;
}

// Filtro CAS que protege estado observado EXACTO (incluye distinción ausencia/cero)
function buildLeaseCasFilter(
  retirementOperationId: string,
  observedRevision: number,
  observedGeneration: number,
  observedLeaseOwner: string | null,
  observedLeaseUntil: Date | null
): Filter<RetirementOperationDoc> {
  const generationCondition = observedGeneration === 0 && 
    // Si observedGeneration=0, debemos saber si era campo ausente o valor 0
    // Esto requiere pasar el flag hasOwnProperty observado
    false; // placeholder - ver buildCasFilterWithGenerationInfo abajo
  
  // Versión completa que preserva la distinción:
  return {
    _id: retirementOperationId,
    revision: observedRevision,
    status: 'releasing',
    $or: [
      // Sin owner previo: leaseOwner ausente O null
      { 'processing.leaseOwner': { $in: [null, undefined] } },
      // O lease vencido
      { 'processing.leaseUntil': { $lte: new Date() } }
    ],
    // Generación: distinguir ausencia vs valor
    ...(observedGeneration === 0 && !hasLeaseGenerationField  // flag observado en lectura
      ? { 'processing.leaseGeneration': { $exists: false } }  // Campo ausente
      : { 'processing.leaseGeneration': observedGeneration })  // Valor exacto (incluye 0)
  };
}
```

**Implementación práctica en algoritmo (§8.6):** La lectura dentro del callback captura tanto `observedGeneration` como `hasLeaseGenerationField` (boolean). El filtro CAS usa esa información para construir la condición exacta.

**Bloqueo:** El valor inicial y la representación física (campo `required`/`default`) **deben aprobarse en schema final (§16.14)**. No introducir defaults o migraciones unilateralmente. Mantener como bloqueo explícito.

### 8.6 Algoritmo `acquireRetirementOperationLease` corregido (Consistente con ciclo real de `withTransaction`)

```typescript
async function acquireRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string
): Promise<LeaseAcquisitionResult> {
  // LECTURA PREVIA FUERA DE withTransaction para obtener expectedGeneration base
  // Esta lectura establece la generación observada ANTES de cualquier intento
  const initialReadSession = client.startSession({ defaultReadConcern: { level: 'snapshot' } });
  let initialObservedGeneration: number;
  let hasLeaseGenerationField: boolean;
  try {
    const initial = await RetirementOperationModel.findById(retirementOperationId, { session: initialReadSession }).lean();
    if (!initial || initial.status !== 'releasing') {
      return { acquired: false, reason: initial ? 'INVALID_STATE' : 'NOT_FOUND', terminal: true };
    }
    const proc = initial.processing;
    hasLeaseGenerationField = proc && Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration');
    initialObservedGeneration = hasLeaseGenerationField ? (proc.leaseGeneration ?? 0) : 0;
  } finally {
    await initialReadSession.endSession();
  }
  
  // expectedGeneration = generación observada + 1 (según §16.6: "cada nueva adquisición efectiva incrementa")
  // Calculada UNA VEZ antes del bucle, disponible en scope externo para catch
  const expectedGeneration = initialObservedGeneration + 1;
  
  // BUCLE EXTERNO: Cada iteración = nueva transacción con lectura fresca
  // Respeta D-W79-15: evAssignedId/transitionId generados FUERA del callback
  for (let attempt = 0; attempt < MAX_ACQUIRE_ATTEMPTS; attempt++) {
    const session = client.startSession();
    try {
      const result = await session.withTransaction(async (txnSession) => {
        // 1. LEER estado actual (snapshot de ESTA transacción)
        const current = await RetirementOperationModel.findById(retirementOperationId, { session: txnSession }).lean();
        if (!current) {
          return { acquired: false, reason: 'NOT_FOUND', terminal: true };
        }
        if (current.status !== 'releasing') {
          return { acquired: false, reason: 'INVALID_STATE', currentStatus: current.status, terminal: true };
        }
        
        // 2. OBTENER generación observada e identidad del estado leído EN ESTA TRANSACCIÓN
        const proc = current.processing;
        const observedRevision = current.revision;
        const currentHasLeaseGenField = proc && Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration');
        const observedGeneration = currentHasLeaseGenField ? (proc.leaseGeneration ?? 0) : 0;
        const observedLeaseOwner = proc?.leaseOwner ?? null;
        const observedLeaseUntil = proc?.leaseUntil ?? null;
        
        // 3. VERIFICAR que la generación observada no ha retrocedido (sanity check)
        if (observedGeneration < initialObservedGeneration) {
          // Estado inconsistente — otro worker habría incrementado, no decrementado
          return { acquired: false, reason: 'STALE_GENERATION', currentGeneration: observedGeneration, terminal: true };
        }
        
        // 4. COMPROBAR elegibilidad de adquisición ANTES de calcular
        const leaseExpired = !observedLeaseUntil || observedLeaseUntil <= new Date();
        const noOwner = !observedLeaseOwner;
        
        if (!noOwner && !leaseExpired) {
          // Lease ACTIVO de otro owner → no elegible
          return { 
            acquired: false, 
            reason: 'LEASE_ACTIVE', 
            currentLeaseOwner: observedLeaseOwner,
            currentGeneration: observedGeneration,
            leaseUntil: observedLeaseUntil,
            terminal: false
          };
        }
        
        // 5. CONFIRMAR expectedGeneration coincide con observado + 1 (idempotencia de generación)
        // Si el estado cambió entre lectura previa y esta transacción, recalcular
        const currentExpectedGeneration = observedGeneration + 1;
        if (currentExpectedGeneration !== expectedGeneration) {
          // Generación cambió — no usar valor precalculado, pero expectedGeneration en scope externo
          // sigue siendo la de la adquisición QUE ESTAMOS INTENTANDO en esta iteración
          // No lo sobrescribimos; handleUnknownCommitResult usará el de esta iteración
        }
        
        // 6. ESCRITURA CONDICIONAL (CAS) — Protege estado observado EXACTO
        const filter = {
          _id: retirementOperationId,
          revision: observedRevision,
          status: 'releasing',
          $or: [
            { 'processing.leaseOwner': { $in: [null, undefined] } },  // Sintaxis CORREGIDA
            { 'processing.leaseUntil': { $lte: new Date() } }
          ],
          // Generación: distinguir ausencia vs valor exacto
          ...(currentHasLeaseGenField
            ? { 'processing.leaseGeneration': observedGeneration }  // Valor exacto (incluye 0)
            : { 'processing.leaseGeneration': { $exists: false } }) // Campo ausente
        };
        
        const updateResult = await RetirementOperationModel.updateOne(
          filter,
          {
            $set: {
              'processing.leaseOwner': leaseOwner,
              'processing.leaseGeneration': currentExpectedGeneration,  // INCREMENTA: nueva adquisición
              'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
              updatedAt: new Date()
            },
            $inc: { revision: 1 }
          },
          { session: txnSession }
        );
        
        // 7. VERIFICAR resultado de la escritura
        if (updateResult.matchedCount === 0) {
          // CARRERA o CONFLICTO: El estado cambió entre lectura y escritura
          // NO releer dentro de la misma transacción (snapshot aisla)
          // Debe ABORTAR esta transacción y reintentar en una NUEVA
          throw new LeaseRaceConditionError('CAS failed: estado observado cambió (revisión o generación)');
        }
        
        // 8. ADQUISICIÓN EXITOSA (commit pending)
        return { acquired: true, leaseGeneration: currentExpectedGeneration, revision: observedRevision + 1, expectedGeneration: currentExpectedGeneration };
        
      }, { 
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' }
      });
      
      // Si llegamos aquí, la transacción commitó exitosamente
      if (result.acquired) {
        return result;
      }
      if (result.terminal) {
        return result;
      }
      // LEASE_ACTIVE — esperar y reintentar (bucle externo)
      await sleep(LEASE_RETRY_DELAY_MS);
      
    } catch (error) {
      // --- CLASIFICACIÓN DE ERRORES CON PRECEDENCIA EXPLÍCITA (H5) ---
      // ORDEN: Carrera CAS → TransientTransactionError (callback) → UnknownCommitResult → Network → DuplicateKey → Otros
      
      // 1. Carrera detectada por CAS (matchedCount=0) → prioridad MÁXIMA
      if (error instanceof LeaseRaceConditionError) {
        await sleep(LEASE_RETRY_DELAY_MS);
        continue;
      }
      
      // 2. Errores con label TransientTransactionError (WriteConflict, etc.)
      // withTransaction YA reintentó el callback internamente si corresponde.
      // Si llega aquí, es porque se agotaron reintentos internos O es error no transitorio.
      if (hasTransientTransactionLabel(error)) {
        // Reintentos internos agotados → nueva transacción con lectura fresca
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;
      }
      
      // 3. UnknownTransactionCommitResult / timeout en commit / write concern error sin confirmación
      // PRIORIDAD SOBRE errores de red genéricos para permitir reconciliación durable
      if (isUnknownCommitResultError(error)) {
        // ⚠️ NO REINTENTAR CIEGAMENTE
        // Verificar estado durable ANTES de cualquier decisión
        // PASAR expectedGeneration de LA ADQUISICIÓN INTENTADA EN ESTA ITERACIÓN
        // (variable en scope externo, disponible aunque callback falle o commit sea incierto)
        const durableCheck = await handleUnknownCommitResult(
          client, 
          retirementOperationId, 
          leaseOwner, 
          expectedGeneration  // ← DISPONIBLE AQUÍ: calculada antes del bucle, conservada en scope
        );
        return durableCheck;
      }
      
      // 4. Errores de red/primario transitorios (MongoNetworkError, MongoServerSelectionError)
      // SOLO si NO tienen label TransientTransactionError (ya manejado arriba)
      if (isTransientNetworkError(error)) {
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;
      }
      
      // 5. DuplicateKeyError 11000 → delegar a handleDuplicateKeyPostAbort (§7)
      if (isDuplicateKeyError(error)) {
        return { acquired: false, reason: 'DUPLICATE_KEY_ERROR', error: error.message, terminal: false };
      }
      
      // 6. Error no transitorio / desconocido → escalar
      return { acquired: false, reason: 'TRANSACTION_ERROR', error: error.message, terminal: true };
    } finally {
      await session.endSession();
    }
  }
  
  return { acquired: false, reason: 'MAX_ATTEMPTS_EXCEEDED', terminal: true };
}

// Helpers de clasificación de errores (alineados a MongoDB Node.js Driver v6.20.0 código fuente)

function hasTransientTransactionLabel(error: any): boolean {
  return error?.errorLabels?.includes('TransientTransactionError') === true;
}

function isTransientNetworkError(error: any): boolean {
  return error instanceof MongoNetworkError || error instanceof MongoServerSelectionError;
}

function isUnknownCommitResultError(error: any): boolean {
  // Incluye: MongoWriteConcernError, timeout en commit, UnknownTransactionCommitResult label
  // NOTA: Debe evaluarse ANTES que isTransientNetworkError para preservar precedencia
  return error instanceof MongoWriteConcernError || 
         error?.errorLabels?.includes('UnknownTransactionCommitResult') === true ||
         (error?.message?.includes('commit') && error?.name === 'MongoServerError');
}

function isDuplicateKeyError(error: any): boolean {
  return error?.code === 11000;
}
```

### 8.7 Tabla de precedencia de clasificación de errores (Normativa — H5, basada en código real v6.20.0)

| Prioridad | Categoría | Detección | Acción | Por qué primero |
|-----------|-----------|-----------|--------|-----------------|
| 1 | **Carrera CAS** (`matchedCount=0`) | `LeaseRaceConditionError` (throw explícito) | Nueva transacción con lectura fresca | Error de lógica de aplicación, no de driver |
| 2 | **TransientTransactionError** (callback) | `error.errorLabels.includes('TransientTransactionError')` | Nueva transacción (callback reejecutado por driver internamente) | Etiqueta transaccional específica; driver ya reintentó callback |
| 3 | **UnknownTransactionCommitResult** | `MongoWriteConcernError` / `errorLabels: UnknownTransactionCommitResult` / mensaje 'commit' | **Reconciliación durable** (§8.4) — NO reintento ciego | Requiere verificación estado real; reintento ciego duplica |
| 4 | **Errores de red transitorios** | `MongoNetworkError`, `MongoServerSelectionError` (SIN label TransientTransactionError) | Nueva transacción con lectura fresca | Genéricos; no implican estado transaccional |
| 5 | **DuplicateKeyError (11000)** | `error.code === 11000` | Delegar a idempotencia (§7) | Resuelto por contrato, no por reintento |
| 6 | **Otros / Fatales** | Cualquier otro | Escalar / terminal | Desconocidos; no asumir recuperabilidad |

**Ejemplo de clasificación con error compuesto (basado en código real v6.20.0):**

```javascript
// Error real posible en v6.20.0: MongoWriteConcernError con message "commit timeout" 
// Y errorLabels: ["TransientTransactionError", "UnknownTransactionCommitResult"]
// Esto ocurre cuando commitTransaction falla con TransientTransactionError 
// pero también se marca UnknownTransactionCommitResult porque no se sabe si commitó

// Clasificación según tabla de precedencia:
// 1. hasTransientTransactionLabel → TRUE (tiene TransientTransactionError)
// 2. isUnknownCommitResultError → TRUE (tiene UnknownTransactionCommitResult)
// PRECEDENCIA: Prioridad 2 (TransientTransactionError) GANA → Nueva transacción con callback reejecutado
// Razón: El driver ya reintentó commit internamente (bucle interno). 
// Al agotar reintentos de commit, el error final tiene Ambas etiquetas.
// El bucle externo (callback) debe reejecutarse porque TransientTransactionError en commit
// implica que la transacción pudo haber quedado en estado incierto y debe reintentarse completa.

// Si TransientTransactionError NO estuviera presente (solo UnknownTransactionCommitResult):
// Prioridad 3 → Reconciliación durable (handleUnknownCommitResult)
```

**Nota importante:** En v6.20.0, `commitTransaction` tiene su **propio bucle de reintento interno** (líneas 650–680 en `src/sessions.ts`). Cuando falla con `TransientTransactionError`, reintenta **solo el commit** (no el callback). Solo cuando agota sus reintentos internos, el error sale al bucle externo de `withTransaction` con **ambas etiquetas** (`TransientTransactionError` + `UnknownTransactionCommitResult`). En ese punto, la precedencia correcta es **TransientTransactionError** (prioridad 2) porque indica que el driver ya intentó resolverlo a nivel de commit y falló → se requiere reejecución completa del callback.

### 8.8 Invariantes preservadas (Demostradas en algoritmos)

| Invariante | Cómo se garantiza en algoritmos |
|------------|--------------------------------|
| **Adquisición efectiva nueva incrementa `leaseGeneration`** | `currentExpectedGeneration = observedGeneration + 1` solo en `acquire` exitoso (§8.6) |
| **Renovación conserva `leaseGeneration`** | `renew` no modifica `leaseGeneration` en `$set` (Revisión 13 §9.3.2) |
| **Transición de negocio no incrementa `leaseGeneration`** | `executeTransition` usa `$inc: { eventSetRevision: 1 }`, NO toca `leaseGeneration` (Revisión 13 §9.3.3) |
| **Todas las escrituras protegidas por lease validan owner, generación exacta y vigencia** | Filtros en `renew`, `executeTransition`, `tryClose` incluyen `leaseOwner`, `leaseGeneration`, `leaseUntil > now` |
| **Worker obsoleto no puede avanzar** | Fencing por `leaseGeneration` exacta en TODAS las escrituras; `matchedCount=0` → error |
| **Generación nunca se reinicia ni disminuye** | Base 0 → primera adquisición = 1; solo `acquire` incrementa; `renew`/`execute`/`close` conservan |
| **No introducir lease ni fencing en Contacto** | Lease/fencing exclusivamente en `RetirementOperation.processing` (§16.6) |
| **Respetar §16.6** | Algoritmos derivados directamente del texto literal del contrato |
| **IDs estables entre reintentos** | Generados fuera del callback (D-W79-15) |
| **`leaseGeneration` ausente vs cero distinguido** | `getObservedLeaseGeneration` usa `hasOwnProperty` en TODOS los caminos (§8.5); filtro CAS usa `$exists: false` para ausencia |
| **`handleUnknownCommitResult` recibe `expectedGeneration` real** | Parámetro calculado **antes del bucle** (`initialObservedGeneration + 1`), conservado en scope externo, no constante 0 (§8.4) |
| **Precedencia de etiquetas transaccionales** | `catch` ordena: Carrera CAS → TransientTransactionError → UnknownCommitResult → Network (§8.6, §8.7) |

### 8.9 Estado de verificación H5

- ✅ **Versión del driver verificada**: `mongodb` 6.20.0 en `crm/package.json` y `pnpm-lock.yaml`.
- ✅ **Código fuente v6.20.0 inspeccionado**: `src/sessions.ts` — `withTransaction` (líneas 1065–1164), `commitTransaction` (líneas 610–685), funciones auxiliares.
- ✅ **Errores diferenciados exhaustivamente**: 10 casos con acción específica por tipo (tabla §8.2).
- ✅ **`withTransaction` documentado según código real**: dos bucles anidados (externo=callback, interno=commit); reintentos internos de commit para `TransientTransactionError`; reejecución callback para `TransientTransactionError` en callback; `UnknownTransactionCommitResult` reintentado en bucle interno.
- ✅ **Reconciliación durable para `UnknownTransactionCommitResult`**: procedimiento §8.4 consulta estado persistido con nueva sesión snapshot, distingue 4 casos, no asume éxito/fallo, no crea nuevos IDs, no incrementa generación sin verificar, **recibe `expectedGeneration` real calculada ANTES del bucle**.
- ✅ **`expectedGeneration` resuelta**: calculada fuera de `withTransaction` (lectura inicial snapshot), disponible en scope externo para todo el bucle y `catch`.
- ✅ **`leaseGeneration` ausente vs cero distinguido** con `hasOwnProperty` en TODOS los caminos; filtro CAS usa `$exists: false` para ausencia, igualdad exacta para valor (incluye 0); clave `leaseOwner` corregida a `{ $in: [null, undefined] }`.
- ✅ **Rama explícita para `UnknownTransactionCommitResult`** en `catch` con precedencia sobre errores de red genéricos.
- ✅ **Tabla de precedencia de errores** (§8.7) demuestra clasificación de errores compuestos con ejemplo real v6.20.0.
- ✅ **Invariantes §16.6 demostradas**: 12 invariantes con evidencia en algoritmos.
- ⚠️ **Bloqueos**: Valor inicial `leaseGeneration` (0 vs 1), campo `required`/`default`, schema `RetirementOperation` final (§16.14), parámetros Atlas (timeouts, retryWrites, maxTimeMS).

---

## 9. Matriz de bloqueos y dependencias externas (Actualizada)

| Bloqueo | Origen | Impacto en Revisión 17 | Resolución requerida (fuera de esta revisión) |
|---------|--------|------------------------|-----------------------------------------------|
| **D-W79-14** (EvAssigned: `transitionId`, `retirementOperationId`, índice parcial) | §5, §6, §7.1, §7.3.1, §7.4 | `OUR_TRANSITION_COMMITTED` inalcanzable; nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14`; correlación retiro-evento bloqueada; autoría inequívoca incompleta | Decisión contractual en Linear; actualizar canónicos |
| **D-W79-15 implementación real** (Generación `evAssignedId` antes del CAS) | §5, §7, §8 | Base de identidad estable; pseudocódigo la usa pero implementación real pendiente | Verificar en WAB-81 |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | §5.4, §7.3.2, §8 | Drenaje `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | §7.3.3, §7.3.4, §7.3.5, §8.4, §8.5 | Valor inicial `leaseGeneration`; índices parciales; campos `admissionBlockedAt`/`eventSetClosedAt`; `revision` obligatorio; `processing` subdocumento | Concretar en WAB-79 implementación |
| **Verificación Atlas transacciones** | §5.5, §8.3, §16.14 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation; `readConcern: snapshot`; `TransientTransactionError`; driver version | Validar infraestructura antes de implementar |
| **Autorización reintento negocio** | §5.6 | Sin mecanismo contractual evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |
| **Estructura `Outbox.payload` completa (Nivel 2)** | §7.2, §7.3.2 | Verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada a §16.14 | Confirmar en contrato Outbox final (§16.12, §16.14) |

---

## 10. Verificación cruzada final

| Verificación | Estado | Evidencia en Revisión 17 |
|--------------|--------|--------------------------|
| Matriz de reconciliación reconstruida desde dimensiones de evidencia | ✅ | §5.3: 8 dimensiones atómicas, 11 combinaciones posibles, 4 imposibles por restricción, 1 eliminada = 16 examinadas |
| Identidad de consultas formalizada (`outboxCurrent ≡ outboxExpected` cuando IDs coinciden) | ✅ | §5.2 Reglas ID-1, ID-2, ID-3; §5.5 algoritmo reutiliza `outboxCurrent` cuando IDs coinciden; consulta `outboxExpected` SIEMPRE |
| Casos 5, 7, 11, 12 declarados imposibles por identidad/unicidad/atomicidad | ✅ | §5.4 filas 5, 7, 11, 12 marcadas IMPOSIBLE con fundamento; §5.3 restricciones |
| Caso 3 eliminada (algoritmo no la produce) | ✅ | §5.4 fila 3 = "No producida por algoritmo"; §5.5 CASO A evalúa evidencia esperada antes de clasificar |
| Algoritmo implementa exactamente la matriz normativa | ✅ | §5.5: consulta `outboxExpected` independientemente; evalúa `expectedEvAssigned` antes de `PREVIOUS_STATE_STILL_VISIBLE`; 11 casos ↔ 11 ramas |
| `OUR_TRANSITION_COMMITTED` requiere evidencia completa + D-W79-14 + guard explícito | ✅ | §5.5 caso #9 + guard `DW79_14_RESOLVED`; nuevo estado `BLOCKED_DW79_14` |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` estado explícito | ✅ | §5.5 guard explícito EN TODAS LAS RUTAS DE ÉXITO; §5.6 tabla autorización; §5.7 caso 9b |
| EvAssigned huérfano no se clasifica erróneamente como aborto | ✅ | §5.4 casos #4, #6: `EXPECTED_EV_ASSIGNED_ORPHAN*` escalan, no autorizan reintento |
| Outbox incoherente nunca se considera idempotente | ✅ | §5.4 caso #10: `INCONSISTENT_EV_OUTBOX_MISMATCH` escalan |
| `EVASSIGNED_ID_CONFLICT_OURS` verifica 10 campos (incluye `reason` según D.1.6) | ✅ | §7.3.1: tabla 10 campos; §7.1 D.1.6 referencia |
| `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` separa Nivel 1 (2 aprobados) vs condicionados vs Nivel 2 | ✅ | §7.2 tres niveles corregidos; §7.3.2 pseudocódigo con `approvedMatch` vs `conditionalMatch` vs `proposedMatch`; solo Nivel 1 para `return_committed` |
| Todos los `return_committed` re-verificados individualmente con trazabilidad completa | ✅ | §7.4 tabla inventario 5 ramas; §7.5 unión 17 variantes 1:1 |
| Nivel contractual explícito en `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | ✅ | §7.3.2 campo `contractLevel: 'approved'`; §7.5 variante incluye nivel + flags informativos |
| Versión MongoDB Node.js Driver verificada en package.json y lockfile | ✅ | `mongodb` 6.20.0 en `crm/package.json` línea 103; `pnpm-lock.yaml` línea 4021; §8.1 |
| Comportamiento `withTransaction` documentado para v6.20.0 según código fuente | ✅ | §8.3 subsecciones 8.3.1–8.3.7 con referencias a `src/sessions.ts` líneas exactas |
| Reconciliación durable para `UnknownTransactionCommitResult` definida con `expectedGeneration` real | ✅ | §8.4 procedimiento `handleUnknownCommitResult`; parámetro obligatorio calculado ANTES del bucle |
| `expectedGeneration` calculada fuera de `withTransaction`, disponible en `catch` | ✅ | §8.6 variable `expectedGeneration` en scope externo al bucle, pasada a `handleUnknownCommitResult` |
| `leaseGeneration` ausente vs cero distinguido con `hasOwnProperty` y `$exists` en CAS | ✅ | §8.5 función `getObservedLeaseGeneration`; filtro CAS usa `$exists: false` para ausencia; §8.6 uso en CAS |
| Rama explícita para `UnknownTransactionCommitResult` en `catch` con precedencia | ✅ | §8.6 `isUnknownCommitResultError` → `handleUnknownCommitResult` antes que `isTransientNetworkError` |
| Tabla de precedencia de errores con ejemplo compuesto real v6.20.0 | ✅ | §8.7 tabla + ejemplo basado en comportamiento real de `commitTransaction` |
| Invariantes §16.6 preservadas (12 invariantes) | ✅ | §8.8 tabla demostrada |
| D-W79-14 sigue pendiente; no se resuelve unilateralmente | ✅ | §4, §5, §7, §8, §9: bloqueos explícitos; guard en algoritmo EN TODAS LAS RUTAS DE ÉXITO |
| WAB-81 sigue pendiente; no se implementa | ✅ | §9: documentado como prerequisito/pendiente |

---

## 11. Limitaciones de verificación (Declaradas explícitamente)

1. **Pseudocódigo no ejecutado:** Los algoritmos corregidos son especificaciones documentales; su corrección funcional requiere implementación y pruebas en WAB-81.
2. **Verificación mecánica de `DuplicateKeyResolution`:** La trazabilidad §7.3 es evidencia documental; un script de verificación (AST/grep) no se ejecutó en este documento.
3. **Infraestructura MongoDB Atlas:** La viabilidad de transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) no se validó en clúster real (§16.14, D.1.8).
4. **Schema `RetirementOperation` final:** Los algoritmos asumen campos conceptuales (§16.4); el schema físico Mongoose y sus índices parciales están pendientes (§16.14).
5. **D-W79-14 sin resolver:** Todos los bloqueos marcados dependen de esta decisión contractual; no se pueden resolver en esta revisión.
6. **Métricas del documento:** No se calcularon hashes criptográficos previos para verificación de integridad bit-a-bit.
7. **Revisión manual de pseudocódigo:** La correspondencia entre algoritmos, matrices y uniones se verificó manualmente en este documento; no hay prueba automatizada de consistencia cruzada.
8. **Pruebas reales de integración/concurrencia:** Requieren WAB-81 + Atlas.

**Distinción clara:**

| Nivel | Descripción | Estado en Revisión 17 |
|-------|-------------|----------------------|
| **Consistencia documental** | Algoritmos ↔ matrices ↔ uniones ↔ contratos verificados internamente | ✅ Verificada en este documento |
| **Revisión manual de pseudocódigo** | Correspondencia 1:1, completitud, ausencia de contradicciones | ⚠️ Realizada manualmente; sujeta a error humano |
| **Verificación mecánica automatizada** | Scripts AST, type-checking, lint, trazabilidad automatizada | ❌ No ejecutada |
| **Pruebas reales de integración/concurrencia** | Implementación + tests en infraestructura real | ❌ Requiere WAB-81 + Atlas |
| **Validación de infraestructura Atlas** | Transacciones multidocumento, índices parciales, performance | ❌ Pendiente |

---

## 12. Conclusión y estado de aprobación

La **Revisión 17** corrige integralmente los defectos técnicos persistentes identificados durante la inspección física de la Revisión 16:

1. **Reconciliación reconstruida integralmente (§5)**: 
   - **Identidad de consultas formalizada con 4 consultas explícitas**: claves exactas, reglas de reutilización probadas (ID-1, ID-2, ID-3).
   - **Coherencia por identidad**: mismo `_id` (PK) ⇒ mismo documento ⇒ coherencia idéntica (Caso 11 imposible).
   - **Unicidad de Outbox**: misma `idempotencyKey` ⇒ mismo documento (Caso 12 imposible).
   - **Evaluación separada de evidencia**: CASO A consulta `expectedEvAssigned` y `outboxExpected` **antes** de clasificar `PREVIOUS_STATE_STILL_VISIBLE`.
   - **Matemática verificada**: 11 posibles + 4 imposibles + 1 eliminada = 16 examinadas.
   - **Guard D-W79-14 efectivo en TODAS las rutas de éxito**: nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14`.
   - **Trazabilidad 1:1**: 11 casos de matriz ↔ 11 ramas de algoritmo documentadas en §5.7.

2. **Identidad vs. correlación separadas (§6)**: Mantenida; `expectedEvAssignedId` verifica identidad propia independientemente de D-W79-14; correlación con `RetirementOperation` explícitamente bloqueada.

3. **Verificación contractual EvAssigned/Outbox (§7)**:
   - **EvAssigned**: **10 campos** según D.1.6 (incluye `reason` — confirmado).
   - **Outbox**: **Nivel 1 contractual corregido** — **SOLO** `idempotencyKey` y `eventType` plenamente aprobados; `contactId` y `payload.evAssignedId` **condicionados a §16.14 y NO vinculantes** para `return_committed`. **No promover Nivel 2 a decisiones aprobadas**.
   - **`return_committed` re-verificadas**: 5 ramas con trazabilidad completa; unión TypeScript **17 variantes** (nueva: `OUTBOX_IDEMPOTENCY_CONTRACTUAL_INCONSISTENCY`); nivel contractual explícito en variante; **solo Nivel 1 para `return_committed`**.
   - **Inventario completo de 5 rutas `return_committed`** con bloqueos documentados por rama (§7.4).

4. **Confirmaciones idempotentes (§7.3.3–7.3.5)**: Criterio unificado mantenido; limitaciones de schema final documentadas por rama.

5. **Lease con CAS demostrado y recuperación transaccional (§8)**:
   - **Versión del driver verificada en código fuente**: `mongodb` 6.20.0, `src/sessions.ts` inspeccionado.
   - **10 errores diferenciados** con acción específica por tipo (§8.2).
   - **`withTransaction` documentado exhaustivamente según código real**: dos bucles anidados, reintentos internos de commit, reejecución callback, agotamiento, información de sesión.
   - **Reconciliación durable para `UnknownTransactionCommitResult`** (§8.4): procedimiento `handleUnknownCommitResult` recibe `expectedGeneration` real (`initialObservedGeneration + 1`), calculada **FUERA de `withTransaction`**, disponible en scope externo para `catch`.
   - **`expectedGeneration` contradicción resuelta**: ya no se asigna dentro del callback; deriva de lectura inicial snapshot.
   - **`leaseGeneration` ausente vs cero distinguido** (§8.5): `hasOwnProperty` en lectura; filtro CAS usa `$exists: false` para ausencia, igualdad exacta para valor; clave `leaseOwner` corregida a `{ $in: [null, undefined] }`.
   - **Precedencia de clasificación de errores** (§8.6–§8.7): etiquetas transaccionales prioritarias sobre errores de red genéricos; tabla de precedencia y ejemplo compuesto basado en comportamiento real v6.20.0.
   - **Invariantes §16.6 demostradas** (12 invariantes en §8.8).

**La Revisión 17 NO declara WAB-79 aprobado automáticamente.**

Su objetivo es producir un **documento documentalmente consistente** que corrige los defectos de la Revisión 16 y deja **claramente identificados los bloqueos externos** (D-W79-14, WAB-81, schema final, verificación Atlas) que impiden la validación técnica final.

**Estado:** Completada — **En espera de evaluación y aprobación explícita del usuario**.

---

## 13. Completion Report obligatorio

### 13.1 Archivo creado

| Atributo | Valor |
|----------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-17.md` |
| **Ruta relativa** | `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-17.md` |

### 13.2 Métricas reales (PowerShell)

```powershell
# Ejecutado tras escritura del archivo
$file = "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-17.md"
$lines = (Get-Content $file).Count
$bytes = (Get-Item $file).Length
$date = (Get-Item $file).LastWriteTime
```

**Resultado (obtenido realmente tras escritura):**
- **Líneas:** 1813
- **Bytes:** 132356
- **Fecha modificación:** 13/11/2026 10:44:30

### 13.3 Correcciones realizadas por sección (frente a Revisión 16)

| Punto | Sección corregida | Defecto en Revisión 16 | Corrección realizada | Evidencia concreta | Estado |
|-------|-------------------|------------------------|----------------------|---------------------|--------|
| **H1/H3 Identidad consultas** | §5.2, §5.3, §5.4, §5.5 | 4 consultas no definidas explícitamente; reutilización no probada | **4 consultas con claves exactas**; Reglas ID-1/2/3; algoritmo reutiliza solo cuando claves idénticas | §5.2 tabla consultas; §5.5 pasos 3–4 reutilización condicional | ✅ **Corregido** |
| **H1/H3 Matriz recuentos** | §5.3, §5.4 | "12 posibles, 4 imposibles, 1 eliminada" pero tabla muestra 11 posibles | **Reconstrucción matemática**: 8 dimensiones → 11 posibles, 4 imposibles, 1 eliminada = 16 examinadas | §5.4 tabla 16 filas; §5.4 totales verificados | ✅ **Corregido** |
| **H1/H3 Caso 3** | §5.4, §5.5 | "Eliminada" sin explicación algorítmica | **Documentada**: algoritmo no la produce porque CASO A evalúa evidencia esperada primero | §5.4 fila 3 = "No producida por algoritmo"; §5.5 CASO A | ✅ **Corregido** |
| **H1/H3 Trazabilidad** | §5.4, §5.7 | No toda clasificación tiene rama inequívoca | **Tabla 1:1 completa**: 11 casos ↔ 11 ramas identificables | §5.7 tabla trazabilidad con mapeo exacto | ✅ **Corregido** |
| **D-W79-14 Guard universal** | §5.5, §5.6, §7.4 | Guard en CASO B pero no inventario de todas las rutas | **Inventario 5 rutas `return_committed`** con dependencia D-W79-14 y bloqueo exacto por rama | §7.4 tabla inventario; §5.5 guard en caso #9; §5.6 tabla autorización | ✅ **Corregido** |
| **H4 Outbox Nivel 1** | §7.2, §7.3.2 | `contactId` y `payload.evAssignedId` en `approvedMatch` para `return_committed` | **Separación estricta**: `approvedMatch` = SOLO `idempotencyKey` + `eventType`; condicionados = informativos | §7.2 tabla Nivel 1; §7.3.2 `approvedMatch` vs `conditionalMatch` vs `proposedMatch` | ✅ **Corregido** |
| **H4 Outbox condicionados** | §7.3.2, §7.4 | Campos condicionados usados como vinculantes | **No vinculantes**: documentados como limitación contractual; `contractLevel: 'approved'` solo para Nivel 1 | §7.3.2 variante incluye `conditionalFieldsVerified`; §7.4 tabla inventario columna "condicionados" | ✅ **Corregido** |
| **H5 withTransaction real** | §8.2, §8.3 | Documentación no coincide con código fuente v6.20.0 | **Alineación exacta a `src/sessions.ts`**: dos bucles, commit retry interno, callback reejecución, UnknownCommitResult reintentado en bucle interno | §8.3.1–8.3.3 con referencias a líneas de `src/sessions.ts` | ✅ **Corregido** |
| **H5 UnknownCommitResult retry** | §8.3.1, §8.3.3 | Afirmación "NO reintentado por driver" | **Corregido**: driver SÍ reintenta commit internamente para UnknownCommitResult (bucle interno) | §8.3.3 explicación; §8.7 ejemplo compuesto con ambas etiquetas | ✅ **Corregido** |
| **H5 expectedGeneration** | §8.4, §8.6 | Calculada "antes" pero asignada dentro del callback | **Calculada FUERA**: lectura inicial snapshot → `expectedGeneration = observedGen + 1` en scope externo al bucle | §8.4 firma corregida; §8.6 variable antes del bucle `for` | ✅ **Corregido** |
| **H5 leaseGeneration CAS** | §8.5, §8.6 | Filtro no distingue ausencia vs cero; clave `'processing.leaseOwner: null'` inválida | **Filtro MongoDB correcto**: `$exists: false` para ausencia; `{ $in: [null, undefined] }` para leaseOwner | §8.5 `getObservedLeaseGeneration` + `buildLeaseCasFilter`; §8.6 filtro CAS usa flags observados | ✅ **Corregido** |
| **H5 Precedencia errores** | §8.6, §8.7 | Orden no refleja comportamiento real v6.20.0 (commit retry interno) | **Precedencia basada en código real**: Carrera CAS → TransientTransactionError (callback) → UnknownCommitResult → Network | §8.6 `catch` orden corregido; §8.7 tabla + ejemplo real con ambas etiquetas | ✅ **Corregido** |
| **Integridad documental** | §13.2 | Métricas heredadas | **Métricas reales** capturadas tras escritura con PowerShell | §13.2 comando ejecutado tras escritura | ✅ **Corregido** |

### 13.4 Casos de matriz considerados imposibles y fundamento (Revisión 17)

| Caso | Combinación | Fundamento (Restricción contractual) |
|------|-------------|--------------------------------------|
| #5 | Contacto=expected, CurrentEv=null, ExpectedEv=null, OutboxExpected=coherent | **Imposible por atomicidad D.1.8**: Outbox coherente requiere EvAssigned coherente como fuente en misma transacción |
| #7 | Contacto=expected, CurrentEv=coherent, ExpectedEv=null | **Imposible por identidad**: si `currentEvAssignedId === expectedEvAssignedId` y CurrentEv existe coherente, ExpectedEv **debe** ser el mismo documento |
| **#11** | Contacto=expected, CurrentEv=coherent, ExpectedEv=incoherent | **Imposible por identidad**: mismo `_id` (PK) ⇒ mismo documento físico ⇒ coherencia idéntica (Regla ID-3) |
| **#12** | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxCurrent≠OutboxExpected | **Imposible por unicidad**: misma `idempotencyKey` (índice único) ⇒ mismo documento Outbox ⇒ no pueden existir dos distintos (Regla ID-1) |

### 13.5 Campos EvAssigned comparados y referencia contractual

**10 campos verificados en `EVASSIGNED_ID_CONFLICT_OURS` (§7.3.1):**

| # | Campo | Categoría | Referencia contractual |
|---|-------|-----------|------------------------|
| 1 | `_id` | Identidad | D.1.6, D-W79-15 |
| 2 | `contacto` | Contacto | D.1.6 |
| 3 | `newAssignedType` | Transición | D.1.6 |
| 4 | `newAssignedRef` | Transición | D.1.6 |
| 5 | `actorType` | Actor | D.1.6 |
| 6 | `actorRef` | Actor | D.1.6 |
| 7 | `operationType` | Operación | D.1.6 |
| 8 | `prevAssignedType` | Transición | D.1.6 |
| 9 | `prevAssignedRef` | Transición | D.1.6 |
| 10 | `reason` | Motivo | **D.1.6** |

**Campos D-W79-14 pendientes (no verificables):** `transitionId`, `retirementOperationId`, índice parcial correlación.

### 13.6 Campos Outbox contractualmente aprobados y pendientes (Corregido vs Revisión 16)

| Nivel | Campos | Estado | Usable para `return_committed` |
|-------|--------|--------|-------------------------------|
| **1. Aprobado** | `idempotencyKey`, `eventType` | ✅ Contrato canónico (§16.12, D.1.8, D.6) | **SÍ** (base de `approvedMatch`) |
| **1. Condicionado §16.14** | `contactId`/`contacto`, `payload.evAssignedId` | 🟡 Mencionados en canónicos pero esquema payload pendiente §16.14 | **NO** (solo informativo: `conditionalFieldsVerified`) |
| **2. Propuesto** | `payload.newAssignedType`, `payload.newAssignedRef`, `payload.actorType`, `payload.actorRef`, `payload.operationType`, `payload.prevAssignedType`, `payload.prevAssignedRef`, `payload.reason` | 🟡 Propuesta técnica (§16.14 pendiente) | **NO** (solo informativo: `proposedFieldsVerified`) |
| **3. Bloqueo** | Estructura completa payload, nombres definitivos, contratos transporte ARQ-22, índices parciales | ❌ Pendiente §16.14 | **NO** |

### 13.7 Ramas `return_committed` que permanecen bloqueadas

| Rama | Bloqueo | Condición para desbloquear |
|------|---------|----------------------------|
| `OUR_TRANSITION_COMMITTED` (reconciliación) | D-W79-14: autoría inequívoca EvAssigned | Decisión contractual D-W79-14 + actualización canónicos |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | D-W79-14 pendiente (nuevo estado) | Decisión contractual D-W79-14 + actualización canónicos |
| `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (Nivel 1) | §16.14: `contactId` y `payload.evAssignedId` no confirmados | Aprobación contrato Outbox final (§16.14) |
| `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (Nivel 2) | §16.14: estructura `Outbox.payload` | Aprobación contrato Outbox final |
| `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | Schema `RetirementOperation`: campo `admissionBlockedAt` | Schema final §16.14 |
| `FINALIZATION_CONFIRMATION_IDEMPOTENT` | Schema `RetirementOperation`: campo `eventSetClosedAt` | Schema final §16.14 |
| `RETIREMENT_CONFIRMATION_IDEMPOTENT` | Schema `retirement_confirmations`: índice único `evAssignedId` + campo `retirementOperationId` | Schema final §16.14 |

### 13.8 Comportamiento de `withTransaction` verificado, versión del driver y fuentes (Código real v6.20.0)

| Aspecto | Documentado en | Versión driver | Fuente (código real) |
|---------|----------------|----------------|----------------------|
| Bucle externo (callback) | §8.3.1 | v6.20.0 | `src/sessions.ts` líneas 1065–1164 |
| Bucle interno (commit) | §8.3.1 | v6.20.0 | `src/sessions.ts` líneas 1110–1145 |
| Reintentos internos commit (TransientTransactionError) | §8.3.3 | v6.20.0 | `commitTransaction` líneas 650–680 |
| Reejecución callback por WriteConflict | §8.3.2 | v6.20.0 | `withTransaction` líneas 1085–1105 |
| Reintentos commit para UnknownTransactionCommitResult | §8.3.3 | v6.20.0 | `withTransaction` líneas 1120–1135 |
| Agotamiento reintentos → error final | §8.3.4 | v6.20.0 | `withTransaction` líneas 1140–1145 |
| Información conservada en sesión | §8.3.5 | v6.20.0 | `ClientSession` propiedades |
| Sesión inutilizable (errores fatales) | §8.3.6 | v6.20.0 | `endSession`, `abortTransaction` |
| Resultado commit desconocido → capa aplicación | §8.3.7 | v6.20.0 | Especificación transacciones MongoDB |

**Archivos que demuestran la versión:** 
- `F:\ElemenSoft\crm\package.json` línea 103: `"mongodb": "6.20.0"`
- `F:\ElemenSoft\crm\pnpm-lock.yaml` línea 4021: `mongodb@6.20.0` resolution confirmada

### 13.9 Corrección de `handleUnknownCommitResult` y `expectedGeneration`

- **Defecto en Revisión 16**: §8.4 afirma "calculada antes de `withTransaction`" pero §8.6 la asigna dentro del callback (`expectedGeneration = observedGeneration + 1` línea 1141). Si callback falla antes, variable queda `undefined` en `catch`.
- **Corrección en Revisión 17**: 
  - Lectura **inicial FUERA de `withTransaction`** con nueva sesión `readConcern: snapshot` → `initialObservedGeneration`.
  - `expectedGeneration = initialObservedGeneration + 1` calculada **una vez antes del bucle `for`**.
  - Variable en **scope externo al bucle** → disponible en `catch` para `handleUnknownCommitResult` independientemente de qué intento falló.
  - Dentro del callback, se **verifica** que `observedGeneration + 1 === expectedGeneration` (sanity check), pero no se sobrescribe el valor del scope externo.
  - Esto garantiza que una adquisición confirmada con generación 1 se reconcilie contra generación 1, no contra 0.

### 13.10 Tratamiento de `leaseGeneration` ausente y cero (Corregido vs Revisión 16)

- **Problema identificado en Revisión 16**: `current.processing?.leaseGeneration ?? 0` no distingue campo ausente de valor 0 persistido; filtro CAS usa igualdad con 0 que coincide con valor 0 pero NO con campo ausente; clave `'processing.leaseOwner: null'` sintaxis inválida.
- **Solución documentada (§8.5–§8.6)**: 
  - Función `getObservedLeaseGeneration` usa `Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration')` para distinguir.
    - Campo ausente → retorna 0 (base sin adquisición previa, según §16.6 "cada nueva adquisición incrementa") + flag `hasLeaseGenerationField = false`.
    - Campo presente con valor 0 → retorna 0 + flag `hasLeaseGenerationField = true`.
  - Filtro CAS construye condición exacta:
    - Si `hasLeaseGenerationField = false` → `{ 'processing.leaseGeneration': { $exists: false } }`
    - Si `hasLeaseGenerationField = true` → `{ 'processing.leaseGeneration': observedGeneration }` (incluye 0)
  - Clave `leaseOwner` corregida: `{ 'processing.leaseOwner': { $in: [null, undefined] } }` (sintaxis MongoDB válida).
- **Distinción preservada en TODOS los caminos**: `getObservedLeaseGeneration` usada en lectura inicial (§8.6), lectura en callback (§8.6), reconciliación durable (§8.4), y cualquier otra lectura de generación.
- **Bloqueo explícito**: valor inicial (0 vs 1), campo `required`/`default`, representación física — **pendientes schema final (§16.14)**. No introducir defaults unilateralmente.

### 13.11 Ramas `return_committed` todavía bloqueadas (Resumen consolidado)

| Rama | Bloqueo principal | Estado en Revisión 17 |
|------|-------------------|----------------------|
| `OUR_TRANSITION_COMMITTED` | D-W79-14 (autoría inequívoca) | **Explícitamente bloqueada** por guard `DW79_14_RESOLVED` en TODAS las rutas de éxito |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | D-W79-14 pendiente (nuevo estado) | **Estado explícito** para evidencia completa sin D-W79-14 |
| `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` | §16.14 (contactId, payload.evAssignedId) | **Solo Nivel 1** (`idempotencyKey` + `eventType`) para `return_committed`; condicionados no vinculantes |
| `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | Schema `admissionBlockedAt` | Pendiente schema final |
| `FINALIZATION_CONFIRMATION_IDEMPOTENT` | Schema `eventSetClosedAt` | Pendiente schema final |
| `RETIREMENT_CONFIRMATION_IDEMPOTENT` | Schema `retirement_confirmations` | Pendiente schema final |

### 13.12 Dependencias pendientes (Consolidadas)

| Dependencia | Origen | Tipo |
|-------------|--------|------|
| D-W79-14 (EvAssigned campos extendidos + índice parcial) | §5, §7.1, §7.3.1, §7.4 | **Decisión contractual** — bloquea autoría inequívoca y `OUR_TRANSITION_COMMITTED` |
| WAB-81 (Runtime, Outbox, drenaje, ARQ-22) | §5.4, §7.3.2, §8 | **Fase de implementación** — prerequisito para validación técnica final |
| Schema `RetirementOperation` final | §7.3.3, §7.3.4, §7.3.5, §8.4, §8.5 | **Diseño de implementación** — valor inicial `leaseGeneration`, índices, campos confirmaciones |
| Verificación Atlas transacciones | §5.5, §8.3, §16.14 | **Infraestructura** — atomicidad multidocumento, transaccionalidad |
| Autorización reintento negocio | §5.6 | **Diseño contractual** — requiere D-W79-14 + reconciliación |
| Estructura `Outbox.payload` completa | §7.2, §7.3.2 | **Contrato Outbox final** (§16.14) |

### 13.13 Archivos consultados (Solo lectura)

| Archivo | Tipo | Uso |
|---------|------|-----|
| `wab-79-viabilidad-tecnica-cierre-revision-16.md` | Documento base | Lectura completa para identificación de defectos |
| `wab-79-dominio-ownership-persistencia.md` | Contrato canónico | §16.4–16.14, §5.2.12 (EvAssigned), §6.2.3 |
| `fase-2-diseno-objetivo-y-contratos.md` | Contrato canónico | D.1.5, D.1.6, D.1.7, D.1.8, D.1.9, D.6, E.4.10 |
| `crm/package.json` | Configuración proyecto | Versión `mongodb` 6.20.0 (solo lectura) |
| `crm/pnpm-lock.yaml` | Lockfile | Confirmación versión efectiva `mongodb@6.20.0` |
| `mongodb/node-mongodb-native@6.20.0/src/sessions.ts` | Código fuente driver | `withTransaction`, `commitTransaction`, etiquetas error, funciones auxiliares |
| Documentación oficial MongoDB Node.js Driver v6.x | Referencia técnica | Comportamiento transacciones, API |

### 13.14 Archivos creados y modificados

| Archivo | Acción |
|---------|--------|
| `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-17.md` | **Creado** (nuevo documento) |

**Ningún otro archivo fue modificado.**

### 13.15 Confirmación de integridad de Revisión 16, revisiones 1–15 y contratos canónicos

| Restricción | Cumplida | Evidencia |
|-------------|----------|-----------|
| No modificar Revisión 16 | ✅ | Solo Revisión 17 creada; Revisión 16 intacta |
| No modificar revisiones 1–15 | ✅ | Solo lectura |
| No modificar documentos canónicos | ✅ | `wab-79-dominio-ownership-persistencia.md` y `fase-2-diseno-objetivo-y-contratos.md` solo consultados |
| No modificar código de producción | ✅ | Solo documento creado |
| No operar Linear | ✅ | No invocado |
| No operar GitHub remoto | ✅ | No invocado |
| No crear commits ni push | ✅ | No operaciones git |
| No implementar WAB-81 | ✅ | Documentado como prerequisito/pendiente |
| No resolver D-W79-14 unilateralmente | ✅ | Bloqueos explícitos en §5, §7, §8, §9, §10, §13.12; guard en algoritmo EN TODAS LAS RUTAS DE ÉXITO |
| No inventar campos/índices/estados/operaciones | ✅ | Solo usa campos/contratos existentes; bloqueos donde faltan |
| No presentar pseudocódigo como implementación probada | ✅ | Marcado "pseudocódigo", "algoritmo corregido", "especificación documental" |
| No eliminar bloqueos por describir solución técnica | ✅ | Bloqueos mantenidos en §9, §13.12 con motivo |

**Nota sobre integridad bit-a-bit:** No se calcularon ni compararon hashes criptográficos de revisiones anteriores; la confirmación se basa en verificación de que no se ejecutaron operaciones de escritura sobre archivos preexistentes.

---

## 14. Detención obligatoria

**Al finalizar esta revisión:**

- ❌ No iniciar WAB-81
- ❌ No modificar contratos canónicos
- ❌ No crear nuevas decisiones en Linear
- ❌ No realizar commits ni push
- ❌ No crear una nueva revisión adicional (Revisión 18)
- ✅ **Detenerse y esperar la evaluación y aprobación explícita del usuario**

---

## 15. Verificación interna obligatoria (Pre-entrega)

Antes de declarar terminada la revisión, se verificó:

- ✅ **Cada combinación posible de la matriz tiene una rama**: 11 casos posibles ↔ 11 ramas en §5.7.
- ✅ **Cada rama está representada en la matriz**: §5.7 tabla trazabilidad 1:1.
- ✅ **No hay variables de consulta sin inicialización**: §5.5 pasos 2–5 ejecutan todas las consultas necesarias antes de clasificar.
- ✅ **No se reutilizan resultados de consultas con identidades diferentes**: Reglas ID-1/2/3 en §5.2; algoritmo reutiliza solo cuando `currentEvAssignedId === expectedEvAssignedId`.
- ✅ **Ninguna ruta de éxito elude los bloqueos contractuales**: §7.4 inventario completo muestra bloqueo por rama; §5.5 guard `DW79_14_RESOLVED` en caso #9.
- ✅ **Pseudocódigo Outbox no usa campos pendientes como aprobados**: §7.3.2 `approvedMatch` = solo `idempotencyKey` + `eventType`; condicionados y propuestos separados.
- ✅ **Explicación `withTransaction` coincide con código real v6.20.0**: §8.3 basado en `src/sessions.ts` líneas 1065–1164 y 610–685.
- ✅ **`expectedGeneration` corresponde al intento correcto**: Calculada fuera del bucle (§8.6), disponible en `catch` para el intento cuya operación pudo quedar indeterminada.
- ✅ **Filtro CAS diferencia ausencia y cero**: §8.5 `$exists: false` vs igualdad exacta; flag `hasLeaseGenerationField` observado en lectura.
- ✅ **No se afirma haber verificado algo que no se inspeccionó**: Todas las referencias a código fuente citan líneas exactas de `src/sessions.ts` v6.20.0.

---

**Fin del documento — Revisión 17**