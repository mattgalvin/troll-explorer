import { useQuery } from '@tanstack/react-query'
import { api } from './client'
import type { ImageSize } from './lightroom'

export interface PublicPhoto {
  id: string
  caption: string | null
  is_cover: boolean
  width: number | null
  height: number | null
  latitude: number | null
  longitude: number | null
}

export interface PublicImage {
  id: string
  width: number | null
  height: number | null
}

export interface PublicVisit {
  id: string
  visit_date: string
  title: string | null
  story: string | null
  author: string | null
  troll: {
    id: string
    name: string
    latitude: number
    longitude: number
    description: string | null
    country: string | null
    region: string | null
    year_built: number | null
    official_url: string | null
    status: string
  }
  photos: PublicPhoto[]
}

export interface Gallery {
  visits: {
    id: string
    visit_date: string
    title: string | null
    troll_name: string
    country: string | null
    region: string | null
    cover: PublicImage | null
  }[]
  total: number
  page: number
  pages: number
  countries: string[]
  trolls: { id: string; name: string }[]
}

export interface MapEntry {
  id: string
  name: string
  latitude: number
  longitude: number
  visit_id: string
  visit_date: string
  cover: PublicImage | null
}

export interface Preview {
  visit: PublicVisit
  state: 'draft' | 'published'
  assets: Record<string, string>
}

export const publicImageUrl = (photoId: string, size: ImageSize) =>
  `/api/public/images/${encodeURIComponent(photoId)}/${size}`

// What is published can change at any time, so each visit to a page asks again
const fresh = { retry: false, staleTime: 0, refetchOnWindowFocus: false } as const

export function useGallery(filters: Record<string, string>) {
  const query = new URLSearchParams(filters).toString()
  return useQuery({
    queryKey: ['public', 'gallery', query],
    queryFn: () => api<Gallery>(`/api/public/visits${query ? `?${query}` : ''}`),
    placeholderData: (previous) => previous,
    ...fresh,
  })
}

export function usePublicVisit(visitId: string) {
  return useQuery({
    queryKey: ['public', 'visit', visitId],
    queryFn: () => api<PublicVisit>(`/api/public/visits/${encodeURIComponent(visitId)}`),
    ...fresh,
  })
}

export function usePublicMap() {
  return useQuery({
    queryKey: ['public', 'map'],
    queryFn: () => api<MapEntry[]>('/api/public/map'),
    ...fresh,
  })
}

export function usePreview(visitId: string) {
  return useQuery({
    queryKey: ['public', 'preview', visitId],
    queryFn: () => api<Preview>(`/api/visits/${encodeURIComponent(visitId)}/preview`),
    ...fresh,
  })
}
