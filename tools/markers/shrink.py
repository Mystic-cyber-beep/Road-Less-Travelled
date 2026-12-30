"""Fewer colours, same look: about a quarter of the size."""
import glob, os, sys
import imagequant
from PIL import Image
for f in glob.glob(os.path.join(sys.argv[1], 'assets/markers/*@3x.png')) + glob.glob(os.path.join(sys.argv[1], 'assets/people/*.png')):
    if 'nib' not in f:
        imagequant.quantize_pil_image(Image.open(f).convert('RGBA'), dithering_level=1.0, max_colors=256).save(f, optimize=True)
