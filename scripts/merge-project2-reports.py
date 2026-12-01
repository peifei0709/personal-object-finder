"""Merge the approved reports without rebuilding their source pages.

Requires PyMuPDF: python -m pip install pymupdf
"""
from pathlib import Path
import pymupdf

root = Path(__file__).resolve().parents[1]
folder = root / 'output/pdf/current'
parts = [
    ('03_Data_Documentation.pdf', '3. Data Documentation'),
    ('04_Model_Results.pdf', '4. Model Results'),
    ('05_System_Documentation.pdf', '5. System Documentation'),
]
destination = folder / 'Project2_Documentation_Report.pdf'
merged = pymupdf.open()
bookmarks = []
expected = []
for filename, title in parts:
    with pymupdf.open(folder / filename) as source:
        bookmarks.append([1, title, len(merged) + 1])
        expected.extend((page.get_text(), len(page.get_links())) for page in source)
        merged.insert_pdf(source, links=True, annots=True)
merged.set_toc(bookmarks)
merged.set_metadata({
    'title': 'Personal Object Finder — Project 2 Documentation Report',
    'author': 'Fei Pei, Mustafa Khattak, Ndeye Coumba',
    'subject': 'Data Documentation, Model Results, and System Documentation',
})
merged.save(destination, garbage=4, deflate=True)
merged.close()
with pymupdf.open(destination) as result:
    assert len(result) == len(expected), 'Page count changed'
    for page, (text, link_count) in zip(result, expected):
        assert page.get_text() == text, f'Text changed on page {page.number + 1}'
        assert len(page.get_links()) == link_count, f'Links changed on page {page.number + 1}'
    assert result.get_toc() == bookmarks
    print(f'{destination}: {len(result)} pages; all text and links preserved')
