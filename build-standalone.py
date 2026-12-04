from pathlib import Path
import base64
import re
root=Path(__file__).resolve().parent
pub=root/'public'
s=(pub/'index.html').read_text()
s=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>\n'+(pub/m[1]).read_text()+'\n</style>',s)
def image_source(match):
    asset = pub / match[1]
    encoded = base64.b64encode(asset.read_bytes()).decode('ascii')
    return 'src="data:image/webp;base64,' + encoded + '"'

s = re.sub(r'src="(assets/[a-z0-9-]+\.webp)"', image_source, s)

def script(m):
    code=(pub/m[1]).read_text()
    return '<script>\n'+code.replace('</script','<\\/script')+'\n</script>'
s=re.sub(r'<script src="([^"]+)"></script>',script,s)
(root/'LEURA_PLAY.html').write_text(s)
print('Built LEURA_PLAY.html:',(root/'LEURA_PLAY.html').stat().st_size,'bytes')
