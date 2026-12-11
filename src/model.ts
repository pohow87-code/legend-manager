import { z } from 'zod'

const id = z.string().regex(/^[a-zA-Z0-9-]+$/)
const label = z.string().trim().min(1)
const originalLabel = z.string().refine(value => value.trim().length > 0)
const stat = z.number().int().min(0)
const rank = z.number().int().positive()
const mark = z.boolean().nullable()

const materialSchema = z.strictObject({
  id, kind: z.enum(['player', 'coach']), rawLabel: originalLabel, year: z.string(),
  name: z.string(), team: z.string(), suffix: z.string(),
  hist: mark, mileage: mark, sourceRefs: z.array(z.string()),
})
const legendSchema = z.strictObject({
  id, name: originalLabel, team: originalLabel, position: z.string(), scout: z.boolean(),
  sourceRefs: z.array(z.string()), materials: z.array(materialSchema),
})
export const batterEditSchema = z.strictObject({
  name: originalLabel, team: originalLabel, position: originalLabel, contact: stat,
  power: stat, eye: stat, speed: stat, fielding: stat, positionRank: rank, overallRank: rank,
})
const batterSchema = z.strictObject({
  id, sourceRef: z.string(), original: batterEditSchema.extend({ core: stat, total: stat }),
  edited: batterEditSchema.optional(),
})
export const pitcherEditSchema = z.strictObject({ tier: originalLabel, relation: originalLabel, order: rank })
const pitcherSchema = z.strictObject({
  id, sourceRef: z.string(), original: pitcherEditSchema, edited: pitcherEditSchema.optional(),
})
const personalStatus = z.strictObject({ acquired: z.boolean(), owned: z.record(id, z.boolean()) })
const versions = { seedVersion: label, schemaVersion: z.literal(1) }
export const gameSchema = z.strictObject({
  seedVersion: label, legends: z.array(legendSchema), batters: z.array(batterSchema), pitchers: z.array(pitcherSchema),
})
const snapshotSchema = z.strictObject({
  ...versions, format: z.literal('legend-manager-backup'),
  legends: z.array(legendSchema.extend({ acquired: z.boolean(), materials: z.array(materialSchema.extend({ owned: z.boolean() })) })),
  batters: z.array(batterSchema), pitchers: z.array(pitcherSchema),
  settings: z.strictObject({ hideAcquired: z.boolean() }),
}).superRefine((value, ctx) => {
  const ids = [
    ...value.legends.flatMap(legend => [legend.id, ...legend.materials.map(material => material.id)]),
    ...value.batters.map(card => card.id), ...value.pitchers.map(row => row.id),
  ]
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: '중복된 식별자가 있습니다.' })
})
const personalSchema = z.strictObject({
  ...versions, format: z.literal('legend-manager-personal-seed'),
  states: z.record(id, personalStatus),
})
export type Game = z.infer<typeof gameSchema>
export type Snapshot = z.infer<typeof snapshotSchema>
export type Legend = Snapshot['legends'][number]
export type Material = Legend['materials'][number]
export type Batter = Snapshot['batters'][number]
export type Pitcher = Snapshot['pitchers'][number]
export type BatterEdit = z.infer<typeof batterEditSchema>
export type PitcherEdit = z.infer<typeof pitcherEditSchema>

export function initialSnapshot(game: Game): Snapshot {
  return {
    format: 'legend-manager-backup', schemaVersion: 1, seedVersion: game.seedVersion,
    legends: game.legends.map(legend => ({
      ...legend, acquired: false, materials: legend.materials.map(material => ({ ...material, owned: false })),
    })),
    batters: game.batters, pitchers: game.pitchers, settings: { hideAcquired: false },
  }
}

export function importSnapshot(value: unknown, current: Snapshot, game: Game): Snapshot {
  const backup = snapshotSchema.safeParse(value)
  if (backup.success) return backup.data
  const seed = personalSchema.safeParse(value)
  if (!seed.success) throw new Error('지원하는 JSON 형식이 아니거나 데이터가 손상되었습니다.')
  if (seed.data.seedVersion !== game.seedVersion) throw new Error('이 개인 초기 파일의 기본 데이터 버전이 다릅니다.')
  const known = new Map(game.legends.map(legend => [legend.id, legend]))
  for (const [legendId, status] of Object.entries(seed.data.states)) {
    const original = known.get(legendId)
    if (!original || Object.keys(status.owned).length !== original.materials.length ||
        original.materials.some(material => !Object.hasOwn(status.owned, material.id))) {
      throw new Error('개인 초기 파일의 레전드 또는 재료 식별자가 올바르지 않습니다.')
    }
  }
  return {
    ...current,
    legends: current.legends.map(legend => {
      if (!known.has(legend.id)) return legend
      const status = seed.data.states[legend.id]
      const originalIds = new Set(known.get(legend.id)?.materials.map(material => material.id))
      return {
        ...legend, acquired: status?.acquired ?? false,
        materials: legend.materials.map(material => originalIds.has(material.id)
          ? { ...material, owned: status?.owned[material.id] ?? false }
          : material),
      }
    }),
  }
}

export const storageKey = 'legend-manager:' + import.meta.env.BASE_URL
export function loadSnapshot(): Snapshot | null {
  const stored = localStorage.getItem(storageKey)
  return stored ? snapshotSchema.parse(JSON.parse(stored)) : null
}

export function saveSnapshot(data: Snapshot) {
  localStorage.setItem(storageKey, JSON.stringify(snapshotSchema.parse(data)))
}

export function scores(edit: BatterEdit) {
  const core = edit.contact + edit.power + edit.eye
  return { core, total: core + edit.speed + edit.fielding }
}

export function percent(legend: Legend) {
  return legend.materials.length
    ? legend.materials.filter(material => material.owned).length / legend.materials.length
    : -1
}
const normalized = (text: string) => text.replace(/\s/g, '').toLowerCase()
export function matches(text: string, query: string) {
  return normalized(text).includes(normalized(query))
}

export function blankMaterial(): Material {
  return { id: crypto.randomUUID(), kind: 'player', rawLabel: '', year: '', name: '',
    team: '', suffix: '', hist: null, mileage: null, owned: false, sourceRefs: [] }
}
export function blankLegend(): Legend {
  return { id: crypto.randomUUID(), team: '', position: '', name: '', scout: false, acquired: false, materials: [], sourceRefs: [] }
}
