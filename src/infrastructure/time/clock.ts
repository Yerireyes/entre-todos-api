/** Fuente de la hora actual. Los servicios la reciben inyectada para poder probarlos con un reloj fijo. */
export abstract class Clock {
  abstract now(): Date;
}

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
