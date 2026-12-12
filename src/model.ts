import { z } from 'zod'
import { externalSchema, r2Schema } from './r2'

const id = z.string().regex(/^[a-zA-Z0-9-]+$/)
const label = z.string().trim().min(1)
const originalLabel = z.string().refine(value => value.trim().length > 0)
const stat = z.number().int().min(0)
const rank = z.number().int().positive()
const mark = z.boolean().nullable()

const materialSchema = z.strictObject({
  id, kind: z.enum(['player', 'coach']), rawLabel: originalLabel, year: z.string(),
  name: z.string(), team: z.string(), suffix: z.string(),
  hist: mark, mileage: mark, sourceRefs: z.array(z.string()), grade: z.literal('플래티넘').optional(),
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
const seedVersion = { seedVersion: label }
const previousSeed = 'r1-2026-12-11'
export const gameSchema = z.strictObject({
  seedVersion: label, legends: z.array(legendSchema), batters: z.array(batterSchema), pitchers: z.array(pitcherSchema),
})
const snapshotFields = {
  ...seedVersion, format: z.literal('legend-manager-backup'),
  legends: z.array(legendSchema.extend({ acquired: z.boolean(), materials: z.array(materialSchema.extend({ owned: z.boolean() })) })),
  batters: z.array(batterSchema), pitchers: z.array(pitcherSchema),
  settings: z.strictObject({ hideAcquired: z.boolean() }),
}
const snapshotShape = z.strictObject({ ...snapshotFields, schemaVersion: z.literal(2), r2: r2Schema })
const legacySnapshot = z.strictObject({ ...snapshotFields, schemaVersion: z.literal(1) })
const snapshotSchema = snapshotShape.superRefine((value, ctx) => {
  const ids = [
    ...value.legends.flatMap(legend => [legend.id, ...legend.materials.map(material => material.id)]),
    ...value.batters.map(card => card.id), ...value.pitchers.map(row => row.id),
  ]
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: '중복된 식별자가 있습니다.' })
})
const personalSchema = z.strictObject({
  ...seedVersion, schemaVersion: z.union([z.literal(1), z.literal(2)]), format: z.literal('legend-manager-personal-seed'),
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
    format: 'legend-manager-backup', schemaVersion: 2, seedVersion: game.seedVersion,
    r2: { overrides: {}, batterLinks: {} },
    legends: game.legends.map(legend => ({
      ...legend, acquired: false, materials: legend.materials.map(material => ({ ...material, owned: false })),
    })),
    batters: game.batters, pitchers: game.pitchers, settings: { hideAcquired: false },
  }
}

function migrate(value: unknown, game: Game): Snapshot {
  const current = snapshotSchema.safeParse(value)
  if (current.success) return current.data
  const legacy = legacySnapshot.parse(value)
  const fresh = initialSnapshot(game)
  const ids = new Set(legacy.legends.map(row => row.id))
  return snapshotSchema.parse({
    ...legacy, schemaVersion: 2, seedVersion: game.seedVersion, r2: fresh.r2,
    legends: [...legacy.legends, ...fresh.legends.filter(row => row.id.startsWith('l-r2-') && !ids.has(row.id))],
  })
}

export function importSnapshot(value: unknown, current: Snapshot, game: Game): Snapshot {
  const format = typeof value === 'object' && value !== null && 'format' in value ? value.format : null
  if (format === 'legend-manager-backup') {
    try { return migrate(value, game) }
    catch { throw new Error('지원하는 JSON 형식이 아니거나 데이터가 손상되었습니다.') }
  }
  if (format === 'legend-manager-external') {
    const parsed = externalSchema.safeParse(value)
    if (!parsed.success) throw new Error('유효한 레전드 매니저 R2 외부 데이터 파일을 선택하세요.')
    const legends = new Map(game.legends.map(row => [row.id, row]))
    const rows = new Set(game.batters.map(row => row.id))
    if (Object.keys(parsed.data.legends).some(id => !legends.has(id)) ||
        Object.keys(parsed.data.batterLinks).some(id => !rows.has(id)) ||
        Object.entries(parsed.data.legends).some(([id, profile]) =>
          Object.keys(profile.snipers).some(slot => !legends.get(id)?.materials.some(material => material.id === slot)))) {
      throw new Error('이 외부 데이터 파일의 선수 또는 재료 식별자가 현재 기본 데이터와 다릅니다.')
    }
    return { ...current, r2: { ...current.r2, external: parsed.data } }
  }
  const seed = personalSchema.safeParse(value)
  if (!seed.success) throw new Error('지원하는 JSON 형식이 아니거나 데이터가 손상되었습니다.')
  if (seed.data.seedVersion !== game.seedVersion && seed.data.seedVersion !== previousSeed) throw new Error('이 개인 초기 파일의 기본 데이터 버전이 다릅니다.')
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
      if (!known.has(legend.id) || (seed.data.seedVersion === previousSeed && legend.id.startsWith('l-r2-'))) return legend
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

export const legacyStorageKey = 'legend-manager:' + import.meta.env.BASE_URL
export const storageKey = legacyStorageKey + ':v2'
export function loadSnapshot(game: Game): Snapshot | null {
  const stored = localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey)
  return stored ? migrate(JSON.parse(stored), game) : null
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
    ? legend.materials.filter(material => material.owned).length / 8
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

export function pitcherRelation(row: Pitcher, rows: Pitcher[]) {
  const relation = (row.edited ?? row.original).relation
  const hasCanonical = rows.some(other =>
    other.id !== row.id && /(?:^|[\s<>=:])임창용(?=$|[\s<>=:])/.test((other.edited ?? other.original).relation))
  if (!row.edited && row.original.tier === 'B' && hasCanonical) {
    return relation.replace(/(^|\s)임기효(?=\s|$)\s*/, '$1').trim()
  }
  return relation.replaceAll('임기효', '임창용')
}
