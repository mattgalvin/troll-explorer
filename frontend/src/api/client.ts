export class ApiError extends Error {
  constructor(
    public status: number,
    /** The server's machine-readable reason, when it sends one */
    public code?: string,
    detail?: string,
    /** The whole problem report */
    public data?: Record<string, unknown>,
  ) {
    super(detail ?? `Request failed with HTTP ${status}`)
  }
}

interface Options {
  method?: 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  csrfToken?: string
}

export async function api<T>(path: string, { method, body, csrfToken }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken
  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as Record<string, unknown>
    const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
    throw new ApiError(response.status, text(problem.code), text(problem.detail), problem)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}
