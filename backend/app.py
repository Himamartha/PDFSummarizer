from flask import Flask, request, jsonify
from flask_cors import CORS
import fitz
import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer, pipeline
from collections import deque
from datetime import datetime, timezone
import os
import pytesseract
from PIL import Image

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})

MODEL_NAME = "sshleifer/distilbart-cnn-12-6"
MAX_PDF_SIZE = 20 * 1024 * 1024
summary_history = deque(maxlen=20)

# Tesseract reads text from scanned pages and embedded PDF images.
TESSERACT_PATH = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
if os.path.exists(TESSERACT_PATH):
    pytesseract.pytesseract.tesseract_cmd = TESSERACT_PATH


# Load the tokenizer and model once at startup.
device = 0 if torch.cuda.is_available() else -1
tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_NAME)
summarizer = pipeline(
    "summarization",
    model=model,
    tokenizer=tokenizer,
    device=device,
)

request_history = deque(maxlen=100)


def extract_chunks(text, max_tokens=850):
    """Split text using the model tokenizer so chunks fit in DistilBART."""
    paragraphs = [p.strip() for p in text.split("\n") if p.strip()] 
    token_ids = tokenizer(" ".join(paragraphs), add_special_tokens=False)["input_ids"]

    chunks = []
    for start in range(0, len(token_ids), max_tokens):
        chunk_ids = token_ids[start:start + max_tokens]
        chunk = tokenizer.decode(chunk_ids, skip_special_tokens=True).strip()
        if chunk:
            chunks.append(chunk)
    return chunks


def summarize_text(text, detailed=False):
    chunks = extract_chunks(text)
    if not chunks:
        raise ValueError("No readable text could be found in the PDF.")

    # DistilBART uses 1024-token input; 850 leaves room for special tokens.
    if detailed:
        # Detailed mode retains substantially more context and key findings.
        min_ratio, max_length = 0.35, 420
    else:
        min_ratio, max_length = 0.20, 90

    chunk_summaries = []
    for chunk in chunks:
        # Keep the minimum proportionate to each chunk to avoid overly short output.
        token_count = len(tokenizer(chunk, add_special_tokens=False)["input_ids"])
        min_length = min(40, max(5, int(token_count * min_ratio)))
        effective_max = max(min_length + 1, min(max_length, max(min_length + 20, token_count)))

        result = summarizer(
            chunk,
            max_length=effective_max,
            min_length=min_length,
            do_sample=False,
        )
        chunk_summaries.append(result[0]["summary_text"].strip())

    if len(chunk_summaries) == 1:
        return chunk_summaries[0]

    # Detailed mode keeps the distinct chunk summaries instead of recompressing
    # them into one short paragraph. This preserves substantially more PDF content.
    if detailed:
        detailed_sections = "\n\n".join(
            f"Section {index}: {section}"
            for index, section in enumerate(chunk_summaries, start=1)
        )
        return "Detailed Summary\n\n" + detailed_sections

    # Short mode summarizes the combined chunk summaries once for a concise result.
    combined = " ".join(chunk_summaries)
    combined_tokens = len(tokenizer(combined, add_special_tokens=False)["input_ids"])

    if detailed:
        final_max, final_min = 500, 160
    else:
        final_max, final_min = 180, 50

    final_max = min(final_max, max(final_min + 20, combined_tokens))
    final_result = summarizer(
        combined,
        max_length=final_max,
        min_length=min(final_min, final_max - 1),
        do_sample=False,
    )
    return final_result[0]["summary_text"].strip()


def extract_image_text(pdf):
    """OCR page images with Tesseract."""
    image_text = []
    for page_number, page in enumerate(pdf, start=1):
        pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
        image = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
        try:
            text = pytesseract.image_to_string(image, lang="eng")
            if text.strip():
                image_text.append(f"[Page {page_number} image text]\n{text.strip()}")
        except Exception:
            app.logger.warning("OCR failed on page %s", page_number)
    return "\n".join(image_text)


@app.post("/summarize/")
def summarize_pdf():
    uploaded_file = request.files.get("pdf")
    if uploaded_file is None:
        return jsonify({"error": "No PDF file was uploaded."}), 400

    filename = uploaded_file.filename or ""
    if not filename.lower().endswith(".pdf"):
        return jsonify({"error": "Only PDF (.pdf) files are supported."}), 400

    pdf_bytes = uploaded_file.read(MAX_PDF_SIZE + 1)
    if not pdf_bytes:
        return jsonify({"error": "The uploaded PDF is empty."}), 400
    if len(pdf_bytes) > MAX_PDF_SIZE:
        return jsonify({"error": "PDF size exceeds the 20 MB limit."}), 413

    try:
        pdf = fitz.open(stream=pdf_bytes, filetype="pdf")
        if pdf.page_count == 0:
            pdf.close()
            return jsonify({"error": "The PDF contains no pages."}), 400

        page_text = []
        for page in pdf:
            page_text.append(page.get_text("text"))

        # OCR embedded/scanned visual text from every page.
        ocr_text = extract_image_text(pdf)
        pdf.close()
    except (fitz.FileDataError, RuntimeError) as exc:
        return jsonify({"error": "The uploaded file is not a valid or readable PDF."}), 400

    text = "\n".join(page_text).strip()
    if ocr_text.strip():
        text = "\n".join(part for part in (text, ocr_text) if part.strip()).strip()

    if not text:
        return jsonify({
            "error": "No readable text or recognizable text in images was found in this PDF."
        }), 400

    try:
        detailed = request.form.get("mode", "short") == "detailed"
        summary = summarize_text(text, detailed=detailed)
        summary_history.appendleft({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "filename": filename,
            "mode": "detailed" if detailed else "short",
            "summary": summary,
        })
        return jsonify({"summary": summary, "mode": "detailed" if detailed else "short"})
    except Exception as exc:
        app.logger.exception("Summarization failed")
        return jsonify({"error": "Summarization failed. Please try another PDF or a shorter document."}), 500


@app.get("/history/")
def summary_history_endpoint():
    return jsonify({"history": list(summary_history)})


@app.get("/")
def health_check():
    return jsonify({"status": "ok", "model": MODEL_NAME})


@app.get("/history/")
def get_history():
    return jsonify(list(request_history))


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
