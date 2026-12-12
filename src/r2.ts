import { z } from 'zod'

const text = z.string()
const nonblank = text.min(1)
const integer = z.number().int().nonnegative()
export const statsSchema = z.tuple([integer, integer, integer, integer, integer])
export type Stats = z.infer<typeof statsSchema>
const key = text.regex(/^[a-zA-Z0-9-]+$/)
const positions = z.array(nonblank)
const pitch = z.strictObject({ name: nonblank, grade: text.nullable() })
const entry = z.strictObject({
  kind: z.enum(['history', 'mileage']), status: z.enum(['candidate', 'confirmed', 'conflict']),
  player: nonblank, year: integer, team: text.nullable(), teamKey: text.nullable().optional(), condition: text.nullable(),
  weekday: text.nullable(), round: text.nullable(), target: nonblank,
})
const sniper = z.strictObject({ materialKey: nonblank, entries: z.array(entry) })
const profile = z.strictObject({
  alias: text, team: nonblank, role: z.enum(['HITTER', 'PITCHER']), positions,
  base: statsSchema, rating: z.number().nullable(), ratingDate: text.nullable(),
  pitches: z.array(pitch), snipers: z.record(key, sniper),
})
export const externalSchema = z.strictObject({
  format: z.literal('legend-manager-external'), schemaVersion: z.literal(2),
  source: z.literal('컴프야펀'), legends: z.record(key, profile), batterLinks: z.record(key, key),
}).superRefine((data, ctx) => {
  for (const link of Object.values(data.batterLinks)) {
    if (data.legends[link]?.role !== 'HITTER') ctx.addIssue({ code: 'custom', message: '타자 연결을 확인하세요.' })
  }
})
export const overridesSchema = z.strictObject({
  alias: text.optional(), role: z.enum(['HITTER', 'PITCHER']).optional(),
  base: statsSchema.optional(), maximum: statsSchema.optional(),
  rating: z.number().nullable().optional(), pitches: z.array(pitch).optional(),
  image: text.regex(/^data:image\/(?:png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/).max(360_000).optional(),
  linkedId: key.nullable().optional(),
})
export const r2Schema = z.strictObject({
  external: externalSchema.optional(),
  overrides: z.record(key, overridesSchema),
  batterLinks: z.record(key, key.nullable()),
})
export type R2 = z.infer<typeof r2Schema>
export type Override = z.infer<typeof overridesSchema>
export type Entry = z.infer<typeof entry>

export function normalize(value: string) { return value.replace(/\s/g, '').toLowerCase() }
export function recipeKey(item: {kind: string, name: string, suffix: string, year: string, team: string}) {
  return [item.kind, item.name, item.suffix, item.year].map(normalize).join('|')
}
export function getInfo(r2: R2, id: string) {
  const edit = r2.overrides[id]
  const linked = edit?.linkedId === undefined ? id : edit.linkedId
  const profile = linked ? r2.external?.legends[linked] : undefined
  return {
    role: edit?.role ?? profile?.role, alias: edit?.alias ?? profile?.alias,
    positions: profile?.positions ?? [], team: profile?.team,
    base: edit?.base ?? profile?.base, maximum: edit?.maximum,
    rating: edit?.rating === undefined ? profile?.rating : edit.rating,
    ratingDate: edit?.rating === undefined ? profile?.ratingDate : null,
    ratingSource: edit?.rating === undefined ? '컴프야펀' : '사용자',
    pitches: edit?.pitches ?? profile?.pitches ?? [], image: edit?.image,
    snipers: linked === id ? profile?.snipers : undefined,
  }
}
export function linkedBatter(r2: R2, rowId: string) {
  const local = r2.batterLinks[rowId]
  return local === undefined ? r2.external?.batterLinks[rowId] : local ?? undefined
}
export function sum(input: Stats) { return input.reduce((total, value) => total + value, 0) }
export function ovr(input: Stats) { return (sum(input) / input.length).toFixed(1) }
