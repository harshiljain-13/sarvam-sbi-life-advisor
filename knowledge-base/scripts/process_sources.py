"""Turns downloaded PDFs into tagged Markdown and retrieval chunks.

    python3 knowledge-base/scripts/process_sources.py

For each manifest entry it:
  1. extracts text page by page (pdftotext -layout),
  2. detects the IRDAI UIN(s) and the language (share of Devanagari letters),
  3. checks the product name actually appears in the text (catches a generic
     SBI Life URL that has been re-pointed to a different product),
  4. writes processed/docs/<id>.md with YAML front matter + page markers,
  5. writes processed/chunks.jsonl (one JSON object per chunk, with metadata),
  6. writes processed/catalog.json (manifest + detected fields + QA flags).
"""
import json, os, re, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

KB = Path(__file__).resolve().parents[1]
OUT = KB / "processed"
UIN_RE = re.compile(r"\b111[A-Z]\d{3}V\d{2}\b")
CHUNK_CHARS, OVERLAP = 1500, 200

# Documents whose embedded text is unusable and must be OCR'd (Tesseract language codes).
#  - The Hindi handbook uses a legacy non-Unicode Devanagari font (SHREE-DEV), so
#    pdftotext returns Latin gibberish; OCR recovers real Unicode Hindi.
#  - The IRDAI operations circular is a scanned image with no text layer.
OCR_DOCS = {"policyholder-handbook-hi": "hin+eng", "irdai-mc-operations-allied-2024": "eng"}
# Where automatic UIN detection cannot work (the legacy rider sits inside another product's document).
UIN_OVERRIDE = {
    "criti-care-13-legacy--policy_document": "111B025V02",
    "smart-annuity-plus--brochure": "111N134V10",  # brochure text never prints the UIN; taken from its policy document
}
OCR_CACHE = KB / "processed" / ".ocr-cache"

def page_texts(pdf):
    out = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True, timeout=300).stdout
    return out.split("\f")

def ocr_page_texts(pdf, doc_id, lang):
    """OCR every page at 300 dpi; results are cached so re-runs are fast."""
    cache = OCR_CACHE / doc_id
    if not (cache / "done").exists():
        cache.mkdir(parents=True, exist_ok=True)
        if not list(cache.glob("p-*.png")):
            subprocess.run(["pdftoppm", "-r", "300", "-png", str(pdf), str(cache / "p")], check=True, timeout=1800)
        imgs = sorted(cache.glob("p-*.png"))
        env = {**os.environ, "OMP_THREAD_LIMIT": "1"}  # one thread per tesseract; parallelise across pages
        def ocr(img):
            txt = img.with_suffix(".txt")
            if txt.exists() and txt.stat().st_size > 0:
                return
            subprocess.run(["tesseract", str(img), str(img.with_suffix("")), "-l", lang],
                           capture_output=True, timeout=900, env=env)
        with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as ex:
            list(ex.map(ocr, imgs))
        for img in imgs:
            img.unlink()
        (cache / "done").write_text("ok")
    return [t.read_text() for t in sorted(cache.glob("p-*.txt"))]

def clean(t):
    t = t.replace(" ", " ")
    t = re.sub(r"[ \t]+", " ", t)
    t = re.sub(r" *\n *", "\n", t)
    t = re.sub(r"\n{3,}", "\n\n", t)
    return t.strip()

def language(text):
    deva = len(re.findall(r"[ऀ-ॿ]", text))
    latin = len(re.findall(r"[A-Za-z]", text))
    total = deva + latin or 1
    if deva / total > 0.5: return "hi"
    if deva / total > 0.1: return "hi+en"
    return "en"

def name_key(name):
    # "SBI Life - Smart Shield Plus" -> "smart shield plus"
    n = re.sub(r"\(.*?\)", "", name).split("-", 1)[-1]
    return re.sub(r"\s+", " ", n).strip().lower()

def chunks(pages):
    """Paragraph-aware chunks that never cross a page boundary marker loss: each chunk records its page range."""
    paras = []
    for i, p in enumerate(pages, 1):
        for para in re.split(r"\n\s*\n", p):
            para = para.strip()
            if para:
                paras.append((i, para))
    cur, cur_pages, res = "", [], []
    for pg, para in paras:
        if cur and len(cur) + len(para) > CHUNK_CHARS:
            res.append((cur, cur_pages))
            tail = cur[-OVERLAP:]
            cur, cur_pages = tail, [cur_pages[-1]]
        cur = (cur + "\n\n" + para).strip()
        cur_pages.append(pg)
    if cur:
        res.append((cur, cur_pages))
    return [(t, min(p), max(p)) for t, p in res]

def pick_uins(pages, category):
    """Main UIN = first UIN on the earliest pages whose type letter fits the document.
    IRDAI UIN letters: N = non-linked product, L = linked product, B/A = non-linked/linked rider.
    Brochures also list attachable riders' UINs, so a plain most-common count picks the wrong one."""
    want = "AB" if category == "rider" else "NL"
    ordered = []
    for p in pages:
        for u in UIN_RE.findall(p):
            if u not in ordered:
                ordered.append(u)
    main = [u for u in ordered if u[3] in want] or ordered
    return main[:1] + [u for u in ordered if u not in main[:1]]

def yaml_front(d):
    lines = ["---"]
    for k, v in d.items():
        lines.append(f"{k}: {json.dumps(v, ensure_ascii=False)}")
    lines.append("---")
    return "\n".join(lines)

def main():
    manifest = json.loads((KB / "manifest.json").read_text())
    (OUT / "docs").mkdir(parents=True, exist_ok=True)
    catalog, n_chunks = [], 0
    with open(OUT / "chunks.jsonl", "w") as cf:
        for doc in manifest["documents"]:
            pdf = KB / doc["local_path"]
            raw = ocr_page_texts(pdf, doc["id"], OCR_DOCS[doc["id"]]) if doc["id"] in OCR_DOCS else page_texts(pdf)
            pages = [clean(p) for p in raw]
            while pages and not pages[-1]:
                pages.pop()
            full = "\n".join(pages)
            uins = pick_uins(pages, doc["category"])
            if doc["id"] in UIN_OVERRIDE:
                uins = [UIN_OVERRIDE[doc["id"]]] + [u for u in uins if u != UIN_OVERRIDE[doc["id"]]]
            lang = language(full)
            flags = []
            if len(full) < 500: flags.append("little_or_no_text (scanned? needs OCR)")
            if doc["product_name"] and name_key(doc["product_name"]) not in re.sub(r"\s+", " ", full.lower()):
                flags.append("product_name_not_found_in_text")
            meta = {k: doc[k] for k in ("id", "title", "insurer", "product_id", "product_name", "category",
                                        "plan_type", "doc_type", "priority", "include_in_agent_kb",
                                        "description", "topics", "source_url")}
            meta.update(uin=uins[0] if uins else None, other_uins=uins[1:6], language=lang,
                        pages=len(pages), retrieved_on=manifest["retrieved_on"])
            body = "\n\n".join(f"<!-- page {i} -->\n{p}" for i, p in enumerate(pages, 1) if p)
            (OUT / "docs" / f"{doc['id']}.md").write_text(
                yaml_front(meta) + f"\n\n# {doc['title']}\n\n> {doc['description']}\n\n" + body + "\n")
            if doc["include_in_agent_kb"]:
                for j, (text, p0, p1) in enumerate(chunks(pages)):
                    cf.write(json.dumps({
                        "chunk_id": f"{doc['id']}#{j:03d}", "doc_id": doc["id"], "text": text,
                        "page_start": p0, "page_end": p1,
                        **{k: meta[k] for k in ("title", "product_id", "product_name", "category", "doc_type",
                                                "uin", "language", "priority", "topics", "source_url")},
                    }, ensure_ascii=False) + "\n")
                    n_chunks += 1
            catalog.append({**meta, "chars": len(full), "qa_flags": flags})
            print(f"{'!!' if flags else 'ok'} {doc['id']:55s} uin={meta['uin']} lang={lang} p={len(pages)} {flags}")
    (OUT / "catalog.json").write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n")
    print(f"\n{len(catalog)} docs, {n_chunks} chunks")

if __name__ == "__main__":
    main()
