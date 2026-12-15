import type {
  ContractPayload,
  EvaluateResponse,
  Pass,
  State,
  Urge,
  VerifyResponse,
} from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new Error('无法连接本地守约人服务，请确认 hush 服务正在运行。');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `请求失败（${res.status}）`;
    throw new Error(message);
  }
  return data as T;
}

const post = <T,>(path: string, body: unknown = {}) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) });

export type SignContractResponse = State;

export const api = {
  getState: () => request<State>('/api/state'),
  signContract: (payload: ContractPayload) => post<State>('/api/contract', { payload }),
  verifyContract: () => post<{ verify: VerifyResponse; state: State }>('/api/contract/verify'),
  addTask: (text: string) => post<{ state: State }>('/api/tasks', { text }),
  updateTask: (id: string, patch: { done?: boolean; text?: string }) =>
    request<{ state: State }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  removeTask: (id: string) =>
    request<{ state: State }>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  setIntention: (text: string) => post<{ state: State }>('/api/intention', { text }),
  startSession: (payload: { minutes: number; goal: string; sound: string }) =>
    post<{ state: State }>('/api/sessions/start', payload),
  sessionAction: (action: 'pause' | 'resume' | 'complete' | 'abandon' | 'drift', extra: Record<string, unknown> = {}) =>
    post<{ state: State }>('/api/sessions/action', { action, ...extra }),
  evaluateUrge: (payload: { trigger: string; note?: string; source: string; site?: string }) =>
    post<EvaluateResponse>('/api/urges/evaluate', payload),
  decideUrge: (id: string, accept: boolean) =>
    post<{ verdict: string; urge: Urge; pass?: Pass | null; evaluation?: unknown; state: State }>(
      `/api/urges/${encodeURIComponent(id)}/decision`,
      { accept }
    ),
  endPass: (id: string) => post<{ state: State }>(`/api/passes/${encodeURIComponent(id)}/end`),
  keeperChat: (text: string) => post<{ state: State }>('/api/keeper/chat', { text }),
  reset: () => post<{ state: State }>('/api/reset'),
};
