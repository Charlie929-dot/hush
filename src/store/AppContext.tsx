import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import { ambient } from '../lib/audio';
import type { CalmSource, ContractPayload, SoundKey, State } from '../lib/types';

export type Route = '/' | '/contract' | '/insights' | '/keeper' | '/focus';

export type ToastTone = 'ink' | 'seal' | 'sage' | 'amber';
export type ToastItem = { id: string; title: string; text?: string; tone: ToastTone };
export type CalmState = { open: boolean; source: CalmSource; site?: string };
export type DriftInfo = { seconds: number; at: number } | null;

type SessionAction = 'pause' | 'resume' | 'complete' | 'abandon' | 'drift';

type AppContextValue = {
  state: State | null;
  loading: boolean;
  loadError: string | null;
  refresh: () => Promise<void>;
  now: number;
  route: Route;
  navigate: (to: Route) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  sound: SoundKey;
  setSound: (sound: SoundKey) => void;
  volume: number;
  setVolume: (volume: number) => void;
  toasts: ToastItem[];
  toast: (input: { title: string; text?: string; tone?: ToastTone }) => void;
  dismissToast: (id: string) => void;
  calm: CalmState;
  openCalm: (source: CalmSource, site?: string) => void;
  closeCalm: () => void;
  verifyOpen: boolean;
  openVerify: () => void;
  closeVerify: () => void;
  signContract: (payload: ContractPayload) => Promise<void>;
  addTask: (text: string) => Promise<void>;
  toggleTask: (id: string, done: boolean) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  setIntention: (text: string) => Promise<void>;
  startSession: (minutes: number, goal: string, sound: SoundKey) => Promise<boolean>;
  sessionAction: (action: SessionAction, extra?: Record<string, unknown>) => Promise<boolean>;
  endPass: (id: string) => Promise<void>;
  keeperChat: (text: string) => Promise<void>;
  resetData: () => Promise<void>;
  driftInfo: DriftInfo;
  dismissDrift: () => void;
};

const AppContext = createContext<AppContextValue | null>(null);

function normalizeRoute(pathname: string): Route {
  if (pathname === '/contract' || pathname === '/insights' || pathname === '/keeper' || pathname === '/focus') return pathname;
  return '/';
}

function readStored<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const value = localStorage.getItem(key) as T | null;
    if (value && allowed.includes(value)) return value;
  } catch {
    /* storage may be unavailable */
  }
  return fallback;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(() => normalizeRoute(window.location.pathname));
  const [now, setNow] = useState(() => Date.now());
  const offsetRef = useRef(0);

  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    readStored<'light' | 'dark'>('hush-theme', 'light', ['light', 'dark'])
  );
  const [sound, setSoundState] = useState<SoundKey>(() =>
    readStored<SoundKey>('hush-sound', 'none', ['none', 'rain', 'space', 'ember'])
  );
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const raw = Number(localStorage.getItem('hush-volume'));
      if (Number.isFinite(raw) && raw >= 0 && raw <= 1) return raw;
    } catch {
      /* noop */
    }
    return 0.45;
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimers = useRef<number[]>([]);
  const [calm, setCalm] = useState<CalmState>({ open: false, source: 'home' });
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [driftInfo, setDriftInfo] = useState<DriftInfo>(null);
  const driftTimer = useRef<number | null>(null);

  const applyState = useCallback((next: State) => {
    offsetRef.current = next.now - Date.now();
    setState(next);
    setNow(Date.now() + offsetRef.current);
    setLoading(false);
    setLoadError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const next = await api.getState();
      applyState(next);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '加载失败');
      setLoading(false);
    }
  }, [applyState]);

  /* initial load + SSE + safety poll */
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const next = await api.getState();
        if (alive) applyState(next);
      } catch (err) {
        if (alive) {
          setLoadError(err instanceof Error ? err.message : '加载失败');
          setLoading(false);
        }
      }
    })();

    let source: EventSource | null = null;
    let debounce = 0;
    try {
      source = new EventSource('/api/stream');
      source.addEventListener('state', () => {
        window.clearTimeout(debounce);
        debounce = window.setTimeout(() => void refresh(), 120);
      });
      source.addEventListener('hello', () => {
        /* connected */
      });
    } catch {
      /* EventSource unavailable: polling still covers us */
    }
    const poll = window.setInterval(() => void refresh(), 30000);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearTimeout(debounce);
      window.clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      source?.close();
    };
  }, [applyState, refresh]);

  /* ticking clock */
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now() + offsetRef.current), 1000);
    return () => window.clearInterval(timer);
  }, []);

  /* theme */
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('hush-theme', theme);
    } catch {
      /* noop */
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#121310' : '#F4EFE6');
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === 'light' ? 'dark' : 'light')), []);

  /* sound */
  const setSound = useCallback(
    (next: SoundKey) => {
      setSoundState(next);
      try {
        localStorage.setItem('hush-sound', next);
      } catch {
        /* noop */
      }
      ambient.setVolume(volume);
      ambient.setKind(next);
    },
    [volume]
  );

  const setVolume = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(1, next));
    setVolumeState(clamped);
    try {
      localStorage.setItem('hush-volume', String(clamped));
    } catch {
      /* noop */
    }
    ambient.setVolume(clamped);
  }, []);

  /* toasts */
  const dismissToast = useCallback((id: string) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (input: { title: string; text?: string; tone?: ToastTone }) => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((list) => [...list.slice(-3), { id, tone: input.tone || 'ink', title: input.title, text: input.text }]);
      const timer = window.setTimeout(() => {
        setToasts((list) => list.filter((t) => t.id !== id));
      }, 4600);
      toastTimers.current.push(timer);
    },
    []
  );

  useEffect(() => {
    return () => {
      for (const timer of toastTimers.current) window.clearTimeout(timer);
      if (driftTimer.current !== null) window.clearTimeout(driftTimer.current);
    };
  }, []);

  /* router */
  useEffect(() => {
    const onPop = () => setRoute(normalizeRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: Route) => {
    if (window.location.pathname !== to) window.history.pushState({}, '', to);
    setRoute(to);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openCalm = useCallback((source: CalmSource, site?: string) => {
    setCalm({ open: true, source, site });
  }, []);
  const closeCalm = useCallback(() => setCalm((c) => ({ ...c, open: false })), []);
  const openVerify = useCallback(() => setVerifyOpen(true), []);
  const closeVerify = useCallback(() => setVerifyOpen(false), []);

  const dismissDrift = useCallback(() => setDriftInfo(null), []);

  /* drift detection while a focus session is running */
  const activeRunning = Boolean(state?.activeSession && !state.activeSession.paused);
  useEffect(() => {
    if (!activeRunning) return;
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        const seconds = Math.round((Date.now() - hiddenAt) / 1000);
        hiddenAt = null;
        if (seconds >= 2) {
          void (async () => {
            try {
              const res = await api.sessionAction('drift', { seconds });
              applyState(res.state);
              setDriftInfo({ seconds, at: Date.now() });
              if (driftTimer.current !== null) window.clearTimeout(driftTimer.current);
              driftTimer.current = window.setTimeout(() => setDriftInfo(null), 9000);
              if (normalizeRoute(window.location.pathname) !== '/focus') {
                toast({ title: `你刚刚离开了 ${seconds} 秒`, text: '已记为一次分心。回来就好，继续手边的事。', tone: 'amber' });
              }
            } catch {
              /* session may have finished meanwhile */
            }
          })();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeRunning, applyState, toast]);

  /* mutations */
  const signContract = useCallback(
    async (payload: ContractPayload) => {
      const next = await api.signContract(payload);
      applyState(next);
    },
    [applyState]
  );

  const addTask = useCallback(
    async (text: string) => {
      const res = await api.addTask(text);
      applyState(res.state);
    },
    [applyState]
  );

  const toggleTask = useCallback(
    async (id: string, done: boolean) => {
      const res = await api.updateTask(id, { done });
      applyState(res.state);
    },
    [applyState]
  );

  const removeTask = useCallback(
    async (id: string) => {
      const res = await api.removeTask(id);
      applyState(res.state);
    },
    [applyState]
  );

  const setIntention = useCallback(
    async (text: string) => {
      const res = await api.setIntention(text);
      applyState(res.state);
    },
    [applyState]
  );

  const startSession = useCallback(
    async (minutes: number, goal: string, soundChoice: SoundKey) => {
      try {
        const res = await api.startSession({ minutes, goal, sound: soundChoice });
        applyState(res.state);
        if (soundChoice !== 'none') setSound(soundChoice);
        navigate('/focus');
        return true;
      } catch (err) {
        toast({ title: '无法开始专注', text: err instanceof Error ? err.message : '未知错误', tone: 'seal' });
        return false;
      }
    },
    [applyState, navigate, setSound, toast]
  );

  const sessionAction = useCallback(
    async (action: SessionAction, extra: Record<string, unknown> = {}) => {
      try {
        const res = await api.sessionAction(action, extra);
        applyState(res.state);
        return true;
      } catch (err) {
        toast({ title: '操作没有完成', text: err instanceof Error ? err.message : '未知错误', tone: 'seal' });
        return false;
      }
    },
    [applyState, toast]
  );

  const endPass = useCallback(
    async (id: string) => {
      const res = await api.endPass(id);
      applyState(res.state);
    },
    [applyState]
  );

  const keeperChat = useCallback(
    async (text: string) => {
      const res = await api.keeperChat(text);
      applyState(res.state);
    },
    [applyState]
  );

  const resetData = useCallback(async () => {
    const res = await api.reset();
    applyState(res.state);
    navigate('/');
  }, [applyState, navigate]);

  const value = useMemo<AppContextValue>(
    () => ({
      state,
      loading,
      loadError,
      refresh,
      now,
      route,
      navigate,
      theme,
      toggleTheme,
      sound,
      setSound,
      volume,
      setVolume,
      toasts,
      toast,
      dismissToast,
      calm,
      openCalm,
      closeCalm,
      verifyOpen,
      openVerify,
      closeVerify,
      signContract,
      addTask,
      toggleTask,
      removeTask,
      setIntention,
      startSession,
      sessionAction,
      endPass,
      keeperChat,
      resetData,
      driftInfo,
      dismissDrift,
    }),
    [
      state,
      loading,
      loadError,
      refresh,
      now,
      route,
      navigate,
      theme,
      toggleTheme,
      sound,
      setSound,
      volume,
      setVolume,
      toasts,
      toast,
      dismissToast,
      calm,
      openCalm,
      closeCalm,
      verifyOpen,
      openVerify,
      closeVerify,
      signContract,
      addTask,
      toggleTask,
      removeTask,
      setIntention,
      startSession,
      sessionAction,
      endPass,
      keeperChat,
      resetData,
      driftInfo,
      dismissDrift,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
