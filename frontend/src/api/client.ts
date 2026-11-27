export class ApiError extends Error {
  constructor(public status: number) {
    super(`Request failed with HTTP ${status}`)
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
  if (!response.ok) throw new ApiError(response.status)
  return (response.status === 204 ? undefined : await response.json()) as T
}
