import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, api } from './client'

export interface Account {
  email: string
  display_name: string | null
  csrf_token: string
}

const key = ['account']

/** The signed-in owner, or null when signed out. */
export function useAccount() {
  return useQuery({
    queryKey: key,
    queryFn: async (): Promise<Account | null> => {
      try {
        return await api<Account>('/api/me')
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }
    },
  })
}

/** A 401 means the session ended, so show the signed-out application. */
function useSessionEndHandler() {
  const queryClient = useQueryClient()
  return (error: Error) => {
    if (error instanceof ApiError && error.status === 401) queryClient.setQueryData(key, null)
  }
}

export function useSignOut(account: Account) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST', csrfToken: account.csrf_token }),
    onSuccess: () => queryClient.setQueryData(key, null),
    onError: useSessionEndHandler(),
  })
}

export function useSaveDisplayName(account: Account) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (displayName: string) =>
      api<Account>('/api/me', {
        method: 'PATCH',
        body: { display_name: displayName },
        csrfToken: account.csrf_token,
      }),
    onSuccess: (saved) => queryClient.setQueryData(key, saved),
    onError: useSessionEndHandler(),
  })
}
