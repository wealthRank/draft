"""Render course experiment data with matplotlib; no synthetic observations."""
import json
import platform
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib import font_manager

root = Path(__file__).resolve().parents[1]
data = json.loads((root / 'results/experiments.json').read_text(encoding='utf-8'))
available = {f.name for f in font_manager.fontManager.ttflist}
font = next((name for name in ['Microsoft YaHei', 'SimHei', 'Noto Sans CJK SC'] if name in available), 'DejaVu Sans')
plt.rcParams.update({'font.family': font, 'axes.unicode_minus': False, 'font.size': 10,
                     'svg.fonttype': 'none', 'axes.spines.top': False, 'axes.spines.right': False})
scenarios = ['E1', 'E2', 'E3', 'E4']
labels = ['E1\n募集失败', 'E2\n正常完成', 'E3\n首款后停止', 'E4\n无人投票']
colors = {'A': '#9aab94', 'B': '#265747'}
fig, axes = plt.subplots(1, 2, figsize=(12.2, 4.8), layout='constrained')
for mode, offset in [('A', -.19), ('B', .19)]:
    rows = [next(r for r in data['rows'] if r['scenario'] == s and r['mode'] == mode) for s in scenarios]
    xs = [i + offset for i in range(4)]
    gas = [int(r['businessGas']) / 1000 for r in rows]
    refunds = [int(r['refundedWei']) / 10**18 for r in rows]
    bars = axes[0].bar(xs, gas, .35, color=colors[mode], label=f'{mode}：' + ('一次性拨款' if mode == 'A' else '两阶段拨款'))
    axes[0].bar_label(bars, labels=[f'{g:.1f}\n({r["businessTransactions"]}笔)' for g, r in zip(gas, rows)], fontsize=9, padding=5)
    bars2 = axes[1].bar(xs, refunds, .35, color=colors[mode])
    axes[1].bar_label(bars2, labels=[f'{v:g}' for v in refunds], padding=4)
axes[0].set_title('(a) 业务计算资源与交易数', loc='left', pad=14)
axes[0].set_ylabel('业务 Gas（千单位，不含部署）')
axes[0].set_ylim(0, 840)
axes[1].set_title('(b) 最终实际退款', loc='left', pad=14)
axes[1].set_ylabel('测试 ETH')
axes[1].set_ylim(0, 9)
for ax in axes:
    ax.set_xticks(range(4), labels)
    ax.grid(axis='y', alpha=.16)
    ax.set_axisbelow(True)
fig.legend(*axes[0].get_legend_handles_labels(), loc='outside upper center', ncol=2, frameon=False)
fig.supxlabel('每组合3次独立重复结果一致；单次实测值。E3/E4中A已一次领完，B领3后退7。', fontsize=9)
out = root / 'results/figures'
out.mkdir(exist_ok=True)
for suffix in ['png', 'svg']:
    fig.savefig(out / f'experiment-comparison.{suffix}', dpi=220, facecolor='white')
plt.close(fig)
(root / 'results/plot-environment.json').write_text(json.dumps({
    'python': platform.python_version(), 'matplotlib': matplotlib.__version__, 'font': font,
    'input': 'results/experiments.json', 'outputs': ['results/figures/experiment-comparison.png', 'results/figures/experiment-comparison.svg']
}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('Saved PNG/SVG comparison figure from measured receipt data.')
