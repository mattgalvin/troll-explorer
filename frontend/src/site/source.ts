import { ApiError, api } from '../api/client'
import type { ImageSize } from '../api/lightroom'
import type {
  Gallery,
  GalleryEntry,
  GalleryFilters,
  MapEntry,
  MapSettings,
  PublicSource,
  PublicVisit,
} from '../public/source'

export const PAGE_SIZE = 24

/** data/gallery.json: every published visit, in the owner's troll order. */
export interface SiteGallery {
  visits: (GalleryEntry & { troll_id: string })[]
  countries: string[]
  trolls: Gallery['trolls']
}

// The site holds two copies of each photo, which stand in for every size the pages ask for
const copies: Record<ImageSize, '640' | '2048'> = {
  thumbnail2x: '640',
  '640': '640',
  '1280': '2048',
  '2048': '2048',
}

/** The filtering and paging the application's server does. */
export function filterGallery(all: SiteGallery, filters: GalleryFilters): Gallery {
  const country = filters.country?.toLowerCase()
  const chosen = all.visits.filter(
    (visit) =>
      (country === undefined || (visit.country ?? '').toLowerCase() === country) &&
      (filters.troll === undefined || visit.troll_id === filters.troll),
  )
  const pages = Math.max(1, Math.ceil(chosen.length / PAGE_SIZE))
  const asked = Math.floor(Number(filters.page ?? 1))
  const page = asked >= 1 ? Math.min(asked, pages) : 1
  return {
    visits: chosen.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: chosen.length,
    page,
    pages,
    countries: all.countries,
    trolls: all.trolls,
  }
}

/** The public pages read from the exported files. `base` ends with a slash. */
export function siteSource(base: string): PublicSource {
  const read = <T>(name: string) => api<T>(`${base}data/${name}.json`)
  return {
    gallery: async (filters) => filterGallery(await read<SiteGallery>('gallery'), filters),
    visit: async (visitId) => {
      // Anything else cannot be a visit, and must not change which file is read
      if (!/^[A-Za-z0-9_-]+$/.test(visitId)) throw new ApiError(404)
      return read<PublicVisit>(`visits/${visitId}`)
    },
    map: () => read<MapEntry[]>('map'),
    mapSettings: () => read<MapSettings>('config'),
    imageUrl: (photoId, size) => `${base}images/${encodeURIComponent(photoId)}-${copies[size]}.jpg`,
  }
}
