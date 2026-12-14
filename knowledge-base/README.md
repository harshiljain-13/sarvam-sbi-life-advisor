# Knowledge base

SBI Life product and policy material that grounds the advisor's answers. It covers every product type the brief names: term, ULIP, savings/endowment, pension/annuity, child plan, and a health/CI rider. It also has customer-service and IRDAI material.

- **73 documents, 1,581 pages, 2,669 retrieval chunks.** All were downloaded on 2026-12-11 from public sbilife.co.in pages. The two IRDAI circulars come from third-party mirrors.
- **[CATALOG.md](CATALOG.md)** lists every document with its UIN, type, language, pages, extracted text and original URL.
- **[sources/SOURCE-LIST.md](sources/SOURCE-LIST.md)** explains why each document was chosen, the gaps, and the substitutes.

The PDFs in `sources/` are SBI Life's and IRDAI's published documents, copied unchanged from public sources (listed in CATALOG.md) for
this take-home assignment so the knowledge base can be rebuilt. Copyright stays with the publishers. This project is
not affiliated with or endorsed by SBI Life; all customer data in the repository is synthetic, and premiums are
indicative, not SBI Life's rates.

## Layout

```
knowledge-base/
├── manifest.json            # source of truth: one entry per document (tags, description, URL, priority)
├── CATALOG.md               # generated table of everything below
├── sources/                 # original PDFs, by category
│   ├── term/ ulip/ savings/ pension/ child/ rider/
│   ├── service/             # handbooks (EN + HI), grievance procedure, forms, ULIP newsletter
│   ├── regulatory/          # IRDAI master circulars
│   ├── application/         # proposal-form references (backend design only, not uploaded to the agent)
│   ├── download-log.json    # HTTP status, bytes, SHA-256, page count per file
│   └── SOURCE-LIST.md
├── processed/
│   ├── docs/<id>.md         # one Markdown file per document: YAML front matter + text with <!-- page N --> markers
│   ├── chunks.jsonl         # ~1,500-character chunks with metadata, for our own retrieval and evals
│   └── catalog.json         # manifest + detected UIN, language, pages, QA flags
└── scripts/
    ├── build_manifest.py    # edit the tables here to add or remove documents
    ├── download_sources.py  # fetch every PDF in the manifest
    ├── process_sources.py   # extract text (OCR where needed), tag, chunk
    └── build_catalog_md.py  # regenerate CATALOG.md
```

## Document ids and tags

Each id is `<product-id>--<doc-type>` for product documents, for example `smart-shield-plus--cis`, and a plain slug for everything else.

Every document, Markdown file and chunk carries these fields:

| Field | Values / meaning |
|---|---|
| `category` | `term`, `ulip`, `savings`, `pension`, `child`, `rider`, `service`, `regulatory`, `application` |
| `doc_type` | `brochure` (benefits, eligibility, examples) · `policy_document` (legal contract) · `cis` (IRDAI one-page key facts) · `sales_guide` · `handbook` · `procedure` · `form` · `fund_report` · `regulation` · `proposal_form_reference` |
| `product_id`, `product_name`, `plan_type` | Which product it is about, and its IRDAI classification |
| `uin` | IRDAI Unique Identification Number, detected from the text. The letter shows the type: N = non-linked product, L = linked product, B = non-linked rider, A = linked rider |
| `priority` | `P0` needed for the brief · `P1` comparisons and depth · `P2` optional |
| `language` | `en` or `hi` |
| `topics` | e.g. `benefits`, `eligibility`, `exclusions`, `free_look`, `claims`, `grievance`, `nomination` |
| `include_in_agent_kb` | `false` only for the two proposal-form references |
| `description` | One-line summary of the product plus what this kind of document contains |
| `source_url`, `page_start`/`page_end` (chunks) | For citations |

## What to upload to Sarvam Managed Agents

Upload `processed/docs/*.md` where `include_in_agent_kb` is true (71 files). Clean text with front matter carries the metadata, and Markdown avoids relying on the platform's own PDF parsing. The page markers allow citations such as "Smart Shield Plus brochure, p. 12".

Suggested order if the platform limits size:

1. **P0 (27 docs).** The six main products, the Waiver of Premium rider, both handbooks, the grievance procedure and the IRDAI policyholder circular.
2. **P1.** Comparison products and the remaining riders.
3. **P2.** Optional extras.

`chunks.jsonl` is not for upload. It is for our own evals, such as checking whether a retrieved chunk came from the right product, and as a fallback retriever.

## Processing notes

- **Text extraction** uses `pdftotext -layout`, page by page.
- **OCR (Tesseract 5)** is used for two documents.
    - The **Hindi handbook** uses a legacy non-Unicode Devanagari font, so plain extraction returns gibberish like `Eg~rAmB© bmB$`. OCR with `hin+eng` gives real Unicode Hindi. It has a few OCR slips, mostly English words inside Hindi lines. Page 4 is image-only and came out empty.
    - The **IRDAI operations circular** is a scan with no text layer.
- **UIN detection** takes the first UIN on the earliest pages whose type letter matches the document. Brochures also print the UINs of attachable riders, so a simple "most common UIN" picks the wrong one. Two documents use manual overrides, noted in `process_sources.py`.
- **QA check.** Each product document's text is checked to contain its own product name, which catches a generic SBI Life URL that now points at a different product. All passed.

## Known gaps

- **No current standalone critical-illness rider.** The Waiver of Premium rider (111B048V01) is SBI Life's current individual *health* rider and is triggered by critical illness. The withdrawn Criti Care 13 rider (111B025V02) is included for reference only, inside the old Smart Shield policy document.
- **No public individual proposal form** and **no published underwriting rules.** Both will be designed as synthetic artefacts in `backend/`.
- **No static benefit illustrations.** SBI Life generates these per quote, so the brochures' worked examples stand in.
- **Little native-Hindi source material.** Only the policyholder handbook is in Hindi. Hindi answers about products will be translations of English sources, which the evals should test for.

## Rebuild from scratch

```bash
# needs: curl, poppler-utils (pdftotext, pdfinfo, pdftoppm), tesseract-ocr + tesseract-ocr-hin
python3 knowledge-base/scripts/build_manifest.py
python3 knowledge-base/scripts/download_sources.py      # add --force to re-download
python3 knowledge-base/scripts/process_sources.py       # OCR pages are cached in processed/.ocr-cache (git-ignored)
python3 knowledge-base/scripts/build_catalog_md.py
```

Compare `sources/download-log.json` hashes after a re-download to spot documents SBI Life has changed.
