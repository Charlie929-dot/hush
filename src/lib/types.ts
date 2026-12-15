export type Rule = {
  id: string;
  name: string;
  host: string;
  kind: 'site' | 'app';
  policy: 'restrict' | 'allow';
  color: string;
};

export type FocusWindow = {
  id: string;
  label: string;
  start: string;
  end: string;
};

export type ContractPayload = {
  title: string;
  owner: string;
  dailyGoalMinutes: number;
  budgetMinutes: number;
  passMinutes: number;
  gracePasses: number;
  curfew: { enabled: boolean; start: string; end: string };
  focusWindows: FocusWindow[];
  rules: Rule[];
};

export type ContractState = {
  valid: boolean;
  error: string | null;
  storedPayload: ContractPayload | null;
  payload: ContractPayload;
  signedAt: number;
  signature: string;
  hash: string;
  hashShort: string;
  keyId: string;
  fingerprint: string;
  fingerprintShort: string;
  publicKeyPem: string;
  algorithm: string;
};

export type Pass = {
  id: string;
  type: string;
  createdAt: number;
  expiresAt: number;
  minutes: number;
  contractHash: string;
  site: string;
  reason: string;
  source: string;
  signature: string;
  endedAt: number | null;
  endedReason: string | null;
  status: 'active' | 'ended' | 'expired' | 'invalidated';
  signatureValid: boolean;
  remainingMs: number;
};

export type Session = {
  id: string;
  startedAt: number;
  endedAt: number;
  plannedMinutes: number;
  focusedSeconds: number;
  status: 'completed' | 'ended_early';
  goal: string;
  sound: string;
  drifts: number;
  driftLog?: { at: number; seconds: number }[];
  seed?: boolean;
};

export type ActiveSession = {
  id: string;
  startedAt: number;
  plannedMinutes: number;
  plannedMs: number;
  elapsedMs: number;
  remainingMs: number;
  paused: boolean;
  pausedAt: number | null;
  goal: string;
  sound: string;
  drifts: number;
  driftLog: { at: number; seconds: number }[];
};

export type UrgeSource = 'calm' | 'focus' | 'home' | 'keeper';
export type UrgeOutcome = 'pending' | 'accepted' | 'resisted' | 'denied';

export type Urge = {
  id: string;
  at: number;
  trigger: string;
  note: string;
  source: UrgeSource;
  site?: string;
  verdict: 'granted' | 'denied';
  reason: string;
  outcome: UrgeOutcome;
  resolvedAt: number | null;
  passId: string | null;
  minutes: number;
  seed?: boolean;
};

export type Message = {
  id: string;
  role: 'user' | 'keeper';
  text: string;
  at: number;
  passId?: string;
  action?: 'calm' | 'none';
};

export type Task = {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
};

export type TodayStats = {
  dateKey: string;
  focusSeconds: number;
  focusMinutes: number;
  goalMinutes: number;
  budgetMinutes: number;
  grantedMinutes: number;
  remainingBudget: number;
  passesUsed: number;
  passMinutes: number;
  gracePasses: number;
  graceLeft: number;
  sessionsToday: number;
};

export type NextBoundary = {
  type: 'curfew_start' | 'curfew_end' | 'window_start' | 'window_end';
  label: string;
  at: number;
  window?: FocusWindow;
};

export type PolicyNow = {
  curfewActive: boolean;
  inWindow: FocusWindow | null;
  nextBoundary: NextBoundary | null;
  evaluation: { allowed: boolean; reason: string; message: string; minutes: number };
  activePass: Pass | null;
};

export type State = {
  now: number;
  contract: ContractState;
  today: TodayStats;
  policyNow: PolicyNow;
  activeSession: ActiveSession | null;
  activePass: Pass | null;
  sessions: Session[];
  passes: Pass[];
  urges: Urge[];
  messages: Message[];
  tasks: Task[];
  intention: string;
  streak: number;
  stats: { totalSessions: number; totalFocusSeconds: number };
};

export type Evaluation = {
  allowed: boolean;
  reason: string;
  message: string;
  minutes: number;
  curfewActive: boolean;
  curfew: { enabled: boolean; start: string; end: string };
  nextWindowEndAt: number | null;
  stats: TodayStats;
  activePass: Pass | null;
};

export type EvaluateResponse = {
  urge: Urge;
  evaluation: Evaluation;
  state: State;
};

export type VerifyResponse = {
  verified: boolean;
  checkedAt: number;
  error: string | null;
  storedOnDisk: boolean;
  hash: string;
  signature: string;
  signedAt: number;
  fingerprint: string;
  fingerprintShort: string;
  publicKeyPem: string;
  algorithm: string;
  activePayload: ContractPayload;
};

export type SoundKey = 'none' | 'rain' | 'space' | 'ember';

export type CalmSource = 'home' | 'focus' | 'keeper';
