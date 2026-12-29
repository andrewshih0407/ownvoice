"""Write product-site/smooth.html: the homepage as one file, with its CSS and scripts inlined.

    python scripts/build-smooth.py            # after any change to index.html or its files

index.html is the source. The pixel mode's files are left out.
"""
import re
import sys
from pathlib import Path

site = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / "product-site"
read = lambda name: (site / name).read_text(encoding="utf-8")

page = read("index.html")
page = page.replace('<link rel="stylesheet" href="/pixel.css" />\n', "").replace('<script src="/pixel.js"></script>\n', "")
page = page.replace('<link rel="stylesheet" href="/styles.css" />\n<link rel="stylesheet" href="/try.css" />',
                    "<style>\n" + read("styles.css") + read("try.css") + "</style>")
page = re.sub(r'<script src="/([\w-]+\.js)"></script>', lambda m: "<script>\n" + read(m[1]) + "</script>", page)
if re.search(r'<(script src|link rel="stylesheet" href)="/', page):
    sys.exit("something was not inlined")
(site / "smooth.html").write_text(page, encoding="utf-8")
print("smooth.html", len(page) // 1024, "KB")
