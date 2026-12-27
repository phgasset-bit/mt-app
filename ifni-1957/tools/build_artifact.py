# Genera dist/index.html: versión de una sola página para jugar en el navegador (three.js desde CDN, JS en línea).
import re, pathlib, shutil
raiz = pathlib.Path(__file__).resolve().parent.parent
www = raiz / 'www'; dist = raiz / 'dist'; dist.mkdir(exist_ok=True)
s = (www / 'index.html').read_text()
s = re.sub(r'<!doctype html>\s*<html[^>]*>\s*<head>\s*<meta charset="utf-8">\s*', '', s)
s = s.replace('</head>\n<body>\n', '').replace('</body>\n</html>\n', '')
s = re.sub(r'<meta name="viewport"[^>]*>\n', '', s)
s = s.replace('<script src="lib/three.min.js"></script>', '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>')
for m in re.findall(r'<script src="js/([a-z]+)\.js"></script>', s):
    s = s.replace(f'<script src="js/{m}.js"></script>', '<script>\n' + (www / 'js' / f'{m}.js').read_text() + '\n</script>')
assert 'src="js/' not in s, 'quedan scripts sin incrustar'
# solo en esta versión web de pruebas: todas las campañas abiertas (el APK no lleva esta marca)
s = s.replace('<script src="https://cdnjs', '<script>window.IFNI_PRUEBAS = true;</script>\n<script src="https://cdnjs', 1); assert 'IFNI_PRUEBAS = true' in s
s = s.replace('>Versión ', '>PRUEBAS · campañas abiertas · Versión ', 1)
(dist / 'index.html').write_text(s)
if (dist / 'audio').exists(): shutil.rmtree(dist / 'audio')
shutil.copytree(www / 'audio', dist / 'audio')
if (dist / 'modelos').exists(): shutil.rmtree(dist / 'modelos')
(dist / 'modelos').mkdir(exist_ok=True)
shutil.copy(www / 'modelos' / 'humanos.json', dist / 'modelos' / 'humanos.json')
import base64
(dist / 'modelos' / 'humanos.b64.txt').write_text(base64.b64encode((www / 'modelos' / 'humanos.bin').read_bytes()).decode())
print('dist/index.html', len(s) // 1024, 'KB')
