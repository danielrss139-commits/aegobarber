# Gera os ícones do app (PWA/iOS) a partir do escudo AEGO: fundo liso claro, logo centrado, sem quadrado interno.
# Uso: python3 scripts/icones.py
from PIL import Image
import os
RAIZ = os.path.join(os.path.dirname(__file__), '..', 'demo')
FUNDO = (250, 250, 248, 255)   # #fafaf8 (mesmo do manifest background_color e da tela de abertura)
logo = Image.open(os.path.join(RAIZ, 'img', 'aego-escudo.png')).convert('RGBA')
logo = logo.crop(logo.getbbox())

def icone(lado, frac, nome):
    tela = Image.new('RGBA', (lado, lado), FUNDO)
    alvo = round(lado * frac)
    esc = alvo / max(logo.size)
    l = logo.resize((max(1, round(logo.width * esc)), max(1, round(logo.height * esc))), Image.LANCZOS)
    tela.alpha_composite(l, ((lado - l.width) // 2, (lado - l.height) // 2))
    tela.convert('RGB').save(os.path.join(RAIZ, 'icons', nome), optimize=True)

icone(192, .60, 'icon-192.png')
icone(512, .60, 'icon-512.png')
icone(512, .50, 'icon-maskable-512.png')   # zona segura = círculo de 80%; 50% fica folgado dentro
icone(180, .62, 'apple-touch-icon.png')    # iOS arredonda os cantos sozinho
print('ok')
