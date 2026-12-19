#!/usr/bin/env python3
"""Render docs/IDEA-WRITEUP.md to a printable HTML page for Edge --print-to-pdf.

    py tools/md_to_print_html.py docs/IDEA-WRITEUP.md out.html
"""
import sys
from pathlib import Path

import markdown

SRC = Path(sys.argv[1])
OUT = Path(sys.argv[2])
body = markdown.markdown(SRC.read_text(encoding="utf-8"), extensions=["tables", "sane_lists"])
OUT.write_text("""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>%s</title>
<style>
  @page { margin: 18mm 16mm; }
  body { font: 11pt/1.55 Georgia, 'Times New Roman', serif; color: #111; max-width: 100%%; }
  h1 { font-size: 20pt; margin: 0 0 14pt; border-bottom: 1.5pt solid #111; padding-bottom: 6pt; }
  h2 { font-size: 13pt; margin: 18pt 0 6pt; page-break-after: avoid; }
  h3 { font-size: 11.5pt; }
  p, li { margin: 4pt 0; }
  table { border-collapse: collapse; margin: 8pt 0; font-size: 9.5pt; }
  th, td { border: 0.6pt solid #999; padding: 3pt 6pt; text-align: left; vertical-align: top; }
  th { background: #eee; }
  code { font: 9.5pt Consolas, monospace; background: #f3f3f3; padding: 0 2pt; }
  a { color: #0645ad; }
  blockquote { margin: 8pt 0; padding: 4pt 10pt; border-left: 2.5pt solid #ccc; color: #333; }
</style></head><body>
%s
</body></html>
""" % (SRC.stem, body), encoding="utf-8")
print(f"wrote {OUT}")
