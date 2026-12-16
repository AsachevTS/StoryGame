#!/usr/bin/env python3
"""Проверка иконки внутри собранного exe.

    python3 tools/check_exe_icon.py dist/StoryGamePlayer.exe --expect assets/player/icon-256.png
    python3 tools/check_exe_icon.py dist/StoryGameBuilder.exe

Смотрит таблицу ресурсов PE: есть ли RT_GROUP_ICON, сколько кадров, какие размеры,
и (если указан --expect) совпадает ли самый крупный кадр с ожидаемой картинкой.
Сборка вызывает это после каждого exe: иконка не должна «теряться» молча,
например когда rsrc не установлен и иконка просто не встраивается.
"""
import struct
import sys

try:
    from PIL import Image, ImageChops
except ImportError:  # без Pillow проверяем только наличие ресурса
    Image = None

RT_GROUP_ICON = 14
RT_ICON = 3


def sections(data):
    e = struct.unpack_from('<I', data, 0x3C)[0]
    if data[e:e + 4] != b'PE\0\0':
        raise SystemExit('не PE-файл: ' + size_note(data))
    coff = e + 4
    nsec = struct.unpack_from('<H', data, coff + 2)[0]
    opt_size = struct.unpack_from('<H', data, coff + 16)[0]
    opt = coff + 20
    magic = struct.unpack_from('<H', data, opt)[0]
    dd = opt + (112 if magic == 0x20B else 96)
    rva, size = struct.unpack_from('<II', data, dd + 16)
    out = []
    for i in range(nsec):
        o = opt + opt_size + i * 40
        vs, va, rs, rp = struct.unpack_from('<IIII', data, o + 8)
        out.append((va, vs, rp, rs))
    def rva2off(addr):
        for va, vs, rp, rs in out:
            if va <= addr < va + max(vs, rs):
                return rp + (addr - va)
        return None
    if not rva or not size:
        raise SystemExit('в файле нет таблицы ресурсов')
    base = rva2off(rva)
    if base is None:
        raise SystemExit('таблица ресурсов указывает за пределы файла')
    return base, rva2off


def entries(data, off):
    nname, nid = struct.unpack_from('<HH', data, off + 12)
    for i in range(nname + nid):
        name_id, sub = struct.unpack_from('<II', data, off + 16 + i * 8)
        yield name_id & 0x7FFFFFFF, sub, bool(name_id & 0x80000000)


def resources(data):
    base, rva2off = sections(data)
    res = {}
    for tid, tsub, _ in entries(data, base):
        by_id = {}
        for iid, isub, _ in entries(data, base + (tsub & 0x7FFFFFFF)):
            for lid, lsub, _ in entries(data, base + (isub & 0x7FFFFFFF)):
                drva, dsize = struct.unpack_from('<II', data, base + (lsub & 0x7FFFFFFF))
                by_id[iid] = (rva2off(drva), dsize, lid)
        res[tid] = by_id
    return res


def frames(res, data, gid=1):
    off, size, _ = res[RT_GROUP_ICON][gid]
    blob = data[off:off + size]
    count = struct.unpack_from('<H', blob, 4)[0]
    out = []
    for i in range(count):
        w, h, cc, rsv, planes, bits, bir, iid = struct.unpack_from('<BBBBHHIH', blob, 6 + i * 14)
        out.append(dict(w=w or 256, h=h or 256, bits=bits, id=iid))
    return out


def largest_image(res, data):
    ent = frames(res, data)
    big = max(ent, key=lambda e: e['w'])
    off, size, _ = res[RT_ICON][big['id']]
    blob = data[off:off + size]
    if blob[:8] == b'\x89PNG\r\n\x1a\n':
        from io import BytesIO
        return Image.open(BytesIO(blob)).convert('RGBA'), big['w']
    hsize, w, h = struct.unpack_from('<Iii', blob, 0)
    h //= 2
    bpp = struct.unpack_from('<H', blob, 14)[0]
    pals = struct.unpack_from('<I', blob, 32)[0]
    xor = hsize + pals * 4
    stride = ((w * bpp + 31) // 32) * 4
    img = Image.new('RGBA', (w, h))
    px = img.load()
    for y in range(h):
        row = blob[xor + (h - 1 - y) * stride: xor + (h - y) * stride]
        for x in range(w):
            if bpp == 32:
                b, g, r, a = row[x * 4:x * 4 + 4]
            elif bpp == 24:
                b, g, r = row[x * 3:x * 3 + 3]
                a = 255
            else:
                i = row[x]
                b = g = r = i
                a = 255
            px[x, y] = (r, g, b, a)
    return img, big['w']


def size_note(data):
    return str(len(data)) + ' Б'


def main(argv):
    if len(argv) < 2:
        print('использование: check_exe_icon.py <exe> [--expect картинка.png]')
        return 2
    path = argv[1]
    expect = argv[3] if len(argv) > 3 and argv[2] == '--expect' else None

    with open(path, 'rb') as f:
        data = f.read()

    try:
        res = resources(data)
    except SystemExit as e:
        print('  ✘ %s: %s — иконка в файл не встроена' % (path, e))
        return 1
    if RT_GROUP_ICON not in res:
        print('  ✘ %s: в exe нет ресурса иконки (RT_GROUP_ICON) — файл собран без иконки' % path)
        return 1

    all_frames = frames(res, data)
    sizes = sorted({f['w'] for f in all_frames})
    print('  ✔ %s: иконка встроена, кадры %s px, ресурсов %d'
          % (path, ', '.join(str(s) for s in sizes), len(all_frames)))

    if not expect:
        return 0
    if Image is None:
        print('  · Pillow нет — сравнение с картинкой пропущено')
        return 0

    img, w = largest_image(res, data)
    ref = Image.open(expect).convert('RGBA').resize(img.size)
    diff = ImageChops.difference(img.convert('RGB'), ref.convert('RGB'))
    bbox = diff.getbbox()
    hist = diff.convert('L').histogram()
    total = sum(hist) or 1
    big_px = sum(hist[16:])
    share = big_px / total
    if share > 0.02:
        print('  ✘ %s: иконка не совпадает с %s (крупный кадр %d px, расхождение %.1f%% пикселей)'
              % (path, expect, w, share * 100))
        return 1
    print('  ✔ %s: картинка совпадает с %s (кадр %d px, расхождение %.2f%% пикселей)'
          % (path, expect, w, share * 100))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
