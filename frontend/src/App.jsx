import { useEffect, useRef, useState } from 'react'
import './App.css'

const API_BASE_URL = 'http://localhost:5000'
const API_URL = `${API_BASE_URL}/summarize/`

function App() {
  const [page, setPage] = useState('summarizer')
  const [file, setFile] = useState(null)
  const [mode, setMode] = useState('short')
  const [summary, setSummary] = useState('')
  const [returnedMode, setReturnedMode] = useState('short')
  const [history, setHistory] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [search, setSearch] = useState('')
  const inputRef = useRef(null)

  const loadHistory = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/history/`)
      if (response.ok) {
        const data = await response.json()
        setHistory(data.history || [])
      }
    } catch {
      setHistory([])
    }
  }

  useEffect(() => { loadHistory() }, [])

  const selectFile = (selectedFile) => {
    setError('')
    setSummary('')
    if (!selectedFile) return
    if (!selectedFile.name.toLowerCase().endsWith('.pdf')) {
      setFile(null)
      setError('Please select a valid PDF (.pdf) file.')
      return
    }
    if (selectedFile.size > 20 * 1024 * 1024) {
      setFile(null)
      setError('The PDF must be 20 MB or smaller.')
      return
    }
    setFile(selectedFile)
  }

  const handleSummarize = async () => {
    if (!file) {
      setError('Please choose a PDF before summarizing.')
      return
    }
    setLoading(true)
    setError('')
    setSummary('')

    const formData = new FormData()
    formData.append('pdf', file)
    formData.append('mode', mode)

    try {
      const response = await fetch(API_URL, { method: 'POST', body: formData })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not summarize this PDF.')
      setSummary(data.summary)
      setReturnedMode(data.mode)
      await loadHistory()
    } catch (requestError) {
      setError(requestError.message || 'Unable to connect to the Flask server.')
    } finally {
      setLoading(false)
    }
  }

  const downloadText = (text, filename) => {
    if (!text) return
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${filename || 'pdf'}-summary.txt`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const filteredHistory = history.filter((item) =>
    item.filename.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">PDF</div>
          <div><strong>PDF AI</strong><span>Summarizer</span></div>
        </div>
        <nav aria-label="Main navigation">
          <button className={page === 'summarizer' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('summarizer')}>
            <span className="nav-icon">⌂</span> Summarizer
          </button>
          <button className={page === 'history' ? 'nav-item active' : 'nav-item'} onClick={() => setPage('history')}>
            <span className="nav-icon">↻</span> History <b>{history.length}</b>
          </button>
        </nav>
        <div className="sidebar-footer"><span className="status-dot" /> Backend connected</div>
      </aside>

      <main className="workspace">
        {page === 'summarizer' ? (
          <>
            <header className="page-header">
              <div><span className="eyebrow">DOCUMENT TOOL</span><h1>AI PDF Summarizer</h1></div>
              <button className="history-link" onClick={() => setPage('history')}>View history</button>
            </header>

            <section className="workspace-grid">
              <div className="upload-card">
                <div className="card-heading"><div><span>01</span><h2>Upload document</h2></div><small>PDF · 20 MB max</small></div>
                <div
                  className={`drop-zone ${dragging ? 'dragging' : ''}`}
                  onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => { event.preventDefault(); setDragging(false); selectFile(event.dataTransfer.files[0]) }}
                  onClick={() => inputRef.current?.click()}
                  role="button" tabIndex={0}
                  onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click() }}
                >
                  <input ref={inputRef} type="file" accept="application/pdf,.pdf" onChange={(event) => selectFile(event.target.files[0])} hidden />
                  <div className="upload-icon">↑</div>
                  <strong>Drop your PDF here</strong>
                  <span>or <u>browse files</u></span>
                </div>

                {file && (
                  <div className="file-row">
                    <div className="pdf-icon">PDF</div>
                    <div className="file-meta"><strong title={file.name}>{file.name}</strong><span>{(file.size / 1024 / 1024).toFixed(2)} MB</span></div>
                    <button aria-label="Remove PDF" onClick={() => { setFile(null); setSummary(''); setError('') }}>×</button>
                  </div>
                )}

                <div className="summary-options">
                  <label>Summary length</label>
                  <div className="mode-switch">
                    <button className={mode === 'short' ? 'selected' : ''} onClick={() => setMode('short')}>Short</button>
                    <button className={mode === 'detailed' ? 'selected' : ''} onClick={() => setMode('detailed')} title="Generate a comprehensive summary with more supporting details">Detailed</button>
                  </div>
                </div>

                <button className="summarize-button" onClick={handleSummarize} disabled={loading || !file}>
                  {loading ? <><span className="spinner" /> Generating summary</> : <><span>✦</span> Summarize PDF</>}
                </button>
                {error && <div className="error-message" role="alert">{error}</div>}
              </div>

              <div className="summary-card">
                <div className="card-heading">
                  <div><span>02</span><h2>Generated summary</h2></div>
                  {summary && <button className="download-button" onClick={() => downloadText(summary, file?.name?.replace(/\.pdf$/i, '') || 'pdf')}>Download .txt</button>}
                </div>

                {loading ? (
                  <div className="summary-state"><div className="processing-ring" /><h3>Analyzing document</h3><p>Extracting and summarizing your PDF...</p></div>
                ) : summary ? (
                  <div className="summary-result"><div className="mode-label">{returnedMode === 'detailed' ? 'Detailed summary' : 'Short summary'}</div><p>{summary}</p></div>
                ) : (
                  <div className="summary-state empty"><div className="empty-icon">≡</div><h3>Your summary will appear here</h3><p>Upload a PDF and choose a summary length to begin.</p></div>
                )}
              </div>
            </section>
          </>
        ) : (
          <>
            <header className="page-header">
              <div><span className="eyebrow">DOCUMENT ARCHIVE</span><h1>Summary History</h1></div>
              <button className="primary-small" onClick={() => setPage('summarizer')}>+ New summary</button>
            </header>
            <section className="history-toolbar">
              <div className="search-box"><span>⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search PDF filenames..." /></div>
              <span>{filteredHistory.length} document{filteredHistory.length === 1 ? '' : 's'}</span>
            </section>

            {filteredHistory.length ? (
              <section className="history-grid">
                {filteredHistory.map((item, index) => (
                  <article className="history-card" key={`${item.timestamp}-${index}`}>
                    <div className="history-card-top"><div className="pdf-icon large">PDF</div><span className={`mode-pill ${item.mode}`}>{item.mode === 'detailed' ? 'Detailed' : 'Short'}</span></div>
                    <h3 title={item.filename}>{item.filename}</h3>
                    <time>{new Date(item.timestamp).toLocaleString()}</time>
                    <p>{item.summary}</p>
                    <button onClick={() => downloadText(item.summary, item.filename.replace(/\.pdf$/i, ''))}>Download summary</button>
                  </article>
                ))}
              </section>
            ) : (
              <div className="history-empty"><div className="empty-icon">↻</div><h2>No summaries yet</h2><p>Create your first PDF summary to build your history.</p><button className="primary-small" onClick={() => setPage('summarizer')}>Summarize a PDF</button></div>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default App
