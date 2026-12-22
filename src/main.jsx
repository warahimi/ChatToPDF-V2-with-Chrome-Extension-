import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Download,
  FileUp,
  FolderOpen,
  LoaderCircle,
  Link2,
  Maximize,
  Minus,
  Pencil,
  Plus,
  Printer,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react'
import { sample } from './sample'
import { isImage } from './images'
import { clipboardChat } from './imports'
import { chatUrl, inExtension } from './live'
import { clearDiagramCache, renderChat } from './render'
import { defaults, pageSpec } from './pagination'
import { download, installStyles, printLayout } from './export'
import Settings from './Settings'
import { HelpDialog, ImportDialog } from './Dialogs'
import './ui.css'

function Brand() {
  return (
    <div className="brand flex shrink-0 items-center gap-2.5">
      <svg width="36" height="38" viewBox="0 0 38 40" fill="none" aria-hidden="true">
        <path
          fill="#07816c"
          d="M8.8 2h13.6c1.3 0 2.4.5 3.4 1.4l8 8a4.7 4.7 0 0 1 1.4 3.4v13.4c0 3.8-2.8 6.5-6.6 6.5H14.8l-8.5 4c-1.4.6-2.5-.2-2.5-1.6V8.2A6.2 6.2 0 0 1 8.8 2Z"
        />
        <path
          fill="#9de1cd"
          d="M23 2.1a5 5 0 0 1 2.8 1.3l8.1 8.1a5 5 0 0 1 1.2 2.8h-7.7A4.4 4.4 0 0 1 23 9.9V2.1Z"
        />
        <path stroke="white" strokeWidth="2.6" strokeLinecap="round" d="M11 18.1h15M11 24h10" />
      </svg>
      <h1>
        ChatTo<span>PDF</span>
      </h1>
    </div>
  )
}

function Header({ start, link, help, save, print, ready, busy }) {
  const [menu, setMenu] = useState(false)
  const ref = useRef()
  useEffect(() => {
    const outside = (e) => {
      if (!ref.current?.contains(e.target) || e.key === 'Escape') setMenu(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', outside)
    }
  }, [])
  return (
    <header className="app-header flex shrink-0 items-center justify-between bg-white">
      <Brand />
      <div className="header-tools flex items-center">
        <button type="button" onClick={help} className="help-btn text-btn" aria-label="How to use">
          <CircleHelp size={17} />
          <span>How to use</span>
        </button>
        <div className="header-divider" />
        <button
          type="button"
          className="btn secondary direct-link"
          disabled={busy}
          aria-label="Chat link"
          onClick={link}
        >
          <Link2 size={17} />
          Chat link
        </button>
        <button
          type="button"
          className="btn secondary upload-btn"
          aria-label="Import chat"
          onClick={start}
          disabled={busy}
        >
          <Upload size={17} />
          <span>Import chat</span>
        </button>
        <div className="split-btn relative flex items-center" ref={ref}>
          <button
            type="button"
            className="btn primary save-btn"
            onClick={save}
            disabled={!ready}
            aria-label="Download PDF"
          >
            {busy ? <LoaderCircle className="animate-spin" size={18} /> : <Download size={18} />}
            <span>{busy ? 'Saving…' : 'Download PDF'}</span>
          </button>
          <button
            className="btn primary more-btn"
            disabled={!ready}
            onClick={() => setMenu(!menu)}
            aria-label="More export options"
            aria-expanded={menu}
          >
            <ChevronDown size={16} />
          </button>
          {menu && (
            <div className="more-menu">
              <button
                disabled={!ready}
                onClick={() => {
                  setMenu(false)
                  print()
                }}
              >
                <Printer size={16} />
                Print / Save as PDF
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

function Preview({ layout, chat, edit, archive, switchChat, openSettings, error, updating }) {
  const view = useRef()
  const [width, setWidth] = useState(0)
  const [zoom, setZoom] = useState(0)
  const [current, setCurrent] = useState(0)
  const [dismiss, setDismiss] = useState(false)
  const spec = layout?.spec || pageSpec(defaults)
  const count = layout?.pages.length || 0
  const space = width > 650 ? 80 : 26
  const fit = Math.max(0.2, (width - space) / spec.width)
  const auto = Math.min(0.95, Math.floor(fit * 20) / 20, width >= 1010 ? 0.95 : 0.9)
  const scale = zoom || (width < 650 ? fit : auto)
  const changeZoom = (d) => setZoom(Math.min(2, Math.max(0.25, Math.round((scale + d) * 20) / 20)))
  function go(index) {
    const node = view.current?.querySelectorAll('.page-slot')[index]
    if (node) view.current.scrollTo({ top: node.offsetTop - 8, behavior: 'smooth' })
  }
  function onScroll() {
    const el = view.current
    const i = Math.floor((el.scrollTop + el.clientHeight * 0.42) / (spec.height * scale + 24))
    setCurrent(Math.max(0, Math.min(i, count - 1)))
  }
  useEffect(() => {
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width))
    observer.observe(view.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    view.current.scrollTop = 0
    setCurrent(0)
    setDismiss(false)
  }, [chat.messages])
  useEffect(() => {
    onScroll()
  }, [count, scale])
  const warnings = layout?.warnings || []
  return (
    <main className="preview flex min-w-0 flex-1 flex-col">
      <div className="preview-bar flex shrink-0 items-center justify-between">
        <div className="bar-left flex items-center gap-2.5">
          <button className="only-mobile icon-btn" aria-label="PDF settings" onClick={openSettings}>
            <SlidersHorizontal size={18} />
          </button>
          <h2 className="preview-heading">Preview</h2>
          {chat.sample && <span className="badge">Sample chat</span>}
          {chat.live && (
            <span className="badge">
              {chat.messages.length} {chat.messages.length === 1 ? 'message' : 'messages'}
            </span>
          )}
          {archive && (
            <button className="text-btn" onClick={switchChat}>
              <FolderOpen size={15} />
              Switch chat
            </button>
          )}
          <button className="text-btn edit-btn" aria-label="Edit chat" onClick={edit}>
            <Pencil size={14} />
            <span>Edit chat</span>
          </button>
        </div>
        <div className="bar-right flex items-center">
          <div className="page-controls flex items-center">
            <button
              className="icon-btn"
              title="Previous page"
              aria-label="Previous page"
              disabled={current <= 0}
              onClick={() => go(current - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <span aria-live="polite" className="page-count">
              {count ? current + 1 : '–'} <span>/</span> {count || '–'}
            </span>
            <button
              className="icon-btn"
              title="Next page"
              aria-label="Next page"
              disabled={current + 1 >= count}
              onClick={() => go(current + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          <div className="bar-divider" />
          <div className="zoom-controls flex items-center">
            <button
              className="icon-btn"
              title="Zoom out"
              aria-label="Zoom out"
              disabled={scale <= 0.25}
              onClick={() => changeZoom(-0.1)}
            >
              <Minus size={16} />
            </button>
            <button
              className="zoom-pct"
              title="Reset zoom"
              aria-label="Reset zoom"
              onClick={() => setZoom(0)}
            >
              {Math.round(scale * 100)}%
            </button>
            <button
              className="icon-btn"
              title="Zoom in"
              aria-label="Zoom in"
              disabled={scale >= 2}
              onClick={() => changeZoom(0.1)}
            >
              <Plus size={16} />
            </button>
            <button
              className="icon-btn ml-1"
              title="Fit to width"
              aria-label="Fit to width"
              onClick={() => setZoom(zoom === fit ? 0 : fit)}
            >
              <Maximize size={16} />
            </button>
          </div>
        </div>
      </div>
      {warnings.length > 0 && !dismiss && !error && (
        <div className="warning flex items-center gap-2">
          <CircleAlert size={16} />
          <span className="flex-1">{warnings.join(' ')}</span>
          <button className="icon-btn" aria-label="Dismiss warning" onClick={() => setDismiss(true)}>
            <X size={16} />
          </button>
        </div>
      )}
      <div
        className="scroller"
        ref={view}
        onScroll={onScroll}
        aria-label="PDF preview"
        tabIndex={0}
        aria-busy={updating}
      >
        {error ? (
          <div className="blank-note" role="alert">
            <CircleAlert size={24} />
            {error}
          </div>
        ) : !layout ? (
          <div className="blank-note">
            <LoaderCircle size={22} className="animate-spin" />
            Preparing preview…
          </div>
        ) : (
          <div className="sheets">
            {layout.pages.map((markup, i) => (
              <div
                className="page-slot"
                key={i}
                style={{ width: spec.width * scale, height: spec.height * scale }}
              >
                <section
                  className={'paper ' + layout.settings.theme}
                  aria-label={'Page ' + (i + 1)}
                  style={{
                    '--pw': spec.width + 'px',
                    '--ph': spec.height + 'px',
                    '--inset': spec.inset + 'px',
                    '--room': spec.room + 'px',
                    '--body-size': layout.settings.pt + 'pt',
                    transform: 'scale(' + scale + ')',
                  }}
                >
                  <div dangerouslySetInnerHTML={{ __html: markup }} />
                  {layout.settings.numbers && (
                    <span className="page-number">
                      {i + 1} / {count}
                    </span>
                  )}
                </section>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}

function App() {
  const [chat, setChat] = useState(sample)
  const [settings, setSettings] = useState(defaults)
  const [layout, setLayout] = useState()
  const [updating, setUpdating] = useState(true)
  const [error, setError] = useState('')
  const [modal, setModal] = useState(() => {
    if (!inExtension) return null
    const match = location.hash.match(/^#tab=(\d+)$/)
    if (match) return { mode: 'import', sourceId: Number(match[1]) }
    return location.hash === '#import' ? { mode: 'import', link: true } : null
  })
  const [drawer, setDrawer] = useState(false)
  const [archive, setArchive] = useState(null)
  const [toast, setToast] = useState(null)
  const [drag, setDrag] = useState(false)
  const [progress, setProgress] = useState(0)
  const cancel = useRef()
  const ready =
    !!layout && !updating && !error && !progress && layout.chat === chat && settings === layout.settings
  function start() {
    setModal({ mode: 'import' })
  }
  function close() {
    if (inExtension && location.hash) history.replaceState(null, '', location.pathname)
    setModal(null)
  }
  function apply(next, book) {
    clearDiagramCache()
    setArchive(book || (modal?.mode === 'edit' ? archive : null))
    setToast(null)
    setChat(next)
    setDrawer(false)
    if (!next.messages.some((m) => m.role === 'assistant')) setSettings((s) => ({ ...s, prompts: true }))
    close()
  }
  function notify(message, failed = false) {
    setToast({ message, failed })
  }
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), toast.failed ? 9500 : 3400)
    return () => clearTimeout(id)
  }, [toast])
  useEffect(() => {
    let expired = false
    setUpdating(true)
    setError('')
    const timer = setTimeout(async () => {
      const spec = pageSpec(settings)
      try {
        const out = await renderChat(chat, settings, spec, () => expired)
        if (!expired && out)
          setLayout({ ...out, settings, spec, chat, name: chat.title.trim() || 'Conversation' })
      } catch (err) {
        if (!expired) setError(err.message || 'Unable to render the chat. Check its Markdown and try again.')
      } finally {
        if (!expired) setUpdating(false)
      }
    }, 85)
    return () => {
      expired = true
      clearTimeout(timer)
    }
  }, [chat, settings])
  useEffect(() => {
    function paste(event) {
      if (modal || progress || event.target.closest('input,textarea,[contenteditable]')) return
      const file = event.clipboardData.files[0]
      if (isImage(file) && !event.clipboardData.getData('text/plain')) {
        event.preventDefault()
        setModal({ mode: 'import', file })
        return
      }
      const text = clipboardChat(event.clipboardData)
      if (text?.trim()) {
        event.preventDefault()
        setModal({ mode: 'import', text, link: !!chatUrl(text) })
      }
    }
    function key(event) {
      if (event.key === 'Escape') {
        setDrawer(false)
        setDrag(false)
      }
      if (modal || progress || !(event.ctrlKey || event.metaKey)) return
      const k = event.key.toLowerCase()
      if (k === 'p' || k === 's') {
        event.preventDefault()
        if (ready) k === 'p' ? printLayout(layout) : save()
      }
      if (k === 'o') {
        event.preventDefault()
        start()
      }
    }
    window.addEventListener('paste', paste)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('paste', paste)
      window.removeEventListener('keydown', key)
    }
  })
  async function save() {
    if (!ready) return
    cancel.current = new AbortController()
    setProgress(1)
    try {
      await download(layout, setProgress, cancel.current.signal)
      notify('PDF download started')
    } catch (err) {
      if (err.name === 'AbortError') notify('Download canceled')
      else {
        console.error('Could not create PDF', err)
        notify('Download failed. Use Print to save as PDF.', true)
      }
    } finally {
      setProgress(0)
      cancel.current = null
    }
  }
  return (
    <div
      className="app flex flex-col"
      onDragOver={(event) => {
        event.preventDefault()
        if (!modal && !progress && event.dataTransfer.types.includes('Files')) setDrag(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDrag(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDrag(false)
        const file = event.dataTransfer.files[0]
        if (!modal && file && !progress) setModal({ mode: 'import', file })
      }}
    >
      <Header
        start={start}
        link={() => setModal({ mode: 'import', link: true })}
        help={() => setModal({ mode: 'help' })}
        save={save}
        print={() => printLayout(layout)}
        ready={ready}
        busy={!!progress}
      />
      <div className="flex min-h-0 flex-1">
        <Settings
          chat={chat}
          rename={(title) => setChat((c) => ({ ...c, title }))}
          settings={settings}
          update={setSettings}
          open={drawer}
          onClose={() => setDrawer(false)}
          reset={() => notify('PDF settings reset')}
        />
        <Preview
          layout={layout}
          chat={chat}
          edit={() => setModal({ mode: 'edit' })}
          archive={archive}
          switchChat={() => setModal({ mode: 'import', archive })}
          openSettings={() => setDrawer(true)}
          error={error}
          updating={updating}
        />
      </div>
      {modal?.mode === 'help' ? (
        <HelpDialog start={start} close={close} loadSample={() => apply(sample)} />
      ) : (
        modal && <ImportDialog initial={modal} apply={apply} chat={chat} close={close} />
      )}
      {drag && (
        <div className="drop-shade">
          <FileUp size={36} />
          Drop your conversation here
        </div>
      )}
      {progress > 0 && (
        <div className="toast progress" role="status">
          <LoaderCircle className="animate-spin" size={18} />
          Preparing page {progress} of {layout.pages.length}
          <button onClick={() => cancel.current.abort()} aria-label="Cancel download">
            <X size={16} />
          </button>
        </div>
      )}
      {toast && !progress && (
        <div className="toast" role="status">
          {toast.failed ? <CircleAlert size={17} /> : <Check size={17} />} {toast.message}
          {toast.failed && <button onClick={() => printLayout(layout)}>Print</button>}
          <button onClick={() => setToast(null)} aria-label="Dismiss">
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}

installStyles().then(() => createRoot(document.getElementById('root')).render(<App />))
