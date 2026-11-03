#!/usr/bin/env python3
"""Reproducibly create Sona's original, royalty-free demo music and artwork.

Requires numpy. Every musical phrase is generated here, with no external media.
"""
from pathlib import Path
import base64
import json
import math
import wave
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SR = 22050
FS = 11025
FFT = 2048
HOP = 1024
BANDS = 64
EDGES = np.geomspace(80, 5000, BANDS + 1)

SPECS = [
    ('night-drive', 'Night Drive', 'Kairo', 'After Midnight', 'Electronic', 104, 45, '#a6b58c', ['#202540','#61465e','#e8a884'], 'Neon streets, a rolling bassline, and nowhere to be.'),
    ('golden-hour', 'Golden Hour', 'Sol & Luna', 'Days Like This', 'Indie', 92, 57, '#e4af63', ['#433536','#c27649','#f4c47b'], 'A little warmth to carry with you, wherever the day goes.'),
    ('blue-hour', 'Blue Hour', 'Mira Bloom', 'Between the Lines', 'R&B', 82, 50, '#809fbd', ['#142343','#496b95','#c49dcc'], 'Velvety keys for that moment between day and night.'),
    ('weightless', 'Weightless', 'Atlas Waves', 'Somewhere Else', 'Ambient', 76, 48, '#9fbbb4', ['#174b54','#7dafa1','#d8d6a4'], 'Soft horizons and room to breathe.'),
    ('afterglow', 'Afterglow', 'The Coast', 'Last Light', 'Indie', 108, 52, '#d98c7a', ['#3d2d58','#b46470','#f5ac7d'], 'A sun-drenched melody for the long way home.'),
    ('daydream', 'Daydream', 'Luna Bay', 'Cloud Nine', 'Lo-fi', 88, 55, '#b4a2c7', ['#3b3b68','#8585b3','#e0a6a1'], 'Dusty drums, drifting thoughts, open windows.'),
    ('soft-focus', 'Soft Focus', 'Still Life', 'Quiet Company', 'Jazz', 96, 53, '#b5b19b', ['#353e35','#87917c','#d6c7a3'], 'Gentle electric piano and the joy of slowing down.'),
    ('neon-rain', 'Neon Rain', 'Kairo', 'After Midnight', 'Electronic', 118, 42, '#b290c2', ['#191d45','#673e8a','#e286c3'], 'Reflections in the pavement, electricity in the air.'),
    ('slow-mornings', 'Slow Mornings', 'Ollie James', 'Easy Does It', 'Lo-fi', 78, 59, '#c9a47d', ['#4d433a','#ac8c65','#e9d6a5'], 'Coffee, sunlight, and a beat that never rushes.'),
    ('orbit', 'Orbit', 'Nova Echo', 'Outer Space', 'Electronic', 112, 46, '#87a6c6', ['#1c234c','#385d87','#9fa7dc'], 'A playful pulse from somewhere beyond the city.'),
    ('wildflower', 'Wildflower', 'June Wilder', 'Open Country', 'Indie', 100, 60, '#a7b78a', ['#34463f','#778f63','#dfbb83'], 'Bright, wandering keys with a little wild in them.'),
    ('velvet-skies', 'Velvet Skies', 'Mira Bloom', 'Between the Lines', 'R&B', 86, 47, '#b19abb', ['#27273f','#6c5272','#cc939f'], 'Late-night chords and a soft landing.'),
]


def note(n):
    return 440 * 2 ** ((n - 69) / 12)


def envelope(length, attack=.012, release=.12):
    t = np.arange(length) / SR
    return np.minimum(t / attack, 1) * np.minimum((length / SR - t) / release, 1)


def create_music(spec, index):
    _, _, _, _, genre, bpm, root, *_ = spec
    rng = np.random.default_rng(306 + index)
    beat = 60 / bpm
    duration = 16 * 4 * beat
    data = np.zeros(round(duration * SR), dtype=np.float64)
    major = genre in ('Indie', 'Lo-fi', 'Jazz')
    degrees = [0, 2, 4, 7, 9, 12] if major else [0, 3, 5, 7, 10, 12]
    progression = [0, 5, 9 if major else 8, 7]
    motif = rng.integers(0, len(degrees), 16)

    def add(sound, at, gain=1):
        start = int(at * SR)
        if start >= len(data):
            return
        end = min(start + len(sound), len(data))
        data[start:end] += sound[:end - start] * gain

    def key(pitch, dur, mellow=False):
        t = np.arange(int(dur * SR)) / SR
        freq = note(pitch)
        sig = np.sin(2*np.pi*freq*t)
        sig += .28*np.sin(2*np.pi*freq*2*t + .18)*np.exp(-t*4)
        sig += .09*np.sin(2*np.pi*freq*3*t)*np.exp(-t*7)
        return sig * np.exp(-t*(1.2 if mellow else 3.3)) * envelope(len(t), .008, .2)

    for bar in range(16):
        chord = root + progression[(bar // 2 + index % 4) % 4]
        third = 4 if major else 3
        # Floating sustained electric-piano chord.
        chord_dur = beat*4.35
        chord_sound = sum(key(chord+12+d, chord_dur, True) for d in (0, third, 7, 14)) / 4
        add(chord_sound, bar*beat*4, .19 if genre != 'Ambient' else .3)
        # Warm bassline with a soft fifth at the end of each bar.
        for k in (0, 1.5, 2.5, 3.5):
            freq = note(chord - 12 + (7 if k == 3.5 else 0))
            t = np.arange(int(beat*.75*SR)) / SR
            bass = (np.sin(2*np.pi*freq*t) + .12*np.sin(4*np.pi*freq*t))
            add(bass * envelope(len(t), .02, .2) * np.exp(-t*2), (bar*4+k)*beat, .16)
        # Original repeating melodic phrase, varied at every fourth bar.
        for step in range(8):
            phrase = (step + (bar % 2)*8) % 16
            pitch = root+24+degrees[int(motif[phrase])]
            if bar % 4 == 3:
                pitch += 2 if major else -2
            if genre == 'Ambient' and step % 2:
                continue
            offset = (bar*4+step*.5)*beat
            tone = key(pitch, beat*(1.7 if genre == 'Ambient' else .9))
            add(tone, offset, .16)
            # Soft stereo-like echo baked into the mono signal.
            add(tone, offset+beat*.75, .035)
        # Synthesized drums. Keep ambient tracks spacious.
        if genre != 'Ambient':
            for b in range(4):
                t = np.arange(int(.24*SR))/SR
                kick = np.sin(2*np.pi*(48*t + 75*.025*(1-np.exp(-t/.025)))) * np.exp(-t*21)
                add(kick, (bar*4+b)*beat, .20 if genre == 'Electronic' else .13)
                if b in (1, 3):
                    noise = rng.uniform(-1,1,len(t))
                    noise = noise - np.convolve(noise, np.ones(7)/7, mode='same')
                    snare = noise*np.exp(-t*34) + .2*np.sin(2*np.pi*175*t)*np.exp(-t*27)
                    add(snare, (bar*4+b)*beat, .095)
            for h in range(8):
                t = np.arange(int(.075*SR))/SR
                noise = rng.uniform(-1,1,len(t))
                noise = noise - np.convolve(noise,np.ones(5)/5,mode='same')
                add(noise*np.exp(-t*85), (bar*4+h*.5)*beat, .038 if h%2 else .025)

    data = np.tanh(data*1.4)
    fade = np.minimum(np.arange(len(data))/(SR*.6), 1) * np.minimum((len(data)-np.arange(len(data)))/(SR*1.6),1)
    data *= fade
    data *= .84 / max(1e-8, np.max(np.abs(data)))
    return data.astype(np.float32)


def fingerprint(data):
    data = data[::2]
    win = np.hanning(FFT)
    freqs = np.fft.rfftfreq(FFT,1/FS)
    frames = []
    for at in range(0, len(data)-FFT+1, HOP):
        pcm = data[at:at+FFT]
        rms = np.sqrt(np.mean(pcm**2))
        pcm = pcm * (.12 / max(float(rms), 1e-8))
        power = np.abs(np.fft.rfft(pcm*win))**2
        bands = np.array([math.log1p(float(power[(freqs >= a) & (freqs < b)].sum())*10) for a,b in zip(EDGES[:-1],EDGES[1:])])
        bands -= bands.mean()
        norm = np.linalg.norm(bands)
        if norm > 1e-10:
            bands /= norm
        frames.append(np.clip(np.rint(bands*127),-127,127).astype(np.int8))
    packed = np.concatenate(frames)
    return {'frames': len(frames), 'data': base64.b64encode(packed.tobytes()).decode()}


def cover_svg(index, colors):
    a,b,c = colors
    # Different compositions share a quiet, grainy photographic atmosphere.
    defs=f'''<defs><linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop stop-color="{a}"/><stop offset=".55" stop-color="{b}"/><stop offset="1" stop-color="{c}"/></linearGradient><radialGradient id="sun"><stop stop-color="{c}"/><stop offset="1" stop-color="{b}"/></radialGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".65" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".13"/></feComponentTransfer><feBlend in="SourceGraphic" mode="soft-light"/></filter><filter id="blur"><feGaussianBlur stdDeviation="9"/></filter><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="{a}" stop-opacity="0"/><stop offset="1" stop-color="{a}" stop-opacity=".85"/></linearGradient></defs>'''
    shapes = [
        f'<circle cx="272" cy="163" r="93" fill="url(#sun)"/><path d="M0 287Q100 230 200 280T400 252V400H0" fill="{a}" opacity=".8"/><path d="M0 332L400 275V400H0" fill="{a}"/><path d="M203 400L240 288L254 288L289 400" fill="{c}" opacity=".7"/><path d="M244 337L246 316M244 377L244 353" stroke="{a}" stroke-width="3"/>',
        f'<circle cx="200" cy="175" r="108" fill="{c}"/><path d="M0 270Q100 215 210 275T400 230V400H0" fill="{b}"/><path d="M0 325Q130 268 270 324T400 294V400H0" fill="{a}"/><path d="M0 355Q150 310 400 363V400H0" fill="{b}" opacity=".6"/>',
        f'<circle cx="292" cy="95" r="36" fill="{c}" opacity=".8"/><path d="M0 250Q60 220 150 265T400 225V400H0" fill="{a}" opacity=".7"/>'+''.join(f'<path d="M0 {280+i*19}Q120 {250+i*18} 400 {272+i*19}" fill="none" stroke="{c}" stroke-opacity="{.2-i*.02}" stroke-width="2"/>' for i in range(7)),
        f'<ellipse cx="220" cy="210" rx="113" ry="158" fill="{c}" opacity=".6" transform="rotate(32 220 210)"/><ellipse cx="220" cy="210" rx="69" ry="114" fill="{b}" transform="rotate(32 220 210)"/><ellipse cx="220" cy="210" rx="32" ry="70" fill="{a}" transform="rotate(32 220 210)"/>',
        f'<circle cx="180" cy="176" r="114" fill="{c}" opacity=".8"/><path d="M0 263Q92 218 187 279T400 242V400H0" fill="{a}" opacity=".8"/><path d="M0 322Q152 270 400 328V400H0" fill="{b}"/><path d="M0 357Q160 321 400 365V400H0" fill="{a}"/>',
        f'<circle cx="130" cy="135" r="70" fill="{c}" opacity=".8"/><g fill="{a}" opacity=".55"><ellipse cx="90" cy="292" rx="180" ry="83"/><ellipse cx="350" cy="345" rx="220" ry="92"/></g><g fill="{c}" opacity=".15" filter="url(#blur)"><ellipse cx="250" cy="181" rx="150" ry="50"/><ellipse cx="100" cy="221" rx="130" ry="35"/></g>',
        f'<rect x="70" y="55" width="260" height="340" rx="130" fill="{c}" opacity=".65"/><rect x="115" y="104" width="170" height="300" rx="85" fill="{a}"/><path d="M70 281Q200 223 330 284V400H70" fill="{b}"/><path d="M70 336Q200 292 330 340V400H70" fill="{a}" opacity=".6"/>',
        ''.join(f'<path d="M{-100+i*55} 0L{100+i*55} 400" stroke="{c}" opacity="{.12+(i%3)*.13}" stroke-width="{8 if i%2 else 3}"/>' for i in range(10))+f'<circle cx="200" cy="200" r="100" fill="{a}"/><circle cx="200" cy="200" r="76" fill="none" stroke="{c}" stroke-width="2"/><circle cx="200" cy="200" r="57" fill="none" stroke="{b}" stroke-width="15"/>',
        f'<rect x="54" y="48" width="292" height="330" fill="{c}" opacity=".45"/><rect x="77" y="71" width="246" height="285" fill="url(#sky)"/><circle cx="220" cy="157" r="59" fill="{c}"/><path d="M77 286L159 204L250 285L323 243V356H77" fill="{a}" opacity=".9"/><path d="M201 71V356M77 226H323" stroke="{b}" stroke-width="9"/>',
        f'<circle cx="214" cy="193" r="101" fill="url(#sun)"/><ellipse cx="214" cy="193" rx="176" ry="47" fill="none" stroke="{c}" stroke-width="3" transform="rotate(-32 214 193)"/><ellipse cx="214" cy="193" rx="152" ry="40" fill="none" stroke="{c}" stroke-opacity=".4" stroke-width="1" transform="rotate(-32 214 193)"/>',
        f'<circle cx="284" cy="100" r="54" fill="{c}"/><path d="M0 273Q130 177 242 275T400 244V400H0" fill="{b}"/><path d="M0 343Q130 241 400 324V400H0" fill="{a}"/>'+''.join(f'<path d="M{x} 400Q{x-30} {y+20} {x-5} {y}" stroke="{c}" stroke-width="2" fill="none"/><circle cx="{x-5}" cy="{y}" r="5" fill="{c}"/>' for x,y in [(90,280),(145,315),(285,277),(340,340)]),
        f'<circle cx="190" cy="158" r="107" fill="{c}" opacity=".6"/><path d="M0 223Q90 205 180 242T400 220V400H0" fill="{a}" opacity=".6"/><path d="M0 291Q170 245 400 301V400H0" fill="{b}" opacity=".7"/><path d="M0 355Q160 305 400 354V400H0" fill="{a}"/>',
    ]
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">{defs}<g filter="url(#grain)"><rect width="400" height="400" fill="url(#sky)"/>{shapes[index]}<rect width="400" height="400" fill="url(#shade)" opacity=".24"/></g></svg>'


def main():
    for directory in ('public/art', 'public/audio', 'shared'):
        (ROOT/directory).mkdir(parents=True,exist_ok=True)
    catalog=[]
    fingerprints=[]
    for i,spec in enumerate(SPECS):
        id,title,artist,album,genre,bpm,root,color,palette,description=spec
        music=create_music(spec,i)
        with wave.open(str(ROOT/f'public/audio/{id}.wav'),'wb') as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(SR)
            out.writeframes((music*32767).astype('<i2').tobytes())
        (ROOT/f'public/art/{id}.svg').write_text(cover_svg(i,palette))
        catalog.append(dict(id=id,title=title,artist=artist,album=album,genre=genre,duration=round(len(music)/SR,2),color=color,cover=f'/art/{id}.svg',src=f'/audio/{id}.wav',description=description))
        fingerprints.append(dict(id=id,**fingerprint(music)))
        print(f'{title}: {len(music)/SR:.1f}s')
    (ROOT/'shared/catalog.json').write_text(json.dumps(catalog,indent=2)+'\n')
    (ROOT/'public/audio/fingerprints.json').write_text(json.dumps(dict(version=1,sampleRate=FS,fftSize=FFT,hop=HOP,bands=BANDS,tracks=fingerprints),separators=(',',':')))
    hero='''<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="760" viewBox="0 0 1600 760"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#282e24"/><stop offset=".47" stop-color="#3b4033"/><stop offset="1" stop-color="#667058"/></linearGradient><radialGradient id="sun"><stop stop-color="#f1bc7e"/><stop offset=".65" stop-color="#d38855"/><stop offset="1" stop-color="#a55f45"/></radialGradient><linearGradient id="mist" x2="0" y2="1"><stop stop-color="#a7af91" stop-opacity="0"/><stop offset="1" stop-color="#282f26"/></linearGradient><filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".11"/></feComponentTransfer><feBlend in="SourceGraphic" mode="soft-light"/></filter><filter id="blur"><feGaussianBlur stdDeviation="14"/></filter></defs><g filter="url(#grain)"><rect width="1600" height="760" fill="url(#bg)"/><circle cx="1140" cy="290" r="218" fill="url(#sun)"/><path d="M0 500Q350 440 650 490T1240 460T1600 490V760H0" fill="#404b3a"/><path d="M0 570Q340 520 690 577T1210 551T1600 580V760H0" fill="#303d31"/><path d="M0 640Q330 587 650 650T1280 617T1600 654V760H0" fill="#233129"/><path d="M0 706Q360 652 760 721T1600 687V760H0" fill="#1d2b25"/><g stroke="#e4b580" fill="none" opacity=".22"><path d="M920 510Q1130 490 1330 512"/><path d="M965 528Q1130 508 1280 529"/><path d="M990 546Q1130 530 1250 548"/></g><rect width="1600" height="760" fill="url(#mist)" opacity=".22"/></g></svg>'''
    (ROOT/'public/art/hero.svg').write_text(hero)


if __name__=='__main__':
    main()
