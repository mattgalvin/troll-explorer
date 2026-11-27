import type { Troll, TrollFields, TrollStatus } from '../api/trolls'

/** Form fields hold '' where a number has not been entered. */
export interface TrollValues extends Omit<TrollFields, 'latitude' | 'longitude' | 'year_built'> {
  latitude: number | string
  longitude: number | string
  year_built: number | string
}

export function trollValues(troll?: Troll): TrollValues {
  return {
    name: troll?.name ?? '',
    latitude: troll?.latitude ?? '',
    longitude: troll?.longitude ?? '',
    description: troll?.description ?? '',
    country: troll?.country ?? '',
    region: troll?.region ?? '',
    year_built: troll?.year_built ?? '',
    official_url: troll?.official_url ?? '',
    status: (troll?.status ?? 'unknown') as TrollStatus,
  }
}

export function toTrollFields(values: TrollValues): TrollFields {
  const {
    name,
    latitude,
    longitude,
    description,
    country,
    region,
    year_built: year,
    official_url,
    status,
  } = values
  return {
    name,
    latitude: Number(latitude),
    longitude: Number(longitude),
    description,
    country,
    region,
    year_built: year === '' ? null : Number(year),
    official_url,
    status,
  }
}

const within = (limit: number, name: string) => (value: number | string) =>
  typeof value === 'number' && Math.abs(value) <= limit
    ? null
    : `Enter a ${name} from -${limit} to ${limit}, or click the map`

export const trollRules = {
  name: (value: string) => (value.trim() ? null : 'Enter a name'),
  latitude: within(90, 'latitude'),
  longitude: within(180, 'longitude'),
  year_built: (value: number | string) =>
    value === '' || (Number.isInteger(value) && Number(value) >= 1900 && Number(value) <= 2100)
      ? null
      : 'Enter a year from 1900 to 2100',
  official_url: (value: string) =>
    !value.trim() || /^https?:\/\/\S+$/i.test(value.trim())
      ? null
      : 'Enter a web address starting with http:// or https://',
}

export const dateRule = (value: string) => (value ? null : 'Enter the visit date')
