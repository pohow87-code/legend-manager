import { useState } from 'react'
import { ChevronDown, Pencil, Search } from 'lucide-react'
import { Modal } from './EditLegend'
import { LegendDetails, pitcherRole } from './LegendDetails'
import { getInfo, linkedBatter, ovr, type Stats } from './r2'
import { type Commit } from './Dashboard'
import { matches, pitcherRelation, scores, type Batter, type BatterEdit, type Pitcher, type PitcherEdit, type Snapshot } from './model'

const statFields = { contact: '정확', power: '파워', eye: '선구', speed: '주력', fielding: '수비' } as const
const rankFields = { positionRank: '포지션 순위', overallRank: '전체 순위' } as const
const identity = { name: '이름', team: '팀', position: '포지션' } as const

function BatterEditor({ row, data, onSave, onClose }: {
  row: Batter, data: Snapshot, onSave: (edited: BatterEdit, link: string | null | undefined) => void, onClose: () => void,
}) {
  const [link, setLink] = useState<string | null | undefined>(data.r2.batterLinks[row.id])

  const base = row.edited ?? row.original
  const [edited, setEdited] = useState<BatterEdit>({
    name: base.name, team: base.team, position: base.position, contact: base.contact, power: base.power,
    eye: base.eye, speed: base.speed, fielding: base.fielding, positionRank: base.positionRank, overallRank: base.overallRank,
  })
  const score = scores(edited)
  const keys = Object.keys(statFields) as (keyof typeof statFields)[]
  const ranks = Object.keys(rankFields) as (keyof typeof rankFields)[]
  return <Modal title={row.original.name + ' 능력치 편집'} onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); onSave(edited, link) }}>
      <div className="modal-body">
        <div className="fields">{(Object.keys(identity) as (keyof typeof identity)[]).map(key => <label key={key}>{identity[key]}
          <input required pattern={'.*\\S.*'} value={edited[key]} onChange={e => setEdited({ ...edited, [key]: e.target.value })} />
        </label>)}</div>
        <label className="relation-field">연결 레전드<select value={link ?? (link === null ? 'off' : '')} onChange={e => setLink(e.target.value === 'off' ? null : e.target.value || undefined)}>
          <option value="">기본 연결</option><option value="off">연결 해제</option>
          {data.legends.map(legend => <option value={legend.id} key={legend.id}>{legend.name} · {legend.team}</option>)}
        </select></label>
        <h3>최고등급 능력치</h3>
        <div className="fields stat-fields">{keys.map(key => <label key={key}>{statFields[key]}
          <input required type="number" min={0} step={1} value={Number.isNaN(edited[key]) ? '' : edited[key]} onChange={e => setEdited({ ...edited, [key]: e.target.valueAsNumber })} />
          <small>원본 {row.original[key]}</small>
        </label>)}</div>
        <p className="calculation">정파선 <b>{score.core || (score.core === 0 ? 0 : '—')}</b> · 전체 계산 <b>{Number.isNaN(score.total) ? '—' : score.total}</b> · 전체 원본 <b>{row.original.total}</b></p>
        <div className="fields">
          {ranks.map(key => <label key={key}>{rankFields[key]}
            <input required type="number" min={1} step={1} value={Number.isNaN(edited[key]) ? '' : edited[key]} onChange={e => setEdited({ ...edited, [key]: e.target.valueAsNumber })} />
            <small>원본 {row.original[key]}</small>
          </label>)}
        </div>
      </div>
      <footer className="modal-footer"><button type="button" className="button" onClick={onClose}>취소</button><button className="button primary">저장</button></footer>
    </form>
  </Modal>
}

type SortKey = keyof typeof statFields | 'core' | 'total' | 'originalTotal' | 'positionRank' | 'overallRank' | ''

export function Batters({ data, commit }: { data: Snapshot, commit: Commit }) {
  const [query, setQuery] = useState('')
  const [team, setTeam] = useState('')
  const [sort, setSort] = useState<SortKey>('')
  const [editing, setEditing] = useState<Batter | null>(null)
  const [mode, setMode] = useState('maximum')
  const [selected, setSelected] = useState<string>()
  const rows = data.batters.map(row => {
    const view = row.edited ?? row.original
    const legendId = linkedBatter(data.r2, row.id)
    const info = legendId ? getInfo(data.r2, legendId) : undefined
    const stats: Stats | undefined = mode === 'base' ? info?.base : [view.contact, view.power, view.eye, view.speed, view.fielding]
    const values = stats ? { ...view, contact: stats[0], power: stats[1], eye: stats[2], speed: stats[3], fielding: stats[4] } : undefined
    return { row, view, values, score: values ? scores(values) : undefined, stats, info, legendId }
  })
  const teams = [...new Set(rows.map(entry => entry.view.team))]
  const filtered = rows.filter(({ view }) => (!team || view.team === team) && matches(view.name, query))
  function metric(entry: typeof rows[number], key: Exclude<SortKey, ''>) {
    if (key === 'core' || key === 'total') return entry.score?.[key] ?? -Infinity
    if (key === 'originalTotal') return entry.row.original.total
    if (key === 'positionRank' || key === 'overallRank') return entry.view[key]
    return entry.values?.[key] ?? -Infinity
  }
  const keys = Object.keys(statFields) as (keyof typeof statFields)[]
  const positions = [...new Set(filtered.map(entry => entry.view.position))]
  return <main className="shell">
    <div className="page-heading"><div><h1>타자 티어리스트</h1><p>포지션별 능력치와 원본 순위를 비교합니다.</p></div></div>
    <div className="tier-filters filters">
      <label className="search"><Search size={19} /><input aria-label="타자 검색" placeholder="타자 이름 검색" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label className="filter-select"><span>구단</span><select aria-label="타자 구단" value={team} onChange={e => setTeam(e.target.value)}>
        <option value="">전체</option>{teams.map(item => <option key={item}>{item}</option>)}
      </select><ChevronDown size={14} /></label>
      <label className="filter-select"><span>정렬</span><select aria-label="타자 정렬" value={sort} onChange={e => setSort(e.target.value as SortKey)}>
        <option value="">원본 순서</option><option value="core">정파선</option><option value="total">전체 계산</option>
        <option value="originalTotal">전체 원본</option>
        {keys.map(key => <option key={key} value={key}>{statFields[key]}</option>)}
        <option value="positionRank">포지션 순위</option><option value="overallRank">전체 순위</option>
      </select><ChevronDown size={14} /></label>
      <label className="filter-select"><span>능력치</span><select aria-label="능력치 보기" value={mode} onChange={event => setMode(event.target.value)}>
        <option value="maximum">최고등급</option><option value="base">기본</option>
      </select><ChevronDown size={14} /></label>
      <span className="muted result-count">{filtered.length}명</span>
    </div>
    {!positions.length && <div className="empty"><h2>검색 결과가 없습니다</h2></div>}
    {positions.map(position => {
      const group = filtered.filter(entry => entry.view.position === position)
      if (sort) group.sort((a, b) => (metric(b, sort) - metric(a, sort)) * (sort.endsWith('Rank') ? -1 : 1))
      return <section key={position} className="team-section">
        <header><h2>{position}</h2><span>{group.length}명</span></header>
        <div className="table-wrap" tabIndex={0} aria-label={position + ' 능력치 표'}>
          <table><thead><tr>
            <th scope="col">포지션</th><th scope="col">이름</th><th scope="col">팀</th>
            {keys.map(key => <th scope="col" key={key}>{statFields[key]}</th>)}
            <th scope="col">정파선</th><th scope="col">포지션 순위</th>
            <th scope="col">전체 원본</th><th scope="col">전체 계산</th><th scope="col">차이</th><th scope="col">전체 순위</th><th scope="col">OVR 평균</th><th scope="col">외부 평점</th><th scope="col">편집</th>
          </tr></thead><tbody>{group.map(({ row, view, score, values, stats, info, legendId }) => {
            const gap = mode === 'maximum' && score ? score.total - row.original.total : undefined
            return <tr key={row.id}>
              <td>{view.position}</td><th scope="row">{legendId && data.legends.some(item => item.id === legendId) ? <button className="text-button" onClick={() => setSelected(legendId)}>{view.name}</button> : view.name}</th><td>{view.team}</td>
              {keys.map(key => <td key={key}>{values?.[key] ?? '—'}</td>)}
              <td className="accent">{score?.core ?? '—'}</td>
              <td>{view.positionRank}{view.positionRank !== row.original.positionRank && <small>원본 {row.original.positionRank}</small>}</td>
              <td>{row.original.total}</td><td className="accent">{score?.total ?? '—'}</td>
              <td className={gap ? 'difference' : 'muted'}>{gap === undefined ? '—' : gap > 0 ? '+' + gap : gap}</td>
              <td>{view.overallRank}{view.overallRank !== row.original.overallRank && <small>원본 {row.original.overallRank}</small>}</td>
              <td>{stats ? ovr(stats) : '—'}</td><td>{info?.rating ?? '—'}{info?.ratingSource === '사용자' ? <small>사용자 수정</small> : info?.ratingDate && <small>{info.ratingDate}</small>}</td>
              <td><button className="icon-button" aria-label={view.name + ' 편집'} onClick={() => setEditing(row)}><Pencil size={17} /></button></td>
            </tr>
          })}</tbody></table>
        </div>
      </section>
    })}
    {mode === 'base' && <LegendStatList data={data} role="HITTER" onSelect={setSelected} query={query} team={team}
      exclude={new Set(rows.map(row => row.legendId).filter(Boolean))} />}
    {selected && <LegendDetails id={selected} data={data} commit={commit} close={() => setSelected(undefined)} />}
    {editing && <BatterEditor key={editing.id} row={editing} data={data} onClose={() => setEditing(null)} onSave={(edited, link) => {
      if (commit(current => ({
        ...current, batters: current.batters.map(row => row.id === editing.id ? { ...row, edited } : row),
        r2: { ...current.r2, batterLinks: (() => {
          const links = { ...current.r2.batterLinks }
          if (link === undefined) delete links[editing.id]
          else links[editing.id] = link
          return links
        })() },
      }))) setEditing(null)
    }} />}
  </main>
}

function PitcherEditor({ row, onSave, onClose }: { row: Pitcher, onSave: (value: PitcherEdit) => void, onClose: () => void }) {
  const value = row.edited ?? row.original
  const [draft, setDraft] = useState({ ...value, relation: value.relation.replaceAll('임기효', '임창용') })
  return <Modal title="투수 티어 편집" onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); onSave(draft) }}>
      <div className="modal-body">
        <div className="fields">
          <label>티어<input required pattern={'.*\\S.*'} value={draft.tier} onChange={e => setDraft({ ...draft, tier: e.target.value })} /></label>
          <label>표시 순서<input required type="number" min={1} step={1} value={Number.isNaN(draft.order) ? '' : draft.order} onChange={e => setDraft({ ...draft, order: e.target.valueAsNumber })} /></label>
        </div>
        <label className="relation-field">선수 및 관계<textarea required value={draft.relation} onChange={e => setDraft({ ...draft, relation: e.target.value })} /></label>
        <p className="muted original-relation">원본 · {row.original.tier} / {row.original.order} / {row.original.relation}</p>
      </div>
      <footer className="modal-footer"><button type="button" className="button" onClick={onClose}>취소</button><button className="button primary">저장</button></footer>
    </form>
  </Modal>
}

function LegendStatList({ data, role, onSelect, query = '', team = '', exclude, position = '' }: {
  data: Snapshot, role: 'HITTER' | 'PITCHER', onSelect: (id: string) => void,
  query?: string, team?: string, exclude?: Set<string | undefined>, position?: string,
}) {
  const rows = data.legends.flatMap(legend => {
    const info = getInfo(data.r2, legend.id)
    const positions = [...new Set([legend.position, ...info.positions].filter(Boolean))]
    const derived = positions.includes('SP') || positions.includes('RP') || positions.includes('CP') ? 'PITCHER' : positions.length ? 'HITTER' : undefined
    if ((info.role ?? derived) !== role || exclude?.has(legend.id) || (position && !positions.includes(position))
      || (team && legend.team !== team) || !matches(legend.name, query)) return []
    return [{ legend, info, positions }]
  })
  if (!rows.length) return null
  return <section className="team-section">
    <header><h2>{role === 'PITCHER' ? '투수 기본 능력치' : '개인 순위 미연결 레전드'}</h2><span>{rows.length}명</span></header>
    <div className="table-wrap" tabIndex={0} aria-label="레전드 기본 능력치 표">
      <table><thead><tr><th>이름</th><th>구단</th><th>포지션</th><th>기본 능력치</th><th>OVR 평균</th><th>외부 평점</th>{role === 'PITCHER' && <th>구종</th>}</tr></thead>
        <tbody>{rows.map(({legend, info, positions}) => <tr key={legend.id}>
          <th scope="row"><button className="text-button" onClick={() => onSelect(legend.id)}>{legend.name}</button></th>
          <td>{legend.team}</td><td>{positions.map(pitcherRole).join(' / ') || '미확인'}</td><td>{info.base?.join(' / ') ?? '미확인'}</td>
          <td>{info.base ? ovr(info.base) : '—'}</td><td>{info.rating ?? '—'}{info.ratingSource === '사용자' && <small>사용자 수정</small>}</td>
          {role === 'PITCHER' && <td>{info.pitches.map(p => p.name + (p.grade ? ' ' + p.grade : '')).join(' · ') || '미확인'}</td>}
        </tr>)}</tbody></table>
    </div>
  </section>
}

export function Pitchers({ data, commit }: { data: Snapshot, commit: Commit }) {
  const [editing, setEditing] = useState<Pitcher | null>(null)
  const [selected, setSelected] = useState<string>()
  const [position, setPosition] = useState('')
  const rows = data.pitchers.map(row => ({ row, view: row.edited ?? row.original })).sort((a, b) => a.view.order - b.view.order)
  return <main className="shell">
    <div className="page-heading"><div><h1>투수 티어리스트</h1><p>티어와 선수 간 관계를 확인합니다.</p></div></div>
    <section className="pitcher-list" aria-label="투수 티어">
      {rows.map(({ row, view }) => <article className="pitcher-row" key={row.id}>
        <span className={'tier-token ' + (view.tier === '특별' ? 'special' : '')}>{view.tier}</span>
        <div><p className="relation">{pitcherRelation(row, data.pitchers)}</p>{row.edited && <p className="muted original-relation">원본 · {row.original.tier} / {row.original.order} / {row.original.relation}</p>}</div>
        <button className="icon-button" aria-label={view.tier + ' ' + view.order + '행 편집'} onClick={() => setEditing(row)}><Pencil size={17} /></button>
      </article>)}
    </section>
    <div className="filters tier-filters detail-space">
      <label className="filter-select"><span>투수 포지션</span><select aria-label="투수 포지션" value={position} onChange={event => setPosition(event.target.value)}>
        <option value="">전체</option><option value="SP">선발</option><option value="RP">계투</option><option value="CP">마무리</option>
      </select><ChevronDown size={14} /></label>
    </div>
    <LegendStatList data={data} role="PITCHER" onSelect={setSelected} position={position} />
    {selected && <LegendDetails id={selected} data={data} commit={commit} close={() => setSelected(undefined)} />}
    {editing && <PitcherEditor row={editing} onClose={() => setEditing(null)} onSave={edited => {
      if (commit(current => ({
        ...current, pitchers: current.pitchers.map(row => row.id === editing.id ? { ...row, edited } : row),
      }))) setEditing(null)
    }} />}
  </main>
}
