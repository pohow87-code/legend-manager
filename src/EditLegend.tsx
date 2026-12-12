import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import { blankMaterial, type Legend, type Material } from './model'

export function Modal({ title, children, onClose }: { title: string, children: ReactNode, onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} onCancel={event => { event.preventDefault(); onClose() }} aria-labelledby="dialog-title">
    <header className="modal-heading">
      <h2 id="dialog-title">{title}</h2>
      <button type="button" className="icon-button" aria-label="닫기" onClick={onClose}><X size={20} /></button>
    </header>
    {children}
  </dialog>
}

function MarkField({ label, value, onChange }: { label: string, value: boolean | null, onChange: (value: boolean | null) => void }) {
  return <label>{label}<select value={value === null ? '' : String(value)} onChange={e => onChange(e.target.value ? e.target.value === 'true' : null)}>
    <option value="">미확인</option><option value="true">가능</option><option value="false">불가</option>
  </select></label>
}

export function LegendEditor({ legend, isNew, onSave, onDelete, onClose }: {
  legend: Legend, isNew: boolean, onSave: (value: Legend) => void, onDelete: () => void, onClose: () => void,
}) {
  const [draft, setDraft] = useState(legend)
  const [error, setError] = useState('')
  const [slot, setSlot] = useState<string | null>(null)
  function editMaterial(id: string, patch: Partial<Material>) {
    setDraft(current => ({ ...current, materials: current.materials.map(material => material.id === id ? { ...material, ...patch } : material) }))
  }
  return <Modal title={isNew ? '레전드 추가' : legend.name + ' 편집'} onClose={onClose}>
    <form onSubmit={event => { event.preventDefault()
      const players = draft.materials.filter(item => item.kind === 'player').length
      const coaches = draft.materials.length - players
      const before = legend.materials.filter(item => item.kind === 'player').length
      if (players > Math.max(6, before) || coaches > Math.max(2, legend.materials.length - before)) {
        setError('선수 재료는 최대 6개, 코치 재료는 최대 2개로 등록할 수 있습니다.')
        return
      }
      onSave(draft) }}>
      <div className="modal-body">
        {error && <p className="notice error" role="alert">{error}</p>}
        <div className="fields">
          <label>레전드 이름<input required pattern={'.*\\S.*'} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
          <label>구단<input required pattern={'.*\\S.*'} value={draft.team} onChange={e => setDraft({ ...draft, team: e.target.value })} /></label>
          <label>포지션<input placeholder="미등록" value={draft.position} onChange={e => setDraft({ ...draft, position: e.target.value })} /></label>
        </div>
        <div className="toggle-row">
          <label><input type="checkbox" checked={draft.acquired} onChange={e => setDraft({ ...draft, acquired: e.target.checked })} />획득 완료</label>
          <label><input type="checkbox" checked={draft.scout} onChange={e => setDraft({ ...draft, scout: e.target.checked })} />스카우트 가능</label>
        </div>
        <div className="edit-material-heading"><h3>재료 <small>{draft.materials.length}개</small></h3>
          <button type="button" className="button" disabled={draft.materials.length >= 8} onClick={() => {
            const material = blankMaterial()
            if (draft.materials.filter(item => item.kind === "player").length >= 6) material.kind = "coach"
            setDraft({ ...draft, materials: [...draft.materials, material] })
            setSlot(material.id)
          }}><Plus size={16} />재료 추가</button>
        </div>
        {draft.materials.map(material => <details key={material.id} open={slot === material.id || !material.rawLabel}>
          <summary>{material.kind === 'player' ? '선수' : '코치'} · {material.rawLabel || '새 재료'}</summary>
          <div className="fields material-fields">
            <label>표시 이름<input required pattern={'.*\\S.*'} value={material.rawLabel} onChange={e => editMaterial(material.id, { rawLabel: e.target.value })} /></label>
            <label>카드 구분<select value={material.kind} onChange={e => editMaterial(material.id, { kind: e.target.value as Material['kind'] })}>
              <option value="player">선수</option><option value="coach">코치</option>
            </select></label>
            <label>등급<select value={material.grade ?? ""} onChange={e => editMaterial(material.id, { grade: e.target.value ? "플래티넘" : undefined })}><option value="">미등록</option><option>플래티넘</option></select></label>
            <label>재료명<input value={material.name} onChange={e => editMaterial(material.id, { name: e.target.value })} /></label>
            <label>연도<input value={material.year} onChange={e => editMaterial(material.id, { year: e.target.value })} /></label>
            <label>구단<input value={material.team} onChange={e => editMaterial(material.id, { team: e.target.value })} /></label>
            <label>접미사<input value={material.suffix} onChange={e => editMaterial(material.id, { suffix: e.target.value })} /></label>
            <MarkField label="히스 저격" value={material.hist} onChange={hist => editMaterial(material.id, { hist })} />
            <MarkField label="마일 저격" value={material.mileage} onChange={mileage => editMaterial(material.id, { mileage })} />
          </div>
          <div className="toggle-row material-actions">
            <label><input type="checkbox" checked={material.owned} onChange={e => editMaterial(material.id, { owned: e.target.checked })} />재료 보유</label>
            <button type="button" className="button danger" onClick={() => {
              if (confirm((material.rawLabel || '새 재료') + ' 재료와 보유 기록을 삭제할까요? 편집 내용을 저장하면 적용됩니다.')) {
                setDraft(current => ({ ...current, materials: current.materials.filter(item => item.id !== material.id) }))
              }
            }}><Trash2 size={15} />재료 삭제</button>
          </div>
        </details>)}
      </div>
      <footer className="modal-footer">
        {!isNew && <button type="button" className="button danger delete-legend" onClick={onDelete}><Trash2 size={16} />레전드 삭제</button>}
        <button type="button" className="button" onClick={onClose}>취소</button><button className="button primary">저장</button>
      </footer>
    </form>
  </Modal>
}
