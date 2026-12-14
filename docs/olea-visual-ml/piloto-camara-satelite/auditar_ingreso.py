from datetime import datetime
FUENTES = {'clima_actual':'NASA POWER/CERES para nubosidad regional; meteo local separada',
 'oceano':'océano en imagen: Sentinel-1 para rugosidad; viento/oleaje comparables solo con producto y escala pertinentes',
 'hielo_marino':'Sentinel-1; NSIDC 25 km solo contexto regional y celdas marinas',
 'iceberg':'Sentinel-1 con coincidencia de hora, escala y huella; USNIC para icebergs registrados',
 'fauna':'etiqueta visual validada por persona; satélite como contexto de hábitat, no confirmación de individuos'}
def gate(x):
    issues=[]
    if not x.get('url'):issues.append('sin original')
    if not x.get('exact_location_verified'):issues.append('localidad exacta sin verificar')
    if x.get('location_conflict'):issues.append('fuentes de ubicación contradictorias')
    if not x.get('license_confirmed'):issues.append('licencia sin verificar')
    if not x.get('actual_frame_verified'):issues.append('fotograma no revisado')
    try:
        date=datetime.fromisoformat(x.get('captured_at') or '')
        if date.tzinfo is None: issues.append('sin zona horaria')
    except ValueError: issues.append('sin momento de captura')
    if x.get('topic') not in FUENTES:issues.append('tema no reconocido')
    return issues
if __name__=='__main__':
    ok=dict(url='https://example.org/photo/1',exact_location_verified=True,location_conflict=False,license_confirmed=True,actual_frame_verified=True,captured_at='2025-05-01T15:00:00Z',topic='clima_actual')
    assert not gate(ok)
    assert 'fuentes de ubicación contradictorias' in gate(dict(ok,location_conflict=True))
    assert 'sin momento de captura' in gate(dict(ok,captured_at=None))
    assert 'licencia sin verificar' in gate(dict(ok,license_confirmed=False))
    assert 'sin zona horaria' in gate(dict(ok,captured_at='2025-05-01T15:00:00'))
    assert 'fotograma no revisado' in gate(dict(ok,actual_frame_verified=False))
    print('6 pruebas de ingreso superadas')
