import os
import struct
import subprocess

# 512x512 Master SVG Icon matching the 3x3 Blueprint Arena
svg_content = '''<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#06182c"/>
      <stop offset="60%" stop-color="#0d3b66"/>
      <stop offset="100%" stop-color="#154e85"/>
    </linearGradient>
    <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
      <path d="M 32 0 L 0 0 0 32" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1.5"/>
    </pattern>
  </defs>

  <!-- Background Base Canvas -->
  <rect width="512" height="512" fill="url(#bgGrad)"/>
  <rect width="512" height="512" fill="url(#grid)"/>

  <!-- Blueprint Double Border -->
  <rect x="20" y="20" width="472" height="472" fill="none" stroke="#faf0ca" stroke-width="6"/>
  <rect x="38" y="38" width="436" height="436" fill="none" stroke="rgba(250,240,202,0.4)" stroke-width="2.5" stroke-dasharray="10 6"/>

  <!-- 2-Point Arc Line (FIBA 3x3 Arc) -->
  <path d="M 72 45 L 72 105 A 184 184 0 0 0 440 105 L 440 45" fill="none" stroke="#f4d35e" stroke-width="5.5"/>

  <!-- Restricted Key Area -->
  <rect x="180" y="45" width="152" height="155" fill="rgba(13,59,102,0.65)" stroke="rgba(244,211,94,0.85)" stroke-width="4"/>
  <!-- Free Throw Circle -->
  <path d="M 180 200 A 76 76 0 0 0 332 200" fill="none" stroke="rgba(244,211,94,0.85)" stroke-width="4" stroke-dasharray="8 8"/>

  <!-- Backboard & Hoop Rim -->
  <line x1="212" y1="68" x2="300" y2="68" stroke="#ffffff" stroke-width="6.5" stroke-linecap="square"/>
  <circle cx="256" cy="88" r="15" fill="#ee964b" stroke="#ffffff" stroke-width="3"/>

  <!-- Center 3x3 Badge -->
  <rect x="156" y="246" width="200" height="106" fill="#08233e" stroke="#f4d35e" stroke-width="4.5"/>
  <text x="256" y="322" font-family="'Chakra Petch', system-ui, -apple-system, sans-serif" font-size="62" font-weight="900" fill="#f4d35e" text-anchor="middle" letter-spacing="3">3×3</text>

  <!-- Typography matching DTR Tournament Desk -->
  <text x="256" y="392" font-family="'Chakra Petch', system-ui, -apple-system, sans-serif" font-size="20" font-weight="800" fill="#38bdf8" text-anchor="middle" letter-spacing="3.5">DTR TOURNAMENT DESK</text>
  <text x="256" y="425" font-family="'Be Vietnam Pro', system-ui, -apple-system, sans-serif" font-size="14" font-weight="700" fill="#94a3b8" text-anchor="middle" letter-spacing="1.5">HỆ THỐNG VẬN HÀNH GIẢI ĐẤU</text>
</svg>'''

base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
public_dir = os.path.join(base_dir, 'public')
os.makedirs(public_dir, exist_ok=True)

# 1. Write favicon.svg
svg_path = os.path.join(public_dir, 'favicon.svg')
with open(svg_path, 'w', encoding='utf-8') as f:
    f.write(svg_content)
print(f"Saved {svg_path}")

# 2. Render master 512x512 PNG via qlmanage
tmp_svg = '/tmp/master_icon.svg'
with open(tmp_svg, 'w', encoding='utf-8') as f:
    f.write(svg_content)

subprocess.run(['qlmanage', '-t', '-s', '512', '-o', '/tmp', tmp_svg], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
master_png = '/tmp/master_icon.svg.png'

# 3. Generate required PNG sizes using sips
sizes = {
    'favicon-512x512.png': 512,
    'favicon-192x192.png': 192,
    'apple-touch-icon.png': 180,
    'favicon-96x96.png': 96,
    'favicon-48x48.png': 48,
    'favicon-32x32.png': 32,
    'favicon-16x16.png': 16,
}

for filename, dim in sizes.items():
    out_file = os.path.join(public_dir, filename)
    subprocess.run(['sips', '-z', str(dim), str(dim), master_png, '--out', out_file], check=True, stdout=subprocess.DEVNULL)
    print(f"Saved {filename} ({dim}x{dim})")

# 4. Generate multi-resolution favicon.ico (16, 32, 48)
def make_ico(png_files, ico_out):
    images = []
    for p in png_files:
        with open(p, 'rb') as f:
            data = f.read()
        w, h = struct.unpack('>II', data[16:24])
        images.append((w, h, data))
    
    num = len(images)
    header = struct.pack('<HHH', 0, 1, num)
    offset = 6 + 16 * num
    entries = []
    image_data = b''
    
    for w, h, data in images:
        bw = 0 if w >= 256 else w
        bh = 0 if h >= 256 else h
        entry = struct.pack('<BBBBHHII', bw, bh, 0, 0, 1, 32, len(data), offset + len(image_data))
        entries.append(entry)
        image_data += data
        
    with open(ico_out, 'wb') as f:
        f.write(header + b''.join(entries) + image_data)

ico_path = os.path.join(public_dir, 'favicon.ico')
make_ico([
    os.path.join(public_dir, 'favicon-16x16.png'),
    os.path.join(public_dir, 'favicon-32x32.png'),
    os.path.join(public_dir, 'favicon-48x48.png')
], ico_path)
print(f"Saved {ico_path}")

# 5. Write site.webmanifest
manifest_content = '''{
  "name": "BTC Giải Đấu - DTR Tournament Desk",
  "short_name": "BTC Giải Đấu",
  "description": "Nền tảng tổ chức giải bóng rổ 3x3. Tự động xếp lịch thi đấu, chia bảng, bấm điểm bóng rổ live chuẩn và xuất biên bản điện tử nhanh chóng.",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#06182c",
  "theme_color": "#08233e",
  "icons": [
    {
      "src": "/favicon-48x48.png",
      "sizes": "48x48",
      "type": "image/png"
    },
    {
      "src": "/favicon-96x96.png",
      "sizes": "96x96",
      "type": "image/png"
    },
    {
      "src": "/favicon-192x192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/favicon-512x512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any maskable"
    }
  ]
}
'''
manifest_path = os.path.join(public_dir, 'site.webmanifest')
with open(manifest_path, 'w', encoding='utf-8') as f:
    f.write(manifest_content)
print(f"Saved {manifest_path}")

print("All favicon assets generated successfully!")
