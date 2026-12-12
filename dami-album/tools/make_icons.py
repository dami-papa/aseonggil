#!/usr/bin/env python3
# 다미 앨범 아이콘/커버 이미지 생성
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import math, os

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_B = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
FONT_R = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"

CREAM = (251, 246, 238, 255)


def rr(d, box, r, **kw):
    d.rounded_rectangle(box, radius=r, **kw)


def draw_scene(size, transparent_bg=False):
    """size x size, 4x supersampled scene: cream bg + tilted polaroid + baby face"""
    S = 4
    W = size * S
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # 배경
    if not transparent_bg:
        d.rectangle([0, 0, W, W], fill=CREAM)
        layer = img.copy()
        ld = ImageDraw.Draw(layer)
        ld.ellipse([-0.30 * W, -0.34 * W, 0.62 * W, 0.56 * W], fill=(250, 235, 210, 255))
        ld.ellipse([0.55 * W, 0.60 * W, 1.25 * W, 1.30 * W], fill=(247, 216, 206, 255))
        ld.ellipse([-0.10 * W, 0.78 * W, 0.45 * W, 1.30 * W], fill=(238, 242, 230, 255))
        img = layer.filter(ImageFilter.GaussianBlur(W * 0.05))
        d = ImageDraw.Draw(img)

    # 폴라로이드 카드 (따로 그린 뒤 살짝 기울여 붙임)
    P = int(W * 0.70)          # 카드 한 변
    pad = int(P * 0.085)       # 사진 여백
    cap = int(P * 0.20)        # 아래 캡션 영역
    card = Image.new("RGBA", (P, P + 0), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    # 카드 흰색
    rr(cd, (0, 0, P - 1, P - 1), int(P * 0.11), fill=(255, 255, 255, 255))
    # 사진 영역 (따뜻한 그라데이션)
    px0, py0, px1, py1 = pad, pad, P - pad, P - pad - cap
    photo = Image.new("RGBA", (px1 - px0, py1 - py0), (0, 0, 0, 0))
    ph, pw = photo.size
    for y in range(ph):
        t = y / max(1, ph - 1)
        r = int(255 * (1 - t) + 250 * t)
        g = int(238 * (1 - t) + 219 * t)
        b = int(214 * (1 - t) + 198 * t)
        ImageDraw.Draw(photo).line([(0, y), (pw, y)], fill=(r, g, b, 255))
    # 사진 안 아기 얼굴
    fd = ImageDraw.Draw(photo)
    cx, cy = pw * 0.5, ph * 0.55
    R = min(pw, ph) * 0.40
    # 머리카락
    fd.ellipse([cx - R * 1.04, cy - R * 1.20, cx + R * 1.04, cy + R * 0.72], fill=(107, 74, 57, 255))
    # 얼굴
    fd.ellipse([cx - R, cy - R * 0.92, cx + R, cy + R * 1.06], fill=(250, 220, 199, 255))
    # 앞머리
    fd.chord([cx - R * 1.0, cy - R * 1.16, cx + R * 1.0, cy + R * 0.30], 180, 360, fill=(107, 74, 57, 255))
    # 볼
    fd.ellipse([cx - R * 0.78, cy + R * 0.10, cx - R * 0.36, cy + R * 0.44], fill=(240, 165, 156, 235))
    fd.ellipse([cx + R * 0.36, cy + R * 0.10, cx + R * 0.78, cy + R * 0.44], fill=(240, 165, 156, 235))
    # 눈
    er = R * 0.115
    for ex in (cx - R * 0.40, cx + R * 0.40):
        fd.ellipse([ex - er, cy - R * 0.26 - er, ex + er, cy - R * 0.26 + er], fill=(59, 45, 40, 255))
    # 웃는 입
    fd.arc([cx - R * 0.30, cy - R * 0.02, cx + R * 0.30, cy + R * 0.46], 15, 165, fill=(200, 104, 88, 255), width=max(2, int(R * 0.09)))
    card.alpha_composite(photo, (px0, py0))
    # 캡션 두 줄
    lx0, lx1 = pad + P * 0.02, P - pad - P * 0.16
    ly = py1 + cap * 0.34
    rr(cd, (lx0, ly, lx1, ly + P * 0.035), int(P * 0.02), fill=(226, 213, 199, 255))
    rr(cd, (lx0, ly + P * 0.062, lx0 + (lx1 - lx0) * 0.55, ly + P * 0.062 + P * 0.030), int(P * 0.015), fill=(238, 228, 216, 255))
    # 카드 테두리 살짝
    rr(cd, (0, 0, P - 1, P - 1), int(P * 0.11), outline=(238, 228, 216, 255), width=max(2, int(P * 0.008)))

    # 그림자는 같은 크기로 살짝 아래에 깔고 흐리게
    M = int(P * 0.16)
    sh = Image.new("RGBA", (P + 2 * M, P + 2 * M), (0, 0, 0, 0))
    sr = ImageDraw.Draw(sh)
    rr(sr, (M, M + int(P * 0.035), M + P, M + P + int(P * 0.035)), int(P * 0.11), fill=(118, 88, 66, 90))
    sh = sh.filter(ImageFilter.GaussianBlur(P * 0.035))
    sh.alpha_composite(card, (M, M))
    sh = sh.rotate(-7, resample=Image.BICUBIC, expand=True)
    img.alpha_composite(sh, ((W - sh.width) // 2, (W - sh.height) // 2))

    # 하트 (오른쪽 위)
    def heart(dr, cx, cy, s, fill):
        pts = []
        for i in range(0, 360, 6):
            a = math.radians(i)
            x = 16 * math.sin(a) ** 3
            y = 13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)
            pts.append((cx + x * s / 16.0, cy - y * s / 16.0))
        dr.polygon(pts, fill=fill)

    heart(d, W * 0.815, W * 0.185, W * 0.135, (233, 120, 95, 255))
    heart(d, W * 0.815, W * 0.185, W * 0.135, (233, 120, 95, 255))

    return img.resize((size, size), Image.LANCZOS)


def save_icon(size, name, full_bleed_bg=True):
    im = draw_scene(size, transparent_bg=False)
    if full_bleed_bg:
        bg = Image.new("RGBA", (size, size), CREAM)
        bg.alpha_composite(im)
        im = bg
    im.convert("RGB").save(os.path.join(OUT, name), optimize=True)
    print("saved", name, im.size)


def save_cover():
    W, H = 1200, 630
    S = 2
    img = Image.new("RGBA", (W * S, H * S), CREAM)
    # 세로로 부드러운 크림 → 살구 그라데이션
    grad = Image.new("RGB", (1, H * S))
    gd = ImageDraw.Draw(grad)
    for y in range(H * S):
        t = y / max(1, H * S - 1)
        gd.point((0, y), fill=(int(253 - 6 * t), int(247 - 16 * t), int(237 - 22 * t)))
    img = Image.blend(img.convert("RGB"), grad.resize((W * S, H * S), Image.BILINEAR), 0.75).convert("RGBA")
    layer = img.copy()
    hd = ImageDraw.Draw(layer)
    hd.ellipse([-0.25 * W * S, -0.55 * H * S, 0.50 * W * S, 0.95 * H * S], fill=(252, 233, 206, 255))
    hd.ellipse([0.62 * W * S, 0.55 * H * S, 1.25 * W * S, 1.5 * H * S], fill=(250, 224, 214, 255))
    img = layer.filter(ImageFilter.GaussianBlur(W * 0.018))
    d = ImageDraw.Draw(img)

    icon = draw_scene(430, transparent_bg=True)
    img.alpha_composite(icon.convert("RGBA"), (int(0.075 * W * S), int((H * S - 430) // 2)))

    fb = ImageFont.truetype(FONT_B, 62 * S)
    fr = ImageFont.truetype(FONT_R, 30 * S)
    fr2 = ImageFont.truetype(FONT_R, 24 * S)
    tx = int(0.44 * W * S)
    ty = int(0.235 * H * S)
    d.text((tx, ty), "우리가 언젠가", font=fb, fill=(59, 48, 44), stroke_width=2 * S, stroke_fill=(59, 48, 44))
    d.text((tx, ty + 78 * S), "같은 별을 바라본다면", font=fb, fill=(59, 48, 44), stroke_width=2 * S, stroke_fill=(59, 48, 44))
    d.text((tx, ty + 190 * S), "우리 가족만 보는 사진 성장 앨범", font=fr, fill=(112, 92, 82))
    d.text((tx, ty + 240 * S), "사진 · 생후 개월수 타임라인 · 가족 하트와 댓글", font=fr2, fill=(150, 130, 118))
    img.convert("RGB").resize((W, H), Image.LANCZOS).save(os.path.join(OUT, "og-cover.png"), optimize=True)
    print("saved og-cover.png")


if __name__ == "__main__":
    save_icon(180, "apple-touch-icon.png")
    save_icon(192, "icon-192.png")
    save_icon(512, "icon-512.png")
    save_icon(64, "favicon.png")
    save_cover()
