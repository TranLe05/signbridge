export interface CatalogCategory {
  id: string
  slug: string
  name: string
  description: string | null
  sortOrder: number
}

export interface CatalogSign {
  id: string
  key: string
  word: string
  gloss: string
  category: CatalogCategory
  region: string
  hasRegionalVariant: boolean
  validationStatus: string
}

export interface CatalogMotion {
  id: string
  signId: string
  region: string
  skeletonVersion: string
  motionVersion: string
  assetUrl?: string | null
  assetUri: string
  clipName: string
  durationMs: number
  sampleRate: number
  entryPoseKey: string | null
  exitPoseKey: string | null
  faceTrack: boolean
  validationStatus: string
}

export interface CatalogSignDetail extends CatalogSign {
  description: string | null
  source: string
  createdAt: string
  motions: CatalogMotion[]
}

export interface CatalogPagination {
  page: number
  pageSize: number
  totalItems: number
  totalPages: number
}

export interface CatalogSignsResult {
  items: CatalogSign[]
  pagination: CatalogPagination
}

export interface CatalogSearch {
  q?: string
  category?: string
  region?: string
  page?: number
  pageSize?: number
}