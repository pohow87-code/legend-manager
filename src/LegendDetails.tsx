import { useState } from 'react'
import { Crosshair, ImageOff, Pencil } from 'lucide-react'
import { Modal } from './EditLegend'
import { getInfo, linkedBatter, normalize, ovr, recipeKey, statsSchema, sum, type Entry, type Override, type Stats } from './r2'
import type { Commit } from './Dashboard'
import { pitcherRelation, type Legend, type Material, type Snapshot } from './model'

export function LegendArt({ name, image }: { name: string, image?: string }) {
  return <div className="legend-art">
    {image ? <img src={image} alt={name + ' 카드'} loading="lazy" /> :
      <div className="art-placeholder"><ImageOff size={20} /><span>{name}</span></div>}
  </div>
}

export function sniperEntries(data: Snapshot, legend: Legend, material: Material): Entry[] {
  const match = getInfo(data.r2, legend.id).snipers?.[material.id]
  if (match?.materialKey !== recipeKey(material)) return []
  return match.entries.map(entry => {
    if (!entry.teamKey || !material.team.trim()) return entry
    const entered = normalize(material.team)
    const equal = normalize(entry.teamKey) === entered || (entry.team && normalize(entry.team) === entered)
    return { ...entry, status: equal ? 'confirmed' : 'conflict' }
  })
}

const roleLabels = { HITTER: '타자', PITCHER: '투수' }
const positions = { SP: '선발', RP: '계투', CP: '마무리' } as Record<string, string>
export function StatsView({ title, stats, hitter }: { title: string, stats?: Stats, hitter?: boolean }) {
  return <section className="stat-card"><h3>{title}</h3>
    {!stats ? <p className="muted">미확인</p> : <>
      <div className="stat-values">{stats.map((value, index) => <div key={index}>
        <small>{hitter ? ['정확', '파워', '선구', '주력', '수비'][index] : '능력치 ' + (index + 1)}</small><b>{value}</b>
      </div>)}</div>
      <p>{hitter && <>정파선 {stats[0] + stats[1] + stats[2]} · </>}전체 {sum(stats)} · OVR 평균 {ovr(stats)}</p>
    </>}
  </section>
}

function readStats(input: string): Stats | undefined {
  return input.trim() ? statsSchema.parse(input.split(',').map(value => value.trim() ? Number(value) : NaN)) : undefined
}

async function readImage(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 260_000) {
    throw new Error('260KB 이하 PNG, JPEG 또는 WebP 카드를 선택하세요.')
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('카드 이미지를 읽지 못했습니다.'))
    reader.readAsDataURL(file)
  })
}

function DetailEdit({ data, legend, commit, close }: { data: Snapshot, legend: Legend, commit: Commit, close: () => void }) {
  const info = getInfo(data.r2, legend.id)
  const initial = data.r2.overrides[legend.id]
  const [draft, setDraft] = useState<Override>(initial ?? {})
  const [base, setBase] = useState(initial?.base?.join(', ') ?? '')
  const [maximum, setMaximum] = useState(initial?.maximum?.join(', ') ?? '')
  const [rating, setRating] = useState(initial?.rating === null ? '미확인' : initial?.rating?.toString() ?? '')
  const [pitches, setPitches] = useState(initial?.pitches?.map(item => [item.name, item.grade].filter(Boolean).join(':')).join(', ') ?? '')
  const [error, setError] = useState('')
  const [loadingImage, setLoadingImage] = useState(false)
  return <form onSubmit={event => {
    event.preventDefault()
    try {
      const score = rating.trim() === '미확인' ? null : rating.trim() ? Number(rating) : undefined
      if (typeof score === 'number' && !Number.isFinite(score)) throw new Error('평점은 숫자 또는 미확인으로 입력하세요.')
      const value: Override = { ...draft, base: readStats(base), maximum: readStats(maximum), rating: score,
        pitches: pitches.trim() ? pitches.split(',').map(value => {
          const [name, grade] = value.trim().split(':')
          return { name: name.trim(), grade: grade?.trim() || null }
        }) : undefined }
      if (commit(current => ({ ...current, r2: { ...current.r2, overrides: { ...current.r2.overrides, [legend.id]: value } } }))) close()
      else setError('입력값을 확인하거나 저장 공간을 확보해 주세요.')
    } catch (cause) {
      setError(cause instanceof Error && cause.name !== 'ZodError' ? cause.message : '능력치는 쉼표로 구분한 0 이상의 정수 5개를 입력하세요.')
    }
  }}>
    <div className="modal-body">
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="fields">
        <label>별칭<input value={draft.alias ?? ''} placeholder={info.alias || '미등록'} onChange={e => setDraft({ ...draft, alias: e.target.value || undefined })} /></label>
        <label>선수 구분<select value={draft.role ?? ''} onChange={e => setDraft({ ...draft, role: (e.target.value || undefined) as Override['role'] })}>
          <option value="">원본 연결 사용</option><option value="HITTER">타자</option><option value="PITCHER">투수</option>
        </select></label>
        <label>외부 선수 연결<select value={draft.linkedId ?? (draft.linkedId === null ? 'off' : '')} onChange={e => setDraft({ ...draft, linkedId: e.target.value === 'off' ? null : e.target.value || undefined })}>
          <option value="">기본 연결</option><option value="off">연결 해제</option>
          {Object.entries(data.r2.external?.legends ?? {}).map(([id, profile]) =>
            <option value={id} key={id}>{data.legends.find(item => item.id === id)?.name ?? id} · {profile.team}</option>)}
        </select></label>
      </div>
      <p className="muted detail-space">능력치는 쉼표로 구분한 정수 5개를 입력합니다. 빈 칸은 원본 연결값을 사용합니다.</p>
      <div className="fields">
        <label>기본 능력치<input value={base} placeholder={info.base?.join(', ')} onChange={e => setBase(e.target.value)} /></label>
        <label>최고등급 능력치<input value={maximum} placeholder="미확인" onChange={e => setMaximum(e.target.value)} /></label>
        <label>평점 수정<input value={rating} placeholder={String(info.rating ?? '미확인')} onChange={e => setRating(e.target.value)} /></label>
        <label>구종 수정<input value={pitches} placeholder="포심:B, 커브:A" onChange={e => setPitches(e.target.value)} /></label>
        <label>카드 이미지<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => {
          const file = e.target.files?.[0]
          if (!file) return
          setLoadingImage(true)
          setError('')
          try {
            const image = await readImage(file)
            setDraft(current => ({ ...current, image }))
          } catch (cause) { setError(String(cause instanceof Error ? cause.message : cause)) }
          finally { setLoadingImage(false) }
        }} /></label>
      </div>
      {draft.image && <button type="button" className="button" onClick={() => setDraft({ ...draft, image: undefined })}>카드 이미지 제거</button>}
      <div className="detail-space">
        <h3>타자 티어 연결</h3>
        {data.batters.filter(row => linkedBatter(data.r2, row.id) === legend.id).map(row => <p key={row.id} className="muted">{row.original.name} · {row.original.position}</p>)}
        <p className="muted">타자 티어 편집에서 포지션별 연결을 변경할 수 있습니다.</p>
      </div>
    </div>
    <footer className="modal-footer"><button type="button" className="button" onClick={close}>취소</button><button className="button primary" disabled={loadingImage}>저장</button></footer>
  </form>
}

function prettyEntry(entry: Entry) {
  return [entry.kind === 'history' ? '히스토리' : '마일리지', entry.round, entry.weekday ? entry.weekday + '요일' : null,
    entry.team, entry.condition, entry.status === 'candidate' ? '후보 · 구단 대조 필요' : entry.status === 'conflict' ? '구단 불일치' : '연결 확인'].filter(Boolean).join(' · ')
}

export function LegendDetails({ id, data, commit, close, editRecipe }: {
  id: string, data: Snapshot, commit: Commit, close: () => void, editRecipe?: (legend: Legend) => void,
}) {
  const [editing, setEditing] = useState(false)
  const legend = data.legends.find(item => item.id === id)
  if (!legend) return null
  const info = getInfo(data.r2, legend.id)
  const batterRows = data.batters.filter(item => linkedBatter(data.r2, item.id) === id)
  const positionsText = [legend.position, ...info.positions].filter((pos, index, list) => pos && list.indexOf(pos) === index).join(' / ')
  const pitcherRows = data.pitchers.filter(row => pitcherRelation(row, data.pitchers).split(/[\s<>=:]+/).includes(legend.name))
  return <Modal title={legend.name + ' 상세'} onClose={close}>
    {editing ? <DetailEdit data={data} legend={legend} commit={commit} close={() => setEditing(false)} /> : <>
      <div className="modal-body">
        <div className="details-lead"><LegendArt name={legend.name} image={info.image} />
          <div><p>{legend.team}{info.role && ' · ' + roleLabels[info.role]}{positionsText && ' · ' + positionsText}</p>
            {info.alias && <p className="muted">별칭 {info.alias}</p>}
            <p>외부 평점 {info.rating ?? '미확인'} {info.rating != null && ' · ' + info.ratingSource} {info.ratingDate && ' · ' + info.ratingDate}</p>
            <button className="button" onClick={() => setEditing(true)}><Pencil size={16} />능력치·연결·이미지 편집</button>
            {editRecipe && <button className="button" onClick={() => editRecipe(legend)}>레전드·재료 편집</button>}
          </div></div>
        <StatsView title="기본 능력치" stats={info.base} hitter={info.role === 'HITTER'} />
        {info.maximum || !batterRows.length
          ? <StatsView title="최고등급 능력치" stats={info.maximum} hitter={info.role === 'HITTER'} />
          : batterRows.map(row => {
            const value = row.edited ?? row.original
            return <StatsView key={row.id} title={'최고등급 · ' + value.position}
              stats={[value.contact, value.power, value.eye, value.speed, value.fielding]} hitter />
          })}
        {info.pitches.length > 0 && <p className="detail-space">구종 {info.pitches.map(pitch => pitch.name + (pitch.grade ? ' ' + pitch.grade : '')).join(' · ')}</p>}
        {batterRows.map(row => <p key={row.id} className="muted">{row.original.position} 개인 순위 {(row.edited ?? row.original).positionRank} · 전체 {(row.edited ?? row.original).overallRank}</p>)}
        {pitcherRows.map(row => <p key={row.id} className="muted">개인 티어 {(row.edited ?? row.original).tier} · {pitcherRelation(row, data.pitchers)}</p>)}
        <h3 className="detail-space">재료 및 저격 정보</h3>
        <div className="recipe-detail">
          {legend.materials.map(item => <article key={item.id}>
            <b>{item.rawLabel}</b> · {item.kind === 'coach' ? '코치' : '선수'}{item.grade && ' · ' + item.grade} · {item.owned ? '보유' : '미보유'}
            {item.hist && <p className="muted">저장된 히스토리 표시</p>}
            {item.mileage && <p className="muted">저장된 마일리지 표시</p>}
            {sniperEntries(data, legend, item).map((entry, index) => <p key={index} className="muted">컴프야펀 · {prettyEntry(entry)}{(entry.kind === 'history' ? item.hist : item.mileage) === false && ' · 저장된 저격 상태와 다름'}</p>)}
          </article>)}
        </div>
      </div>
    </>}
  </Modal>
}

export function Snipers({ data, commit }: { data: Snapshot, commit: Commit }) {
  const [type, setType] = useState('')
  const [team, setTeam] = useState('')
  const [legendId, setLegendId] = useState('')
  const [schedule, setSchedule] = useState('')
  const [owned, setOwned] = useState('no')
  const [acquisition, setAcquisition] = useState('no')
  const [selected, setSelected] = useState<string>()
  const teams = [...new Set(data.legends.map(legend => legend.team))]
  const items = data.legends.flatMap(legend => legend.materials.flatMap(material => {
    const external = sniperEntries(data, legend, material)
    const r1 = (['history', 'mileage'] as const).filter(kind => kind === 'history' ? material.hist : material.mileage)
      .map(kind => ({ kind, label: '저장된 표시 · ' + (kind === 'history' ? '히스토리' : '마일리지'), schedule: '' }))
    return [...r1, ...external.map(entry => ({
      kind: entry.kind, label: '컴프야펀 · ' + prettyEntry(entry) +
        ((entry.kind === 'history' ? material.hist : material.mileage) === false ? ' · 저장된 저격 상태와 다름' : ''),
      schedule: [entry.round, entry.weekday ? entry.weekday + '요일' : ''].filter(Boolean).join(' · '),
    }))].map(mark => ({ legend, material, ...mark }))
  }))
  const schedules = [...new Set(items.map(item => item.schedule).filter(Boolean))]
  const filtered = items.filter(item => (!type || item.kind === type) && (!team || item.legend.team === team)
    && (!legendId || item.legend.id === legendId) && (!schedule || item.schedule === schedule)
    && (!owned || item.material.owned === (owned === 'yes'))
    && (!acquisition || item.legend.acquired === (acquisition === 'yes')))
  return <main className="shell">
    <div className="page-heading"><div><h1>저격 현황</h1><p>레전드별 저격 정보와 재료 보유 상태를 확인합니다.</p></div></div>
    <div className="filters fields">
      <label>저격 유형<select value={type} onChange={e => setType(e.target.value)}><option value="">전체</option><option value="history">히스토리</option><option value="mileage">마일리지</option></select></label>
      <label>구단<select value={team} onChange={e => { setTeam(e.target.value); setLegendId('') }}><option value="">전체 구단</option>{teams.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>대상 레전드<select value={legendId} onChange={e => setLegendId(e.target.value)}><option value="">전체 레전드</option>{data.legends.filter(item => !team || item.team === team).map(item => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
      <label>회차·일정<select value={schedule} onChange={e => setSchedule(e.target.value)}><option value="">전체</option>{schedules.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>재료 보유<select value={owned} onChange={e => setOwned(e.target.value)}><option value="no">미보유</option><option value="yes">보유</option><option value="">전체</option></select></label>
      <label>레전드 획득<select value={acquisition} onChange={e => setAcquisition(e.target.value)}><option value="no">미획득</option><option value="yes">획득</option><option value="">전체</option></select></label>
    </div>
    <div className="pitcher-list">
      {filtered.map((item, index) => <article className="pitcher-row sniper-row" key={item.material.id + index}>
        <Crosshair size={20} /><div><button className="text-button" onClick={() => setSelected(item.legend.id)}>{item.legend.name}</button> · {item.material.rawLabel}
        <p className="muted">{item.label}</p></div><span>{item.material.owned ? '보유' : '미보유'}</span>
      </article>)}
    </div>
    {!filtered.length && <p className="empty">조건에 맞는 저격 정보가 없습니다.</p>}
    {selected && <LegendDetails id={selected} data={data} commit={commit} close={() => setSelected(undefined)} />}
  </main>
}

export function pitcherRole(position: string) {
  return positions[position] ?? position
}
