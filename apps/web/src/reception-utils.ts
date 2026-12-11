export type Period = {
  id: string; startDate: string; endDateExclusive: string; balanceCentimos: number;
  status: 'active' | 'scheduled' | 'expired' | 'cancelled';
};
export type Failure = { status: number; code: string };
export type Task = 'signIn' | 'changePassword' | 'find' | 'register' | 'activate' | 'load' | 'sell' | 'charge' | 'openCash' | 'closeCash'
  | 'createPromotion' | 'endPromotion' | 'scan' | 'enter' | 'photo' | 'entryQr' | 'useCode'
  | 'createStaff' | 'staffAccess' | 'deactivateStaff' | 'reactivateStaff' | 'newPassword' | 'cancelPlan' | 'reversePayment'
  | 'assignTrainer' | 'saveExercise' | 'saveTemplate' | 'loadTraining' | 'saveRoutine' | 'saveWorkout';

export type Method = 'cash' | 'yape' | 'plin';
export const methodNames: Record<Method, string> = { cash: 'Efectivo', yape: 'Yape', plin: 'Plin' };
/** Runs one change on a member's plans and then shows its outcome. */
export type Attempt = (task: Task, action: () => Promise<string>) => Promise<void>;

export type PlanCode = 'daily' | 'traveler' | 'monthly' | 'quarterly' | 'annual';
export type BasePlan = 'daily' | 'traveler' | 'monthly';
export const planNames: Record<PlanCode, string> = {
  daily: 'Diario', traveler: 'Viajero (3 días por semana)', monthly: 'Mensual', quarterly: 'Trimestral', annual: 'Anual'
};
export type Promotion = {
  id: string; name: string; plan: PlanCode; priceCentimos: number; startDate: string; endDate: string;
  condition: string | null; status: 'scheduled' | 'active';
};

/** Reads soles typed by staff. Works on digits, never on floating-point amounts. */
export function parseSoles(text: string): number | null {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const centimos = Number(match[1] + (match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(centimos) ? centimos : null;
}
export function solesInput(centimos: number): string {
  return `${Math.floor(centimos / 100)}.${String(centimos % 100).padStart(2, '0')}`;
}

/** A manual discount: a whole percentage from 1 to 15. */
export function parsePercent(text: string): number | null {
  const percent = /^\s*\d{1,2}\s*$/.test(text) ? Number(text) : 0;
  return percent >= 1 && percent <= 15 ? percent : null;
}
/** Same rule as the server: the larger discount applies, never both, and half a céntimo rounds up. */
export const salePrice = (plan: { listPriceCentimos: number; fixedDiscountPercent: number }, percent: number) =>
  Number((BigInt(plan.listPriceCentimos) * BigInt(100 - Math.max(plan.fixedDiscountPercent, percent)) + 50n) / 100n);

type CatalogPrice = { code: PlanCode; priceCentimos: number; calendarMonths: number; fixedDiscountPercent: number };
const maxBasePriceCentimos = 750599937895082; // CatalogPriceChange in memberships.openapi.yaml.

export function catalogPricePreview(plans: CatalogPrice[], selected: BasePlan, draft: string) {
  const amount = parseSoles(draft);
  if (amount === null || amount < 1 || amount > maxBasePriceCentimos) return null;
  return plans.filter(({ code }) => code === selected ||
    (selected === 'monthly' && (code === 'quarterly' || code === 'annual')))
    .map(({ code, calendarMonths, fixedDiscountPercent, priceCentimos }) => ({
      code, fixedDiscountPercent, previousCentimos: priceCentimos,
      nextCentimos: salePrice({
        listPriceCentimos: code === selected ? amount : amount * calendarMonths, fixedDiscountPercent
      }, 0)
    }));
}

/** The staff access key in a link's fragment. */
export const accessToken = (hash: string) => /^#([0-9a-f]{32}\.[0-9a-f]{64})$/.exec(hash)?.[1] ?? null;

export function oldestUnpaid<T extends Period>(periods: T[]): T | undefined {
  return periods.filter(period => period.balanceCentimos > 0).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
}
/** End of the last unfinished period: a new sale starts there. Null when the member has none. */
export function currentPeriodEnd(periods: Period[]): string | null {
  return periods.filter(period => period.status === 'active' || period.status === 'scheduled')
    .map(period => period.endDateExclusive).sort().at(-1) ?? null;
}

const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
export const limaDate = (now = Date.now()) => calendar.format(now);

const conflicts: Partial<Record<Task, string>> = {
  register: 'Este DNI ya está registrado. Busca al socio.',
  activate: 'No se creó el código. Es posible que el socio ya tenga contraseña.',
  sell: 'No se vendió. El precio o los planes del socio cambiaron. Busca al socio otra vez.',
  endPromotion: 'Esta promoción ya había terminado.',
  charge: 'No se registró el cobro. Revisa que la caja de hoy esté abierta y sin contar, que el monto no supere la deuda y que el número de operación no se haya usado.',
  cancelPlan: 'No se canceló. Este plan ya estaba cancelado.',
  reversePayment: 'No se anuló. El cobro ya estaba anulado, o la caja de ese día está contada y falta cerrarla.',
  createStaff: 'No se creó la cuenta porque tu sesión cambió. Inicia sesión otra vez.',
  deactivateStaff: 'No se desactivó porque la cuenta ya había cambiado. La lista ya está actualizada.',
  reactivateStaff: 'No se reactivó porque la cuenta ya había cambiado. La lista ya está actualizada.',
  staffAccess: 'No se creó el QR porque la cuenta o tu sesión cambió. Recarga la página.',
  openCash: 'No se abrió la caja. La de hoy ya existe, o falta cerrar la de un día anterior.',
  closeCash: 'No se cerró la caja. Ese día ya está cerrado, o falta explicar la diferencia.',
  scan: 'No se aceptó este QR. Puede estar usado o vencido: pide un QR nuevo. Si vuelve a fallar, busca al socio por DNI y revisa su plan y su deuda.',
  enter: 'No puede entrar. No tiene un plan vigente, tiene deuda vencida, ya entró hoy o ya usó sus 3 días del plan Viajero esta semana.',
  assignTrainer: 'No se guardó. El entrenador cambió mientras tanto: revisa quién está ahora.',
  saveExercise: 'No se guardó porque otra persona cambió este ejercicio. La lista ya está actualizada: pulsa Editar para ver la versión nueva.',
  saveTemplate: 'No se guardó porque esta plantilla cambió. La lista ya está actualizada: pulsa Editar para ver la versión nueva.',
  saveRoutine: 'No se guardó porque la rutina cambió mientras la editabas. Vuelve a abrir al socio.',
  saveWorkout: 'No se guardó porque el entrenamiento cambió o sigue en curso. Búscalo otra vez.',
  photo: 'No se guardó la foto porque los datos del socio cambiaron. Busca al socio otra vez.'
};
const training: Task[] = ['loadTraining', 'saveRoutine', 'saveWorkout'];
/** Null failure means the server never answered. */
export function explain(task: Task, failure: Failure | null): string {
  if (!failure) {
    if (task === 'charge') return 'El cobro sigue sin confirmar. Si no puedes confirmarlo al reintentar, revisa el registro con Administración antes de cobrar otra vez.';
    if (task === 'cancelPlan') return 'El servidor no respondió. El plan pudo quedar cancelado: revisa su estado antes de intentarlo otra vez.';
    if (task === 'reversePayment') return 'El servidor no respondió. El cobro pudo quedar anulado: revisa los cobros del plan antes de intentarlo otra vez.';
    return task === 'enter'
      ? 'El servidor no respondió. El ingreso pudo quedar registrado. Puedes intentarlo otra vez: solo cuenta un ingreso por día.'
      : 'El servidor no respondió. Revisa la conexión y los datos antes de intentarlo otra vez.';
  }
  const { status, code } = failure;
  if (code === 'promotion_unavailable') return 'No se vendió. Esta promoción ya no se puede usar hoy. Busca al socio otra vez y elige otro precio.';
  if (code === 'promotion_new_sales_only') return 'No se vendió. Las promociones son solo para ventas nuevas y este socio ya tiene un plan. Busca al socio otra vez.';
  if (code === 'promotion_not_cheaper') return 'El precio de la promoción debe ser menor que el precio actual del plan.';
  if (code === 'duplicate_email') return 'Ya hay una cuenta con este correo.';
  if (code === 'identity_mismatch') return 'El DNI no coincide con el de esta cuenta. Revisa el número y que sea la persona correcta.';
  if (code === 'own_account') return 'No puedes desactivar tu propia cuenta. Debe hacerlo otra persona de administración.';
  if (code === 'staff_deactivated') return 'Esta cuenta está desactivada. Reactívala antes de dar acceso.';
  if (code === 'operator_required') return 'Es la única cuenta de administración con contraseña. Solo puede recuperarla quien opera el sistema.';
  if (code === 'invalid_recovery') return 'Este enlace ya se usó o venció. Pide otro a administración.';
  if (code === 'use_original_dni') return 'No hay foto para comparar. Busca al socio por DNI y pide su DNI original.';
  if (code === 'qr_unavailable') return task === 'entryQr' ? 'El ingreso con QR no está disponible. Muestra tu DNI original en recepción.' : 'El ingreso con QR no está disponible. Busca al socio por DNI y pide su DNI original.';
  if (code === 'photo_storage_unavailable') return 'Guardar fotos no está disponible. El socio puede entrar con su DNI original.';
  if (task === 'useCode' && status === 401) return 'DNI o código incorrecto. Revisa las mayúsculas o pide un código nuevo en recepción.';
  if (task === 'useCode' && status === 429) return 'Demasiados intentos fallidos. Pide un código nuevo en recepción.';
  if (status === 401 && task === 'signIn') return 'Correo o contraseña incorrectos.';
  if (status === 401 && code === 'invalid_credentials') return task === 'changePassword'
    ? 'La contraseña temporal no es correcta.' : 'La contraseña actual no es correcta.';
  if (status === 401) return 'Tu sesión terminó. Inicia sesión otra vez.';
  if (status === 429) return 'Demasiados intentos fallidos. Espera 15 minutos.';
  if (status === 403 && training.includes(task)) return 'Este socio ya no está asignado a ti. Recarga tu lista de socios.';
  if (status === 403) return 'Tu cuenta no tiene permiso para hacer esto.';
  if (status === 404 && (task === 'scan' || task === 'enter')) return 'Esta revisión de ingreso terminó. Empieza otra vez.';
  if (status === 404 && (task === 'saveExercise' || task === 'saveTemplate' || training.includes(task))) return 'No se encontró. Recarga la página e inténtalo otra vez.';
  if (status === 404) return task === 'closeCash' ? 'No se abrió caja en esa fecha.' : 'No se encontró. Busca al socio otra vez.';
  if (status === 409) return conflicts[task] ?? 'Los datos cambiaron. Cárgalos otra vez.';
  if (status === 400 && task === 'newPassword') return 'La contraseña debe tener entre 15 y 128 caracteres.';
  if (status === 400) return 'Algunos datos no son válidos. Revísalos e inténtalo otra vez.';
  return `El servidor no pudo completar la acción (error ${status}).`;
}
