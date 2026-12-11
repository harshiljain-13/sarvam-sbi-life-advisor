"""Downloads every document in manifest.json into knowledge-base/sources/.

    python3 knowledge-base/scripts/download_sources.py [--force]

Writes sources/download-log.json with HTTP status, size, SHA-256 and page count
for each file, so a re-download can be checked against what was committed.
"""
import hashlib, json, subprocess, sys
from pathlib import Path

KB = Path(__file__).resolve().parents[1]
UA = "Mozilla/5.0 (X11; Linux x86_64) kb-downloader"

def pages(path):
    try:
        out = subprocess.run(["pdfinfo", str(path)], capture_output=True, text=True, timeout=60).stdout
        for line in out.splitlines():
            if line.startswith("Pages:"):
                return int(line.split()[1])
    except Exception:
        pass
    return None

def main():
    force = "--force" in sys.argv
    manifest = json.loads((KB / "manifest.json").read_text())
    log = []
    for doc in manifest["documents"]:
        dest = KB / doc["local_path"]
        dest.parent.mkdir(parents=True, exist_ok=True)
        status = "cached"
        if force or not dest.exists():
            r = subprocess.run(["curl", "-sSL", "--retry", "2", "-A", UA, "-o", str(dest),
                                "-w", "%{http_code}", doc["source_url"]],
                               capture_output=True, text=True, timeout=300)
            status = r.stdout.strip() or r.stderr.strip()
        ok = dest.exists() and dest.read_bytes()[:5] == b"%PDF-"
        entry = {"id": doc["id"], "http": status, "is_pdf": ok}
        if ok:
            data = dest.read_bytes()
            entry.update(bytes=len(data), sha256=hashlib.sha256(data).hexdigest(), pages=pages(dest))
        else:
            entry["error"] = "not a PDF"
        log.append(entry)
        print(f"{'OK ' if ok else 'BAD'} {doc['id']} {status} {entry.get('pages')}p")
    (KB / "sources" / "download-log.json").write_text(json.dumps(log, indent=2) + "\n")
    bad = [e["id"] for e in log if not e["is_pdf"]]
    print(f"\n{len(log) - len(bad)}/{len(log)} downloaded as PDFs. Failed: {bad}")

if __name__ == "__main__":
    main()
