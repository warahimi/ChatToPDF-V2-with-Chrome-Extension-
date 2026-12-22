import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardPaste,
  FileText,
  FileUp,
  FolderOpen,
  ImagePlus,
  LoaderCircle,
  Link2,
  ExternalLink,
  Pencil,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react'
import { clipboardChat, openFile, pastedSource } from './imports'
import { imageMarkdown, InlineImages, isImage } from './images'
import { serializeChat } from './conversation'
import { chatUrl, inExtension, importFromBrowser } from './live'

function Dialog({ children, title, close, icon }) {
  const ref = useRef()
  useEffect(() => {
    const node = ref.current
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      className="modal"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-labelledby="dialog-title"
    >
      <div className="modal-content">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="modal-mark">{icon}</span>
            <h2 className="text-xl font-semibold tracking-tight" id="dialog-title">
              {title}
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close dialog" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function ImportDialog({ close, initial, chat, apply }) {
  const edit = initial.mode === 'edit'
  const [tab, setTab] = useState(
    initial.file || initial.archive ? 'file' : initial.sourceId || initial.link ? 'link' : 'paste',
  )
  const [url, setUrl] = useState(initial.link ? initial.text || '' : '')
  const [status, setStatus] = useState('')
  const abort = useRef()
  function stop() {
    abort.current?.abort()
    close()
  }
  async function fetchChat(sourceId) {
    if (!sourceId && !chatUrl(url)) {
      setError('Enter a chatgpt.com/c/ or chatgpt.com/share/ link.')
      return
    }
    if (!inExtension) {
      window.open(chatUrl(url), '_blank', 'noopener,noreferrer')
      setStatus('Open that tab and click Convert chat to PDF, or paste your conversation here.')
      return
    }
    abort.current = new AbortController()
    setLoading(true)
    setError('')
    setStatus(sourceId ? 'Reading this conversation…' : 'Opening ChatGPT…')
    try {
      const result = await importFromBrowser(
        { sourceId, url: sourceId ? '' : url },
        setStatus,
        abort.current.signal,
      )
      if (active.current) apply(result, null)
    } catch (err) {
      if (active.current) {
        setStatus('')
        report(err)
      }
    } finally {
      if (active.current) setLoading(false)
    }
  }
  const [images] = useState(() => new InlineImages())
  const [text, setText] = useState(() =>
    images.compact(edit ? serializeChat(chat.messages) : initial.link ? '' : initial.text || ''),
  )
  const imageInput = useRef()
  const [archive, setArchive] = useState(initial.archive || null)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const input = useRef(null)
  const area = useRef(null)
  const active = useRef(true)

  function report(err) {
    setError(
      err instanceof SyntaxError
        ? 'The file is not valid JSON. Try the original ChatGPT ZIP or paste a chat.'
        : err.message || 'Could not read this file.',
    )
  }
  function receive(source) {
    if (!active.current) return
    if (source.choices) {
      setArchive(source)
      setQuery('')
      setTab('file')
    } else apply(source, archive)
  }
  async function read(file) {
    if (!file || loading) return
    if (isImage(file)) {
      setTab('paste')
      setArchive(null)
      await addImage(file)
      return
    }
    setTab('file')
    setArchive(null)
    setLoading(true)
    setError('')
    try {
      receive(await openFile(file))
    } catch (err) {
      report(err)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    active.current = true
    if (initial.file) read(initial.file)
    if (initial.sourceId) fetchChat(initial.sourceId)
    return () => {
      active.current = false
      abort.current?.abort()
    }
  }, [])
  useEffect(() => {
    if (tab === 'paste') area.current?.focus()
  }, [tab])
  function submit() {
    if (!edit && chatUrl(text)) {
      setUrl(text.trim())
      setTab('link')
      setText('')
      return
    }
    setError('')
    try {
      receive(pastedSource(images.expand(text), edit ? chat.title : ''))
    } catch (err) {
      report(err)
    }
  }
  function insert(raw) {
    const data = images.compact(raw)
    const el = area.current
    const start = el?.selectionStart ?? text.length
    const end = el?.selectionEnd ?? text.length
    setText((t) => t.slice(0, start) + data + t.slice(end))
    requestAnimationFrame(() => {
      area.current?.focus()
      area.current?.setSelectionRange(start + data.length, start + data.length)
    })
  }
  async function addImage(file) {
    if (!file) return
    setError('')
    setLoading(true)
    try {
      insert(await imageMarkdown(file))
    } catch (err) {
      report(err)
    } finally {
      setLoading(false)
    }
  }
  function paste(e) {
    const link = chatUrl(e.clipboardData.getData('text/plain'))
    if (!edit && link && !text.trim()) {
      e.preventDefault()
      setUrl(link)
      setTab('link')
      return
    }
    const file = e.clipboardData.files[0]
    if (isImage(file) && !e.clipboardData.getData('text/plain')) {
      e.preventDefault()
      addImage(file)
      return
    }
    if (!e.clipboardData.getData('text/html')) return
    try {
      const data = clipboardChat(e.clipboardData)
      if (!data) return
      e.preventDefault()
      insert(data)
    } catch {
      /* The browser can still paste plain text. */
    }
  }
  const choices = archive?.choices.filter((r) => r.title.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <Dialog
      title={edit ? 'Edit conversation' : archive ? 'Choose a conversation' : 'Import chat'}
      close={stop}
      icon={edit ? <Pencil size={20} /> : <FileUp size={21} />}
    >
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          read(e.dataTransfer.files[0])
        }}
      >
        {!edit && !archive && (
          <div className="tab-row mb-5 grid grid-cols-3" role="tablist" aria-label="Import method">
            {['paste', 'link', 'file'].map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                disabled={loading}
                onClick={() => {
                  setTab(t)
                  setError('')
                }}
              >
                {t === 'link' ? (
                  <>
                    <Link2 size={16} />
                    Chat link
                  </>
                ) : t === 'paste' ? (
                  <>
                    <ClipboardPaste size={16} />
                    Paste chat
                  </>
                ) : (
                  <>
                    <FileUp size={16} />
                    Open file
                  </>
                )}
              </button>
            ))}
          </div>
        )}
        {tab === 'link' ? (
          <div className="link-pane">
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                <LoaderCircle className="animate-spin text-emerald-700" size={30} />
                <strong>{status}</strong>
                <p className="helper">Keep the chat tab open. Sign in there if prompted.</p>
              </div>
            ) : (
              <>
                <label className="grid gap-2">
                  <span className="field-label">ChatGPT conversation URL</span>
                  <input
                    className="control"
                    type="url"
                    value={url}
                    autoFocus
                    placeholder="https://chatgpt.com/c/…"
                    onChange={(e) => {
                      setUrl(e.target.value)
                      setStatus('')
                      setError('')
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') fetchChat()
                    }}
                  />
                </label>
                <p className="helper mt-3">
                  {inExtension
                    ? 'The link opens in this browser. Once the conversation loads, its messages will appear in your PDF preview.'
                    : 'The offline file can open the link. To read the conversation, use the included browser extension or paste the chat text.'}
                </p>
                <div className="link-help">
                  <strong>
                    {inExtension ? 'Already viewing the conversation?' : 'Add a button to ChatGPT'}
                  </strong>
                  <p className="helper">
                    {inExtension ? (
                      'Click Convert chat to PDF on the ChatGPT page to skip this step.'
                    ) : (
                      <>
                        Open <b>chrome://extensions</b>, turn on Developer mode and choose Load unpacked.
                        Select the <b>extension</b> folder in ChatToPDF. Refresh your conversation and click{' '}
                        <b>Convert chat to PDF</b>.
                      </>
                    )}
                  </p>
                </div>
                {status && (
                  <p className="helper mt-3" role="status">
                    {status}
                  </p>
                )}
              </>
            )}
          </div>
        ) : tab === 'paste' ? (
          <>
            <p className="helper mb-3">
              Paste Markdown or copied chat text. Put <b>You:</b> and <b>ChatGPT:</b> on separate lines to
              label each speaker. Unlabeled text becomes one reply.
            </p>
            <textarea
              className="paste-area"
              readOnly={loading}
              aria-label="Conversation text"
              ref={area}
              value={text}
              onChange={(e) => {
                setError('')
                setText(e.target.value)
              }}
              onPaste={paste}
              placeholder={
                'You:\nHow does an API work?\n\nChatGPT:\nAn API lets two applications communicate…'
              }
              spellCheck={false}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') submit()
              }}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="helper">SVG and Mermaid diagrams render automatically.</p>
              <button
                className="text-btn text-[#087e69]"
                disabled={loading}
                onClick={() => imageInput.current.click()}
              >
                <ImagePlus size={16} />
                Add image
              </button>
              <input
                type="file"
                aria-label="Image to insert"
                accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml,.svg"
                className="hidden"
                ref={imageInput}
                onChange={(e) => {
                  addImage(e.target.files[0])
                  e.target.value = ''
                }}
              />
            </div>
          </>
        ) : archive ? (
          <>
            <div className="search-row">
              <Search size={17} />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by title"
                aria-label="Search by title"
              />
            </div>
            <div className="archive-list">
              {choices.slice(0, 300).map(({ index, title, date }) => (
                <button
                  className="archive-item"
                  type="button"
                  key={index}
                  onClick={() => {
                    try {
                      apply(archive.open(index), archive)
                    } catch (err) {
                      report(err)
                    }
                  }}
                >
                  <FileText size={17} />
                  <span className="min-w-0 flex-1 truncate text-left">{title}</span>
                  {date && <small>{date}</small>}
                  <ChevronRight size={15} />
                </button>
              ))}
              {!choices.length && <p className="helper p-5 text-center">No matching titles.</p>}
            </div>
            <p className="helper mt-2">
              {choices.length > 300
                ? 'Showing the first 300 matches. Search to narrow the list.'
                : choices.length + (choices.length === 1 ? ' conversation' : ' conversations')}
            </p>
          </>
        ) : (
          <button
            type="button"
            disabled={loading}
            className={'drop-file ' + (drag ? 'drag' : '')}
            onClick={() => input.current.click()}
          >
            {loading ? (
              <>
                <LoaderCircle className="animate-spin" size={32} />
                Reading your file…
              </>
            ) : (
              <>
                <FolderOpen size={34} strokeWidth={1.6} />
                <strong>Drop a file here or browse</strong>
                <span>ChatGPT ZIP, JSON, HTML, Markdown, SVG or TXT</span>
              </>
            )}
          </button>
        )}
        <input
          type="file"
          className="hidden"
          ref={input}
          onChange={(e) => {
            read(e.target.files[0])
            e.target.value = ''
          }}
          accept=".zip,.json,.html,.htm,.md,.markdown,.txt,.svg"
        />
        {error && (
          <p role="alert" className="my-3 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck size={15} />
            Processed locally
          </span>
          <button type="button" className="btn secondary" onClick={stop}>
            Cancel
          </button>
          {tab === 'link' && !loading && (
            <button type="button" className="btn primary" disabled={!url.trim()} onClick={() => fetchChat()}>
              {inExtension ? (
                <>
                  <ArrowRight size={16} />
                  Import from link
                </>
              ) : (
                <>
                  <ExternalLink size={16} />
                  Open chat
                </>
              )}
            </button>
          )}
          {tab === 'paste' && (
            <button className="btn primary" disabled={!text.trim() || loading} onClick={submit}>
              {edit ? 'Apply changes' : 'Preview chat'}
              {edit ? <Check size={16} /> : <ArrowRight size={16} />}
            </button>
          )}
          {archive && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                setError('')
                setArchive(null)
              }}
            >
              Open another file
            </button>
          )}
        </div>
      </div>
    </Dialog>
  )
}

export function HelpDialog({ close, start, loadSample }) {
  return (
    <Dialog title="How to use ChatToPDF" close={close} icon={<FileText size={21} />}>
      <ol className="instructions">
        <li>
          <strong>Bring in a conversation</strong>
          <p>
            With the extension installed, open a conversation and click Convert chat to PDF. You can also use
            Chat link, or paste text with Ctrl+V or ⌘V.
          </p>
        </li>
        <li>
          <strong>For long chats, check the first and last messages</strong>
          <p>
            Open a ChatGPT data export ZIP or its conversations JSON file. Choose a chat by title. This keeps
            the original code fences, tables, and SVG or Mermaid source when available.
          </p>
        </li>
        <li>
          <strong>Check the preview</strong>
          <p>
            Use Edit chat to correct speaker labels or Markdown. Wrap code in triple backticks with a language
            name such as <code>java</code>. Complete SVG and Mermaid diagrams render automatically. If copied
            text loses a diagram, place the cursor where it belongs and use Add image. Remote images are
            skipped for privacy.
          </p>
        </li>
        <li>
          <strong>Save the PDF</strong>
          <p>
            Choose Download PDF to save to your computer. For native text and vector printing, open the arrow
            menu and select Print. Pick Save as PDF in the print dialog.
          </p>
        </li>
      </ol>
      <p className="helper my-5">
        The app keeps the current chat and any open archive in memory. Closing or refreshing this tab clears
        them.
      </p>
      <div className="flex justify-end gap-3">
        <button className="btn secondary" onClick={loadSample}>
          Load sample
        </button>
        <button className="btn primary" onClick={start}>
          Import chat
          <ArrowRight size={16} />
        </button>
      </div>
    </Dialog>
  )
}
