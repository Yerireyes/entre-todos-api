import 'reflect-metadata';
import { afterAll } from 'vitest';
import { closeOwnerDb } from './app.js';

// Se ejecuta en cada archivo de test: cierra la conexión de `ownerDb()` si se abrió.
afterAll(closeOwnerDb);
