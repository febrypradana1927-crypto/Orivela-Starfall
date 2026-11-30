// Import into your existing authorized WhatsApp bot. No WhatsApp login is performed here.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {renderReceipt}=require('./orivela-receipt-png.cjs');
function startOrivelaBridge({baseUrl='https://orivela.web.id',token=process.env.WA_BRIDGE_TOKEN,sendText,adminTestGroup,receiptTestGroup,receiptChannelId,publishReceipts=false,publishAdmin=false,sendProductionText,sendPublicReceipt,journal='./orivela-bridge-journal.json',intervalMs=5000,onError=()=>console.error('ORIVELA bridge: request/send failed; retry scheduled.') }={}) {
  const url=new URL(baseUrl);if(url.protocol!=='https:'||url.username||url.password)throw Error('HTTPS URL required');
  if(typeof token!=='string'||token.length<32||typeof sendText!=='function'||!adminTestGroup||!receiptTestGroup)throw Error('Token, sendText and two private test destinations required');
  const api=new URL('/bridge/wa',url).href;
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
  fs.mkdirSync(path.dirname(journal),{recursive:true});
  const sent=new Set(fs.existsSync(journal)?JSON.parse(fs.readFileSync(journal,'utf8')):[]);
  function persist(){fs.writeFileSync(journal+'.tmp',JSON.stringify([...sent]),{mode:0o600});fs.renameSync(journal+'.tmp',journal)}
  async function request(method,body){const r=await fetch(api,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000),redirect:'error'});if(!r.ok)throw Error('Bridge HTTP '+r.status);return r.json()}
  let running=false,closed=false;
  async function poll(){if(running||closed)return;running=true;try{const data=await request('GET');if(data.mode==='production'){
      // Production requires separate opt-in per destination. Never send staging events publicly.
      for(const event of data.events||[]){
        if(closed)break;
        if(event.test!==false||typeof event.id!=='string')continue;
        if(event.target==='WA Admin Group'&&typeof event.text==='string'){
          if(!publishAdmin||typeof sendProductionText!=='function')continue;
          if(!sent.has(event.id)){await sendProductionText(adminTestGroup,event.text);sent.add(event.id);persist()}
          await request('POST',{id:event.id,ack:true});continue;
        }
        if(event.kind!=='PUBLIC RECEIPT'||event.target!=='WA Channel'||!publishReceipts||typeof sendPublicReceipt!=='function'||!/^\d+@newsletter$/.test(receiptChannelId||''))continue;
        const r=event.receipt;
        if(!r||r.status!=='COMPLETED'||!Number.isSafeInteger(r.total)||r.total<0||!/^STAR-[A-Z0-9-]{4,80}$/.test(r.receipt||'')||r.receipt.includes('TEST')||r.receipt.includes('DEMO'))continue;
        const field=x=>String(x||'').replace(/[\r\n\t]/g,' ').slice(0,100);
        if([r.product,r.variant,r.duration].some(x=>typeof x!=='string'||!x.trim()||/DEMO|STAGING/i.test(x)))continue;
        const text=`✦ ORIVELA STARFALL ✦\n${r.receipt}\n${field(r.product)} · ${field(r.variant)} · ${field(r.duration)}\nTotal: Rp${r.total.toLocaleString('id-ID')}\nStatus: COMPLETED`;
        // Do not forward arbitrary images from the API: use the sanitized public text only until a trusted renderer is integrated.
        if(!sent.has(event.id)){await sendPublicReceipt(receiptChannelId,text,renderReceipt(r));sent.add(event.id);persist()}
        await request('POST',{id:event.id,ack:true});
      }
      return;
    }
    if(data.mode!=='staging')throw Error('Unknown bridge mode');for(const event of data.events){if(closed)break;if(event.test!==true||typeof event.id!=='string')continue;let dest,text;if(event.kind==='NEW ORDER'){dest=adminTestGroup;text=event.text}else if(event.kind==='PUBLIC RECEIPT'){dest=receiptTestGroup;const r=event.receipt;if(!r)continue;text=`[STAGING — BUKAN TRANSAKSI ASLI]\n✦ ORIVELA STARFALL ✦\n${r.receipt}\n${r.product} · ${r.variant} · ${r.duration}\nTotal: Rp${Number(r.total).toLocaleString('id-ID')}\nStatus: DEMO COMPLETED`}else if(event.target==='WA Admin Group'&&typeof event.text==='string'){dest=adminTestGroup;text=event.text}else continue;
  if(typeof text!=='string')continue;if(!sent.has(event.id)){await sendText(dest,text);sent.add(event.id);persist()}await request('POST',{id:event.id,ack:true});}
  }catch(e){onError(e)}finally{running=false}}
  const timer=setInterval(poll,Math.max(2500,intervalMs));void poll();return ()=>{closed=true;clearInterval(timer)};
}

module.exports = { startOrivelaBridge };
