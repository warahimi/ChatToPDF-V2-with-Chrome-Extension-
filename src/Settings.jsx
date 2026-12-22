import { ChevronDown, RotateCcw, SlidersHorizontal, ShieldCheck, X } from 'lucide-react'
import { defaults } from './pagination'

const switches = [
  ['title', 'Document title'],
  ['prompts', 'Your messages'],
  ['numbers', 'Page numbers'],
  ['highlight', 'Syntax highlighting'],
  ['diagrams', 'Render diagrams'],
]

function Field({ title, value, onChange, options, suffix = '' }) {
  return (
    <label className="flex min-w-0 flex-col gap-2">
      <span className="field-label">{title}</span>
      <span className="relative">
        <select className="control" value={value} onChange={(e) => onChange(e.target.value)}>
          {options.map((v) => (
            <option key={v} value={v}>
              {v}
              {suffix}
            </option>
          ))}
        </select>
        <ChevronDown
          size={15}
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-slate-500"
        />
      </span>
    </label>
  )
}

function Theme({ value, name, checked, choose }) {
  return (
    <button
      type="button"
      className="theme-option"
      onClick={() => choose(value)}
      aria-pressed={checked}
      aria-label={name + ' theme'}
    >
      <span className={'thumbnail thumb-' + value} aria-hidden="true">
        <span className="mini-person">
          <i />
          <b />
        </span>
        <span className="mini-answer">
          <i />
          <span>
            <b />
            <b />
            <b />
          </span>
        </span>
      </span>
      <span>{name}</span>
    </button>
  )
}

export default function Settings({ chat, rename, settings: s, update, open, onClose, reset }) {
  const set = (key) => (value) => update((current) => ({ ...current, [key]: value }))
  return (
    <>
      {open && <div className="drawer-shade" onClick={onClose} />}
      <aside
        className={'settings flex shrink-0 flex-col bg-white ' + (open ? 'is-open' : '')}
        aria-label="PDF settings"
      >
        <div className="settings-content flex-1 overflow-y-auto">
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2.5 text-[17px] font-semibold tracking-[-.035em]">
              <SlidersHorizontal size={18} />
              PDF settings
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="text-btn"
                onClick={() => {
                  update(defaults)
                  reset()
                }}
                title="Reset PDF settings"
              >
                <RotateCcw size={14} />
                Reset
              </button>
              <button className="icon-btn only-mobile" aria-label="Close settings" onClick={onClose}>
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="grid gap-[19px]">
            <label className="grid gap-2">
              <span className="field-label">Document title</span>
              <input
                className="control"
                type="text"
                value={chat.title}
                maxLength={180}
                onChange={(e) => rename(e.target.value)}
                placeholder="Conversation"
              />
            </label>
            <div className="grid grid-cols-2 gap-3.5">
              <Field
                title="Page size"
                options={['A4', 'Letter', 'Legal', 'A5']}
                value={s.size}
                onChange={set('size')}
              />
              <Field
                title="Margins"
                options={['Normal', 'Narrow', 'Wide']}
                value={s.margin}
                onChange={set('margin')}
              />
            </div>
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <label className="field-label" htmlFor="text-size">
                  Font size
                </label>
                <span className="text-sm font-medium tabular-nums text-[#465265]">{s.pt} pt</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  aria-label="Smaller text"
                  title="Smaller text"
                  className="type-sample small"
                  onClick={() => set('pt')(Math.max(9, s.pt - 0.5))}
                >
                  A
                </button>
                <input
                  id="text-size"
                  className="size-slider w-full"
                  type="range"
                  min="9"
                  max="16"
                  step=".5"
                  value={s.pt}
                  style={{ '--percent': ((s.pt - 9) / 7) * 100 + '%' }}
                  onChange={(e) => set('pt')(Number(e.target.value))}
                />
                <button
                  aria-label="Larger text"
                  title="Larger text"
                  className="type-sample"
                  onClick={() => set('pt')(Math.min(16, s.pt + 0.5))}
                >
                  A
                </button>
              </div>
            </div>
          </div>
          <div className="settings-group">
            <h3>Theme</h3>
            <div className="grid grid-cols-3 gap-3">
              <Theme value="classic" name="Classic" checked={s.theme === 'classic'} choose={set('theme')} />
              <Theme value="minimal" name="Minimal" checked={s.theme === 'minimal'} choose={set('theme')} />
              <Theme value="night" name="Dark" checked={s.theme === 'night'} choose={set('theme')} />
            </div>
          </div>
          <div className="settings-group">
            <h3>Content</h3>
            <div className="flex flex-col gap-[17px]">
              {switches.map(([key, title]) => (
                <label
                  key={key}
                  className="switch-line flex cursor-pointer items-center justify-between gap-3"
                >
                  {title}
                  <input
                    className="toggle"
                    type="checkbox"
                    role="switch"
                    checked={s[key]}
                    onChange={(e) => set(key)(e.target.checked)}
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="local-notice flex items-center gap-2.5">
          <ShieldCheck size={17} strokeWidth={1.85} />
          Your chats stay on this device
        </div>
        <button className="btn primary only-mobile m-4" onClick={onClose}>
          View PDF preview
        </button>
      </aside>
    </>
  )
}
