import type { ApiErrorCode } from '../../../contracts/index.js';

/** Errores de negocio del módulo. La capa HTTP los traduce a estados y conserva su `code`. */
export abstract class FamiliesError extends Error {
  abstract readonly code: ApiErrorCode;
}

/**
 * La familia no existe o el usuario no es miembro activo. Es el mismo error en los dos casos:
 * así la API no revela qué familias existen.
 */
export class FamilyNotFoundError extends FamiliesError {
  readonly code = 'family_not_found';
  constructor() {
    super('No encontramos esa familia');
  }
}

export class MemberNotFoundError extends FamiliesError {
  readonly code = 'member_not_found';
  constructor() {
    super('No encontramos ese miembro en la familia');
  }
}

/** Es miembro de la familia, pero la acción es solo para admins. */
export class NotFamilyAdminError extends FamiliesError {
  readonly code = 'not_family_admin';
  constructor() {
    super('Solo un admin de la familia puede hacer esto');
  }
}

export class AdminRequiresAccountError extends FamiliesError {
  readonly code = 'admin_requires_account';
  constructor() {
    super('Un miembro sin cuenta no puede ser admin: primero tiene que aceptar una invitación');
  }
}

export class LastAdminError extends FamiliesError {
  readonly code = 'last_admin';
  constructor() {
    super('La familia necesita al menos un admin activo: nombra a otro antes de este cambio');
  }
}

/** El access token sigue siendo válido, pero la cuenta se borró. */
export class AccountNotFoundError extends FamiliesError {
  readonly code = 'account_not_found';
  constructor() {
    super('Tu cuenta ya no existe. Vuelve a iniciar sesión.');
  }
}

export class MemberHasAccountError extends FamiliesError {
  readonly code = 'member_has_account';
  constructor() {
    super('Este miembro ya tiene cuenta: no hace falta invitarlo');
  }
}

export class MemberInactiveError extends FamiliesError {
  readonly code = 'member_inactive';
  constructor() {
    super('Este miembro está dado de baja: reactívalo antes de invitarlo');
  }
}

/** El token no existe, se reemplazó por otro más reciente o su miembro se dio de baja. */
export class InviteNotFoundError extends FamiliesError {
  readonly code = 'invite_not_found';
  constructor() {
    super('Esta invitación no es válida. Pide una nueva a un admin de la familia.');
  }
}

export class InviteExpiredError extends FamiliesError {
  readonly code = 'invite_expired';
  constructor() {
    super('Esta invitación caducó. Pide una nueva a un admin de la familia.');
  }
}

export class InviteAlreadyUsedError extends FamiliesError {
  readonly code = 'invite_already_used';
  constructor() {
    super('Esta invitación ya se usó: el perfil ya tiene una cuenta enlazada');
  }
}

export class AlreadyMemberError extends FamiliesError {
  readonly code = 'already_member';
  constructor() {
    super('Ya tienes un perfil en esta familia');
  }
}
