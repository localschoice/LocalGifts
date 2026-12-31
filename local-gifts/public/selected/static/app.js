// LocalGifts: client file (Selected Haarlem 30, 30 Dec 2026) with two staff-preview changes marked V.preview.
'use strict'
const $ = s=>document.querySelector(s)
const main=$('#main'), modal=$('#modal'), rail=$('#rail')
const esc = s => String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`
const photograph = (n,alt) => `<span class="shot photo${n}" role="img" aria-label="${esc(alt)}" style="background-image:url(${V.direct||V.preview?'/selected/static/':'../'}assets/${V.images[n]})"></span>`
const routes=['uitnodiging','ideeen','reactie']
const menu=['Uitnodiging','Ideeën','Reactie']
const days=['Ma','Di','Wo','Do','Vr','Za','Zo']
const fullDays=['Maandag','Dinsdag','Woensdag','Donderdag','Vrijdag','Zaterdag','Zondag']
const suggestions=[['12:00','14:00'],['16:00','18:00']]
const clock=t=>t.replace(':','.')
const rangeLabel=(from,to)=>clock(from)+'–'+clock(to)
const clockPattern=/^([01]\d|2[0-3]):[0-5]\d$/
const V=JSON.parse(document.getElementById('invitation-data').textContent)
const formats=V.formats
const presets=V.gifts.map(g=>({...g,price:'',slots:[],note:'',discuss:false,edited:false}))
const cache='lg.selected.'+(V.direct?V.draftId:V.key)+'.2027.campaign.'+(V.copyVersion||'v1')
let gifts=structuredClone(presets),brief={name:'',comment:'',time:'',phone:'',callback:false}
try{
  const prev=JSON.parse(localStorage.getItem(cache))

  if(Array.isArray(prev?.gifts)&&prev.gifts.length===2&&prev.gifts.every(g=>g&&typeof g.name==='string'&&typeof g.text==='string')){
   gifts=prev.gifts.map((g,i)=>{
    // Keep previously selected days, but never invent times from a meal name.
    const rows=Array.isArray(g.slots)?g.slots:[{days:g.days,from:'',to:''}]
    const slots=rows.filter(s=>Array.isArray(s?.days)).map(s=>{
     const hasRange=clockPattern.test(s.from)&&clockPattern.test(s.to)&&s.to>s.from
     return {days:days.filter(d=>s.days.includes(d)),from:hasRange?s.from:'',to:hasRange?s.to:''}
    }).filter(s=>s.from||s.days.length)
    return {...presets[i],...g,slots}
   })
  }

}catch(e){/* Alleen binnen dit bezoek bewaren. */}
function save(){try{localStorage.setItem(cache,JSON.stringify({gifts}))}catch(e){/* Alleen binnen dit bezoek bewaren. */}}
let toastID
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('visible');clearTimeout(toastID);toastID=setTimeout(()=>$('#toast').classList.remove('visible'),2700)}
function next(step,label,ico=''){return `<a class="primary" href="#${routes[step]}">${ico?icon(ico):''}${label}</a>`}
const euro=x=>x!==''?Number(x).toLocaleString('nl-NL',{style:'currency',currency:'EUR'}):'Prijs in overleg'

function slotLabel(s){
 const dayLabel=s.days.length===7?'Alle dagen':days.flatMap((d,i)=>s.days.includes(d)?[fullDays[i]]:[]).join(', ')
 const hourLabel=s.from?rangeLabel(s.from,s.to)+' uur':'tijd in overleg'
 return (dayLabel||'Dagen in overleg')+' · '+hourLabel
}
const times=g=>[...g.slots.map(slotLabel),g.note].filter(Boolean).join(' / ')||'Momenten in overleg'

const start=(k,t,detail='')=>`<div class="pageTitle"><div class="kicker">${k}</div><h1>${t}<b>.</b></h1>${detail?`<p>${detail}</p>`:''}</div>`

const summary = () => gifts.filter(g=>!g.skip)
const contactLink = `<a class="callPartnerTeam" href="tel:+31853332115">${icon('call')} Bel ons</a>`
let postingInterest=false
function home(){
 return `<section class="invite">
 <div class="heroimage" role="img" aria-label="Een persoonlijke uitnodiging voor ${esc(V.name)}">${document.querySelector("#envelope").innerHTML}</div>
 <div class="letter">
 <div class="kicker">Geef Haarlem cadeau</div>
 <h1><span class="addressed" style="--letters:${V.greeting.length}">${esc(V.greeting)},</span><br>${V.single?"jij bent één":"jullie zijn één"}<br>van de <em>30<svg viewBox="0 0 114 20" aria-hidden="true"><path d="M3 11Q43 1 109 4M23 17Q59 9 103 10"/></svg></em><b>.</b></h1>
 <p>${esc(V.intro)}</p>
 <div class="sign"><span>${esc(V.sender||"Partnerteam")}</span>${esc(V.signature||(V.sender?"Oprichter LocalGifts":"LocalGifts Selected"))}</div>
 <div class="invaction">${next(1,esc(V.cta),'mail')}
 <p class="assurance">${icon('check')}Wij betalen de cadeaus, productie en promotie.</p>
 <div class="firstcontact">${contactLink}<a class="linebutton" href="#bellen">Laat je terugbellen</a></div>
 </div>
 </div>
 </section>`
}
function pitch(f,i){
 const g=gifts[i]
 return `<article class="pitch ${g.skip?'skip':''}">
 <div class="pitchhead">
 <button class="visual" data-do="story" data-n="${i}" aria-label="Bekijk format ${esc(f.title)}">${photograph(i,f.alt)}<span>${icon('camera')}</span></button>
 <div class="pitchtext"><div class="status">${esc(f.tag)}</div><h2><button data-do="story" data-n="${i}">${esc(f.title)}</button></h2>
 <button class="linebutton story" data-do="story" data-n="${i}">Bekijk format</button></div>
 </div>
 <p class="snapshot">${esc(f.copy)}</p>
 <div class="ideaGift">
 <button class="giftThumb" data-do="${g.discuss?'edit':'preview'}" data-n="${i}" aria-label="${g.discuss?'Kies een cadeau':'Bekijk cadeau'} voor ${esc(f.tag)}">${photograph(i+2,presets[i].name)}
 <span><small>${g.discuss?'Nog open':g.edited?'Het cadeau':'Ons voorstel'}</small><strong>${g.discuss?'Samen bedenken':esc(g.name)}</strong></span></button>
 <button class="pencil" data-do="edit" aria-label="Pas cadeau aan voor ${esc(f.tag)}" data-n="${i}">${icon('edit')}</button>
 </div>
 ${i===1 && V.printProof && !g.discuss && !g.edited?'<button class="linebutton proofButton" type="button" data-do="printProof">Probeer een tekst op de reep</button>':''}
 <label class="choose"><input type="checkbox" class="pick" data-n="${i}" ${g.skip?'':'checked'}><span>${esc(TX().pick)}</span></label>
 </article>`
}
// LocalGifts, 31 Dec 2026: the ideas-page questions, answers and buttons come from Admin (V.texts, already in the jij or jullie form).
// Without V.texts (an older backend) the page keeps the client's own wording below. **text** is bold, a blank line starts a new
// paragraph and {vraag} is the business's own question.
function TX(){return Object.assign({
 ribbon:`**LocalGifts betaalt de cadeaus**, de opnames, de montage en de promotie. ${V.single?"Jij bepaalt":"Jullie bepalen"} zelf welke momenten passen.`,
 faq1_title:`Wat vragen we van ${V.single?"jou":"jullie"}?`,
 faq1_body:`Samen bepalen we het cadeau, de prijs en een rustig moment voor de opnames. ${V.single?"Je hoeft":"Jullie hoeven"} zelf niet in beeld. {vraag}\n\nDe dagen en tijden zijn vrij te kiezen, bijvoorbeeld dinsdag van 12.00 tot 14.00 uur of woensdag van 16.00 tot 18.00 uur. De feestdag zelf houden we desgewenst vrij.`,
 faq2_title:'Waarom LocalGifts?',
 faq2_body:`Juist rond bijzondere dagen pakken lokale ondernemers uit. Daarom brengen we al het moois van Haarlem samen op één plek, het hele jaar door.\n\nWe stemmen vooraf af wat we filmen. ${V.single?"Je krijgt":"Jullie krijgen"} de video en tekst eerst te zien. Pas na ${V.single?"jouw":"jullie"} akkoord delen we ze.`,
 btn_both:'Beide ideeën bespreken',btn_one:'Dit idee bespreken',btn_call:'Eerst even bellen',pick:'Dit idee bespreken'
},V.texts||{})}
const rich=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
const paras=s=>String(s).split(/\n\s*\n/).filter(p=>p.trim()).map(p=>'<p>'+rich(p.trim()).replace(/\{vraag\}/g,()=>esc(V.ask)).replace(/\n/g,'<br>')+'</p>').join('')
function ideas(){
 return `<div class="wrap storypage">
 ${start(esc(V.name)+' × LocalGifts',esc(V.subtitle),esc(V.context))}
 <div class="columns">${formats.map(pitch).join('')}</div>
 <div class="ribbon">${icon('gift')}<span>${rich(TX().ribbon)}</span></div>
 <details class="faq"><summary>${esc(TX().faq1_title)} ${icon('down')}</summary>
 ${paras(TX().faq1_body)}</details>
 <details class="faq"><summary>${esc(TX().faq2_title)} ${icon('down')}</summary>
 ${paras(TX().faq2_body)}</details>
 <div class="dock" id="ideaDock">${ideaLink()}</div>
 </div>`
}
function ideaLink(){
 const count=summary().length
 return `<a class="quiet" href="#uitnodiging">Terug</a>${count?next(2,esc(count===2?TX().btn_both:TX().btn_one)):`<a href="#bellen" class="primary">${esc(TX().btn_call)}</a>`}`
}
function callbackOnly(){return location.hash==='#bellen'||!summary().length}
function draft(){
 const call=callbackOnly()
 const intro=call?'We bellen graag even over jullie uitnodiging voor '+V.name+'.':'We bespreken graag '+(summary().length===2?'beide ideeën':'dit idee')+' voor Geef Haarlem cadeau. De details stemmen we samen af.'
 const giftsText=call?'':gifts.map((g,i)=>g.skip?'':`${esc(formats[i].tag)} · ${formats[i].title}\n${g.discuss?'Het cadeau bedenken we graag samen.':`${g.edited?'Ons idee':'Jullie voorstel'} – ${g.name}\n${g.text}\n${g.price!==''?'Prijs per cadeau: '+euro(g.price):euro(g.price)}\n${times(g)}`}`).filter(Boolean).join('\n\n')
 const number=(call||brief.callback)&&brief.phone.trim()
 return [`Beste LocalGifts-team,\n\n${intro}`,giftsText,number?'Kunnen jullie ons terugbellen op '+number+'?':'',call?brief.time.trim()?'Belmoment: '+brief.time.trim():'':brief.comment.trim(),`Hartelijke groet,\n${brief.name.trim()?brief.name.trim()+'\n':''}${V.single?V.name:'Team '+V.name}`].filter(Boolean).join('\n\n')
}
function mailURL(){return 'mailto:info@localgifts.nl?subject='+encodeURIComponent((callbackOnly()?'Terugbelverzoek':'Geef Haarlem cadeau')+' | '+V.name+' × LocalGifts Selected')+'&body='+encodeURIComponent(draft())}
function react(){
 const call=callbackOnly()
 return `<div class="wrap response ${call?'phonepage':''}">${start(esc(V.name)+' × LocalGifts',call?'Wanneer schikt het':'Even afstemmen',call?'Laat een telefoonnummer achter. Ons partnerteam belt op een geschikt moment.':'Ons partnerteam neemt contact op om de cadeaus, prijzen en planning te bespreken. Pas na akkoord gaan we aan de slag.').replace('schikt het<b>.</b>','schikt het<b>?</b>')}
 <div class="reply">
 ${call?'':`<section class="overview">
 <div class="rowTitle"><h2>Om te bespreken</h2><a class="linebutton" href="#ideeen">Wijzigen</a></div>
 ${gifts.map((g,i)=>g.skip?'':`<button class="offerRow" data-do="edit" data-n="${i}" aria-label="Wijzig ${esc(formats[i].tag)}">${photograph(i+2,presets[i].name)}
 <span><small>${esc(formats[i].tag)}</small><strong>${g.discuss?'Samen bedenken':esc(g.name)}</strong>${g.discuss?'':`<small>${!g.price&&times(g)==='Momenten in overleg'?'Prijs en momenten in overleg':euro(g.price)+' · '+esc(times(g))}</small>`}</span>${icon('edit')}</button>`).join('')}
 <aside class="fine">${icon('check')}<p>Wij betalen de cadeaus en de campagne. Je reactie is vrijblijvend.</p></aside>
 </section>`}
 <section class="message">
 ${call?'':`<label class="check" for="callFirst"><input type="checkbox" id="callFirst" ${brief.callback?'checked':''}><span>Bel me hierover terug</span></label>`}
 ${V.direct&&!call?Direct.emailField(brief):''}
 <div id="phoneBlock" ${call||brief.callback?'':'hidden'}><label for="phone">Telefoonnummer</label><input id="phone" type="tel" autocomplete="tel" maxlength="27" value="${esc(brief.phone)}" placeholder="Bijv. 06 1234 5678" aria-describedby="phoneIssue"><span id="phoneIssue" role="alert"></span></div>
 ${call?`<label for="time">Wanneer kunnen we bellen? <span>(optioneel)</span></label><input id="time" maxlength="90" value="${esc(brief.time)}" placeholder="Bijv. dinsdag tussen 14.00 en 15.00 uur">`:`<label for="comment">Wensen of een geschikt moment <span>(optioneel)</span></label>
 <textarea id="comment" rows="2" maxlength="300" placeholder="${V.printProof&&!gifts[1].skip&&!gifts[1].discuss&&!gifts[1].edited?'Bijv. wat er mogelijk is met de opdruk':'Bijv. woensdag van 16.00 tot 18.00 uur'}">${esc(brief.comment)}</textarea>`}
 <label for="contactName">Voornaam <span>(optioneel)</span></label>
 <input id="contactName" autocomplete="given-name" maxlength="60" placeholder="${esc(V.greeting)}" value="${esc(brief.name)}">
 </section></div>
 <details class="readmail"><summary>${icon('mail')} ${V.direct?'Controleer je reactie':'Lees de conceptmail'} ${icon('down')}</summary>
 <article class="letterbox"><div class="to">Aan <strong>info@localgifts.nl</strong></div><div class="mailtext">${esc(draft())}</div><button class="linebutton" data-do="copy">${icon('copy')}Kopieer bericht</button></article></details>
 <div class="direct">Liever zelf bellen? <a href="tel:+31853332115">085 333 2115</a></div>
 ${V.direct?Direct.footer(call):`<div class="dock final"><div class="rowTitle"><a href="${call?'#uitnodiging':'#ideeen'}" class="quiet">Terug</a><a href="${esc(mailURL())}" id="mailGo" class="primary">${icon('mail')} ${call?'Verstuur terugbelverzoek':'Verstuur reactie'}</a></div>
 <small>Rond het versturen af in je mailapp.</small></div>`}
 </div>`
}
function updateBrief(){
 if(!$('#contactName'))return
 for (let [id,prop] of [['contactName','name'],['replyEmail','email'],['comment','comment'],['time','time'],['phone','phone'],['callFirst','callback']]){
  const el=$('#'+id)
  if(el)brief[prop]=el.type==='checkbox'?el.checked:el.value
 }
}
function syncBrief(){
 updateBrief()
 if(!$('#mailGo'))return
 if(V.direct) Direct.toggleEmail(brief)
 else $('#mailGo').href=mailURL()
 $('.mailtext').textContent=draft()
}
function checkPhone(){
 if(!(callbackOnly()||brief.callback))return true
 if(/^\+?[\d ()\-.]+$/.test(brief.phone.trim())&&/^\d{8,15}$/.test(brief.phone.replace(/\D/g,'')))return true
 $('#phoneIssue').textContent='Vul een geldig telefoonnummer in om teruggebeld te worden.'
 $('#phone').setAttribute('aria-invalid','true')
 $('#phone').focus()
 $('#phone').scrollIntoView({block:'center'})
 return false
}
function page(){const key=location.hash.slice(1);if((V.direct||V.preview)&&V.offer&&key==='aanbod'&&typeof priced==='function')return 3;return key==='cadeaus'?1:['voorstel','bellen'].includes(key)?2:Math.max(0,routes.indexOf(key))}
function render(reset=true){
 if(V.direct && Direct.finished)return
 updateBrief()
 if(modal.open)modal.close()
 const n=page(), read=$('.readmail')?.open
 document.body.classList.toggle('welcome',!n)
 rail.innerHTML=n&&n!==3?menu.map((e,i)=>`<a href="#${i===2&&callbackOnly()?'bellen':routes[i]}" ${i===n?'aria-current="step"':''}>${e}</a>`).join(''):''
 main.innerHTML=n===3?priced():[home,ideas,react][n]()
 if(!reset&&read&&$('.readmail'))$('.readmail').open=true
 document.title=(n===3?V.name:n?menu[n]+' · '+V.name:'Voor '+V.name)+' | LocalGifts Selected'
 if(reset){$('#toast').classList.remove('visible');window.scrollTo(0,0);main.focus({preventScroll:true})}
}
function show(html,cls=''){
 modal.className=cls
 modal.innerHTML=`<button class="close" aria-label="Sluiten" data-do="close">${icon('close')}</button>${html}`
 if(!modal.open)modal.showModal(); modal.scrollTop=0; modal.querySelector('.close').focus({preventScroll:true})
}
function story(i){
 const f=formats[i]
 show(`<div class="modalphoto">${photograph(i,f.alt)}</div><div class="modalpad"><div class="kicker">${esc(f.tag)}</div>
 <h2 id="modalTitle">${esc(f.title)}</h2><p class="quote">‘${esc(f.q)}’</p>
 <p>${esc(f.detail)}</p><p>${esc(f.ending)}</p><small>Voorstel voor de opnames. De beelden zijn illustratief.</small>
 <button class="primary" data-do="close">Terug naar de ideeën</button></div>`)
}
function preview(i,g=gifts[i]){
 show(`<div class="modalpad"><div class="kicker">Voorbeeld voor de ontvanger</div><h2 id="modalTitle">Een cadeau van ${esc(V.name)}<b>.</b></h2>
 <article class="voucher">
 <div class="vphoto">${photograph(i+2,presets[i].name)}<span class="seal">${icon('gift')}</span></div>
 <div class="sheet"><div class="status">${esc(V.name.toUpperCase())} &nbsp;·&nbsp; HAARLEM</div>
 <h3>${esc(g.name)}</h3><p>${esc(g.text)}</p><p class="when">${esc(times(g))}</p><span class="location">${esc(V.area)} · Haarlem</span></div></article>
 <small>De foto is een voorbeeld. Samen stemmen we de details af.</small>
 <button class="primary" data-do="backedit" data-n="${i}">${icon('edit')}Cadeau aanpassen</button></div>`,'preview')
}
// Only the merchant's local example uses this limit. No trial text enters a draft or a response.
function showProof(){
 const {example,limit}=V.printProof
 show(`<section class="modalpad">
  <div class="kicker">Valentijn · ${esc(V.name)}</div>
  <h2 id="modalTitle">Jouw tekst op de reep<b>.</b></h2>
  <p>Welke zin begrijpt alleen jouw valentijn?</p>
  <div class="chocExample" aria-hidden="true">
    <div class="chocTiles">${'<i></i>'.repeat(6)}</div>
    <div class="chocCenter"><svg viewBox="0 0 360 74"><text id="chocText" text-anchor="middle" x="180" y="48"></text></svg></div>
    <div class="chocTiles">${'<i></i>'.repeat(6)}</div>
  </div>
  <div class="proofLabel"><label for="trialMessage">Probeer een eigen tekst</label><output id="trialCount" for="trialMessage" aria-live="polite"></output></div>
  <input id="trialMessage" type="text" autocomplete="off" spellcheck="false" aria-describedby="trialHelp" value="${esc(example)}">
  <small id="trialHelp">Maximaal ${limit} tekens, inclusief spaties. Dit is een voorbeeld van de opdruk op de chocolade. Je tekst blijft hier en wordt niet verstuurd.</small>
  <button type="button" class="primary" data-do="close">Terug naar de ideeën</button>
 </section>`,'chocProof')
 const input=$('#trialMessage'),print=$('#chocText'),count=$('#trialCount')
 const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('nl',{granularity:'grapheme'}):null
 function update(){
   const value=input.value.normalize('NFC')
   const symbols=segmenter?Array.from(segmenter.segment(value),z=>z.segment):Array.from(value)
   const line=symbols.slice(0,limit).join('')
   if(input.value!==line)input.value=line
   count.textContent=Math.min(symbols.length,limit)+' / '+limit
   print.textContent=line
   print.setAttribute('font-size','38')
   const width=print.getComputedTextLength()
   if(width>328)print.setAttribute('font-size',String(38*328/width))
 }
 input.addEventListener('input',ev=>{if(!ev.isComposing)update()})
 input.addEventListener('compositionend',update)
 input.addEventListener('focus',()=>input.select(),{once:true})
 update()
 document.fonts.ready.then(()=>{if(input.isConnected)update()})
}

function selector(field,list,chosen){
 return `<div class="chips">${list.map(d=>`<label><input type="checkbox" name="${field}" value="${d}" ${chosen.includes(d)?'checked':''}><span>${d}</span></label>`).join('')}</div>`
}

function slotEditor(slot={days:[],from:'',to:''}){
 return `<fieldset class="slot"><legend>Dagen en tijden</legend>
 ${selector('days',days,slot.days)}
 <div class="hours">
 <label>Van<input type="time" name="from" value="${esc(slot.from)}"></label>
 <label>Tot<input type="time" name="to" value="${esc(slot.to)}"></label>
 </div>
 <div class="quick">${suggestions.map(([a,b],n)=>`<button class="secondary" type="button" data-do="chooseHours" data-n="${n}">${rangeLabel(a,b)}</button>`).join('')}</div>
 <button type="button" class="quiet clearSlot" data-do="clearSlot">Tijdvak wissen</button>
 </fieldset>`
}
function readSlots(form){
 const slots=[]
 for(const row of form.querySelectorAll('.slot')){
  const a=row.querySelector('[name=from]'), b=row.querySelector('[name=to]')
  const from=a.value,to=b.value, picked=[...row.querySelectorAll('input:checked')].map(e=>e.value)
  const invalid=(el,msg)=>{
   form.querySelector('details').open=true
   el.setCustomValidity(msg)
   el.scrollIntoView({block:'center'})
   el.reportValidity()
   return null
  }
  if(a.validity.badInput||(!from&&to))return invalid(a,'Kies ook een begintijd.')
  if(b.validity.badInput||(from&&!to))return invalid(b,'Kies ook een eindtijd.')
  if(from&&to<=from)return invalid(b,'Kies een eindtijd na de begintijd.')
  if(from||picked.length){
   const slot={days:picked,from,to}
   if(!slots.some(s=>slotLabel(s)===slotLabel(slot)))slots.push(slot)
  }
 }
 return slots
}
function edit(i,g=gifts[i]){
 show(`<form id="edit" data-n="${i}" class="modalpad">
 <div class="kicker">${esc(formats[i].tag)}</div><h2 id="modalTitle">Het cadeau<b>.</b></h2>
 <button class="linebutton see" type="button" data-do="livepreview" data-n="${i}">${icon("gift")} Bekijk als cadeau</button><label for="giftname">Naam van het cadeau</label>
 <input required id="giftname" name="name" maxlength="65" value="${esc(g.name)}">
 <label for="descr">Wat krijgt de ontvanger?</label><textarea required name="text" id="descr" rows="2" maxlength="210">${esc(g.text)}</textarea>
 <label for="price">Prijs van het cadeau <span>(optioneel)</span></label>
 <div class="cost"><strong>€</strong><input id="price" name="price" inputmode="decimal" maxlength="10" placeholder="In overleg" value="${esc(String(g.price).replace('.',','))}"></div>
 <details ${g.slots.length||g.note?'open':''}><summary>${esc(V.when)} ${icon('down')}</summary>
 <p>Kies een tijdvak of vul zelf de tijden in. Laat open voor overleg.</p>
 <div id="slots">${g.slots.length?g.slots.map(slotEditor).join(''):slotEditor()}</div>
 <button type="button" data-do="addSlot" class="linebutton">+ Tijdvak toevoegen</button>
 <label for="terms">Aanvullende wensen <span>(optioneel)</span></label>
 <input id="terms" name="note" placeholder="${esc(V.noteExample)}" maxlength="120" value="${esc(g.note)}">
 </details>
 ${g.edited?`<button data-do="resetGift" data-n="${i}" type="button" class="linebutton">Oorspronkelijk voorstel herstellen</button>`:''}
 <div class="editActions"><button type="submit" class="primary">Bewaar cadeau</button>
 <button class="quiet" type="button" data-do="unsure" data-n="${i}">${g.discuss?'Herstel voorstel':'Liever samen bedenken'}</button></div>
 </form>`,'editor')
}
function contact(){
 show(`<section class="modalpad"><div class="kicker">LocalGifts Partnerteam</div><h2 id="modalTitle">Even kennismaken<b>?</b></h2><p>We denken graag mee over een cadeau dat bij ${esc(V.name)} past. Bel of mail ons gerust, ook als het cadeau nog niet vaststaat.</p>
 <div class="sign"><span>Partnerteam</span>LocalGifts Selected</div>
 <a class="contactlink" href="tel:+31853332115">${icon('call')} 085 333 2115</a>
 <a class="contactlink" href="mailto:info@localgifts.nl?subject=${encodeURIComponent(V.name)}%20en%20LocalGifts%20Selected">${icon('mail')} info@localgifts.nl</a>
 <p class="info">De beelden zijn sfeerimpressies. ${V.direct?(V.local?'Testversie. Je reactie blijft op dit apparaat.':'Je reactie gaat naar het Partnerteam.'):'Je verstuurt het bericht via je eigen mailapp.'}</p></section>`)
}
let temporary=null
function extractGift(form){
 const i=Number(form.dataset.n),data=new FormData(form)
 let [name,text,raw,note]=['name','text','price','note'].map(x=>data.get(x).trim())
 const fail=(field,msg)=>{const a=form.elements[field];a.setCustomValidity(msg);a.reportValidity()}
 if(!name)return fail('name','Vul een naam in.')
 if(!text)return fail('text','Omschrijf het cadeau in een paar woorden.')
 if(raw&&(!/^\d{1,7}([.,]\d{1,2})?$/.test(raw)||+raw.replace(',','.')<=0))return fail('price','Vul een positief bedrag in met maximaal twee decimalen, of laat de prijs open.')
 const slots=readSlots(form)
 if(!slots)return
 const entry={name,text,note,skip:!!gifts[i].skip,price:raw?Number(raw.replace(',','.')):'',slots,discuss:false}
 entry.edited=name!==presets[i].name||text!==presets[i].text||!!(raw||note||entry.slots.length)
 return entry
}
modal.addEventListener('submit',e=>{
 e.preventDefault()
 const form=e.target, entry=extractGift(form)
 if(!entry)return
 gifts[form.dataset.n]=entry
 save();render(false);toast('Cadeau aangepast')
})
function clearTimeError(row){
 row.querySelectorAll('input[type=time]').forEach(el=>el.setCustomValidity(''))
}
modal.addEventListener('input',e=>{
 if(e.target.type==='time')clearTimeError(e.target.closest('.slot'))
 else e.target.setCustomValidity?.('')
})
modal.addEventListener('click',e=>{if(e.target===modal){let r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}})
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-do]');if(!b)return
 const i=+b.dataset.n
 switch(b.dataset.do){
  case 'chooseHours':{
   const row=b.closest('.slot')
   const [from,to]=suggestions[i]
   row.querySelector('[name=from]').value=from
   row.querySelector('[name=to]').value=to
   clearTimeError(row)
   break
  }
  case 'addSlot':{
   const list=$('#slots')
   if(list.children.length>=30){toast('Er passen maximaal 30 tijdvakken bij dit cadeau.');break}
   list.insertAdjacentHTML('beforeend',slotEditor())
   list.lastElementChild.scrollIntoView({block:'center'})
   break
  }
  case 'clearSlot':{
   const row=b.closest('.slot')
   if($('#slots').children.length===1)row.outerHTML=slotEditor()
   else row.remove()
   break
  }
  case 'interest':if(page()===3)await sendInterest();break
  case 'printProof':if(V.printProof)showProof();break
  case 'contact':contact();break
  case 'close':modal.close();break
  case 'story':story(i);break
  case 'edit':edit(i);break
  case 'preview':temporary=null;preview(i);break
  case 'livepreview':temporary=extractGift($('#edit'));if(temporary)preview(i,temporary);break
  case 'backedit':edit(i,temporary||gifts[i]);break
  case 'resetGift':edit(i,{...structuredClone(presets[i]),skip:gifts[i].skip});break
  case 'unsure':gifts[i].discuss=!gifts[i].discuss;save();render(false);toast(gifts[i].discuss?'We bespreken dit cadeau samen':'Voorstel hersteld');break
  case 'copy':try{await navigator.clipboard.writeText(draft());toast('Bericht gekopieerd')}catch{let range=document.createRange();range.selectNodeContents($('.mailtext'));window.getSelection().removeAllRanges();window.getSelection().addRange(range);toast('Tekst geselecteerd. Kies Kopieer.')}break
 }
})

document.addEventListener('input',e=>{
 if(!e.target.closest('.message'))return
 $('#phoneIssue').textContent=''
 $('#phone').removeAttribute('aria-invalid')
 if(e.target.id==='callFirst')$('#phoneBlock').hidden=!e.target.checked
 syncBrief()
})
document.addEventListener('change',e=>{
 const checkbox=e.target
 if(!checkbox.matches('.pick'))return
 gifts[+checkbox.dataset.n].skip=!checkbox.checked
 checkbox.closest('.pitch').classList.toggle('skip',!checkbox.checked)
 $('#ideaDock').innerHTML=ideaLink()
 save()
})
document.addEventListener('click',e=>{
 if(!e.target.closest('#mailGo'))return
 syncBrief()
 if(V.direct){e.preventDefault(); if(checkPhone())Direct.send();return}
 if(!checkPhone())e.preventDefault()
})
// A staff member may send the deep link to someone with this invitation already open.
// Recheck the token and release when the addressed offer is opened in the same tab.
window.addEventListener('hashchange',()=>{
 if(V.direct&&location.hash==='#aanbod'){location.reload();return}
 render()
})
if(V.direct){
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible' && !postingInterest && !Direct.finished && page()===3 && !modal.open)location.reload()
 })
}
render()
