import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const root=process.env.OLEA_URL || 'http://127.0.0.1:4196/';
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'msedge'});
try {
  for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
    const page=await browser.newPage({viewport,permissions:['geolocation'],geolocation:{latitude:-64,longitude:-61}});
    const response=await page.goto(new URL('fieldfly/',root).href,{waitUntil:'domcontentloaded',timeout:90000});
    assert.equal(response.status(),200);
    await page.locator('input[type=file]').setInputFiles({name:'field-test.png',mimeType:'image/png',
      buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jLh8AAAAASUVORK5CYII=','base64')});
    await page.getByText('Usar mi posición actual').click();
    await page.getByText('Guardar captura en este dispositivo').click();
    await page.getByText('Guardado en este dispositivo.').waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    const proposal=new URL(await page.getByRole('link',{name:'Proponer en GitHub'}).getAttribute('href'));
    const record=JSON.parse(proposal.searchParams.get('value'));
    assert.deepEqual(record.geometry.coordinates,[-61,-64]);
    assert.match(record.properties.sha256,/^[a-f0-9]{64}$/);
    assert.equal(record.properties.source,'GNSS');
    assert.equal(proposal.searchParams.get('filename'),'fieldfly-'+record.id+'.json');
    const layer=await page.request.get(new URL('data/field_observations_spilhaus.geojson',root).href);
    assert.ok((await layer.json()).features.length>0);
    await page.close();
    console.log('FieldFly passed',viewport);
  }
} finally {await browser.close();}
