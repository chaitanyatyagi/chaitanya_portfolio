// ML & AI pack 05 — deep learning from first principles in NumPy:
// activations, stable softmax/cross-entropy, backprop through an MLP,
// gradient checking, dropout, normalisation layers, convolution and pooling,
// optimisers and schedules, attention with masks, and training XOR.
import { mlai, md, code, ex, hid, gfg, tag } from './define.js';

const DL = ['Deep Learning (NumPy)'];

export default {
  problems: [
    mlai({
      id: 'ml-activations',
      title: 'Activation Functions and Their Derivatives',
      difficulty: 'Easy',
      topics: [...DL],
      patterns: ['Element-wise functions with stable formulations'],
      domains: ['Deep learning'],
      summary: 'ReLU, leaky ReLU, sigmoid, tanh, softplus and GELU (tanh approx.) — values and gradients.',
      description: md('For each name in `names` return `[values, derivatives]` at the points `x` (4 decimals). Names: `relu` (derivative 0 at x = 0), `leaky_relu` (slope 0.01 for x < 0, derivative 1 at 0), `sigmoid`, `tanh`, `softplus` (= log(1 + eˣ), computed stably), `gelu` (0.5x(1 + tanh(√(2/π)(x + 0.044715x³)))) with its analytic derivative.'),
      hints: ['softplus(x) = max(x, 0) + log1p(exp(−|x|)); its derivative is the sigmoid.'],
      signature: 'activations(x: list[float], names: list[str]) -> dict',
      solution: code`import numpy as np
from scipy.special import expit

def activations(x, names):
    x = np.asarray(x, float)
    c = np.sqrt(2 / np.pi)
    out = {}
    for n in names:
        if n == "relu":
            v, d = np.maximum(x, 0), (x > 0).astype(float)
        elif n == "leaky_relu":
            v, d = np.where(x >= 0, x, 0.01 * x), np.where(x >= 0, 1.0, 0.01)
        elif n == "sigmoid":
            v = expit(x); d = v * (1 - v)
        elif n == "tanh":
            v = np.tanh(x); d = 1 - v ** 2
        elif n == "softplus":
            v, d = np.maximum(x, 0) + np.log1p(np.exp(-np.abs(x))), expit(x)
        elif n == "gelu":
            u = c * (x + 0.044715 * x ** 3)
            t = np.tanh(u)
            v = 0.5 * x * (1 + t)
            d = 0.5 * (1 + t) + 0.5 * x * (1 - t ** 2) * c * (1 + 3 * 0.044715 * x ** 2)
        out[n] = [np.round(v, 4).tolist(), np.round(d, 4).tolist()]
    return out
`,
      explanation: md('Sigmoid and tanh saturate (gradients → 0 for large |x|), which stalls deep nets; ReLU doesn’t saturate for x > 0 but can "die"; GELU is the smooth variant used in Transformers. A naive log(1 + eˣ) overflows for x ≈ 800.'),
      tests: [
        ex('Example', [-2, -0.5, 0, 0.5, 2], ['relu', 'sigmoid', 'gelu']),
        hid('Large inputs', [-800, 800], ['softplus', 'sigmoid', 'tanh']),
        hid('Leaky at zero', [-1, 0, 1], ['leaky_relu', 'relu']),
      ],
    }),

    mlai({
      id: 'ml-softmax-cross-entropy',
      title: 'Stable Softmax Cross-Entropy and Its Gradient',
      difficulty: 'Medium',
      topics: [...DL, 'Optimization'],
      patterns: ['log-softmax = z − logsumexp(z); ∂L/∂z = softmax − onehot'],
      domains: ['Deep learning'],
      summary: 'Batch loss with label smoothing and the gradient w.r.t. logits.',
      description: md('`logits` is a batch (B × K), `labels` integer classes. With label smoothing ε the target is (1 − ε)·onehot + ε/K. Return `{"loss": mean cross-entropy, "grad": ∂loss/∂logits}` (4 decimals; the gradient includes the 1/B from the mean). Must work for logits around ±1000.'),
      hints: ['grad = (softmax(z) − target) / B.'],
      signature: 'softmax_xent(logits: list[list[float]], labels: list[int], smoothing: float) -> dict',
      solution: code`import numpy as np

def softmax_xent(logits, labels, smoothing):
    Z = np.asarray(logits, float)
    B, K = Z.shape
    Zs = Z - Z.max(axis=1, keepdims=True)
    logp = Zs - np.log(np.exp(Zs).sum(axis=1, keepdims=True))
    T = np.full((B, K), smoothing / K)
    T[np.arange(B), labels] += 1 - smoothing
    loss = -(T * logp).sum(axis=1).mean()
    grad = (np.exp(logp) - T) / B
    return {"loss": round(float(loss), 4), "grad": np.round(grad, 4).tolist()}
`,
      explanation: md('Fusing softmax and cross-entropy gives a gradient of "prediction minus target" and avoids computing log(softmax) through exp overflow. Label smoothing stops the model chasing infinite logits and usually improves calibration.'),
      tests: [
        ex('Example', [[2.0, 1.0, 0.1], [0.5, 2.5, 0.3]], [0, 1], 0),
        hid('Huge logits', [[1000, 0, -1000], [-1000, 1000, 0]], [0, 2], 0),
        hid('Label smoothing', [[1, 2, 3, 4]], [3], 0.1),
      ],
    }),

    mlai({
      id: 'ml-mlp-backprop',
      title: 'Backpropagation Through a Two-Layer MLP',
      difficulty: 'Hard',
      topics: [...DL, 'ML from Scratch (NumPy)'],
      patterns: ['Chain rule, cache forward activations'],
      domains: ['Deep learning'],
      ...tag(gfg('amazon-ml-intern', 'explain and derive backpropagation')),
      summary: 'Forward X → ReLU(XW₁ + b₁) → W₂ + b₂ → MSE; return the loss and every gradient.',
      description: md('Given X (n × d), y (n × o), W1 (d × h), b1 (h), W2 (h × o), b2 (o): H = ReLU(XW1 + b1) (ReLU′(0) = 0), Ŷ = HW2 + b2, loss = mean over all elements of (Ŷ − y)². Return `{"loss", "dW1", "db1", "dW2", "db2"}` (4 decimals).'),
      hints: ['dŶ = 2(Ŷ − y)/(n·o); dW2 = Hᵀ dŶ; dH = dŶ W2ᵀ; dZ1 = dH ⊙ (Z1 > 0); dW1 = Xᵀ dZ1.'],
      signature: 'mlp_backprop(X: list, y: list, W1: list, b1: list, W2: list, b2: list) -> dict',
      solution: code`import numpy as np

def mlp_backprop(X, y, W1, b1, W2, b2):
    X, y, W1, b1, W2, b2 = (np.asarray(a, float) for a in (X, y, W1, b1, W2, b2))
    Z1 = X @ W1 + b1
    H = np.maximum(Z1, 0)
    Yh = H @ W2 + b2
    loss = ((Yh - y) ** 2).mean()
    dY = 2 * (Yh - y) / y.size
    dW2, db2 = H.T @ dY, dY.sum(axis=0)
    dZ1 = (dY @ W2.T) * (Z1 > 0)
    dW1, db1 = X.T @ dZ1, dZ1.sum(axis=0)
    r = lambda a: np.round(a, 4).tolist()
    return {"loss": round(float(loss), 4), "dW1": r(dW1), "db1": r(db1), "dW2": r(dW2), "db2": r(db2)}
`,
      explanation: md('Backprop is the chain rule applied in reverse topological order, reusing cached forward values. Shapes are the best debugging tool: every gradient has the shape of the parameter it belongs to.'),
      tests: [
        ex('Example', [[1, 2], [0, -1], [3, 1]], [[1], [0], [2]], [[0.1, -0.2, 0.3], [0.4, 0.1, -0.5]], [0, 0.1, 0], [[0.5], [-0.3], [0.8]], [0.1]),
        hid('Dead ReLUs', [[1, 1]], [[1]], [[-1, -1], [-1, -1]], [0, 0], [[1], [1]], [0]),
        hid('Two outputs', [[0.5, -1]], [[1, -1]], [[1, 0], [0, 1]], [0.1, 0.2], [[1, 2], [3, 4]], [0, 0]),
      ],
    }),

    mlai({
      id: 'ml-gradient-check',
      title: 'Gradient Checking with Central Differences',
      difficulty: 'Medium',
      topics: [...DL, 'Optimization'],
      patterns: ['(f(θ + h) − f(θ − h)) / 2h; relative error'],
      domains: ['Deep learning'],
      summary: 'Verify an analytic gradient of logistic loss numerically and report the relative error.',
      description: md('Loss L(w) = mean log-loss of σ(Xw) against y plus (lam/2)‖w‖². Compute the analytic gradient, the numerical gradient by central differences with step `h` for each coordinate, and the relative error ‖g_a − g_n‖ / max(‖g_a‖ + ‖g_n‖, 1e−12). Return `{"analytic", "numeric", "rel_error"}` (analytic/numeric to 6 decimals, rel_error in scientific form rounded to 2 significant digits as a float).'),
      hints: ['Relative errors around 1e−7 or below mean the gradient is right; 1e−2 means a bug.', '`float(f"{v:.1e}")` gives two significant digits.'],
      signature: 'grad_check(X: list[list[float]], y: list[int], w: list[float], lam: float, h: float) -> dict',
      solution: code`import numpy as np
from scipy.special import expit

def _loss(X, y, w, lam):
    p = np.clip(expit(X @ w), 1e-12, 1 - 1e-12)
    return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)) + lam / 2 * w @ w

def grad_check(X, y, w, lam, h):
    X, y, w = np.asarray(X, float), np.asarray(y, float), np.asarray(w, float)
    ga = X.T @ (expit(X @ w) - y) / len(y) + lam * w
    gn = np.zeros_like(w)
    for i in range(len(w)):
        e = np.zeros_like(w); e[i] = h
        gn[i] = (_loss(X, y, w + e, lam) - _loss(X, y, w - e, lam)) / (2 * h)
    rel = np.linalg.norm(ga - gn) / max(np.linalg.norm(ga) + np.linalg.norm(gn), 1e-12)
    return {"analytic": np.round(ga, 6).tolist(), "numeric": np.round(gn, 6).tolist(), "rel_error": float(f"{rel:.1e}")}
`,
      explanation: md('Central differences have O(h²) error versus O(h) for one-sided ones. Too large an h adds truncation error, too small adds floating-point cancellation — 1e−5 is a typical sweet spot. Every framework author runs this check on new layers.'),
      tests: [
        ex('Example', [[1, 2], [2, -1], [-1, 0.5]], [1, 0, 1], [0.3, -0.2], 0.1, 0.00001),
        hid('Zero weights', [[1], [2]], [0, 1], [0], 0, 0.0001),
        hid('Big step', [[1, 1], [0, 2]], [1, 0], [1, -1], 0, 0.5),
      ],
    }),

    mlai({
      id: 'ml-inverted-dropout',
      title: 'Inverted Dropout: Training vs Inference',
      difficulty: 'Easy',
      topics: [...DL],
      patterns: ['Scale kept units by 1/(1 − p) at train time'],
      domains: ['Deep learning'],
      ...tag(gfg('amazon-applied-scientist', 'how dropout behaves at inference time')),
      summary: 'Apply a given dropout mask in training mode, identity at inference, and the backward pass.',
      description: md('`mask` (same shape as `x`, 1 = keep) is provided so results are deterministic. Return `{"train": x·mask/(1 − p), "infer": x, "grad": upstream·mask/(1 − p), "mean_ratio": mean(train)/mean(x)}` (4 decimals; mean_ratio null if mean(x) is 0). If p = 1 every output is 0.'),
      hints: ['Scaling at train time keeps the expected activation equal to inference, so inference needs no change.'],
      signature: 'dropout(x: list[list[float]], mask: list[list[int]], p: float, upstream: list[list[float]]) -> dict',
      solution: code`import numpy as np

def dropout(x, mask, p, upstream):
    x, m, g = np.asarray(x, float), np.asarray(mask, float), np.asarray(upstream, float)
    scale = 0.0 if p >= 1 else 1 / (1 - p)
    train = x * m * scale
    r = lambda a: np.round(a, 4).tolist()
    mx = x.mean()
    return {"train": r(train), "infer": r(x), "grad": r(g * m * scale), "mean_ratio": None if mx == 0 else round(float(train.mean() / mx), 4)}
`,
      explanation: md('Dropout randomly removes units during training so the network can’t rely on any one of them — an implicit ensemble. With inverted dropout, inference just uses the full network; forgetting `model.eval()` (keeping dropout on at inference) is a classic production bug.'),
      tests: [
        ex('Example', [[1, 2, 3, 4], [5, 6, 7, 8]], [[1, 0, 1, 1], [0, 1, 1, 0]], 0.5, [[1, 1, 1, 1], [1, 1, 1, 1]]),
        hid('No dropout', [[2, -2]], [[1, 1]], 0, [[0.5, 0.5]]),
        hid('Drop everything', [[3, 4]], [[0, 0]], 1, [[1, 1]]),
      ],
    }),

    mlai({
      id: 'ml-batchnorm-layernorm',
      title: 'BatchNorm vs LayerNorm (and Running Statistics)',
      difficulty: 'Medium',
      topics: [...DL],
      patterns: ['Normalise over the batch axis vs the feature axis'],
      domains: ['Deep learning'],
      summary: 'Forward pass of both, BatchNorm in train and eval mode, with running mean/var updates.',
      description: md('x is (batch × features); γ, β per feature; eps = 1e−5. BatchNorm (train): normalise each feature with the batch mean/var (ddof=0), then update running stats: running = (1 − momentum)·running + momentum·batch_stat, with the batch variance using **ddof=1** for the running update (PyTorch’s convention). BatchNorm (eval): use the *updated* running stats. LayerNorm: normalise each row over its features. Return `{"bn_train", "bn_eval", "running_mean", "running_var", "ln"}` (4 decimals).'),
      hints: ['BatchNorm depends on the other samples in the batch; LayerNorm doesn’t — which is why Transformers use LayerNorm.'],
      signature: 'norms(x: list[list[float]], gamma: list[float], beta: list[float], running_mean: list[float], running_var: list[float], momentum: float) -> dict',
      solution: code`import numpy as np

def norms(x, gamma, beta, running_mean, running_var, momentum):
    x, g, b = np.asarray(x, float), np.asarray(gamma, float), np.asarray(beta, float)
    eps = 1e-5
    mu, var = x.mean(axis=0), x.var(axis=0)
    bn_train = g * (x - mu) / np.sqrt(var + eps) + b
    rm = (1 - momentum) * np.asarray(running_mean, float) + momentum * mu
    unbiased = x.var(axis=0, ddof=1) if len(x) > 1 else var
    rv = (1 - momentum) * np.asarray(running_var, float) + momentum * unbiased
    bn_eval = g * (x - rm) / np.sqrt(rv + eps) + b
    lm, lv = x.mean(axis=1, keepdims=True), x.var(axis=1, keepdims=True)
    ln = g * (x - lm) / np.sqrt(lv + eps) + b
    r = lambda a: np.round(a, 4).tolist()
    return {"bn_train": r(bn_train), "bn_eval": r(bn_eval), "running_mean": r(rm), "running_var": r(rv), "ln": r(ln)}
`,
      explanation: md('In training BatchNorm uses noisy batch statistics (a mild regulariser); at inference it must use running averages so a prediction doesn’t depend on what else is in the batch. Tiny or variable batches break BatchNorm, not LayerNorm.'),
      tests: [
        ex('Example', [[1, 2, 3], [4, 6, 8], [7, 1, 2]], [1, 1, 1], [0, 0, 0], [0, 0, 0], [1, 1, 1], 0.1),
        hid('Affine params', [[0, 10], [2, 20]], [2, 0.5], [1, -1], [1, 15], [1, 25], 0.5),
        hid('Batch of one', [[3, 1, 2]], [1, 1, 1], [0, 0, 0], [0, 0, 0], [1, 1, 1], 0.1),
      ],
    }),

    mlai({
      id: 'ml-conv2d-forward',
      title: 'Conv2D Forward with Stride, Padding and Channels',
      difficulty: 'Hard',
      topics: [...DL],
      patterns: ['Sliding window cross-correlation'],
      domains: ['Computer vision'],
      summary: 'Implement a multi-channel, multi-filter 2-D convolution (cross-correlation, like PyTorch).',
      description: md('Input x is (C_in × H × W), weights (C_out × C_in × kH × kW), bias (C_out). Zero-pad by `padding` on every side, slide with `stride`, and compute out[o, i, j] = Σ_c Σ_u Σ_v x_pad[c, i·s + u, j·s + v]·w[o, c, u, v] + bias[o] (no kernel flip). Output size ⌊(H + 2p − kH)/s⌋ + 1. Return the output (4 decimals).'),
      hints: ['`np.pad(x, ((0,0),(p,p),(p,p)))`; for each (i, j) take the window and `np.tensordot(w, window, axes=([1,2,3],[0,1,2]))`.'],
      signature: 'conv2d(x: list, w: list, bias: list[float], stride: int, padding: int) -> list',
      solution: code`import numpy as np

def conv2d(x, w, bias, stride, padding):
    x, w, b = np.asarray(x, float), np.asarray(w, float), np.asarray(bias, float)
    p, s = padding, stride
    xp = np.pad(x, ((0, 0), (p, p), (p, p)))
    _, kh, kw = w.shape[1:]
    H = (xp.shape[1] - kh) // s + 1
    W = (xp.shape[2] - kw) // s + 1
    out = np.zeros((w.shape[0], H, W))
    for i in range(H):
        for j in range(W):
            win = xp[:, i * s:i * s + kh, j * s:j * s + kw]
            out[:, i, j] = np.tensordot(w, win, axes=([1, 2, 3], [0, 1, 2])) + b
    return np.round(out, 4).tolist()
`,
      explanation: md('Deep-learning "convolution" is cross-correlation (no flip). Weight sharing across positions gives translation equivariance with few parameters; stride and padding control output size — the shape formula is a staple interview question.'),
      tests: [
        ex('Example', [[[1, 2, 3, 0], [0, 1, 2, 3], [3, 0, 1, 2], [2, 3, 0, 1]]], [[[[1, 2], [0, -1]]]], [0], 1, 0),
        hid('Padding and stride', [[[1, 2, 3], [4, 5, 6], [7, 8, 9]]], [[[[1, 1, 1], [1, 1, 1], [1, 1, 1]]]], [0.5], 2, 1),
        hid('Two channels, two filters', [[[1, 2], [3, 4]], [[0, 1], [1, 0]]], [[[[1]], [[2]]], [[[-1]], [[0]]]], [0, 1], 1, 0),
      ],
    }),

    mlai({
      id: 'ml-maxpool-backward',
      title: 'Max Pooling Forward and Backward (Gradient Routing)',
      difficulty: 'Medium',
      topics: [...DL],
      patterns: ['Gradient flows only to the argmax of each window'],
      domains: ['Computer vision'],
      summary: 'Pool a 2-D map and route upstream gradients back to the max positions.',
      description: md('Single-channel input (H × W), square window `k`, stride `s`, no padding. Forward: max of each window. Backward: each upstream gradient goes to the position of its window’s max (first in row-major order on ties); overlapping windows accumulate. Return `[output, grad_input]`.'),
      hints: ['`np.unravel_index(np.argmax(win), win.shape)` returns the first max in row-major order.'],
      signature: 'maxpool(x: list[list[float]], k: int, s: int, upstream: list[list[float]]) -> list',
      solution: code`import numpy as np

def maxpool(x, k, s, upstream):
    x, g = np.asarray(x, float), np.asarray(upstream, float)
    H, W = (x.shape[0] - k) // s + 1, (x.shape[1] - k) // s + 1
    out, dx = np.zeros((H, W)), np.zeros_like(x)
    for i in range(H):
        for j in range(W):
            win = x[i * s:i * s + k, j * s:j * s + k]
            u, v = np.unravel_index(np.argmax(win), win.shape)
            out[i, j] = win[u, v]
            dx[i * s + u, j * s + v] += g[i, j]
    return [out.tolist(), dx.tolist()]
`,
      explanation: md('Max pooling has no parameters; its gradient is a router — non-max inputs get zero. With overlapping windows (s < k) one input can win several windows and collect several gradients.'),
      tests: [
        ex('Example', [[1, 3, 2, 4], [5, 6, 1, 2], [7, 2, 9, 0], [1, 8, 3, 4]], 2, 2, [[1, 2], [3, 4]]),
        hid('Overlapping windows', [[1, 2, 3], [4, 9, 6], [7, 8, 5]], 2, 1, [[1, 1], [1, 1]]),
        hid('Ties pick the first', [[5, 5], [5, 5]], 2, 2, [[7]]),
      ],
    }),

    mlai({
      id: 'ml-optimizers',
      title: 'SGD with Momentum, RMSProp and Adam — Step by Step',
      difficulty: 'Medium',
      topics: [...DL, 'Optimization'],
      patterns: ['Exponential moving averages of gradients and squared gradients'],
      domains: ['Deep learning'],
      summary: 'Apply each optimiser to a given gradient sequence and return the parameter trajectory.',
      description: md('Starting at `w0`, apply each gradient in `grads` (same shape as w) with learning rate `lr`. Return `{"momentum", "rmsprop", "adam"}` — the parameters after every step (4 decimals). Momentum: v = 0.9v + g; w −= lr·v. RMSProp: s = 0.9s + 0.1g²; w −= lr·g/(√s + 1e−8). Adam: m = 0.9m + 0.1g; v = 0.999v + 0.001g²; bias-correct m̂ = m/(1 − 0.9ᵗ), v̂ = v/(1 − 0.999ᵗ); w −= lr·m̂/(√v̂ + 1e−8).'),
      hints: ['Without bias correction Adam’s first steps would be ~10× too small.'],
      signature: 'optimizers(w0: list[float], grads: list[list[float]], lr: float) -> dict',
      solution: code`import numpy as np

def optimizers(w0, grads, lr):
    G = [np.asarray(g, float) for g in grads]
    out = {}
    w, v = np.asarray(w0, float).copy(), 0
    traj = []
    for g in G:
        v = 0.9 * v + g; w = w - lr * v; traj.append(np.round(w, 4).tolist())
    out["momentum"] = traj
    w, s, traj = np.asarray(w0, float).copy(), 0, []
    for g in G:
        s = 0.9 * s + 0.1 * g ** 2; w = w - lr * g / (np.sqrt(s) + 1e-8); traj.append(np.round(w, 4).tolist())
    out["rmsprop"] = traj
    w, m, v, traj = np.asarray(w0, float).copy(), 0, 0, []
    for t, g in enumerate(G, start=1):
        m = 0.9 * m + 0.1 * g; v = 0.999 * v + 0.001 * g ** 2
        w = w - lr * (m / (1 - 0.9 ** t)) / (np.sqrt(v / (1 - 0.999 ** t)) + 1e-8)
        traj.append(np.round(w, 4).tolist())
    out["adam"] = traj
    return out
`,
      explanation: md('Momentum smooths noisy gradients and speeds up along consistent directions; RMSProp and Adam divide by a running RMS so each parameter gets its own effective step size. Adam’s first step moves every parameter by ≈ lr regardless of gradient scale.'),
      tests: [
        ex('Example', [1.0, -2.0], [[0.5, -1.0], [0.4, -0.8], [0.1, 0.2]], 0.1),
        hid('Tiny gradients', [0], [[0.0001], [0.0001]], 0.01),
        hid('Sign flip', [5], [[10], [-10], [10]], 0.5),
      ],
    }),

    mlai({
      id: 'ml-lr-schedule-init',
      title: 'Warmup + Cosine Schedule and He / Xavier Initialisation',
      difficulty: 'Easy',
      topics: [...DL, 'Optimization'],
      patterns: ['Piecewise schedule; fan-in / fan-out variance rules'],
      domains: ['Deep learning'],
      summary: 'Learning rate at each step, plus the init standard deviations for a list of layers.',
      description: md('Schedule for steps 0..total−1: linear warmup lr = peak·(step + 1)/warmup for step < warmup, then cosine decay lr = min_lr + ½(peak − min_lr)(1 + cos(π·(step − warmup)/(total − warmup))). Init: for each `[fan_in, fan_out, activation]` return the normal-init std — `"relu"` → He √(2/fan_in), `"tanh"`/`"linear"` → Xavier √(2/(fan_in + fan_out)). Return `{"lr": [...], "std": [...]}` (6 decimals).'),
      hints: ['At step = warmup the cosine term starts at 1, so lr = peak.'],
      signature: 'schedule_init(peak: float, min_lr: float, warmup: int, total: int, layers: list[list]) -> dict',
      solution: code`import math

def schedule_init(peak, min_lr, warmup, total, layers):
    lrs = []
    for step in range(total):
        if step < warmup:
            lr = peak * (step + 1) / warmup
        else:
            lr = min_lr + 0.5 * (peak - min_lr) * (1 + math.cos(math.pi * (step - warmup) / (total - warmup)))
        lrs.append(round(lr, 6))
    std = [round(math.sqrt(2 / fi) if act == "relu" else math.sqrt(2 / (fi + fo)), 6) for fi, fo, act in layers]
    return {"lr": lrs, "std": std}
`,
      explanation: md('Warmup avoids huge early updates while Adam’s statistics are unreliable; cosine decay anneals smoothly. Init variance keeps activations from exploding or vanishing layer to layer — He for ReLU (which zeroes half the inputs), Xavier for symmetric activations.'),
      tests: [
        ex('Example', 0.001, 0.0001, 2, 6, [[784, 256, 'relu'], [256, 10, 'linear']]),
        hid('No warmup', 0.1, 0, 0, 4, [[3, 3, 'tanh']]),
        hid('All warmup but one', 1, 0, 3, 4, []),
      ],
    }),

    mlai({
      id: 'ml-masked-attention',
      title: 'Scaled Dot-Product Attention with Causal and Padding Masks',
      difficulty: 'Hard',
      topics: [...DL, 'LLMs & Generative AI'],
      patterns: ['softmax(QKᵀ/√d + mask)V'],
      domains: ['NLP'],
      summary: 'Single-head attention with a causal mask and key padding; rows with nothing to attend to output zeros.',
      description: md('Q (n × d), K (m × d), V (m × dv). Scores = QKᵀ/√d. If `causal`, query i may attend only to keys j ≤ i. Keys with `key_pad[j] = 1` are masked for every query. Masked scores are −∞ before the softmax. A query row whose every key is masked gets all-zero weights and a zero output (not NaN). Return `{"weights", "output"}` (4 decimals).'),
      hints: ['Use a large negative number or boolean masks; handle fully masked rows explicitly.'],
      signature: 'attention(Q: list, K: list, V: list, causal: bool, key_pad: list[int]) -> dict',
      solution: code`import numpy as np

def attention(Q, K, V, causal, key_pad):
    Q, K, V = (np.asarray(a, float) for a in (Q, K, V))
    S = Q @ K.T / np.sqrt(Q.shape[1])
    allowed = np.ones(S.shape, bool)
    if causal:
        allowed &= np.tril(np.ones(S.shape, bool))
    allowed &= ~np.asarray(key_pad, bool)[None, :]
    S = np.where(allowed, S, -np.inf)
    W = np.zeros_like(S)
    rows = allowed.any(axis=1)
    if rows.any():
        Sr = S[rows] - S[rows].max(axis=1, keepdims=True)
        E = np.exp(Sr)
        W[rows] = E / E.sum(axis=1, keepdims=True)
    return {"weights": np.round(W, 4).tolist(), "output": np.round(W @ V, 4).tolist()}
`,
      explanation: md('The √d scaling keeps dot products from growing with dimension and saturating the softmax. The causal mask makes decoders autoregressive; padding masks stop the model attending to filler tokens. Fully masked rows are a real-world NaN source (all −∞ softmax).'),
      tests: [
        ex('Example', [[1, 0], [0, 1], [1, 1]], [[1, 0], [0, 1], [1, 1]], [[1, 2], [3, 4], [5, 6]], true, [0, 0, 0]),
        hid('Padding mask', [[1, 1], [2, 0]], [[1, 0], [0, 1], [5, 5]], [[1], [2], [100]], false, [0, 0, 1]),
        hid('Fully masked row', [[1, 0], [0, 1]], [[1, 0], [0, 1]], [[1, 1], [2, 2]], true, [1, 0]),
      ],
    }),

    mlai({
      id: 'ml-train-xor',
      title: 'Train a Tiny Network to Solve XOR',
      difficulty: 'Hard',
      topics: [...DL, 'Optimization', 'ML from Scratch (NumPy)'],
      patterns: ['Full-batch gradient descent on a 2-4-1 tanh/sigmoid net'],
      domains: ['Deep learning'],
      summary: 'Forward, backward and update loop from a fixed initialisation; report loss checkpoints and predictions.',
      description: md('Network: H = tanh(XW1 + b1) with 4 hidden units, p = σ(HW2 + b2); binary cross-entropy averaged over the 4 XOR rows. Initialise with `rng = np.random.default_rng(seed)`: W1 = rng.normal(0, 1, (2, 4)), W2 = rng.normal(0, 1, (4, 1)), biases zero (draw W1 then W2). Train with full-batch gradient descent for `epochs` steps at `lr`. Return `{"loss": [loss at epochs 0, epochs/4, epochs/2, 3·epochs/4, epochs], "pred": [rounded p for each row], "solved": bool}` (loss 4 decimals; loss at epoch e is measured *before* the e-th update, and the last one after training).'),
      hints: ['dZ2 = (p − y)/n for sigmoid + BCE; dH = dZ2 W2ᵀ; dZ1 = dH·(1 − H²).'],
      signature: 'train_xor(epochs: int, lr: float, seed: int) -> dict',
      solution: code`import numpy as np
from scipy.special import expit

X = np.array([[0, 0], [0, 1], [1, 0], [1, 1]], float)
Y = np.array([[0], [1], [1], [0]], float)

def _forward(W1, b1, W2, b2):
    H = np.tanh(X @ W1 + b1)
    p = expit(H @ W2 + b2)
    pc = np.clip(p, 1e-12, 1 - 1e-12)
    return H, p, float(-np.mean(Y * np.log(pc) + (1 - Y) * np.log(1 - pc)))

def train_xor(epochs, lr, seed):
    rng = np.random.default_rng(seed)
    W1, W2 = rng.normal(0, 1, (2, 4)), rng.normal(0, 1, (4, 1))
    b1, b2 = np.zeros(4), np.zeros(1)
    marks = {0, epochs // 4, epochs // 2, 3 * epochs // 4}
    losses = []
    for e in range(epochs):
        H, p, loss = _forward(W1, b1, W2, b2)
        if e in marks:
            losses.append(round(loss, 4))
        dZ2 = (p - Y) / len(X)
        dW2, db2 = H.T @ dZ2, dZ2.sum(axis=0)
        dZ1 = (dZ2 @ W2.T) * (1 - H ** 2)
        dW1, db1 = X.T @ dZ1, dZ1.sum(axis=0)
        W1 -= lr * dW1; b1 -= lr * db1; W2 -= lr * dW2; b2 -= lr * db2
    _, p, loss = _forward(W1, b1, W2, b2)
    losses.append(round(loss, 4))
    pred = np.round(p[:, 0]).astype(int).tolist()
    return {"loss": losses, "pred": pred, "solved": pred == [0, 1, 1, 0]}
`,
      explanation: md('XOR is not linearly separable, so a single neuron (or logistic regression) can’t learn it; one hidden layer can. Whether training succeeds depends on initialisation and learning rate — some seeds land in poor local minima, which the hidden tests probe.'),
      tests: [
        ex('Example', 3000, 2.0, 7),
        hid('Short training', 40, 0.5, 1),
        hid('Stuck in a poor minimum', 2000, 1.0, 0),
      ],
    }),
  ],
};
