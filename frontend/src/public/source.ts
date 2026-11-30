import { useQuery } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import type { ImageSize } from '../api/lightroom'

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

export interface GalleryEntry {
  id: string
  visit_date: string
  title: string | null
  troll_name: string
  country: string | null
  region: string | null
  cover: PublicImage | null
}

export interface Gallery {
  visits: GalleryEntry[]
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

export interface MapSettings {
  map_tile_url: string
  map_attribution: string
}

/** The gallery's choices as they appear in the page address. */
export interface GalleryFilters {
  country?: string
  troll?: string
  page?: string
}

/**
 * Where the public pages get their content. The application asks its server; the static
 * site reads files.
 */
export interface PublicSource {
  gallery: (filters: GalleryFilters) => Promise<Gallery>
  visit: (visitId: string) => Promise<PublicVisit>
  map: () => Promise<MapEntry[]>
  mapSettings: () => Promise<MapSettings>
  imageUrl: (photoId: string, size: ImageSize) => string
}

export const PublicSourceContext = createContext<PublicSource | null>(null)

export function usePublicSource() {
  const source = useContext(PublicSourceContext)
  if (!source) throw new Error('No source of public content has been provided')
  return source
}

// What is published can change at any time, so each visit to a page asks again
export const fresh = { retry: false, staleTime: 0, refetchOnWindowFocus: false } as const

export function useGallery(filters: GalleryFilters) {
  const source = usePublicSource()
  return useQuery({
    queryKey: ['public', 'gallery', filters],
    queryFn: () => source.gallery(filters),
    placeholderData: (previous) => previous,
    ...fresh,
  })
}

export function usePublicVisit(visitId: string) {
  const source = usePublicSource()
  return useQuery({
    queryKey: ['public', 'visit', visitId],
    queryFn: () => source.visit(visitId),
    ...fresh,
  })
}

export function usePublicMap() {
  const source = usePublicSource()
  return useQuery({ queryKey: ['public', 'map'], queryFn: () => source.map(), ...fresh })
}

export function useMapSettings() {
  const source = usePublicSource()
  return useQuery({
    queryKey: ['config'],
    queryFn: () => source.mapSettings(),
    staleTime: Infinity,
  })
}
