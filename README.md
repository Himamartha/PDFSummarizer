# AI-Powered PDF Summarizer

A simple React + Flask application that extracts text from PDF files and summarizes it with `sshleifer/distilbart-cnn-12-6`.

## Run backend

Open Terminal 1:

```powershell
cd C:\Users\Himavarshitha\PDFSummarizer\backend
python -m pip install -r requirements.txt
python app.py
```

The backend runs at `http://localhost:5000`. The first startup downloads and caches the Hugging Face model. NVIDIA GPUs are used automatically when available.

## Run frontend

Open Terminal 2:

```powershell
cd C:\Users\Himavarshitha\PDFSummarizer\frontend
npm install
npm run dev
```

Open the local address printed by Vite (normally `http://localhost:5173`).

## Testing

1. Upload a text-based PDF of no more than 20 MB.
2. Choose Short or Detailed summary mode.
3. Click **Summarize PDF**.
4. Wait for model processing and review the summary.
5. Click **Download Summary** to save the TXT file.

Scanned/image-only PDFs display an OCR-not-supported message. Corrupted, empty, and non-PDF files are rejected with clear errors.
