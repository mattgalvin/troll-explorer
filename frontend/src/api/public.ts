import { useQuery } from '@tanstack/react-query'
import {
  fresh,
  type Gallery,
  type MapEntry,
  type MapSettings,
  type PublicSource,
  type PublicVisit,
} from '../public/source'
import { api } from './client'

export interface Preview {
  visit: PublicVisit
  state: 'draft' | 'published'
  assets: Record<string, string>
}

/** The public pages as the running application serves them. */
export const serverSource: PublicSource = {
  gallery: (filters) => {
    const query = new URLSearchParams({ ...filters }).toString()
    return api<Gallery>(`/api/public/visits${query ? `?${query}` : ''}`)
  },
  visit: (visitId) => api<PublicVisit>(`/api/public/visits/${encodeURIComponent(visitId)}`),
  map: () => api<MapEntry[]>('/api/public/map'),
  mapSettings: () => api<MapSettings>('/api/config'),
  imageUrl: (photoId, size) => `/api/public/images/${encodeURIComponent(photoId)}/${size}`,
}

export function usePreview(visitId: string) {
  return useQuery({
    queryKey: ['public', 'preview', visitId],
    queryFn: () => api<Preview>(`/api/visits/${encodeURIComponent(visitId)}/preview`),
    ...fresh,
  })
}
