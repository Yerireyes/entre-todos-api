/**
 * Errores de negocio del módulo. El filtro global los traduce a estados y conserva su `code`.
 * `FamilyNotFoundError` es compartido: vive en `application/errors.ts`.
 */
import { BusinessError } from '../../../application/errors.js';

/** Es miembro de la familia, pero la acción es solo para admins. */
export class NotFamilyAdminError extends BusinessError {
  readonly code = 'not_family_admin';
  constructor() {
    super('Solo un admin de la familia puede hacer esto');
  }
}

export class AdminRequiresAccountError extends BusinessError {
  readonly code = 'admin_requires_account';
  constructor() {
    super('Un miembro sin cuenta no puede ser admin: primero tiene que aceptar una invitación');
  }
}

/**
 * El cambio programado ya está en vigor, pero el worker aún no cerró el periodo anterior ni lo
 * aplicó (tarda hasta una hora tras el cambio de periodo). Hasta entonces no se puede tocar.
 */
export class PeriodChangeInProgressError extends BusinessError {
  readonly code = 'period_change_in_progress';
  constructor() {
    super('Se está aplicando el cambio de periodo programado: inténtalo de nuevo en unos minutos');
  }
}

export class LastAdminError extends BusinessError {
  readonly code = 'last_admin';
  constructor() {
    super('La familia necesita al menos un admin activo: nombra a otro antes de este cambio');
  }
}

/** El access token sigue siendo válido, pero la cuenta se borró. */
export class AccountNotFoundError extends BusinessError {
  readonly code = 'account_not_found';
  constructor() {
    super('Tu cuenta ya no existe. Vuelve a iniciar sesión.');
  }
}

export class MemberHasAccountError extends BusinessError {
  readonly code = 'member_has_account';
  constructor() {
    super('Este miembro ya tiene cuenta: no hace falta invitarlo');
  }
}

export class MemberInactiveError extends BusinessError {
  readonly code = 'member_inactive';
  constructor() {
    super('Este miembro está dado de baja: reactívalo antes de invitarlo');
  }
}

/** El token no existe, se reemplazó por otro más reciente o su miembro se dio de baja. */
export class InviteNotFoundError extends BusinessError {
  readonly code = 'invite_not_found';
  constructor() {
    super('Esta invitación no es válida. Pide una nueva a un admin de la familia.');
  }
}

export class InviteExpiredError extends BusinessError {
  readonly code = 'invite_expired';
  constructor() {
    super('Esta invitación caducó. Pide una nueva a un admin de la familia.');
  }
}

export class InviteAlreadyUsedError extends BusinessError {
  readonly code = 'invite_already_used';
  constructor() {
    super('Esta invitación ya se usó: el perfil ya tiene una cuenta enlazada');
  }
}

export class AlreadyMemberError extends BusinessError {
  readonly code = 'already_member';
  constructor() {
    super('Ya tienes un perfil en esta familia');
  }
}
