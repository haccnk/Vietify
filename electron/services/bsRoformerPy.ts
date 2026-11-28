export const BS_ROFORMER_ARCH_PY = `
from functools import partial
import math
import torch
from torch import nn, Tensor
from torch.nn import Module, ModuleList
import torch.nn.functional as F
from einops import rearrange, pack, unpack, repeat

VIPERX_1297_FREQS_PER_BANDS = (
    (2,) * 24
    + (4,) * 12
    + (12,) * 8
    + (24,) * 8
    + (48,) * 8
    + (128, 129)
)


def l2norm(t: Tensor) -> Tensor:
    return F.normalize(t, dim=-1, p=2)


def rotate_half(x: Tensor) -> Tensor:
    x = rearrange(x, "... (d r) -> ... d r", r=2)
    x1, x2 = x.unbind(dim=-1)
    x = torch.stack((-x2, x1), dim=-1)
    return rearrange(x, "... d r -> ... (d r)")


class RotaryEmbedding(Module):
    def __init__(self, dim: int, theta: float = 10000.0):
        super().__init__()
        freqs = 1.0 / (theta ** (torch.arange(0, dim, 2)[: (dim // 2)].float() / dim))
        self.freqs = nn.Parameter(freqs, requires_grad=False)

    def rotate_queries_or_keys(self, t: Tensor, seq_dim: int = -2) -> Tensor:
        device = t.device
        dtype = t.dtype
        seq_len = t.shape[seq_dim]
        seq = torch.arange(seq_len, device=device, dtype=torch.float32)
        freqs = torch.einsum("..., f -> ... f", seq, self.freqs.float())
        freqs = repeat(freqs, "... n -> ... (n r)", r=2)
        if seq_dim == -3:
            freqs = rearrange(freqs, "n d -> n 1 d")
        t_f = t.float()
        out = (t_f * freqs.cos()) + (rotate_half(t_f) * freqs.sin())
        return out.type(dtype)


class RMSNorm(Module):
    def __init__(self, dim: int):
        super().__init__()
        self.scale = dim ** 0.5
        self.gamma = nn.Parameter(torch.ones(dim))

    def forward(self, x: Tensor) -> Tensor:
        return F.normalize(x, dim=-1) * self.scale * self.gamma


class FeedForward(Module):
    def __init__(self, dim: int, mult: int = 4, dropout: float = 0.0):
        super().__init__()
        dim_inner = int(dim * mult)
        self.net = nn.Sequential(
            RMSNorm(dim),
            nn.Linear(dim, dim_inner),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(dim_inner, dim),
            nn.Dropout(dropout),
        )

    def forward(self, x: Tensor) -> Tensor:
        return self.net(x)


class Attention(Module):
    def __init__(
        self,
        dim: int,
        heads: int = 8,
        dim_head: int = 64,
        dropout: float = 0.0,
        rotary_embed: RotaryEmbedding | None = None,
        flash: bool = True,
    ):
        super().__init__()
        self.heads = heads
        self.scale = dim_head ** -0.5
        dim_inner = heads * dim_head
        self.rotary_embed = rotary_embed
        self.flash = flash
        self.norm = RMSNorm(dim)
        self.to_qkv = nn.Linear(dim, dim_inner * 3, bias=False)
        self.to_gates = nn.Linear(dim, heads)
        self.to_out = nn.Sequential(
            nn.Linear(dim_inner, dim, bias=False),
            nn.Dropout(dropout),
        )

    def forward(self, x: Tensor) -> Tensor:
        x = self.norm(x)
        q, k, v = rearrange(
            self.to_qkv(x), "b n (qkv h d) -> qkv b h n d", qkv=3, h=self.heads
        )
        if self.rotary_embed is not None:
            q = self.rotary_embed.rotate_queries_or_keys(q)
            k = self.rotary_embed.rotate_queries_or_keys(k)

        out = F.scaled_dot_product_attention(q, k, v, dropout_p=0.0, scale=self.scale)
        gates = self.to_gates(x)
        out = out * rearrange(gates, "b n h -> b h n 1").sigmoid()
        out = rearrange(out, "b h n d -> b n (h d)")
        return self.to_out(out)


class Transformer(Module):
    def __init__(
        self,
        *,
        dim: int,
        depth: int,
        dim_head: int = 64,
        heads: int = 8,
        attn_dropout: float = 0.0,
        ff_dropout: float = 0.0,
        ff_mult: int = 4,
        norm_output: bool = True,
        rotary_embed: RotaryEmbedding | None = None,
        flash_attn: bool = True,
    ):
        super().__init__()
        self.layers = ModuleList([])
        for _ in range(depth):
            attn = Attention(
                dim=dim,
                dim_head=dim_head,
                heads=heads,
                dropout=attn_dropout,
                rotary_embed=rotary_embed,
                flash=flash_attn,
            )
            self.layers.append(
                ModuleList([attn, FeedForward(dim=dim, mult=ff_mult, dropout=ff_dropout)])
            )
        self.norm = RMSNorm(dim) if norm_output else nn.Identity()

    def forward(self, x: Tensor) -> Tensor:
        for attn, ff in self.layers:
            x = attn(x) + x
            x = ff(x) + x
        return self.norm(x)


class BandSplit(Module):
    def __init__(self, dim: int, dim_inputs: tuple[int, ...]):
        super().__init__()
        self.dim_inputs = dim_inputs
        self.to_features = ModuleList([])
        for dim_in in dim_inputs:
            self.to_features.append(nn.Sequential(RMSNorm(dim_in), nn.Linear(dim_in, dim)))

    def forward(self, x: Tensor) -> Tensor:
        parts = x.split(self.dim_inputs, dim=-1)
        outs = [to_feature(part) for part, to_feature in zip(parts, self.to_features)]
        return torch.stack(outs, dim=-2)


def MLP(dim_in: int, dim_out: int, dim_hidden: int | None = None, depth: int = 1):
    dim_hidden = dim_hidden if dim_hidden is not None else dim_in
    net = []
    dims = (dim_in, *((dim_hidden,) * (depth - 1)), dim_out)
    for ind, (d_in, d_out) in enumerate(zip(dims[:-1], dims[1:])):
        is_last = ind == (len(dims) - 2)
        net.append(nn.Linear(d_in, d_out))
        if not is_last:
            net.append(nn.Tanh())
    return nn.Sequential(*net)


class MaskEstimator(Module):
    def __init__(
        self,
        dim: int,
        dim_inputs: tuple[int, ...],
        depth: int,
        mlp_expansion_factor: int = 4,
    ):
        super().__init__()
        self.dim_inputs = dim_inputs
        self.to_freqs = ModuleList([])
        dim_hidden = dim * mlp_expansion_factor
        for dim_in in dim_inputs:
            mlp = nn.Sequential(
                MLP(dim, dim_in * 2, dim_hidden=dim_hidden, depth=depth),
                nn.GLU(dim=-1),
            )
            self.to_freqs.append(mlp)

    def forward(self, x: Tensor) -> Tensor:
        parts = x.unbind(dim=-2)
        outs = [mlp(band_feat) for band_feat, mlp in zip(parts, self.to_freqs)]
        return torch.cat(outs, dim=-1)


class BSRoformer(Module):
    def __init__(
        self,
        dim: int,
        *,
        depth: int,
        stereo: bool = False,
        num_stems: int = 1,
        time_transformer_depth: int = 1,
        freq_transformer_depth: int = 1,
        freqs_per_bands: tuple[int, ...] = VIPERX_1297_FREQS_PER_BANDS,
        dim_head: int = 64,
        heads: int = 8,
        attn_dropout: float = 0.0,
        ff_dropout: float = 0.0,
        flash_attn: bool = True,
        stft_n_fft: int = 2048,
        stft_hop_length: int = 441,
        stft_win_length: int = 2048,
        stft_normalized: bool = False,
        zero_dc: bool = True,
        mask_estimator_depth: int = 2,
        mlp_expansion_factor: int = 4,
        skip_connection: bool = False,
    ):
        super().__init__()
        self.stereo = stereo
        self.audio_channels = 2 if stereo else 1
        self.num_stems = num_stems
        self.skip_connection = skip_connection
        self.zero_dc = zero_dc

        self.layers = ModuleList([])
        transformer_kwargs = dict(
            dim=dim,
            heads=heads,
            dim_head=dim_head,
            attn_dropout=attn_dropout,
            ff_dropout=ff_dropout,
            flash_attn=flash_attn,
            norm_output=False,
        )
        time_rotary_embed = RotaryEmbedding(dim=dim_head)
        freq_rotary_embed = RotaryEmbedding(dim=dim_head)

        for _ in range(depth):
            tran_modules = [
                Transformer(
                    depth=time_transformer_depth,
                    rotary_embed=time_rotary_embed,
                    **transformer_kwargs,
                ),
                Transformer(
                    depth=freq_transformer_depth,
                    rotary_embed=freq_rotary_embed,
                    **transformer_kwargs,
                ),
            ]
            self.layers.append(nn.ModuleList(tran_modules))

        self.final_norm = RMSNorm(dim)
        self.stft_kwargs = dict(
            n_fft=stft_n_fft,
            hop_length=stft_hop_length,
            win_length=stft_win_length,
            normalized=stft_normalized,
        )
        self.stft_window_fn = partial(torch.hann_window, stft_win_length)

        freqs_per_bands_with_complex = tuple(2 * f * self.audio_channels for f in freqs_per_bands)
        self.band_split = BandSplit(dim=dim, dim_inputs=freqs_per_bands_with_complex)
        self.mask_estimators = nn.ModuleList(
            [
                MaskEstimator(
                    dim=dim,
                    dim_inputs=freqs_per_bands_with_complex,
                    depth=mask_estimator_depth,
                    mlp_expansion_factor=mlp_expansion_factor,
                )
                for _ in range(num_stems)
            ]
        )

    def forward(self, raw_audio: Tensor) -> Tensor:
        device = raw_audio.device
        batch, channels, raw_len = raw_audio.shape

        with torch.amp.autocast("cuda", enabled=False):
            raw_flat = rearrange(raw_audio.float(), "b s t -> (b s) t")
            stft_window = self.stft_window_fn(device=device, dtype=torch.float32)
            stft_complex = torch.stft(
                raw_flat,
                **self.stft_kwargs,
                window=stft_window,
                return_complex=True,
            )
            stft_real = torch.view_as_real(stft_complex)
            stft_real = rearrange(stft_real, "(b s) f t c -> b (f s) t c", b=batch, s=channels)
            x_in = rearrange(stft_real, "b fs t c -> b t (fs c)")

        x = self.band_split(x_in)
        store = [None] * len(self.layers)
        for i, (time_transformer, freq_transformer) in enumerate(self.layers):
            if self.skip_connection:
                for j in range(i):
                    x = x + store[j]
            x = rearrange(x, "b t f d -> b f t d")
            x, ps = pack([x], "* t d")
            x = time_transformer(x)
            (x,) = unpack(x, ps, "* t d")

            x = rearrange(x, "b f t d -> b t f d")
            x, ps = pack([x], "* f d")
            x = freq_transformer(x)
            (x,) = unpack(x, ps, "* f d")
            if self.skip_connection:
                store[i] = x

        x = self.final_norm(x)
        mask = torch.stack([fn(x) for fn in self.mask_estimators], dim=1)
        mask = rearrange(mask, "b n t (f c) -> b n f t c", c=2)

        with torch.amp.autocast("cuda", enabled=False):
            stft_c = torch.view_as_complex(
                rearrange(stft_real, "b f t c -> b 1 f t c").float().contiguous()
            )
            mask_c = torch.view_as_complex(mask.float().contiguous())
            stft_masked = stft_c * mask_c
            stft_masked = rearrange(
                stft_masked, "b n (f s) t -> (b n s) f t", s=self.audio_channels
            )
            if self.zero_dc:
                stft_masked[:, 0] = 0.0
            recon = torch.istft(
                stft_masked,
                **self.stft_kwargs,
                window=stft_window,
                return_complex=False,
                length=raw_len,
            )
            recon = rearrange(
                recon, "(b n s) t -> b n s t", b=batch, n=self.num_stems, s=self.audio_channels
            )
        return recon


def build_bs_roformer_1297() -> BSRoformer:
    return BSRoformer(
        dim=512,
        depth=12,
        stereo=True,
        num_stems=1,
        time_transformer_depth=1,
        freq_transformer_depth=1,
        freqs_per_bands=VIPERX_1297_FREQS_PER_BANDS,
        dim_head=64,
        heads=8,
        attn_dropout=0.1,
        ff_dropout=0.1,
        flash_attn=True,
        stft_n_fft=2048,
        stft_hop_length=441,
        stft_win_length=2048,
        stft_normalized=False,
        zero_dc=True,
        mask_estimator_depth=2,
        mlp_expansion_factor=4,
        skip_connection=False,
    )


class SeparationCancelled(Exception):
    pass


def _get_windowing_array(window_size: int, fade_size: int) -> Tensor:
    fadein = torch.linspace(0.0, 1.0, fade_size)
    fadeout = torch.linspace(1.0, 0.0, fade_size)
    window = torch.ones(window_size, dtype=torch.float32)
    window[:fade_size] = fadein
    window[-fade_size:] = fadeout
    return window


def separate_bs_roformer_vocals(
    model: BSRoformer,
    wav_2xT: Tensor,
    device: str,
    chunk_size: int = 352800,
    num_overlap: int = 2,
    use_bf16: bool = True,
    progress_cb=None,
    cancel_check=None,
) -> tuple[Tensor, Tensor]:
    if cancel_check is not None and cancel_check():
        raise SeparationCancelled("cancelled")

    orig_len = wav_2xT.shape[-1]
    mix_cpu = wav_2xT.float().cpu()

    if orig_len < chunk_size:
        if cancel_check is not None and cancel_check():
            raise SeparationCancelled("cancelled")
        pad_len = chunk_size - orig_len
        padded = F.pad(mix_cpu, (0, pad_len), mode="constant", value=0.0)
        with torch.no_grad():
            inp = padded.unsqueeze(0).to(device)
            if use_bf16 and "cuda" in str(device):
                with torch.amp.autocast("cuda", dtype=torch.bfloat16):
                    voc = model(inp)[0, 0].float().cpu()
            else:
                voc = model(inp)[0, 0].float().cpu()
            if "cuda" in str(device):
                torch.cuda.synchronize()
        if cancel_check is not None and cancel_check():
            raise SeparationCancelled("cancelled")
        vocals = voc[:, :orig_len]
        if progress_cb:
            progress_cb(1.0)
        inst = mix_cpu - vocals
        return vocals, inst

    if num_overlap <= 1:
        fade_size = chunk_size // 8
        step = max(1, chunk_size - fade_size)
    elif num_overlap == 2:
        fade_size = chunk_size // 8
        step = max(1, int(chunk_size * 0.75))
    else:
        fade_size = chunk_size // 10
        step = max(1, chunk_size // num_overlap)
    border = fade_size

    padded = mix_cpu.clone()
    if padded.shape[-1] > 2 * border and border > 0:
        padded = F.pad(padded, (border, border), mode="reflect")
    padded_len = padded.shape[-1]

    window = _get_windowing_array(chunk_size, fade_size)
    result = torch.zeros_like(padded, dtype=torch.float32)
    counter = torch.zeros_like(padded, dtype=torch.float32)

    starts = list(range(0, max(1, padded_len - chunk_size + 1), step))
    if not starts or starts[-1] + chunk_size < padded_len:
        starts.append(max(0, padded_len - chunk_size))
    total_chunks = max(1, len(starts))

    with torch.no_grad():
        for idx, start in enumerate(starts):
            if cancel_check is not None and cancel_check():
                raise SeparationCancelled("cancelled")
            end = start + chunk_size
            chunk = padded[:, start:end]
            chunk_len = chunk.shape[-1]
            if chunk_len < chunk_size:
                chunk = F.pad(chunk, (0, chunk_size - chunk_len), mode="constant", value=0.0)
            inp = chunk.unsqueeze(0).to(device)
            if use_bf16 and "cuda" in str(device):
                with torch.amp.autocast("cuda", dtype=torch.bfloat16):
                    est = model(inp)[0, 0].float().cpu()
            else:
                est = model(inp)[0, 0].float().cpu()

            w = window.clone()
            if start == 0:
                w[:fade_size] = 1.0
            elif end >= padded_len:
                w[-fade_size:] = 1.0

            result[:, start : start + chunk_len] += est[:, :chunk_len] * w[:chunk_len]
            counter[:, start : start + chunk_len] += w[:chunk_len]

            if progress_cb:
                progress_cb((idx + 1) / total_chunks)

        if "cuda" in str(device):
            torch.cuda.synchronize()

    if cancel_check is not None and cancel_check():
        raise SeparationCancelled("cancelled")

    vocals_padded = result / counter.clamp_min(1e-8)
    if mix_cpu.shape[-1] > 2 * border and border > 0:
        vocals = vocals_padded[:, border : border + orig_len]
    else:
        vocals = vocals_padded[:, :orig_len]

    inst = mix_cpu - vocals
    return vocals, inst
`;
