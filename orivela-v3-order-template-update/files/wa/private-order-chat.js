'use strict';
// Only authenticated transport JIDs (never the number typed into an order form).
const WINDOW=5*60*60*1000;
const jid=v=>typeof v==='string'&&/^\d+(?::\d+)?@(?:s\.whatsapp\.net|lid)$/.test(v)?v.replace(/:\d+@/,'@'):null;
const identities=o=>[o.buyerAccountId,o.buyerJid,o.quote?.key?.participant,o.privateChat?.routeJid,o.privateChat?.routeAlt].map(jid).filter(Boolean);
const matches=(o,ids)=>identities(o).some(x=>ids.includes(x));
const pn=v=>{const j=jid(v);return j&&/^\d{9,15}@s\.whatsapp\.net$/.test(j)?j:null;};
const verifiedPhone=o=>o.buyerPhoneSource==='WhatsApp'&&/^\+?\d{9,15}$/.test(String(o.buyerPhone||''))?pn(String(o.buyerPhone).replace(/^\+/,'')+'@s.whatsapp.net'):null;
function phoneCandidates(o){return [...new Set([o.privateChat?.routeJid,o.privateChat?.routeAlt,o.buyerAccountId,o.buyerJid,o.quote?.key?.participant,verifiedPhone(o)].map(pn).filter(Boolean))];}
const mask=v=>{const j=jid(v);if(!j)return 'unknown';const [a,b]=j.split('@');return '***'+a.slice(-4)+'@'+b;};
const fresh=(o,now)=>Number(o.privateChat?.until)>now;
const notice=(o)=>`\n\n✦ Chat dengan staff ♡\nChat biasa di sini langsung diteruskan ke staff di room Discord privat selama order belum diarsipkan. Jika punya beberapa order, reply pesan order terkait untuk memilihnya. Ketik .stopchat untuk berhenti. Jangan kirim password atau OTP.`;
function remember(o,sent){const id=sent?.key?.id;if(!id)return;o.privateChat ||= {};o.privateChat.ids=[...new Set([...(o.privateChat.ids||[]),id])].slice(-50);}
function setup({orders,bridge,sendText,download,quoteId,media,now=Date.now}){
 const inFlight=new Set();
 async function handle(sock,chat,msg,raw,cfg){
  if(!jid(chat)||msg.key.fromMe||!msg.key.id||!msg.message)return false;
  const ids=[chat,msg.key.remoteJidAlt,msg.key.remoteJidPhone].map(jid).filter(Boolean);
  const eligible=orders.data.orders.filter(o=>cfg.groupId&&o.groupId===cfg.groupId&&!o.cancelledAt&&!o.privateChat?.closedAt&&matches(o,ids));
  if(!eligible.length)return false;
  // Remember authenticated inbound address, but do not relay ordinary conversations.
  for(const o of eligible){o.privateChat ||= {};o.privateChat.routeJid=jid(chat);const alt=jid(msg.key.remoteJidAlt)||jid(msg.key.remoteJidPhone);if(alt)o.privateChat.routeAlt=alt;}orders.save();
  const m=msg.message.ephemeralMessage?.message||msg.message;
  const explicit=/^\.bukti\s+#?(ORV-[A-F0-9]{12})(?:\s|$)/i.exec(raw);
  const tell=t=>sendText(sock,chat,t,msg).catch(()=>{});
  if(!m.imageMessage){if(explicit)await tell('Kirim screenshot login sebagai foto biasa dengan caption .bukti #ID_ORDER.');return !!explicit;}
  const candidates=eligible.filter(o=>o.deliverySentAt&&bridge.waOrderRoomOpen?.(o));
  const quote=quoteId(msg.message);const quoted=quote?candidates.filter(o=>o.privateChat?.ids?.includes(quote)):[];
  const waiting=candidates.filter(o=>!o.loginProofReviewedAt);
  const o=explicit?candidates.find(o=>o.id===explicit[1].toUpperCase()):quoted.length===1?quoted[0]:quote?null:candidates.length===1?candidates[0]:null;
  if(!o){if(candidates.length||explicit)await tell('✦ Pilih order dengan reply pesan pengiriman akun / ORDER COMPLETED, atau caption .bukti #ID_ORDER.');return true;}
  if(m.imageMessage.viewOnce){await tell('Kirim screenshot biasa, bukan sekali lihat.');return true;}
  const key='private:'+msg.key.id, job=jid(chat)+':'+key;
  if(eligible.some(x=>x.waForwarded?.includes(key))||inFlight.has(job))return true;
  inFlight.add(job);
  try{if(!bridge.waOrderReply)throw Error('Discord belum tersedia');if(Number(m.imageMessage.fileLength)>media.MAX)throw Error('Media maksimal 8 MiB');const attachment=media.validate(await download(sock,msg));if(attachment.type!=='image')throw Error('Bukan gambar');
   const late=!!o.doneAt&&now()>Date.parse(o.doneAt)+WINDOW;
   await bridge.waOrderReply(o,{key,text:(late?'Diterima lewat batas 5 jam. Perlu keputusan staff.\n':'')+'Screenshot login dari buyer. Periksa secara manual.',media:attachment,source:'private',proof:true});
   o.waForwarded=[...(o.waForwarded||[]),key].slice(-200);o.loginProofAt=new Date(now()).toISOString();delete o.loginProofReviewedAt;delete o.loginProofReviewedBy;orders.save();
   await tell('✦ Screenshot login sudah diteruskan ke staff untuk diperiksa. Thank you, lovelies! ♡');return true;
  }catch(e){await tell('✦ Screenshot belum berhasil diteruskan. Coba kirim ulang foto JPG/PNG maksimal 8 MiB.');return true;}finally{inFlight.delete(job);}
 }
 return {handle};
}
const receipts=new WeakMap(), tracked=new WeakMap();
function mapFor(store,sock){let m=store.get(sock);if(!m){m=new Map();store.set(sock,m);}return m;}
function boundedSet(m,k,v){m.set(k,v);if(m.size>1000)m.delete(m.keys().next().value);}
function recordStatus(sock,key,status){if(!key?.fromMe||!key.id||!Number.isInteger(status)||status<0||status>5)return;const m=mapFor(receipts,sock),prev=m.get(key.id);if(prev!==undefined&&prev>=2&&status<prev&&(status!==0||prev>=3))return;if(prev===status)return;boundedSet(m,key.id,status);const t=mapFor(tracked,sock).get(key.id);if(t)console.info('[WA PRIVATE] '+t.order+' target='+t.target+' id='+key.id+' status='+status);}
function observe(sock,updates){for(const {key,update} of updates||[])recordStatus(sock,key,update?.status);}
function observeReceipts(sock,updates){for(const {key,receipt} of updates||[]){const status=receipt?.playedTimestamp?5:receipt?.readTimestamp?4:receipt?.receiptTimestamp?3:null;if(status!==null)recordStatus(sock,key,status);}}
function target(o){const phones=phoneCandidates(o);if(phones.length>1)throw Error('Identitas nomor WA buyer bertentangan. Jangan kirim sampai diverifikasi.');return phones[0]||jid(o.privateChat?.routeJid)||identities(o)[0]||null;}
async function resolveTarget(sock,o){const dest=target(o);if(!dest||pn(dest))return dest;
 // Resolve LID only through an exact authenticated identity mapping, never form input.
 let mapped=null;try{const mapping=sock.signalRepository?.lidMapping;if(typeof mapping?.getPNForLID==='function')mapped=pn(await mapping.getPNForLID(dest));}catch{}
 if(mapped)return mapped;
 if(typeof sock.groupMetadata==='function'&&o.groupId){let meta;try{meta=await sock.groupMetadata(o.groupId);}catch{}const candidates=new Set();for(const p of meta?.participants||[]){if(![p.id,p.lid,p.jid].map(jid).includes(dest))continue;for(const v of [p.id,p.jid,p.phoneNumber]){const j=pn(v)||((v===p.phoneNumber&&/^\d{9,15}$/.test(String(v||'')))?pn(v+'@s.whatsapp.net'):null);if(j)candidates.add(j);}}if(candidates.size>1)throw Error('Mapping LID ke nomor WA buyer tidak konsisten.');if(candidates.size===1)return [...candidates][0];}
 return dest;
}
async function sendPrivate(sock,o,text,sendText,waitMs=6000){const dest=await resolveTarget(sock,o);if(!dest)throw Error('Identitas chat WA buyer belum tersedia.');const label=mask(dest);console.info('[WA PRIVATE] '+o.id+' target='+label+' route='+(pn(dest)?'PN':'LID')+' attempt');let sent;try{sent=await sendText(sock,dest,text);}catch(err){console.warn('[WA PRIVATE] '+o.id+' target='+label+' send failed');throw err;}const id=sent?.key?.id;if(!id)throw Error('WhatsApp tidak mengembalikan ID pesan; pengiriman belum pasti.');boundedSet(mapFor(tracked,sock),id,{order:o.id,target:label});const m=mapFor(receipts,sock);if(m.get(id)===undefined&&Number.isInteger(sent.status))recordStatus(sock,{id,fromMe:true},sent.status);const end=Date.now()+waitMs;let status=m.get(id);while(status!==0&&!(status>=3)&&Date.now()<end){await new Promise(r=>setTimeout(r,Math.min(100,Math.max(0,end-Date.now()))));status=m.get(id);}console.info('[WA PRIVATE] '+o.id+' target='+label+' id='+id+' status='+(status??'unknown'));if(status===0)throw Error('WhatsApp melaporkan kegagalan pengiriman.');return {sent,status:status>=3?'received':status>=2?'server':'pending',id,route:pn(dest)?'PN':'LID'};}
function statusText(result){if(result.status==='received')return 'WhatsApp mengonfirmasi pesan diterima perangkat buyer.';const msg=result.status==='server'?'Pesan diterima server WhatsApp; belum ada konfirmasi diterima buyer.':'Pesan diajukan ke WhatsApp; belum ada konfirmasi diterima buyer.';return msg+' Jalur '+(result.route||'WA')+'. Cek chat dan Console [WA PRIVATE] sebelum mengirim ulang.';}
module.exports={setup,notice,remember,identities,matches,WINDOW,target,resolveTarget,sendPrivate,observe,observeReceipts,statusText};
