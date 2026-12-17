"""Figura SVG de metadatos. Las barras cuentan escenas, nunca buques ni área útil."""

from html import escape


def figura(periodos):
    peak = max(week["escenas"] for s in periodos.values() for week in s["semanas"])
    n = max(len(s["semanas"]) for s in periodos.values())
    step = 704 / n
    svg = [
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 268" role="img" '
        'aria-labelledby="title desc">',
        '<title id="title">Escenas únicas por semana de adquisición</title>',
        '<desc id="desc">Conteos de los dos catálogos combinados. El último bloque es parcial.</desc>',
        '<g font-family="Arial, sans-serif" fill="#123447">',
    ]
    for i, (periodo, stats) in enumerate(periodos.items()):
        base = 110 + 133 * i
        color = ["#00796f", "#315a89"][i]
        svg.append(f'<text x="28" y="{base-91}" font-weight="bold">{escape(periodo.title())}</text>')
        svg.append(f'<path d="M28 {base}h704" stroke="#b3c7cf"/>')
        for j, week in enumerate(stats["semanas"]):
            x = 28 + (j + .5) * step
            count = week["escenas"]
            h = 66 * count / peak
            svg.extend([
                f'<g text-anchor="middle" font-size="13"><title>Desde {week["inicio"]} UTC · '
                f'{count} escenas · {week["iw_dv"]} IW VV+VH</title>',
                f'<rect x="{x-step*.32}" y="{base-h}" width="{step*.64}" height="{h}" '
                f'rx="2" fill="{color}"/>',
                f'<text x="{x}" y="{base-h-5}">{count}</text>',
                f'<text x="{x}" y="{base+17}" fill="#4c6474">{j+1:02}</text></g>',
            ])
    return "".join(svg) + "</g></svg>\n"
