"""Build the same UI and local assets into a single offline practice HTML."""
import base64
import functools
import re
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent
public = root / 'public'
html = (public / 'index.html').read_text()

@functools.lru_cache()
def asset_uri(path):
    mime = {'.webp': 'image/webp', '.woff2': 'font/woff2'}[Path(path).suffix]
    encoded = base64.b64encode((public / path).read_bytes()).decode('ascii')
    return f'data:{mime};base64,{encoded}'

def stylesheet(match):
    css = (public / match[1]).read_text()
    css = re.sub(r"url\(['\"]?(assets/[\w./-]+\.(?:webp|woff2))['\"]?\)",
                 lambda m: "url('" + asset_uri(m[1]) + "')", css)
    return '<style>\n' + css + '\n</style>'

def script(match):
    code = (public / match[1]).read_text().replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'

html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', stylesheet, html)
html = re.sub(r'src="(assets/[\w./-]+\.webp)"', lambda m: 'src="' + asset_uri(m[1]) + '"', html)
html = re.sub(r'<script src="([^"]+)"></script>', script, html)
(root / 'LEURA_PLAY.html').write_text(html)
print('Built LEURA_PLAY.html:', (root / 'LEURA_PLAY.html').stat().st_size, 'bytes')
subprocess.run([sys.executable, str(root / 'scripts' / 'update-manifest.py')], check=True)
