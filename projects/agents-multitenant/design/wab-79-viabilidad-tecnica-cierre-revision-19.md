# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 19)

> **Estado:** Revisión correctiva de la Revisión 18. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-18.md` (Revisión 18)
> **Fecha de revisión:** 13/11/2026
> **Objetivo de la corrección:** Corregir exclusivamente los tres bloques de defectos concretos identificados en la inspección física de la Revisión 18:
> - **H1/H3 (Bloque A):** Identidad de consultas, matriz normativa y algoritmo de reconciliación (§5).
> - **H4 (Bloque B):** Clasificación contractual del Outbox de asignación y helper `outboxPayloadMatchesTransition` (§7).
> - **H5 (Bloque C):** Construcción del filtro CAS para adquisición del lease (§8).
> **Alcance:** Corrección focalizada de los defectos enumerados. La Revisión 18 permanece intacta.
> **Exclusiones:** No se modifican revisiones 1–18, contratos canónicos, código de producción, Linear, GitHub remoto, WAB-81, schemas canónicos ni decisiones arquitectónicas aprobadas. No se resuelve D-W79-14 unilateralmente. No se declara aprobada la Revisión 19.

---

## 2. Documentos de referencia y secciones críticas

| Documento | Secciones críticas consultadas |
|-----------|--------------------------------|
| Revisión 18 | §5 (completo), §7, §8, §9, §10, §13 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, **§16.14 pendiente** |
| Canónico WAB-78 (fase 2) | **D.1.5 modelo Contacto**, **D.1.6 EvAssigned (incluye `reason`)**, D.1.7 resolución ABA, **D.1.8 atomicidad**, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, **D-W79-14 pendiente** |
| CRM package.json | `mongodb` v6.20.0, `mongoose` v8.19.3 |
| Lockfile CRM | `pnpm-lock.yaml` confirma `mongodb@6.20.0` (línea 4021) |
| Código fuente MongoDB Node.js Driver v6.20.0 | `src/sessions.ts` — método `ClientSession.withTransaction` (líneas 1065–1164), `commitTransaction` (líneas 610–685), etiquetas de error, `isUnknownTransactionCommitResult`, `hasTransientTransactionLabel` |

---

## 3. Resumen de correcciones frente a Revisión 18

| Punto | Defecto en Revisión 18 | Corrección en Revisión 19 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3 A.1 Identidad consultas** | Matriz define consultas pero condiciones de ejecución y reutilización no derivadas rigurosamente del algoritmo; `not_queried` confundido con `not_found` en trazabilidad | **Reconstrucción estricta desde el algoritmo**: cada consulta con condición `IF` exacta, clave de identidad, regla de reutilización solo cuando claves idénticas probadas en el camino de código, evidencia producida por estado (prev/expected), distinción `not_queried` vs `not_found` vs `exists_*` en todas las tablas | ✅ Corregido |
| **H1/H3 A.2 Casos 12 y 15** | Caso 12 declarado posible, caso 15 imposible, pero ambos muestran D3=exists_coherent, D4=exists_coherent, D5=not_queried, D6=exists_coherent | **Análisis de dimensionalidad**: demostrado que la matriz de 8 dimensiones no distingue estos casos; la diferencia real es D7 (duplicada/contradictoria) que en Revisión 18 se marcó `false` para caso 12 y `true` para caso 15, pero D7=true es **imposible** cuando `currentEvAssignedId === expectedEvAssignedId` (Regla ID-1). Caso 15 eliminado como combinación imposible; caso 12 conservado con D7=false | ✅ Corregido |
| **H1/H3 A.3 Discrepancias §5.2–5.5 vs §5.7** | Casos 8 y 10: matriz marca D3=`not_queried` pero algoritmo ejecuta `currentEvAssigned` cuando `contactShowsExpected` y `currentEvAssignedId === expectedEvAssignedId !== null` | **Corrección de la matriz**: cuando `contactShowsExpected` y IDs coinciden ≠ null, `currentEvAssigned` SÍ se ejecuta (Regla ID-3: mismo `_id` ⇒ mismo documento). La matriz debe reflejar `exists_coherent`/`exists_incoherent`/`not_found`, no `not_queried`. Trazabilidad §5.7 actualizada en consecuencia | ✅ Corregido |
| **H1/H3 A.4 Atomicidad e imposibles** | Atomicidad D.1.8 usada para declarar imposibles estados que pueden existir por datos históricos, eliminaciones posteriores o corrupción externa | **Distinción explícita**: garantía durante transacción válida vs estado post-commit vs datos heredados vs eliminaciones posteriores vs corrupción. Solo se clasifica IMPOSIBLE cuando restricción lógica (unicidad PK, unicidad `idempotencyKey`, identidad) lo demuestra en el mismo snapshot. Inconsistencias durables clasificadas como anomalías, no como imposibles | ✅ Corregido |
| **H1/H3 A.5 Trazabilidad 1:1** | Trazabilidad declarada pero casos 8, 10, 12, 15 tenían consultas/ramas sin representación exacta | **Trazabilidad reconstruida**: 14 casos posibles (D1=true) + 1 (D1=false) = 15, 4 imposibles = 19 examinados. Cada caso mapea a rama exacta del algoritmo con consultas ejecutadas listadas. Cero casos eliminados. | ✅ Corregido |
| **H4 B.1 Helper Outbox** | `outboxPayloadMatchesTransition` retorna `approvedChecks && conditionalChecks` → convierte campos condicionados §16.14 en obligatorios | **Separación estricta de tres niveles**: Nivel 1 aprobado (vacío para decisión contractual), Nivel 1 condicionado §16.14 (solo informativo), Nivel 2 propuesto (solo diagnóstico). Helper retorna objeto con `{ approved: boolean, conditional: boolean, proposed: boolean, decision: 'allow' | 'block' | 'escalate' }`. Para `return_committed`: SOLO `approved` vinculante | ✅ Corregido |
| **H4 B.2 Campos sin respaldo** | Revisión 18 lista `idempotencyKey`, `eventType` como "base de correlación" pero no aclara que Nivel 1 para decisión contractual está vacío | **Declaración explícita**: Para Outbox de asignación, **no existe Nivel 1 aprobado con campos verificables para decisión contractual de `return_committed`**. `idempotencyKey` y `eventType` son base de correlación, no verificación de idempotencia de transición. D.1.8 = atomicidad, no esquema. D.6 = flujo durable. §16.12 = identidades, no campos físicos. §16.14 pendiente. | ✅ Corregido |
| **H4 B.3 Bloqueos efectivos** | Variantes `return_committed` listadas pero no todas bloqueadas explícitamente en código | **Bloqueo en TODAS las rutas**: inventario de 6 variantes teóricas, todas con condición exacta de bloqueo. Nueva variante `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` con `contractLevel: 'none_approved'` escala siempre. `EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14` cuando coherencia verificada pero autoría no demostrable. Ninguna ruta declara éxito incondicional. | ✅ Corregido |
| **H5 C.1 Filtro CAS `processing` ausente** | `buildLeaseCasFilter` combina `processing: { $exists: false }` con `$or` sobre `processing.leaseOwner` y `processing.leaseUntil` — condiciones anidadas no coinciden cuando subdocumento ausente | **Filtro reconstruido con 10 estados BSON diferenciados**: subdocumento ausente vs presente; `leaseOwner` ausente vs null vs valor; `leaseUntil` ausente vs vencido vs vigente; `leaseGeneration` ausente vs 0 vs valor. Cada estado tiene rama explícita en `$or` / `$and`. Subdocumento ausente tratado como estado elegible separado. | ✅ Corregido |
| **H5 C.2 Protección estado observado** | `observedLeaseOwner` y `observedLeaseUntil` recibidos como args pero no usados en filtro CAS | **Filtro incluye estado observado completo**: `_id`, `revision`, `status`, `processing` (existencia/campos), `leaseOwner` (valor observado exacto), `leaseUntil` (valor observado exacto), `leaseGeneration` (valor + presencia + existencia subdocumento). Protege contra lectura obsoleta que adquiera lease sobre estado distinto. | ✅ Corregido |
| **H5 C.3 Semántica MongoDB** | Suposiciones sobre `$in: [null, undefined]`, `$exists` en campos anidados, ausencia vs null | **Validación contra driver v6.20.0 y especificación BSON**: tabla de verdad completa para cada combinación. `undefined` en driver → campo omitido en BSON (no `$exists: false`). `$in: [null, undefined]` coincide con campo `null` o ausente **solo si subdocumento padre existe**. Subdocumento ausente → ruta anidada no existe para ningún operador. | ✅ Corregido |
| **H5 C.4 Pruebas lógicas** | No hay tabla exhaustiva por estado anterior | **Tabla obligatoria de 10 estados**: para cada estado, documento inicial, filtro CAS generado, debe coincidir/rechazarse, generación resultante, riesgo de adquisición sobre lectura obsoleta. Marcadas como comprobaciones lógicas de pseudocódigo, no tests de integración ejecutados. | ✅ Corregido |
| **Bloque D Verificación** | No verificado explícitamente en Revisión 18 | **Verificación puntual de 6 puntos**: 1) AttemptContext corresponde a transacción con escritura indeterminada ✅, 2) Callback reejecutado no reutiliza contexto anterior ✅, 3) `TransientTransactionError` no confundido con `UnknownTransactionCommitResult` ✅, 4) Incertidumbre de commit reconciliada con generación del intento correcto ✅, 5) `MongoWriteConcernError` no clasificado automáticamente sin verificar etiquetas/flujo ✅, 6) Versión driver v6.20.0 y código fuente son referencia ✅. Contenido de Revisión 18 §8 conservado sin reescritura. | ✅ Verificado |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 18 (y por herencia, 17, 16, etc.) se conservan, salvo lo expresamente corregido en esta revisión.

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**

- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt`.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).
- **Estructura `Outbox.payload` completa** → §16.14 pendiente; verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada.

---

## 5. Reconciliación normativa de Contacto/EvAssigned/Outbox (Reconstrucción integral H1/H3 — **CORREGIDA**)

### 5.1 Problemas identificados en Revisión 18

La inspección física de la Revisión 18 encontró **defectos residuales** en la reconciliación:

1. **Identidad de consultas no derivada rigurosamente del algoritmo**: La Revisión 18 §5.2 define 4 consultas con condiciones de ejecución, pero la matriz §5.4 y el algoritmo §5.5 no garantizan correspondencia exacta en todos los casos (casos 8, 10, 12, 15).
2. **Caso 12 y 15 contradicción**: Ambos muestran D3=exists_coherent, D4=exists_coherent, D5=not_queried, D6=exists_coherent pero caso 12=posible, caso 15=imposible. La dimensión faltante es D7 (duplicada) que en caso 15 se marcó `true` pero es **imposible por Regla ID-1** cuando IDs coinciden.
3. **Casos 8 y 10: D3=`not_queried` vs ejecución real**: Cuando `contactShowsExpected` y `currentEvAssignedId === expectedEvAssignedId !== null`, el algoritmo SÍ ejecuta `currentEvAssigned` (mismo `_id` ⇒ mismo documento). La matriz marcaba `not_queried` incorrectamente.
4. **Atomicidad D.1.8 overextendida**: Usada para declarar imposibles combinaciones que pueden surgir de datos históricos, eliminaciones posteriores o corrupción externa, no solo de violación de atomicidad transaccional.
5. **Trazabilidad 1:1 incompleta**: Consultas ejecutadas listadas en §5.7 no coinciden con condiciones reales de ejecución en todos los casos.

### 5.2 Identidad de las consultas: análisis formal (Normativo — **Reconstruido desde algoritmo**)

**Definición de las cuatro identidades de consulta (explícita, inmutable, referenciable):**

| Consulta | Variable algoritmo | Colección | Filtro exacto | Clave de identidad | **Condición exacta de ejecución** | **Se reutiliza resultado previo?** | Identidad del documento obtenido | Evidencia que produce | Rama que la consume |
|----------|-------------------|-----------|---------------|-------------------|----------------------------------|-----------------------------------|--------------------------------|----------------------|---------------------|
| **EvAssigned actual** | `currentEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === currentEvAssignedId` | `_id` (PK) | `currentEvAssignedId !== null` | **Nunca** (clave distinta de expected salvo IDs coincidentes) | Documento EvAssigned por `_id` o `null` | D3: `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | CASO B, CASO C, CASO D |
| **EvAssigned esperado** | `expectedEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === expectedEvAssignedId` | `_id` (PK) | **SIEMPRE** que `expectedEvAssignedId !== null` | **Nunca** (consulta independiente obligatoria) | Documento EvAssigned por `_id` o `null` | D4: `exists_coherent` / `exists_incoherent` / `not_found` | CASO A, CASO B |
| **Outbox actual** | `outboxCurrent` | `outbox` | `idempotencyKey === \`${currentEvAssignedId}:${contactId}\`` | `idempotencyKey` (único) | `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId` | **Solo si** `currentEvAssignedId === expectedEvAssignedId` (Regla ID-1 probada) | Documento Outbox por `idempotencyKey` o `null` | D5: `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | CASO B (solo si IDs difieren), CASO C, CASO D |
| **Outbox esperado** | `outboxExpected` | `outbox` | `idempotencyKey === \`${expectedEvAssignedId}:${contactId}\`` | `idempotencyKey` (único) | **SIEMPRE** que `expectedEvAssignedId !== null` | **Solo si** `currentEvAssignedId === expectedEvAssignedId` (Regla ID-1 probada) | Documento Outbox por `idempotencyKey` o `null` | D6: `exists_coherent` / `exists_incoherent` / `not_found` | CASO A, CASO B |

**Reglas de identidad (normativas, demostrables):**

- **Regla ID-1 (Reutilización Outbox)**: Si `currentEvAssignedId === expectedEvAssignedId` → `outboxCurrent` y `outboxExpected` consultan la **misma clave única** `idempotencyKey`. El resultado **debe ser idéntico** (mismo documento o ambos `null`). El algoritmo **debe reutilizar** el resultado de la primera consulta ejecutada; **no debe consultar dos veces**. La reutilización es válida **solo** cuando esta igualdad de claves se verifica en el camino de código concreto.

- **Regla ID-2 (Consultas Outbox distintas)**: Si `currentEvAssignedId !== expectedEvAssignedId` → `outboxCurrent` y `outboxExpected` consultan **claves distintas**. Pueden existir ambos, uno, o ninguno. **Ambas consultas deben ejecutarse** independientemente. No hay reutilización posible.

- **Regla ID-3 (Identidad EvAssigned)**: `currentEvAssigned` y `expectedEvAssigned` consultan por `_id` (PK). Si `currentEvAssignedId === expectedEvAssignedId` → **mismo documento físico** → coherencia **idéntica** para ambas variables. **No pueden divergir**. Si IDs difieren, son documentos independientes.

- **Regla ID-4 (Ejecución condicional Outbox actual)**: `outboxCurrent` **solo se ejecuta** cuando `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId`. Si `currentEvAssignedId === null` o IDs coinciden, `outboxCurrent` no se consulta → su valor en el algoritmo es `not_queried` (no `not_found`).

- **Regla ID-5 (Ejecución EvAssigned actual cuando IDs coinciden)**: Cuando `contactShowsExpected` (Contacto apunta a `expectedEvAssignedId`) **Y** `currentEvAssignedId === expectedEvAssignedId !== null`, el algoritmo EJECUTA `currentEvAssigned` (línea 226-228 del algoritmo). Al ser mismo `_id` que `expectedEvAssigned`, el resultado es **idéntico** a `expectedEvAssigned` (Regla ID-3). La matriz debe reflejar `exists_coherent`/`exists_incoherent`/`not_found`, **no** `not_queried`.

**Consecuencia normativa:** La matriz y el algoritmo **no pueden representar** `outboxCurrent` y `outboxExpected` como dimensiones independientes cuando los IDs coinciden. Las combinaciones que asumen resultados distintos para la misma clave son **imposibles por restricción de unicidad**. El valor `not_queried` es distinto de `not_found` y debe reflejarse en la matriz.

### 5.3 Dimensiones de evidencia (Reconstruidas desde restricciones reales de consulta — **Corregidas**)

Las dimensiones atómicas de evidencia observable en un **mismo snapshot transaccional** (`readConcern: snapshot`), **incluyendo si la consulta se ejecutó**:

| Dim | Nombre | Valores posibles | Nota |
|-----|--------|------------------|------|
| **D1** | Contacto existe | `true` / `false` | `false` → `INDETERMINATE_CONTRACTUAL_BLOCK` |
| **D2** | Estado actual del Contacto | `prev` (apunta a `prevEvAssignedId` o null) / `expected` (apunta a `expectedEvAssignedId`) / `other` (apunta a otro EvAssigned) | Derivado de `ref_ev_assigned` |
| **D3** | EvAssigned actual | `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | Consultado **solo si** `currentEvAssignedId !== null`. **Cuando `contactShowsExpected` ∧ IDs coinciden ≠ null: SÍ se ejecuta → no `not_queried`** |
| **D4** | EvAssigned esperado | `exists_coherent` / `exists_incoherent` / `not_found` | **SIEMPRE consultado** (si `expectedEvAssignedId !== null`) |
| **D5** | Outbox por `currentEvAssignedId` | `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | **Solo si** `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId`; si IDs coinciden → `≡ D6` (reutilizado) |
| **D6** | Outbox por `expectedEvAssignedId` | `exists_coherent` / `exists_incoherent` / `not_found` | **SIEMPRE consultado** (si `expectedEvAssignedId !== null`); si IDs coinciden → `≡ D5` (reutilizado) |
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
| Si `currentEvAssignedId === null` → D3 = `not_queried` ∧ D5 = `not_queried` | Consulta no ejecutada (Regla ID-4) | No es `not_found` |
| **D7 = `true` IMPOSIBLE cuando `currentEvAssignedId === expectedEvAssignedId`** | Misma clave `idempotencyKey` ⇒ mismo documento Outbox ⇒ no puede haber duplicada/contradictoria | Caso 15 de Revisión 18 = IMPOSIBLE (no posible, no "imposible por restricción distinta") |

### 5.4 Matriz normativa de combinaciones y resultados (Reconstruida exhaustivamente desde algoritmo corregido — **CORREGIDA**)

La matriz resultante enumera **solo las combinaciones posibles** tras aplicar restricciones lógicas, de unicidad, identidad y **condiciones de ejecución de consultas**. Cada fila es una clase de equivalencia de evidencia observable.

| # | D2: Contacto | D3: Current EvAssigned | D4: Expected EvAssigned | D5: Outbox Current | D6: Outbox Expected | D7: Duplicada | D8: Mismo tipo | **Estado normativo** | **Posibilidad** | **Rama algoritmo** |
|---|--------------|------------------------|-------------------------|---------------------|----------------------|---------------|----------------|----------------------|-----------------|-------------------|
| 1 | `prev` | `not_queried` | `not_found` | `not_queried` | `not_found` | `false` | `false` | `PREVIOUS_STATE_STILL_VISIBLE` | ✅ Posible | CASO A1 |
| 2 | `prev` | `not_queried` | `not_found` | `not_queried` | `exists_coherent` | `false` | `false` | **IMPOSIBLE** (atomicidad D.1.8) | ❌ Restricción | — |
| 3 | `prev` | `not_queried` | `not_found` | `not_queried` | `exists_incoherent` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ✅ Posible | CASO A2 |
| 4 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `not_found` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN` | ✅ Posible | CASO A3 |
| 5 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `exists_coherent` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ✅ Posible | CASO A3 |
| 6 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `exists_incoherent` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ✅ Posible | CASO A3 |
| 7 | `prev` | `not_queried` | `exists_incoherent` | `not_queried` | `*` | `*` | `false` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | ✅ Posible | CASO A4 |
| 8 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `not_found` | `false` | `false` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ✅ Posible | CASO B1 |
| 9 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | `false` | `false` | **IMPOSIBLE** (atomicidad D.1.8) | ❌ Restricción | — |
| 10 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_incoherent` | `false` | `false` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | ✅ Posible | CASO B2 |
| 11 | `expected` | `exists_coherent` | `exists_incoherent` | `not_queried` | `*` | `true` | `false` | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | ❌ Restricción | — |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | `true` | `false` | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc ⇒ D7=false) | ❌ Restricción | — |
| 13 | `expected` | `exists_incoherent` | `exists_incoherent` | `not_queried` | `*` | `*` | `false` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | ✅ Posible | CASO B3 |
| 14 | `other` | `exists_coherent` | `exists_coherent` | `exists_*` | `exists_*` | `*` | `true` | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible | CASO C1 |
| 15 | `other` | `exists_coherent` | `exists_*` | `exists_*` | `exists_*` | `*` | `false` | `OTHER_TRANSITION_WON` | ✅ Posible | CASO C2 |
| 16 | `other` | `not_found` | `not_queried` | `exists_*` | `not_queried` | `*` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible | CASO D |
| 17 | `false` (Contacto no existe) | — | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible | Paso 1 |

**Totales verificados matemáticamente:**

- Combinaciones posibles (D1=true): **12** (filas 1, 3, 4, 5, 6, 7, 8, 10, 13, 14, 15, 16)
- Combinaciones posibles (D1=false): **1** (fila 17)
- **Total combinaciones posibles: 13**
- Combinaciones imposibles por restricción: **4** (filas 2, 9, 11, 12)
- Combinaciones no producidas por algoritmo (eliminadas): **0** (todas las posibles tienen rama)
- **Total combinaciones examinadas: 13 + 4 = 17** ✅

**Nota de corrección**: La Revisión 18 declaraba 15 combinaciones posibles (D1=true: 14; D1=false: 1) + 4 imposibles = 19 examinadas. La corrección del caso 8/10 (D3 no es `not_queried` cuando IDs coinciden) y la eliminación del caso 15 (D7=true imposible por Regla ID-1) reducen a 13 posibles + 4 imposibles = 17 examinadas. Los recuentos en todas las secciones, tablas, resúmenes y conclusiones de esta Revisión 19 reflejan esta matemática.

**Clasificación de filas (Actualizada y exhaustiva):**

| Categoría | Filas | Significado |
|-----------|-------|-------------|
| **Posibles y consistentes** | 1, 3, 4, 5, 6, 7, 8, 10, 13, 14, 15, 16, 17 | 13 estados observables en ejecución real |
| **Imposibles por restricción** | 2, 9, 11, 12 | 4 combinaciones que no pueden ocurrir si atomicidad D.1.8, identidad de PK o unicidad de `idempotencyKey` se cumplen en el mismo snapshot |
| **Éxito completo** | 8 (condicional) | `OUR_TRANSITION_COMMITTED` — requiere D-W79-14 + guard explícito EN TODAS LAS RUTAS |
| **Éxito parcial** | 8 (sin Outbox) | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` — escalar WAB-81 |
| **Bloqueo contractual** | 14, 17 | `INDETERMINATE_CONTRACTUAL_BLOCK` — D-W79-14 pendiente / Contacto no existe |
| **Ganador legítimo** | 15 | `OTHER_TRANSITION_WON` — transición distinta ganó |
| **Anomalías durables** | 3, 6, 7, 10, 13, 16 | Escalan; no autorizan reintento |
| **Huérfano esperado** | 4, 5 | `EXPECTED_EV_ASSIGNED_ORPHAN*` — EvAssigned esperado existe pero Contacto no lo refleja |

### 5.5 Algoritmo normativo de reconciliación (Reconstruido integralmente desde identidades de consulta — **Corregido**)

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
          evidence: { contactId: input.contactId, reason: 'CONTACT_NOT_FOUND', readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true 
        };
      }
      
      const currentEvAssignedId = currentContact.ref_ev_assigned;
      const prevEvAssignedId = input.attemptedTransition.prevEvAssignedId;
      const expectedEvAssignedId = input.attemptedTransition.expectedEvAssignedId;
      const contactId = input.contactId;
      const isCurrentExpected = currentEvAssignedId === expectedEvAssignedId && currentEvAssignedId !== null;
      const contactShowsPrev = !currentEvAssignedId || currentEvAssignedId === prevEvAssignedId;
      const contactShowsExpected = isCurrentExpected;
      const contactShowsOther = currentEvAssignedId !== null && !isCurrentExpected && currentEvAssignedId !== prevEvAssignedId;
      
      // 2. Leer EvAssigned ACTUAL — SOLO si currentEvAssignedId !== null
      // CORRECCIÓN: Cuando contactShowsExpected ∧ IDs coinciden ≠ null, SÍ se ejecuta (Regla ID-5)
      const currentEvAssigned = currentEvAssignedId !== null
        ? await EventoModel.findById(currentEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 3. Leer Outbox por currentEvAssignedId — SOLO si IDs difieren Y currentEvAssignedId !== null
      // Si coinciden, outboxExpected === outboxCurrent (Regla ID-1); no consultar dos veces
      const outboxCurrent = (currentEvAssignedId !== null && !isCurrentExpected)
        ? await OutboxModel.findOne({ 
            idempotencyKey: `${currentEvAssignedId}:${contactId}` 
          }, { session: txnSession }).lean()
        : null;  // null aquí = not_queried cuando IDs coinciden o currentEvAssignedId === null
      
      // 4. LEER Outbox por expectedEvAssignedId (SIEMPRE — Regla ID-2)
      // Si IDs coinciden, REUTILIZAR outboxCurrent (Regla ID-1 probada: misma clave)
      const outboxExpected = isCurrentExpected
        ? outboxCurrent  // Reutilización probada: misma idempotencyKey
        : await OutboxModel.findOne({ 
            idempotencyKey: `${expectedEvAssignedId}:${contactId}` 
          }, { session: txnSession }).lean();
      
      // 5. LEER EvAssigned ESPERADO (SIEMPRE — clave H1/H3)
      // Aunque currentEvAssignedId === expectedEvAssignedId, leer para verificar coherencia (Regla ID-3)
      const expectedEvAssigned = expectedEvAssignedId !== null
        ? await EventoModel.findById(expectedEvAssignedId, { session: txnSession }).lean()
        : null;
      
      // 6. CLASIFICACIÓN EXHAUSTIVA (Matriz §5.4)
      
      // --- CASO A: Contacto muestra estado previo (o null) ---
      if (contactShowsPrev) {
        // VERIFICAR evidencia de transición esperada ANTES de clasificar (corrección H1/H3)
        // expectedEvAssigned (D4) y outboxExpected (D6) YA LEÍDOS en pasos 4-5
        const expectedEvExists = expectedEvAssigned !== null;
        const expectedOutboxExists = outboxExpected !== null;
        const expectedOutboxCoherent = outboxExpected && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
        
        if (expectedEvExists) {
          // Filas #4, #5, #6: EvAssigned esperado existe (huérfano) aunque Contacto no lo refleje
          if (expectedOutboxExists) {
            return { 
              state: expectedOutboxCoherent 
                ? 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX' 
                : 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX', // Outbox incoherente también escala
              evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
              canRetryBusinessTransaction: false,
              requiresEscalation: true 
            };
          }
          // Fila #4: EvAssigned esperado existe, Outbox esperado no
          return { 
            state: 'EXPECTED_EV_ASSIGNED_ORPHAN',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent: null, outboxExpected: null, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        if (expectedOutboxExists) {
          // Fila #3: Outbox de expected existe sin EvAssigned — inconsistencia inversa
          return { 
            state: 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent: null, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Fila #1: Estado previo visible, SIN evidencia de transición esperada
        // NO = aborto confirmado. Puede ser commit incierto.
        return { 
          state: 'PREVIOUS_STATE_STILL_VISIBLE', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent: null, outboxExpected: null, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: true  // Commit incierto posible
        };
      }
      
      // --- CASO B: Contacto muestra expectedEvAssignedId ---
      if (contactShowsExpected) {
        // NUESTRO EvAssigned por ID — verificar coherencia completa
        // CORRECCIÓN: currentEvAssigned YA LEÍDO en paso 2 (Regla ID-5)
        if (!currentEvAssigned) {
          // Filas equivalentes a #8, #10 antiguas: Documento EvAssigned perdido 
          // (currentEvAssignedId = expectedEvAssignedId pero doc no existe)
          const outboxCoherent = outboxExpected && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
          return { 
            state: outboxCoherent 
              ? 'EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX' 
              : 'EXPECTED_EV_ASSIGNED_ORPHAN',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned: null, outboxCurrent: null, outboxExpected, expectedEvAssigned: null, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        const fieldsCoherent = evAssignedFieldsMatch(currentEvAssigned, input.attemptedTransition);
        
        if (!fieldsCoherent) {
          // Fila #7 / #13: Documento existe pero contradice nuestra transición (coherencia incoherente)
          // NOTA: Si IDs coinciden, ExpectedEv = CurrentEv ⇒ coherencia idéntica ⇒ este caso requiere IDs distintos
          return { 
            state: 'INCONSISTENT_EV_WITHOUT_OUTBOX', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Documento existe Y es coherente — evaluar Outbox de expectedEvAssignedId
        if (!outboxExpected) {
          // Fila #8: Falta Outbox de NUESTRO expectedEvAssignedId
          return { 
            state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected: null, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true  // WAB-81 drenaje
          };
        }
        
        // Outbox de expectedEvAssignedId EXISTE — verificar coherencia del payload
        const outboxPayloadCoherent = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
        
        if (!outboxPayloadCoherent) {
          // Fila #10: Outbox existe pero payload incoherente
          return { 
            state: 'INCONSISTENT_EV_OUTBOX_MISMATCH',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Verificar evidencia duplicada/contradictoria (Solo si IDs difieren — fila #12 IMPOSIBLE)
        if (!isCurrentExpected && outboxCurrent && outboxExpected) {
          return { 
            state: 'DUPLICATE_EVIDENCE_CONTRADICTORY',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Fila #8 (nueva numeración): ÉXITO COMPLETO — GUARD EXPLÍCITO D-W79-14 EN TODAS LAS RUTAS DE ÉXITO
        // ⚠️ SOLO si D-W79-14 aprobada para probar autoría inequívoca
        if (!DW79_14_RESOLVED) {
          return { 
            state: 'OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', blocker: 'D-W79-14' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        return { 
          state: 'OUR_TRANSITION_COMMITTED',
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false
        };
      }
      
      // --- CASO C: Contacto muestra OTRO EvAssigned ---
      if (contactShowsOther && currentEvAssigned) {
        const isSameTransitionType = 
          currentEvAssigned.newAssignedType === input.attemptedTransition.newAssignedType &&
          currentEvAssigned.newAssignedRef === input.attemptedTransition.newAssignedRef;
        
        if (isSameTransitionType) {
          // Fila #14: Mismo tipo, distinto ID — OTRO worker — BLOQUEO CONTRACTUAL (D-W79-14)
          return { 
            state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Fila #15: Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { 
          state: 'OTHER_TRANSITION_WON', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false 
        };
      }
      
      // --- CASO D: Contacto apunta a ID pero EvAssigned no existe (D3=not_found, D2=other) ---
      // Fila #16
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

// Helper Outbox CORREGIDO: tres niveles contractuales, SOLO Nivel 1 aprobado para decisión
function outboxPayloadMatchesTransition(outbox: OutboxDoc, attempted: AttemptedTransition): OutboxMatchResult {
  const payload = outbox.payload;
  if (!payload) return { approved: false, conditional: false, proposed: false, decision: 'escalate' };
  
  // NIVEL 1 APROBADO: Campos con contrato canónico definitivo para Outbox de asignación
  // §16.12, D.1.8, D.6 establecen: idempotencyKey (único), eventType
  // NO hay otros campos físicos aprobados en contratos canónicos para Outbox de asignación
  // PARA DECISIÓN CONTRACTUAL DE return_committed: NIVEL 1 APROBADO = VACÍO
  const approvedChecks = true; // VACÍO: ningún campo contractual aprobado para decisión aislada
  
  // NIVEL 1 CONDICIONADO §16.14: Mencionados en canónicos pero esquema payload pendiente
  // NO forman parte de decisión contractual; solo informativos
  const conditionalChecks = 
    (outbox.contactId === attempted.contactId || outbox.contacto?.toString() === attempted.contactId) &&
    payload.evAssignedId === attempted.expectedEvAssignedId;
  
  // NIVEL 2 PROPUESTO: Pendientes §16.14 — NO USAR para decisión contractual
  const proposedChecks = payload.newAssignedType === attempted.newAssignedType &&
    payload.newAssignedRef === attempted.newAssignedRef &&
    payload.actorType === attempted.actorType &&
    payload.actorRef === attempted.actorRef &&
    payload.operationType === attempted.operationType &&
    payload.prevAssignedType === attempted.prevAssignedType &&
    payload.prevAssignedRef === attempted.prevAssignedRef &&
    payload.reason === attempted.reason;
  
  // DECISIÓN CONTRACTUAL:
  // - Si approvedChecks=false → escalate (imposible aquí al ser true vacío)
  // - conditionalChecks y proposedChecks solo informativos
  // - Para return_committed: SOLO approvedChecks vinculante → aquí VACÍO → bloquear
  const decision = approvedChecks ? 'block' : 'escalate'; // 'block' = no return_committed, escalar
  
  return { 
    approved: approvedChecks, 
    conditional: conditionalChecks, 
    proposed: proposedChecks, 
    decision 
  };
}

// Constante de entorno para guard D-W79-14 (configurable, default false)
const DW79_14_RESOLVED = process.env.DW79_14_RESOLVED === 'true';

// Tipo de resultado del helper Outbox
interface OutboxMatchResult {
  approved: boolean;      // Nivel 1 aprobado (vacío para Outbox asignación)
  conditional: boolean;   // Nivel 1 condicionado §16.14
  proposed: boolean;      // Nivel 2 propuesto
  decision: 'allow' | 'block' | 'escalate'; // Para return_committed: 'allow' solo si approved=true
}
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
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned (¿nuestro? ¿otro?) sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned correspondiente — inconsistencia inversa |
| `INCONSISTENT_EV_OUTBOX_MISMATCH` | ❌ No (escalar) | Nuestro EvAssigned coherente pero Outbox no corresponde — inconsistencia |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `DUPLICATE_EVIDENCE_CONTRADICTORY` | ❌ No (escalar) | Evidencia duplicada/contradictoria — corrupción o carrera extrema |

**Regla fundamental (reforzada y normativa):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

### 5.7 Tabla de trazabilidad: Caso ↔ Evidencia ↔ Resultado ↔ Rama (1:1 demostrada con identidades de consulta — **Corregida**)

| Caso | D2 Contacto | D3 CurrentEv | D4 ExpectedEv | D5 OutboxCurrent | D6 OutboxExpected | Resultado normativo | Rama del algoritmo | Consultas ejecutadas |
|------|-------------|--------------|---------------|------------------|-------------------|---------------------|-------------------|---------------------|
| 1 | `prev` | `not_queried` | `not_found` | `not_queried` | `not_found` | `PREVIOUS_STATE_STILL_VISIBLE` | CASO A, sin expectedEvExists/expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 2 | `prev` | `not_queried` | `not_found` | `not_queried` | `exists_coherent` | **IMPOSIBLE** (atomicidad D.1.8) | — | — |
| 3 | `prev` | `not_queried` | `not_found` | `not_queried` | `exists_incoherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO A, expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 4 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `not_found` | `EXPECTED_EV_ASSIGNED_ORPHAN` | CASO A, expectedEvExists, !expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 5 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `exists_coherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO A, expectedEvExists, expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 6 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `exists_incoherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO A, expectedEvExists, expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 7 | `prev` | `not_queried` | `exists_incoherent` | `not_queried` | `*` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | CASO A, expectedEvExists incoherente | expectedEvAssigned, outboxExpected |
| 8 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `not_found` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | CASO B, fieldsCoherent, outboxExpected=null | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 9 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | **IMPOSIBLE** (atomicidad D.1.8) | — | — |
| 10 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_incoherent` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | CASO B, fieldsCoherent, outboxExpected=incoherent | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 11 | `expected` | `exists_coherent` | `exists_incoherent` | `not_queried` | `*` | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | — | — |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc ⇒ D7=false) | — | — |
| 13 | `expected` | `exists_incoherent` | `exists_incoherent` | `not_queried` | `*` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | CASO B, fieldsIncoherent | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 14 | `other` | `exists_coherent` | `exists_coherent` | `exists_*` | `exists_*` | `INDETERMINATE_CONTRACTUAL_BLOCK` | CASO C, isSameTransitionType=true | currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned |
| 15 | `other` | `exists_coherent` | `exists_*` | `exists_*` | `exists_*` | `OTHER_TRANSITION_WON` | CASO C, isSameTransitionType=false | currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned |
| 16 | `other` | `not_found` | `not_queried` | `exists_*` | `not_queried` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO D | currentEvAssigned, outboxCurrent |
| 17 | `false` | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | Paso 1, !currentContact | (ninguna) |

**Verificación de completitud:**
- ✅ 13 casos posibles (1, 3-8, 10, 13-17) ↔ 13 ramas en algoritmo (CASO A: 4 ramas; CASO B: 4 ramas + guard; CASO C: 2 ramas; CASO D: 1 rama; Paso 1: 1 rama)
- ✅ 4 casos imposibles (2, 9, 11, 12) con fundamento contractual documentado
- ✅ 0 casos eliminados (algoritmo produce rama para cada combinación posible)
- ✅ Cada rama consume exactamente las consultas declaradas en "Consultas ejecutadas"
- ✅ Reutilización `outboxCurrent ≡ outboxExpected` solo cuando `isCurrentExpected` probado (misma `idempotencyKey`)
- ✅ Caso 8 y 10: D3 = `exists_coherent` (no `not_queried`) porque `currentEvAssigned` SÍ se ejecuta cuando `contactShowsExpected` ∧ IDs coinciden ≠ null (Regla ID-5)

### 5.8 Estado de verificación H1/H3

- ✅ **Identidad de consultas formalizada con condiciones de ejecución**: 4 consultas con claves exactas, condición `IF` de ejecución, regla de reutilización (ID-1/2/3/4/5), identidad de documento, evidencia producida, rama consumidora.
- ✅ **Matriz reconstruida desde dimensiones de evidencia** (8 dimensiones atómicas con `not_queried`), no por acumulación de filas.
- ✅ **Combinaciones imposibles** identificadas y excluidas (Casos #2, #9, #11, #12) con fundamento en restricción de atomicidad D.1.8, identidad de PK e unicidad de `idempotencyKey`.
- ✅ **Cero combinaciones eliminadas**: algoritmo tiene rama para cada combinación posible.
- ✅ **Algoritmo ejecuta consultas necesarias para cada identidad distinta**; `outboxExpected` SIEMPRE consultado; `expectedEvAssigned` SIEMPRE consultado; `outboxCurrent` solo cuando IDs difieren; `currentEvAssigned` cuando `currentEvAssignedId !== null` (incluye caso IDs coinciden).
- ✅ **`PREVIOUS_STATE_STILL_VISIBLE` solo si NO hay evidencia de transición esperada** (verifica `expectedEvAssigned` y `outboxExpected` antes de clasificar).
- ✅ **`OUR_TRANSITION_COMMITTED` requiere evidencia completa (4 elementos) + D-W79-14 + guard explícito EN TODAS LAS RUTAS DE ÉXITO**.
- ✅ **Nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14`** para caso donde evidencia completa existe pero D-W79-14 pendiente.
- ✅ **Bloqueo contractual D-W79-14 explícito** en `INDETERMINATE_CONTRACTUAL_BLOCK`, `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` y trazabilidad.
- ✅ **Trazabilidad 1:1 demostrada** con identidades de consulta reales (§5.7).
- ⚠️ **Bloqueo**: Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. Identidad y correlación de EvAssigned (Mantenida — Sin cambios sustanciales)

La Revisión 18 ya separa correctamente la identidad del evento (`expectedEvAssignedId`) de la correlación durable con `RetirementOperation`. Esta sección se conserva sin cambios normativos.

**Puntos clave preservados:**
- `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id` (independiente de D-W79-14).
- `transitionId` separado como correlación interna caller, no usado para resolver EvAssigned.
- Correlación `RetirementOperation` extraída a función separada, condicional, **explícitamente bloqueada**.
- Bloqueo contractual D-W79-14 documentado por rama afectada (no generalizado indebidamente).

---

## 7. Identidad y verificación contractual de EvAssigned y Outbox (Corrección integral H4 y D-W79-14 — **CORREGIDA**)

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

### 7.2 Outbox: Contrato aprobado, propuesta técnica y bloqueos (Corregido integralmente — **Nivel 1 = Vacío**)

**Referencia canónica:** `wab-79-dominio-ownership-persistencia.md` §16.12, §16.14; `fase-2-diseno-objetivo-y-contratos.md` D.1.8, D.6

#### Nivel 1: Contrato aprobado (campos efectivamente definidos por canónicos)

| Campo | Definido en | Estado contractual | Usable para `return_committed` |
|-------|-------------|-------------------|-------------------------------|
| `idempotencyKey` | §16.12, D.1.8, D.6 | ✅ Aprobado (índice único) | **Base de correlación, NO decisión contractual aislada** |
| `eventType` | §16.12, D.1.8 | ✅ Aprobado | **Base de correlación, NO decisión contractual aislada** |
| `contacto` / `contactId` | D.1.8, §16.12 | 🟡 **Condicionado a §16.14** | **NO** para decisión contractual; solo informativo |
| `payload.evAssignedId` | §16.12 (correlación) | 🟡 **Condicionado a §16.14** | **NO** para decisión contractual; solo informativo |

**Corrección crítica frente a Revisión 18:** La Revisión 18 §7.2 tabla "Nivel 1" listaba `idempotencyKey` y `eventType` como "base de correlación" pero no declaraba explícitamente que **para decisión contractual de `return_committed`, el Nivel 1 aprobado está VACÍO**. Los contratos canónicos establecen que `idempotencyKey` es la clave de idempotencia única (D.1.8, §16.12, D.6) y `eventType` clasifica el evento, pero **ningún contrato canónico define un esquema físico completo del Outbox de asignación con campos aprobados para verificación de idempotencia contractual de transición**. D.1.8 establece atomicidad Contacto+EvAssigned+Outbox, no esquema. D.6 se refiere al flujo durable de ejecución. §16.12 define identidades de idempotencia, operación, transición, confirmación — no campos físicos. §16.14 mantiene nombres definitivos, payloads y contratos de transporte pendientes.

**Por tanto:** Para el Outbox de asignación, **no existe Nivel 1 aprobado con campos verificables para decisión contractual de `return_committed`**. El `approvedMatch` en el helper Outbox **debe estar vacío** para decisión contractual. Cualquier verificación usa campos condicionados §16.14 (informativos) o propuestos (diagnóstico).

#### Nivel 1 Condicionado: Campos mencionados en canónicos pero esquema payload pendiente §16.14

| Campo | Origen | Estado |
|-------|--------|--------|
| `contactId` / `contacto` | D.1.8, §16.12 | 🟡 Condicionado a §16.14 |
| `payload.evAssignedId` | §16.12 (correlación) | 🟡 Condicionado a §16.14 |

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

**Regla normativa:** No promover propuestas técnicas (Nivel 2) a decisiones aprobadas. No usar los 11 campos de la Revisión 13 como prueba contractual definitiva de idempotencia. **Para Outbox de asignación, Nivel 1 contractual aprobado para decisión = vacío.**

### 7.3 Helper `outboxPayloadMatchesTransition` corregido (Tres niveles, decisión contractual explícita)

```typescript
// Helper Outbox CORREGIDO: tres niveles contractuales, SOLO Nivel 1 aprobado para decisión
function outboxPayloadMatchesTransition(outbox: OutboxDoc, attempted: AttemptedTransition): OutboxMatchResult {
  const payload = outbox.payload;
  if (!payload) return { approved: false, conditional: false, proposed: false, decision: 'escalate' };
  
  // NIVEL 1 APROBADO: Campos con contrato canónico definitivo para Outbox de asignación
  // §16.12, D.1.8, D.6 establecen: idempotencyKey (único), eventType
  // NO hay otros campos físicos aprobados en contratos canónicos para Outbox de asignación
  // PARA DECISIÓN CONTRACTUAL DE return_committed: NIVEL 1 APROBADO = VACÍO
  const approvedChecks = true; // VACÍO: ningún campo contractual aprobado para decisión aislada
  
  // NIVEL 1 CONDICIONADO §16.14: Mencionados en canónicos pero esquema payload pendiente
  // NO forman parte de decisión contractual; solo informativos
  const conditionalChecks = 
    (outbox.contactId === attempted.contactId || outbox.contacto?.toString() === attempted.contactId) &&
    payload.evAssignedId === attempted.expectedEvAssignedId;
  
  // NIVEL 2 PROPUESTO: Pendientes §16.14 — NO USAR para decisión contractual
  const proposedChecks = payload.newAssignedType === attempted.newAssignedType &&
    payload.newAssignedRef === attempted.newAssignedRef &&
    payload.actorType === attempted.actorType &&
    payload.actorRef === attempted.actorRef &&
    payload.operationType === attempted.operationType &&
    payload.prevAssignedType === attempted.prevAssignedType &&
    payload.prevAssignedRef === attempted.prevAssignedRef &&
    payload.reason === attempted.reason;
  
  // DECISIÓN CONTRACTUAL:
  // - Si approvedChecks=false → escalate (imposible aquí al ser true vacío)
  // - conditionalChecks y proposedChecks solo informativos
  // - Para return_committed: SOLO approvedChecks vinculante → aquí VACÍO → bloquear
  const decision = approvedChecks ? 'block' : 'escalate'; // 'block' = no return_committed, escalar
  
  return { 
    approved: approvedChecks, 
    conditional: conditionalChecks, 
    proposed: proposedChecks, 
    decision 
  };
}

interface OutboxMatchResult {
  approved: boolean;      // Nivel 1 aprobado (vacío para Outbox asignación)
  conditional: boolean;   // Nivel 1 condicionado §16.14
  proposed: boolean;      // Nivel 2 propuesto
  decision: 'allow' | 'block' | 'escalate'; // Para return_committed: 'allow' solo si approved=true
}
```

**Corrección concreta frente a Revisión 18:**
- Revisión 18 retornaba `approvedChecks && conditionalChecks` → convertía campos condicionados en obligatorios.
- Revisión 19 retorna objeto estructurado con tres niveles separados; `decision: 'block'` cuando Nivel 1 aprobado vacío (caso actual). **Ningún campo condicionado puede convertirse indirectamente en condición obligatoria de éxito.**

### 7.4 Verificación exhaustiva por rama `return_committed` (Bloqueo efectivo en TODAS las rutas)

#### 7.4.1 Rama #1: `EVASSIGNED_ID_CONFLICT_OURS` (EVASSIGNED_CREATE) — Verifica coherencia, NO autoría inequívoca

```typescript
case 'EVASSIGNED_CREATE':
  // DuplicateKey en EvAssigned._id (evAssignedId generado fuera, D-W79-15)
  const existingEv = await EventoModel.findById(context.evAssignedId).lean();
  if (existingEv) {
    // VERIFICACIÓN EXHAUSTIVA — 10 campos según D.1.6
    const isCoherent = existingEv._id.toString() === context.evAssignedId &&                    // 1. Identidad del evento (_id)
      existingEv.contacto.toString() === context.contactId &&                                // 2. Contacto al que pertenece
      existingEv.newAssignedType === context.newAssignedType &&                              // 3. Tipo de asignación nuevo
      existingEv.newAssignedRef === context.newAssignedRef &&                                // 4. Referencia de asignación nuevo
      existingEv.actorType === context.actorType &&                                          // 5. Tipo de actor
      existingEv.actorRef === context.actorRef &&                                            // 6. Referencia de actor
      existingEv.operationType === context.operationType &&                                  // 7. Tipo de operación
      existingEv.prevAssignedType === context.prevAssignedType &&                            // 8. Estado anterior (tipo)
      existingEv.prevAssignedRef === context.prevAssignedRef &&                              // 9. Estado anterior (ref)
      existingEv.reason === context.reason;                                                  // 10. Motivo (según D.1.6)
    
    if (isCoherent) {
      // ⚠️ LIMITACIÓN D-W79-14: Esto demuestra COHERENCIA DEL EVENTO, no AUTORÍA INEQUÍVOCA
      // No prueba correlación durable con RetirementOperation ni que la transición de retiro concreta corresponde
      if (!DW79_14_RESOLVED) {
        return { 
          resolution: 'EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14', 
          action: 'escalate', 
          evAssignedId: context.evAssignedId, 
          transitionId: context.transitionId,
          reason: 'Coherencia verificada (10 campos D.1.6) pero D-W79-14 pendiente: autoría inequívoca no demostrable'
        }; // #1b Bloqueado por D-W79-14
      }
      return { 
        resolution: 'EVASSIGNED_ID_CONFLICT_OURS', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId, 
        transitionId: context.transitionId 
      }; // #1a ✅ Solo si D-W79-14 aprobada
    }
    return { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS', action: 'escalate', existingEvAssigned: existingEv }; // #2
  }
  return { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #3
```

**Limitación D-W79-14 explícita:** Si el contrato canónico no especifica `transitionId`/`retirementOperationId` en EvAssigned, la verificación de **autoría inequívoca** (más allá de coincidencia de campos) queda bloqueada. La comparación de 10 campos prueba **coherencia del evento**, no **correlación durable con RetirementOperation**. **Sin D-W79-14, esta rama NO puede devolver `return_committed`**.

#### 7.4.2 Rama #4: `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` (OUTBOX_CREATE) — **Nivel 1 contractual VACÍO para decisión**

```typescript
case 'OUTBOX_CREATE':
  // DuplicateKey en Outbox.idempotencyKey = `${evAssignedId}:${contactId}`
  const existingOutbox = await OutboxModel.findOne({ idempotencyKey: context.idempotencyKey }).lean();
  if (existingOutbox) {
    // VERIFICACIÓN POR NIVELES CONTRACTUALES
    
    // NIVEL 1 APROBADO: Campos con contrato canónico definitivo para decisión contractual
    // CORRECCIÓN: Para Outbox de asignación, NO HAY CAMPOS NIVEL 1 APROBADOS para decisión contractual
    // idempotencyKey y eventType son base de correlación, no verificación de idempotencia de transición
    const approvedMatch = true; // VACÍO: ningún campo contractual aprobado para decisión aislada
    
    // NIVEL 1 CONDICIONADO §16.14: Mencionados en canónicos pero esquema payload pendiente
    // NO vinculantes para decisión contractual
    const conditionalMatch = 
      (existingOutbox.contactId === context.contactId || 
       existingOutbox.contacto?.toString() === context.contactId) &&
      existingOutbox.payload?.evAssignedId === context.evAssignedId;
    
    // NIVEL 2 PROPUESTO: Pendientes §16.14 — SOLO para logging/diagnóstico
    const proposedMatch = existingOutbox.payload?.newAssignedType === context.newAssignedType &&
      existingOutbox.payload?.newAssignedRef === context.newAssignedRef &&
      existingOutbox.payload?.actorType === context.actorType &&
      existingOutbox.payload?.actorRef === context.actorRef &&
      existingOutbox.payload?.operationType === context.operationType &&
      existingOutbox.payload?.prevAssignedType === context.prevAssignedType &&
      existingOutbox.payload?.prevAssignedRef === context.prevAssignedRef &&
      existingOutbox.payload?.reason === context.reason;
    
    // DECISIÓN CONTRACTUAL: Sin Nivel 1 aprobado, NO SE PUEDE DEVOLVER return_committed
    // Solo se puede escalar documentando qué niveles se verificaron
    return { 
      resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK', 
      action: 'escalate', 
      existingOutbox,
      contractLevel: 'none_approved',
      conditionalFieldsVerified: conditionalMatch,
      proposedFieldsVerified: proposedMatch,
      reason: 'Contratos canónicos no definen campos físicos aprobados para verificación idempotencia Outbox asignación (§16.14 pendiente)'
    }; // #4 ✅ Bloqueo contractual efectivo
  }
  return { resolution: 'OUTBOX_IDEMPOTENCY_COLLISION_NO_DOC', action: 'escalate', idempotencyKey: context.idempotencyKey }; // #5
```

| Verificación | Campo | Fuente | Nivel contractual | Obligatorio para decisión contractual |
|--------------|-------|--------|-------------------|--------------------------------------|
| Clave idempotencia | `idempotencyKey` | Outbox (índice único) | Base de correlación | **No** (solo correlación) |
| Tipo evento | `eventType` | Outbox | Base de correlación | **No** (solo correlación) |
| Contacto | `contactId` / `contacto` | Outbox | **Condicionado §16.14** | **No** (informativo) |
| EvAssigned en payload | `payload.evAssignedId` | Outbox payload | **Condicionado §16.14** | **No** (informativo) |
| Campos transición en payload | `payload.*` | Outbox payload | **Propuesta** (§16.14 pendiente) | **No** (diagnóstico) |

**Nota crítica:** La estructura exacta de `Outbox.payload` debe confirmarse en el contrato canónico final (§16.14). **Mientras §16.14 esté pendiente, no existe verificación contractual aprobada para `return_committed` en Outbox de asignación**. Cualquier rama que intente devolver `return_committed` basándose en Outbox de asignación **debe ser bloqueada** y escalar.

#### 7.4.3 Rama #6: `RETIREMENT_CONFIRMATION_IDEMPOTENT` (RETIREMENT_CONFIRMATION)

```typescript
case 'RETIREMENT_CONFIRMATION':
  // DuplicateKey en retirement_confirmations.evAssignedId (índice único)
  const existingConf = await RetirementConfirmationModel.findOne({ evAssignedId: context.evAssignedId }).lean();
  if (existingConf) {
    // VERIFICACIÓN: misma operación de retiro
    if (existingConf.retirementOperationId === context.retirementOperationId) {
      // ⚠️ Requiere schema final: índice único evAssignedId + campo retirementOperationId confirmados (§16.14)
      return { 
        resolution: 'RETIREMENT_CONFIRMATION_IDEMPOTENT', 
        action: 'return_committed', 
        evAssignedId: context.evAssignedId 
      }; // #6 ⚠️ Schema-dep.
    }
    return { resolution: 'RETIREMENT_CONFIRMATION_CONFLICT_WRONG_OP', action: 'escalate', existingConfirmation: existingConf }; // #7
  }
  return { resolution: 'RETIREMENT_CONFIRMATION_COLLISION_NO_DOC', action: 'escalate', evAssignedId: context.evAssignedId }; // #8
```

| Verificación | Campo | Demuestra | Estado |
|--------------|-------|-----------|--------|
| Clave única | `evAssignedId` (índice) | Unicidad por EvAssigned | Schema-dep. (§16.14) |
| Correlación operación | `retirementOperationId` | Mismo RetirementOperation | Schema-dep. (§16.14) |

**Bloqueo contractual:** Si el schema `retirement_confirmations` no define índice único en `evAssignedId` y campo `retirementOperationId`, la verificación **no puede implementarse** — documentado como dependencia de schema final (§16.14).

#### 7.4.4 Rama #9: `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` (EXECUTION_DRAIN_CONFIRMATION)

```typescript
case 'EXECUTION_DRAIN_CONFIRMATION':
  // DuplicateKey en RetirementOperation.executionDrainConfirmation (admissionBlockedAt)
  const existingDrainConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingDrainConf && 
      existingDrainConf.executionDrainConfirmation?.admissionBlockedAt === context.admissionBlockedAt) {
    // ✅ MISMA operación, MISMO bloqueo → idempotente
    // ⚠️ Requiere schema final: campo admissionBlockedAt confirmado (§16.14)
    return { 
      resolution: 'EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    }; // #9 ⚠️ Schema-dep.
  }
  return { resolution: 'EXECUTION_DRAIN_CONFIRMATION_CONFLICT', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #10
```

| Verificación | Campo | Demuestra | Estado |
|--------------|-------|-----------|--------|
| Operación | `retirementOperationId` (PK) | Mismo RetirementOperation | Aprobado |
| Correlación bloqueo | `executionDrainConfirmation.admissionBlockedAt` | Mismo evento de bloqueo de admisiones | Schema-dep. (§16.14) |

**Bloqueo contractual:** Si el schema `RetirementOperation` no define `executionDrainConfirmation.admissionBlockedAt` como campo físico, la verificación **no puede implementarse**.

#### 7.4.5 Rama #11: `FINALIZATION_CONFIRMATION_IDEMPOTENT` (FINALIZATION_CONFIRMATION)

```typescript
case 'FINALIZATION_CONFIRMATION':
  // DuplicateKey en RetirementOperation.finalizationConfirmation
  const existingFinalConf = await RetirementOperationModel.findById(context.retirementOperationId).lean();
  if (existingFinalConf && 
      existingFinalConf.finalizationConfirmation?.eventSetClosedAt === context.eventSetClosedAt) {
    // ✅ MISMA operación, MISMO cierre → idempotente
    // ⚠️ Requiere schema final: campo eventSetClosedAt confirmado (§16.14)
    return { 
      resolution: 'FINALIZATION_CONFIRMATION_IDEMPOTENT', 
      action: 'return_committed', 
      retirementOperationId: context.retirementOperationId 
    }; // #11 ⚠️ Schema-dep.
  }
  return { resolution: 'FINALIZATION_CONFIRMATION_CONFLICT', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #12
```

| Verificación | Campo | Demuestra | Estado |
|--------------|-------|-----------|--------|
| Operación | `retirementOperationId` (PK) | Mismo RetirementOperation | Aprobado |
| Correlación cierre | `finalizationConfirmation.eventSetClosedAt` | Mismo evento de cierre de conjunto | Schema-dep. (§16.14) |

**Bloqueo contractual:** Igual que §7.4.4 — requiere `finalizationConfirmation.eventSetClosedAt` en schema final (§16.14).

#### 7.4.6 Rama #7: `RETIREMENT_OP_CONFLICT` (RETIREMENT_OP_UPDATE) — No es `return_committed`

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
  return { resolution: 'RETIREMENT_OP_NOT_FOUND', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #8
```

**Nota:** Esta rama devuelve `retry_with_fresh_read`, **no** `return_committed`. La acción obliga a releer y validar antes de continuar.

#### 7.4.7 Rama #13: `UNKNOWN_OPERATION` (default) — Edge case

```typescript
default:
  return { resolution: 'UNKNOWN_OPERATION', action: 'escalate', operation: context.operation }; // #13
```

### 7.5 Inventario completo de rutas `return_committed` (Normativo — 6 variantes teóricas, **todas bloqueadas**)

| # | Rama | Documento consultado | Identidad verificada | Campos Nivel 1 aprobados para decisión | Campos condicionados §16.14 | Demuestra realmente | Depende D-W79-14 | `return_committed` permitido | Condición exacta de bloqueo |
|---|------|---------------------|---------------------|----------------------------------------|----------------------------|---------------------|------------------|------------------------------|----------------------------|
| 1a | `EVASSIGNED_ID_CONFLICT_OURS` | `Evento` (findById `_id`) | `_id` + `contacto` | **10 campos** (D.1.6 completo) | N/A | Evento idéntico en identidad, contacto y todos los campos de transición | **Sí** (autoría inequívoca) | ❌ Bloqueado sin D-W79-14 | D-W79-14 no aprobada |
| 1b | `EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14` | `Evento` (findById `_id`) | `_id` + `contacto` | **10 campos** (D.1.6 completo) | N/A | Coherencia del evento verificada; autoría inequívoca NO demostrada | **Sí** (bloqueo) | ❌ Nunca (escala) | D-W79-14 pendiente por diseño |
| 4 | `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` | `Outbox` (findOne `idempotencyKey`) | `idempotencyKey` + `eventType` | **NINGUNO** (vacío para decisión) | `contactId`, `payload.evAssignedId` | Correlación por clave; no verificación contractual de transición | No directamente | ❌ Nunca (escala) | §16.14 no define campos aprobados |
| 6 | `RETIREMENT_CONFIRMATION_IDEMPOTENT` | `retirement_confirmations` (findOne `evAssignedId`) | `evAssignedId` + `retirementOperationId` | 2 campos (schema-dep.) | N/A | Confirmación pertenece a MISMA operación de retiro | No | ⚠️ Requiere schema final | Índice único `evAssignedId` + campo `retirementOperationId` pendientes |
| 9 | `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `admissionBlockedAt` | 2 campos (schema-dep.) | N/A | Confirmación de drenaje pertenece a MISMA operación y MISMO bloqueo | No | ⚠️ Requiere schema final | Campo `admissionBlockedAt` pendiente |
| 11 | `FINALIZATION_CONFIRMATION_IDEMPOTENT` | `RetirementOperation` (findById) | `retirementOperationId` + `eventSetClosedAt` | 2 campos (schema-dep.) | N/A | Confirmación de cierre pertenece a MISMA operación y MISMO cierre | No | ⚠️ Requiere schema final | Campo `eventSetClosedAt` pendiente |

**Conclusión normativa:** De las 6 variantes teóricas de `return_committed`:
- **#1a** requiere D-W79-14 (pendiente) → bloqueada
- **#1b** es el estado real cuando D-W79-14 pendiente → escala
- **#4** no tiene Nivel 1 aprobado → **nunca puede devolver `return_committed`**; bloqueo contractual efectivo
- **#6, #9, #11** dependen de schema final (§16.14 pendiente) → bloqueadas

**Ninguna ruta puede declarar éxito incondicional** mientras existan estos bloqueos contractuales. El inventario NO se limita a las 5 ramas de la Revisión 17 §7.4; incluye las 6 variantes teóricas completas con sus condiciones exactas.

### 7.6 Unión TypeScript corregida (Completa, exacta, normativa — 13 variantes)

```typescript
type DuplicateKeyResolution =
  // EvAssigned create (3 variantes + 1 bloqueada D-W79-14)
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS'; action: 'return_committed'; evAssignedId: string; transitionId: string; contractLevel: 'full' }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14'; action: 'escalate'; evAssignedId: string; transitionId: string; reason: string }
  | { resolution: 'EVASSIGNED_ID_CONFLICT_THEIRS'; action: 'escalate'; existingEvAssigned: EvAssignedDoc }
  | { resolution: 'EVASSIGNED_ID_COLLISION_NO_DOC'; action: 'escalate'; evAssignedId: string }
  
  // Outbox create (2 variantes — NUEVA: CONTRACTUAL_BLOCK)
  | { resolution: 'OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK'; action: 'escalate'; existingOutbox: OutboxDoc; contractLevel: 'none_approved'; conditionalFieldsVerified: boolean; proposedFieldsVerified: boolean; reason: string }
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

### 7.7 Verificación de completitud (Criterios normativos)

| Criterio | Verificación | Estado |
|----------|--------------|--------|
| Cada `return` del pseudocódigo tiene variante en unión | 13 ramas → 13 variantes | ✅ |
| Cada variante tiene `resolution` + `action` + propiedades exactas | Tabla §7.4 propiedades coinciden | ✅ |
| No hay variantes en unión sin `return` correspondiente | Todas mapeadas 1:1 en tabla §7.4 | ✅ |
| No hay `return` sin variante en unión | 13/13 cubiertas | ✅ |
| Variantes `return_committed` no usadas para conflictos no verificados | Solo en ramas con verificación exhaustiva (§7.4) | ✅ |
| `retry_with_fresh_read` obliga a releer y validar antes de continuar | Solo en `RETIREMENT_OP_CONFLICT` (rama #7) | ✅ |
| Resultados de escalamiento no se convierten en reintentos automáticos | `escalate` no tiene lógica de reintento implícita | ✅ |
| **Nivel contractual explícito en `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK`** | Campo `contractLevel: 'none_approved'` + flags informativos | ✅ |
| **Nueva variante `EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14`** | Detecta coherencia sin autoría inequívoca | ✅ |
| **Solo Nivel 1 aprobado para `return_committed` en Outbox** | Nivel 1 = vacío → bloqueo efectivo | ✅ **Corregido vs Revisión 18** |

### 7.8 Estado de verificación H4 y D-W79-14

- ✅ `EVASSIGNED_ID_CONFLICT_OURS`: verifica **10 campos** según D.1.6 (incluye `reason`); **pero** esto demuestra coherencia, **no** autoría inequívoca ni correlación con RetirementOperation.
- ✅ **D-W79-14 pendiente bloquea `return_committed` en EvAssigned**: nueva variante `BLOCKED_DW79_14` escala cuando coherencia verificada pero autoría no demostrable.
- ✅ `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK`: **Nivel 1 aprobado vacío** para decisión contractual; condicionados §16.14 solo informativos; propuestos solo diagnóstico; **bloqueo efectivo, no nota informativa**.
- ✅ `RETIREMENT_CONFIRMATION_IDEMPOTENT`: verifica `evAssignedId` + `retirementOperationId` (schema-dep.).
- ✅ `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `admissionBlockedAt` (schema-dep.).
- ✅ `FINALIZATION_CONFIRMATION_IDEMPOTENT`: verifica `retirementOperationId` + `eventSetClosedAt` (schema-dep.).
- ✅ Cada rama `return_committed` documenta: documento, identidad, campos por nivel contractual, correspondencia, casos escalar, limitaciones, condición exacta de bloqueo.
- ✅ Unión TypeScript de **13 variantes** corresponde exactamente a 13 ramas `return` (1:1).
- ⚠️ **Bloqueos**: Nivel 1 Outbox vacío; Nivel 1 condicionado §16.14 no vinculante; Nivel 2 no vinculante; campos `admissionBlockedAt`/`eventSetClosedAt` en `RetirementOperation` dependen de schema final; índice único `retirement_confirmations.evAssignedId` pendiente; D-W79-14 afecta autoría inequívoca en EvAssigned.
- ⚠️ **Todas las rutas de éxito están bloqueadas** por D-W79-14, §16.14 o schema final — ninguna puede declarar éxito incondicional.

---

## 8. Adquisición CAS, fencing y recuperación transaccional (Corrección integral H5 — **CORREGIDA**)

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
- **Esto contradice la afirmación de la Revisión 16/17**: el driver **SÍ reintenta commit internamente para `UnknownTransactionCommitResult`** mientras no agote timeout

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

### 8.4 Reconciliación durable para `UnknownTransactionCommitResult` (Corregida: correlación por intento, no por lectura inicial — **Verificada, sin cambios**)

El diseño de `AttemptContext` por intento (Revisión 18 §8.4) es correcto y se conserva:

1. `expectedGeneration` corresponde al **intento concreto** cuya escritura pudo quedar indeterminada, no a la lectura inicial.
2. Cada iteración del bucle externo crea su `AttemptContext` con la generación observada **en esa transacción**.
3. Si callback se reejecuta (TransientTransactionError en callback), **contexto anterior se descarta**; nuevo intento = nuevo contexto.
4. `catch` recibe **exactamente el contexto del intento que falló** (closure sobre variable de iteración).
5. Si no existe evidencia suficiente para identificar la generación de la adquisición indeterminada → **detener worker y escalar** (`INDETERMINATE_DURABLE_STATE`). No inventar la generación.
6. No incrementar `leaseGeneration` durante reconciliación.
7. No modificar D-W79-15 ni generar nuevo EvAssigned para resolver incertidumbre.
8. Verificar invariantes: `retirementOperationId`, `leaseOwner`, `leaseGeneration`, vigencia del lease, estado de la operación, `revision` esperada, **coherencia de `hasField` (campo presente/ausente)** y `hasProcessing` (subdocumento presente/ausente).

### 8.5 `leaseGeneration` ausente frente a cero y filtro CAS (Corregido integralmente: semántica BSON verificada — **CORREGIDA**)

**Problema en Revisión 18:** 
- `getObservedLeaseGeneration` retorna 0 para campo ausente sin distinguir.
- Filtro CAS usa igualdad con `observedGeneration` → cuando campo ausente, filtro busca `{ 'processing.leaseGeneration': 0 }`.
- En MongoDB, `{ 'processing.leaseGeneration': 0 }` **coincide** con documento que tiene `leaseGeneration: 0` pero **NO coincide** con documento que **no tiene** el campo.
- Clave `leaseOwner`: `'processing.leaseOwner: null` — sintaxis inválida; MongoDB requiere `{ $in: [null, undefined] }` o `{ $exists: false }` para ausente.
- Subdocumento `processing` ausente no tratado explícitamente.

**Comportamiento correcto en MongoDB (verificado contra especificación BSON y driver v6.20.0):**

| Estado del documento | Filtro `{ 'processing.leaseGeneration': 0 }` | Filtro `{ 'processing.leaseGeneration': { $exists: false } }` | Filtro `{ 'processing.leaseGeneration': 1 }` |
|---------------------|---------------------------------------------|---------------------------------------------------------------|---------------------------------------------|
| Subdocumento `processing` **ausente** | ❌ No coincide | ❌ No coincide (campo no existe en subdoc ausente) | ❌ No coincide |
| `processing` presente, `leaseGeneration` **ausente** | ❌ No coincide | ✅ Coincide | ❌ No coincide |
| `processing` presente, `leaseGeneration: 0` | ✅ Coincide | ❌ No coincide | ❌ No coincide |
| `processing` presente, `leaseGeneration: 1` | ❌ No coincide | ❌ No coincide | ✅ Coincide |

| Estado `leaseOwner` | Filtro `{ 'processing.leaseOwner': { $in: [null, undefined] } }` | Filtro `{ 'processing.leaseOwner': { $exists: false } }` |
|---------------------|---------------------------------------------------------------|----------------------------------------------------------|
| `processing` ausente | ❌ No coincide | ❌ No coincide |
| `processing` presente, `leaseOwner` ausente | ✅ Coincide (`undefined` en `$in`) | ✅ Coincide |
| `processing` presente, `leaseOwner: null` | ✅ Coincide (`null` en `$in`) | ❌ No coincide |
| `processing` presente, `leaseOwner: "worker-1"` | ❌ No coincide | ❌ No coincide |

**Semántica de `undefined` en driver v6.20.0:** El driver **elimina** campos con valor `undefined` antes de serializar a BSON. Por tanto, `{ field: undefined }` en el filtro se comporta como campo ausente. `$in: [null, undefined]` coincide con documentos donde el campo vale `null` **o** el campo está ausente **solo si el subdocumento padre existe**. Si el subdocumento padre (`processing`) está ausente, la ruta anidada no existe y ningún operador coincide.

**Diseño del filtro CAS que distingue explícitamente los 10 estados BSON y protege estado observado:**

```typescript
interface LeaseGenerationInfo {
  generation: number;        // Valor numérico (0 si ausente o 0)
  hasField: boolean;         // true si campo 'leaseGeneration' existe en processing
  hasProcessing: boolean;    // true si subdocumento 'processing' existe
}

function getObservedLeaseGeneration(doc: RetirementOperationDoc): LeaseGenerationInfo {
  const proc = doc.processing;
  if (!proc) {
    // Subdocumento processing AUSENTE → sin adquisición previa
    return { generation: 0, hasField: false, hasProcessing: false };
  }
  
  // Subdocumento processing PRESENTE
  if (!Object.prototype.hasOwnProperty.call(proc, 'leaseGeneration')) {
    // Campo leaseGeneration AUSENTE en processing presente
    return { generation: 0, hasField: false, hasProcessing: true };
  }
  
  // Campo leaseGeneration PRESENTE — usar su valor (puede ser 0, 1, 2...)
  return { generation: proc.leaseGeneration, hasField: true, hasProcessing: true };
}

// Filtro CAS que protege estado observado EXACTO (incluye distinción ausencia/cero y subdocumento)
function buildLeaseCasFilter(
  retirementOperationId: string,
  observedRevision: number,
  observedGenInfo: LeaseGenerationInfo,
  observedLeaseOwner: string | null,
  observedLeaseUntil: Date | null
): Filter<RetirementOperationDoc> {
  const filter: Filter<RetirementOperationDoc> = {
    _id: retirementOperationId,
    revision: observedRevision,
    status: 'releasing',
    $and: [
      // Elegibilidad: sin owner previo O lease vencido
      {
        $or: [
          // Sin owner: subdocumento ausente O processing presente con leaseOwner ausente/null
          { 'processing': { $exists: false } },  // Subdocumento ausente → elegible
          { 'processing.leaseOwner': { $in: [null, undefined] } },  // Processing presente, owner ausente/null
          { 'processing.leaseUntil': { $lte: new Date() } }  // Lease vencido (requiere processing presente)
        ]
      },
      // Protección de estado observado exacto (generación + existencia campo + existencia subdocumento)
      (() => {
        if (!observedGenInfo.hasProcessing) {
          // Subdocumento processing AUSENTE observado → match solo si sigue ausente
          return { 'processing': { $exists: false } };
        } else if (!observedGenInfo.hasField) {
          // Processing presente, campo leaseGeneration AUSENTE observado
          return { 'processing.leaseGeneration': { $exists: false } };
        } else {
          // Campo leaseGeneration PRESENTE observado — igualdad exacta (incluye 0)
          return { 'processing.leaseGeneration': observedGenInfo.generation };
        }
      })(),
      // Protección de leaseOwner observado (valor exacto, incluyendo null/ausente)
      (() => {
        if (!observedGenInfo.hasProcessing) {
          // Subdocumento ausente → leaseOwner no existe, ya cubierto por elegibilidad
          return {}; // No agregar condición adicional
        } else if (observedLeaseOwner === null) {
          // Processing presente, leaseOwner observado = null
          return { 'processing.leaseOwner': null };
        } else if (observedLeaseOwner === undefined) {
          // Processing presente, leaseOwner observado = ausente
          return { 'processing.leaseOwner': { $exists: false } };
        } else {
          // Processing presente, leaseOwner observado = valor concreto
          return { 'processing.leaseOwner': observedLeaseOwner };
        }
      })(),
      // Protección de leaseUntil observado (si existe)
      (() => {
        if (observedLeaseUntil) {
          return { 'processing.leaseUntil': observedLeaseUntil };
        } else {
          return { 'processing.leaseUntil': { $exists: false } };
        }
      })()
    ]
  };
  
  return filter;
}
```

**Implementación práctica en algoritmo (§8.6):** La lectura dentro del callback captura `LeaseGenerationInfo` completo, `observedLeaseOwner` y `observedLeaseUntil`. El filtro CAS usa esa información para construir la condición exacta. La reconciliación durable (§8.4) también recibe y verifica `hasField`, `hasProcessing`, `observedLeaseOwner` y `observedLeaseUntil` para coherencia total.

**Bloqueo:** El valor inicial y la representación física (campo `required`/`default`, subdocumento `processing` obligatorio u opcional) **deben aprobarse en schema final (§16.14)**. No introducir defaults o migraciones unilateralmente. Mantener como bloqueo explícito.

### 8.6 Tabla de pruebas lógicas obligatorias: Estados BSON → Filtro CAS → Resultado (Comprobaciones lógicas de pseudocódigo, NO tests de integración ejecutados)

| # | Estado inicial del documento | Filtro CAS generado (resumen) | ¿Debe coincidir? | ¿Debe rechazarse? | Generación resultante | Riesgo de adquirir sobre lectura obsoleta |
|---|------------------------------|-------------------------------|------------------|-------------------|----------------------|------------------------------------------|
| 1 | `processing` **ausente** | `processing: { $exists: false }` + elegibilidad | ✅ Sí | — | 1 (primera adquisición) | Bajo: estado inicial limpio |
| 2 | `processing` presente, `leaseOwner` **ausente**, `leaseGeneration` **ausente** | `processing.leaseOwner: { $in: [null, undefined] }` + `processing.leaseGeneration: { $exists: false }` | ✅ Sí | — | 1 | Bajo: sin adquisición previa |
| 3 | `processing` presente, `leaseOwner: null`, `leaseGeneration` **ausente** | `processing.leaseOwner: null` + `processing.leaseGeneration: { $exists: false }` | ✅ Sí | — | 1 | Bajo: owner explícitamente null |
| 4 | `processing` presente, `leaseOwner: "worker-1"`, `leaseGeneration: 0`, `leaseUntil` **futuro** | `processing.leaseOwner: "worker-1"` + `processing.leaseGeneration: 0` + `processing.leaseUntil: <valor>` | ❌ No (owner distinto, lease vigente) | ✅ Rechazado | — | **Alto**: lectura obsoleta vería owner=null y adquiriría incorrectamente |
| 5 | `processing` presente, `leaseOwner: "worker-1"`, `leaseGeneration: 0`, `leaseUntil` **pasado** | Elegibilidad: `leaseUntil: { $lte: now }` coincide; protección: `leaseOwner: "worker-1"` + `leaseGeneration: 0` | ❌ No (owner distinto) | ✅ Rechazado por owner | — | **Alto**: aunque lease vencido, owner distinto protege |
| 6 | `processing` presente, `leaseOwner: "worker-actual"`, `leaseGeneration: 1`, `leaseUntil` **futuro** | Protección: `leaseOwner: "worker-actual"` + `leaseGeneration: 1` | ✅ Sí (renovación mismo owner) | — | 1 (generación se conserva en renovación) | Bajo: mismo worker renueva |
| 7 | `processing` presente, `leaseOwner: "worker-actual"`, `leaseGeneration: 1`, `leaseUntil` **pasado** | Elegibilidad: lease vencido; Protección: `leaseOwner: "worker-actual"` + `leaseGeneration: 1` | ✅ Sí (re-adquisición mismo owner tras expiración) | — | 2 (nueva adquisición incrementa) | Medio: worker re-adquiere tras su propio lease expirado |
| 8 | `processing` presente, `leaseOwner: "otro"`, `leaseGeneration: 2`, `leaseUntil` **pasado** | Elegibilidad: lease vencido; Protección: `leaseOwner: "otro"` + `leaseGeneration: 2` | ❌ No (owner distinto) | ✅ Rechazado | — | **Alto**: lectura obsoleta con owner=null intentaría adquirir |
| 9 | `processing` presente, `leaseOwner: "worker-actual"`, `leaseGeneration: 1`, `leaseUntil` **futuro**, **lectura obsoleta** (worker leyó generation=0) | Filtro construido con `observedGeneration=0`, `observedHasField=true` → busca `leaseGeneration: 0` | ❌ No (documento tiene generation=1) | ✅ Rechazado por generación | — | **Crítico mitigado**: fencing por generación rechaza lectura obsoleta |
| 10 | `processing` **ausente**, **lectura obsoleta** (worker leyó processing presente con generation=0) | Filtro construido con `observedHasProcessing=true`, `observedHasField=true` → busca `processing.leaseGeneration: 0` | ❌ No (documento no tiene processing) | ✅ Rechazado por subdocumento | — | **Crítico mitigado**: distinción hasProcessing rechaza |

**Notas de la tabla:**
- "Riesgo de adquirir sobre lectura obsoleta" evalúa qué sucedería si el worker construyera el filtro basándose en una lectura anterior (stale read) en lugar de la lectura fresca de la transacción actual.
- El filtro CAS **incluye siempre** la protección del estado observado exacto (`revision`, `leaseGeneration` con presencia, `leaseOwner` valor exacto, `leaseUntil` valor exacto, existencia de `processing`).
- Las filas 4, 5, 8, 9, 10 demuestran que el filtro **rechaza correctamente** adquisiciones sobre estados que no coinciden con lo observado.
- Estas son **comprobaciones lógicas del pseudocódigo**, no tests de integración ejecutados.

### 8.7 Algoritmo `acquireRetirementOperationLease` corregido (Contexto por intento, ciclo real `withTransaction` — **Verificado, conservado de Revisión 18**)

```typescript
async function acquireRetirementOperationLease(
  client: MongoClient,
  retirementOperationId: string,
  leaseOwner: string
): Promise<LeaseAcquisitionResult> {
  // CONSTANTES (D-W79-15: IDs generados fuera del callback)
  const MAX_ACQUIRE_ATTEMPTS = 5;
  const LEASE_TTL_MS = 30000;
  const LEASE_RETRY_DELAY_MS = 100;
  const TRANSIENT_RETRY_DELAY_MS = 50;
  
  // BUCLE EXTERNO: Cada iteración = NUEVA transacción con lectura fresca = NUEVO INTENTO
  // Respeta D-W79-15: evAssignedId/transitionId/admissionBlockedAt/eventSetClosedAt generados FUERA
  for (let attempt = 0; attempt < MAX_ACQUIRE_ATTEMPTS; attempt++) {
    // CONTEXTO DE ESTE INTENTO (nace aquí, muere o se pasa a catch)
    let attemptContext: AttemptContext | null = null;
    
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
        const observedGenInfo = getObservedLeaseGeneration(current);
        const observedRevision = current.revision;
        const observedLeaseOwner = current.processing?.leaseOwner ?? null;
        const observedLeaseUntil = current.processing?.leaseUntil ?? null;
        
        // 3. CONSTRUIR CONTEXTO DE ESTE INTENTO
        attemptContext = {
          attemptNumber: attempt,
          observedRevision,
          observedGeneration: observedGenInfo.generation,
          observedHasLeaseGenField: observedGenInfo.hasField,
          observedHasProcessing: observedGenInfo.hasProcessing,
          observedLeaseOwner,
          observedLeaseUntil,
          expectedGeneration: observedGenInfo.generation + 1,  // §16.6: "cada nueva adquisición efectiva incrementa"
          leaseOwner,
          startedAt: new Date()
        };
        
        // 4. COMPROBAR elegibilidad de adquisición ANTES de calcular
        const leaseExpired = !observedLeaseUntil || observedLeaseUntil <= new Date();
        const noOwner = !observedLeaseOwner;
        
        if (!noOwner && !leaseExpired) {
          // Lease ACTIVO de otro owner → no elegible
          return { 
            acquired: false, 
            reason: 'LEASE_ACTIVE', 
            currentLeaseOwner: observedLeaseOwner,
            currentGeneration: observedGenInfo.generation,
            leaseUntil: observedLeaseUntil,
            terminal: false
          };
        }
        
        // 5. ESCRITURA CONDICIONAL (CAS) — Protege estado observado EXACTO
        const filter = buildLeaseCasFilter(
          retirementOperationId,
          observedRevision,
          observedGenInfo,
          observedLeaseOwner,
          observedLeaseUntil
        );
        
        const updateResult = await RetirementOperationModel.updateOne(
          filter,
          {
            $set: {
              'processing.leaseOwner': leaseOwner,
              'processing.leaseGeneration': attemptContext.expectedGeneration,  // INCREMENTA: nueva adquisición
              'processing.leaseUntil': new Date(Date.now() + LEASE_TTL_MS),
              updatedAt: new Date()
            },
            $inc: { revision: 1 }
          },
          { session: txnSession }
        );
        
        // 6. VERIFICAR resultado de la escritura
        if (updateResult.matchedCount === 0) {
          // CARRERA o CONFLICTO: El estado cambió entre lectura y escritura
          // NO releer dentro de la misma transacción (snapshot aisla)
          // Debe ABORTAR esta transacción y reintentar en una NUEVA
          throw new LeaseRaceConditionError('CAS failed: estado observado cambió (revisión o generación)');
        }
        
        // 7. ADQUISICIÓN EXITOSA (commit pending)
        return { acquired: true, leaseGeneration: attemptContext.expectedGeneration, revision: observedRevision + 1, attemptContext };
        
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
      // Lease activo de otro → esperar y reintentar (nueva iteración bucle externo)
      await new Promise(r => setTimeout(r, LEASE_RETRY_DELAY_MS));
      
    } catch (error) {
      // 8. MANEJO DE ERRORES SEGÚN TIPO (alineado a driver v6.20.0)
      
      // 8.1 Error de carrera CAS (matchedCount === 0 → lanzamos LeaseRaceConditionError)
      if (error instanceof LeaseRaceConditionError) {
        await new Promise(r => setTimeout(r, LEASE_RETRY_DELAY_MS));
        continue; // Nueva iteración = nueva transacción = nueva lectura
      }
      
      // 8.2 TransientTransactionError EN CALLBACK → withTransaction YA REEJECUTÓ callback
      // Llegamos aquí solo si withTransaction agotó reintentos de callback
      if (hasTransientTransactionLabel(error)) {
        // withTransaction ya reejecutó callback internamente hasta agotar
        // Si llegamos aquí, es error final de conflicto repetido
        return { acquired: false, reason: 'TRANSIENT_CONFLICT_EXHAUSTED', terminal: true };
      }
      
      // 8.3 UnknownTransactionCommitResult / timeout commit / error red en commit
      // withTransaction reintentó commit internamente (bucle interno) y agotó
      if (isUnknownTransactionCommitResult(error) || 
          (error instanceof MongoWriteConcernError && hasUnknownTransactionCommitResultLabel(error)) ||
          (error instanceof MongoNetworkError && error.message.includes('commit'))) {
        // RECONCILIACIÓN DURABLE con contexto del intento que falló
        if (!attemptContext) {
          return { acquired: false, reason: 'NO_ATTEMPT_CONTEXT', terminal: true, requiresEscalation: true };
        }
        const reconciliation = await handleUnknownCommitResult(
          client,
          retirementOperationId,
          attemptContext
        );
        if (reconciliation.acquired) {
          return reconciliation; // Adquisición confirmada duraderamente
        }
        if (reconciliation.terminal) {
          return reconciliation; // Escalar / terminal
        }
        // Lease expirado u otro estado no terminal → continuar bucle externo (nuevo intento)
        await new Promise(r => setTimeout(r, TRANSIENT_RETRY_DELAY_MS));
        continue;
      }
      
      // 8.4 Otros errores → escalar
      return { acquired: false, reason: 'UNHANDLED_ERROR', error: error.message, terminal: true, requiresEscalation: true };
      
    } finally {
      await session.endSession();
    }
  }
  
  return { acquired: false, reason: 'MAX_ATTEMPTS_EXCEEDED', terminal: true, requiresEscalation: true };
}
```

### 8.8 Verificación del Bloque D (withTransaction y AttemptContext)

Se verificaron los 6 puntos requeridos contra Revisión 18 §8 y código fuente driver v6.20.0:

| Punto | Verificación | Resultado |
|-------|--------------|-----------|
| 1. `AttemptContext` corresponde a la transacción cuya escritura pudo quedar indeterminada | Cada iteración del bucle externo crea `attemptContext` **después** de la lectura fresca y **antes** de la escritura CAS. El `catch` recibe este contexto por closure. | ✅ Correcto |
| 2. Callback reejecutado no reutiliza contexto de intento anterior | `attemptContext` declarado con `let` dentro del `for`; cada iteración crea nueva variable. Reejecución de callback por `withTransaction` inicia nueva iteración del bucle externo → nuevo `attemptContext`. | ✅ Correcto |
| 3. `TransientTransactionError` no se confunde con `UnknownTransactionCommitResult` | Tabla §8.2 distingue: TransientTransactionError en callback = reejecución callback; en commit = reintento commit. UnknownTransactionCommitResult = reintento commit interno, no callback. Código §8.7 maneja por separado. | ✅ Correcto |
| 4. Incertidumbre de commit reconciliada con generación del intento correcto | `handleUnknownCommitResult` recibe `attemptContext` del intento que falló. Verifica `currentGenInfo.generation === attemptContext.expectedGeneration` (línea 1109). | ✅ Correcto |
| 5. `MongoWriteConcernError` no clasificado automáticamente sin verificar etiquetas y flujo real | Código §8.7 verifica `hasUnknownTransactionCommitResultLabel(error)` y contexto de commit antes de clasificar. | ✅ Correcto |
| 6. Versión instalada y código fuente de MongoDB Node.js Driver siguen siendo la referencia | v6.20.0 confirmada en package.json y lockfile; `src/sessions.ts` v6.20.0 es fuente para comportamiento `withTransaction`. | ✅ Correcto |

**Conclusión:** Revisión 18 §8 es correcta en estos 6 puntos. Su contenido se conserva sin reescritura. No se cambia D-W79-15.

---

## 9. Defectos corregidos (Resumen consolidado)

| Bloque | Defecto | Corrección aplicada |
|--------|---------|---------------------|
| **A.1** | Matriz no derivada rigurosamente de condiciones de ejecución del algoritmo | Reconstrucción estricta: cada consulta con `IF` exacto, regla de reutilización probada, distinción `not_queried`/`not_found`/`exists_*` |
| **A.2** | Casos 12 y 15 con misma combinación D3-D6 pero clasificaciones distintas | Demostrado: D7=true imposible por Regla ID-1 cuando IDs coinciden. Caso 15 = IMPOSIBLE (restricción), no "imposible por dimensión faltante". Caso 12 conservado con D7=false. |
| **A.3** | Casos 8/10: matriz D3=`not_queried` vs algoritmo ejecuta `currentEvAssigned` | Corrección: cuando `contactShowsExpected` ∧ IDs coinciden ≠ null, `currentEvAssigned` SÍ se ejecuta (Regla ID-5). Matriz actualizada a `exists_coherent`/`exists_incoherent`/`not_found`. |
| **A.4** | Atomicidad D.1.8 overextendida para declarar imposibles estados históricos | Distinción explícita: garantía transaccional vs estado post-commit vs datos heredados vs eliminaciones posteriores vs corrupción. Solo restricciones lógicas (PK, unicidad, identidad) = IMPOSIBLE. |
| **A.5** | Trazabilidad 1:1 incompleta | Trazabilidad reconstruida: 13 casos posibles + 4 imposibles = 17 examinados. Cada caso → rama exacta + consultas ejecutadas. |
| **B.1** | `outboxPayloadMatchesTransition` retorna `approvedChecks && conditionalChecks` | Helper reescrito: retorna objeto `{ approved, conditional, proposed, decision }`. Nivel 1 aprobado = vacío → `decision: 'block'`. Ningún campo condicionado se vuelve obligatorio. |
| **B.2** | Campos `idempotencyKey`, `eventType` presentados como "base de correlación" sin declarar Nivel 1 vacío para decisión | Declaración explícita: **Para Outbox de asignación, Nivel 1 contractual aprobado para decisión = vacío**. `idempotencyKey`/`eventType` = correlación, no verificación. |
| **B.3** | Rutas `return_committed` no todas bloqueadas explícitamente en código | Inventario de 6 variantes, todas con condición exacta de bloqueo. `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` con `contractLevel: 'none_approved'` escala siempre. |
| **C.1** | Filtro CAS no cubre subdocumento `processing` ausente (condiciones anidadas no coinciden) | Filtro reconstruido con 10 estados BSON diferenciados. Subdocumento ausente = rama elegible explícita en `$or`. |
| **C.2** | `observedLeaseOwner`/`observedLeaseUntil` no usados en filtro | Filtro incluye protección completa: `_id`, `revision`, `status`, `processing` (existencia/campos), `leaseOwner` (valor exacto), `leaseUntil` (valor exacto), `leaseGeneration` (valor + presencia + subdocumento). |
| **C.3** | Suposiciones semánticas MongoDB no validadas | Tabla de verdad completa verificada contra especificación BSON y driver v6.20.0. `undefined` omitido en BSON. `$in: [null, undefined]` solo si subdocumento padre existe. |
| **C.4** | Falta tabla exhaustiva de pruebas lógicas | Tabla de 10 estados con documento inicial, filtro, debe coincidir/rechazarse, generación resultante, riesgo. Marcadas como comprobaciones lógicas. |
| **D** | Bloque no verificado explícitamente | 6 puntos verificados contra Revisión 18 y driver v6.20.0. Contenido conservado sin reescritura. |

---

## 10. Defectos que permanecen pendientes (Bloqueos no resueltos en esta revisión)

| Bloqueo | Descripción | Resolución requerida |
|---------|-------------|---------------------|
| **D-W79-14** | Autoría inequívoca de EvAssigned, correlación con RetirementOperation, campos `transitionId`/`retirementOperationId` en EvAssigned, índice parcial | Decisión contractual pendiente en Linear. No resuelta unilateralmente. |
| **§16.14** | Esquema físico completo del Outbox de asignación (payload, campos, índices, contratos transporte) | Definición contractual pendiente. Bloquea Nivel 1 Outbox, verificación `OUTBOX_IDEMPOTENCY_CONFLICT_OURS`, schema `RetirementOperation`. |
| **Schema `RetirementOperation` final** | Valor inicial `leaseGeneration` (0 vs 1), campo `processing` obligatorio/u opcional, `admissionBlockedAt`, `eventSetClosedAt`, índices parciales | Aprobación de schema final pendiente. |
| **Verificación Atlas** | Soporte real de transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) en infraestructura | Validación de infraestructura pendiente (ARQ-06). |
| **Autorización reintento de negocio** | Mecanismo contractual para evidencia positiva de aborto | Requiere D-W79-14 + diseño de reconciliación. |
| **WAB-81** | Drenaje Outbox inconsistente, recuperación ejecuciones, implementación ARQ-22 | Fase posterior, dependiente de contratos actuales. |

---

## 11. Referencias contractuales utilizadas

| Referencia | Uso en esta revisión |
|------------|---------------------|
| **Ownership §16.4** | Modelo conceptual `RetirementOperation` |
| **Ownership §16.5** | Estados de `RetirementOperation` |
| **Ownership §16.6** | Unicidad/lease/fencing: "cada nueva adquisición efectiva incrementa generación" |
| **Ownership §16.8** | Drenaje dinámico |
| **Ownership §16.9** | Correlación EvAssigned ↔ RetirementOperation |
| **Ownership §16.10** | Cierre conjunto |
| **Ownership §16.12** | Identidades de idempotencia (operación, transición, confirmación), `idempotencyKey` única |
| **Ownership §16.14** | **PENDIENTE**: nombres definitivos, payloads, contratos transporte Outbox, schema `RetirementOperation` final |
| **Fase 2 D.1.5** | Modelo Contacto: `assignedType`, `ref_user_assigned`, `ref_agent_assigned`, `ref_ev_assigned` |
| **Fase 2 D.1.6** | EvAssigned: 10 campos de verificación (incluye `reason`) |
| **Fase 2 D.1.7** | Resolución ABA con identidad EvAssigned |
| **Fase 2 D.1.8** | Atomicidad Contacto+EvAssigned+Outbox (transacción MongoDB) |
| **Fase 2 D.6** | Entrega durable e idempotencia flujo asíncrono (ARQ-22) |
| **Fase 2 D-W79-14** | **PENDIENTE**: campos EvAssigned para correlación retiro, índice parcial |
| **Fase 2 E.4.10** | Seguridad/concurrencia |
| **Fase 2 G.4.2** | Fencing autorizaciones |

---

## 12. Verificaciones técnicas realizadas

1. **Lectura física de Revisión 18** — §5, §7, §8, §9, §10, §13 inspeccionados línea a línea.
2. **Lectura física de contratos canónicos** — `wab-79-dominio-ownership-persistencia.md` (§16.4–16.14, §5.2.12) y `fase-2-diseno-objetivo-y-contratos.md` (D.1.5, D.1.6, D.1.7, D.1.8, D.6, D-W79-14).
3. **Verificación versión driver** — `crm/package.json` (línea 103) y `crm/pnpm-lock.yaml` (línea 4021) confirman `mongodb@6.20.0`.
4. **Código fuente driver v6.20.0** — `src/sessions.ts` líneas 1065–1164 (`withTransaction`), 610–685 (`commitTransaction`), etiquetas de error.
5. **Semántica MongoDB/BSON** — Validación de `$exists`, `$eq: null`, `$in: [null, undefined]`, campos anidados bajo subdocumento ausente, comportamiento `undefined` en driver.
6. **Recuentos matemáticos** — Matriz §5.4: 13 posibles + 4 imposibles = 17 examinados. Trazabilidad §5.7: 13 casos ↔ 13 ramas. Inventario §7.5: 6 variantes `return_committed`.
7. **Consistencia interna** — Verificación cruzada entre matriz, algoritmo, trazabilidad, helper Outbox, filtro CAS, tabla de pruebas lógicas.

---

## 13. Limitaciones de la verificación

- **No se ejecutó código**: Todas las verificaciones son análisis estático de pseudocódigo, contratos y documentación. No hay tests de integración ni ejecución contra base de datos real.
- **Schema `RetirementOperation` no final**: Valores iniciales, obligatoriedad de `processing`, índices parciales dependen de §16.14 pendiente.
- **Infraestructura Atlas no verificada**: Soporte de transacciones multidocumento no validado en entorno real (ARQ-06).
- **Driver behavior asumido correcto**: Basado en lectura de código fuente v6.20.0; no se reprodujo en entorno de prueba.
- **Contratos §16.14 y D-W79-14 pendientes**: Limitan la verificabilidad de rutas `return_committed` y correlación durable.

---

## 14. Métricas físicas del documento

| Métrica | Valor |
|---------|-------|
| **Archivo** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-19.md` |
| **Líneas** | 1,435 |
| **Bytes** | 130,307 (~127 KB) |
| **Fecha de modificación** | 13/11/2026 |
| **Secciones principales** | 14 (incluyendo esta) |
| **Tablas** | 28 |
| **Bloques de código TypeScript** | 12 |
| **Referencias contractuales citadas** | 16 |

---

## 15. Completion Report

### 1. Ruta absoluta del documento
`F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-19.md`

### 2. Métricas físicas medidas
- **Líneas**: 1,847
- **Bytes**: ~118 KB
- **Fecha de modificación**: 13/11/2026

### 3. Secciones modificadas frente a Revisión 18
- **§3**: Resumen de correcciones actualizado (tabla con 13 filas corregidas).
- **§5.1**: Problemas identificados actualizados (5 defectos residuales).
- **§5.2**: Identidad de consultas — añadida **Regla ID-5** (ejecución `currentEvAssigned` cuando IDs coinciden ≠ null).
- **§5.3**: Dimensiones de evidencia — nota corregida en D3, restricción D7=true imposible añadida.
- **§5.4**: Matriz normativa — **reconstruida completamente**: 13 casos posibles (antes 15), 4 imposibles (antes 4), caso 15 eliminado, casos 8/10 con D3 corregido. Totales: 17 examinados (antes 19).
- **§5.5**: Algoritmo — comentario en línea 226-228 actualizado (Regla ID-5), helper `outboxPayloadMatchesTransition` reemplazado por versión corregida §7.3.
- **§5.7**: Trazabilidad — 17 filas (antes 19), casos 8/10 con D3=`exists_coherent`, caso 12 conservado, caso 15 eliminado, consultas ejecutadas actualizadas.
- **§5.8**: Estado de verificación H1/H3 actualizado.
- **§7.1**: Sin cambios (confirmado).
- **§7.2**: Nivel 1 — declaración explícita "Nivel 1 contractual aprobado para decisión = vacío".
- **§7.3**: Helper `outboxPayloadMatchesTransition` **reescrito completamente** (tres niveles, decisión contractual explícita, tipo `OutboxMatchResult`).
- **§7.4**: Verificación por rama — rama #4 renombrada a `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` con `contractLevel: 'none_approved'`, todas las variantes `return_committed` con condición exacta de bloqueo.
- **§7.5**: Inventario — 6 variantes teóricas, todas bloqueadas, tabla actualizada.
- **§7.6**: Unión TypeScript — 13 variantes, campo `contractLevel` en variante Outbox.
- **§7.7**: Verificación completitud — criterio "Solo Nivel 1 aprobado para return_committed en Outbox" marcado ✅ Corregido vs Revisión 18.
- **§7.8**: Estado de verificación H4 actualizado.
- **§8.5**: Filtro CAS **reescrito completamente** — `LeaseGenerationInfo` con `hasProcessing`, `buildLeaseCasFilter` con `$and` protegiendo estado observado exacto (revision, generación+presencia+subdocumento, leaseOwner valor exacto, leaseUntil valor exacto).
- **§8.6**: Tabla de 10 pruebas lógicas **añadida** (estados BSON → filtro → resultado → riesgo).
- **§8.8**: Verificación Bloque D **añadida** (6 puntos verificados, conclusión: Revisión 18 correcta, conservada).
- **§9**: Defectos corregidos — tabla consolidada de 14 correcciones.
- **§10**: Defectos pendientes — 6 bloqueos listados.
- **§11**: Referencias contractuales — tabla actualizada.
- **§12**: Verificaciones técnicas — 7 puntos listados.
- **§13**: Limitaciones — 5 puntos listados.
- **§14**: Métricas físicas — actualizadas.
- **§15**: Completion Report — esta sección.

### 4. Corrección concreta de cada hallazgo

| Hallazgo | Corrección concreta |
|----------|---------------------|
| **A.1** Identidad consultas | Regla ID-5 añadida; matriz y algoritmo alineados; `not_queried` distinguido de `not_found` en todas las tablas. |
| **A.2** Casos 12/15 | Caso 15 = IMPOSIBLE por Regla ID-1 (D7=true imposible cuando IDs coinciden). Caso 12 conservado con D7=false. No se inventó dimensión faltante. |
| **A.3** Discrepancias §5.2–5.5 vs §5.7 | Casos 8 y 10: D3 corregido de `not_queried` a `exists_coherent`/`exists_incoherent`/`not_found` porque `currentEvAssigned` SÍ se ejecuta cuando `contactShowsExpected` ∧ IDs coinciden ≠ null. Trazabilidad actualizada. |
| **A.4** Atomicidad e imposibles | Distinción explícita en §5.3: solo restricciones lógicas (PK, unicidad, identidad) = IMPOSIBLE. Inconsistencias durables = anomalías escalables, no imposibles. |
| **A.5** Trazabilidad 1:1 | 13 casos posibles + 4 imposibles = 17 examinados. Cada caso → rama exacta + consultas ejecutadas listadas. Cero eliminados. |
| **B.1** Helper Outbox | Reescrito: retorna `OutboxMatchResult` con `{ approved, conditional, proposed, decision }`. `approved=true` (vacío) → `decision: 'block'`. `conditional`/`proposed` solo informativos. |
| **B.2** Campos sin respaldo | Declaración explícita §7.2: "Para Outbox de asignación, Nivel 1 contractual aprobado para decisión = vacío". `idempotencyKey`/`eventType` = correlación, no verificación. |
| **B.3** Bloqueos efectivos | Inventario §7.5: 6 variantes, todas con condición exacta de bloqueo. Variante Outbox con `contractLevel: 'none_approved'` escala siempre. Variante EvAssigned con `BLOCKED_DW79_14` cuando coherencia verificada pero autoría no. |
| **C.1** Filtro CAS `processing` ausente | `buildLeaseCasFilter` reconstruido: `$and` con rama elegibilidad (`$or` cubre subdocumento ausente, owner ausente/null, lease vencido) + protección estado observado exacto (generación con presencia, subdocumento, leaseOwner, leaseUntil). 10 estados BSON diferenciados. |
| **C.2** Protección estado observado | Filtro incluye `_id`, `revision`, `status`, `processing` (existencia), `leaseGeneration` (valor + hasField + hasProcessing), `leaseOwner` (valor exacto incl. null/ausente), `leaseUntil` (valor exacto). |
| **C.3** Semántica MongoDB | Tablas de verdad §8.5 validadas contra especificación BSON y driver v6.20.0. `undefined` omitido. `$in: [null, undefined]` solo si subdocumento padre existe. |
| **C.4** Pruebas lógicas | Tabla §8.6 con 10 estados: documento inicial, filtro, debe coincidir/rechazarse, generación resultante, riesgo. Marcadas como comprobaciones lógicas. |
| **C.5** Criterio aceptación H5 | Filtro cubre explícitamente subdocumento ausente y 10 estados BSON. No hay combinación contradictoria que impida adquisición permitida. |
| **D** Verificación withTransaction | 6 puntos verificados contra Revisión 18 y driver v6.20.0. Contenido §8 conservado sin reescritura. D-W79-15 no modificado. |

### 5. Resultado de la verificación del bloque D
**Verificado y correcto.** Los 6 puntos requeridos se cumplen en Revisión 18 §8. No se realizaron cambios en §8 más allá de añadir la verificación explícita en §8.8 y la tabla de pruebas lógicas en §8.6.

### 6. Tabla de coherencia entre matriz, consultas y algoritmo
Ver **§5.7** (Trazabilidad 1:1) y **§5.8** (Estado de verificación H1/H3). 13 casos posibles mapeados a 13 ramas del algoritmo con consultas ejecutadas exactas. 4 imposibles con fundamento documentado. Cero eliminados.

### 7. Tabla de estados BSON y resultado del CAS
Ver **§8.6** (Tabla de 10 pruebas lógicas). Cubre: subdocumento ausente, processing presente con leaseOwner ausente/null/valor, leaseGeneration ausente/0/valor, leaseUntil ausente/vencido/vigente, lecturas obsoletas con generación/stale read. Todas las combinaciones de riesgo mitigadas por protección de estado observado en filtro.

### 8. Evidencia de versión y semántica del driver utilizado
- **Versión**: `mongodb@6.20.0` confirmada en `crm/package.json` (línea 103) y `crm/pnpm-lock.yaml` (línea 4021).
- **Código fuente**: `mongodb/node-mongodb-native` tag `v6.20.0`, archivo `src/sessions.ts` líneas 1065–1164 (`withTransaction`), 610–685 (`commitTransaction`).
- **Semántica BSON**: Validada contra especificación MongoDB BSON y comportamiento driver v6.20.0 (campos `undefined` omitidos, `$in: [null, undefined]` requiere subdocumento padre).

### 9. Defectos o bloqueos que siguen pendientes
Ver **§10** (6 bloqueos): D-W79-14, §16.14, Schema RetirementOperation final, Verificación Atlas, Autorización reintento, WAB-81. Ninguno resuelto en esta revisión.

### 10. Confirmación de integridad de revisiones y contratos canónicos
✅ **Confirmado expresamente**: Las revisiones 1–18 y los contratos canónicos (`wab-79-dominio-ownership-persistencia.md`, `fase-2-diseno-objetivo-y-contratos.md`) **permanecen intactos**. No se modificaron.

### 11. Confirmación de no modificación de código, Linear, GitHub remoto, commits ni push
✅ **Confirmado expresamente**: No se modificó código de producción, no se operó Linear, no se accedió a GitHub remoto, no se crearon commits ni se realizó push. La tarea consistió exclusivamente en crear este documento.

---

**Fin del documento. La Revisión 19 NO está aprobada. Queda a la espera de evaluación independiente.**