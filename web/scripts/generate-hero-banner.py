import subprocess
import os
import ctypes
from ctypes import c_void_p, c_char_p, c_size_t, c_bool, c_double, Structure

svg_content = '''<svg xmlns="http://www.w3.org/2000/svg" width="440" height="308" viewBox="0 0 440 308">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#06182c"/>
      <stop offset="60%" stop-color="#0d3b66"/>
      <stop offset="100%" stop-color="#154e85"/>
    </linearGradient>
    <pattern id="grid" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M 24 0 L 0 0 0 24" fill="none" stroke="rgba(255,255,255,0.04)" stroke-width="1"/>
    </pattern>
  </defs>
  <!-- Background Blueprint Card -->
  <rect width="440" height="308" fill="url(#bgGrad)"/>
  <rect width="440" height="308" fill="url(#grid)"/>
  <rect x="8" y="8" width="424" height="292" fill="none" stroke="#faf0ca" stroke-width="3" stroke-dasharray="none"/>
  <rect x="20" y="20" width="400" height="268" fill="none" stroke="rgba(250,240,202,0.35)" stroke-width="1.5" stroke-dasharray="6 4"/>

  <!-- Basketball Key Area -->
  <rect x="160" y="20" width="120" height="110" fill="rgba(13,59,102,0.5)" stroke="rgba(244,211,94,0.7)" stroke-width="2"/>
  <!-- Free Throw Circle -->
  <path d="M 160 130 A 60 60 0 0 0 280 130" fill="none" stroke="rgba(244,211,94,0.7)" stroke-width="2" stroke-dasharray="4 4"/>
  <!-- 2-Point Arc Line (FIBA 3x3 6.75m Arc) -->
  <path d="M 40 20 L 40 40 A 180 180 0 0 0 400 40 L 400 20" fill="none" stroke="#f4d35e" stroke-width="2.5"/>
  <!-- Hoop Dot & Backboard -->
  <line x1="190" y1="32" x2="250" y2="32" stroke="#ffffff" stroke-width="3"/>
  <circle cx="220" cy="42" r="7" fill="#ee964b" stroke="#ffffff" stroke-width="1.5"/>

  <!-- Badge 3x3 Center -->
  <rect x="170" y="160" width="100" height="52" fill="#08233e" stroke="#f4d35e" stroke-width="2"/>
  <text x="220" y="197" font-family="'Chakra Petch', system-ui, sans-serif" font-size="30" font-weight="900" fill="#f4d35e" text-anchor="middle" letter-spacing="2">3×3</text>
  
  <text x="220" y="240" font-family="'Chakra Petch', system-ui, sans-serif" font-size="11" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="2.5">DTR TOURNAMENT DESK</text>
  <text x="220" y="258" font-family="'Be Vietnam Pro', system-ui, sans-serif" font-size="9" font-weight="600" fill="#94a3b8" text-anchor="middle">HỆ THỐNG VẬN HÀNH GIẢI ĐẤU</text>
</svg>'''

svg_path = '/tmp/banner.svg'
with open(svg_path, 'w', encoding='utf-8') as f:
    f.write(svg_content)

print("SVG written to", svg_path)

# Render thumbnail via qlmanage
subprocess.run(['qlmanage', '-t', '-s', '440', '-o', '/tmp', svg_path], check=True)
png_thumb = '/tmp/banner.svg.png'

# Crop the PNG using CoreGraphics to exactly 440 x 308 (removes the 132px white bottom padding created by qlmanage)
CoreGraphics = ctypes.cdll.LoadLibrary('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
ImageIO = ctypes.cdll.LoadLibrary('/System/Library/Frameworks/ImageIO.framework/ImageIO')
CoreFoundation = ctypes.cdll.LoadLibrary('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')

class CGPoint(Structure):
    _fields_ = [('x', c_double), ('y', c_double)]

class CGSize(Structure):
    _fields_ = [('width', c_double), ('height', c_double)]

class CGRect(Structure):
    _fields_ = [('origin', CGPoint), ('size', CGSize)]

CFURLCreateFromFileSystemRepresentation = CoreFoundation.CFURLCreateFromFileSystemRepresentation
CFURLCreateFromFileSystemRepresentation.restype = c_void_p
CFURLCreateFromFileSystemRepresentation.argtypes = [c_void_p, c_char_p, c_size_t, c_bool]

CGImageSourceCreateWithURL = ImageIO.CGImageSourceCreateWithURL
CGImageSourceCreateWithURL.restype = c_void_p
CGImageSourceCreateWithURL.argtypes = [c_void_p, c_void_p]

CGImageSourceCreateImageAtIndex = ImageIO.CGImageSourceCreateImageAtIndex
CGImageSourceCreateImageAtIndex.restype = c_void_p
CGImageSourceCreateImageAtIndex.argtypes = [c_void_p, c_size_t, c_void_p]

CGImageCreateWithImageInRect = CoreGraphics.CGImageCreateWithImageInRect
CGImageCreateWithImageInRect.restype = c_void_p
CGImageCreateWithImageInRect.argtypes = [c_void_p, CGRect]

CGImageDestinationCreateWithURL = ImageIO.CGImageDestinationCreateWithURL
CGImageDestinationCreateWithURL.restype = c_void_p
CGImageDestinationCreateWithURL.argtypes = [c_void_p, c_void_p, c_size_t, c_void_p]

CGImageDestinationAddImage = ImageIO.CGImageDestinationAddImage
CGImageDestinationAddImage.argtypes = [c_void_p, c_void_p, c_void_p]

CGImageDestinationFinalize = ImageIO.CGImageDestinationFinalize
CGImageDestinationFinalize.restype = c_bool
CGImageDestinationFinalize.argtypes = [c_void_p]

CFStringCreateWithCString = CoreFoundation.CFStringCreateWithCString
CFStringCreateWithCString.restype = c_void_p
CFStringCreateWithCString.argtypes = [c_void_p, c_char_p, ctypes.c_uint32]

in_p = png_thumb.encode()
in_url = CFURLCreateFromFileSystemRepresentation(None, in_p, len(in_p), False)
src = CGImageSourceCreateWithURL(in_url, None)
img = CGImageSourceCreateImageAtIndex(src, 0, None)

rect = CGRect(CGPoint(0, 0), CGSize(440, 308))
cropped = CGImageCreateWithImageInRect(img, rect)

cropped_png = '/tmp/banner_cropped.png'
out_p = cropped_png.encode()
out_url = CFURLCreateFromFileSystemRepresentation(None, out_p, len(out_p), False)
kUTTypePNG = CFStringCreateWithCString(None, b'public.png', 0x08000100)
dest = CGImageDestinationCreateWithURL(out_url, kUTTypePNG, 1, None)
CGImageDestinationAddImage(dest, cropped, None)
CGImageDestinationFinalize(dest)

print("Cropped PNG saved to", cropped_png)

# Convert to WebP using cwebp
webp_output = 'public/phan-mem-quan-ly-giai-dau-bong-ro-3x3-bam-diem-xep-lich.webp'
subprocess.run(['cwebp', '-q', '95', cropped_png, '-o', webp_output], check=True)
print("WebP output generated at", webp_output)
