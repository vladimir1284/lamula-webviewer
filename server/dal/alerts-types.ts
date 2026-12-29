import type {
  AdminDelivery,
  AdminDevice,
  AlertHit,
  AlertRule,
  AlertRuleInput,
  Phenomenon,
  PushPlatform,
  PushSubscriptionInput,
  LightningBucketRow,
} from '#shared/contract'

/** Un dispositivo suscrito, tal como lo necesita el emisor de notificaciones. */
export interface PushDevice {
  endpointHash: string
  endpoint: string
  p256dh: string
  auth: string
  platform: PushPlatform
  locale: string | null
}

/**
 * Escrituras del viewer sobre `viewer.push_devices` (decisión 39: el schema
 * `viewer` es dominio de este repo). Separado de `FeedbackDal` a propósito —
 * comparten conexión, no responsabilidad.
 */
export interface AlertsDal {
  /** Alta o actualización por `endpoint_hash`; re-suscribirse no duplica filas. */
  upsertDevice(
    endpointHash: string,
    input: PushSubscriptionInput,
    userAgent?: string | null,
  ): Promise<void>
  /** Baja pedida por el usuario: borra el dispositivo Y sus reglas. */
  removeDevice(endpointHash: string): Promise<void>
  /**
   * El push service dice que la suscripción murió (404/410). Se conserva la
   * fila para que las reglas sobrevivan hasta que el navegador se re-suscriba;
   * desde aquí el dispositivo no existe para nadie más que `inheritRules`.
   */
  markDeviceGone(endpointHash: string, goneAt: string): Promise<void>
  /**
   * El mismo navegador vuelve con otro endpoint: sus reglas pasan al nuevo y
   * el dispositivo viejo se borra. También hereda la marca de tester. Devuelve cuántas reglas se movieron.
   */
  inheritRules(fromHash: string, toHash: string): Promise<number>
  /** Borra los caducados que nadie reclamó. Devuelve cuántos. */
  purgeGoneDevices(goneBefore: string): Promise<number>
  /** Solo dispositivos vivos, igual que `listDevices`. */
  getDevice(endpointHash: string): Promise<PushDevice | null>
  listDevices(): Promise<PushDevice[]>
  /** Tras una entrega aceptada: sella `last_ok_at` y reinicia `fail_count`. */
  markDeviceOk(endpointHash: string): Promise<void>
  /** Tras un fallo recuperable (no 404/410): incrementa el contador. */
  markDeviceFailed(endpointHash: string): Promise<void>

  // --- Reglas (fase A1) ---
  createRule(endpointHash: string, input: AlertRuleInput): Promise<{ id: string }>
  updateRule(
    endpointHash: string,
    id: string,
    input: AlertRuleInput,
    updatedAt: string,
  ): Promise<boolean>
  deleteRule(endpointHash: string, id: string): Promise<boolean>
  /** Reglas de UN dispositivo, para su propia UI. */
  listRulesByDevice(endpointHash: string): Promise<AlertRule[]>
  /**
   * Reglas habilitadas de TODOS los dispositivos vivos — lo que recorre el
   * evaluador. Las de un caducado se excluyen: evaluarlas reclamaría eventos
   * que nadie recibe y que la deduplicación impediría reenviar.
   */
  listEnabledRules(): Promise<AlertRule[]>

  // --- Panel de administración ---
  /** Dispositivos vivos con su estado de entrega. Nunca incluye el endpoint. */
  listAdminDevices(): Promise<AdminDevice[]>
  /** False si el dispositivo no existe. */
  setTester(endpointHash: string, isTester: boolean, label: string | null): Promise<boolean>
  /** Todas las reglas de dispositivos vivos, también las pausadas. */
  listAllRules(): Promise<AlertRule[]>
  recordTest(test: TestRecord): Promise<void>
  countTestsSince(sinceIso: string): Promise<number>
  /** Avisos reales y pruebas mezclados, del más reciente al más antiguo. */
  listRecentDeliveries(limit: number): Promise<AdminDelivery[]>

  // --- Libro mayor (fase A1) ---
  /**
   * Reclama el derecho a notificar: inserta en `alert_events` y devuelve el id
   * SOLO si la fila es nueva. Si ya existía, devuelve `null` y no se envía —
   * la deduplicación la decide la BASE, no memoria de proceso, para que dos
   * ticks o dos réplicas no puedan avisar dos veces del mismo volumen.
   */
  claimEvent(ruleId: string, hit: AlertHit, firedAt: string): Promise<{ id: string } | null>
  /**
   * Instante del último aviso de ese (regla, disparador, sujeto), en ISO con
   * `Z`; null si nunca. La resta la hace el evaluador puro, no el SQL — ver la
   * cabecera de `alerts-live.ts`.
   */
  lastFiredAt(ruleId: string, trigger: string, subjectKey: string): Promise<string | null>
  /** Avisos de la regla en las últimas 24 h, para el tope diario. */
  countEventsSince(ruleId: string, sinceIso: string): Promise<number>
  recordDelivery(
    eventId: string,
    endpointHash: string,
    result: { httpStatus: number | null, error: string | null },
  ): Promise<void>

  // --- Marca de agua del evaluador (fase A1) ---
  getCursor(name: string): Promise<string | null>
  setCursor(name: string, value: string, updatedAt: string): Promise<void>
}

export interface TestRecord {
  endpointHash: string
  mode: 'delivery' | 'simulation'
  title: string
  httpStatus: number | null
  error: string | null
  sentAt: string
}

/**
 * Lectura de SOLO LECTURA sobre el schema del pipeline que necesita el
 * evaluador. Vive aparte de `AlertsDal` porque usa otra conexión (el rol de
 * lectura) y otro schema: `viewer.*` se escribe, `public.*` jamás.
 */
export interface AlertsFeedDal {
  /**
   * Fenómenos cuyo `created_at` es posterior al cursor, en orden de INGESTA.
   * Ordenar por ingesta y no por `vol_time` es lo que evita saltarse un
   * volumen que entró tarde con hora vieja.
   */
  listPhenomenaSince(createdAfter: string | null, limit: number): Promise<PhenomenonFeedRow[]>
  /**
   * `created_at` de la fila más reciente, para sembrar la marca de agua en el
   * primer arranque sin reproducir el histórico. Sale de la BASE y no del
   * reloj del proceso: con relojes dispares, sembrar con `Date.now()` saltaría
   * filas o las repetiría.
   */
  latestPhenomenonCreatedAt(): Promise<string | null>
  /** Cubos de rayos CON descargas de esos sitios desde `bucketStart`, del más reciente al más viejo. */
  listLightningSince(siteIds: string[], bucketStart: string): Promise<LightningBucketRow[]>
}

/** Lo que necesita el panel del feed; aparte porque el evaluador no lo usa. */
export interface LatestCellDal {
  /** Última celda de tormenta de un sitio, para enlazar una simulación. */
  latestCell(siteId: string): Promise<{ cellId: string | null, volTime: string } | null>
}

export interface PhenomenonFeedRow extends Phenomenon {
  created_at: string
}
