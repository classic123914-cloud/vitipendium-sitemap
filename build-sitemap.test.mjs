import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuery, canonicalUrl, collectUrls, makeXml} from './build-sitemap.mjs';
const quiet = {log(){}, warn(){}};
const noWait = async () => {};
const json = (payload, status=200, headers={}) => new Response(JSON.stringify(payload),
    {status, headers: {'Content-Type':'application/json', ...headers}});
const pg = (ns, name, extra={}) => ({ns, title:name,
    canonicalurl:'https://www.vitipendium.de/' + name, ...extra});

test('403 is logged and fails without retry', async () => {
    let calls=0;
    const logged=[];
    const query=createQuery({fetchImpl:async()=>{calls++;return new Response('Forbidden',{status:403,headers:{'x-request-id':'abc'}})},sleep:noWait,logger:{log:x=>logged.push(x),warn:x=>logged.push(x)}});
    await assert.rejects(query({meta:'siteinfo'}), /HTTP 403/);
    assert.equal(calls,1); assert.match(logged[0],/meta=siteinfo/); assert.match(logged[0],/"x-request-id":"abc"/);
});
test('429 then API maxlag then success; retry after respected',async()=>{
    let calls=0; const waited=[];
    const query=createQuery({fetchImpl:async(url,options)=>{
        assert.equal(url.searchParams.get('maxlag'),'5'); assert.match(options.headers['User-Agent'],/VitipendiumSitemap\/2.0/);
        calls++;
        return calls===1?json({},429,{'Retry-After':'2'}):calls===2?json({error:{code:'maxlag'}}):json({query:{ok:true}});
    }, sleep:async n=>waited.push(n),logger:quiet});
    assert.equal((await query({meta:'siteinfo'})).query.ok,true);
    assert.deepEqual(waited,[2000,4000]);
});
test('long Retry-After stops instead of retrying early',async()=>{
    const query=createQuery({fetchImpl:async()=>json({},429,{'Retry-After':'120'}),sleep:async()=>assert.fail('Must not retry early'),logger:quiet});
    await assert.rejects(query({meta:'siteinfo'}),/Retry-After exceeds/);
});
test('network error has bounded retry',async()=>{
    let count=0; const query=createQuery({fetchImpl:async()=>{count++;throw new Error('network')},sleep:noWait,logger:quiet});
    await assert.rejects(query({meta:'siteinfo'}),/network\/timeout/); assert.equal(count,3);
});
test('HTTP 200 HTML challenge cannot publish',async()=>{
    const query=createQuery({fetchImpl:async()=>new Response('<html>Challenge</html>',{headers:{'Content-Type':'text/html'}}),sleep:noWait,logger:quiet});
    await assert.rejects(query({meta:'siteinfo'}),/without JSON/);
});
test('redirect response is not followed',async()=>{
    let count=0;const query=createQuery({fetchImpl:async(_,opts)=>{count++;assert.equal(opts.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://example.com'}})},sleep:noWait,logger:quiet});
    await assert.rejects(query({meta:'siteinfo'}),/HTTP 302/);assert.equal(count,1);
});
test('canonical rejects foreign URL and paths, skips malformed link title',()=>{
    for(const url of ['https://evil.example/x','https://www.vitipendium.de/index.php/X','https://www.vitipendium.de/A?x=1','https://www.vitipendium.de/A#x']) {
        assert.throws(()=>canonicalUrl({title:'bad',canonicalurl:url}),/Unexpected canonical/);
    }
    assert.equal(canonicalUrl(pg(0,'Https://dlr.example/A.pdf')),null);
    assert.equal(canonicalUrl(pg(0,'Weinlagen_in_Rheinland-Pfalz')), 'https://www.vitipendium.de/Weinlagen_in_Rheinland-Pfalz');
});
test('pagination, namespace filter, noindex, malformed, duplicate and redirects',async()=>{
    const query=async p=>{
        if(p.meta)return {query:{namespaces:{100:{id:100,canonical:'Portal'}}}};
        if(p.gapnamespace===100)return {query:{pages:{a:pg(100,'Portal:Oenologie')}}};
        if(p.gapcontinue)return {query:{pages:{a:pg(0,'Hauptseite'),b:pg(0,'Weinlagen_in_Rheinland-Pfalz')}}};
        return {query:{pages:{a:pg(0,'Hauptseite'),b:pg(0,'Hidden',{pageprops:{noindex:''}}),c:pg(0,'Https://example.org/a'),d:pg(0,'Redirect',{redirect:''})}},continue:{continue:'gapcontinue||',gapcontinue:'next'}};
    };
    const r=await collectUrls(query,{sleep:noWait,logger:quiet});
    assert.equal(r.urls.size,3); assert.deepEqual(r.counts,{'0':2,'100':1});
    assert.deepEqual(r.skipped,{noindex:1,redirect:1,malformed:1});
    assert.match(makeXml(r.urls),/Weinlagen_in_Rheinland-Pfalz/);
});
test('repeated continuation fails closed',async()=>{
    const query=async p=>p.meta?{query:{namespaces:{100:{id:100,canonical:'Portal'}}}}:
        {query:{pages:{a:pg(0,'Hauptseite')}},continue:{gapcontinue:'same'}};
    await assert.rejects(collectUrls(query,{sleep:noWait,logger:quiet}),/Repeated/);
});
test('missing portal namespace fails closed',async()=>{
    await assert.rejects(collectUrls(async()=>({query:{namespaces:{}}}),{sleep:noWait,logger:quiet}),/Portal namespace not found/);
});
test('XML escaping and empty result guard',()=>{
    assert.match(makeXml(new Set(['https://www.vitipendium.de/A&B'])),/A&amp;B/);
    assert.throws(()=>makeXml(new Set()),/Invalid sitemap URL count/);
});
