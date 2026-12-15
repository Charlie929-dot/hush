import type { ActiveSession, State } from './types';

export function liveRemainingMs(now: number, stateNow: number, session: ActiveSession | null): number {
  if (!session) return 0;
  if (session.paused) return session.remainingMs;
  return Math.max(0, session.remainingMs - Math.max(0, now - stateNow));
}

export function liveElapsedMs(now: number, stateNow: number, session: ActiveSession | null): number {
  if (!session) return 0;
  if (session.paused) return session.elapsedMs;
  return Math.min(session.plannedMs, session.elapsedMs + Math.max(0, now - stateNow));
}

export function liveTodayFocusSeconds(state: State, now: number): number {
  const session = state.activeSession;
  if (!session || session.paused) return state.today.focusSeconds;
  const extra = Math.min(
    session.plannedMs - session.elapsedMs,
    Math.max(0, now - state.now)
  );
  return state.today.focusSeconds + Math.round(extra / 1000);
}

export function livePassRemaining(now: number, pass: { expiresAt: number; endedAt: number | null } | null): number {
  if (!pass || pass.endedAt) return 0;
  return Math.max(0, pass.expiresAt - now);
}
