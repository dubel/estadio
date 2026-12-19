# Granice przyśpiewek w nagraniu dopingu: krzywa nowości (szachownica na macierzy podobieństwa pasm widma uśrednionych
# w 2 s), piki co najmniej 12 s od siebie. Użycie: python3 tools/doping/granice.py nagranie.raw (s16le, mono, 8 kHz)
import numpy as np, sys
def novelty(path, sr=8000, hop=0.25, kern=6.0):
    x = np.fromfile(path, dtype=np.int16).astype(np.float32) / 32768
    n = int(sr * hop); win = 1024
    frames = [x[i:i + win] * np.hanning(win) for i in range(0, len(x) - win, n)]
    spec = np.abs(np.fft.rfft(np.array(frames), axis=1)) ** 2
    # pasma log (24) jak mel
    edges = np.unique(np.geomspace(2, spec.shape[1] - 1, 25).astype(int))
    f = np.log(np.stack([spec[:, a:b].sum(1) for a, b in zip(edges, edges[1:])], 1) + 1e-6)
    # rytm: obwiednia pasma 100–800 Hz, autokorelacja w oknie 4 s jako cecha tempa
    f = (f - f.mean(0)) / (f.std(0) + 1e-6)
    # uśrednienie w 2 s
    k = int(2 / hop); f = np.array([f[max(0, i - k):i + k].mean(0) for i in range(len(f))])
    f /= np.linalg.norm(f, axis=1, keepdims=True) + 1e-6
    S = f @ f.T
    L = int(kern / hop)
    g = np.outer(np.hanning(2 * L), np.hanning(2 * L))
    ck = g * np.block([[np.ones((L, L)), -np.ones((L, L))], [-np.ones((L, L)), np.ones((L, L))]])
    nov = np.zeros(len(f))
    for i in range(L, len(f) - L):
        nov[i] = (S[i - L:i + L, i - L:i + L] * ck).sum()
    nov = np.maximum(nov, 0); nov /= nov.max() + 1e-9
    # piki co najmniej 12 s od siebie
    peaks = []
    for i in np.argsort(-nov):
        if nov[i] < 0.25: break
        if all(abs(i - p) * hop > 12 for p in peaks): peaks.append(i)
    return sorted((p * hop, round(float(nov[p]), 2)) for p in peaks)
for p in sys.argv[1:]:
    print(p, novelty(p))
