import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Account } from './account'
import { api } from './client'
import type { Photo } from './lightroom'
import type { Point } from './location'

export type TrollStatus = 'active' | 'damaged' | 'removed' | 'unknown'

export interface SummaryPhoto extends Photo {
  latitude: number | null
  longitude: number | null
}

export interface AlbumSummary {
  id: string
  name: string
  visit_date: string | null
  latitude: number | null
  longitude: number | null
  photos: SummaryPhoto[]
  troll_id: number | null
}

export interface TrollFields {
  name: string
  latitude: number
  longitude: number
  description: string
  country: string
  region: string
  year_built: number | null
  official_url: string
  status: TrollStatus
}

export interface VisitFields {
  visit_date: string
  title: string
  story: string
}

export interface NewVisit extends VisitFields {
  album_id: string
  photo_ids: string[]
  cover_photo_id: string | null
}

export type NewTroll = TrollFields & NewVisit

export interface Duplicate {
  id: number
  name: string
  distance_metres: number
  nearby: boolean
  similar_name: boolean
}

export interface VisitPhoto {
  id: string
  asset_id: string
  is_cover: boolean
  captured_at: string | null
  caption: string | null
  available: boolean
  width: number | null
  height: number | null
  latitude: number | null
  longitude: number | null
}

export interface Cover {
  asset_id: string
  width: number | null
  height: number | null
}

export interface Visit {
  id: string
  album_id: string
  visit_date: string
  title: string | null
  story: string | null
  state: string
  photos: VisitPhoto[]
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

export interface TrollSummary {
  id: number
  name: string
  latitude: number
  longitude: number
  country: string | null
  visited: boolean
  cover: Cover | null
  /** Whether the latest visit is published; null without a visit */
  state: 'draft' | 'published' | null
}

export interface VisitSummary {
  id: string
  troll_id: number
  troll_name: string
  country: string | null
  visit_date: string
  title: string | null
  state: 'draft' | 'published'
  cover: Cover | null
  photo_count: number
}

export interface VisitList {
  visits: VisitSummary[]
  countries: string[]
}

export interface VisitPage extends Visit {
  troll_id: number
  troll_name: string
  troll_latitude: number
  troll_longitude: number
}

export interface PhotoSelection {
  photos: { asset_id: string; caption: string }[]
  cover_asset_id: string | null
}

export function useTrolls() {
  return useQuery({ queryKey: ['trolls'], queryFn: () => api<TrollSummary[]>('/api/trolls') })
}

/** Saves the order of all the trolls. Saves made in quick succession are sent in turn. */
export function useReorderTrolls() {
  const queryClient = useQueryClient()
  return useMutation({
    scope: { id: 'troll-order' },
    mutationFn: (ids: number[]) => send<void>('/api/trolls/order', 'PUT', { troll_ids: ids }),
    onSuccess: async (_, ids) => {
      // A reading started before the save would bring the old order back
      await queryClient.cancelQueries({ queryKey: ['trolls'] })
      queryClient.setQueryData<TrollSummary[]>(['trolls'], (trolls) =>
        trolls ? ids.flatMap((id) => trolls.filter((troll) => troll.id === id)) : trolls,
      )
      // Other lists follow this order
      for (const queryKey of [['visits'], ['public']]) {
        queryClient.removeQueries({ queryKey })
      }
    },
    // The trolls may have changed since the list was read
    onError: () => queryClient.invalidateQueries({ queryKey: ['trolls'] }),
  })
}

export function useVisits(filters: Record<string, string>) {
  const query = new URLSearchParams(filters).toString()
  return useQuery({
    queryKey: ['visits', query],
    queryFn: () => api<VisitList>(`/api/visits${query ? `?${query}` : ''}`),
    placeholderData: (previous) => previous,
  })
}

const visitPath = (visitId: string) => `/api/visits/${encodeURIComponent(visitId)}`

export function useVisit(visitId: string) {
  return useQuery({
    queryKey: ['visit', visitId],
    queryFn: () => api<VisitPage>(visitPath(visitId)),
    retry: false,
  })
}

/** Writes with a current CSRF token, so a save still works after signing in again elsewhere. */
async function send<T>(path: string, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', body?: unknown) {
  const account = await api<Account>('/api/me')
  return api<T>(path, { method, body, csrfToken: account.csrf_token })
}

/** Asks which of a visit's photos are still in Lightroom. Gives their asset IDs. */
export function useMissingPhotos(visitId: string) {
  return useQuery({
    queryKey: ['lightroom', 'missing', visitId],
    queryFn: async () => {
      const visit = await send<VisitPage>(`${visitPath(visitId)}/check-photos`, 'POST')
      return visit.photos.filter((photo) => !photo.available).map((photo) => photo.asset_id)
    },
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
}

export function useDuplicateCheck() {
  return useMutation({
    mutationFn: ({ name, latitude, longitude }: NewTroll) =>
      send<Duplicate[]>('/api/trolls/duplicate-check', 'POST', { name, latitude, longitude }),
  })
}

/**
 * A change to trolls or visits. The result goes straight into the cache, so that the page
 * making the change keeps what else has been typed on it. Other copies are read again.
 */
function useChange<Input, Result>(change: (input: Input) => Promise<Result>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: change,
    onSuccess: async (result) => {
      for (const queryKey of [['troll'], ['visit'], ['visits'], ['trolls'], ['public']]) {
        queryClient.removeQueries({ queryKey, type: 'inactive' })
      }
      if (isVisitPage(result)) queryClient.setQueryData(['visit', result.id], result)
      if (isTroll(result)) queryClient.setQueryData(['troll', String(result.id)], result)
      // Not awaited: they only refresh what a page already shows
      void queryClient.invalidateQueries({ queryKey: ['public', 'preview'] })
      void queryClient.invalidateQueries({ queryKey: ['lightroom', 'missing'] })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['used-albums'] }),
        // The troll page shows its visit too, and a changed visit does not carry the troll
        isVisitPage(result) &&
          queryClient.invalidateQueries({ queryKey: ['troll', String(result.troll_id)] }),
      ])
    },
  })
}

const isVisitPage = (value: unknown): value is VisitPage =>
  typeof value === 'object' && value !== null && 'troll_id' in value
const isTroll = (value: unknown): value is Troll =>
  typeof value === 'object' && value !== null && 'visits' in value && 'name' in value

export const useAddTroll = () =>
  useChange((troll: NewTroll) => send<Troll>('/api/trolls/with-visit', 'POST', troll))

export const useAddVisit = (trollId: number) =>
  useChange((visit: NewVisit) => send<Troll>(`/api/trolls/${trollId}/visits`, 'POST', visit))

export const useUpdateTroll = (trollId: number) =>
  useChange((fields: TrollFields) => send<Troll>(`/api/trolls/${trollId}`, 'PATCH', fields))

export const useDeleteTroll = (trollId: number) =>
  useChange(() => send<void>(`/api/trolls/${trollId}`, 'DELETE'))

export const useUpdateVisit = (visitId: string) =>
  useChange((fields: VisitFields) => send<VisitPage>(visitPath(visitId), 'PATCH', fields))

export const useDeleteVisit = (visitId: string) =>
  useChange(() => send<void>(visitPath(visitId), 'DELETE'))

export const useSavePhotos = (visitId: string) =>
  useChange((selection: PhotoSelection) =>
    send<VisitPage>(`${visitPath(visitId)}/photos`, 'PUT', selection),
  )

export const useChangeAlbum = (visitId: string) =>
  useChange((albumId: string) =>
    send<VisitPage>(`${visitPath(visitId)}/album`, 'PUT', { album_id: albumId }),
  )

export const usePublish = (visitId: string) =>
  useChange(() => send<VisitPage>(`${visitPath(visitId)}/publish`, 'POST'))

export const useUnpublish = (visitId: string) =>
  useChange(() => send<VisitPage>(`${visitPath(visitId)}/unpublish`, 'POST'))

export function useSetTrollLocation(trollId: number) {
  const queryClient = useQueryClient()
  const change = useChange((place: Point) =>
    send<Troll>(`/api/trolls/${trollId}/location`, 'PUT', place),
  )
  return {
    ...change,
    mutate: (place: Point) =>
      change.mutate(place, {
        // The visit page also shows where the troll is
        onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['visit'] }),
      }),
  }
}
