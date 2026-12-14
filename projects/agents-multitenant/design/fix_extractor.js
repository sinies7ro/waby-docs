const fs = require('fs');
let c = fs.readFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', 'utf8');

// Fix the extractAndValidateObservedState function
// First, update the interface and function signature
const oldFunctionStart = `function extractAndValidateObservedState(
>   doc: RawBSONDoc, 
>   // Referencia temporal estable de la operación/transacción — no crear nueva fecha en cada extracción
>   // DEPENDENCIA CONTRACTUAL: el caller debe proveer transactionTimestamp (ej. transaction.startTime)
>   // Si no está disponible, la clasificación de leaseUntil como future/past NO puede resolverse
>   transactionTimestamp?: Date
> ): ExtractionResult {`;

const newFunctionStart = `function extractAndValidateObservedState(
>   doc: RawBSONDoc,
>   // Identidad del worker solicitante — REQUERIDO cuando leaseOwner es string
>   // DEPENDENCIA CONTRACTUAL: el caller debe proveer workerId (string no vacío) para resolver same/other
>   // Si no hay workerId verificable, la extracción falla con WORKER_IDENTITY_REQUIRED
>   workerId?: string,
>   // Referencia temporal estable de la operación/transacción — no crear nueva fecha en cada extracción
>   // DEPENDENCIA CONTRACTUAL: el caller debe proveer transactionTimestamp (ej. transaction.startTime)
>   // Debe ser Date válido con valor temporal finito (no NaN, no ±Infinity)
>   // Si no está disponible o inválido, la clasificación de leaseUntil como future/past NO puede resolverse
>   transactionTimestamp?: Date
> ): ExtractionResult {`;

c = c.replace(oldFunctionStart, newFunctionStart);

// Fix the processing validation - add explicit object type check after null check
const oldProcessingCheck = `  // A partir de aquí: processing es un objeto (present)
>`;

const newProcessingCheck = `  // A partir de aquí: processing debe ser un objeto plano (BSON document) válido
  // Validar explícitamente: rechazar arrays, strings, números, booleanos, Date, null, undefined, etc.
  if (typeof processingValue !== 'object' || processingValue === null || Array.isArray(processingValue)) {
    return {
      success: false,
      error: {
        code: 'INVALID_PROCESSING_TYPE',
        field: 'processing',
        observedValue: processingValue,
        message: \`processing debe ser un objeto BSON/documento válido (plain object); recibido \${Array.isArray(processingValue) ? 'array' : typeof processingValue}\`
      }
    };
  }
  
  // A partir de aquí: processing es un objeto plano válido (present)
>`;

c = c.replace(oldProcessingCheck, newProcessingCheck);

// Fix the leaseOwner validation to use workerId parameter
const oldLeaseOwnerValidation = `  // 2. Validar y extraer leaseOwner — NO asignar 'same' por defecto
  const rawLeaseOwner = processingValue.leaseOwner;
  let leaseOwner: LeaseOwnerValue;
  
  if (rawLeaseOwner === undefined) {
    leaseOwner = 'absent';
  } else if (rawLeaseOwner === null) {
    leaseOwner = 'null';
  } else if (typeof rawLeaseOwner === 'string') {
    // IMPORTANTE: No convertir a 'same' ni 'other' aquí.
    // La semántica 'same'/'other' REQUIERE identidad de worker explícita del caller.
    // Si el caller no provee workerId, la extracción FALLA — no se clasifica, se bloquea.
    // DEPENDENCIA CONTRACTUAL: tipo exacto de leaseOwner (string) y workerId del solicitante
    // El caller debe resolver a 'same' | 'other' ANTES de llamar al clasificador.
    return {
      success: false,
      error: {
        code: 'WORKER_IDENTITY_REQUIRED',
        field: 'processing.leaseOwner',
        observedValue: rawLeaseOwner,
        message: 'leaseOwner es string; la clasificación same/other requiere workerId del solicitante. Proporcione workerId al caller o resuelva same/other antes de invocar.'
      }
    };
  } else {
    // Tipo no admitido: number, boolean, object, array, etc.
    return {
      success: false,
      error: {
        code: 'INVALID_LEASE_OWNER_TYPE',
        field: 'processing.leaseOwner',
        observedValue: rawLeaseOwner,
        message: \`leaseOwner debe ser string | null | undefined; recibido \${typeof rawLeaseOwner}\`
      }
    };
  }`;

const newLeaseOwnerValidation = `  // 2. Validar y extraer leaseOwner — resolver identidad de worker explícitamente
  const rawLeaseOwner = processingValue.leaseOwner;
  let leaseOwner: LeaseOwnerValue;
  
  if (rawLeaseOwner === undefined) {
    leaseOwner = 'absent';
  } else if (rawLeaseOwner === null) {
    leaseOwner = 'null';
  } else if (typeof rawLeaseOwner === 'string') {
    // La semántica 'same'/'other' REQUIERE identidad de worker explícita (workerId).
    // workerId debe ser string no vacío proporcionado por el caller.
    // Comparar el owner observado con la identidad del worker de forma EXPLÍCITA.
    if (workerId === undefined || workerId === null || workerId === '') {
      // No hay identidad verificable — error bloqueante, no inferir por defecto
      return {
        success: false,
        error: {
          code: 'WORKER_IDENTITY_REQUIRED',
          field: 'processing.leaseOwner',
          observedValue: rawLeaseOwner,
          message: 'leaseOwner es string; la clasificación same/other requiere workerId del solicitante (string no vacío). Proporcione workerId válido al caller.'
        }
      };
    }
    // Comparación explícita: same si coinciden, other si difieren
    leaseOwner = rawLeaseOwner === workerId ? 'same' : 'other';
  } else {
    // Tipo no admitido: number, boolean, object, array, etc.
    return {
      success: false,
      error: {
        code: 'INVALID_LEASE_OWNER_TYPE',
        field: 'processing.leaseOwner',
        observedValue: rawLeaseOwner,
        message: \`leaseOwner debe ser string | null | undefined; recibido \${typeof rawLeaseOwner}\`
      }
    };
  }`;

c = c.replace(oldLeaseOwnerValidation, newLeaseOwnerValidation);

// Fix leaseUntil validation - validate Date is valid (finite, not NaN)
const oldLeaseUntilValidation = `  // 3. Validar y extraer leaseUntil — usar timestamp de transacción estable
  const rawLeaseUntil = processingValue.leaseUntil;
  let leaseUntil: LeaseUntilValue;
  
  if (rawLeaseUntil === undefined) {
    leaseUntil = 'absent';
  } else if (rawLeaseUntil === null) {
    leaseUntil = 'null';
  } else if (rawLeaseUntil instanceof Date) {
    // REQUISITO: timestamp de referencia DEBE provenir de la operación/transacción (ej. transaction.startTime)
    // NO crear new Date() aquí — eso rompería consistencia en extracciones múltiples dentro de la misma transacción
    // DEPENDENCIA CONTRACTUAL: caller debe proveer transactionTimestamp
    if (transactionTimestamp === undefined) {
      return {
        success: false,
        error: {
          code: 'TRANSACTION_TIMESTAMP_REQUIRED',
          field: 'processing.leaseUntil',
          observedValue: rawLeaseUntil,
          message: 'Clasificación future/past requiere transactionTimestamp (ej. transaction.startTime). No se usa new Date() local.'
        }
      };
    }
    leaseUntil = rawLeaseUntil > transactionTimestamp ? 'future' : 'past';
  } else {
    // Tipo no admitido: string, number, boolean, object, etc.
    return {
      success: false,
      error: {
        code: 'INVALID_LEASE_UNTIL_TYPE',
        field: 'processing.leaseUntil',
        observedValue: rawLeaseUntil,
        message: \`leaseUntil debe ser Date | null | undefined; recibido \${rawLeaseUntil?.constructor?.name ?? typeof rawLeaseUntil}\`
      }
    };
  }`;

const newLeaseUntilValidation = `  // 3. Validar y extraer leaseUntil — validar Date válido y timestamp de transacción estable
  const rawLeaseUntil = processingValue.leaseUntil;
  let leaseUntil: LeaseUntilValue;
  
  if (rawLeaseUntil === undefined) {
    leaseUntil = 'absent';
  } else if (rawLeaseUntil === null) {
    leaseUntil = 'null';
  } else if (rawLeaseUntil instanceof Date) {
    // Validar que la fecha observada sea válida (no NaN, valor temporal finito)
    const leaseUntilTime = rawLeaseUntil.getTime();
    if (!Number.isFinite(leaseUntilTime) || Number.isNaN(leaseUntilTime)) {
      return {
        success: false,
        error: {
          code: 'INVALID_LEASE_UNTIL_TYPE',
          field: 'processing.leaseUntil',
          observedValue: rawLeaseUntil,
          message: 'leaseUntil es Date inválido (NaN o valor no finito); debe ser fecha válida con valor temporal finito.'
        }
      };
    }
    // REQUISITO: timestamp de referencia DEBE provenir de la operación/transacción (ej. transaction.startTime)
    // NO crear new Date() aquí — eso rompería consistencia en extracciones múltiples dentro de la misma transacción
    // DEPENDENCIA CONTRACTUAL: caller debe proveer transactionTimestamp válido
    if (transactionTimestamp === undefined) {
      return {
        success: false,
        error: {
          code: 'TRANSACTION_TIMESTAMP_REQUIRED',
          field: 'processing.leaseUntil',
          observedValue: rawLeaseUntil,
          message: 'Clasificación future/past requiere transactionTimestamp (ej. transaction.startTime). No se usa new Date() local.'
        }
      };
    }
    // Validar que transactionTimestamp sea Date válido con valor temporal finito
    const txnTime = transactionTimestamp.getTime();
    if (!Number.isFinite(txnTime) || Number.isNaN(txnTime)) {
      return {
        success: false,
        error: {
          code: 'INVALID_TRANSACTION_TIMESTAMP',
          field: 'transactionTimestamp',
          observedValue: transactionTimestamp,
          message: 'transactionTimestamp debe ser Date válido con valor temporal finito (no NaN, no ±Infinity).'
        }
      };
    }
    leaseUntil = rawLeaseUntil > transactionTimestamp ? 'future' : 'past';
  } else {
    // Tipo no admitido: string, number, boolean, object, etc.
    return {
      success: false,
      error: {
        code: 'INVALID_LEASE_UNTIL_TYPE',
        field: 'processing.leaseUntil',
        observedValue: rawLeaseUntil,
        message: \`leaseUntil debe ser Date | null | undefined; recibido \${rawLeaseUntil?.constructor?.name ?? typeof rawLeaseUntil}\`
      }
    };
  }`;

c = c.replace(oldLeaseUntilValidation, newLeaseUntilValidation);

// Fix the usage example at the end
const oldUsageExample = `// Uso en el flujo de adquisición:
> // const extraction = extractAndValidateObservedState(retirementOpDoc, transaction.startTime);
> // if (!extraction.success) {
> //   // Bloquear adquisición: estado BSON no válido para el dominio de retiro
> //   // Registrar error.extraction.error.code, error.field, error.observedValue
> //   // No inventar default ni coercionar
> //   return { state: 'INVALID_BSON_STATE', evidence: { extractionError: extraction.error } };
> // }
> // const classification = classifyBSONState(extraction.observed!);
> // if (classification === 'E-INVALID') {
> //   return { state: 'INVALID_BSON_STATE', evidence: { classification } };
> // }
> // // Continuar con predicado de elegibilidad y filtro CAS según classification
> \`\`\``;

const newUsageExample = `// Uso en el flujo de adquisición:
> // const extraction = extractAndValidateObservedState(
> //   retirementOpDoc,
> //   currentWorkerId,        // workerId string no vacío — REQUERIDO si leaseOwner es string
> //   transaction.startTime   // transactionTimestamp Date válido — REQUERIDO si leaseUntil es Date
> // );
> // if (!extraction.success) {
> //   // Bloquear adquisición: estado BSON no válido para el dominio de retiro
> //   // Registrar error.extraction.error.code, error.field, error.observedValue
> //   // No inventar default ni coercionar
> //   return { state: 'INVALID_BSON_STATE', evidence: { extractionError: extraction.error } };
> // }
> // const classification = classifyBSONState(extraction.observed!);
> // if (classification === 'E-INVALID') {
> //   return { state: 'INVALID_BSON_STATE', evidence: { classification } };
> // }
> // // Continuar con predicado de elegibilidad y filtro CAS según classification
> \`\`\``;

c = c.replace(oldUsageExample, newUsageExample);

fs.writeFileSync('wab-79-viabilidad-tecnica-cierre-revision-21.md', c, 'utf8');
console.log('Done extractor section');