import { useState } from 'react'
import { Check, ChevronDown, CircleCheck, Layers3, Pencil, Plus, RotateCcw, Search, SlidersHorizontal, Target, UserRound, UsersRound } from 'lucide-react'
import { blankLegend, matches, percent, type Legend, type Material, type Snapshot } from './model'
import { LegendEditor } from './EditLegend'
import { LegendArt, LegendDetails } from './LegendDetails'
import { getInfo } from './r2'

export type Commit = (change: (current: Snapshot) => Snapshot) => boolean

function MaterialButton({ material, legend, toggle }: { material: Material, legend: Legend, toggle: () => void }) {
  const targeting = [material.hist === true ? '히스 저격 가능' : '', material.mileage === true ? '마일 저격 가능' : ''].filter(Boolean)
  return <button type="button" className={'material ' + (material.hist ? 'hist ' : material.mileage ? 'mileage ' : '') + (material.owned ? 'owned' : '')}
    disabled={legend.acquired} aria-pressed={material.owned}
    aria-label={[material.rawLabel, ...targeting].join(' · ')}
    title={legend.acquired ? '완료 레전드는 편집에서 재료를 변경할 수 있습니다.' : targeting.join(' · ')}
    onClick={toggle}>
    <span className="material-check">{material.owned && <Check size={13} strokeWidth={3} />}</span>
    <span>{material.rawLabel}</span>
    {targeting.length > 0 && <span className="target-label">{material.hist ? '히스' : '마일'}</span>}
  </button>
}

function LegendCard({ legend, info, detail, edit, toggle }: { legend: Legend, info: ReturnType<typeof getInfo>, detail: () => void, edit: () => void, toggle: (id: string) => void }) {
  const count = legend.materials.filter(item => item.owned).length
  const ratio = percent(legend)
  return <article className={'legend-card ' + (legend.acquired ? 'acquired' : '')} aria-label={legend.name}>
    <header className="legend-header">
      <div className="card-identity"><LegendArt name={legend.name} image={info.image} /><div>
        <h3 className={legend.scout ? 'scout' : ''}><button className="text-button" onClick={detail}>{legend.name}</button></h3>
        {info.rating != null && <small className="rating-mark">{info.ratingSource === '사용자' ? '수정 평점' : '외부 평점'} {info.rating}</small>}
        {(legend.acquired || legend.scout || legend.position || info.positions.length > 0) && <div className="card-tags">
          {legend.acquired && <span><CircleCheck size={13} />획득 완료</span>}
          {legend.scout && <span className="scout-tag"><Target size={13} />스카우트 가능</span>}
          {(legend.position || info.positions.length > 0) && <span>{legend.position || info.positions.join('/')}</span>}
        </div>}
      </div>
      </div><button type="button" className="icon-button" aria-label={legend.name + ' 편집'} onClick={edit}><Pencil size={17} /></button>
    </header>
    <div className="progress-row">
      {ratio < 0 ? <span className="muted">재료 미등록</span> : <>
        <div className="progress-track"><span style={{ width: String(Math.min(ratio, 1) * 100) + '%' }} /></div>
        <span className="progress-value"><b>{count}/8</b> · {Math.round(ratio * 100)}%</span>
      </>}
    </div>
    {(['player', 'coach'] as const).map(kind => {
      const materials = legend.materials.filter(material => material.kind === kind)
      return <div key={kind} className="material-group">
        <div className="material-heading">{kind === 'player' ? <UserRound size={14} /> : <UsersRound size={14} />}
          {kind === 'player' ? '선수 카드' : '코치 카드'}
        </div>
        <div className="materials">{materials.map(material => <MaterialButton key={material.id} material={material} legend={legend} toggle={() => toggle(material.id)} />)}</div>
        {!materials.length && <span className="muted">미등록</span>}
      </div>
    })}
  </article>
}

function StatusFilter({ label, value, onChange, first, second }: {
  label: string, value: string, onChange: (value: string) => void, first: string, second: string,
}) {
  return <label className="filter-select"><span>{label}</span>
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">전체</option><option value="yes">{first}</option><option value="no">{second}</option>
    </select><ChevronDown size={14} aria-hidden="true" />
  </label>
}

export function Dashboard({ data, commit }: { data: Snapshot, commit: Commit }) {
  const [query, setQuery] = useState('')
  const [teams, setTeams] = useState<string[]>([])
  const [acquired, setAcquired] = useState('')
  const [scout, setScout] = useState('')
  const [sort, setSort] = useState('')
  const [role, setRole] = useState('')
  const [selected, setSelected] = useState<string>()
  const infos = new Map(data.legends.map(legend => [legend.id, getInfo(data.r2, legend.id)]))
  const [draft, setDraft] = useState<{ legend: Legend, isNew: boolean } | null>(null)
  const active = data.legends.filter(legend => legend.acquired).length
  const ready = data.legends.filter(legend => percent(legend) === 1).length
  const scoutable = data.legends.filter(legend => legend.scout).length
  const allTeams = [...new Set(data.legends.map(legend => legend.team))]
  function filterStatus(value: string, state: boolean) { return !value || state === (value === 'yes') }
  const filtered = data.legends.filter(legend =>
    (!teams.length || teams.includes(legend.team)) &&
    (!role || role === (infos.get(legend.id)?.role ?? (legend.position ? ['SP', 'RP', 'CP'].includes(legend.position) ? 'PITCHER' : 'HITTER' : ''))) &&
    (!data.settings.hideAcquired || !legend.acquired) &&
    filterStatus(acquired, legend.acquired) && filterStatus(scout, legend.scout) &&
    (matches(legend.name, query) || matches(infos.get(legend.id)?.alias ?? '', query) || legend.materials.some(material => [material.rawLabel, material.name, material.team].some(value => matches(value, query)))))
  const groups = sort
    ? [{ team: '', legends: [...filtered].sort((a, b) => sort === 'rating'
      ? (infos.get(b.id)?.rating ?? -Infinity) - (infos.get(a.id)?.rating ?? -Infinity)
      : percent(b) - percent(a)) }]
    : allTeams.map(team => ({ team, legends: filtered.filter(legend => legend.team === team) })).filter(group => group.legends.length)

  return <main className="shell">
    <div className="page-heading"><div><h1>재료 현황판</h1><p>레전드별 선수·코치 카드와 확보 상태를 관리합니다.</p></div>
      <button className="button primary" onClick={() => setDraft({ legend: blankLegend(), isNew: true })}><Plus size={19} />레전드 추가</button>
    </div>
    <div className="summary" aria-label="레전드 상태 요약">
      {[
        { label: '전체 레전드', count: data.legends.length, icon: Layers3, color: 'indigo' },
        { label: '획득 완료', count: active, icon: CircleCheck, color: 'green' },
        { label: '스카우트 가능', count: scoutable, icon: Target, color: 'blue' },
        { label: '재료 모두 확보', count: ready, icon: Check, color: 'amber' },
      ].map(item => <div className="summary-item" key={item.label}>
        <div className={'summary-icon ' + item.color}><item.icon size={20} /></div>
        <div><span>{item.label}</span><strong>{item.count}</strong></div>
      </div>)}
    </div>
    <section className="filters" aria-label="재료 현황 검색 및 필터">
      <div className="filter-top">
        <label className="search"><Search size={19} /><input aria-label="레전드 또는 재료 검색" placeholder="레전드 또는 재료 검색" value={query} onChange={e => setQuery(e.target.value)} /></label>
        <div className="status-filters">
          <StatusFilter label="획득" value={acquired} onChange={setAcquired} first="완료" second="미완료" />
          <StatusFilter label="스카우트" value={scout} onChange={setScout} first="가능" second="불가" />
          <label className="filter-select"><span>유형</span><select aria-label="선수 유형" value={role} onChange={e => setRole(e.target.value)}>
            <option value="">전체</option><option value="HITTER">타자</option><option value="PITCHER">투수</option>
          </select><ChevronDown size={14} /></label>
          <label className="filter-select"><span>정렬</span><select aria-label="정렬" value={sort} onChange={e => setSort(e.target.value)}>
            <option value="">기본순</option><option value="rate">확보율순</option><option value="rating">외부 평점순</option>
          </select><ChevronDown size={14} /></label>
        </div>
        <button className="icon-button filter-reset" title="조회 조건 초기화" aria-label="조회 조건 초기화" onClick={() => {
          setTeams([]); setQuery(''); setAcquired(''); setScout(''); setSort(''); setRole('')
        }}><RotateCcw size={17} /></button>
      </div>
      <div className="team-row">
        <SlidersHorizontal size={17} className="filter-symbol" />
        <button aria-pressed={teams.length === 0} onClick={() => setTeams([])}>전체 구단</button>
        {allTeams.map(team => <button key={team} aria-pressed={teams.includes(team)} onClick={() => setTeams(previous => previous.includes(team) ? previous.filter(value => value !== team) : [...previous, team])}>{team}</button>)}
      </div>
      <div className="filter-bottom">
        <label><input type="checkbox" checked={data.settings.hideAcquired} onChange={e => {
          const hideAcquired = e.target.checked
          commit(current => ({ ...current, settings: { hideAcquired } }))
        }} />획득 완료 숨기기</label>
        <div className="legend-key"><span className="key-owned">보유</span><span className="key-hist">히스 저격</span><span className="key-mileage">마일 저격</span></div>
      </div>
    </section>
    {!groups.length && <div className="empty"><Search size={25} /><h2>검색 결과가 없습니다</h2><p>검색어나 필터를 조정해 보세요.</p></div>}
    {groups.map(group => <section className="team-section" key={group.team}>
      <header><h2>{group.team || (sort === 'rating' ? '외부 평점순' : '확보율순')}</h2><span>{group.legends.length}명</span></header>
      <div className="card-grid">{group.legends.map(legend => <LegendCard key={legend.id} legend={legend} info={infos.get(legend.id)!} detail={() => setSelected(legend.id)}
        edit={() => setDraft({ legend, isNew: false })}
        toggle={id => commit(current => ({
          ...current, legends: current.legends.map(item => item.id !== legend.id || item.acquired ? item : {
            ...item, materials: item.materials.map(material => material.id === id ? { ...material, owned: !material.owned } : material),
          }),
        }))} />)}</div>
    </section>)}
    {selected && <LegendDetails id={selected} data={data} commit={commit} close={() => setSelected(undefined)} editRecipe={legend => { setSelected(undefined); setDraft({ legend, isNew: false }) }} />}
    {draft && <LegendEditor key={draft.legend.id} {...draft} onClose={() => setDraft(null)} onSave={value => {
      if (commit(current => ({
        ...current,
        legends: draft.isNew ? [...current.legends, value] : current.legends.map(legend => legend.id === value.id ? value : legend),
      }))) setDraft(null)
    }} onDelete={() => {
      if (confirm(draft.legend.name + ' 레전드와 재료 ' + draft.legend.materials.length + '개 및 보유 기록을 삭제할까요?') &&
        commit(current => ({ ...current, legends: current.legends.filter(legend => legend.id !== draft.legend.id) }))) setDraft(null)
    }} />}
  </main>
}
