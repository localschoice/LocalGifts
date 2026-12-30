// LocalGifts: client file (Selected Haarlem 30, 30 Dec 2026); the staff preview (V.preview) shows a disabled interest button.
'use strict'
// Included only for a separately released, private follow-up.
function priced(){
 const a=V.offer
 const price=n=>n===0?'€ 0':euro(n/100).replace(',00','')
 return `<section class="wrap terms" aria-label="Persoonlijk aanbod voor ${esc(V.name)}">
 <div class="pageTitle"><div class="kicker">Persoonlijk aanbod</div>
 <h1>Voor ${esc(V.name)}<b>.</b></h1>
 <p>Bedankt voor het fijne gesprek. Hieronder staan de voorwaarden voor een jaar LocalGifts.</p></div>
 <article class="termsCard">
  <div class="termsHero">${photograph(3,presets[1].name)}
    <div><div class="status">${icon('gift')} Van LocalGifts</div>
    <h2>${a.months} maanden<br><em>cadeau</em><b>.</b></h2></div>
  </div>
  <div class="termsPaper">
   <div><strong>Eerste jaar</strong><strong id="termsTotal">${price(a.firstYearCents)}</strong></div>
   <div><span>Bij verlenging</span><span>${price(a.annualCents)} per jaar</span></div>
   <small>Excl. btw · Geen automatische verlenging</small>
  </div>
 </article>
 <p class="termsNote">De campagne staat hier los van. LocalGifts betaalt de cadeaus, opnames, montage en promotie.</p>
 <div id="interestArea" aria-live="polite">
 ${a.requested?`<div class="termsDone" role="status">${icon('check')}<div><strong>Interesse ontvangen.</strong>
 <p>${V.local?'Lokaal opgeslagen. Er is geen e-mail verstuurd.':'Het Partnerteam neemt contact op.'} Er is geen abonnement gestart.</p></div></div>`:
 V.preview?`<button class="primary" disabled>${icon('mail')} Ik heb interesse</button>
 <small>Voorbeeld voor het Partnerteam. Hier wordt niets verstuurd.</small>`:`<button class="primary" data-do="interest" id="interestGo">${icon('mail')} Ik heb interesse</button>
 <small>Vrijblijvend. Je sluit hiermee geen abonnement af.</small>
 <div role="alert" id="interestIssue"></div>`}
 </div>
 <a href="#uitnodiging" class="linebutton">Bekijk de uitnodiging</a>
 </section>`
}
let interestKey
async function sendInterest(){
 if(!V.direct||!V.offer||V.offer.requested||postingInterest)return
 const btn=$('#interestGo'), issue=$('#interestIssue')
 if(!btn||!issue)return
 interestKey ||= crypto.randomUUID()
 const version=V.offer.version,ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
 postingInterest=true
 btn.disabled=true;btn.textContent='Bezig met versturen…';issue.textContent=''
 try{
  const res=await fetch(location.pathname,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
   signal:ctrl.signal,headers:{'Content-Type':'application/json','Idempotency-Key':interestKey},
   body:JSON.stringify({kind:'interest',version})})
  if(res.status===409||res.status===410){
   delete V.offer
   if(location.hash==='#aanbod'&&!Direct.finished){
    main.innerHTML='<section class="wrap terms"><h1>Dit aanbod is niet meer actueel.</h1><p>Open de uitnodiging opnieuw of neem contact op met het Partnerteam.</p><a class="primary" href="'+location.pathname+'">Opnieuw openen</a></section>'
    main.focus();window.scrollTo(0,0)
   }else if(!Direct.finished)render(false)
   return
  }
  if(!res.ok||(await res.json()).saved!==true)throw Error()
  V.offer.requested=true
  if(page()===3)render(false)
 }catch{
  issue.textContent='Nog geen bevestiging. Probeer het opnieuw.'
 }finally{
  postingInterest=false;clearTimeout(timer)
  const retry=$('#interestGo')
  if(retry){retry.disabled=false;retry.textContent='Opnieuw versturen'}
 }
}

