import { useState } from 'react'
import { ChevronDown, Pencil, Search } from 'lucide-react'
import { Modal } from './EditLegend'
import { type Commit } from './Dashboard'
import { matches, scores, type Batter, type BatterEdit, type Pitcher, type PitcherEdit, type Snapshot } from './model'

const statFields = { contact: '정확', power: '파워', eye: '선구', speed: '주력', fielding: '수비' } as const
const rankFields = { positionRank: '포지션 순위', overallRank: '전체 순위' } as const
const identity = { name: '이름', team: '팀', position: '포지션' } as const

function BatterEditor({ row, onSave, onClose }: { row: Batter, onSave: (edited: BatterEdit) => void, onClose: () => void }) {
  const base = row.edited ?? row.original
  const [edited, setEdited] = useState<BatterEdit>({
    name: base.name, team: base.team, position: base.position, contact: base.contact, power: base.power,
    eye: base.eye, speed: base.speed, fielding: base.fielding, positionRank: base.positionRank, overallRank: base.overallRank,
  })
  const score = scores(edited)
  const keys = Object.keys(statFields) as (keyof typeof statFields)[]
  const ranks = Object.keys(rankFields) as (keyof typeof rankFields)[]
  return <Modal title={row.original.name + ' 능력치 편집'} onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); onSave(edited) }}>
      <div className="modal-body">
        <div className="fields">{(Object.keys(identity) as (keyof typeof identity)[]).map(key => <label key={key}>{identity[key]}
          <input required pattern={'.*\\S.*'} value={edited[key]} onChange={e => setEdited({ ...edited, [key]: e.target.value })} />
        </label>)}</div>
        <h3>능력치</h3>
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
  const rows = data.batters.map(row => ({ row, view: row.edited ?? row.original, score: scores(row.edited ?? row.original) }))
  const teams = [...new Set(rows.map(entry => entry.view.team))]
  const filtered = rows.filter(({ view }) => (!team || view.team === team) && matches(view.name, query))
  function metric(entry: typeof rows[number], key: Exclude<SortKey, ''>) {
    if (key === 'core' || key === 'total') return entry.score[key]
    if (key === 'originalTotal') return entry.row.original.total
    return entry.view[key]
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
            <th scope="col">전체 원본</th><th scope="col">전체 계산</th><th scope="col">차이</th><th scope="col">전체 순위</th><th scope="col">편집</th>
          </tr></thead><tbody>{group.map(({ row, view, score }) => {
            const gap = score.total - row.original.total
            return <tr key={row.id}>
              <td>{view.position}</td><th scope="row">{view.name}</th><td>{view.team}</td>
              {keys.map(key => <td key={key}>{view[key]}</td>)}
              <td className="accent">{score.core}</td>
              <td>{view.positionRank}{view.positionRank !== row.original.positionRank && <small>원본 {row.original.positionRank}</small>}</td>
              <td>{row.original.total}</td><td className="accent">{score.total}</td>
              <td className={gap ? 'difference' : 'muted'}>{gap > 0 ? '+' + gap : gap}</td>
              <td>{view.overallRank}{view.overallRank !== row.original.overallRank && <small>원본 {row.original.overallRank}</small>}</td>
              <td><button className="icon-button" aria-label={view.name + ' 편집'} onClick={() => setEditing(row)}><Pencil size={17} /></button></td>
            </tr>
          })}</tbody></table>
        </div>
      </section>
    })}
    {editing && <BatterEditor row={editing} onClose={() => setEditing(null)} onSave={edited => {
      if (commit(current => ({
        ...current, batters: current.batters.map(row => row.id === editing.id ? { ...row, edited } : row),
      }))) setEditing(null)
    }} />}
  </main>
}

function PitcherEditor({ row, onSave, onClose }: { row: Pitcher, onSave: (value: PitcherEdit) => void, onClose: () => void }) {
  const [draft, setDraft] = useState(row.edited ?? row.original)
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

export function Pitchers({ data, commit }: { data: Snapshot, commit: Commit }) {
  const [editing, setEditing] = useState<Pitcher | null>(null)
  const rows = data.pitchers.map(row => ({ row, view: row.edited ?? row.original })).sort((a, b) => a.view.order - b.view.order)
  return <main className="shell">
    <div className="page-heading"><div><h1>투수 티어리스트</h1><p>티어와 선수 간 관계를 확인합니다.</p></div></div>
    <section className="pitcher-list" aria-label="투수 티어">
      {rows.map(({ row, view }) => <article className="pitcher-row" key={row.id}>
        <span className={'tier-token ' + (view.tier === '특별' ? 'special' : '')}>{view.tier}</span>
        <div><p className="relation">{view.relation}</p>{row.edited && <p className="muted original-relation">원본 · {row.original.tier} / {row.original.order} / {row.original.relation}</p>}</div>
        <button className="icon-button" aria-label={view.tier + ' ' + view.order + '행 편집'} onClick={() => setEditing(row)}><Pencil size={17} /></button>
      </article>)}
    </section>
    {editing && <PitcherEditor row={editing} onClose={() => setEditing(null)} onSave={edited => {
      if (commit(current => ({
        ...current, pitchers: current.pitchers.map(row => row.id === editing.id ? { ...row, edited } : row),
      }))) setEditing(null)
    }} />}
  </main>
}
