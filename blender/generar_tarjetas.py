"""Genera una tarjeta por cada temática a partir de la plantilla TARJETAS BR-02.

Uso:  python generar_tarjetas.py
Lee las temáticas de PROYECTO.md y alterna los colores cian, magenta y amarillo.
Salida: public/assets/tarjetas/tarjeta_01.png ... y una hoja de contacto.
"""
import os
import re
import numpy as np
from PIL import Image, ImageDraw, ImageFont

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APOYO = os.path.join(RAIZ, "Material de Apoyo")
SALIDA = os.path.join(RAIZ, "public", "assets", "tarjetas")
FUENTE = os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts\AncizarSans-Light.otf")

# Zona del texto en la plantilla (1182 x 709) y centro de la línea original
CAJA_TEXTO = (240, 470, 1182 - 240 + 0, 640)
CENTRO_X, CENTRO_Y = 572, 540
ANCHO_MAX = 880
TAM = 56

COLORES = [
    # nombre, plantilla, color de fondo, color del texto
    ("cian", "TARJETAS BR-02.png", (15, 178, 255), (255, 255, 255)),
    ("magenta", "TARJETAS BR-02 magenta.png", (214, 0, 120), (255, 255, 255)),
    ("amarillo", "TARJETAS BR-02 amarillo.png", (255, 204, 0), (28, 28, 30)),
]


def leer_tematicas():
    texto = open(os.path.join(RAIZ, "PROYECTO.md"), encoding="utf-8").read()
    bloque = texto.split("La máquina elige una al azar de esta lista:")[1]
    items = re.findall(r"^\s+\d+\.\s+(.+)$", bloque, flags=re.M)
    return [i.strip() for i in items[:30]]


def partir(texto, fuente):
    if fuente.getlength(texto) <= ANCHO_MAX:
        return [texto]
    palabras = texto.split()
    mejor = None
    for k in range(1, len(palabras)):
        a, b = " ".join(palabras[:k]), " ".join(palabras[k:])
        peor = max(fuente.getlength(a), fuente.getlength(b))
        if mejor is None or peor < mejor[0]:
            mejor = (peor, [a, b])
    return mejor[1]


def base_sin_texto(archivo, fondo):
    im = Image.open(os.path.join(APOYO, archivo)).convert("RGB")
    ImageDraw.Draw(im).rectangle([260, 495, 890, 585], fill=fondo)
    return im


def main():
    os.makedirs(SALIDA, exist_ok=True)
    fuente = ImageFont.truetype(FUENTE, TAM)
    bases = {n: base_sin_texto(a, f) for n, a, f, _ in COLORES}
    tematicas = leer_tematicas()
    hechas = []
    for i, t in enumerate(tematicas):
        nombre, _, _, color_texto = COLORES[i % 3]
        im = bases[nombre].copy()
        d = ImageDraw.Draw(im)
        frase = t.rstrip(".").lower()
        lineas = partir(frase, fuente)
        alto = 66
        y0 = CENTRO_Y - (len(lineas) - 1) * alto / 2
        for k, ln in enumerate(lineas):
            d.text((CENTRO_X, y0 + k * alto), ln, font=fuente, fill=color_texto, anchor="mm")
        ruta = os.path.join(SALIDA, f"tarjeta_{i + 1:02d}.png")
        im.save(ruta)
        hechas.append(im)
    # hoja de contacto
    w, h = 1182 // 4, 709 // 4
    hoja = Image.new("RGB", (w * 5 + 60, h * 6 + 70), (255, 255, 255))
    for i, im in enumerate(hechas):
        hoja.paste(im.resize((w, h), Image.LANCZOS), (10 + (i % 5) * (w + 10), 10 + (i // 5) * (h + 10)))
    hoja.save(os.path.join(RAIZ, "renders", "tarjetas_contacto.png"))
    print(len(hechas), "tarjetas")


if __name__ == "__main__":
    main()
