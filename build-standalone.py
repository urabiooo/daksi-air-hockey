from pathlib import Path
import re
root=Path(__file__).resolve().parent
pub=root/'public'
s=(pub/'index.html').read_text()
s=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>\n'+(pub/m[1]).read_text()+'\n</style>',s)
def script(m):
    code=(pub/m[1]).read_text()
    return '<script>\n'+code.replace('</script','<\\/script')+'\n</script>'
s=re.sub(r'<script src="([^"]+)"></script>',script,s)
(root/'LEURA_PLAY.html').write_text(s)
print('Built LEURA_PLAY.html:',(root/'LEURA_PLAY.html').stat().st_size,'bytes')
