// Entry points. build.mjs turns each export into a top-level function Apps Script can see.
export { doPost } from './api';
export { cleanClientIds, onEdit, setupIds } from './ids';
