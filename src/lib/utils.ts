export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function fmtDay(ts?: number): string {
  const d = new Date(ts || Date.now());
  return d.getMonth() + 1 + "月" + d.getDate() + "日";
}

export function fmtDateTime(ts?: number): string {
  const d = new Date(ts || Date.now());
  const pad = (value: number): string => String(value).padStart(2, "0");
  return d.getMonth() + 1 + "月" + d.getDate() + "日 " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}

export function download(text: string, name: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
