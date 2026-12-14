// Chooses where data lives:
//   demo mode  -> store-local.js  (this browser only)
//   online     -> store-remote.js (Supabase, shared by teachers and parents)
// Both files have the same function names, so app.js does not care which one runs.

import * as local from './store-local.js';
import * as remote from './store-remote.js';
import { isDemo } from './config.js';
import { validateSession } from './validate.js';

const impl = () => (isDemo() ? local : remote);
const call = (name) => (...args) => impl()[name](...args);

export const listHalaqat = call('listHalaqat');
export const getHalaqa = call('getHalaqa');
export const saveHalaqa = call('saveHalaqa');
export const deleteHalaqa = call('deleteHalaqa');
export const listStudents = call('listStudents');
export const getStudent = call('getStudent');
export const saveStudent = call('saveStudent');
export const deleteStudent = call('deleteStudent');
export const moveStudent = call('moveStudent');
export const listSessionsForStudent = call('listSessionsForStudent');
export const listSessionsForHalaqa = call('listSessionsForHalaqa');
// Last guard: wrong numbers never reach the database or the offline outbox, whoever calls this.
// (The record form checks first with the halaqa's program, to point at the field.)
export const saveSession = async (s, rules) => {
  const program = rules?.program || ((s.parts || []).some((p) => p.lesson != null) ? 'qaida' : 'hifz');
  const problem = validateSession(s, { program, qaidaLessons: rules?.qaidaLessons || 60, qaidaStart: rules?.qaidaStart || 1 });
  if (problem) throw new Error(problem.error);
  return impl().saveSession(s);
};
export const deleteSession = call('deleteSession');
export const getParentView = call('getParentView');
export const listAttendance = call('listAttendance');
export const setAttendance = call('setAttendance');
export const clearAttendance = call('clearAttendance');
export const listAttendanceForStudent = call('listAttendanceForStudent');
export const listAttendanceForHalaqa = call('listAttendanceForHalaqa');
export const parentAck = call('parentAck');
export const resetParentLink = call('resetParentLink');
export const setLinkClosed = call('setLinkClosed');
export const studentGuardians = call('studentGuardians');
export const unlinkParent = call('unlinkParent');
export const lastSeen = call('lastSeen');
export const pushSubscribe = call('pushSubscribe');
export const notifyParent = call('notifyParent');
export const pendingCount = (...a) => impl().pendingCount(...a);
export const flushOutbox = call('flushOutbox');
export const stuckItems = (...a) => impl().stuckItems(...a);
export const removeStuck = (...a) => impl().removeStuck(...a);

// Demo-only helpers
export const exportAll = (...a) => local.exportAll(...a);
export const importAll = (...a) => local.importAll(...a);
export const resetAll = (...a) => local.resetAll(...a);
export const loadSample = (...a) => local.loadSample(...a);

// Online-only helpers (accounts and schools)
export const account = remote;
