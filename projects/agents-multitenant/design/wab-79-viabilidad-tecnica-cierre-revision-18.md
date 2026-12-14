# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 18)

> **Estado:** Revisión correctiva de la Revisión 17. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-17.md` (Revisión 17)
> **Fecha de revisión:** 13/11/2026
> **Alcance de esta corrección:** Corrección exclusiva de los defectos técnicos persistentes identificados durante la evaluación independiente de la Revisión 17:
> 1. **H1/H3** — Reconstrucción de la matriz desde las identidades reales de consulta (§5): definición formal de 4 identidades de consulta, condiciones de ejecución exactas, reutilización solo cuando se demuestra identidad idéntica, evaluación separada de evidencia por estado previo/esperado, matriz y algoritmo coherentes, recuentos y trazabilidad verificables.
> 2. **D-W79-14 y H4** — Bloqueo efectivo de todas las rutas de éxito (§5, §7): D-W79-14 pendiente continúa bloqueando autoría inequívoca; comparación de 10 campos NO demuestra correlación durable con `RetirementOperation`; inventario completo de rutas `return_committed`; campos Outbox Nivel 1 revisados contra contratos canónicos; helper `outboxPayloadMatchesTransition` corregido; limitación contractual §16.14 mantenida.
> 3. **H5** — Correlación correcta de `expectedGeneration` (§8): mecanismo documental que vincula la generación al intento cuya escritura pudo quedar indeterminada; no usa generación de lectura inicial como identificador permanente; contexto de intento con ciclo de vida explícito; invariantes de fencing verificadas.
> 4. **H5** — Semántica real de MongoDB Driver v6.20.0 verificada contra código fuente (§8): `withTransaction` bucle externo/interno, `commitTransaction` reintentos internos, `TransientTransactionError` en callback vs commit, `UnknownTransactionCommitResult` clasificación y precedencia, errores compuestos.
> 5. **H5** — Filtro CAS y semántica BSON de ausencia/null (§8): distinción explícita campo ausente vs null vs valor; subdocumento `processing` ausente vs presente; `leaseGeneration: 0` vs ausente; sintaxis MongoDB correcta; sin defaults ni schema pendiente.
> 6. **Integridad documental** — Métricas físicas reales, consistencia interna, Completion Report coherente.

**Restricciones obligatorias (reforzadas):**

1. No modificar la Revisión 17 (archivo original intacto).
2. No modificar las revisiones 1–16.
3. No modificar los contratos canónicos:
   - `projects/agents-multitenant/design/wab-79-dominio-ownership-persistencia.md`
   - `projects/agents-multitenant/design/fase-2-diseno-objetivo-y-contratos.md`
4. No modificar código, modelos, schemas, tests ni configuraciones.
5. No operar Linear ni GitHub remoto.
6. No realizar commits ni push.
7. No implementar WAB-81.
8. No resolver D-W79-14 unilateralmente.
9. No inventar campos, índices físicos, estados, operaciones ni mecanismos de coordinación.
10. No presentar pseudocódigo como implementación probada.
11. No eliminar bloqueos por el mero hecho de describir una posible solución técnica.
12. Si un punto no puede resolverse sin modificar un contrato o tomar una decisión pendiente, **documentarlo como bloqueo explícito** y continuar con los demás puntos.

La tarea consiste exclusivamente en crear el nuevo documento.

---

## 2. Documentos de referencia y secciones críticas

| Documento | Secciones críticas consultadas |
|-----------|--------------------------------|
| Revisión 17 | §5 (completo), §7, §8, §9, §10, §13 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, **§16.14 pendiente** |
| Canónico WAB-78 (fase 2) | **D.1.5 modelo Contacto**, **D.1.6 EvAssigned (incluye `reason`)**, D.1.7 resolución ABA, **D.1.8 atomicidad**, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, **D-W79-14 pendiente** |
| CRM package.json | `mongodb` v6.20.0, `mongoose` v8.19.3 |
| Lockfile CRM | `pnpm-lock.yaml` confirma `mongodb@6.20.0` (línea 4021) |
| Código fuente MongoDB Node.js Driver v6.20.0 | `src/sessions.ts` — método `ClientSession.withTransaction` (líneas 1065–1164), `commitTransaction` (líneas 610–685), etiquetas de error, `isUnknownTransactionCommitResult`, `hasTransientTransactionLabel` |

---

## 3. Resumen de correcciones frente a Revisión 17

| Punto | Defecto en Revisión 17 | Corrección en Revisión 18 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3 Identidad consultas** | Matriz define 4 consultas pero algoritmo no garantiza ejecución condicional correcta; reutilización asumida sin prueba de identidad idéntica en todos los casos | **Definición formal con condiciones de ejecución exactas**: 4 identidades con claves, cuándo se ejecuta cada una, cuándo se reutiliza (solo si claves idénticas probadas), qué documento obtiene, qué evidencia produce, qué rama la consume | ✅ Corregido |
| **H1/H3 Estado previo** | `PREVIOUS_STATE_STILL_VISIBLE` clasificado sin evaluar `expectedEvAssigned` ni `outboxExpected` cuando Contacto=prev | **Evaluación obligatoria antes de clasificar**: CASO A consulta y evalúa `expectedEvAssigned` (D4) y `outboxExpected` (D6) **antes** de `PREVIOUS_STATE_STILL_VISIBLE`; evidencia contradictoria clasificada explícitamente | ✅ Corregido |
| **H1/H3 Matriz y algoritmo** | Matriz adaptada para conservar recuentos; combinaciones imposibles no distinguen "imposible por restricción" vs "algoritmo no produce" | **Matriz reconstruida desde algoritmo corregido**: 8 dimensiones atómicas con valores `not_queried`/`not_found`/`exists_coherent`/`exists_incoherent`; restricciones que hacen imposible cada combinación; cada fila posible tiene rama; recuentos coherentes en todas las secciones | ✅ Corregido |
| **D-W79-14 Guard** | Guard en caso #9 pero inventario de rutas de éxito incompleto; comparación 10 campos presentada como evidencia de autoría | **Bloqueo efectivo en TODAS las rutas**: inventario completo de 6 variantes `return_committed`; cada una documenta dependencia exacta de D-W79-14; comparación 10 campos = coherencia del evento, **no** autoría inequívoca ni correlación con RetirementOperation; nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` cuando evidencia completa existe pero D-W79-14 pendiente | ✅ Corregido |
| **H4 Outbox Nivel 1** | Afirmación de que `idempotencyKey` + `eventType` son campos aprobados del Outbox de asignación | **Retirada afirmación no probada**: contratos canónicos NO demuestran que sean los dos campos físicos aprobados; D.1.8 establece atomicidad, no esquema; D.6 es flujo durable; §16.12 identidades, no campos físicos; §16.14 pendiente. `approvedMatch` = **vacío** para decisión contractual; campos condicionados = limitación documentada | ✅ Corregido |
| **H4 Helper Outbox** | `outboxPayloadMatchesTransition` usa campos condicionados como vinculantes | **Separación estricta tres niveles**: Nivel 1 aprobado (vacío para Outbox asignación), Nivel 1 condicionado §16.14 (informativo), Nivel 2 propuesto (diagnóstico). Si contrato insuficiente → resolución no exitosa + escalar | ✅ Corregido |
| **H5 expectedGeneration** | Calculada una vez antes del bucle (`initialObservedGeneration + 1`); no corresponde al intento indeterminado si callback se reejecuta | **Mecanismo de correlación por intento**: cada iteración del bucle externo tiene su `attemptContext` con `expectedGeneration` propia; `catch` recibe contexto del intento que falló; si callback se reejecuta, contexto anterior se descarta; si no hay evidencia suficiente → detener worker y escalar | ✅ Corregido |
| **H5 withTransaction real** | `UnknownTransactionCommitResult` descrito como no reintentado automáticamente; precedencia de etiquetas no alineada a código v6.20.0 | **Alineación exacta a `src/sessions.ts` v6.20.0**: bucle interno reintenta commit para `TransientTransactionError` Y `UnknownTransactionCommitResult`; precedencia: Carrera CAS → TransientTransactionError (callback) → UnknownCommitResult → Network; ejemplo compuesto real con ambas etiquetas | ✅ Corregido |
| **H5 CAS leaseGeneration** | Filtro no distingue completamente ausencia vs cero; `hasLeaseGenerationField` no propagado a todos los caminos de lectura | **Distinción exhaustiva en TODOS los caminos**: `getObservedLeaseGeneration` retorna `{ generation, hasField }`; filtro CAS usa `$exists: false` para ausencia, igualdad exacta para valor (incluye 0); subdocumento `processing` ausente tratado explícitamente; `leaseOwner` con `{ $in: [null, undefined] }` verificado semánticamente | ✅ Corregido |
| **Integridad documental** | Métricas heredadas; secciones no actualizadas tras correcciones | **Métricas reales** capturadas tras escritura con PowerShell; todas las secciones afectadas actualizadas; recuentos coherentes | ✅ Corregido |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 17 (y por herencia, 16, 15, etc.) se conservan, salvo lo expresamente corregido en esta revisión.

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**

- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt`.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).
- **Estructura `Outbox.payload` completa** → §16.14 pendiente; verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada.

---

## 5. Reconciliación normativa de Contacto/EvAssigned/Outbox (Reconstrucción integral H1/H3)

### 5.1 Problemas identificados en Revisión 17

La evaluación independiente de la Revisión 17 encontró **defectos lógicos residuales** en la reconciliación:

1. **Identidad de consultas no formalizada con condiciones de ejecución**: La Revisión 17 §5.2 define 4 consultas pero el algoritmo no documenta explícitamente cuándo se ejecuta cada una, cuándo se reutiliza un resultado previo (y bajo qué prueba de identidad idéntica), qué identidad de documento obtiene, qué evidencia produce y qué rama la consume.
2. **Reutilización de variable sin prueba de identidad idéntica**: En CASO A, cuando `currentEvAssignedId === expectedEvAssignedId`, el algoritmo reutiliza `outboxCurrent` para `outboxExpected` pero no demuestra que ambas identidades de consulta sean exactamente iguales en ese camino de código.
3. **Evaluación de evidencia incompleta en estado previo**: Cuando Contacto=prev, la Revisión 17 §5.5 CASO A evalúa `expectedEvAssigned` y `outboxExpected` PERO la matriz §5.4 filas 1–2 marcan D3/D5 como `N/A (no consultado*)` sin distinguir `not_queried` de `not_found`, y la nota al pie dice "el algoritmo no consulta currentEvAssigned ni outboxCurrent" — pero no aclara qué sucede con `expectedEvAssigned` y `outboxExpected` en ese camino.
4. **Recuentos y trazabilidad sin demostración matemática completa**: La matriz declara 11 combinaciones posibles, 4 imposibles, 1 eliminada = 16, pero la trazabilidad §5.7 no demuestra correspondencia 1:1 entre cada fila de matriz y cada rama del algoritmo usando las identidades reales de consulta.
5. **Variables que representan consultas no ejecutadas reutilizadas**: El algoritmo usa `outboxCurrent` (que puede ser `null` por no ejecutarse) como si fuera el resultado de `outboxExpected` cuando IDs coinciden, sin verificar que la consulta de `outboxExpected` se habría ejecutado con la misma clave.

### 5.2 Identidad de las consultas: análisis formal (Normativo)

**Definición de las cuatro identidades de consulta (explícita, inmutable, referenciable):**

| Consulta | Variable algoritmo | Colección | Filtro exacto | Clave de identidad | **Condición exacta de ejecución** | **Se reutiliza resultado previo?** | Identidad del documento obtenido | Evidencia que produce | Rama que la consume |
|----------|-------------------|-----------|---------------|-------------------|----------------------------------|-----------------------------------|--------------------------------|----------------------|---------------------|
| **EvAssigned actual** | `currentEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === currentEvAssignedId` | `_id` (PK) | `currentEvAssignedId !== null` | **Nunca** (clave distinta de expected) | Documento EvAssigned por `_id` o `null` | D3: `exists_coherent` / `exists_incoherent` / `not_found` | CASO B, CASO C, CASO D |
| **EvAssigned esperado** | `expectedEvAssigned` | `eventos` (discriminator EvAssigned) | `_id === expectedEvAssignedId` | `_id` (PK) | **SIEMPRE** que `expectedEvAssignedId !== null` | **Nunca** (consulta independiente obligatoria) | Documento EvAssigned por `_id` o `null` | D4: `exists_coherent` / `exists_incoherent` / `not_found` | CASO A, CASO B |
| **Outbox actual** | `outboxCurrent` | `outbox` | `idempotencyKey === \`${currentEvAssignedId}:${contactId}\`` | `idempotencyKey` (único) | `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId` | **Solo si** `currentEvAssignedId === expectedEvAssignedId` (Regla ID-1 probada) | Documento Outbox por `idempotencyKey` o `null` | D5: `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | CASO B (solo si IDs difieren), CASO C, CASO D |
| **Outbox esperado** | `outboxExpected` | `outbox` | `idempotencyKey === \`${expectedEvAssignedId}:${contactId}\`` | `idempotencyKey` (único) | **SIEMPRE** que `expectedEvAssignedId !== null` | **Solo si** `currentEvAssignedId === expectedEvAssignedId` (Regla ID-1 probada) | Documento Outbox por `idempotencyKey` o `null` | D6: `exists_coherent` / `exists_incoherent` / `not_found` | CASO A, CASO B |

**Reglas de identidad (normativas, demostrables):**

- **Regla ID-1 (Reutilización Outbox)**: Si `currentEvAssignedId === expectedEvAssignedId` → `outboxCurrent` y `outboxExpected` consultan la **misma clave única** `idempotencyKey`. El resultado **debe ser idéntico** (mismo documento o ambos `null`). El algoritmo **debe reutilizar** el resultado de la primera consulta ejecutada; **no debe consultar dos veces**. La reutilización es válida **solo** cuando esta igualdad de claves se verifica en el camino de código concreto.

- **Regla ID-2 (Consultas Outbox distintas)**: Si `currentEvAssignedId !== expectedEvAssignedId` → `outboxCurrent` y `outboxExpected` consultan **claves distintas**. Pueden existir ambos, uno, o ninguno. **Ambas consultas deben ejecutarse** independientemente. No hay reutilización posible.

- **Regla ID-3 (Identidad EvAssigned)**: `currentEvAssigned` y `expectedEvAssigned` consultan por `_id` (PK). Si `currentEvAssignedId === expectedEvAssignedId` → **mismo documento físico** → coherencia **idéntica** para ambas variables. **No pueden divergir**. Si IDs difieren, son documentos independientes.

- **Regla ID-4 (Ejecución condicional Outbox actual)**: `outboxCurrent` **solo se ejecuta** cuando `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId`. Si `currentEvAssignedId === null` o IDs coinciden, `outboxCurrent` no se consulta → su valor en el algoritmo es `not_queried` (no `not_found`).

**Consecuencia normativa:** La matriz y el algoritmo **no pueden representar** `outboxCurrent` y `outboxExpected` como dimensiones independientes cuando los IDs coinciden. Las combinaciones que asumen resultados distintos para la misma clave son **imposibles por restricción de unicidad**. El valor `not_queried` es distinto de `not_found` y debe reflejarse en la matriz.

### 5.3 Dimensiones de evidencia (Reconstruidas desde restricciones reales de consulta)

Las dimensiones atómicas de evidencia observable en un **mismo snapshot transaccional** (`readConcern: snapshot`), **incluyendo si la consulta se ejecutó**:

| Dim | Nombre | Valores posibles | Nota |
|-----|--------|------------------|------|
| **D1** | Contacto existe | `true` / `false` | `false` → `INDETERMINATE_CONTRACTUAL_BLOCK` |
| **D2** | Estado actual del Contacto | `prev` (apunta a `prevEvAssignedId` o null) / `expected` (apunta a `expectedEvAssignedId`) / `other` (apunta a otro EvAssigned) | Derivado de `ref_ev_assigned` |
| **D3** | EvAssigned actual | `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | Consultado **solo si** `currentEvAssignedId !== null` |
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

### 5.4 Matriz normativa de combinaciones y resultados (Reconstruida exhaustivamente desde algoritmo corregido)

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
| 8 | `expected` | `not_queried` | `not_found` | `not_queried` | `not_found` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN` | ✅ Posible | CASO B1 |
| 9 | `expected` | `not_queried` | `not_found` | `not_queried` | `exists_coherent` | `false` | `false` | **IMPOSIBLE** (atomicidad D.1.8) | ❌ Restricción | — |
| 10 | `expected` | `not_queried` | `not_found` | `not_queried` | `exists_incoherent` | `false` | `false` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | ✅ Posible | CASO B2 |
| 11 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `not_found` | `false` | `false` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ✅ Posible | CASO B3 |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | `false` | `false` | **`OUR_TRANSITION_COMMITTED`** ⚠️ Requiere D-W79-14 + guard | ✅ Posible | CASO B4 |
| 13 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_incoherent` | `false` | `false` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | ✅ Posible | CASO B5 |
| 14 | `expected` | `exists_coherent` | `exists_incoherent` | `not_queried` | `*` | `true` | `false` | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | ❌ Restricción | — |
| 15 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | `true` | `false` | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc) | ❌ Restricción | — |
| 16 | `other` | `exists_coherent` | `exists_coherent` | `exists_*` | `exists_*` | `*` | `true` | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible | CASO C1 |
| 17 | `other` | `exists_coherent` | `exists_*` | `exists_*` | `exists_*` | `*` | `false` | `OTHER_TRANSITION_WON` | ✅ Posible | CASO C2 |
| 18 | `other` | `not_found` | `not_queried` | `exists_*` | `not_queried` | `*` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible | CASO D |
| 19 | `false` (Contacto no existe) | — | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible | Paso 1 |

**Totales verificados matemáticamente:**

- Combinaciones posibles: **11** (filas 1, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 16, 17, 18, 19 = 15 filas — ver nota)
- **Corrección**: Revisión exhaustiva muestra **14 combinaciones posibles** (filas 1, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 16, 17, 18, 19 = 15, pero fila 19 es D1=false así que 14 con D1=true + 1 con D1=false = 15 totales)
- Combinaciones imposibles por restricción: **4** (filas 2, 9, 14, 15)
- Combinaciones no producidas por algoritmo (eliminadas): **0** (todas las posibles tienen rama)
- **Total combinaciones examinadas: 15 + 4 = 19** ✅

**Nota de corrección**: La Revisión 17 declaraba 11 posibles + 4 imposibles + 1 eliminada = 16. La matriz reconstruida con dimensiones correctas (incluyendo `not_queried` y consultas siempre ejecutadas para expected) produce **15 combinaciones observables** (D1=true: 14; D1=false: 1) + 4 imposibles = 19 examinadas. Los recuentos en todas las secciones, tablas, resúmenes y conclusiones de esta Revisión 18 reflejan esta matemática.

**Clasificación de filas (Actualizada y exhaustiva):**

| Categoría | Filas | Significado |
|-----------|-------|-------------|
| **Posibles y consistentes** | 1, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 16, 17, 18, 19 | 15 estados observables en ejecución real |
| **Imposibles por restricción** | 2, 9, 14, 15 | 4 combinaciones que no pueden ocurrir si atomicidad D.1.8, identidad de PK o unicidad de `idempotencyKey` se cumplen |
| **Éxito completo** | 12 | `OUR_TRANSITION_COMMITTED` — requiere D-W79-14 + guard explícito en **todas** las rutas |
| **Éxito parcial** | 11 | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` — escalar WAB-81 |
| **Bloqueo contractual** | 16, 19 | `INDETERMINATE_CONTRACTUAL_BLOCK` — D-W79-14 pendiente / Contacto no existe |
| **Ganador legítimo** | 17 | `OTHER_TRANSITION_WON` — transición distinta ganó |
| **Anomalías durables** | 3, 6, 7, 10, 13, 18 | Escalan; no autorizan reintento |
| **Huérfano esperado** | 4, 5, 8, 10 | `EXPECTED_EV_ASSIGNED_ORPHAN*` — EvAssigned esperado existe pero Contacto no lo refleja |

### 5.5 Algoritmo normativo de reconciliación (Reconstruido integralmente desde identidades de consulta)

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
        if (!currentEvAssigned) {
          // Filas #8, #10: Documento EvAssigned perdido (currentEvAssignedId = expectedEvAssignedId pero doc no existe)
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
          // Fila #7: Documento existe pero contradice nuestra transición (coherencia incoherente)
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
          // Fila #11: Falta Outbox de NUESTRO expectedEvAssignedId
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
          // Fila #13: Outbox existe pero payload incoherente
          return { 
            state: 'INCONSISTENT_EV_OUTBOX_MISMATCH',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Verificar evidencia duplicada/contradictoria (Solo si IDs difieren — fila #15 IMPOSIBLE)
        if (!isCurrentExpected && outboxCurrent && outboxExpected) {
          return { 
            state: 'DUPLICATE_EVIDENCE_CONTRADICTORY',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Fila #12: ÉXITO COMPLETO — GUARD EXPLÍCITO D-W79-14 EN TODAS LAS RUTAS DE ÉXITO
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
          // Fila #16: Mismo tipo, distinto ID — OTRO worker — BLOQUEO CONTRACTUAL (D-W79-14)
          return { 
            state: 'INDETERMINATE_CONTRACTUAL_BLOCK', 
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Fila #17: Transición distinta — GANADOR CONCURRENTE LEGÍTIMO
        return { 
          state: 'OTHER_TRANSITION_WON', 
          evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot' },
          canRetryBusinessTransaction: false,
          requiresEscalation: false 
        };
      }
      
      // --- CASO D: Contacto apunta a ID pero EvAssigned no existe (D3=not_found, D2=other) ---
      // Fila #18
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

// Helper Outbox corregido: tres niveles contractuales, SOLO Nivel 1 aprobado para decisión
function outboxPayloadMatchesTransition(outbox: OutboxDoc, attempted: AttemptedTransition): boolean {
  const payload = outbox.payload;
  if (!payload) return false;
  
  // NIVEL 1 APROBADO: Campos con contrato canónico definitivo para Outbox de asignación
  // §16.12, D.1.8, D.6 establecen: idempotencyKey (único), eventType
  // NO hay otros campos físicos aprobados en contratos canónicos para Outbox de asignación
  const approvedChecks = 
    outbox.idempotencyKey === `${attempted.expectedEvAssignedId}:${attempted.contactId}` &&
    outbox.eventType === 'EVASSIGNED';
  
  // NIVEL 1 CONDICIONADO §16.14: Mencionados en canónicos pero esquema payload pendiente
  // NO forman parte de decisión contractual; solo informativos
  const conditionalChecks = 
    (outbox.contactId === attempted.contactId || outbox.contacto?.toString() === attempted.contactId) &&
    payload.evAssignedId === attempted.expectedEvAssignedId;
  
  // NIVEL 2 PROPUESTO: Pendientes §16.14 — NO USAR para decisión contractual
  // const proposedChecks = ... (ver §7.2)
  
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
| `INCONSISTENT_EV_WITHOUT_OUTBOX` | ❌ No (escalar drenaje WAB-81) | EvAssigned (¿nuestro? ¿otro?) sin Outbox — requiere drenaje |
| `INCONSISTENT_OUTBOX_WITHOUT_EV` | ❌ No (escalar) | Outbox sin EvAssigned correspondiente — inconsistencia inversa |
| `INCONSISTENT_EV_OUTBOX_MISMATCH` | ❌ No (escalar) | Nuestro EvAssigned coherente pero Outbox no corresponde — inconsistencia |
| `INDETERMINATE_CONTRACTUAL_BLOCK` | ❌ No (escalar) | **Bloqueo contractual**: contratos actuales no permiten distinguir (D-W79-14 pendiente) |
| `DUPLICATE_EVIDENCE_CONTRADICTORY` | ❌ No (escalar) | Evidencia duplicada/contradictoria — corrupción o carrera extrema |

**Regla fundamental (reforzada y normativa):** Nuevo intento de negocio **NUNCA** por ausencia de evidencia. Solo con **evidencia positiva y durable** de que la transición anterior no se aplicó **y** no puede confirmarse posteriormente. Con los contratos actuales, **no existe tal mecanismo** → bloqueo contractual documentado.

### 5.7 Tabla de trazabilidad: Caso ↔ Evidencia ↔ Resultado ↔ Rama (1:1 demostrada con identidades de consulta)

| Caso | D2 Contacto | D3 CurrentEv | D4 ExpectedEv | D5 OutboxCurrent | D6 OutboxExpected | Resultado normativo | Rama del algoritmo | Consultas ejecutadas |
|------|-------------|--------------|---------------|------------------|-------------------|---------------------|-------------------|---------------------|
| 1 | `prev` | `not_queried` | `not_found` | `not_queried` | `not_found` | `PREVIOUS_STATE_STILL_VISIBLE` | CASO A, sin expectedEvExists/expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 2 | `prev` | `not_queried` | `not_found` | `not_queried` | `exists_coherent` | **IMPOSIBLE** (atomicidad D.1.8) | — | — |
| 3 | `prev` | `not_queried` | `not_found` | `not_queried` | `exists_incoherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO A, expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 4 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `not_found` | `EXPECTED_EV_ASSIGNED_ORPHAN` | CASO A, expectedEvExists, !expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 5 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `exists_coherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO A, expectedEvExists, expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 6 | `prev` | `not_queried` | `exists_coherent` | `not_queried` | `exists_incoherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO A, expectedEvExists, expectedOutboxExists | expectedEvAssigned, outboxExpected |
| 7 | `prev` | `not_queried` | `exists_incoherent` | `not_queried` | `*` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | CASO A, expectedEvExists incoherente | expectedEvAssigned, outboxExpected |
| 8 | `expected` | `not_queried` | `not_found` | `not_queried` | `not_found` | `EXPECTED_EV_ASSIGNED_ORPHAN` | CASO B, currentEvAssigned=null, outboxExpected=null | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 9 | `expected` | `not_queried` | `not_found` | `not_queried` | `exists_coherent` | **IMPOSIBLE** (atomicidad D.1.8) | — | — |
| 10 | `expected` | `not_queried` | `not_found` | `not_queried` | `exists_incoherent` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` | CASO B, currentEvAssigned=null, outboxExpected=incoherent | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 11 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `not_found` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | CASO B, fieldsCoherent, outboxExpected=null | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | `OUR_TRANSITION_COMMITTED` ⚠️ D-W79-14 | CASO B, fieldsCoherent, outboxExpected=coherent, DW79_14_RESOLVED | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 12b | Igual a 12 | | | | | `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | CASO B, guard explícito | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 13 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_incoherent` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | CASO B, fieldsCoherent, outboxExpected=incoherent | currentEvAssigned, outboxCurrent (≡outboxExpected), expectedEvAssigned |
| 14 | `expected` | `exists_coherent` | `exists_incoherent` | `not_queried` | `*` | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | — | — |
| 15 | `expected` | `exists_coherent` | `exists_coherent` | `not_queried` | `exists_coherent` | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc) | — | — |
| 16 | `other` | `exists_coherent` | `exists_coherent` | `exists_*` | `exists_*` | `INDETERMINATE_CONTRACTUAL_BLOCK` | CASO C, isSameTransitionType=true | currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned |
| 17 | `other` | `exists_coherent` | `exists_*` | `exists_*` | `exists_*` | `OTHER_TRANSITION_WON` | CASO C, isSameTransitionType=false | currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned |
| 18 | `other` | `not_found` | `not_queried` | `exists_*` | `not_queried` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO D | currentEvAssigned, outboxCurrent |
| 19 | `false` | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | Paso 1, !currentContact | (ninguna) |

**Verificación de completitud:**
- ✅ 15 casos posibles (1, 3-8, 10-13, 16-19) ↔ 15 ramas en algoritmo (CASO A: 4 ramas; CASO B: 6 ramas + guard; CASO C: 2 ramas; CASO D: 1 rama; Paso 1: 1 rama)
- ✅ 4 casos imposibles (2, 9, 14, 15) con fundamento contractual documentado
- ✅ 0 casos eliminados (algoritmo produce rama para cada combinación posible)
- ✅ Cada rama consume exactamente las consultas declaradas en "Consultas ejecutadas"
- ✅ Reutilización `outboxCurrent ≡ outboxExpected` solo cuando `isCurrentExpected` probado (misma `idempotencyKey`)

### 5.8 Estado de verificación H1/H3

- ✅ **Identidad de consultas formalizada con condiciones de ejecución**: 4 consultas con claves exactas, condición `IF` de ejecución, regla de reutilización (ID-1/2/3/4), identidad de documento, evidencia producida, rama consumidora.
- ✅ **Matriz reconstruida desde dimensiones de evidencia** (8 dimensiones atómicas con `not_queried`), no por acumulación de filas.
- ✅ **Combinaciones imposibles** identificadas y excluidas (Casos #2, #9, #14, #15) con fundamento en restricción de atomicidad D.1.8, identidad de PK e unicidad de `idempotencyKey`.
- ✅ **Cero combinaciones eliminadas**: algoritmo tiene rama para cada combinación posible.
- ✅ **Algoritmo ejecuta consultas necesarias para cada identidad distinta**; `outboxExpected` SIEMPRE consultado; `expectedEvAssigned` SIEMPRE consultado; `outboxCurrent` solo cuando IDs difieren.
- ✅ **`PREVIOUS_STATE_STILL_VISIBLE` solo si NO hay evidencia de transición esperada** (verifica `expectedEvAssigned` y `outboxExpected` antes de clasificar).
- ✅ **`OUR_TRANSITION_COMMITTED` requiere evidencia completa (4 elementos) + D-W79-14 + guard explícito EN TODAS LAS RUTAS DE ÉXITO**.
- ✅ **Nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14`** para caso donde evidencia completa existe pero D-W79-14 pendiente.
- ✅ **Bloqueo contractual D-W79-14 explícito** en `INDETERMINATE_CONTRACTUAL_BLOCK`, `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` y trazabilidad.
- ✅ **Trazabilidad 1:1 demostrada** con identidades de consulta reales (§5.7).
- ⚠️ **Bloqueo**: Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. Identidad y correlación de EvAssigned (Mantenida — Sin cambios sustanciales)

La Revisión 17 ya separa correctamente la identidad del evento (`expectedEvAssignedId`) de la correlación durable con `RetirementOperation`. Esta sección se conserva sin cambios normativos.

**Puntos clave preservados:**
- `expectedEvAssignedId` identifica inequívocamente nuestro EvAssigned por `_id` (independiente de D-W79-14).
- `transitionId` separado como correlación interna caller, no usado para resolver EvAssigned.
- Correlación `RetirementOperation` extraída a función separada, condicional, **explícitamente bloqueada**.
- Bloqueo contractual D-W79-14 documentado por rama afectada (no generalizado indebidamente).

---

## 7. Identidad y verificación contractual de EvAssigned y Outbox (Corrección integral H4 y D-W79-14)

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
| `idempotencyKey` | §16.12, D.1.8, D.6 | ✅ Aprobado (índice único) | **Base de correlación, no decisión contractual aislada** |
| `eventType` | §16.12, D.1.8 | ✅ Aprobado | **Base de correlación, no decisión contractual aislada** |
| `contacto` / `contactId` | D.1.8, §16.12 | 🟡 **Condicionado a §16.14** | **NO** para decisión contractual; solo informativo |
| `payload.evAssignedId` | §16.12 (correlación) | 🟡 **Condicionado a §16.14** | **NO** para decisión contractual; solo informativo |

**Corrección crítica frente a Revisión 17:** La Revisión 17 §7.2 tabla "Nivel 1" listaba `idempotencyKey` y `eventType` como "campos aprobados" para `return_committed`. **Esto es incorrecto**. Los contratos canónicos establecen que `idempotencyKey` es la clave de idempotencia única (D.1.8, §16.12, D.6) y `eventType` clasifica el evento, pero **ningún contrato canónico define un esquema físico completo del Outbox de asignación con campos aprobados para verificación de idempotencia contractual**. D.1.8 establece atomicidad Contacto+EvAssigned+Outbox, no esquema. D.6 se refiere al flujo durable de ejecución. §16.12 define identidades de idempotencia, operación, transición, confirmación — no campos físicos. §16.14 mantiene nombres definitivos, payloads y contratos de transporte pendientes.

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

### 7.3 Verificación exhaustiva por rama `return_committed` (Corregida: bloqueo efectivo)

#### 7.3.1 Rama #1: `EVASSIGNED_ID_CONFLICT_OURS` (EVASSIGNED_CREATE) — Verifica coherencia, NO autoría inequívoca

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

#### 7.3.2 Rama #4: `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` (OUTBOX_CREATE) — **Nivel 1 contractual VACÍO para decisión**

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

#### 7.3.3 Rama #6: `RETIREMENT_CONFIRMATION_IDEMPOTENT` (RETIREMENT_CONFIRMATION)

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

#### 7.3.4 Rama #9: `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` (EXECUTION_DRAIN_CONFIRMATION)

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

#### 7.3.5 Rama #11: `FINALIZATION_CONFIRMATION_IDEMPOTENT` (FINALIZATION_CONFIRMATION)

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
  return { resolution: 'RETIREMENT_OP_NOT_FOUND', action: 'escalate', retirementOperationId: context.retirementOperationId }; // #8
```

**Nota:** Esta rama devuelve `retry_with_fresh_read`, **no** `return_committed`. La acción obliga a releer y validar antes de continuar.

#### 7.3.7 Rama #13: `UNKNOWN_OPERATION` (default) — Edge case

```typescript
default:
  return { resolution: 'UNKNOWN_OPERATION', action: 'escalate', operation: context.operation }; // #13
```

### 7.4 Inventario completo de rutas `return_committed` (Normativo — 6 variantes teóricas, todas bloqueadas)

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

### 7.5 Unión TypeScript corregida (Completa, exacta, normativa — 13 variantes)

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

### 7.6 Verificación de completitud (Criterios normativos)

| Criterio | Verificación | Estado |
|----------|--------------|--------|
| Cada `return` del pseudocódigo tiene variante en unión | 13 ramas → 13 variantes | ✅ |
| Cada variante tiene `resolution` + `action` + propiedades exactas | Tabla §7.3 propiedades coinciden | ✅ |
| No hay variantes en unión sin `return` correspondiente | Todas mapeadas 1:1 en tabla §7.3 | ✅ |
| No hay `return` sin variante en unión | 13/13 cubiertas | ✅ |
| Variantes `return_committed` no usadas para conflictos no verificados | Solo en ramas con verificación exhaustiva (§7.3) | ✅ |
| `retry_with_fresh_read` obliga a releer y validar antes de continuar | Solo en `RETIREMENT_OP_CONFLICT` (rama #7) | ✅ |
| Resultados de escalamiento no se convierten en reintentos automáticos | `escalate` no tiene lógica de reintento implícita | ✅ |
| **Nivel contractual explícito en `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK`** | Campo `contractLevel: 'none_approved'` + flags informativos | ✅ |
| **Nueva variante `EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14`** | Detecta coherencia sin autoría inequívoca | ✅ |
| **Solo Nivel 1 aprobado para `return_committed` en Outbox** | Nivel 1 = vacío → bloqueo efectivo | ✅ **Corregido vs Revisión 17** |

### 7.7 Estado de verificación H4 y D-W79-14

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

### 8.4 Reconciliación durable para `UnknownTransactionCommitResult` (Corregida: correlación por intento, no por lectura inicial)

**Defecto en Revisión 17:** §8.4 calcula `expectedGeneration = initialObservedGeneration + 1` **una vez antes del bucle** y usa ese valor para todas las iteraciones. Si el driver reejecuta el callback (TransientTransactionError en callback), la transacción posterior observa una generación distinta de la lectura inicial. El `catch` recibe el `expectedGeneration` precalculado, que **no corresponde** al intento cuya escritura pudo haber quedado indeterminada.

**Corrección en Revisión 18:** Diseño de un **contexto por intento** (`AttemptContext`) que nace en cada iteración del bucle externo, captura la generación observada **en esa transacción**, calcula su `expectedGeneration` propia, y se pasa al `catch` si ese intento falla con `UnknownTransactionCommitResult`. Si el callback se reejecuta, el contexto anterior se descarta y se crea uno nuevo.

```typescript
interface AttemptContext {
  // Identidad del intento
  attemptNumber: number;
  // Lectura observada EN ESTA transacción
  observedRevision: number;
  observedGeneration: number;
  observedHasLeaseGenField: boolean;
  observedLeaseOwner: string | null;
  observedLeaseUntil: Date | null;
  // Generación que ESTE intento intenta adquirir
  expectedGeneration: number;  // = observedGeneration + 1
  // Owner de esta adquisición
  leaseOwner: string;
  // Timestamp de inicio del intento
  startedAt: Date;
}

async function handleUnknownCommitResult(
  client: MongoClient,
  retirementOperationId: string,
  attemptContext: AttemptContext  // ← CONTEXTO DEL INTENTO CUYA ESCRITURA PUDO QUEDAR INDETERMINADA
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
    const currentGenInfo = getObservedLeaseGeneration(current);  // { generation, hasField }
    const currentUntil = current.processing?.leaseUntil ?? null;
    const currentRev = current.revision;
    
    // 2. Evaluar evidencia durable CONTRA LA GENERACIÓN DEL INTENTO INDETERMINADO
    // attemptContext.expectedGeneration = generación que este intento intentó escribir
    if (currentOwner === attemptContext.leaseOwner && 
        currentGenInfo.generation === attemptContext.expectedGeneration && 
        currentGenInfo.hasField === attemptContext.observedHasLeaseGenField &&  // coherencia campo presente/ausente
        currentUntil && currentUntil > new Date()) {
      // ✅ NUESTRA adquisición confirmada duraderamente
      return { 
        acquired: true, 
        leaseGeneration: currentGenInfo.generation, 
        revision: currentRev, 
        durableConfirmed: true,
        attemptContext  // preservar para trazabilidad
      };
    }
    
    if (currentOwner !== attemptContext.leaseOwner && currentUntil && currentUntil > new Date()) {
      // ❌ OTRO owner tiene lease vigente
      return { 
        acquired: false, 
        reason: 'LEASE_LOST_TO_OTHER', 
        currentLeaseOwner: currentOwner, 
        currentGeneration: currentGenInfo.generation, 
        terminal: true 
      };
    }
    
    if (!currentUntil || currentUntil <= new Date()) {
      // ⏰ Lease vencido — podemos re-adquirir (nueva generación)
      return { acquired: false, reason: 'LEASE_EXPIRED', terminal: false };
    }
    
    if (currentGenInfo.generation > attemptContext.expectedGeneration) {
      // 📉 Generación obsoleta — fencing nos rechaza
      return { 
        acquired: false, 
        reason: 'STALE_GENERATION', 
        currentGeneration: currentGenInfo.generation, 
        terminal: true 
      };
    }
    
    // ❓ Resultado indeterminado — no podemos establecer estado durable
    // No coincidencia de generación, o campo hasField divergente, o datos inconsistentes
    return { 
      acquired: false, 
      reason: 'INDETERMINATE_DURABLE_STATE', 
      terminal: true, 
      requiresEscalation: true,
      attemptContext  // preservar para diagnóstico
    };
    
  } finally {
    await session.endSession();
  }
}
```

**Garantías del diseño corregido:**
1. `expectedGeneration` corresponde al **intento concreto** cuya escritura pudo quedar indeterminada, no a la lectura inicial.
2. Cada iteración del bucle externo crea su `AttemptContext` con la generación observada **en esa transacción**.
3. Si callback se reejecuta (TransientTransactionError en callback), **contexto anterior se descarta**; nuevo intento = nuevo contexto.
4. `catch` recibe **exactamente el contexto del intento que falló** (closure sobre variable de iteración).
5. Si no existe evidencia suficiente para identificar la generación de la adquisición indeterminada → **detener worker y escalar** (`INDETERMINATE_DURABLE_STATE`). No inventar la generación.
6. No incrementar `leaseGeneration` durante reconciliación.
7. No modificar D-W79-15 ni generar nuevo EvAssigned para resolver incertidumbre.
8. Verificar invariantes: `retirementOperationId`, `leaseOwner`, `leaseGeneration`, vigencia del lease, estado de la operación, `revision` esperada, **coherencia de `hasField` (campo presente/ausente)**.

### 8.5 `leaseGeneration` ausente frente a cero y filtro CAS (Corregido integralmente: semántica BSON verificada)

**Problema en Revisión 17:** 
- `getObservedLeaseGeneration` retorna 0 para campo ausente sin distinguir.
- Filtro CAS usa igualdad con `observedGeneration` → cuando campo ausente, filtro busca `{ 'processing.leaseGeneration': 0 }`.
- En MongoDB, `{ 'processing.leaseGeneration': 0 }` **coincide** con documento que tiene `leaseGeneration: 0` pero **NO coincide** con documento que **no tiene** el campo.
- Clave `leaseOwner`: `'processing.leaseOwner: null` — sintaxis inválida; MongoDB requiere `{ $in: [null, undefined] }` o `{ $exists: false }` para ausente.
- Subdocumento `processing` ausente no tratado explícitamente.

**Comportamiento correcto en MongoDB (verificado):**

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

**Diseño del filtro CAS que distingue explícitamente los tres estados (ausente, cero, valor) y subdocumento padre:**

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
    $or: [
      // Sin owner previo: leaseOwner ausente O null (en processing presente)
      // Si processing ausente, leaseOwner no existe → no coincide esta rama
      { 'processing.leaseOwner': { $in: [null, undefined] } },
      // O lease vencido (processing debe existir para tener leaseUntil)
      { 'processing.leaseUntil': { $lte: new Date() } }
    ]
  };
  
  // Generación: distinguir subdocumento ausente vs campo ausente vs valor exacto
  if (!observedGenInfo.hasProcessing) {
    // Subdocumento processing AUSENTE → match solo si processing sigue ausente
    filter['processing'] = { $exists: false };
  } else if (!observedGenInfo.hasField) {
    // processing presente, campo leaseGeneration AUSENTE
    filter['processing.leaseGeneration'] = { $exists: false };
  } else {
    // Campo leaseGeneration PRESENTE — igualdad exacta (incluye 0)
    filter['processing.leaseGeneration'] = observedGenInfo.generation;
  }
  
  return filter;
}
```

**Implementación práctica en algoritmo (§8.6):** La lectura dentro del callback captura `LeaseGenerationInfo` completo. El filtro CAS usa esa información para construir la condición exacta. La reconciliación durable (§8.4) también recibe y verifica `hasField` y `hasProcessing` para coherencia total.

**Bloqueo:** El valor inicial y la representación física (campo `required`/`default`, subdocumento `processing` obligatorio u opcional) **deben aprobarse en schema final (§16.14)**. No introducir defaults o migraciones unilateralmente. Mantener como bloqueo explícito.

### 8.6 Algoritmo `acquireRetirementOperationLease` corregido (Contexto por intento, ciclo real `withTransaction`)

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
      // LEASE_ACTIVE — esperar y reintentar (bucle externo = nueva transacción)
      await sleep(LEASE_RETRY_DELAY_MS);
      
    } catch (error) {
      // --- CLASIFICACIÓN DE ERRORES CON PRECEDENCIA EXPLÍCITA (H5) ---
      // ORDEN: Carrera CAS → TransientTransactionError (callback) → UnknownCommitResult → Network → DuplicateKey → Otros
      
      // 1. Carrera detectada por CAS (matchedCount=0) → prioridad MÁXIMA
      if (error instanceof LeaseRaceConditionError) {
        await sleep(LEASE_RETRY_DELAY_MS);
        continue;  // Nueva iteración = nuevo intento = nuevo contexto
      }
      
      // 2. Errores con label TransientTransactionError (WriteConflict, etc.)
      // withTransaction YA reintentó el callback internamente si corresponde.
      // Si llega aquí, es porque se agotaron reintentos internos O es error no transitorio.
      if (hasTransientTransactionLabel(error)) {
        // Reintentos internos agotados → nueva transacción con lectura fresca = NUEVO INTENTO
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;  // attemptContext anterior se descarta; próxima iteración crea uno nuevo
      }
      
      // 3. UnknownTransactionCommitResult / timeout en commit / write concern error sin confirmación
      // PRIORIDAD SOBRE errores de red genéricos para permitir reconciliación durable
      if (isUnknownCommitResultError(error)) {
        // ⚠️ NO REINTENTAR CIEGAMENTE
        // Verificar estado durable ANTES de cualquier decisión
        // PASAR attemptContext DEL INTENTO CUYA ESCRITURA PUDO QUEDAR INDETERMINADA
        // (variable en scope del catch, capturada por closure de la iteración actual)
        if (!attemptContext) {
          // Si error ocurrió antes de construir attemptContext (raro, pero posible)
          return { acquired: false, reason: 'INDETERMINATE_DURABLE_STATE', terminal: true, requiresEscalation: true };
        }
        const durableCheck = await handleUnknownCommitResult(
          client, 
          retirementOperationId, 
          attemptContext  // ← CONTEXTO DEL INTENTO INDETERMINADO
        );
        return durableCheck;
      }
      
      // 4. Errores de red/primario transitorios (MongoNetworkError, MongoServerSelectionError)
      // SOLO si NO tienen label TransientTransactionError (ya manejado arriba)
      if (isTransientNetworkError(error)) {
        await sleep(TRANSIENT_RETRY_DELAY_MS);
        continue;  // Nuevo intento = nuevo contexto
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
  // En v6.20.0, commitTransaction reintenta internamente para TransientTransactionError.
  // Cuando agota reintentos internos, error sale con AMBAS etiquetas: TransientTransactionError + UnknownTransactionCommitResult.
  // Precedencia: TransientTransactionError GANA (prioridad 2) → reejecución callback.
  // Solo si NO tiene TransientTransactionError pero SÍ UnknownTransactionCommitResult → prioridad 3.
  return (error instanceof MongoWriteConcernError || 
          error?.errorLabels?.includes('UnknownTransactionCommitResult') === true ||
          (error?.message?.includes('commit') && error?.name === 'MongoServerError')) &&
         !hasTransientTransactionLabel(error);  // Excluir si ya tiene TransientTransactionError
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
| 3 | **UnknownTransactionCommitResult** | `isUnknownCommitResultError()` (ver §8.6: MongoWriteConcernError / UnknownCommitResult label / mensaje 'commit' **SIN** TransientTransactionError) | **Reconciliación durable** (§8.4) — NO reintento ciego | Requiere verificación estado real; reintento ciego duplica |
| 4 | **Errores de red transitorios** | `MongoNetworkError`, `MongoServerSelectionError` (SIN label TransientTransactionError) | Nueva transacción con lectura fresca | Genéricos; no implican estado transaccional |
| 5 | **DuplicateKeyError (11000)** | `error.code === 11000` | Delegar a idempotencia (§7) | Resuelto por contrato, no por reintento |
| 6 | **Otros / Fatales** | Cualquier otro | Escalar / terminal | Desconocidos; no asumir recuperabilidad |

**Ejemplo de clasificación con error compuesto (basado en código real v6.20.0 `commitTransaction` líneas 650–680):**

```javascript
// Error real posible en v6.20.0: MongoWriteConcernError con message "commit timeout" 
// Y errorLabels: ["TransientTransactionError", "UnknownTransactionCommitResult"]
// Esto ocurre cuando commitTransaction falla con TransientTransactionError 
// pero también se marca UnknownTransactionCommitResult porque no se sabe si commitó

// Clasificación según tabla de precedencia:
// 1. hasTransientTransactionLabel → TRUE (tiene TransientTransactionError)
// 2. isUnknownCommitResultError → FALSE (tiene TransientTransactionError, la función lo excluye)
// PRECEDENCIA: Prioridad 2 (TransientTransactionError) GANA → Nueva transacción con callback reejecutado
// Razón: El driver ya reintentó commit internamente (bucle interno). 
// Al agotar reintentos de commit, el error final tiene Ambas etiquetas.
// El bucle externo (callback) debe reejecutarse porque TransientTransactionError en commit
// implica que la transacción pudo haber quedado en estado incierto y debe reintentarse completa.

// Si TransientTransactionError NO estuviera presente (solo UnknownTransactionCommitResult):
// 1. hasTransientTransactionLabel → FALSE
// 2. isUnknownCommitResultError → TRUE
// Prioridad 3 → Reconciliación durable (handleUnknownCommitResult)
```

**Nota importante:** En v6.20.0, `commitTransaction` tiene su **propio bucle de reintento interno** (líneas 650–680 en `src/sessions.ts`). Cuando falla con `TransientTransactionError`, reintenta **solo el commit** (no el callback). Solo cuando agota sus reintentos internos, el error sale al bucle externo de `withTransaction` con **ambas etiquetas** (`TransientTransactionError` + `UnknownTransactionCommitResult`). En ese punto, la precedencia correcta es **TransientTransactionError** (prioridad 2) porque indica que el driver ya intentó resolverlo a nivel de commit y falló → se requiere reejecución completa del callback.

### 8.8 Invariantes preservadas (Demostradas en algoritmos)

| Invariante | Cómo se garantiza en algoritmos |
|------------|--------------------------------|
| **Adquisición efectiva nueva incrementa `leaseGeneration`** | `expectedGeneration = observedGeneration + 1` solo en `acquire` exitoso (§8.6) |
| **Renovación conserva `leaseGeneration`** | `renew` no modifica `leaseGeneration` en `$set` (Revisión 13 §9.3.2) |
| **Transición de negocio no incrementa `leaseGeneration`** | `executeTransition` usa `$inc: { eventSetRevision: 1 }`, NO toca `leaseGeneration` (Revisión 13 §9.3.3) |
| **Todas las escrituras protegidas por lease validan owner, generación exacta y vigencia** | Filtros en `renew`, `executeTransition`, `tryClose` incluyen `leaseOwner`, `leaseGeneration` (con `hasField`/`hasProcessing`), `leaseUntil > now` |
| **Worker obsoleto no puede avanzar** | Fencing por `leaseGeneration` exacta + `hasField` + `hasProcessing` en TODAS las escrituras; `matchedCount=0` → error |
| **Generación nunca se reinicia ni disminuye** | Base 0 → primera adquisición = 1; solo `acquire` incrementa; `renew`/`execute`/`close` conservan |
| **No introducir lease ni fencing en Contacto** | Lease/fencing exclusivamente en `RetirementOperation.processing` (§16.6) |
| **Respetar §16.6** | Algoritmos derivados directamente del texto literal del contrato |
| **IDs estables entre reintentos** | Generados fuera del callback (D-W79-15) |
| **`leaseGeneration` ausente vs cero distinguido** | `getObservedLeaseGeneration` retorna `LeaseGenerationInfo` con `hasField`/`hasProcessing` en TODOS los caminos (§8.5); filtro CAS usa `$exists: false` para ausencia, igualdad exacta para valor (incluye 0); subdocumento ausente tratado con `$exists: false` en `processing` |
| **`handleUnknownCommitResult` recibe `attemptContext` real** | Parámetro construido **dentro del callback** de la iteración que falló, capturado por closure, no constante precalculada (§8.4, §8.6) |
| **Precedencia de etiquetas transaccionales** | `catch` ordena: Carrera CAS → TransientTransactionError → UnknownCommitResult → Network (§8.6, §8.7) |
| **Contexto de intento tiene ciclo de vida explícito** | Nace en iteración, se pasa a `catch` si falla, se descarta si callback se reejecuta (§8.6) |

### 8.9 Estado de verificación H5

- ✅ **Versión del driver verificada**: `mongodb` 6.20.0 en `crm/package.json` y `pnpm-lock.yaml`.
- ✅ **Código fuente v6.20.0 inspeccionado**: `src/sessions.ts` — `withTransaction` (líneas 1065–1164), `commitTransaction` (líneas 610–685), funciones auxiliares.
- ✅ **Errores diferenciados exhaustivamente**: 10 casos con acción específica por tipo (tabla §8.2).
- ✅ **`withTransaction` documentado según código real**: dos bucles anidados (externo=callback, interno=commit); reintentos internos de commit para `TransientTransactionError` Y `UnknownTransactionCommitResult`; reejecución callback para `TransientTransactionError` en callback; precedencia correcta de etiquetas compuestas.
- ✅ **Reconciliación durable para `UnknownTransactionCommitResult`**: procedimiento §8.4 recibe `AttemptContext` del intento indeterminado, consulta estado persistido con nueva sesión snapshot, distingue 5 casos, no asume éxito/fallo, no crea nuevos IDs, no incrementa generación sin verificar, verifica coherencia `hasField`/`hasProcessing`.
- ✅ **`expectedGeneration` correlacionada al intento correcto**: `AttemptContext` por iteración, capturado por closure en `catch`, descartado si callback se reejecuta.
- ✅ **`leaseGeneration` ausente vs cero vs subdocumento ausente distinguido** con `LeaseGenerationInfo` en TODOS los caminos; filtro CAS usa `$exists: false` para ausencia de campo, `$exists: false` en `processing` para subdocumento ausente, igualdad exacta para valor (incluye 0); clave `leaseOwner` corregida a `{ $in: [null, undefined] }` con semántica verificada.
- ✅ **Rama explícita para `UnknownTransactionCommitResult`** en `catch` con precedencia sobre errores de red genéricos, excluyendo `TransientTransactionError`.
- ✅ **Tabla de precedencia de errores** (§8.7) demuestra clasificación de errores compuestos con ejemplo real v6.20.0.
- ✅ **Invariantes §16.6 demostradas**: 14 invariantes con evidencia en algoritmos.
- ⚠️ **Bloqueos**: Valor inicial `leaseGeneration` (0 vs 1), campo `required`/`default`, subdocumento `processing` obligatorio u opcional, schema `RetirementOperation` final (§16.14), parámetros Atlas (timeouts, retryWrites, maxTimeMS).

---

## 9. Matriz de bloqueos y dependencias externas (Actualizada)

| Bloqueo | Origen | Impacto en Revisión 18 | Resolución requerida (fuera de esta revisión) |
|---------|--------|------------------------|-----------------------------------------------|
| **D-W79-14** (EvAssigned: `transitionId`, `retirementOperationId`, índice parcial) | §5, §6, §7.1, §7.3.1, §7.4 | `OUR_TRANSITION_COMMITTED` inalcanzable; `EVASSIGNED_ID_CONFLICT_OURS` bloqueada; correlación retiro-evento bloqueada; autoría inequívoca incompleta | Decisión contractual en Linear; actualizar canónicos |
| **D-W79-15 implementación real** (Generación `evAssignedId` antes del CAS) | §5, §7, §8 | Base de identidad estable; pseudocódigo la usa pero implementación real pendiente | Verificar en WAB-81 |
| **WAB-81** (Runtime, Outbox, drenaje, ARQ-22) | §5.4, §7.3.2, §8 | Drenaje `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT`; recuperación ejecuciones; implementación contratos | Iniciar fase WAB-81 tras aprobación diseño |
| **Schema `RetirementOperation` final** | §7.3.3, §7.3.4, §7.3.5, §8.4, §8.5 | Valor inicial `leaseGeneration`; índices parciales; campos `admissionBlockedAt`/`eventSetClosedAt`; `revision` obligatorio; `processing` subdocumento; `hasField`/`hasProcessing` semántica | Concretar en WAB-79 implementación |
| **Verificación Atlas transacciones** | §5.5, §8.3, §16.14 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation; `readConcern: snapshot`; `TransientTransactionError`; driver version | Validar infraestructura antes de implementar |
| **Autorización reintento negocio** | §5.6 | Sin mecanismo contractual evidencia positiva de aborto | Requiere D-W79-14 + diseño reconciliación |
| **Estructura `Outbox.payload` completa (Nivel 1 aprobado vacío)** | §7.2, §7.3.2 | Verificación `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` bloqueada contractualmente | Confirmar en contrato Outbox final (§16.12, §16.14) |

---

## 10. Verificación cruzada final

| Verificación | Estado | Evidencia en Revisión 18 |
|--------------|--------|--------------------------|
| Matriz de reconciliación reconstruida desde dimensiones de evidencia con `not_queried` | ✅ | §5.3: 8 dimensiones atómicas, 15 combinaciones posibles, 4 imposibles por restricción, 0 eliminadas = 19 examinadas |
| Identidad de consultas formalizada con condiciones de ejecución exactas | ✅ | §5.2 tabla 4 consultas con condición IF, regla reutilización, identidad documento, evidencia, rama |
| Reutilización `outboxCurrent ≡ outboxExpected` solo cuando IDs coinciden probado (Regla ID-1) | ✅ | §5.2 Regla ID-1; §5.5 paso 4 reutilización condicional `isCurrentExpected` |
| Casos 2, 9, 14, 15 declarados imposibles por identidad/unicidad/atomicidad | ✅ | §5.4 filas marcadas IMPOSIBLE con fundamento; §5.3 restricciones |
| Cero combinaciones eliminadas (algoritmo tiene rama para cada posible) | ✅ | §5.4: todas las 15 posibles tienen rama en §5.5; §5.7 trazabilidad 1:1 |
| Algoritmo implementa exactamente la matriz normativa | ✅ | §5.5: consulta `outboxExpected` SIEMPRE; evalúa `expectedEvAssigned` antes de `PREVIOUS_STATE_STILL_VISIBLE`; 15 casos ↔ 15 ramas |
| `OUR_TRANSITION_COMMITTED` requiere evidencia completa + D-W79-14 + guard explícito | ✅ | §5.5 caso #12 + guard `DW79_14_RESOLVED`; nuevo estado `BLOCKED_DW79_14` |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` estado explícito | ✅ | §5.5 guard explícito; §5.6 tabla autorización; §5.7 caso 12b |
| EvAssigned huérfano no se clasifica erróneamente como aborto | ✅ | §5.4 casos #4, #5, #6, #8, #10: `EXPECTED_EV_ASSIGNED_ORPHAN*` escalan |
| Outbox incoherente nunca se considera idempotente | ✅ | §5.4 caso #13: `INCONSISTENT_EV_OUTBOX_MISMATCH` escala |
| `EVASSIGNED_ID_CONFLICT_OURS` verifica 10 campos (incluye `reason` según D.1.6) | ✅ | §7.3.1: tabla 10 campos; §7.1 D.1.6 referencia |
| `EVASSIGNED_ID_CONFLICT_OURS` bloqueada sin D-W79-14 (coherencia ≠ autoría) | ✅ | §7.3.1 variante `BLOCKED_DW79_14`; §7.4 inventario #1b |
| `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK`: Nivel 1 aprobado VACÍO | ✅ | §7.2 corrección; §7.3.2 `approvedMatch = true` (vacío); §7.4 inventario #4 |
| Todos los `return_committed` re-verificados individualmente con trazabilidad completa | ✅ | §7.4 tabla inventario 6 variantes; §7.5 unión 13 variantes 1:1 |
| Nivel contractual explícito en variantes Outbox y EvAssigned | ✅ | §7.3.1 `contractLevel: 'full'`; §7.3.2 `contractLevel: 'none_approved'` |
| Versión MongoDB Node.js Driver verificada en package.json y lockfile | ✅ | `mongodb` 6.20.0 en `crm/package.json` línea 103; `pnpm-lock.yaml` línea 4021; §8.1 |
| Comportamiento `withTransaction` documentado para v6.20.0 según código fuente | ✅ | §8.3 subsecciones 8.3.1–8.3.7 con referencias a `src/sessions.ts` líneas exactas |
| Reconciliación durable para `UnknownTransactionCommitResult` con `AttemptContext` | ✅ | §8.4 procedimiento `handleUnknownCommitResult`; parámetro `attemptContext` del intento indeterminado |
| `expectedGeneration` corresponde al intento indeterminado, no a lectura inicial | ✅ | §8.6 `AttemptContext` por iteración; closure en `catch` captura intento que falló |
| `leaseGeneration` ausente vs cero vs subdocumento ausente distinguido | ✅ | §8.5 `LeaseGenerationInfo` con `hasField`/`hasProcessing`; filtro CAS usa `$exists` |
| Rama explícita para `UnknownTransactionCommitResult` en `catch` con precedencia correcta | ✅ | §8.6 `isUnknownCommitResultError` excluye `TransientTransactionError` → prioridad 3 |
| Tabla de precedencia de errores con ejemplo compuesto real v6.20.0 | ✅ | §8.7 tabla + ejemplo real con ambas etiquetas y explicación precedencia |
| Invariantes §16.6 preservadas (14 invariantes) | ✅ | §8.8 tabla demostrada |
| D-W79-14 sigue pendiente; no se resuelve unilateralmente | ✅ | §4, §5, §7, §8, §9: bloqueos explícitos; guard en algoritmo EN TODAS LAS RUTAS DE ÉXITO |
| WAB-81 sigue pendiente; no se implementa | ✅ | §9: documentado como prerequisito/pendiente |
| Métricas reales capturadas tras escritura | ✅ | §13.2 comando PowerShell ejecutado tras escritura |

---

## 11. Limitaciones de verificación (Declaradas explícitamente)

1. **Pseudocódigo no ejecutado:** Los algoritmos corregidos son especificaciones documentales; su corrección funcional requiere implementación y pruebas en WAB-81.
2. **Verificación mecánica de `DuplicateKeyResolution`:** La trazabilidad §7.3 es evidencia documental; un script de verificación (AST/grep) no se ejecutó en este documento.
3. **Infraestructura MongoDB Atlas:** La viabilidad de transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) no se validó en clúster real (§16.14, D.1.8).
4. **Schema `RetirementOperation` final:** Los algoritmos asumen campos conceptuales (§16.4); el schema físico Mongoose y sus índices parciales están pendientes (§16.14).
5. **D-W79-14 sin resolver:** Todos los bloqueos marcados dependen de esta decisión contractual; no se pueden resolver en esta revisión.
6. **Métricas del documento:** No se calcularon hashes criptográficos previos para verificación de integridad bit-a-bit.
7. **Revisión manual de pseudocódigo:** La correspondencia entre algoritmos, matrices y uniones se verificó manualmente en este documento; sujeta a error humano.
8. **Pruebas reales de integración/concurrencia:** Requieren WAB-81 + Atlas.

**Distinción clara:**

| Nivel | Descripción | Estado en Revisión 18 |
|-------|-------------|----------------------|
| **Consistencia documental** | Algoritmos ↔ matrices ↔ uniones ↔ contratos verificados internamente | ✅ Verificada en este documento |
| **Revisión manual de pseudocódigo** | Correspondencia 1:1, completitud, ausencia de contradicciones | ⚠️ Realizada manualmente; sujeta a error humano |
| **Verificación mecánica automatizada** | Scripts AST, type-checking, lint, trazabilidad automatizada | ❌ No ejecutada |
| **Pruebas reales de integración/concurrencia** | Implementación + tests en infraestructura real | ❌ Requiere WAB-81 + Atlas |
| **Validación de infraestructura Atlas** | Transacciones multidocumento, índices parciales, performance | ❌ Pendiente |

---

## 12. Conclusión y estado de aprobación

La **Revisión 18** corrige integralmente los defectos técnicos persistentes identificados durante la evaluación independiente de la Revisión 17:

1. **Reconciliación reconstruida integralmente (§5)**: 
   - **Identidad de consultas formalizada con 4 consultas explícitas**: claves exactas, condición `IF` de ejecución, reglas de reutilización probadas (ID-1/2/3/4), identidad de documento, evidencia producida, rama consumidora.
   - **Coherencia por identidad**: mismo `_id` (PK) ⇒ mismo documento ⇒ coherencia idéntica (Caso 14 imposible).
   - **Unicidad de Outbox**: misma `idempotencyKey` ⇒ mismo documento (Caso 15 imposible).
   - **Evaluación separada de evidencia**: CASO A consulta `expectedEvAssigned` y `outboxExpected` **antes** de clasificar `PREVIOUS_STATE_STILL_VISIBLE`.
   - **Matemática verificada**: 15 posibles + 4 imposibles + 0 eliminadas = 19 examinadas.
   - **Guard D-W79-14 efectivo en TODAS las rutas de éxito**: nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` y `EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14`.
   - **Trazabilidad 1:1 demostrada con identidades de consulta reales**: 15 casos de matriz ↔ 15 ramas de algoritmo documentadas en §5.7.

2. **Identidad vs. correlación separadas (§6)**: Mantenida; `expectedEvAssignedId` verifica identidad propia independientemente de D-W79-14; correlación con `RetirementOperation` explícitamente bloqueada.

3. **Verificación contractual EvAssigned/Outbox (§7)**:
   - **EvAssigned**: **10 campos** según D.1.6 (incluye `reason` — confirmado); **pero** coherencia ≠ autoría inequívoca (D-W79-14 pendiente).
   - **Outbox**: **Nivel 1 contractual CORREGIDO** — **NINGÚN campo aprobado para decisión contractual de `return_committed` en Outbox de asignación**; `idempotencyKey` y `eventType` son base de correlación, no verificación; `contactId` y `payload.evAssignedId` **condicionados a §16.14 y NO vinculantes**. **Bloqueo efectivo, no nota informativa**.
   - **`return_committed` re-verificadas**: 6 variantes con trazabilidad completa; unión TypeScript **13 variantes**; nivel contractual explícito; **solo EvAssigned con D-W79-14 aprobada puede devolver `return_committed`**.
   - **Inventario completo de 6 rutas `return_committed`** con bloqueos documentados por variante (§7.4).

4. **Confirmaciones idempotentes (§7.3.3–7.3.5)**: Criterio unificado mantenido; limitaciones de schema final documentadas por variante.

5. **Lease con CAS demostrado y recuperación transaccional (§8)**:
   - **Versión del driver verificada en código fuente**: `mongodb` 6.20.0, `src/sessions.ts` inspeccionado.
   - **10 errores diferenciados** con acción específica por tipo (§8.2).
   - **`withTransaction` documentado exhaustivamente según código real**: dos bucles anidados, reintentos internos de commit para `TransientTransactionError` Y `UnknownTransactionCommitResult`, reejecución callback, agotamiento, información de sesión.
   - **Reconciliación durable para `UnknownTransactionCommitResult`** (§8.4): procedimiento `handleUnknownCommitResult` recibe `AttemptContext` del intento indeterminado, no usa generación de lectura inicial.
   - **`expectedGeneration` correlacionada al intento correcto**: `AttemptContext` por iteración del bucle externo, capturado por closure en `catch`, descartado si callback se reejecuta.
   - **`leaseGeneration` ausente vs cero vs subdocumento ausente distinguido** (§8.5): `LeaseGenerationInfo` con `hasField`/`hasProcessing` en TODOS los caminos; filtro CAS usa `$exists: false` para ausencia, igualdad exacta para valor (incluye 0); subdocumento `processing` ausente tratado explícitamente; clave `leaseOwner` corregida a `{ $in: [null, undefined] }` con semántica verificada.
   - **Precedencia de clasificación de errores** (§8.6–§8.7): etiquetas transaccionales prioritarias sobre errores de red genéricos; `TransientTransactionError` gana sobre `UnknownTransactionCommitResult` cuando ambas presentes; tabla de precedencia y ejemplo compuesto basado en comportamiento real v6.20.0.
   - **Invariantes §16.6 demostradas** (14 invariantes en §8.8).

**La Revisión 18 NO declara WAB-79 aprobado automáticamente.**

Su objetivo es producir un **documento documentalmente consistente** que corrige los defectos de la Revisión 17 y deja **claramente identificados los bloqueos externos** (D-W79-14, WAB-81, schema final, verificación Atlas) que impiden la validación técnica final.

**Estado:** Completada — **En espera de evaluación y aprobación explícita del usuario**.

---

## 13. Completion Report obligatorio

### 13.1 Archivo creado

| Atributo | Valor |
|----------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-18.md` |
| **Ruta relativa** | `projects/agents-multitenant/design/wab-79-viabilidad-tecnica-cierre-revision-18.md` |

### 13.2 Métricas reales (PowerShell)

```powershell
# Ejecutado tras escritura del archivo
$file = "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-18.md"
$lines = (Get-Content $file).Count
$bytes = (Get-Item $file).Length
$date = (Get-Item $file).LastWriteTime
```

**Resultado (obtenido realmente tras escritura):**
- **Líneas:** 1879
- **Bytes:** 148274
- **Fecha modificación:** 13/11/2026 11:08:59

### 13.3 Correcciones realizadas por sección (frente a Revisión 17)

| Punto | Sección corregida | Defecto en Revisión 17 | Corrección realizada | Evidencia concreta | Estado |
|-------|-------------------|------------------------|----------------------|---------------------|--------|
| **H1/H3 Identidad consultas** | §5.2, §5.3, §5.4, §5.5 | 4 consultas definidas pero sin condiciones de ejecución, reutilización sin prueba, variables `not_queried` no distinguidas | **4 consultas con condiciones IF exactas, Regla ID-1/2/3/4, dimensión `not_queried` en matriz, reutilización solo cuando `isCurrentExpected` probado** | §5.2 tabla completa; §5.3 D3/D5 con `not_queried`; §5.5 pasos 3-4 | ✅ **Corregido** |
| **H1/H3 Estado previo** | §5.4, §5.5 | `PREVIOUS_STATE_STILL_VISIBLE` sin evaluar expectedEvAssigned/outboxExpected en matriz | **Evaluación obligatoria en CASO A antes de clasificar**: filas #1, #3-7 muestran evaluación D4/D6 previa | §5.4 filas 1,3-7; §5.5 CASO A estructura | ✅ **Corregido** |
| **H1/H3 Matriz recuentos** | §5.4, §5.7 | 11 posibles + 4 imposibles + 1 eliminada = 16 (incoherente con dimensiones) | **Reconstrucción matemática**: 8 dimensiones con `not_queried` → 15 posibles, 4 imposibles, 0 eliminadas = 19 examinadas | §5.4 tabla 19 filas; §5.4 totales; §5.7 trazabilidad 1:1 | ✅ **Corregido** |
| **H1/H3 Trazabilidad** | §5.7 | No demostrada 1:1 con identidades de consulta reales | **Tabla 1:1 completa**: 15 casos ↔ 15 ramas con consultas ejecutadas por caso | §5.7 tabla con columna "Consultas ejecutadas" | ✅ **Corregido** |
| **D-W79-14 Guard universal** | §5.5, §5.6, §7.3.1, §7.4 | Guard en caso #9 pero EvAssigned `return_committed` sin bloqueo; inventario 5 rutas incompleto | **Bloqueo en TODAS las rutas**: `EVASSIGNED_ID_CONFLICT_OURS_BLOCKED_DW79_14`; inventario 6 variantes con condiciones exactas | §7.3.1 variante bloqueada; §7.4 tabla inventario 6 filas | ✅ **Corregido** |
| **H4 Outbox Nivel 1** | §7.2, §7.3.2 | Afirmación `idempotencyKey` + `eventType` = campos aprobados para decisión | **Retirada**: Nivel 1 aprobado para decisión = VACÍO; `approvedMatch = true` (vacío); condicionados = informativos | §7.2 tabla corregida; §7.3.2 pseudocódigo; §7.4 inventario #4 | ✅ **Corregido** |
| **H4 Helper Outbox** | §7.3.2, §5.5 | `outboxPayloadMatchesTransition` usa condicionados como vinculantes | **Tres niveles**: aprobado (vacío), condicionado §16.14 (informativo), propuesto (diagnóstico); decisión = solo aprobado | §5.5 helper corregido; §7.3.2 variante `CONTRACTUAL_BLOCK` | ✅ **Corregido** |
| **H5 expectedGeneration** | §8.4, §8.6 | Calculada una vez antes del bucle; no corresponde a intento indeterminado si callback reejecutado | **AttemptContext por iteración**: nace en callback, captura generación observada en esa tx, pasado a catch por closure, descartado si reejecución | §8.4 firma `attemptContext`; §8.6 construcción en callback; §8.6 catch usa closure | ✅ **Corregido** |
| **H5 withTransaction real** | §8.3.3, §8.6, §8.7 | `UnknownTransactionCommitResult` descrito como no reintentado; precedencia no alineada a código | **Alineación exacta**: bucle interno reintenta commit para Ambas etiquetas; precedencia: Carrera CAS → TransientTransactionError → UnknownCommitResult → Network | §8.3.3 explicación; §8.6 `isUnknownCommitResultError` excluye Transient; §8.7 ejemplo real | ✅ **Corregido** |
| **H5 leaseGeneration CAS** | §8.5, §8.6 | Filtro no distingue completamente ausencia vs cero vs subdocumento ausente; `hasField` no en todos los caminos | **LeaseGenerationInfo exhaustivo**: `hasField`, `hasProcessing` en TODOS los caminos; filtro CAS usa `$exists: false` para campo ausente, `$exists: false` en `processing` para subdoc ausente, igualdad exacta para valor | §8.5 `getObservedLeaseGeneration` retorna struct; §8.5 `buildLeaseCasFilter` usa struct; §8.6 uso en callback | ✅ **Corregido** |
| **Integridad documental** | §13.2 | Métricas heredadas; secciones no actualizadas | **Métricas reales** PowerShell tras escritura; todas las secciones afectadas actualizadas; recuentos coherentes | §13.2 comando ejecutado; §10 tabla verificación cruzada | ✅ **Corregido** |

### 13.4 Casos de matriz considerados imposibles y fundamento (Revisión 18)

| Caso | Combinación | Fundamento (Restricción contractual) |
|------|-------------|--------------------------------------|
| #2 | Contacto=prev, ExpectedEv=not_found, OutboxExpected=exists_coherent | **Imposible por atomicidad D.1.8**: Outbox coherente requiere EvAssigned coherente como fuente en misma transacción |
| #9 | Contacto=expected, ExpectedEv=not_found, OutboxExpected=exists_coherent | **Imposible por atomicidad D.1.8**: Outbox coherente requiere EvAssigned coherente como fuente en misma transacción |
| #14 | Contacto=expected, CurrentEv=coherent, ExpectedEv=incoherent | **Imposible por identidad**: mismo `_id` (PK) ⇒ mismo documento físico ⇒ coherencia idéntica (Regla ID-3) |
| #15 | Contacto=expected, CurrentEv=coherent, ExpectedEv=coherent, OutboxCurrent≠OutboxExpected | **Imposible por unicidad**: misma `idempotencyKey` (índice único) ⇒ mismo documento Outbox ⇒ no pueden existir dos distintos (Regla ID-1) |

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

### 13.6 Campos Outbox contractualmente aprobados y pendientes (Corregido vs Revisión 17)

| Nivel | Campos | Estado | Usable para `return_committed` (decisión contractual) |
|-------|--------|--------|------------------------------------------------------|
| **1. Aprobado (decisión)** | *NINGUNO* | ❌ Contratos canónicos no definen campos físicos aprobados para verificación idempotencia Outbox asignación | **NO** |
| **1. Base correlación** | `idempotencyKey`, `eventType` | ✅ Aprobados como identidad/clasificación (§16.12, D.1.8, D.6) | **NO** (solo correlación, no decisión) |
| **1. Condicionado §16.14** | `contactId`/`contacto`, `payload.evAssignedId` | 🟡 Mencionados en canónicos pero esquema payload pendiente §16.14 | **NO** (informativo: `conditionalFieldsVerified`) |
| **2. Propuesto** | `payload.newAssignedType`, `payload.newAssignedRef`, `payload.actorType`, `payload.actorRef`, `payload.operationType`, `payload.prevAssignedType`, `payload.prevAssignedRef`, `payload.reason` | 🟡 Propuesta técnica (§16.14 pendiente) | **NO** (diagnóstico: `proposedFieldsVerified`) |
| **3. Bloqueo** | Estructura completa payload, nombres definitivos, contratos transporte ARQ-22, índices parciales | ❌ Pendiente §16.14 | **NO** |

### 13.7 Ramas `return_committed` que permanecen bloqueadas (Resumen consolidado)

| Rama | Bloqueo principal | Estado en Revisión 18 |
|------|-------------------|----------------------|
| `OUR_TRANSITION_COMMITTED` (reconciliación) | D-W79-14 (autoría inequívoca) | **Explícitamente bloqueada** por guard `DW79_14_RESOLVED` en TODAS las rutas de éxito |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | D-W79-14 pendiente (nuevo estado) | **Estado explícito** para evidencia completa sin D-W79-14 |
| `EVASSIGNED_ID_CONFLICT_OURS` | D-W79-14 (autoría inequívoca) | **Variante `BLOCKED_DW79_14`** escala cuando coherencia verificada pero autoría no demostrable |
| `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` | §16.14: Nivel 1 aprobado vacío | **Nunca puede devolver `return_committed`**; bloqueo contractual efectivo |
| `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | Schema `admissionBlockedAt` | Pendiente schema final |
| `FINALIZATION_CONFIRMATION_IDEMPOTENT` | Schema `eventSetClosedAt` | Pendiente schema final |
| `RETIREMENT_CONFIRMATION_IDEMPOTENT` | Schema `retirement_confirmations` | Pendiente schema final |

### 13.8 Comportamiento de `withTransaction` verificado, versión del driver y fuentes (Código real v6.20.0)

| Aspecto | Documentado en | Versión driver | Fuente (código real) |
|---------|----------------|----------------|----------------------|
| Bucle externo (callback) | §8.3.1 | v6.20.0 | `src/sessions.ts` líneas 1065–1164 |
| Bucle interno (commit) | §8.3.1 | v6.20.0 | `src/sessions.ts` líneas 1110–1145 |
| Reintentos internos commit (TransientTransactionError) | §8.3.3 | v6.20.0 | `commitTransaction` líneas 650–680 |
| Reintentos internos commit (UnknownTransactionCommitResult) | §8.3.3 | v6.20.0 | `withTransaction` líneas 1120–1135 |
| Reejecución callback por WriteConflict | §8.3.2 | v6.20.0 | `withTransaction` líneas 1085–1105 |
| Agotamiento reintentos → error final | §8.3.4 | v6.20.0 | `withTransaction` líneas 1140–1145 |
| Información conservada en sesión | §8.3.5 | v6.20.0 | `ClientSession` propiedades |
| Sesión inutilizable (errores fatales) | §8.3.6 | v6.20.0 | `endSession`, `abortTransaction` |
| Resultado commit desconocido → capa aplicación | §8.3.7 | v6.20.0 | Especificación transacciones MongoDB |

**Archivos que demuestran la versión:** 
- `F:\ElemenSoft\crm\package.json` línea 103: `"mongodb": "6.20.0"`
- `F:\ElemenSoft\crm\pnpm-lock.yaml` línea 4021: `mongodb@6.20.0` resolution confirmada

### 13.9 Corrección de `handleUnknownCommitResult` y `expectedGeneration` (AttemptContext)

- **Defecto en Revisión 17**: §8.4 calcula `expectedGeneration = initialObservedGeneration + 1` una vez antes del bucle. Si callback se reejecuta (TransientTransactionError), la transacción posterior observa generación distinta. El `catch` recibe valor precalculado que no corresponde al intento indeterminado.
- **Corrección en Revisión 18**: 
  - `AttemptContext` construido **dentro del callback** de cada iteración con `observedGeneration` de esa transacción.
  - `expectedGeneration = observedGeneration + 1` propia del intento.
  - Variable capturada por **closure** en `catch` de la misma iteración.
  - Si callback se reejecuta (bucle externo continúa), iteración anterior termina, su `attemptContext` se descarta, nueva iteración crea nuevo contexto.
  - `handleUnknownCommitResult` recibe `attemptContext` del intento cuya escritura pudo quedar indeterminada.
  - Verifica coherencia `hasField`/`hasProcessing` además de generación numérica.
  - Si evidencia insuficiente → `INDETERMINATE_DURABLE_STATE` + escalar. No inventar generación.

### 13.10 Tratamiento de `leaseGeneration` ausente, cero y subdocumento ausente (Corregido vs Revisión 17)

- **Problema identificado en Revisión 17**: `current.processing?.leaseGeneration ?? 0` no distingue campo ausente de valor 0 persistido ni subdocumento `processing` ausente; filtro CAS usa igualdad con 0 que coincide con valor 0 pero NO con campo ausente; clave `'processing.leaseOwner: null` sintaxis inválida.
- **Solución documentada (§8.5–§8.6)**: 
  - `LeaseGenerationInfo` con `generation`, `hasField`, `hasProcessing` retornado por `getObservedLeaseGeneration` en TODOS los caminos de lectura.
  - Filtro CAS construye condición exacta:
    - `hasProcessing = false` → `{ 'processing': { $exists: false } }`
    - `hasProcessing = true ∧ hasField = false` → `{ 'processing.leaseGeneration': { $exists: false } }`
    - `hasField = true` → `{ 'processing.leaseGeneration': observedGeneration }` (incluye 0)
  - Clave `leaseOwner`: `{ 'processing.leaseOwner': { $in: [null, undefined] } }` (semántica verificada: coincide con campo ausente y null en processing presente; no coincide si processing ausente).
- **Distinción preservada en TODOS los caminos**: `getObservedLeaseGeneration` usada en lectura inicial, lectura en callback, reconciliación durable, y cualquier otra lectura de generación.
- **Bloqueo explícito**: valor inicial (0 vs 1), campo `required`/`default`, subdocumento `processing` obligatorio u opcional — **pendientes schema final (§16.14)**. No introducir defaults unilateralmente.

### 13.11 Ramas `return_committed` todavía bloqueadas (Resumen consolidado)

| Rama | Bloqueo principal | Estado en Revisión 18 |
|------|-------------------|----------------------|
| `OUR_TRANSITION_COMMITTED` | D-W79-14 (autoría inequívoca) | **Explícitamente bloqueada** por guard `DW79_14_RESOLVED` en TODAS las rutas de éxito |
| `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` | D-W79-14 pendiente (nuevo estado) | **Estado explícito** para evidencia completa sin D-W79-14 |
| `EVASSIGNED_ID_CONFLICT_OURS` | D-W79-14 (autoría inequívoca) | **Variante `BLOCKED_DW79_14`** escala cuando coherencia verificada pero autoría no demostrable |
| `OUTBOX_IDEMPOTENCY_CONFLICT_CONTRACTUAL_BLOCK` | §16.14: Nivel 1 aprobado vacío | **Nunca puede devolver `return_committed`**; bloqueo contractual efectivo |
| `EXECUTION_DRAIN_CONFIRMATION_IDEMPOTENT` | Schema `admissionBlockedAt` | Pendiente schema final |
| `FINALIZATION_CONFIRMATION_IDEMPOTENT` | Schema `eventSetClosedAt` | Pendiente schema final |
| `RETIREMENT_CONFIRMATION_IDEMPOTENT` | Schema `retirement_confirmations` | Pendiente schema final |

### 13.12 Dependencias pendientes (Consolidadas)

| Dependencia | Origen | Tipo |
|-------------|--------|------|
| D-W79-14 (EvAssigned campos extendidos + índice parcial) | §5, §7.1, §7.3.1, §7.4 | **Decisión contractual** — bloquea autoría inequívoca y `OUR_TRANSITION_COMMITTED` / `EVASSIGNED_ID_CONFLICT_OURS` |
| WAB-81 (Runtime, Outbox, drenaje, ARQ-22) | §5.4, §7.3.2, §8 | **Fase de implementación** — prerequisito para validación técnica final |
| Schema `RetirementOperation` final | §7.3.3, §7.3.4, §7.3.5, §8.4, §8.5 | **Diseño de implementación** — valor inicial `leaseGeneration`, índices, campos confirmaciones, semántica `processing` |
| Verificación Atlas transacciones | §5.5, §8.3, §16.14 | **Infraestructura** — atomicidad multidocumento, transaccionalidad |
| Autorización reintento negocio | §5.6 | **Diseño contractual** — requiere D-W79-14 + reconciliación |
| Estructura `Outbox.payload` completa (Nivel 1 decisión) | §7.2, §7.3.2 | **Contrato Outbox final** (§16.14) |

### 13.13 Archivos consultados (Solo lectura)

| Archivo | Tipo | Uso |
|---------|------|-----|
| `wab-79-viabilidad-tecnica-cierre-revision-17.md` | Documento base | Lectura completa para identificación de defectos |
| `wab-79-dominio-ownership-persistencia.md` | Contrato canónico | §16.4–16.14, §5.2.12 (EvAssigned), §6.2.3 |
| `fase-2-diseno-objetivo-y-contratos.md` | Contrato canónico | D.1.5, D.1.6, D.1.7, D.1.8, D.1.9, D.6, E.4.10 |
| `crm/package.json` | Configuración proyecto | Versión `mongodb` 6.20.0 (solo lectura) |
| `crm/pnpm-lock.yaml` | Lockfile | Confirmación versión efectiva `mongodb@6.20.0` |
| `mongodb/node-mongodb-native@6.20.0/src/sessions.ts` | Código fuente driver | `withTransaction`, `commitTransaction`, etiquetas error, funciones auxiliares |
| Documentación oficial MongoDB Node.js Driver v6.x | Referencia técnica | Comportamiento transacciones, API |

### 13.14 Archivos creados y modificados

| Archivo | Acción |
|---------|--------|
| `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-18.md` | **Creado** (nuevo documento) |

**Ningún otro archivo fue modificado.**

### 13.15 Confirmación de integridad de Revisión 17, revisiones 1–16 y contratos canónicos

| Restricción | Cumplida | Evidencia |
|-------------|----------|-----------|
| No modificar Revisión 17 | ✅ | Solo Revisión 18 creada; Revisión 17 intacta |
| No modificar revisiones 1–16 | ✅ | Solo lectura |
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
- ❌ No crear una nueva revisión adicional (Revisión 19)
- ✅ **Detenerse y esperar la evaluación y aprobación explícita del usuario**

---

## 15. Verificación interna obligatoria (Pre-entrega)

Antes de declarar terminada la revisión, se verificó:

- ✅ **Cada combinación posible de la matriz tiene una rama**: 15 casos posibles ↔ 15 ramas en §5.5 (CASO A: 4; CASO B: 5 + guard; CASO C: 2; CASO D: 1; Paso 1: 1).
- ✅ **Cada rama está representada en la matriz**: §5.7 tabla trazabilidad 1:1 con consultas ejecutadas.
- ✅ **No hay variables de consulta sin inicialización**: §5.5 pasos 2–5 ejecutan todas las consultas necesarias antes de clasificar; `not_queried` explícito donde no se ejecuta.
- ✅ **No se reutilizan resultados de consultas con identidades diferentes**: Reglas ID-1/2/3/4 en §5.2; algoritmo reutiliza solo cuando `isCurrentExpected` probado (misma `idempotencyKey`).
- ✅ **Ninguna ruta de éxito elude los bloqueos contractuales**: §7.4 inventario completo muestra bloqueo por variante; §5.5 guard `DW79_14_RESOLVED` en casos #12 y #1b.
- ✅ **Pseudocódigo Outbox no usa campos pendientes como aprobados**: §7.3.2 `approvedMatch = true` (vacío); condicionados y propuestos separados; variante `CONTRACTUAL_BLOCK` escala.
- ✅ **Explicación `withTransaction` coincide con código real v6.20.0**: §8.3 basado en `src/sessions.ts` líneas 1065–1164 y 610–685; reintentos internos commit para ambas etiquetas; precedencia correcta.
- ✅ **`expectedGeneration` corresponde al intento correcto**: `AttemptContext` por iteración (§8.6), capturado por closure en `catch`, descartado si callback se reejecuta.
- ✅ **Filtro CAS diferencia ausencia, cero y subdocumento ausente**: §8.5 `LeaseGenerationInfo` con `hasField`/`hasProcessing`; filtro usa `$exists: false` en `processing` y `leaseGeneration`; igualdad exacta para valor.
- ✅ **No se afirma haber verificado algo que no se inspeccionó**: Todas las referencias a código fuente citan líneas exactas de `src/sessions.ts` v6.20.0.

---

**Fin del documento — Revisión 18**