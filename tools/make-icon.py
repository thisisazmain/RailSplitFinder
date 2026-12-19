# Generate icons/icon128.png (run once; binary not kept in git snapshot)
from PIL import Image, ImageDraw
import os
os.makedirs("icons", exist_ok=True)
img = Image.new("RGBA", (128, 128), (246, 243, 238, 255))
d = ImageDraw.Draw(img)
d.rounded_rectangle([18, 14, 110, 92], radius=18, outline=(168, 104, 47), width=9)
d.line([18, 58, 110, 58], fill=(168, 104, 47), width=8)
d.line([38, 114, 52, 92], fill=(30, 92, 58), width=10)
d.line([90, 114, 76, 92], fill=(30, 92, 58), width=10)
d.ellipse([34, 68, 50, 84], fill=(30, 92, 58))
d.ellipse([78, 68, 94, 84], fill=(30, 92, 58))
img.save("icons/icon128.png")
print("icon ok")
