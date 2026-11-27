export interface Health {
  status: string
  database: string
}

export async function fetchHealth(): Promise<Health> {
  const response = await fetch('/api/health')
  // 503 still carries a health report; anything else means the back end is unreachable
  if (!response.ok && response.status !== 503) {
    throw new Error(`Health check failed with HTTP ${response.status}`)
  }
  return (await response.json()) as Health
}
