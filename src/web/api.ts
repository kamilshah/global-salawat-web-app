export interface Group { id: string; name: string; role: 'admin' | 'member'; total: number; invite: string | null }
export interface Totals { mine: number; global: number; groups: Group[] }
export interface Entry { id: string; n: number; day: string; groupName: string | null }
export interface Member { userId: string; name: string; role: string; total: number; lastDay: string | null }

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(path, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong');
  return data as T;
}

export const format = (n: number) => n.toLocaleString('en-GB');
