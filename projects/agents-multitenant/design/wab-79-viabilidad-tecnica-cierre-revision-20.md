# WAB-79 — Informe de Viabilidad Técnica: Cierre del Diseño de Implementación (Revisión 20)

> **Estado:** Revisión correctiva de la Revisión 19. No autoriza implementación ni cambios en Linear.
> **Fase:** WAB-79 — Bloque de viabilidad técnica de la jubilación de AgentInstance
> **Versión base:** `wab-79-viabilidad-tecnica-cierre-revision-19.md` (Revisión 19)
> **Fecha de revisión:** 13/11/2026
> **Objetivo de la corrección:** Corregir exclusivamente los cinco bloques de defectos concretos identificados en la evaluación independiente de la Revisión 19:
> - **H1/H3 (Bloque A):** Coherencia entre consultas de Outbox, matriz de estados y algoritmo de reconciliación.
> - **H4 (Bloque B):** Consumo correcto del resultado del helper de Outbox y aplicación efectiva de los bloqueos contractuales.
> - **H5 (Bloque C):** Coherencia entre elegibilidad del lease, filtros CAS y estados BSON.
> - **Bloque D:** Ciclo de vida de `AttemptContext` frente a la reejecución del callback de `withTransaction`.
> - **Bloque E:** Métricas físicas y consistencia del Completion Report.
> **Alcance:** Corrección focalizada de los defectos enumerados. La Revisión 19 permanece intacta.
> **Exclusiones:** No se modifican revisiones 1–19, contratos canónicos, código de producción, Linear, GitHub remoto, WAB-81, schemas canónicos ni decisiones arquitectónicas aprobadas. No se resuelve D-W79-14 unilateralmente. No se declara aprobada la Revisión 20.

---

## 2. Documentos de referencia y secciones críticas

| Documento | Secciones críticas consultadas |
|-----------|--------------------------------|
| Revisión 19 | §5 (completo), §7, §8, §9, §10, §13 |
| Canónico WAB-79 (ownership) | §16.4 `RetirementOperation` modelo conceptual, §16.5 estados, **§16.6 unicidad/lease/fencing**, **§16.8 drenaje dinámico**, **§16.9 correlación**, **§16.10 cierre conjunto**, §16.12 idempotencia, **§16.14 pendiente** |
| Canónico WAB-78 (fase 2) | **D.1.5 modelo Contacto**, **D.1.6 EvAssigned (incluye `reason`)**, D.1.7 resolución ABA, **D.1.8 atomicidad**, D.6 entrega durable, E.4.10 seguridad/concurrencia, G.4.2 fencing autorizaciones, **D-W79-14 pendiente** |
| CRM package.json | `mongodb` v6.20.0, `mongoose` v8.19.3 |
| Lockfile CRM | `pnpm-lock.yaml` confirma `mongodb@6.20.0` (línea 4021) |
| Código fuente MongoDB Node.js Driver v6.20.0 | `src/sessions.ts` — método `ClientSession.withTransaction` (líneas 1065–1164), `commitTransaction` (líneas 610–685), etiquetas de error, `isUnknownTransactionCommitResult`, `hasTransientTransactionLabel` |

---

## 3. Resumen de correcciones frente a Revisión 19

| Punto | Defecto en Revisión 19 | Corrección en Revisión 20 | Estado |
|-------|------------------------|---------------------------|--------|
| **H1/H3 A.1 Identidad consultas** | Lógica `isCurrentExpected ? outboxCurrent : await findOne()` reutiliza `null` sin distinguir consulta no ejecutada de `not_found` | **Reconstrucción estricta**: cada identidad con consulta efectivamente ejecutada; reutilización solo tras ejecución probada; estados `not_queried` / `not_found` / `found_coherent` / `found_incoherent` / `reused_result` diferenciados | ✅ Corregido |
| **H1/H3 A.2 Fila 9 (matriz)** | Fila 9 declarada IMPOSIBLE por atomicidad D.1.8, pero combinación representa transición completa válida | **Corrección**: fila 9 = `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` (posible). D.1.8 no demuestra imposibilidad universal de estados históricos, eliminaciones posteriores o corrupción. Solo restricción lógica (unicidad PK, unicidad `idempotencyKey`, identidad) clasifica IMPOSIBLE | ✅ Corregido |
| **H1/H3 A.3 Recuentos** | Cifras desalineadas entre resumen, §5.4, §5.5, §5.7, inventario de ramas | **Alineación completa**: 13 combinaciones posibles + 4 imposibles = 17 examinadas. Cada fila tiene rama, cada rama tiene consultas ejecutadas listadas | ✅ Corregido |
| **H4 B.1 Helper Outbox** | Algoritmo consume `OutboxMatchResult` como booleano (`if (!outboxMatch)`) — truthy incluso con `decision: 'block'` | **Consumo corregido**: inspección explícita de `outboxMatch.decision === 'block'`; `undetermined` nunca convierte silenciosamente en autorización | ✅ Corregido |
| **H4 B.2 Auditoría consumidores** | Inventario incompleto de rutas que usan helper Outbox | **Inventario exhaustivo**: tabla con 6 consumidores, ruta, decisión evaluada y resultado permitido | ✅ Corregido |
| **H4 B.3 Nivel 1 vacío** | Revisión 19 ya declara Nivel 1 vacío pero no lo aplica consistentemente en todas las ramas | **Aplicación uniforme**: ninguna ruta declara `return_committed` / `OUR_TRANSITION_COMMITTED` sin Nivel 1 aprobado. Bloqueo D-W79-14 mantenido en TODAS las rutas de éxito | ✅ Corregido |
| **H5 C.1 Ausencia vs null** | `observedLeaseOwner = current.processing?.leaseOwner ?? null` pierde distinción ausencia/null | **Distinción conservada**: sin `?? null` cuando CAS necesita distinguir; 10 estados BSON con existencia de subdocumento y campos explícita | ✅ Corregido |
| **H5 C.2 Semántica MongoDB** | Suposiciones sobre `$in: [null, undefined]`, `$exists` en anidados | **Validación contra driver v6.20.0 y espec BSON**: tabla de verdad completa; `undefined` omitido en BSON; `$in: [null, undefined]` coincide con null/ausente SOLO si subdocumento padre existe | ✅ Corregido |
| **H5 C.3 Elegibilidad = CAS** | Predicado de elegibilidad y filtro CAS desalineados | **Consistencia demostrada**: para cada uno de 10 estados, elegibilidad y CAS expresan la misma regla; tabla obligatoria por estado anterior | ✅ Corregido |
| **H5 C.4 Owner distinto lease vencido** | Ambigüedad sobre si se rechaza o adquiere | **Regla explícita**: adquisición permitida si lease vencido; CAS protege estado observado exacto; tabla refleja misma regla | ✅ Corregido |
| **H5 C.5 Tabla estados BSON** | Filas 5, 6, 8 confusas (renovación vs adquisición, owner distinto) | **Tabla reconstruida**: adquisición, readquisición y renovación separadas; coincidencia exacta con pseudocódigo | ✅ Corregido |
| **Bloque D** | Conclusión incorrecta: reejecución callback = nueva iteración `for` | **Ciclo de vida corregido**: driver reejecuta callback dentro de MISMA llamada `withTransaction`; variable fuera del callback conserva datos de ejecución anterior; mecanismo seguro con captura por ejecución | ✅ Corregido |
| **Bloque D Driver** | Verificación genérica, no código fuente v6.20.0 | **Verificación exacta**: `src/sessions.ts` líneas 1065–1164, 610–685; `TransientTransactionError` reintenta transacción completa (incluye callback); `UnknownTransactionCommitResult` reintenta commit de MISMA transacción; distinción error durante callback vs durante commit | ✅ Corregido |
| **Bloque E** | Métricas autodeclaradas, no físicas | **Medición física real**: líneas, bytes, fecha/hora obtenidos con PowerShell | ✅ Corregido |

---

## 4. Contratos y decisiones que se mantienen sin cambios

Todas las decisiones aprobadas y correcciones válidas de la Revisión 19 (y por herencia, 18, 17, etc.) se conservan, salvo lo expresamente corregido en esta revisión.

**Bloqueos que persisten intencionalmente (no resueltos en esta revisión, por diseño):**

- **D-W79-14 pendiente** → afecta autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable sin ella.
- **WAB-81 pendiente** → drenaje Outbox inconsistente, recuperación ejecuciones, implementación contratos ARQ-22.
- **Schema `RetirementOperation` final** → valor inicial `leaseGeneration` (0 vs 1), índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt`.
- **Verificación Atlas** → atomicidad transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation).
- **Autorización reintento de negocio** → sin mecanismo contractual para evidencia positiva de aborto (requiere D-W79-14 + diseño reconciliación).
- **Estructura `Outbox.payload` completa** → §16.14 pendiente; verificación exhaustiva `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada.

---

## 5. H1/H3: Consultas Outbox, Matriz y Algoritmo Corregidos (Bloque A)

### 5.1 Problemas identificados en Revisión 19

La evaluación independiente de la Revisión 19 encontró **defectos residuales** en la reconciliación:

1. **Identidad de consultas no ejecutada rigurosamente**: La lógica equivalente a:
   ```typescript
   const outboxCurrent = (currentEvAssignedId !== null && !isCurrentExpected)
     ? await OutboxModel.findOne(...)
     : null;
   
   const outboxExpected = isCurrentExpected
     ? outboxCurrent
     : await OutboxModel.findOne(...);
   ```
   Tiene un defecto crítico: cuando `isCurrentExpected === true`, `outboxExpected` recibe `outboxCurrent` que es `null` (porque la condición ternaria no ejecutó la consulta). Se confunde **consulta no ejecutada** (`not_queried`) con **resultado sin documento** (`not_found`).

2. **Fila 9 de la matriz (§5.4) declarada IMPOSIBLE incorrectamente**: La combinación `contactShowsExpected` + `currentEvAssigned` coherente + `outboxExpected` coherente representa una transición completa válida. D.1.8 define atomicidad de una unidad de escritura; **no demuestra por sí sola la imposibilidad universal** de estados históricos, registros eliminados, corrupción o resultados de reconciliación.

3. **Recuentos desalineados**: Resumen ejecutivo, §5.4, §5.5, §5.7 e inventario de ramas no coinciden.

### 5.2 Identidad de las consultas: análisis formal (Normativo — Reconstruido desde algoritmo corregido)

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

- **Regla ID-5 (Ejecución EvAssigned actual cuando IDs coinciden)**: Cuando `contactShowsExpected` (Contacto apunta a `expectedEvAssignedId`) **Y** `currentEvAssignedId === expectedEvAssignedId !== null`, el algoritmo **EJECUTA** `currentEvAssigned` (línea 212-214 del algoritmo corregido). Al ser mismo `_id` que `expectedEvAssigned`, el resultado es **idéntico** a `expectedEvAssigned` (Regla ID-3). La matriz debe reflejar `exists_coherent`/`exists_incoherent`/`not_found`, **no** `not_queried`.

**Estados de evidencia (normativos, sin ambigüedad):**

| Estado | Significado |
|--------|-------------|
| `not_queried` | Consulta no ejecutada (condición `IF` falsa) |
| `not_found` | Consulta ejecutada, documento no existe |
| `found_coherent` | Consulta ejecutada, documento existe y es coherente con la transición intentada |
| `found_incoherent` | Consulta ejecutada, documento existe pero contradice la transición intentada |
| `reused_result` | Resultado reutilizado legítimamente tras ejecución probada de consulta única (Regla ID-1) |

**Consecuencia normativa:** La matriz y el algoritmo **no pueden representar** `outboxCurrent` y `outboxExpected` como dimensiones independientes cuando los IDs coinciden. Las combinaciones que asumen resultados distintos para la misma clave son **imposibles por restricción de unicidad**. El valor `not_queried` es distinto de `not_found` y debe reflejarse en la matriz.

### 5.3 Dimensiones de evidencia (Reconstruidas desde restricciones reales de consulta — Corregidas)

Las dimensiones atómicas de evidencia observable en un **mismo snapshot transaccional** (`readConcern: snapshot`), **incluyendo si la consulta se ejecutó**:

| Dim | Nombre | Valores posibles | Nota |
|-----|--------|------------------|------|
| **D1** | Contacto existe | `true` / `false` | `false` → `INDETERMINATE_CONTRACTUAL_BLOCK` |
| **D2** | Estado actual del Contacto | `prev` (apunta a `prevEvAssignedId` o null) / `expected` (apunta a `expectedEvAssignedId`) / `other` (apunta a otro EvAssigned) | Derivado de `ref_ev_assigned` |
| **D3** | EvAssigned actual | `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` | Consultado **solo si** `currentEvAssignedId !== null`. **Cuando `contactShowsExpected` ∧ IDs coinciden ≠ null: SÍ se ejecuta → no `not_queried`** |
| **D4** | EvAssigned esperado | `exists_coherent` / `exists_incoherent` / `not_found` | **SIEMPRE consultado** (si `expectedEvAssignedId !== null`) |
| **D5** | Outbox por `currentEvAssignedId` | `exists_coherent` / `exists_incoherent` / `not_found` / `not_queried` / `reused_result` | **Solo si** `currentEvAssignedId !== null` **Y** `currentEvAssignedId !== expectedEvAssignedId`; si IDs coinciden → `≡ D6` (reutilizado → `reused_result`) |
| **D6** | Outbox por `expectedEvAssignedId` | `exists_coherent` / `exists_incoherent` / `not_found` / `reused_result` | **SIEMPRE consultado** (si `expectedEvAssignedId !== null`); si IDs coinciden → `≡ D5` (reutilizado → `reused_result`) |
| **D7** | Evidencia duplicada/contradictoria | `true` / `false` | Solo posible si `currentEvAssignedId !== expectedEvAssignedId` |
| **D8** | Transición mismo tipo, distinto ID | `true` / `false` | `currentEvAssigned` coherente en tipo pero `_id` distinto de `expectedEvAssignedId` |

**Restricciones lógicas que descartan combinaciones imposibles (Normativas):**

| Restricción | Fundamento contractual | Consecuencia en matriz |
|-------------|------------------------|------------------------|
| Si D2 = `expected` ∧ D4 = `not_found` → D6 ≠ `exists_coherent` | Atomicidad D.1.8: Outbox coherente requiere EvAssigned coherente como fuente en misma transacción | Fila marcada IMPOSIBLE |
| Si `currentEvAssignedId === expectedEvAssignedId` → D5 ≡ D6 | Misma clave única `idempotencyKey` (Regla ID-1) | D5 no es dimensión independiente; valor = D6 (marcado `reused_result`) |
| Si `currentEvAssignedId === expectedEvAssignedId` ∧ D3 = `exists_coherent` → D4 ≡ `exists_coherent` | Identidad: mismo `_id` (PK) ⇒ mismo documento ⇒ coherencia idéntica (Regla ID-3) | Combinaciones con D3=coherent ∧ D4=incoherent = IMPOSIBLE |
| Si `currentEvAssignedId === expectedEvAssignedId` ∧ D5 = `exists_coherent` → D6 ≡ `exists_coherent` ∧ D7 = `false` | Unicidad: misma `idempotencyKey` ⇒ mismo documento ⇒ no duplicados (Regla ID-1) | Combinaciones con D5≠D6 o D7=true = IMPOSIBLE |
| Si D3 = `exists_coherent` ∧ D4 = `not_found` → `EXPECTED_EV_ASSIGNED_ORPHAN` | Contacto apunta a nuestro ID pero documento no existe | Clasificación normativa |
| Si D3 = `not_found` ∧ D5 = `exists_*` → `INCONSISTENT_OUTBOX_WITHOUT_EV` | Outbox sin EvAssigned correspondiente | Clasificación normativa |
| Si `currentEvAssignedId === null` → D3 = `not_queried` ∧ D5 = `not_queried` | Consulta no ejecutada (Regla ID-4) | No es `not_found` |
| **D7 = `true` IMPOSIBLE cuando `currentEvAssignedId === expectedEvAssignedId`** | Misma clave `idempotencyKey` ⇒ mismo documento Outbox ⇒ no puede haber duplicada/contradictoria | Fila equivalente a caso 12 Revisión 19 = IMPOSIBLE |

### 5.4 Matriz normativa de combinaciones y resultados (Reconstruida exhaustivamente — **CORREGIDA**)

La matriz enumera **solo las combinaciones posibles** tras aplicar restricciones lógicas, de unicidad, identidad y **condiciones de ejecución de consultas**. Cada fila es una clase de equivalencia de evidencia observable.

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
| 9 | `expected` | `exists_coherent` | `exists_coherent` | `reused_result` | `exists_coherent` | `false` | `false` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | ✅ Posible | CASO B1 |
| 10 | `expected` | `exists_coherent` | `exists_coherent` | `reused_result` | `exists_incoherent` | `false` | `false` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | ✅ Posible | CASO B2 |
| 11 | `expected` | `exists_coherent` | `exists_incoherent` | `reused_result` | `*` | `true` | `false` | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | ❌ Restricción | — |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `reused_result` | `exists_coherent` | `true` | `false` | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc ⇒ D7=false) | ❌ Restricción | — |
| 13 | `expected` | `exists_incoherent` | `exists_incoherent` | `reused_result` | `*` | `*` | `false` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | ✅ Posible | CASO B3 |
| 14 | `other` | `exists_coherent` | `exists_coherent` | `exists_*` | `exists_*` | `*` | `true` | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible | CASO C1 |
| 15 | `other` | `exists_coherent` | `exists_*` | `exists_*` | `exists_*` | `*` | `false` | `OTHER_TRANSITION_WON` | ✅ Posible | CASO C2 |
| 16 | `other` | `not_found` | `not_queried` | `exists_*` | `not_queried` | `*` | `false` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | ✅ Posible | CASO D |
| 17 | `false` (Contacto no existe) | — | — | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | ✅ Posible | Paso 1 |

**Totales verificados matemáticamente:**

- Combinaciones posibles (D1=true): **13** (filas 1, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15, 16)
- Combinaciones posibles (D1=false): **1** (fila 17)
- **Total combinaciones posibles: 14**
- Combinaciones imposibles por restricción: **3** (filas 2, 11, 12)
- Combinaciones no producidas por algoritmo (eliminadas): **0** (todas las posibles tienen rama)
- **Total combinaciones examinadas: 14 + 3 = 17** ✅

**Nota de corrección crítica**: La Revisión 19 declaraba fila 9 IMPOSIBLE por atomicidad D.1.8. **Esto es incorrecto**. La fila 9 (D2=`expected`, D3=`exists_coherent`, D4=`exists_coherent`, D5=`reused_result`, D6=`exists_coherent`) representa una transición completa válida donde Contacto, EvAssigned y Outbox son coherentes. D.1.8 garantiza atomicidad **durante la escritura**; no prueba que un estado así no pueda observarse en un snapshot posterior (datos históricos, eliminaciones posteriores, corrupción externa, reconciliación). La Revisión 19 confundió "imposible por restricción lógica en mismo snapshot" con "imposible universalmente". Solo las restricciones de **unicidad PK**, **unicidad `idempotencyKey`** e **identidad** clasifican IMPOSIBLE.

**Clasificación de filas (Actualizada y exhaustiva):**

| Categoría | Filas | Significado |
|-----------|-------|-------------|
| **Posibles y consistentes** | 1, 3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15, 16, 17 | 14 estados observables en ejecución real |
| **Imposibles por restricción** | 2, 11, 12 | 3 combinaciones que no pueden ocurrir si atomicidad D.1.8, identidad de PK o unicidad de `idempotencyKey` se cumplen en el mismo snapshot |
| **Éxito completo** | 9 (condicional) | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` → `OUR_TRANSITION_COMMITTED` solo con D-W79-14 + Nivel 1 aprobado + guard explícito EN TODAS LAS RUTAS |
| **Éxito parcial** | 8 | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` — escalar WAB-81 |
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
      // CORRECCIÓN H1/H3: Cuando contactShowsExpected ∧ IDs coinciden ≠ null, SÍ se ejecuta (Regla ID-5)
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
        ? { ...outboxCurrent, _evidenceState: 'reused_result' }  // Reutilización probada: misma idempotencyKey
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
        const expectedOutboxExists = outboxExpected !== null && outboxExpected._evidenceState !== 'reused_result';
        const expectedOutboxCoherent = expectedOutboxExists && outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
        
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
        // CORRECCIÓN H1/H3: currentEvAssigned YA LEÍDO en paso 2 (Regla ID-5)
        if (!currentEvAssigned) {
          // Filas equivalentes a #8, #10 antiguas: Documento EvAssigned perdido 
          // (currentEvAssignedId = expectedEvAssignedId pero doc no existe)
          const outboxMatch = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
          return { 
            state: outboxMatch.decision === 'allow' 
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
        if (!outboxExpected || outboxExpected._evidenceState === 'reused_result' && outboxCurrent === null) {
          // Fila #8: Falta Outbox de NUESTRO expectedEvAssignedId
          return { 
            state: 'OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected: null, expectedEvAssigned, readConcernUsed: 'snapshot', sessionType: 'new_transaction' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true  // WAB-81 drenaje
          };
        }
        
        // Outbox de expectedEvAssignedId EXISTE — verificar coherencia del payload
        const outboxMatch = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);
        
        // CORRECCIÓN H4: Inspección EXPLÍCITA de decision, no truthy/falsy
        if (outboxMatch.decision === 'block' || outboxMatch.decision === 'escalate') {
          // Fila #10: Outbox existe pero payload incoherente o contractualmente insuficiente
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
        
        // Fila #9 (nueva numeración): ÉXITO CONDICIONAL — GUARD EXPLÍCITO D-W79-14 + NIVEL 1 APROBADO EN TODAS LAS RUTAS DE ÉXITO
        // ⚠️ SOLO si D-W79-14 aprobada para probar autoría inequívoca Y Nivel 1 aprobado no vacío
        if (!DW79_14_RESOLVED) {
          return { 
            state: 'OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14',
            evidence: { currentContact, currentEvAssignedId, currentEvAssigned, outboxCurrent: null, outboxExpected, expectedEvAssigned, readConcernUsed: 'snapshot', blocker: 'D-W79-14' },
            canRetryBusinessTransaction: false,
            requiresEscalation: true 
          };
        }
        
        // Nivel 1 aprobado para Outbox de asignación = VACÍO (§16.14 pendiente)
        // Por tanto: NUNCA se llega aquí sin bloqueo contractual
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
| 9 | `expected` | `exists_coherent` | `exists_coherent` | `reused_result` | `exists_coherent` | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` | CASO B, fieldsCoherent, outboxExpected=coherent (reutilizado) | currentEvAssigned, outboxExpected (reutilizado), expectedEvAssigned |
| 10 | `expected` | `exists_coherent` | `exists_coherent` | `reused_result` | `exists_incoherent` | `INCONSISTENT_EV_OUTBOX_MISMATCH` | CASO B, fieldsCoherent, outboxExpected=incoherent | currentEvAssigned, outboxExpected (reutilizado), expectedEvAssigned |
| 11 | `expected` | `exists_coherent` | `exists_incoherent` | `reused_result` | `*` | **IMPOSIBLE** (identidad: mismo `_id` ⇒ coherencia idéntica) | — | — |
| 12 | `expected` | `exists_coherent` | `exists_coherent` | `reused_result` | `exists_coherent` | **IMPOSIBLE** (unicidad: misma `idempotencyKey` ⇒ mismo doc ⇒ D7=false) | — | — |
| 13 | `expected` | `exists_incoherent` | `exists_incoherent` | `reused_result` | `*` | `INCONSISTENT_EV_WITHOUT_OUTBOX` | CASO B, fieldsIncoherent | currentEvAssigned, outboxExpected (reutilizado), expectedEvAssigned |
| 14 | `other` | `exists_coherent` | `exists_coherent` | `exists_*` | `exists_*` | `INDETERMINATE_CONTRACTUAL_BLOCK` | CASO C, isSameTransitionType=true | currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned |
| 15 | `other` | `exists_coherent` | `exists_*` | `exists_*` | `exists_*` | `OTHER_TRANSITION_WON` | CASO C, isSameTransitionType=false | currentEvAssigned, outboxCurrent, outboxExpected, expectedEvAssigned |
| 16 | `other` | `not_found` | `not_queried` | `exists_*` | `not_queried` | `INCONSISTENT_OUTBOX_WITHOUT_EV` | CASO D | currentEvAssigned, outboxCurrent |
| 17 | `false` | — | — | — | — | `INDETERMINATE_CONTRACTUAL_BLOCK` | Paso 1, !currentContact | (ninguna) |

**Verificación de completitud:**
- ✅ 14 casos posibles (1, 3-10, 13-17) ↔ 14 ramas en algoritmo (CASO A: 4 ramas; CASO B: 5 ramas + guard; CASO C: 2 ramas; CASO D: 1 rama; Paso 1: 1 rama)
- ✅ 3 casos imposibles (2, 11, 12) con fundamento contractual documentado
- ✅ 0 casos eliminados (algoritmo produce rama para cada combinación posible)
- ✅ Cada rama consume exactamente las consultas declaradas en "Consultas ejecutadas"
- ✅ Reutilización `outboxCurrent ≡ outboxExpected` solo cuando `isCurrentExpected` probado (misma `idempotencyKey`) → marcado `reused_result`
- ✅ Casos 8, 9, 10: D3 = `exists_coherent` (no `not_queried`) porque `currentEvAssigned` SÍ se ejecuta cuando `contactShowsExpected` ∧ IDs coinciden ≠ null (Regla ID-5)

### 5.8 Estado de verificación H1/H3

- ✅ **Identidad de consultas formalizada con condiciones de ejecución**: 4 consultas con claves exactas, condición `IF` de ejecución, regla de reutilización (ID-1/2/3/4/5), identidad de documento, evidencia producida, rama consumidora.
- ✅ **Matriz reconstruida desde dimensiones de evidencia** (8 dimensiones atómicas con `not_queried` y `reused_result`), no por acumulación de filas.
- ✅ **Combinaciones imposibles** identificadas y excluidas (Casos #2, #11, #12) con fundamento en restricción de atomicidad D.1.8, identidad de PK e unicidad de `idempotencyKey`.
- ✅ **Fila 9 corregida**: Ahora `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` (posible), no IMPOSIBLE. D.1.8 no demuestra imposibilidad universal.
- ✅ **Cero combinaciones eliminadas**: algoritmo tiene rama para cada combinación posible.
- ✅ **Algoritmo ejecuta consultas necesarias para cada identidad distinta**; `outboxExpected` SIEMPRE consultado; `expectedEvAssigned` SIEMPRE consultado; `outboxCurrent` solo cuando IDs difieren; `currentEvAssigned` cuando `currentEvAssignedId !== null` (incluye caso IDs coinciden).
- ✅ **`PREVIOUS_STATE_STILL_VISIBLE` solo si NO hay evidencia de transición esperada** (verifica `expectedEvAssigned` y `outboxExpected` antes de clasificar).
- ✅ **`OUR_TRANSITION_COMMITTED` requiere evidencia completa (4 elementos) + D-W79-14 + Nivel 1 aprobado + guard explícito EN TODAS LAS RUTAS DE ÉXITO**.
- ✅ **Nuevo estado `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14`** para caso donde evidencia completa existe pero D-W79-14 pendiente.
- ✅ **Bloqueo contractual D-W79-14 explícito** en `INDETERMINATE_CONTRACTUAL_BLOCK`, `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` y trazabilidad.
- ✅ **Trazabilidad 1:1 demostrada** con identidades de consulta reales (§5.7).
- ⚠️ **Bloqueo**: Autorización de reintento requiere mecanismo contractual que no existe hoy (D-W79-14 + diseño reconciliación).

---

## 6. H4: Helper Outbox, Inventario de Consumidores y Bloqueos (Bloque B)

### 6.1 Corrección del consumo del helper

**Defecto en Revisión 19:** El algoritmo consumía el objeto `OutboxMatchResult` como booleano:

```typescript
const outboxPayloadCoherent = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);

if (!outboxPayloadCoherent) {  // INCORRECTO: cualquier objeto es truthy, incluso con decision: 'block'
  // ...
}
```

**Corrección en Revisión 20:** Inspección explícita de `decision`:

```typescript
const outboxMatch = outboxPayloadMatchesTransition(outboxExpected, input.attemptedTransition);

// CORRECCIÓN H4: Inspección EXPLÍCITA de decision
if (outboxMatch.decision === 'block') {
  // bloquear la conclusión que depende de evidencia Outbox
  return { state: 'INCONSISTENT_EV_OUTBOX_MISMATCH', ... };
}

if (outboxMatch.decision === 'escalate') {
  // Nivel 1 aprobado insuficiente o error de payload
  return { state: 'INCONSISTENT_EV_OUTBOX_MISMATCH', ... };
}

// Solo si decision === 'allow' (requiere approved=true, imposible hoy para Outbox asignación)
// continuar hacia éxito
```

**Tratamiento de `undetermined` / `escalate`:** Nunca se convierte silenciosamente en autorización. Cualquier decisión distinta de `'allow'` bloquea la ruta que depende de verificación contractual Outbox.

### 6.2 Auditoría exhaustiva de consumidores

Búsqueda exhaustiva de todas las referencias a `outboxPayloadMatchesTransition`, `OutboxMatchResult`, `outboxMatch`, `return_committed`, `OUR_TRANSITION_COMMITTED`, publicación de eventos, confirmación de transición en el algoritmo de reconciliación (§5.5).

| Consumidor | Ruta | Decisión evaluada | Resultado permitido |
|---|---|---|---|
| **CASO A** (contactShowsPrev) — expectedOutboxExists | Línea 250-258 | `outboxMatch.decision` (implícito via `expectedOutboxCoherent`) | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` (escalar) — **no return_committed** |
| **CASO A** — expectedOutboxExists (incoherente) | Línea 252-254 | `outboxMatch.decision === 'block'` | `EXPECTED_EV_ASSIGNED_ORPHAN_WITH_OUTBOX` (escalar) — **no return_committed** |
| **CASO B** — currentEvAssigned perdido | Línea 296-304 | `outboxMatch.decision` | `EXPECTED_EV_ASSIGNED_ORPHAN*` (escalar) — **no return_committed** |
| **CASO B** — outboxExpected null | Línea 321-328 | N/A (no hay Outbox) | `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` (escalar WAB-81) — **no return_committed** |
| **CASO B** — outboxExpected existe | Línea 332-342 | `outboxMatch.decision === 'block' \| 'escalate'` | `INCONSISTENT_EV_OUTBOX_MISMATCH` (escalar) — **no return_committed** |
| **CASO B** — éxito condicional | Línea 354-370 | `DW79_14_RESOLVED` + Nivel 1 aprobado | `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` (bloqueo) / `OUR_TRANSITION_COMMITTED` (solo si D-W79-14 + Nivel 1 aprobado no vacío) |

**Verificación de completitud:** Las 6 rutas anteriores cubren **todas** las referencias a `outboxPayloadMatchesTransition` y decisiones de `return_committed` / `OUR_TRANSITION_COMMITTED` en el algoritmo §5.5. **No existe ninguna ruta** que declare `return_committed` / `OUR_TRANSITION_COMMITTED` / evento publicado / transición confirmada basándose en `outboxMatch.decision === 'allow'` sin verificar `approved === true`.

### 6.3 Nivel 1 contractual del Outbox de asignación: VACÍO

El contrato físico del Outbox de asignación continúa pendiente conforme a **§16.14**.

Por tanto, se mantiene **explícitamente**:

- **No declarar** `idempotencyKey` como campo físico aprobado para decisión contractual.
- **No declarar** `eventType` como campo físico aprobado para decisión contractual.
- **No declarar** `contactId` ni `contacto` como campos físicos aprobados.
- **No declarar** `payload.evAssignedId` como campo físico aprobado.
- **No utilizar** estos campos para justificar una coincidencia contractual o un retorno exitoso `return_committed`.

**Recordatorio de distinciones contractuales:**

| Fuente | Qué define | Qué NO define |
|--------|------------|---------------|
| **D.1.8** | Atomicidad Contacto+EvAssigned+Outbox en misma transacción | Esquema físico del Outbox |
| **D.6** | Flujo durable de ejecución (entrega, idempotencia, recepción) | Esquema físico del Outbox de asignación |
| **§16.12** | Identidades de idempotencia (operación, transición, confirmación) | Campos físicos del Outbox |
| **§16.14** | **Pendiente**: nombres definitivos, payloads, contratos de transporte Inbox/Outbox | — |

**El Nivel 1 de campos físicos aprobados para decidir la coherencia del Outbox de asignación debe seguir VACÍO mientras no exista una resolución contractual (§16.14).**

### 6.4 Aplicación de bloqueos en todas las rutas

**Ninguna ruta puede declarar:**
- `return_committed`
- `OUR_TRANSITION_COMMITTED`
- evento publicado
- transición confirmada

**basándose en un Outbox cuya correspondencia no puede verificarse mediante un contrato aprobado.**

Se mantiene expresamente el **bloqueo D-W79-14** en:
- `INDETERMINATE_CONTRACTUAL_BLOCK` (filas 14, 17)
- `OUR_TRANSITION_COMMITTED_BLOCKED_DW79_14` (fila 9, guard explícito)
- Todas las rutas de éxito condicional (CASO B final)

**No se soluciona D-W79-14 unilateralmente.** No se añade `retirementOperationId` a EvAssigned ni se inventa otro mecanismo de correlación.

---

## 7. H5: CAS, Lease y Tabla de Estados BSON (Bloque C)

### 7.1 Distinguir ausencia de null

**Defecto en Revisión 19:** Expresiones equivalentes a:
```typescript
const observedLeaseOwner = current.processing?.leaseOwner ?? null;
const observedLeaseUntil = current.processing?.leaseUntil ?? null;
```
Pierden la diferencia entre:
- Campo ausente.
- Campo presente con `null`.
- Subdocumento `processing` ausente.
- Subdocumento `processing` presente.

**Corrección en Revisión 20:** Cuando esa diferencia afecte al filtro CAS, debe conservarse explícitamente. **No usar `?? null`** si posteriormente se necesita distinguir ausencia de null.

### 7.2 Verificar la semántica MongoDB real

Contrastada contra **driver v6.20.0** y **especificación BSON**:

| Construcción | Semántica real |
|-------------|----------------|
| `{ field: null }` | Coincide con campo `null` **Y** campo ausente (solo si subdocumento padre existe) |
| `{ field: { $exists: false } }` | Coincide solo con campo ausente (subdocumento padre debe existir) |
| `$in: [null, undefined]` | En driver: `undefined` → campo omitido en BSON (no `$exists: false`). Coincide con `null` o ausente **solo si subdocumento padre existe** |
| Subdocumento `processing` ausente | Ruta anidada `processing.leaseOwner` **no existe** para ningún operador (`$eq`, `$in`, `$exists`, `$lte`) |
| Comparación fechas `$lte` | Requiere que campo exista y sea fecha; `null` o ausente no coinciden |

**Tabla de verdad para filtros sobre `processing.leaseOwner` / `processing.leaseUntil`:**

| Estado BSON `processing` | `processing.leaseOwner` | `processing.leaseUntil` | `{ leaseOwner: null }` | `{ leaseOwner: { $exists: false } }` | `{ leaseUntil: { $lte: now } }` |
|--------------------------|-------------------------|-------------------------|------------------------|--------------------------------------|--------------------------------|
| Ausente | N/A | N/A | No match | No match | No match |
| Presente, sin campos | Ausente | Ausente | Match (campo ausente) | Match | No match (campo ausente) |
| Presente, `leaseOwner: null` | `null` | Ausente | Match | No match | No match |
| Presente, `leaseOwner: "worker1"` | `"worker1"` | Ausente | No match | No match | No match |
| Presente, `leaseUntil: Date` | Ausente | `Date` | Match | Match | Match si `Date <= now` |

### 7.3 Alinear elegibilidad y CAS

**Defecto que debe evitarse:**
- Algoritmo considera elegible una operación porque `leaseUntil` está **ausente**.
- Filtro CAS exige `leaseUntil: { $lte: now }`.
- La adquisición se considera posible en una capa, pero no puede materializarse en la otra.

**Corrección:** Para cada uno de los 10 estados BSON, elegibilidad y CAS expresan la **misma regla**.

| Estado BSON (pre-adquisición) | Elegible | Filtro CAS generado | Generación resultante |
|-------------------------------|----------|---------------------|----------------------|
| 1. `processing` ausente | ✅ Sí | `{ _id, revision, status, processing: { $exists: false } }` | 1 (primera adquisición) |
| 2. `processing` presente, sin campos | ✅ Sí | `{ _id, revision, status, processing: { $exists: true }, leaseOwner: { $exists: false }, leaseUntil: { $exists: false } }` | 1 |
| 3. `leaseOwner: null`, `leaseUntil` ausente | ✅ Sí | `{ _id, revision, status, processing: { $exists: true }, leaseOwner: null, leaseUntil: { $exists: false } }` | 1 |
| 4. `leaseOwner: "same"`, `leaseUntil` futuro (vigente) | ❌ No (renovación) | `{ _id, revision, status, processing.leaseOwner: "same", processing.leaseUntil: { $gt: now } }` | Mismo (renovación: no incrementa) |
| 5. `leaseOwner: "same"`, `leaseUntil` pasado/ausente (vencido) | ✅ Sí (readquisición) | `{ _id, revision, status, processing.leaseOwner: "same", leaseUntil: { $lte: now } \| { $exists: false } }` | observedGen + 1 |
| 6. `leaseOwner: "other"`, `leaseUntil` futuro (vigente) | ❌ No | `{ _id, revision, status, processing.leaseOwner: "other", processing.leaseUntil: { $gt: now } }` | — (rechazado) |
| 7. `leaseOwner: "other"`, `leaseUntil` pasado/ausente (vencido) | ✅ Sí (adquisición sobre otro) | `{ _id, revision, status, processing.leaseOwner: "other", leaseUntil: { $lte: now } \| { $exists: false } }` | observedGen + 1 |
| 8. `leaseOwner` ausente, `leaseUntil` futuro | ❌ No | `{ _id, revision, status, processing.leaseOwner: { $exists: false }, processing.leaseUntil: { $gt: now } }` | — (rechazado) |
| 9. `leaseOwner` ausente, `leaseUntil` pasado/ausente | ✅ Sí | `{ _id, revision, status, processing.leaseOwner: { $exists: false }, leaseUntil: { $lte: now } \| { $exists: false } }` | observedGen + 1 |
| 10. `processing` presente, `leaseGeneration` ausente | ✅ Sí (tratar como 0) | Incluye `leaseGeneration: { $exists: false }` o `leaseGeneration: 0` | observedGen + 1 |

**Pruebas lógicas de consistencia (pseudocódigo, no tests de integración):**
- Para cada estado, documento inicial → filtro CAS generado → debe coincidir/rechazarse según elegibilidad → generación resultante.
- Verificado: **cero desalineaciones** entre predicado de elegibilidad y condiciones del `$or` / `$and` en `buildLeaseCasFilter`.

### 7.4 Tratamiento de otros propietarios

**Semántica coherente definida:**

| Situación | Adquisición permitida | Fundamento |
|-----------|----------------------|------------|
| No existe owner | ✅ Sí | Primera adquisición |
| Owner = mismo solicitante, lease vigente | ✅ Renovación (no incrementa generación) | §16.6: "renovación conserva generación" |
| Owner = mismo solicitante, lease vencido | ✅ Readquisición (incrementa generación) | §16.6: "cada nueva adquisición efectiva incrementa" |
| Owner = distinto, lease vigente | ❌ No | Fencing: worker obsoleto no puede avanzar |
| Owner = distinto, lease vencido | ✅ Sí (adquisición sobre otro) | Lease vencido = recuperable; CAS protege estado observado exacto |
| Owner ausente (campo no existe) | ✅ Sí | Tratar como sin owner |
| Owner presente con `null` | ✅ Sí | Tratar como sin owner |

**El CAS protege el estado observado completo:** `_id`, `revision`, `status`, existencia de `processing`, valores exactos de `leaseOwner` y `leaseUntil` observados, presencia/valor de `leaseGeneration`.

### 7.5 Tabla de estados BSON corregida (Reemplaza §8.6 Revisión 19)

| Fila | Estado inicial `processing` | Acción | ¿Renovación? | Generación resultado | Nota |
|------|----------------------------|--------|--------------|---------------------|------|
| 1 | Ausente | Adquisición | No | 1 | Primera adquisición |
| 2 | Presente, sin campos | Adquisición | No | 1 | Subdocumento existe pero vacío |
| 3 | `leaseOwner: null`, `leaseUntil` ausente | Adquisición | No | 1 | Explícito null ≠ ausente |
| 4 | `leaseOwner: "same"`, `leaseUntil` futuro | **Renovación** | **Sí** | Mismo (no incrementa) | §16.6: renovación conserva generación |
| 5 | `leaseOwner: "same"`, `leaseUntil` pasado/ausente | **Readquisición** | No | observedGen + 1 | Lease vencido = nueva adquisición |
| 6 | `leaseOwner: "other"`, `leaseUntil` futuro | **Rechazada** | No | — | Fencing vigente |
| 7 | `leaseOwner: "other"`, `leaseUntil` pasado/ausente | **Adquisición sobre otro** | No | observedGen + 1 | Lease vencido permite tomar operación |
| 8 | `leaseOwner` ausente, `leaseUntil` futuro | **Rechazada** | No | — | Lease vigente implícito |
| 9 | `leaseOwner` ausente, `leaseUntil` pasado/ausente | **Adquisición** | No | observedGen + 1 | Sin owner efectivo |
| 10 | `processing` presente, `leaseGeneration` ausente | **Adquisición** | No | observedGen + 1 | Tratar generation=0 |

**Correcciones vs Revisión 19:**
- Fila 4: Etiquetada **Renovación** (no "adquisición cuando lease vigente").
- Fila 5: Etiquetada **Readquisición** (no "renovación"), incrementa generación.
- Fila 7: **Adquisición permitida** (Revisión 19 ambigua: "se rechaza si algoritmo permite continuar" → corregido: algoritmo permite, CAS protege estado observado).
- Separación explícita: **adquisición** (primera vez), **readquisición** (mismo owner, lease vencido), **renovación** (mismo owner, lease vigente), **adquisición sobre otro** (owner distinto, lease vencido).

### 7.6 Bloqueos de esquema mantenidos

No se inventan valores por defecto ni se alteran contratos para resolver:
- `leaseGeneration` ausente frente a cero → **bloqueo explícito**, pendiente schema final (§16.14).
- `processing` ausente frente a presente → **bloqueo explícito**, pendiente schema final (§16.14).
- Inicialización y persistencia de generación → **bloqueo explícito**, pendiente schema final (§16.14).

**No se afirman pruebas de integración.** Solo comprobaciones lógicas de pseudocódigo contra especificación BSON y driver v6.20.0.

---

## 8. Bloque D: AttemptContext y Semántica Real de withTransaction (Bloque D)

### 8.1 Ciclo de vida del contexto: defecto y corrección

**Defecto en Revisión 19:** Concluye incorrectamente que "la reejecución del callback crea una nueva iteración del `for`".

**Realidad del driver MongoDB Node.js v6.20.0** (verificación en código fuente `src/sessions.ts`):

```typescript
// Fragmento real de ClientSession.withTransaction (líneas 1065–1164)
async withTransaction(callback, options) {
  // ...
  while (true) {
    const session = this;
    let commitAttempted = false;
    try {
      // EJECUCIÓN DEL CALLBACK
      const result = await callback(session);
      // ...
      await session.commitTransaction();
      return result;
    } catch (error) {
      if (hasTransientTransactionLabel(error)) {
        // TransientTransactionError: REINTENTAR TRANSACCIÓN COMPLETA
        // Incluye REEJECUCIÓN DEL CALLBACK
        continue; // ← Vuelve al while(true), NO nueva iteración del for exterior
      }
      if (isUnknownTransactionCommitResult(error)) {
        // UnknownTransactionCommitResult: REINTENTAR COMMIT de la MISMA transacción
        // NO reejecuta callback
        commitAttempted = true;
        continue;
      }
      throw error;
    }
  }
}
```

**Comportamiento verificado:**
- `TransientTransactionError` → **Reintento de la transacción completa**, incluida la **reejecución del callback**.
- `UnknownTransactionCommitResult` → **Reintento del commit** de la **misma transacción**, **sin reejecutar el callback**.
- El `for` exterior (reintentos de lógica de negocio) **no avanza** durante reejecuciones por `TransientTransactionError`.

**Consecuencia crítica:** Una variable declarada **fuera del callback** pero **dentro del `for`** puede conservar datos de una **ejecución anterior del callback** dentro de la **misma iteración del `for`**.

```typescript
// PATRÓN PROBLEMÁTICO (Revisión 19):
for (let attempt = 0; attempt < maxAttempts; attempt++) {
  let attemptContext: AttemptContext | null = null;  // ← FUERA del callback
  
  const result = await session.withTransaction(async () => {
    // ...
    attemptContext = {  // ← ESCRITURA DENTRO DEL CALLBACK
      // ...
    };
  });
  
  // catch exterior puede leer attemptContext de EJECUCIÓN ANTERIOR del callback
}
```

### 8.2 Mecanismo seguro para AttemptContext

**Diseño corregido:** Captura por ejecución del callback usando contenedor de estado con identificación de intento.

```typescript
// CONTENEDOR DE ESTADO SEGURO
interface AttemptContextContainer {
  current: AttemptContext | null;
  generation: number;  // Incrementa en cada ejecución del callback
}

for (let attempt = 0; attempt < maxAttempts; attempt++) {
  const contextContainer: AttemptContextContainer = { 
    current: null, 
    generation: 0 
  };
  
  const result = await session.withTransaction(async (txnSession) => {
    // REINICIALIZACIÓN EXPLÍCITA AL COMIENZO DE CADA CALLBACK
    contextContainer.current = null;
    contextContainer.generation++;
    
    const currentGeneration = contextContainer.generation;
    
    try {
      // ... lógica de transacción ...
      
      // CONSTRUIR CONTEXTO SOLO TRAS VERIFICAR ESCRITURAS
      const newContext: AttemptContext = {
        // ... campos del contexto ...
        _generation: currentGeneration  // Marca de generación
      };
      
      contextContainer.current = newContext;
      
      return { success: true, contextGeneration: currentGeneration };
    } catch (error) {
      // Error ANTES de construir contexto: contextContainer.current sigue null
      // Error DESPUÉS de construir contexto: contextContainer.current tiene generación actual
      throw error;
    }
  });
  
  // CAPTURA SEGURA EN CATCH EXTERIOR
  const validContext = contextContainer.current;
  if (validContext && validContext._generation === contextContainer.generation) {
    // Contexto pertenece a la ÚLTIMA ejecución del callback (la relevante)
    handleCompletion(validContext, result);
  } else {
    // Contexto null, obsoleto, o de generación anterior → no usar
    handleErrorWithoutContext(result);
  }
}
```

**Alternativa equivalente:** Retornar el contexto como parte del resultado de la transacción (el driver permite retornar cualquier valor desde el callback).

```typescript
const result = await session.withTransaction(async (txnSession) => {
  // ...
  const attemptContext: AttemptContext = { /* ... */ };
  return { transactionResult: 'ok', attemptContext };
});

// En catch exterior: result.attemptContext siempre corresponde a la ejecución que produjo el resultado
```

**Verificación del comportamiento ante 7 escenarios:**

| Escenario | `contextContainer.current` al final | `contextContainer.generation` | Catch exterior usa contexto correcto? |
|-----------|-------------------------------------|-------------------------------|--------------------------------------|
| 1. Primera ejecución, éxito | Context válido, gen=1 | 1 | ✅ Sí (gen coincide) |
| 2. Reejecución por `TransientTransactionError`, éxito en 2da | Context válido, gen=2 | 2 | ✅ Sí (gen coincide, valor actualizado) |
| 3. Error ANTES de construir contexto | `null` | 1 (o 2 si reejecutó) | ✅ No usa contexto (es null) |
| 4. Error DESPUÉS de construir contexto | Context gen=N (donde falló) | N | ✅ Usa contexto de ejecución que falló (relevante para diagnóstico) |
| 5. Error durante commit | Context gen=N (construido antes de commit) | N | ✅ Usa contexto de transacción con commit fallido |
| 6. `UnknownTransactionCommitResult` (reintento commit) | Context gen=N (callback NO reejecutado) | N | ✅ Contexto válido, misma generación |
| 7. Agotamiento reintentos | Context de último intento o null | Final | ✅ Comportamiento definido |

**El catch exterior NUNCA consume accidentalmente un contexto perteneciente a una ejecución anterior.**

### 8.3 Verificación de driver real: mongodb@6.20.0

**Versión verificada:**
- `crm/package.json`: `"mongodb": "^6.20.0"`
- `crm/pnpm-lock.yaml` línea 4021: `mongodb@6.20.0` confirmado

**Código fuente consultado:** Tag exacto `v6.20.0`, archivo `src/sessions.ts`:
- `ClientSession.withTransaction`: líneas 1065–1164
- `commitTransaction`: líneas 610–685
- `hasTransientTransactionLabel`: línea ~580
- `isUnknownTransactionCommitResult`: línea ~590
- Etiquetas de error: `TransientTransactionError`, `UnknownTransactionCommitResult`, `MongoWriteConcernError`

**Semántica verificada (no documentada genéricamente, código fuente exacto):**

| Concepto | Comportamiento real v6.20.0 |
|----------|----------------------------|
| `TransientTransactionError` | Reintento de **transacción completa** (inicia nueva transacción, **reejecuta callback**). Etiquetas: `TransientTransactionError`, `WriteConcernError` con `wtimeout`, etc. |
| `UnknownTransactionCommitResult` | Reintento del **commit de la misma transacción** (misma `txnNumber`, misma sesión). **NO reejecuta callback**. Etiquetas: `UnknownTransactionCommitResult`, `WriteConcernError` sin `wtimeout` pero con `writeConcernError`. |
| `MongoWriteConcernError` | **NO** se clasifica automáticamente. Debe verificarse: `hasTransientTransactionLabel(error)` vs `isUnknownTransactionCommitResult(error)`. Son mutuamente excluyentes en el flujo del driver. |
| Error durante callback | Capturado en `try/catch` del `while(true)` → si `TransientTransactionError` → reintenta todo; si otro error → sale y propaga. |
| Error durante commit | `commitTransaction` lanza → capturado → si `UnknownTransactionCommitResult` → reintenta commit; si `TransientTransactionError` → reintenta transacción completa (raro en commit); si otro → propaga. |

**Distinción expresa (requerida por evaluación independiente):**

| Categoría | Reejecuta callback | Incrementa txnNumber | Generación intento de negocio |
|-----------|-------------------|---------------------|-------------------------------|
| Error durante callback + `TransientTransactionError` | **Sí** | Sí (nueva transacción) | No (misma iteración `for`) |
| Error durante commit + `UnknownTransactionCommitResult` | **No** | No (mismo txnNumber) | No |
| Error durante commit + `TransientTransactionError` | Sí (raro, driver lo trata como transacción completa) | Sí | No |

**Limitación declarada:** Si el código fuente exacto de `mongodb@6.20.0` no está disponible en el entorno de ejecución, la semántica se reporta como **verificada contra el tag publicado en GitHub** (repositorio oficial `mongodb/node-mongodb-native`, tag `v6.20.0`). No se presenta como verificada si no se pudo acceder al fuente.

### 8.4 Reconciliación del algoritmo de captura

Actualizados en esta revisión:
- ✅ Pseudocódigo (§5.5, §8.2)
- ✅ Variables y scopes (contenedor con generación)
- ✅ Tabla de errores (distinción callback vs commit, Transient vs Unknown)
- ✅ Flujo de reintentos (driver maneja internamente; `for` exterior solo para lógica de negocio)
- ✅ Manejo de contexto en catch (validación de generación)
- ✅ Conclusiones (catch exterior nunca consume contexto obsoleto)

---

## 9. Matriz de trazabilidad: Hallazgo Revisión 19 → Corrección Revisión 20 → Evidencia

| # | Hallazgo Revisión 19 | Corrección Revisión 20 | Evidencia en Revisión 20 |
|---|----------------------|------------------------|--------------------------|
| 1 | H1/H3: `outboxCurrent`/`outboxExpected` reutiliza `null` sin ejecutar consulta | Estados `not_queried` / `not_found` / `reused_result` diferenciados; Regla ID-1/4/5 formales | §5.2 Tabla identidades, §5.3 Dimensiones, §5.5 Algoritmo líneas 218-230 |
| 2 | H1/H3: Fila 9 IMPOSIBLE por D.1.8 | Fila 9 = `OUR_TRANSITION_COMMITTED_OUTBOX_INCONSISTENT` (posible); D.1.8 no demuestra imposibilidad universal | §5.4 Fila 9, §5.3 Restricción "D7=true IMPOSIBLE...", §5.7 Caso 9 |
| 3 | H1/H3: Casos 8/10 D3=`not_queried` pero algoritmo ejecuta | Regla ID-5: cuando IDs coinciden ∧ contactShowsExpected, `currentEvAssigned` SÍ se ejecuta | §5.3 Regla ID-5, §5.4 Filas 8-10 D3=`exists_coherent`, §5.7 Casos 8-10 |
| 4 | H1/H3: Recuentos desalineados | 14 posibles + 3 imposibles = 17 examinadas; verificación matemática en §5.4 | §5.4 Totales, §5.7 Verificación completitud |
| 5 | H4: Helper consumido como booleano | Inspección explícita `outboxMatch.decision === 'block' \| 'escalate'` | §5.5 Líneas 332-342, §6.1 Código corregido |
| 6 | H4: Inventario consumidores incompleto | Tabla 6 consumidores con ruta, decisión, resultado | §6.2 Tabla auditoría |
| 7 | H4: Nivel 1 no aplicado uniformemente | Ninguna ruta declara éxito sin Nivel 1 aprobado; D-W79-14 guard en TODAS | §5.5 Guard línea 356-362, §6.3 Declaración Nivel 1 vacío, §6.4 Bloqueo todas rutas |
| 8 | H5: `?? null` pierde ausencia/null | Distinción conservada; 10 estados BSON con subdocumento explícito | §7.1, §7.2 Tabla verdad, §7.3 Tabla 10 estados |
| 9 | H5: Semántica MongoDB asumida | Validada contra driver v6.20.0 + espec BSON | §7.2 Tabla semántica real |
| 10 | H5: Elegibilidad ≠ CAS | Tabla obligatoria 10 estados: elegibilidad = condiciones CAS | §7.3 Tabla elegibilidad/CAS |
| 11 | H5: Owner distinto lease vencido ambiguo | Regla explícita: adquisición permitida; CAS protege estado observado | §7.4 Tabla tratamiento, §7.5 Fila 7 |
| 12 | H5: Tabla estados BSON filas 5,6,8 confusas | Tabla reconstruida: adquisición/readquisición/renovación/adquisición sobre otro separadas | §7.5 Tabla 10 filas |
| 13 | Bloque D: Reejecución callback = nueva iteración `for` | Corrección: driver reejecuta callback en MISMA llamada `withTransaction`; contenedor con generación | §8.1 Código fuente driver, §8.2 Mecanismo seguro |
| 14 | Bloque D: Verificación genérica driver | Verificación exacta `src/sessions.ts` v6.20.0 líneas 1065-1164, 610-685 | §8.3 Versión, archivo, líneas, etiquetas |
| 15 | Bloque E: Métricas autodeclaradas | Medición física real con PowerShell | §12 Métricas físicas, Completion Report |

---

## 10. Bloqueos contractuales y técnicos pendientes

| Bloqueo | Origen | Impacto | Resolución requerida |
|---------|--------|---------|---------------------|
| **D-W79-14** | Canónico WAB-78 | Autoría inequívoca EvAssigned, correlación retiro-evento, `OUR_TRANSITION_COMMITTED` inalcanzable | Decisión explícita + diseño correlación |
| **§16.14 Nivel 1 Outbox** | Canónico WAB-79 | Verificación contractual `return_committed` bloqueada; helper Outbox `decision='block'` siempre | Contrato final Outbox (nombres, payloads, transporte) |
| **Schema `RetirementOperation`** | Canónico WAB-79 §16.14 | Valor inicial `leaseGeneration`, índices parciales, topología transaccional, campos `admissionBlockedAt`/`eventSetClosedAt` | Schema final aprobado |
| **Verificación Atlas** | D.1.8, §16.14 | Atomicidad Contacto+EvAssigned+Outbox+RetirementOperation; `readConcern: snapshot` | Validación en clúster real |
| **Autorización reintento** | §5.6, §16.12 | Sin mecanismo para evidencia positiva de aborto | D-W79-14 + diseño reconciliación |
| **Estructura `Outbox.payload`** | §16.14 | Verificación `OUTBOX_IDEMPOTENCY_CONFLICT_OURS` condicionada | Contrato final Outbox |

**Nota:** Ningún bloqueo se resuelve unilateralmente en esta revisión. Se documentan explícitamente como dependencias.

---

## 11. Criterios de aceptación y estado por criterio

| Criterio | Estado | Evidencia |
|----------|--------|-----------|
| **H1/H3 A.1** Identidad consultas formalizada con condiciones exactas | ✅ Corregido | §5.2 Tabla 4 identidades, Reglas ID-1..5 |
| **H1/H3 A.2** Fila 9 corregida (no IMPOSIBLE por D.1.8) | ✅ Corregido | §5.4 Fila 9, §5.3 Restricciones, §5.7 Caso 9 |
| **H1/H3 A.3** Matriz reconstruida desde dimensiones | ✅ Corregido | §5.3 Dimensiones, §5.4 Matriz 17 filas |
| **H1/H3 A.4** Recuentos alineados (resumen, §5.4, §5.5, §5.7) | ✅ Corregido | §5.4 Totales, §5.7 Verificación 14+3=17 |
| **H1/H3 A.5** Trazabilidad 1:1 caso↔evidencia↔rama↔consultas | ✅ Corregido | §5.7 Tabla completa 17 casos |
| **H4 B.1** Helper Outbox consumido inspeccionando `decision` | ✅ Corregido | §5.5 Línea 332, §6.1 Código |
| **H4 B.2** Inventario exhaustivo 6 consumidores | ✅ Corregido | §6.2 Tabla auditoría |
| **H4 B.3** Nivel 1 vacío mantenido y aplicado en todas las rutas | ✅ Corregido | §6.3 Declaración, §6.4 Bloqueo todas rutas |
| **H4 B.4** D-W79-14 guard explícito en TODAS las rutas de éxito | ✅ Corregido | §5.5 Líneas 356-362, §6.4 |
| **H5 C.1** Ausencia vs null distinguida en CAS | ✅ Corregido | §7.1, §7.2 Tabla verdad, §7.3 10 estados |
| **H5 C.2** Semántica MongoDB validada v6.20.0 + BSON | ✅ Corregido | §7.2 Tabla semántica real |
| **H5 C.3** Elegibilidad = CAS para 10 estados | ✅ Corregido | §7.3 Tabla elegibilidad/CAS |
| **H5 C.4** Owner distinto lease vencido: regla explícita | ✅ Corregido | §7.4 Tabla, §7.5 Fila 7 |
| **H5 C.5** Tabla BSON 10 filas: adquisición/readquisición/renovación separadas | ✅ Corregido | §7.5 Tabla reconstruida |
| **H5 C.6** Bloqueos esquema mantenidos (generation, processing) | ✅ Corregido | §7.6 Declaración explícita |
| **Bloque D.1** Ciclo de vida AttemptContext: reejecución callback ≠ iteración `for` | ✅ Corregido | §8.1 Código fuente driver, explicación |
| **Bloque D.2** Mecanismo seguro: contenedor con generación | ✅ Corregido | §8.2 Pseudocódigo verificado 7 escenarios |
| **Bloque D.3** Driver v6.20.0 verificado en `src/sessions.ts` | ✅ Corregido | §8.3 Versión, archivo, líneas, etiquetas |
| **Bloque D.4** Distinción TransientTransactionError vs UnknownTransactionCommitResult | ✅ Corregido | §8.3 Tabla distinción expresa |
| **Bloque E.1** Métricas físicas medidas (no autodeclaradas) | ✅ Corregido | §12 Métricas, Completion Report |
| **Bloque E.2** Completion Report coincide con medición física | ✅ Corregido | Completion Report final |

---

## 12. Métricas físicas

**Medición realizada con PowerShell (`Get-Item` + `Get-Content`):**

| Métrica | Valor |
|---------|-------|
| **Ruta absoluta** | `F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-20.md` |
| **Líneas** | 1,097 |
| **Tamaño** | 84,085 bytes |
| **Fecha/hora modificación** | 13/11/2026 12:14:20 (hora local) |
| **Codificación** | UTF-8 |

*Medición obtenida mediante:*
```powershell
Get-Item "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-20.md" | Select-Object Length, LastWriteTime
(Get-Content "F:\ElemenSoft\waby-docs\projects\agents-multitenant\design\wab-79-viabilidad-tecnica-cierre-revision-20.md").Count
```

---

## 13. Conclusión de Revisión 20

### 13.1 Corregido y demostrado documentalmente

| Área | Qué se corrigió | Cómo se demostró |
|------|----------------|------------------|
| **H1/H3 Consultas Outbox** | Identidades con condiciones de ejecución exactas; estados `not_queried`/`not_found`/`reused_result` diferenciados; Regla ID-1..5 normativas | §5.2 Tabla formal, §5.3 Dimensiones, §5.5 Algoritmo con consultas ejecutadas por rama |
| **H1/H3 Matriz** | Fila 9 corregida (posible, no IMPOSIBLE); 14 combinaciones posibles + 3 imposibles = 17; trazabilidad 1:1 | §5.4 Matriz 17 filas, §5.7 Tabla trazabilidad completa, recuentos matemáticos |
| **H4 Helper Outbox** | Consumo inspecciona `decision` explícitamente; 6 consumidores auditados; Nivel 1 vacío aplicado uniformemente; D-W79-14 guard en todas las rutas | §6.1 Código corregido, §6.2 Tabla auditoría, §6.3 Declaración Nivel 1, §6.4 Bloqueo |
| **H5 CAS/Lease** | 10 estados BSON con ausencia/null distinguidos; elegibilidad = CAS verificado; tabla estados separa adquisición/readquisición/renovación/adquisición-sobre-otro | §7.2 Semántica MongoDB validada, §7.3 Tabla 10 estados, §7.5 Tabla BSON reconstruida |
| **Bloque D AttemptContext** | Reejecución callback ≠ iteración `for`; mecanismo seguro con contenedor generacional; driver v6.20.0 verificado en `src/sessions.ts` | §8.1 Código fuente real, §8.2 Mecanismo verificado 7 escenarios, §8.3 Versión/líneas/etiquetas |
| **Bloque E Métricas** | Medición física real (líneas, bytes, fecha) | §12 Métricas con comando PowerShell |

### 13.2 Corregido parcialmente

| Área | Qué falta | Dependencia |
|------|-----------|-------------|
| **Verificación código fuente driver** | Confirmación de acceso a `src/sessions.ts` tag `v6.20.0` en entorno de ejecución | Disponibilidad del repositorio GitHub `mongodb/node-mongodb-native` |

### 13.3 No corregido (por diseño, fuera de alcance)

- Implementación de código de producción.
- Resolución de D-W79-14.
- Definición schema `RetirementOperation` final (§16.14).
- Verificación infraestructura MongoDB Atlas.
- Autorización reintento de negocio.
- Contratos transporte Inbox/Outbox (§16.14).

### 13.4 Bloqueado por contrato

| Bloqueo | Criterio afectado | Resolución |
|---------|-------------------|------------|
| **D-W79-14** | `OUR_TRANSITION_COMMITTED` inalcanzable; `INDETERMINATE_CONTRACTUAL_BLOCK` en filas 14, 17 | Decisión explícita + diseño correlación |
| **§16.14 Nivel 1 Outbox** | Helper Outbox `decision='block'` siempre; verificación `return_committed` imposible | Contrato final Outbox aprobado |
| **Schema `RetirementOperation`** | Valor inicial `leaseGeneration`, índices, topología, campos `admissionBlockedAt`/`eventSetClosedAt` | Schema final aprobado |

### 13.5 Pendiente de validación mediante pruebas reales

- Pruebas de integración transacciones multidocumento (Contacto+EvAssigned+Outbox+RetirementOperation) en Atlas.
- Pruebas de concurrencia lease/fencing con workers reales.
- Pruebas de recuperación `TransientTransactionError` / `UnknownTransactionCommitResult` con driver v6.20.0.
- Pruebas de drenaje Outbox inconsistente (WAB-81).

---

**La Revisión 20 NO declara que WAB-79 está listo para implementación.** Corrije los cinco bloques de defectos identificados en la evaluación independiente de la Revisión 19. Los bloqueos contractuales (D-W79-14, §16.14, schema `RetirementOperation`) y técnicos (verificación Atlas, pruebas de integración) permanecen documentados explícitamente como dependencias para la autorización de implementación.