import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Account } from './account'
import { api } from './client'

export interface Connection {
  configured: boolean
  status: 'disconnected' | 'connected' | 'lapsed'
}

export interface Item {
  id: string
  name: string
}

export interface Folder {
  folder: Item | null
  path: Item[]
  folders: Item[]
  albums: Item[]
  next_offset: number | null
}

export interface Photo {
  id: string
  captured_at: string | null
  width: number | null
  height: number | null
  has_location: boolean
}

export interface PhotoPage {
  album: Item
  folder_id: string | null
  photos: Photo[]
  next_cursor: string | null
}

export type ImageSize = 'thumbnail2x' | '640' | '1280' | '2048'

export const imageUrl = (assetId: string, size: ImageSize) =>
  `/api/lightroom/assets/${encodeURIComponent(assetId)}/${size}`

// The server already retries Lightroom, and each read costs Adobe requests
const gentle = { retry: false, refetchOnWindowFocus: false, staleTime: 60_000 } as const

export function useConnection() {
  return useQuery({
    queryKey: ['lightroom-state'],
    queryFn: () => api<Connection>('/api/lightroom/connection'),
  })
}

export function useDisconnect(account: Account) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api<void>('/api/lightroom/connection', { method: 'DELETE', csrfToken: account.csrf_token }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['lightroom'] })
      return queryClient.invalidateQueries({ queryKey: ['lightroom-state'] })
    },
  })
}

const folderPath = (folderId: string | undefined) =>
  folderId ? `/api/lightroom/folders/${encodeURIComponent(folderId)}` : '/api/lightroom/folders'

/** Without an ID the server chooses the troll folder. */
export function useFolder(folderId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ['lightroom', 'folder', folderId ?? null],
    queryFn: ({ pageParam }) => api<Folder>(`${folderPath(folderId)}?offset=${pageParam}`),
    initialPageParam: 0,
    getNextPageParam: (page) => page.next_offset,
    ...gentle,
  })
}

/** Ask the server to read the library again, then reload what is shown. */
export function useRefreshLibrary(folderId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<Folder>(`${folderPath(folderId)}?refresh=true`),
    onSuccess: () => queryClient.resetQueries({ queryKey: ['lightroom'] }),
  })
}

export function useAlbumPhotos(albumId: string) {
  return useInfiniteQuery({
    queryKey: ['lightroom', 'album', albumId],
    queryFn: ({ pageParam }) => {
      const query = pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''
      return api<PhotoPage>(`/api/lightroom/albums/${encodeURIComponent(albumId)}/photos${query}`)
    },
    initialPageParam: '',
    getNextPageParam: (page) => page.next_cursor,
    ...gentle,
  })
}
