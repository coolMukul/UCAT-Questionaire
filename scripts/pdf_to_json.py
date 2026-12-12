import argparse
import json
import sys
from pathlib import Path


def parse_pdf(pdf_path: Path) -> dict:
    try:
        from pypdf import PdfReader
    except ImportError as error:
        raise RuntimeError(
            "Missing PDF dependency. Install it with: python -m pip install pypdf"
        ) from error

    reader = PdfReader(str(pdf_path))
    pages = []
    for number, page in enumerate(reader.pages, start=1):
        text = page.extract_text() or ""
        pages.append({"page": number, "text": text})

    return {
        "source": str(pdf_path),
        "pageCount": len(reader.pages),
        "pages": pages,
    }


def render_pages(pdf_path: Path, output_dir: Path, scale: float = 1.5) -> int:
    try:
        import pymupdf
    except ImportError as error:
        raise RuntimeError(
            "Missing PDF dependency. Install it with: python -m pip install -r requirements.txt"
        ) from error

    output_dir.mkdir(parents=True, exist_ok=True)
    document = pymupdf.open(str(pdf_path))
    for number, page in enumerate(document, start=1):
        image = page.get_pixmap(
            matrix=pymupdf.Matrix(scale, scale),
            alpha=False,
        )
        image.save(output_dir / f"page-{number}.png")
    return len(document)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Extract PDF text and page structure for questionnaire conversion."
    )
    parser.add_argument("pdf", type=Path, help="Path to the source PDF")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        help="Output JSON path (default: <pdf-name>.extracted.json)",
    )
    parser.add_argument(
        "--render",
        type=Path,
        help="Render every PDF page as PNG into this directory",
    )
    args = parser.parse_args()

    pdf_path = args.pdf.expanduser().resolve()
    if not pdf_path.is_file():
        parser.error(f"PDF file not found: {pdf_path}")

    output_path = args.output or pdf_path.with_suffix(".extracted.json")
    output_path = output_path.expanduser().resolve()

    try:
        result = parse_pdf(pdf_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_text(
            json.dumps(result, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        if args.render:
            rendered = render_pages(pdf_path, args.render.expanduser().resolve())
            print(f"Rendered {rendered} pages to {args.render.expanduser().resolve()}")
    except Exception as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1

    print(f"Extracted {result['pageCount']} pages to {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
