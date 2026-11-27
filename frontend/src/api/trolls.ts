import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Account } from './account'
import { api } from './client'
import type { Photo } from './lightroom'

export type TrollStatus = 'active' | 'damaged' | 'removed' | 'unknown'

export interface AlbumSummary {
  id: string
  name: string
  visit_date: string | null
  latitude: number | null
  longitude: number | null
  photos: Photo[]
  troll_id: number | null
}

export interface NewTroll {
  album_id: string
  name: string
  latitude: number
  longitude: number
  description: string
  country: string
  region: string
  year_built: number | null
  official_url: string
  status: TrollStatus
  visit_date: string
  title: string
  story: string
  photo_ids: string[]
  cover_photo_id: string | null
}

export interface Duplicate {
  id: number
  name: string
  distance_metres: number
  nearby: boolean
  similar_name: boolean
}

export interface Visit {
  id: string
  visit_date: string
  title: string | null
  story: string | null
  state: string
  photos: { id: string; asset_id: string; is_cover: boolean; captured_at: string | null }[]
}

export interface Troll {
  id: number
  name: string
  latitude: number
  longitude: number
  description: string | null
  country: string | null
  region: string | null
  year_built: number | null
  official_url: string | null
  status: TrollStatus
  visits: Visit[]
}

export interface MapSettings {
  map_tile_url: string
  map_attribution: string
}

export function useMapSettings() {
  return useQuery({
    queryKey: ['config'],
    queryFn: () => api<MapSettings>('/api/config'),
    staleTime: Infinity,
  })
}

/** Album ID to troll ID for albums that already have a troll. */
export function useUsedAlbums() {
  return useQuery({
    queryKey: ['used-albums'],
    queryFn: () => api<Record<string, number>>('/api/trolls/used-albums'),
  })
}

export function useAlbumSummary(albumId: string) {
  return useQuery({
    queryKey: ['lightroom', 'summary', albumId],
    queryFn: () =>
      api<AlbumSummary>(`/api/lightroom/albums/${encodeURIComponent(albumId)}/summary`),
    retry: false,
    // The form is filled from this once; it must not change underneath the owner
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // Always start from the album as it is now
    gcTime: 0,
  })
}

export function useTroll(trollId: string) {
  return useQuery({
    queryKey: ['troll', trollId],
    queryFn: () => api<Troll>(`/api/trolls/${encodeURIComponent(trollId)}`),
    retry: false,
  })
}

/** Posts with a current CSRF token, so a save still works after signing in again elsewhere. */
async function post<T>(path: string, body: unknown): Promise<T> {
  const account = await api<Account>('/api/me')
  return api<T>(path, { method: 'POST', body, csrfToken: account.csrf_token })
}

export function useDuplicateCheck() {
  return useMutation({
    mutationFn: ({ name, latitude, longitude }: NewTroll) =>
      post<Duplicate[]>('/api/trolls/duplicate-check', { name, latitude, longitude }),
  })
}

export function useAddTroll() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (troll: NewTroll) => post<Troll>('/api/trolls/with-visit', troll),
    onSuccess: (troll) => {
      queryClient.setQueryData(['troll', String(troll.id)], troll)
      return queryClient.invalidateQueries({ queryKey: ['used-albums'] })
    },
  })
}
