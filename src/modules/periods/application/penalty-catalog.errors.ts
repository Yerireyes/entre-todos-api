/** Errores del catálogo de penitencias y de las reglas. El filtro global los traduce. */
import { BusinessError } from '../../../application/errors.js';

/** La penitencia no existe o es de otra familia. */
export class PenaltyNotFoundError extends BusinessError {
  readonly code = 'penalty_not_found';
  constructor() {
    super('No encontramos esa penitencia en la familia');
  }
}

export class PenaltyNameTakenError extends BusinessError {
  readonly code = 'penalty_name_taken';
  constructor() {
    super('Ya hay una penitencia con ese nombre en la familia');
  }
}

/** La regla no existe o es de otra familia. */
export class PenaltyRuleNotFoundError extends BusinessError {
  readonly code = 'penalty_rule_not_found';
  constructor() {
    super('No encontramos esa regla en la familia');
  }
}

/** El cambio deja la regla en una combinación imposible (ver `changePenaltyRule`). */
export class InvalidPenaltyRuleError extends BusinessError {
  readonly code = 'invalid_penalty_rule';
  constructor() {
    super(
      'Una regla de periodos seguidos no lleva ventana, y una por ventana necesita una ventana ' +
        'de al menos los incumplimientos',
    );
  }
}
