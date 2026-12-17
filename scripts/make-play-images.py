# Google Play のストア画像を 15 言語ぶん作る。
#   python3 scripts/make-play-images.py
# 出力: docs/store/play/<言語コード>/screenshots/1-…jpg（5 枚・1920×1080・上に説明の帯）
#       docs/store/play/<言語コード>/feature-graphic.png（1024×500・Play に登録済みのアプリ名）
# 元画像: store-shots/<ゲームの言語>-*.png（各言語のゲーム画面。大きいのでリポジトリには入れない）
#           先に Web 版をビルドして配信し、node scripts/capture-store-shots.js store-shots http://localhost:8766 で撮る
#         docs/store/feature-graphic-bg.png（文字なしの背景）
# 必要なもの: Pillow（raqm つき）、fonttools、Noto フォント（apt の fonts-noto-core fonts-noto-cjk）
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
STORE = os.path.join(ROOT, 'docs/store')
OUT = os.path.join(STORE, 'play')
SRC = os.path.join(ROOT, 'store-shots')
NOTO = '/usr/share/fonts/truetype/noto/'
CJK = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'

SHOTS = ['1-title', '2-chase', '3-diving', '4-hr-catch', '5-result']

# Play の言語コード → ゲームの言語（lang/*.js）
GAME_LANG = {'ja-JP': 'ja', 'en-US': 'en', 'es-419': 'es', 'pt-BR': 'pt', 'de-DE': 'de', 'fr-FR': 'fr', 'it-IT': 'it',
             'ko-KR': 'ko', 'ru-RU': 'ru', 'tr-TR': 'tr'}

# Play に登録済みのアプリ名（Check Google Play で読み出したもの。変更しない）
TITLES = {
    'ja-JP': 'センターフライ：外野手になって100球捕る3D野球ゲーム',
    'en-US': 'Fly Ball Catch: 3D Outfield',
    'es-419': 'Fly Ball Catch: Jardín 3D',
    'pt-BR': 'Fly Ball Catch: Campo 3D',
    'de-DE': 'Fly Ball Catch: 3D-Outfield',
    'fr-FR': 'Fly Ball Catch : champ 3D',
    'it-IT': 'Fly Ball Catch: esterno 3D',
    'ko-KR': '센터플라이: 3D 외야 수비',
    'zh-TW': '中外野飛球：3D外野接球',
    'id': 'Fly Ball Catch: Outfield 3D',
    'ru-RU': 'Fly Ball Catch: аутфилд 3D',
    'vi': 'Fly Ball Catch: Ngoại dã 3D',
    'tr-TR': 'Fly Ball Catch: 3D Dış Saha',
    'th': 'Fly Ball Catch: เอาต์ฟิลด์ 3D',
    'ar': 'Fly Ball Catch: الملعب الخارجي',
}

# スクリーンショットの説明（ゲームにある機能だけ。順位・価格・宣伝の言葉は入れない）
# 1 タイトル / 2 打球を追う / 3 ダイビングキャッチ / 4 ホームランキャッチ / 5 結果画面
CAPTIONS = {
    'ja-JP': ['センターを守って、100球のフライを捕れ', '打球を読んで、落下点へダッシュ', '前に落ちるライナーはダイビングキャッチ',
              'フェンス際でジャンプしてホームランキャッチ', '称号を獲得して、スコアをシェア'],
    'en-US': ['Catch 100 fly balls in center field', 'Read the ball and run to where it lands', 'Dive for line drives that drop short',
              'Jump at the fence to rob home runs', 'Earn a rank and share your score'],
    'es-419': ['Atrapa 100 elevados en el jardín central', 'Lee la pelota y corre hacia donde cae', 'Lánzate por las líneas que caen cortas',
               'Salta junto al muro para robar jonrones', 'Gana un rango y comparte tu puntaje'],
    'pt-BR': ['Pegue 100 bolas altas no campo central', 'Leia a bola e corra até onde ela vai cair', 'Mergulhe nas bolas baixas que caem na sua frente',
              'Salte no muro para roubar home runs', 'Ganhe um título e compartilhe sua pontuação'],
    'de-DE': ['Fange 100 Flugbälle im Center Field', 'Lies den Ball und lauf zum Landepunkt', 'Hechte nach flachen Bällen, die vor dir landen',
              'Spring am Zaun und verhindere Home Runs', 'Hol dir einen Titel und teile deinen Punktestand'],
    'fr-FR': ['Attrapez 100 chandelles au champ centre', 'Lisez la balle et courez à son point de chute', 'Plongez sur les balles basses qui tombent court',
              'Sautez contre la clôture pour voler des circuits', 'Obtenez un titre et partagez votre score'],
    'it-IT': ['Prendi 100 palle alte nell\'esterno centro', 'Leggi la palla e corri dove atterra', 'Tuffati sulle palle basse che cadono corte',
              'Salta sulla recinzione e ruba i fuoricampo', 'Ottieni un titolo e condividi il punteggio'],
    'ko-KR': ['중견수가 되어 뜬공 100개를 잡아라', '타구를 읽고 낙하 지점으로 달려라', '앞에 떨어지는 라이너는 다이빙 캐치',
              '펜스 앞에서 점프해 홈런을 잡아라', '칭호를 얻고 점수를 공유하자'],
    'zh-TW': ['守備中外野，接住100顆高飛球', '判斷球路，跑向落點', '撲接落在前方的平飛球',
              '在全壘打牆前跳起，沒收全壘打', '獲得稱號，分享你的分數'],
    'id': ['Tangkap 100 bola melambung di center field', 'Baca arah bola dan lari ke titik jatuhnya', 'Lompat menangkap bola rendah yang jatuh di depan',
           'Melompat di pagar untuk menggagalkan home run', 'Raih gelar dan bagikan skormu'],
    'ru-RU': ['Поймайте 100 высоких мячей в центре поля', 'Следите за мячом и бегите к точке падения', 'Ныряйте за низкими мячами перед собой',
              'Прыгайте у забора и отнимайте хоумраны', 'Получайте звания и делитесь результатом'],
    'vi': ['Bắt 100 quả bóng bổng ở giữa sân ngoài', 'Đọc đường bóng và chạy tới điểm rơi', 'Bay người bắt những quả bóng thấp rơi phía trước',
           'Bật nhảy sát hàng rào để chặn home run', 'Nhận danh hiệu và chia sẻ điểm số'],
    'tr-TR': ['Orta dış sahada 100 yüksek topu yakala', 'Topu oku ve düşeceği yere koş', 'Önüne düşen alçak toplar için kendini at',
              'Duvar önünde zıpla, home run\'ları engelle', 'Unvan kazan ve skorunu paylaş'],
    'th': ['รับลูกฟลาย 100 ลูกในตำแหน่งเซ็นเตอร์ฟิลด์', 'อ่านทิศทางลูกแล้ววิ่งไปยังจุดตก', 'พุ่งตัวรับลูกต่ำที่ตกด้านหน้า',
           'กระโดดที่รั้วเพื่อขโมยโฮมรัน', 'รับฉายาและแชร์คะแนนของคุณ'],
    'ar': ['التقط 100 كرة عالية في وسط الملعب الخارجي', 'اقرأ مسار الكرة واركض إلى مكان سقوطها', 'ارتمِ على الكرات المنخفضة التي تسقط أمامك',
           'اقفز عند السياج لتمنع الضربات الخارجية', 'احصل على لقب وشارك نتيجتك'],
}

# 言語ごとのフォント（先にあるものを優先。字がなければ次のフォントで描く）
LATIN = (NOTO + 'NotoSans-Bold.ttf', 0)
FONTS = {
    'ja-JP': [(CJK, 0), LATIN], 'ko-KR': [(CJK, 1), LATIN], 'zh-TW': [(CJK, 3), LATIN],
    'th': [(NOTO + 'NotoSansThai-Bold.ttf', 0), LATIN], 'ar': [(NOTO + 'NotoSansArabic-Bold.ttf', 0), LATIN],
}
_cmaps = {}


def cmap(spec):
    if spec not in _cmaps:
        _cmaps[spec] = TTFont(spec[0], fontNumber=spec[1]).getBestCmap()
    return _cmaps[spec]


def is_rtl(ch):
    return '؀' <= ch <= 'ۿ'


def runs(text, lang):
    """文字列を、同じフォントで描ける区切りに分ける。アラビア文字を含む行は 1 つにまとめて右から左に描く"""
    specs = FONTS.get(lang, []) + [LATIN]
    if any(is_rtl(c) for c in text):
        spec = specs[0]
        missing = [c for c in text if ord(c) not in cmap(spec)]
        assert not missing, f'{lang}: {missing} がフォントにない'
        return [(text, spec, 'rtl')]
    out = []
    for ch in text:
        spec = next((s for s in specs if ord(ch) in cmap(s) or ch == ' '), None)
        assert spec, f'{lang}: {ch!r} を描けるフォントがない'
        if ch == ' ' and out:
            spec = out[-1][1]
        if out and out[-1][1] == spec:
            out[-1] = (out[-1][0] + ch, spec, 'ltr')
        else:
            out.append((ch, spec, 'ltr'))
    return out


def measure(rs, size):
    fs = [ImageFont.truetype(s[0], size, index=s[1]) for _, s, _ in rs]
    w = sum(f.getlength(t, direction=d) for f, (t, _, d) in zip(fs, rs))
    return w, fs


def draw_line(img, text, lang, cx, cy, size, max_w, fill, stroke, stroke_w):
    rs = runs(text, lang)
    w, fs = measure(rs, size)
    while w > max_w:
        size -= 2
        w, fs = measure(rs, size)
    d = ImageDraw.Draw(img)
    x = cx - w / 2
    for f, (t, _, dr) in zip(fs, rs):
        d.text((x, cy), t, font=f, fill=fill, direction=dr, anchor='lm', stroke_width=stroke_w, stroke_fill=stroke)
        x += f.getlength(t, direction=dr)
    return size


def screenshot(lang, i, name):
    src = Image.open(os.path.join(SRC, f'{GAME_LANG.get(lang, lang)}-{name}.png')).convert('RGB')
    W, H, BAND = 1920, 1080, 180
    out = src.resize((W, H)).filter(ImageFilter.GaussianBlur(28))
    out = Image.blend(out, Image.new('RGB', (W, H), (8, 14, 40)), 0.55)
    h = H - BAND - 24
    w = round(h * src.width / src.height)
    shot = src.resize((w, h), Image.LANCZOS)
    x = (W - w) // 2
    ImageDraw.Draw(out).rectangle((x - 4, BAND - 4, x + w + 3, BAND + h + 3), fill=(255, 214, 64))
    out.paste(shot, (x, BAND))
    draw_line(out, CAPTIONS[lang][i], lang, W / 2, BAND / 2 + 2, 84, W - 120, (255, 255, 255), (8, 14, 40), 3)
    return out


def feature(lang):
    bg = Image.open(os.path.join(STORE, 'feature-graphic-bg.png')).convert('RGB')
    W, H = bg.size
    # 上半分を暗くして文字を読みやすくする
    shade = Image.new('L', (W, H))
    for y in range(H):
        shade.paste(int(170 * max(0, 1 - y / 300)), (0, y, W, y + 1))
    bg = Image.composite(Image.new('RGB', (W, H), (6, 10, 32)), bg, shade)
    title = TITLES[lang]
    sep = '：' if '：' in title else ':'
    main, sub = [s.strip() for s in title.split(sep, 1)]
    draw_line(bg, main, lang, W / 2, 92, 96, W - 140, (255, 210, 50), (20, 12, 0), 6)
    draw_line(bg, sub, lang, W / 2, 190, 50, W - 160, (255, 255, 255), (6, 10, 32), 4)
    return bg


def main():
    for lang in TITLES:
        d = os.path.join(OUT, lang, 'screenshots')
        os.makedirs(d, exist_ok=True)
        for f in os.listdir(d):
            os.remove(os.path.join(d, f))
        for i, name in enumerate(SHOTS):
            screenshot(lang, i, name).save(os.path.join(d, f'{name}.jpg'), quality=90, optimize=True)
        feature(lang).save(os.path.join(OUT, lang, 'feature-graphic.png'), optimize=True)
        print(lang, 'OK')


if __name__ == '__main__':
    main()
