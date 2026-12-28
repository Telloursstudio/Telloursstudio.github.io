#!/usr/bin/env python3
"""Build the home page reel (tools/reel.json): one film made of excerpts, with sound.

  python3 tools/build-reel.py            # writes _media/films/<slug>-1080.mp4 + -720.mp4 (slug: tools/reel.json)
  python3 tools/publish-film.py reel-1   # splits them for the media host (then deploy the Worker, see README)

Prints the chapter list for TO.reel in js/data.js: where each film starts in the reel.
No grade, no crop, no remix: pictures are only scaled, sound only gets one level per film.
24.000 fps masters run 0.1% slower so every frame is kept at 23.976.
"""
import importlib.util, json, os, subprocess, sys
from fractions import Fraction

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def tool(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), os.path.join(ROOT, 'tools', name + '.py'))
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


L, P = tool('build-loops'), tool('publish-film')
RATE = Fraction(24000, 1001)


def main():
    recipe = json.load(open(os.path.join(ROOT, 'tools', 'reel.json')))
    sources = json.load(open(os.path.join(ROOT, 'tools', 'loops.json')))['sources']
    gap, args, graph, joined, chapters, at = recipe['gap'], [], [], '', [], Fraction(0)
    for i, c in enumerate(recipe['clips']):
        src = os.path.join(ROOT, c['src']) if c['src'].startswith('_') else L.src_path(c['src'], sources)
        if not os.path.exists(src): sys.exit('missing master: ' + src)
        fps = L.probe(src)[2]
        slow = fps / RATE if abs(fps - RATE) < Fraction(1, 10) else 1  # 24 → 1.001
        n = round((c['out'] - c['in']) * float(fps))  # whole frames of picture
        length = Fraction(n) / RATE
        gap_n = round(gap * float(RATE))
        total = length + Fraction(gap_n) / RATE
        end, show, ln = c.get('end', 0.4), c.get('show', 0), float(length)
        args += ['-ss', str(c['in']), '-t', str(c['out'] - c['in'] + 0.5), '-i', src]
        graph.append(f"[{i}:v:0]setpts=N/({RATE.numerator}/{RATE.denominator})/TB,scale=1920:1080:flags=lanczos,setsar=1,trim=end_frame={n},"
                     f"fade=in:st={show}:d={0.02 if show else 0.25},fade=out:st={ln - end:.4f}:d={end},tpad=stop={gap_n}:color=black,fps={RATE.numerator}/{RATE.denominator},format=yuv420p[v{i}]")
        graph.append(f"[{i}:a:0]aresample=48000,asetrate={round(48000 / float(slow))},aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS,atrim=0:{ln:.5f},volume={c['gain']}dB,"
                     f"afade=in:st=0:d=0.04,afade=out:st={ln - end:.4f}:d={end},apad,atrim=0:{float(total):.5f}[a{i}]")
        joined += f'[v{i}][a{i}]'
        chapters.append([round(float(at), 2), c['film']])
        at += total
    tiers = P.TIERS
    graph.append(f"{joined}concat=n={len(chapters)}:v=1:a=1[v][a];[v]split={len(tiers)}" + ''.join(f'[s{t}]' for t in tiers) + f";[a]asplit={len(tiers)}" + ''.join(f'[b{t}]' for t in tiers))
    graph += [f'[s{t}]scale=-2:{t}:flags=lanczos[o{t}]' for t in tiers]
    cmd = [L.FF, '-v', 'error', '-y'] + args + ['-filter_complex', ';'.join(graph)]
    os.makedirs(P.FILMS, exist_ok=True)
    for t, (crf, rate, buf, audio) in tiers.items():
        cmd += ['-map', f'[o{t}]', '-map', f'[b{t}]', '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high', '-crf', crf, '-maxrate', rate, '-bufsize', buf,
                '-g', '48', '-keyint_min', '48', '-sc_threshold', '0', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
                '-c:a', 'aac', '-b:a', audio, '-ac', '2', '-movflags', '+faststart', os.path.join(P.FILMS, f"{recipe['slug']}-{t}.mp4")]
    subprocess.check_call(cmd)
    print(f"{recipe['slug']}: {float(at):.1f} s, {len(chapters)} films")
    print('chapters:', json.dumps(chapters))


if __name__ == '__main__':
    main()
