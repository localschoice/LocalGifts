// Loaded before app.js only on token-scoped pages. No business ID in the POST body.
const Direct=(()=>{
  let pending=false, finished=false, previous='', requestId=''
  function emailField(b){
    return `<div id="emailBlock" ${b.callback?'hidden':''}><label for="replyEmail">E-mailadres voor onze reactie</label>
      <input id="replyEmail" type="email" placeholder="naam@voorbeeld.nl" maxlength="254" autocomplete="email" value="${esc(b.email||'')}"></div>`
  }
  function toggleEmail(b){
    const block=$('#emailBlock')
    if(block)block.hidden=b.callback
  }
  function footer(call){
    return `<div class="dock final"><div id="sendIssue" role="alert"></div><div class="rowTitle">
      <a href="${call?'#uitnodiging':'#ideeen'}" class="quiet">Terug</a>
      <button type="button" class="primary" id="mailGo">${icon('mail')} ${call?'Verstuur terugbelverzoek':'Verstuur reactie'}</button>
      </div><small>${V.local?'Lokale test · gebruik fictieve gegevens.':'Je reactie is vrijblijvend.'}</small></div>`
  }
  function payload(b,gifts,keys,only){
    const callback=only||b.callback
    return {kind:only?'callback':'response',name:b.name.trim(),
      email:callback?'':(b.email||'').trim(),phone:callback?b.phone.trim():'',
      callback,time:only?b.time.trim():'',comment:only?'':b.comment.trim(),later:only?false:b.later,
      ideas:only?[]:gifts.flatMap((g,i)=>g.skip?[]:[{
        key:keys[i],discuss:!!g.discuss,gift:g.discuss?null:{
          name:g.name,text:g.text,note:g.note,
          priceCents:g.price===''?null:Math.round(Number(g.price)*100),slots:g.slots
        }
      }])}
  }
  function end(inactive){
    finished=true
    try{localStorage.removeItem(cache)}catch{}
    if(modal.open)modal.close()
    rail.innerHTML=''
    const title=inactive?'Deze uitnodiging is niet meer beschikbaar.':V.local?'Testreactie opgeslagen.':'Bedankt! Je reactie is ontvangen.'
    const note=inactive?'Neem contact op met het Partnerteam voor een nieuwe uitnodiging.':
      V.local?'Alleen lokaal bewaard. Er is geen e-mail verstuurd.':'Ons partnerteam neemt contact op. Er is nog niets gepubliceerd.'
    document.title=title+' | LocalGifts Selected'
    main.innerHTML=`<section class="wrap"><div class="pageTitle" role="status"><div class="kicker">LocalGifts Selected</div><h1>${title}</h1><p>${note}</p></div>
      <a class="contactlink" href="tel:+31853332115">085 333 2115</a>
      <a class="contactlink" href="mailto:info@localgifts.nl">info@localgifts.nl</a></section>`
    main.focus();window.scrollTo(0,0)
  }
  async function send(){
    if(pending||finished)return
    const action=$('#mailGo'),alert=$('#sendIssue'),email=$('#replyEmail')
    const body=payload(brief,gifts,V.proposalKeys,callbackOnly())
    if(!body.callback&&(!body.email||!email.checkValidity())){
      alert.textContent='Vul een geldig e-mailadres in.';email.focus();return
    }
    const value=JSON.stringify(body)
    if(previous!==value){requestId=crypto.randomUUID();previous=value}
    pending=true;action.disabled=true;alert.textContent='';action.textContent='Bezig met opslaan…'
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000)
    try{
      const response=await fetch(location.pathname,{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
        signal:ctrl.signal,headers:{'Content-Type':'application/json','Idempotency-Key':requestId},body:value})
      if(response.status===410){end(true);return}
      const result=await response.json()
      if(response.ok&&result.saved===true){end(false);return}
      alert.textContent=result.message||'Controleer de invoer en probeer het opnieuw.'
    }catch{
      alert.textContent='Opslaan nog niet bevestigd. Probeer het opnieuw.'
    }finally{
      clearTimeout(timer);pending=false
      if(!finished){action.disabled=false;action.textContent='Opnieuw versturen'}
    }
  }
  return {get finished(){return finished},emailField,toggleEmail,footer,payload,send}
})()
