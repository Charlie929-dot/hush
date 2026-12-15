const pad = (n: number) => String(n).padStart(2, '0');

export function fmtClock(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtClockSeconds(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const WEEKDAYS_LONG = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

export function fmtDateCN(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日 · ${WEEKDAYS[d.getDay()]}`;
}

export function fmtFullDateCN(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${WEEKDAYS_LONG[d.getDay()]}`;
}

export function fmtMonthDay(ts: number): string {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function weekdayShort(ts: number): string {
  return WEEKDAYS[new Date(ts).getDay()];
}

export function dateKeyOf(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function startOfLocalDay(ts: number, offsetDays = 0): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetDays, 0, 0, 0, 0).getTime();
}

export function minutesOfDay(ts: number): number {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

export function hhmmToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function fmtCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}:${pad(m % 60)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

export function fmtCountdownLong(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} 小时 ${pad(m)} 分`;
  if (m > 0) return `${m} 分 ${pad(s)} 秒`;
  return `${s} 秒`;
}

export function fmtMinutes(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} 小时 ${rest} 分钟` : `${h} 小时`;
}

export function fmtRelative(now: number, ts: number): string {
  const diff = Math.max(0, now - ts);
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  const days = Math.floor(diff / 86400000);
  if (days === 1) return '昨天';
  if (days < 7) return `${days} 天前`;
  return fmtMonthDay(ts);
}

export function greetingFor(ts: number): { hello: string; sub: string; en: string } {
  const h = new Date(ts).getHours();
  if (h >= 5 && h < 9) return { hello: '清晨好。', sub: '趁世界还没醒，先把心放稳。', en: 'Good morning' };
  if (h >= 9 && h < 12) return { hello: '上午好。', sub: '光线正好，把最难的那件事放在前面。', en: 'Good morning' };
  if (h >= 12 && h < 14) return { hello: '中午好。', sub: '吃过饭，给自己留一段不被打断的时间。', en: 'Good noon' };
  if (h >= 14 && h < 18) return { hello: '下午好。', sub: '把注意力收回来，只做眼前这一件。', en: 'Good afternoon' };
  if (h >= 18 && h < 22) return { hello: '晚上好。', sub: '把心收回来，只做一件事。', en: 'Good evening' };
  if (h >= 22 && h < 24) return { hello: '夜深了。', sub: '把今天收好，留一点安静给自己。', en: 'Slow evening' };
  return { hello: '夜深了。', sub: '万籁俱静，适合把心放回当下。', en: 'Quiet night' };
}

export function shortHash(value: string, head = 8): string {
  if (!value) return '';
  return `${value.slice(0, head)}…`;
}

export function signaturePreview(signature: string): string {
  if (!signature) return '';
  return `${signature.slice(0, 10)}…${signature.slice(-6)}`;
}
