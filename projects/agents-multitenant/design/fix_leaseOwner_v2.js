const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the leaseOwner validation to use workerId parameter - with > prefix
const oldLeaseOwner = `>   // 2. Validar y extraer leaseOwner — NO asignar 'same' por defecto
>   const rawLeaseOwner = processingValue.leaseOwner;
>   let leaseOwner: LeaseOwnerValue;
>   
>   if (rawLeaseOwner === undefined) {
>     leaseOwner = 'absent';
>   } else if (rawLeaseOwner === null) {
>     leaseOwner = 'null';
>   } else if (typeof rawLeaseOwner === 'string') {
>     // IMPORTANTE: No convertir a 'same' ni 'other' aquí.
>     // La semántica 'same'/'other' REQUIERE identidad de worker explícita del caller.
>     // Si el caller no provee workerId, la extracción FALLA — no se clasifica, se bloquea.
>     // DEPENDENCIA CONTRACTUAL: tipo exacto de leaseOwner (string) y workerId del solicitante
>     // El caller debe resolver a 'same' | 'other' ANTES de llamar al clasificador.
>     return {
>       success: false,
>       error: {
>         code: 'WORKER_IDENTITY_REQUIRED',
>         field: 'processing.leaseOwner',
>         observedValue: rawLeaseOwner,
>         message: 'leaseOwner es string; la clasificación same/other requiere workerId del solicitante. Proporcione workerId al caller o resuelva same/other antes de invocar.'
>       }
>     };
>   } else {
>     // Tipo no admitido: number, boolean, object, array, etc.
>     return {
>       success: false,
>       error: {
>         code: 'INVALID_LEASE_OWNER_TYPE',
>         field: 'processing.leaseOwner',
>         observedValue: rawLeaseOwner,
>         message: \`leaseOwner debe ser string | null | undefined; recibido \${typeof rawLeaseOwner}\`
>       }
>     };
>   }`;

const newLeaseOwner = `>   // 2. Validar y extraer leaseOwner — resolver identidad de worker explícitamente
>   const rawLeaseOwner = processingValue.leaseOwner;
>   let leaseOwner: LeaseOwnerValue;
>   
>   if (rawLeaseOwner === undefined) {
>     leaseOwner = 'absent';
>   } else if (rawLeaseOwner === null) {
>     leaseOwner = 'null';
>   } else if (typeof rawLeaseOwner === 'string') {
>     // La semántica 'same'/'other' REQUIERE identidad de worker explícita (workerId).
>     // workerId debe ser string no vacío proporcionado por el caller.
>     // Comparar el owner observado con la identidad del worker de forma EXPLÍCITA.
>     if (workerId === undefined || workerId === null || workerId === '') {
>       // No hay identidad verificable — error bloqueante, no inferir por defecto
>       return {
>         success: false,
>         error: {
>           code: 'WORKER_IDENTITY_REQUIRED',
>           field: 'processing.leaseOwner',
>           observedValue: rawLeaseOwner,
>           message: 'leaseOwner es string; la clasificación same/other requiere workerId del solicitante (string no vacío). Proporcione workerId válido al caller.'
>         }
>       };
>     }
>     // Comparación explícita: same si coinciden, other si difieren
>     leaseOwner = rawLeaseOwner === workerId ? 'same' : 'other';
>   } else {
>     // Tipo no admitido: number, boolean, object, array, etc.
>     return {
>       success: false,
>       error: {
>         code: 'INVALID_LEASE_OWNER_TYPE',
>         field: 'processing.leaseOwner',
>         observedValue: rawLeaseOwner,
>         message: \`leaseOwner debe ser string | null | undefined; recibido \${typeof rawLeaseOwner}\`
>       }
>     };
>   }`;

c = c.replace(oldLeaseOwner, newLeaseOwner);

// Fix the leaseUntil validation - add Date validity check and transactionTimestamp validation - with > prefix
const oldLeaseUntil = `>   // 3. Validar y extraer leaseUntil — usar timestamp de transacción estable
>   const rawLeaseUntil = processingValue.leaseUntil;
>   let leaseUntil: LeaseUntilValue;
>   
>   if (rawLeaseUntil === undefined) {
>     leaseUntil = 'absent';
>   } else if (rawLeaseUntil === null) {
>     leaseUntil = 'null';
>   } else if (rawLeaseUntil instanceof Date) {
>     // REQUISITO: timestamp de referencia DEBE provenir de la operación/transacción (ej. transaction.startTime)
>     // NO crear new Date() aquí — eso rompería consistencia en extracciones múltiples dentro de la misma transacción
>     // DEPENDENCIA CONTRACTUAL: caller debe proveer transactionTimestamp
>     if (transactionTimestamp === undefined) {
>       return {
>         success: false,
>         error: {
>           code: 'TRANSACTION_TIMESTAMP_REQUIRED',
>           field: 'processing.leaseUntil',
>           observedValue: rawLeaseUntil,
>           message: 'Clasificación future/past requiere transactionTimestamp (ej. transaction.startTime). No se usa new Date() local.'
>         }
>       };
>     }
>     leaseUntil = rawLeaseUntil > transactionTimestamp ? 'future' : 'past';
>   } else {
>     // Tipo no admitido: string, number, boolean, object, etc.
>     return {
>       success: false,
>       error: {
>         code: 'INVALID_LEASE_UNTIL_TYPE',
>         field: 'processing.leaseUntil',
>         observedValue: rawLeaseUntil,
>         message: \`leaseUntil debe ser Date | null | undefined; recibido \${rawLeaseUntil?.constructor?.name ?? typeof rawLeaseUntil}\`
>       }
>     };
>   }`;

const newLeaseUntil = `>   // 3. Validar y extraer leaseUntil — validar Date válido y timestamp de transacción estable
>   const rawLeaseUntil = processingValue.leaseUntil;
>   let leaseUntil: LeaseUntilValue;
>   
>   if (rawLeaseUntil === undefined) {
>     leaseUntil = 'absent';
>   } else if (rawLeaseUntil === null) {
>     leaseUntil = 'null';
>   } else if (rawLeaseUntil instanceof Date) {
>     // Validar que la fecha observada sea válida (no NaN, valor temporal finito)
>     const leaseUntilTime = rawLeaseUntil.getTime();
>     if (!Number.isFinite(leaseUntilTime) || Number.isNaN(leaseUntilTime)) {
>       return {
>         success: false,
>         error: {
>           code: 'INVALID_LEASE_UNTIL_TYPE',
>           field: 'processing.leaseUntil',
>           observedValue: rawLeaseUntil,
>           message: 'leaseUntil es Date inválido (NaN o valor no finito); debe ser fecha válida con valor temporal finito.'
>         }
>       };
>     }
>     // REQUISITO: timestamp de referencia DEBE provenir de la operación/transacción (ej. transaction.startTime)
>     // NO crear new Date() aquí — eso rompería consistencia en extracciones múltiples dentro de la misma transacción
>     // DEPENDENCIA CONTRACTUAL: caller debe proveer transactionTimestamp válido
>     if (transactionTimestamp === undefined) {
>       return {
>         success: false,
>         error: {
>           code: 'TRANSACTION_TIMESTAMP_REQUIRED',
>           field: 'processing.leaseUntil',
>           observedValue: rawLeaseUntil,
>           message: 'Clasificación future/past requiere transactionTimestamp (ej. transaction.startTime). No se usa new Date() local.'
>         }
>       };
>     }
>     // Validar que transactionTimestamp sea Date válido con valor temporal finito
>     const txnTime = transactionTimestamp.getTime();
>     if (!Number.isFinite(txnTime) || Number.isNaN(txnTime)) {
>       return {
>         success: false,
>         error: {
>           code: 'INVALID_TRANSACTION_TIMESTAMP',
>           field: 'transactionTimestamp',
>           observedValue: transactionTimestamp,
>           message: 'transactionTimestamp debe ser Date válido con valor temporal finito (no NaN, no ±Infinity).'
>         }
>       };
>     }
>     leaseUntil = rawLeaseUntil > transactionTimestamp ? 'future' : 'past';
>   } else {
>     // Tipo no admitido: string, number, boolean, object, etc.
>     return {
>       success: false,
>       error: {
>         code: 'INVALID_LEASE_UNTIL_TYPE',
>         field: 'processing.leaseUntil',
>         observedValue: rawLeaseUntil,
>         message: \`leaseUntil debe ser Date | null | undefined; recibido \${rawLeaseUntil?.constructor?.name ?? typeof rawLeaseUntil}\`
>       }
>     };
>   }`;

c = c.replace(oldLeaseUntil, newLeaseUntil);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done leaseOwner and leaseUntil fix v2');