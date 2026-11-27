"""Generate brand variants from the supplied folded-ribbon reference artwork.

The board is raster only. The exact source pixels are embedded in the SVG exports
until Meno Corp provides the original vector master.
"""
from pathlib import Path
from base64 import b64encode
from io import BytesIO
from PIL import Image

root = Path(__file__).resolve().parent
navy = '#00091F'
white = '#FFFFFF'
blue = '#005EF7'

def svg(width, height, content, viewbox=None):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="{viewbox or f"0 0 {width} {height}"}">{content}</svg>\n'

# The source board defines the crossing and rounded terminals more accurately
# than a freehand redraw. Keep one alpha silhouette for every variant.
source = Image.open(root / 'menocorp-reference-mark.png').convert('RGBA')
def mark(mode='colour'):
    artwork = source.copy()
    if mode != 'colour':
        fill = (255, 255, 255) if mode == 'white' else (0, 9, 31)
        artwork.putdata([(*fill, alpha) for *_, alpha in artwork.get_flattened_data()])
    out = BytesIO()
    artwork.save(out, format='PNG', optimize=True)
    encoded = b64encode(out.getvalue()).decode('ascii')
    return f'<image x="0" y="20" width="372" height="184" href="data:image/png;base64,{encoded}"/>'

for mode in ('colour', 'white', 'navy'):
    (root / f'menocorp-mark-{mode}.svg').write_text(svg(372, 224, mark(mode)))

# Full company signature: mark, company name and descriptor. The brand name is
# deliberately Meno Corp while legal/product copy may continue to say MenoCorp.
for surface, text in (('dark', white), ('light', navy)):
    content = f'''<g transform="translate(0 24) scale(.85)">{mark()}</g>
<text x="330" y="154" fill="{text}" font-family="Manrope, Arial, sans-serif" font-size="117" font-weight="500" letter-spacing="-7">Meno Corp</text>
<text x="337" y="208" fill="{text}" font-family="Manrope, Arial, sans-serif" font-size="20" font-weight="500" letter-spacing="8">INNOVATIVE SOFTWARE SOLUTIONS</text>'''
    (root / f'menocorp-lockup-{surface}.svg').write_text(svg(1140, 250, content))

# A compact wordmark for headers and a mark-only app tile for launchers.
for surface, text in (('dark', white), ('light', navy)):
    content = f'''<g transform="translate(0 6) scale(.36)">{mark()}</g>
<text x="145" y="77" fill="{text}" font-family="Manrope, Arial, sans-serif" font-size="68" font-weight="600" letter-spacing="-3">Meno Corp</text>'''
    (root / f'menocorp-header-{surface}.svg').write_text(svg(530, 102, content))

for surface, bg in (('light',white), ('dark',navy)):
    content = f'<rect width="512" height="512" rx="112" fill="{bg}"/><g transform="translate(23 111) scale(1.3)">{mark()}</g>'
    (root / f'meno-app-icon-{surface}.svg').write_text(svg(512, 512, content))


# The Meno app uses the four-part check/diamond from the separate product board.
# Keep it distinct from the two-peak Meno Corp company ribbon.
product_source = Image.open(root / 'meno-product-reference-mark.png').convert('RGBA')
def product_mark():
    out = BytesIO()
    product_source.save(out, format='PNG', optimize=True)
    encoded = b64encode(out.getvalue()).decode('ascii')
    return f'<image x="0" y="0" width="188" height="167" href="data:image/png;base64,{encoded}"/>'

(root / 'meno-product-mark-colour.svg').write_text(svg(188, 167, product_mark()))
for surface, bg in (('light', white), ('dark', navy)):
    content = f'<rect width="512" height="512" rx="112" fill="{bg}"/><g transform="translate(71 91) scale(1.97)">{product_mark()}</g>'
    (root / f'meno-product-app-icon-{surface}.svg').write_text(svg(512, 512, content))

# Run render.cjs to export the PNG variants from these raster-backed SVGs.
