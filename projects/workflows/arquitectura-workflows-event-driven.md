# Workflows CRM — Arquitectura event-driven (propuesta)

> **Estado:** Propuesta arquitectónica para revisión. Las nueve decisiones de la sección 2 fueron aceptadas por el usuario como dirección arquitectónica. El resto del documento desarrolla recomendaciones técnicas que todavía no constituyen contratos aprobados ni autorización de implementación.
>
> **Alcance:** Motor propio de automatización del dominio CRM de Waby. No define un motor genérico de orquestación para todos los servicios de Waby ni reemplaza las autoridades existentes.
>
> **Nota de estado (28/12/2026):** el motor de Workflows ya está implementado en el repo `crm` (MVP `conversation.closed`, `conversation.assigned` como acción y `conversation.assign`; ver `crm/docs/plans/workflows-plan-implementacion.md` y `crm/docs/business/workflows.md`). Además se implementó el disparador `conversation.opened` con el filtro opcional `openedBy` (`contact` / `user` / `agent` / `business`), contrato en `crm/docs/plans/workflows-conversation-opened.md`. Los nombres de routing key de esta propuesta (prefijo `crm.`) son candidatos: el contrato físico en `crm` usa el tipo sin prefijo (`conversation.closed`, `conversation.opened`, `conversation.assigned`) sobre el exchange `crm.domain.events`. Los demás eventos de §5.3 siguen sin implementar.

## 1. Objetivo y modelo operativo

Construir un sistema de workflows persistentes que reaccione a eventos del negocio, evalúe condiciones, ejecute acciones autorizadas y pueda esperar, reanudarse, cancelarse y recuperarse de fallos.

El modelo operativo toma como referencia la experiencia de automatización conversacional de Respond.io: triggers de conversación/contacto, pasos secuenciales, condiciones, preguntas/esperas y acciones CRM. Se adopta el patrón operativo, no se pretende copiar su implementación interna.

La propiedad central del sistema es:

**Los dominios publican hechos de negocio; Workflows decide qué automatizaciones deben reaccionar y qué acciones solicitar como consecuencia.**

Workflows no debe convertirse en una segunda implementación de mensajería, asignaciones, lifecycle de AgentInstance ni ejecución IA.

### Objetivos

- Automatización visual y configurable por Workspace.
- Reacción a eventos de CRM y a resultados de integraciones.
- Runs durables, reanudables, versionados y observables.
- Aislamiento estricto por organización y Workspace.
- Acciones idempotentes o reconciliables.
- Integración con las autoridades actuales de CRM y AgentInstance.
- Procesamiento asíncrono que no bloquee el API inbound.

### Fuera de alcance inicial

- Motor general de procesos empresariales independiente del CRM.
- Sustitución de RabbitMQ, MongoDB o Redis existentes.
- Reemplazo del runtime de AgentInstance / ExecutionEngine.
- Gestión autónoma de asignaciones o de contactos fuera de CRM.
- Canvas visual antes de estabilizar el contrato del runtime.
- Garantía de ejecución exactly-once de efectos externos.
- Compensaciones distribuidas complejas en la primera versión.

## 2. Nueve decisiones aceptadas

Las recomendaciones originales contenían trece puntos operativos, agrupados aquí en nueve decisiones arquitectónicas para mantener la trazabilidad con el acuerdo del usuario. Estas decisiones establecen la dirección; no aprueban automáticamente cada contrato físico descrito después.

| # | Decisión | Dirección aceptada |
|---|---|---|
| 1 | Motor | Motor propio para el dominio CRM, en lugar de adoptar n8n/Temporal como motor del producto |
| 2 | Ubicación y ejecución | Módulo Workflows dentro de CRM, con procesos worker dedicados |
| 3 | Broker | RabbitMQ existente |
| 4 | Persistencia y coordinación | MongoDB como estado durable; Redis para coordinación, locks y caché |
| 5 | Publicación de eventos | Envelope común + Outbox |
| 6 | Semántica de ejecución | Runs persistentes, reanudables e idempotentes |
| 7 | Versionado | Snapshots de versiones publicados e inmutables |
| 8 | Multi-tenant y autoridad CRM | Aislamiento por orgId + workspaceId; CRM conserva la autoridad de asignaciones |
| 9 | Integración y editor | Workflows invoca AgentInstance Runtime; editor React + @xyflow/react se construye después del runtime |

Los detalles de envelope, schemas, índices, estados, leases, routing keys, acciones y políticas de recuperación permanecen como propuesta hasta su reconciliación con el código actual y su aprobación correspondiente.

## 3. Encaje en Waby y ownership

### 3.1 Ubicación y despliegue

Recomendación: bounded context `Workflows` dentro del backend CRM, con procesos worker separados del proceso GraphQL/API.

Despliegue lógico inicial:

- **CRM API:** CRUD, borradores, validación, publicación, control de workflows y consultas de runs.
- **Workflow Runtime Worker:** consume eventos, crea/avanza runs y ejecuta pasos.
- **Workflow Timer/Resume Worker:** detecta timers vencidos y señales de reanudación.
- **RabbitMQ:** transporte durable de eventos y comandos.
- **MongoDB CRM:** definiciones, versiones, runs, step executions, subscriptions/waits, inbox/outbox según la topología que se cierre.
- **Redis:** coordinación temporal, locks y caché; no autoridad durable.

Los workers son procesos dedicados y escalables, pero inicialmente pueden compartir repositorio, paquete de dominio y límites de despliegue con CRM. No se propone crear un microservicio Workflows separado en esta etapa.

### 3.2 Autoridades

| Responsabilidad | Autoridad |
|---|---|
| Contacto, conversación, mensaje y estado CRM | CRM |
| Asignación vigente / ContactAssignment / EvAssigned | CRM |
| AgentDefinition y AgentInstance | Autoridades Waby/CRM según sus contratos vigentes |
| Admisión y ejecución IA | AgentInstance Runtime / AI Service |
| Definición, versión y run del workflow | Dominio Workflows en CRM |
| Transporte de eventos | RabbitMQ |
| Coordinación efímera | Redis |

Workflows solicita operaciones mediante use-cases/servicios autorizados del dominio propietario. No escribe directamente colecciones ajenas para ejecutar acciones.

### 3.3 Frontera de integración: InvokeAgentInstance

La acción `InvokeAgentInstance` solicita una ejecución de `AgentInstance` mediante el contrato público disponible del runtime propietario. Workflows no implementa ni replica la lógica interna de ejecución IA; sólo prepara los parámetros de invocación permitidos y procesa el resultado contractual.

La acción puede esperar un resultado mediante correlación durable. El `WorkflowRun` y la ejecución de agente son entidades distintas, con lifecycle y autoridad propios. Workflows conserva la correlación y su estado de espera; el runtime de agente conserva la autoridad sobre su ejecución.

El takeover humano se representa mediante un evento CRM y se resuelve según una política del workflow: pausar, detener o continuar con acciones no conversacionales. Cancelar un `WorkflowRun` no cancela automáticamente una ejecución externa ya iniciada. Si el contrato del runtime expone una solicitud de interrupción, Workflows puede solicitarla y tratar su resultado de forma independiente; no asume ni implementa el mecanismo interno.

## 4. Arquitectura lógica

```text
CRM domain transaction
  ├─ writes business state
  └─ writes Outbox record
          │
          ▼
   Outbox Publisher
          │ publisher confirm
          ▼
      RabbitMQ
          │
          ▼
 Workflow Event Consumer
  ├─ validates envelope + tenant scope
  ├─ deduplicates event (Inbox)
  ├─ matches published triggers
  └─ creates/resumes WorkflowRun
          │
          ▼
   Workflow Runtime Worker
  ├─ loads pinned WorkflowVersion
  ├─ claims run/step lease
  ├─ evaluates node
  ├─ records StepExecution
  └─ emits authorized command/action
          │
          ├─ CRM use-case → Outbox → domain event
          ├─ AgentInstance Runtime → execution result event
          ├─ Integration executor → result event
          └─ durable wait/timer → resume event
```

RabbitMQ entrega eventos a consumidores; MongoDB conserva el estado recuperable. Los workers no mantienen una ejecución bloqueada en memoria esperando una respuesta o un timer.

## 5. Envelope de eventos

### 5.1 Principios

- Envelope común, versionado y validado.
- El productor es autoridad del hecho y de la identidad del evento.
- `orgId` y `workspaceId` se derivan de contexto/persistencia autorizados; no se confían desde un payload público.
- Payload mínimo necesario; evitar secretos y duplicar objetos CRM completos.
- `eventId` estable durante reintentos de publicación.
- Correlación y causalidad explícitas.
- Compatibilidad de schema definida por versión.
- Los eventos pueden duplicarse y llegar fuera de orden.

### 5.2 Envelope conceptual

```typescript
interface WabyDomainEvent<TPayload> {
  eventId: string;
  eventType: string;       // nombre de negocio estable
  schemaVersion: number;
  occurredAt: string;      // ISO-8601 UTC
  producer: string;
  orgId: string;
  workspaceId: string;
  aggregateType: string;
  aggregateId: string;
  correlationId: string;
  causationId?: string;
  actor?: {
    type: 'contact' | 'user' | 'system' | 'workflow' | 'agent';
    id?: string;
  };
  payload: TPayload;
}
```

El envelope es propuesta conceptual; antes de implementación debe reconciliarse con los envelopes, Outbox e Inbox físicos ya existentes en CRM. No crear un segundo envelope incompatible si existe uno neutral que pueda reutilizarse.

### 5.3 Eventos iniciales candidatos

| Evento de negocio | Routing key sugerida | Productor/autoridad |
|---|---|---|
| Mensaje recibido y persistido | `crm.message.received` | CRM inbound |
| Conversación abierta | `crm.conversation.opened` | CRM |
| Conversación cerrada | `crm.conversation.closed` | CRM |
| Contacto actualizado | `crm.contact.updated` | CRM |
| Asignación cambiada | `crm.assignment.changed` | CRM / EvAssigned |
| Takeover humano iniciado | `crm.human_takeover.started` | CRM |
| Ejecución de agente completada | `agent.execution.completed` | AgentInstance Runtime |
| Timer de workflow vencido | `workflow.timer.due` | Timer worker |

Los nombres de routing key son candidatos, no contratos aprobados. Los eventos de inbound sólo se publican después de persistir correctamente el mensaje. Los eventos de asignación deben conservar la causalidad EvAssigned definida por CRM.

## 6. Outbox, publicación e Inbox

### 6.1 Outbox

Para un cambio de estado CRM que debe producir un evento, el cambio de negocio y el registro Outbox deben persistirse en la misma transacción MongoDB local.

Un publisher dedicado:

1. Reclama un lote con lease/fencing conforme al patrón Outbox existente.
2. Publica un mensaje durable/persistente en RabbitMQ.
3. Espera publisher confirm.
4. Marca el Outbox como publicado sólo tras confirmación positiva.
5. Ante timeout, conexión perdida o confirmación negativa, conserva el evento reintentable.

No asumir que el Outbox actual soporta automáticamente todos estos requisitos. Antes de implementación se inspeccionarán su schema, lease, retries, índices, session propagation y publisher confirm. Reutilizar infraestructura neutral sólo después de verificar compatibilidad con el nuevo evento.

### 6.2 Inbox y deduplicación

Cada consumidor durable registra la identidad `eventId` procesada, con una clave de deduplicación scoped al consumidor cuando sea necesario.

La recepción y el registro de Inbox deben permitir recuperar un evento duplicado sin crear otro run ni repetir una transición. Si el mismo `eventId` llega con payload/identidad diferente, tratarlo como conflicto y no como retry normal.

La entrega es **at-least-once**. No se promete exactly-once de transporte ni de efectos externos.

### 6.3 Loop prevention

Un evento generado por una acción de workflow puede activar otro workflow. Esto es válido, pero se debe limitar la recursión accidental:

- Conservar `causationId`, `correlationId` y actor de workflow.
- Permitir filtros de trigger por origen/actor.
- Definir límites de hops/eventos causales y tiempo de ejecución.
- Detectar ciclos de publicación repetitiva y enviar a DLQ/estado de error controlado.
- No ignorar todos los eventos originados por workflows de forma global: algunos procesos deben encadenarse intencionalmente.

## 7. Modelo de dominio y persistencia

El siguiente es un modelo conceptual inicial; nombres, índices y ubicación física requieren reconciliación con schemas CRM reales antes de implementación.

### 7.1 Workflow

Identidad estable y lifecycle administrativo.

Campos conceptuales:

- `_id`
- `orgId`, `workspaceId`
- `name`, `description`
- `status: draft | published | stopped | archived` (propuesta)
- `activeVersionId`
- `createdBy`, `updatedBy`
- `createdAt`, `updatedAt`

### 7.2 WorkflowVersion

Snapshot inmutable publicado.

- `_id`, `workflowId`, `orgId`, `workspaceId`
- `version` monotónica por Workflow
- `graph`: nodes y edges
- `triggerDefinitions`
- `input/output schema` o variables declaradas
- `publishedAt`, `publishedBy`
- `contentHash` calculado sobre contenido canónico

No editar una versión publicada. Una publicación nueva crea otro snapshot.

### 7.3 WorkflowRun

Una instancia de proceso para un evento/entrada.

- `_id`, `orgId`, `workspaceId`
- `workflowId`, `workflowVersionId`, `version`
- `triggerEventId` o `manualInvocationId`
- `contactId?`, `conversationId?`
- `status`
- `currentNodeId` / cursor durable
- `contextRef` o contexto acotado
- `correlationId`, `causationId`
- `startedAt`, `updatedAt`, `completedAt?`
- `lease` de ejecución y fencing generation
- `cancelRequestedAt?`, `failureCode?`

Un run queda fijado a la versión con la que comenzó. Publicar una nueva versión no altera runs existentes.

### 7.4 WorkflowStepExecution

Registro durable de cada intento lógico de ejecutar un nodo.

- `runId`, `nodeId`, `stepExecutionId`
- `status: pending | processing | succeeded | failed | waiting | skipped`
- `idempotencyKey` estable por run + nodo + operación lógica
- `attemptCount`, `startedAt`, `completedAt?`
- `inputRef`, `resultRef` o payload acotado
- `errorCode`, `errorSummary`
- `leaseOwner`, `leaseUntil`, `leaseGeneration`

El número de intento no forma parte de la identidad idempotente del efecto; reintentar el mismo paso no debe crear una clave de efecto nueva.

### 7.5 Wait / Timer

Una espera debe persistirse como una suscripción o registro de espera:

- `runId`, `nodeId`, `waitId`
- `eventType` o condición de reanudación
- filtros de correlación (Workspace, contacto, conversación, etc.)
- `expiresAt?`
- `status: waiting | matched | expired | cancelled`
- referencia al evento que la resolvió

Los timers son durables en MongoDB. Redis puede acelerar la coordinación, pero perder Redis no debe perder una espera ni su vencimiento.

### 7.6 Índices

Índices iniciales a validar con consultas reales:

- Workflows por `orgId + workspaceId + status`.
- Versiones por `workflowId + version` con unicidad.
- Runs por `orgId + workspaceId + status + updatedAt`.
- Runs por `triggerEventId` para deduplicación de inicio.
- Step executions por `runId + nodeId + logicalStepKey` con unicidad.
- Waits por `status + expiresAt` y por claves de correlación.
- Inbox por `consumer + eventId` con unicidad.

No aplicar índices ni nombres físicos hasta comprobar convenciones e índices existentes en CRM.

## 8. Runtime y máquina de estados

### 8.1 Estados de WorkflowRun

Estados sugeridos:

- `queued`: listo para reclamar.
- `running`: worker ejecuta un paso.
- `waiting_event`: espera un evento correlacionado.
- `waiting_timer`: espera un vencimiento durable.
- `completed`: terminal exitoso.
- `failed`: terminal fallido o agotó política de recuperación.
- `cancelled`: cancelación terminal.

`waiting_input` puede ser una configuración de `waiting_event`, no necesariamente un estado raíz separado.

### 8.2 Ciclo de ejecución

1. Recibir evento y validar envelope/tenancy.
2. Persistir Inbox idempotente.
3. Buscar triggers publicados y elegibles en el Workspace.
4. Aplicar política de concurrencia/deduplicación.
5. Crear WorkflowRun fijado a WorkflowVersion.
6. Reclamar run con lease y fencing.
7. Resolver el nodo siguiente del grafo.
8. Registrar StepExecution antes/después del efecto según el protocolo de acción.
9. Persistir resultado/cursor de forma durable.
10. Continuar, esperar, completar o fallar.
11. Liberar lease; worker puede recuperarse sin estado en memoria.

No mantener una transacción MongoDB abierta durante llamadas de red, envío de mensajes, ejecución de IA o espera temporal.

### 8.3 Concurrencia

No utilizar un lock global por contacto como mecanismo principal. Puede bloquear workflows independientes del mismo contacto y no expresa la política de negocio.

La concurrencia se controla por run/step mediante lease y fencing; la exclusión adicional es una política explícita configurable, por ejemplo:

- permitir múltiples runs;
- máximo un run activo de un workflow por contacto;
- máximo un run activo por conversación;
- reemplazar/cancelar una ejecución anterior;
- serializar una acción sobre un recurso específico.

Las claves y garantías concretas deben definirse según el comportamiento real de CRM y los índices disponibles.

### 8.4 Reintentos y resultados inciertos

- Errores transitorios: retry con backoff y jitter.
- Errores permanentes de validación/policy: no reintentar indefinidamente.
- Worker perdido: lease vence y otro worker recupera con fencing.
- Efecto externo con resultado incierto: consultar/reconciliar por idempotency key si el destino lo permite; no asumir que timeout significa que no ocurrió.
- Agotamiento de retries: marcar fallo controlado y enviar mensaje a DLQ cuando corresponda.

## 9. Acciones y límites de autoridad

Cada nodo de acción debe invocar un executor/use-case registrado, con input schema, permisos, límites y resultado tipado. El editor no puede definir código arbitrario.

Acciones candidatas iniciales:

| Acción | Boundary |
|---|---|
| SendMessage | servicio de mensajería CRM, con política/canal y dedupe |
| UpdateContact | use-case CRM autorizado |
| AssignContact | servicio ContactAssignment CRM; respetar EvAssigned |
| CloseConversation | use-case CRM de lifecycle de conversación |
| InvokeAgentInstance | contrato de runtime AgentInstance / Admission |
| HTTP Request | executor aislado, secretos custodiados y allowlist/policy |
| AskQuestion / Wait | registro durable de Wait, sin mantener worker ocupado |

Las acciones que generan cambios CRM deben producir sus propios eventos mediante la autoridad y Outbox del dominio. Workflow no escribe directamente Contacto, Conversación, ContactAssignment ni AgentInstance.

## 10. Trigger matching y condiciones

Los triggers se configuran por WorkflowVersion y se evalúan contra eventos validados.

Cada trigger define:

- tipo de evento;
- filtros de propiedades permitidas;
- scope Workspace;
- reglas de inicio y reentrada;
- política de deduplicación/concurrencia;
- condiciones opcionales de origen/actor.

La validación de publicación comprueba:

- exactamente la cantidad permitida de triggers iniciales;
- nodos y edges válidos;
- ausencia de referencias rotas;
- tipos de handle/branch compatibles;
- configuración de nodo válida según schema;
- rutas terminales o comportamiento explícito de finalización;
- límites de tamaño, profundidad, loops y duración;
- permisos y disponibilidad de cada acción;
- ausencia de secretos incrustados en el grafo.

El motor no debe ejecutar un grafo que sólo es visualmente válido; debe validarlo en backend al guardar y publicar.

## 11. Versionado y publicación

- Draft es editable.
- Publish valida el grafo y crea un snapshot inmutable.
- El Workflow apunta a una versión activa.
- Cada run registra la versión exacta usada.
- Runs existentes continúan con su snapshot original.
- Stop deshabilita nuevos starts; la política de runs ya activos debe ser explícita (dejar terminar, cancelar o pausar).
- Rollback significa activar una versión anterior válida para nuevos runs, no mutar ni reescribir versiones.

El contenido de la versión debe canonicalizarse antes de calcular hash. La serialización/hash debe excluir campos volátiles y estar especificada de forma estable.

## 12. Seguridad y aislamiento multi-tenant

- Todas las operaciones de API y workers validan `orgId + workspaceId`.
- El Workspace se deriva de identidad/autorización CRM, no de datos arbitrarios del Canvas.
- Verificar ownership de Workflow, versión, contacto, conversación y AgentInstance antes de operar.
- RBAC/permissions de workflows deben integrarse con el sistema de permisos existente; no crear un permiso genérico de ejecución que evada los límites CRM.
- Limitar workflows activos, runs concurrentes, pasos por grafo, duración, retries y consumo de acciones por Workspace.
- Secretos HTTP/integraciones se almacenan en custodia apropiada; el workflow sólo referencia un identificador autorizado.
- No registrar tokens, credenciales, contenido sensible innecesario ni payloads completos de mensajes en logs.
- El executor de HTTP debe aplicar allowlist/denylist de destinos, protección SSRF, límites de respuesta, timeout y controles de red.
- Los eventos y acciones de workflow deben auditar actor, Workspace, versión y causalidad.

## 13. Observabilidad y operación

La primera versión debe permitir diagnosticar un run sin reconstruirlo desde logs:

- búsqueda por run, workflow, versión, contacto/conversación y correlationId;
- timeline de pasos, intentos, waits y eventos correlacionados;
- estado de lease, retry, errorCode y acción;
- métricas de throughput, latencia, waits vencidos, retries y DLQ;
- límites y métricas por Workspace;
- herramientas operativas para retry seguro, cancelación y reanudación autorizada.

Los logs son complementarios; MongoDB conserva el estado operacional durable.

## 14. Editor visual

Frontend: React + `@xyflow/react`, con nodos tipados y configuración validada con Zod.

El Canvas es una representación del contrato del backend, no la autoridad del grafo.

- Backend define node types, schemas, handles y validación.
- Frontend representa nodes/edges y presenta formularios de configuración.
- El save draft conserva un grafo editable.
- Publish ejecuta validación autoritativa backend.
- El editor no permite scripts arbitrarios ni modifica versiones publicadas.
- El runtime no depende de React ni de la estructura interna de componentes visuales.

La construcción del Canvas comienza después de demostrar el runtime mínimo y su API de publicación/versionado.

## 15. Secuencia de implementación propuesta

### Fase 0 — Reconciliación de contratos y ownership

- Inspeccionar Outbox/Inbox, RabbitMQ topology, workers, Mongo transactions y patrones de lease en CRM.
- Confirmar los eventos CRM existentes y cuáles requieren Outbox nuevo.
- Definir envelope y routing keys sin duplicar contratos event-driven existentes en CRM.
- Definir límites de Workflows y boundaries de acciones.
- Cerrar política de concurrencia, versionado y cancelación.

**Gate:** contrato revisado; sin implementación basada en suposiciones.

### Fase 1 — Infraestructura event-driven

- Reutilizar/extender Outbox verificado.
- Publisher durable con confirm y retry.
- Envelope/schema validator.
- Inbox y deduplicación.
- Primer evento inbound persistido que puede consumirse sin bloquear API.

**Gate:** duplicados y publicación incierta no producen eventos de negocio duplicados.

### Fase 2 — Runtime vertical mínimo

- Workflow, WorkflowVersion, WorkflowRun y StepExecution.
- Trigger de mensaje recibido.
- Branch condicional simple.
- SendMessage por boundary CRM.
- Persistencia de cursor y recuperación de worker.
- Run fijado a versión inmutable.

**Gate:** slice `MessageReceived → Branch → SendMessage` recuperable e idempotente.

### Fase 3 — Waits, respuestas y timers

- AskQuestion/Wait event.
- Correlación por conversación/contacto y scope.
- Timer durable.
- Resume worker.
- Cancelación, timeout y políticas de takeover humano.

**Gate:** un run espera sin ocupar worker y reanuda correctamente tras restart.

### Fase 4 — Acciones CRM e IA

- UpdateContact, AssignContact y CloseConversation vía use-cases CRM.
- InvokeAgentInstance vía runtime existente.
- Eventos de resultado y correlation.
- Integración con AgentExecution y ExecutionControl.

**Gate:** sin duplicar autoridad CRM ni runtime IA.

### Fase 5 — API y Canvas

- GraphQL CRUD, draft, publish, stop, run queries.
- Validación de graph backend.
- React + `@xyflow/react`.
- Paneles de configuración por node type.
- Monitoreo del run y timeline.

**Gate:** Canvas sólo publica grafos aceptados por backend.

### Fase 6 — SaaS hardening

- Cuotas por Workspace.
- DLQ y operación de retries.
- Métricas, tracing/correlation y auditoría.
- Pruebas de aislamiento, concurrencia y recuperación.
- Revisión de capacidad y escalado de workers.

## 16. Criterios de aceptación arquitectónica

El diseño estará listo para implementación cuando:

1. El ownership y boundaries de Workflows estén documentados y reconciliados con CRM.
2. El envelope/event registry no duplique contratos existentes.
3. Outbox/InBox y entrega at-least-once estén definidos físicamente.
4. La creación y avance de run sean idempotentes.
5. La ejecución pueda recuperarse tras caída de worker/Redis.
6. Waits y timers sean durables.
7. Cada run quede fijado a una versión inmutable.
8. La política de concurrencia no dependa accidentalmente de un lock global por contacto.
9. Las acciones respeten las autoridades CRM y AgentInstance.
10. El takeover humano y cancelación tengan semántica explícita.
11. El aislamiento `orgId + workspaceId` se valide en API, eventos y workers.
12. El primer slice vertical tenga criterios de prueba de duplicados, retry, crash recovery y tenant isolation.

## 17. Decisiones técnicas aún pendientes

Estas cuestiones requieren inspección de implementación y/o aprobación antes de fijar contratos:

- Envelope canónico y compatibilidad con Outbox/Inbox existentes.
- Nombres de eventos y routing keys definitivos.
- Topología de exchanges, queues, retry y DLQ.
- Schemas físicos y ubicación de colecciones.
- Política de concurrencia por workflow/contacto/conversación.
- Semántica de stop/cancel sobre runs activos.
- Identidad idempotente y reconciliación de cada executor.
- Contexto permitido y límites de tamaño/retención.
- Modelo de permisos y cuotas por Workspace.
- Políticas de loops, duración y límites de ejecución.
- Semántica de resultados de AgentInstance y takeover.
- Contrato de HTTP executor y custodia de secretos.

## 18. Referencias y trazabilidad

- Documento fuente inicial: *Documento de arquitectura y plan de implementación de Workflows* aportado en la conversación (stack, modelo de datos, Step Runner y fases).
- Frontera de dominio: CRM conserva la autoridad de ContactAssignment/EvAssigned. La invocación de AgentInstance se realiza mediante el contrato público de su runtime; Workflows no depende del plan interno del proyecto Agents.
- [Repositorio documental canónico](https://github.com/sinies7ro/waby-docs).

La revisión y aprobación de esta propuesta está registrada en [WAB-130](https://linear.app/waby/issue/WAB-130/workflows-crm-revisar-y-aprobar-propuesta-arquitectonica-event-driven). La issue corresponde a la revisión arquitectónica; no implica autorización para iniciar implementación.

---
