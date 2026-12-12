import { useEffect, useRef, useState } from 'react'
import { CircleDot, Crosshair, CircleAlert, CircleCheck, Download, LayoutGrid, ListOrdered, RefreshCw, RotateCcw, Settings as SettingsIcon, Upload, WifiOff } from 'lucide-react'
import { registerSW } from 'virtual:pwa-register'
import { Dashboard, type Commit } from './Dashboard'
import { Batters, Pitchers } from './Tiers'
import { Snipers } from './LegendDetails'
import { gameSchema, importSnapshot, initialSnapshot, legacyStorageKey, loadSnapshot, saveSnapshot, storageKey, type Game, type Snapshot } from './model'

declare const __GAME_DATA__: unknown

const tabs = [
  { id: 'materials', label: '재료 현황판', icon: LayoutGrid },
  { id: 'batters', label: '타자 티어', icon: ListOrdered },
  { id: 'pitchers', label: '투수 티어', icon: CircleDot },
  { id: 'snipers', label: '저격 현황', icon: Crosshair },
  { id: 'settings', label: '설정', icon: SettingsIcon },
] as const
function currentTab() { return tabs.find(tab => '#' + tab.id === location.hash)?.id ?? 'materials' }

function Settings({ game, data, commit }: { game: Game, data: Snapshot, commit: Commit }) {
  const [message, setMessage] = useState<{ error: boolean, text: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  function download() {
    const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'legend-manager-backup-' + new Date().toISOString().slice(0, 10) + '.json'
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage({ error: false, text: '백업 파일을 내보냈습니다.' })
  }
  async function upload(file: File, externalOnly = false) {
    try {
      const value: unknown = JSON.parse(await file.text())
      importSnapshot(value, data, game)
      const format = typeof value === 'object' && value && 'format' in value ? value.format : null
      const seeds = format === 'legend-manager-personal-seed'
      const external = format === 'legend-manager-external'
      if (externalOnly && !external) throw new Error('R2 외부 데이터 패키지를 선택하세요.')
      if (confirm(external ? '외부 데이터를 적용할까요? 보유 상태와 사용자 수정값은 유지됩니다.' :
        seeds ? '개인 초기 상태를 가져올까요? 기본 레전드의 획득 및 보유 상태가 교체됩니다.' :
        '이 백업으로 복원할까요? 현재 개인 데이터와 설정이 교체됩니다.')) {
        if (commit(current => importSnapshot(value, current, game))) setMessage({ error: false,
          text: external ? '외부 데이터를 가져왔습니다.' : seeds ? '개인 초기 상태를 가져왔습니다.' : '백업을 복원했습니다.' })
      }
    } catch (error) {
      setMessage({ error: true, text: error instanceof SyntaxError ? 'JSON 파일을 읽을 수 없습니다.' : error instanceof Error ? error.message : '가져오기에 실패했습니다.' })
    }
  }
  return <main className="shell settings">
    <div className="page-heading"><div><h1>설정 및 데이터 관리</h1><p>이 브라우저의 개인 기록을 백업하거나 복원합니다.</p></div></div>
    {message && <p role={message.error ? 'alert' : 'status'} className={'notice ' + (message.error ? 'error' : 'success')}>{message.text}</p>}
    <section className="settings-panel"><h2>데이터 백업</h2><p>레전드·재료의 상태와 변경 사항, 타자·투수 티어 편집값, 화면 설정이 포함됩니다.</p>
      <button className="button primary" onClick={download}><Download size={17} />JSON 백업 내보내기</button>
    </section>
    <section className="settings-panel"><h2>가져오기 및 복원</h2><p>개인 초기 JSON을 가져오거나 이전에 내보낸 백업을 복원합니다.</p>
      <button className="button" onClick={() => input.current?.click()}><Upload size={17} />JSON 파일 선택</button>
      <input aria-label="가져올 JSON 파일" ref={input} type="file" accept=".json,application/json" hidden onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''
        if (file) void upload(file)
      }} />
    </section>
    <section className="settings-panel"><h2>외부 데이터 가져오기</h2>
      <p>{data.r2.external ? '컴프야펀 데이터 적용됨' : '기본 능력치, 외부 평점, 구종 및 저격 후보를 기기에 가져옵니다.'}</p>
      <label className="button"><Upload size={17} />외부 JSON 파일 선택<input className="sr-only" type="file" accept=".json,application/json" aria-label="외부 JSON 파일 선택" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file) void upload(file, true)
      }} /></label>
    </section>
    <section className="settings-panel"><h2>전체 초기화</h2><p>브라우저의 개인 기록과 설정을 기본값으로 되돌립니다. 초기화 전에 백업을 내려받으세요.</p>
      <button className="button danger" onClick={() => {
        if (confirm('전체 개인 데이터가 초기화됩니다. 먼저 백업했는지 확인하세요. 계속할까요?') &&
          commit(() => initialSnapshot(game))) setMessage({ error: false, text: '개인 데이터를 초기화했습니다.' })
      }}><RotateCcw size={17} />전체 초기화</button>
    </section>
    <p className="muted settings-version">기본 데이터 {game.seedVersion} · 스키마 {data.schemaVersion}</p>
  </main>
}

export function App() {
  const [tab, setTab] = useState(currentTab)
  const [game, setGame] = useState<Game | null>(null)
  const [data, setData] = useState<Snapshot | null>(null)
  const [bootError, setBootError] = useState('')
  const [error, setError] = useState('')
  const [offline, setOffline] = useState(!navigator.onLine)
  const [canUpdate, setCanUpdate] = useState(false)
  const [readyOffline, setReadyOffline] = useState(false)
  const update = useRef<((reload?: boolean) => Promise<void>) | null>(null)
  const badStore = useRef(false)
  useEffect(() => {
    function hash() { setTab(currentTab()); window.scrollTo(0, 0) }
    function network() { setOffline(!navigator.onLine) }
    window.addEventListener('hashchange', hash)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    return () => {
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [])
  useEffect(() => {
    function load() {
      try {
        const seed = gameSchema.parse(__GAME_DATA__)
        setGame(seed)
        try {
          setData(loadSnapshot(seed) ?? initialSnapshot(seed))
        } catch {
          badStore.current = true
          setError('브라우저에 저장된 데이터를 읽을 수 없습니다. 설정에서 유효한 백업을 복원하거나 초기화하세요.')
          setData(initialSnapshot(seed))
        }
      } catch {
        setBootError('기본 데이터를 읽을 수 없습니다. 연결을 확인한 뒤 다시 열어 주세요.')
      }
    }
    load()
    if (!import.meta.env.PROD) return
    let registration: ServiceWorkerRegistration | undefined
    let lastCheck = 0
    function checkUpdate() {
      if (!registration || !navigator.onLine || document.visibilityState !== 'visible' || Date.now() - lastCheck < 60_000) return
      lastCheck = Date.now()
      if (registration.waiting) setCanUpdate(true)
      void registration.update().catch(() => undefined)
    }
    update.current = registerSW({
      immediate: true,
      onRegisteredSW: (_url, value) => { registration = value },
      onNeedRefresh: () => setCanUpdate(true),
      onOfflineReady: () => setReadyOffline(true),
      onRegisterError: () => setError('오프라인 설치 구성에 실패했습니다. 연결을 확인한 뒤 다시 열어 주세요.'),
    })
    document.addEventListener('visibilitychange', checkUpdate)
    window.addEventListener('online', checkUpdate)
    return () => {
      document.removeEventListener('visibilitychange', checkUpdate)
      window.removeEventListener('online', checkUpdate)
    }
  }, [])
  useEffect(() => {
    if (!game) return
    const seed = game
    function sync(event: StorageEvent) {
      if (event.key !== storageKey && event.key !== legacyStorageKey && event.key !== null) return
      try {
        setData(loadSnapshot(seed) ?? initialSnapshot(seed))
        badStore.current = false
        setError('')
      } catch {
        badStore.current = true
        setError('다른 창에서 저장된 데이터를 읽을 수 없습니다.')
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [game])

  const commit: Commit = change => {
    if (!data || !game) return false
    if (badStore.current && tab !== 'settings') {
      setError('설정에서 백업을 복원하거나 초기화한 뒤 수정할 수 있습니다.')
      return false
    }
    try {
      const next = change(badStore.current ? data : loadSnapshot(game) ?? initialSnapshot(game))
      saveSnapshot(next)
      badStore.current = false
      setData(next)
      setError('')
      return true
    } catch (cause) {
      setError(cause instanceof DOMException ? '브라우저에 저장하지 못했습니다. 저장 공간이나 브라우저 설정을 확인하세요.' :
        '변경 내용을 저장할 수 없습니다. 입력값 또는 가져온 데이터를 확인하세요.')
      return false
    }
  }

  return <>
    <header className="topbar"><div className="topbar-inner">
      <a className="brand" href="#materials"><span className="brand-icon"><CircleDot size={23} /></span>레전드 매니저</a>
      <nav aria-label="주 메뉴">{tabs.map(item => <a key={item.id} href={'#' + item.id} aria-current={tab === item.id ? 'page' : undefined}><item.icon size={17} />{item.label}</a>)}</nav>
      <div className="storage-label">{offline ? <WifiOff size={16} /> : <CircleCheck size={16} />}{offline ? '오프라인' : '기기 내 저장'}</div>
    </div></header>
    {error && <div className="shell notice error" role="alert"><CircleAlert size={18} />{error}</div>}
    {canUpdate && <div className="shell notice" role="status"><RefreshCw size={17} />앱 업데이트를 적용할 수 있습니다.
      <button className="button" onClick={() => {
        update.current?.(true).catch(() => setError('앱을 업데이트하지 못했습니다. 연결을 확인해 주세요.'))
      }}>업데이트</button>
    </div>}
    {readyOffline && <span className="sr-only" role="status">오프라인 사용 준비 완료</span>}
    {bootError && <main className="shell empty"><h1>데이터를 열 수 없습니다</h1><p>{bootError}</p><button className="button" onClick={() => location.reload()}>다시 시도</button></main>}
    {!bootError && !data && <main className="shell empty" role="status">기본 데이터를 불러오는 중입니다…</main>}
    {data && game && (tab === 'settings' ? <Settings game={game} data={data} commit={commit} />
      : tab === 'batters' ? <Batters data={data} commit={commit} />
        : tab === 'pitchers' ? <Pitchers data={data} commit={commit} />
        : tab === 'snipers' ? <Snipers data={data} commit={commit} /> : <Dashboard data={data} commit={commit} />)}
  </>
}
