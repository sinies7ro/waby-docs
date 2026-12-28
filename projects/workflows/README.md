# Workflows CRM

Propuesta de arquitectura para un motor de automatización propio del dominio CRM de Waby, orientado a eventos y con ejecuciones persistentes.

## Documento principal

- [Arquitectura event-driven de Workflows CRM](./arquitectura-workflows-event-driven.md) — propuesta viva para revisión; define objetivos, ownership, envelope, Outbox/Inbox, runtime, persistencia, acciones, integración con AgentInstance y fases de implementación.

## Estado

Las decisiones de dirección aceptadas se resumen en el documento principal. Los contratos físicos y detalles de implementación permanecen propuestos hasta reconciliarse con el código actual de CRM y aprobarse en Linear.

El MVP del motor y el disparador `conversation.opened` ya están implementados en el repo `crm`; el detalle del contrato físico vive en `crm/docs/business/workflows.md`, `crm/docs/plans/workflows-plan-implementacion.md` y `crm/docs/plans/workflows-conversation-opened.md` (actualizado 28/12/2026).
