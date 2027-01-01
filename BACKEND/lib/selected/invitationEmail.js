// LocalGifts Selected · Haarlem 30 · the outgoing invitation email (client package, 30 Dec 2026), ported from email/invitation.mjs.
// The layout is the client's: black background, named envelope artwork, the red button and the call options. All wording comes from
// the same invitation record (the saved Mailbeheer draft) as the personal page, so the email and the page always match.
// Images are inline attachments (Content-ID), like the package; the staff preview swaps them for data URLs.
import { readFileSync } from 'node:fs'
import { esc } from './render.js'
import { subjectFor } from './mailFields.js'
import { DEFAULT_SITE_CONTACT, siteContactOrDefault, siteContactLinks } from '../siteContact.js'

// Bel ons anchor and the two-row contact footer follow the client's LocalGifts_Contactblok.html (1 Jan 2027).
// Contact details: one Admin setting for the website and every Selected email (client brief 31 Dec 2026, services/siteContent.service.js).
const serif="Georgia, 'Times New Roman', serif"
const sans='Arial, Helvetica, sans-serif'
const gold='#e6ca9d',paper='#fffdf7',ink='#090909',red='#d90821'
const fmt=(name)=>name.endsWith('.png')?'image/png':'image/jpeg'
const ART=new Map()
const art=(filename)=>{
 if(!/^[a-z0-9-]+\.(png|jpg)$/.test(filename))throw Error('Invalid artwork name')
 if(!ART.has(filename))ART.set(filename,readFileSync(new URL('./mail-art/'+filename,import.meta.url)))
 return ART.get(filename)
}
const asset=(filename,cid)=>({filename,cid:cid+'@selected.localgifts.nl',contentType:fmt(filename),content:art(filename)})
const mail=(partner,subject,body)=>'mailto:'+partner+'?subject='+encodeURIComponent(subject)+(body?'&body='+encodeURIComponent(body):'')
const presentation='role="presentation" cellpadding="0" cellspacing="0" border="0"'
const cidUrl=a=>'cid:'+a.cid
const inlineUrl=a=>'data:'+a.contentType+';base64,'+a.content.toString('base64')
const safe=s=>{if(typeof s!=='string'||/[\x00-\x1f\x7f]/.test(s))throw Error('Invalid header');return s}

function template(z,{ideas,call,contact:details=DEFAULT_SITE_CONTACT,followUp=null,envelope:envelopeArt=null}){
 const manual=false
 const info=siteContactOrDefault(details), partner=info.email, dial=info.phone, links=siteContactLinks(info)
 const v=z.invitation, name=v.name
 const greeting=v.greeting+',', line=v.single?'jij bent één':'jullie zijn één'
 const sender=v.sender||'Partnerteam', signature=v.signature||(v.sender?'Oprichter LocalGifts':'LocalGifts Selected')
 // followUp {subject, body}: the same email with its own subject and text in place of the introduction (client, 1 Jan 2027).
 const subject=safe(followUp?followUp.subject:subjectFor(z)), label=manual?'Reageer op de twee ideeën':v.cta
 const contact=mail(partner,'Geef Haarlem cadeau | '+name)
 const intro=followUp?followUp.body:v.intro,insert=manual?'In de bijlage vind je de twee ideeën.':''
 const assurance='Wij betalen de cadeaus, productie en promotie.'
 // envelopeArt: the generated named envelope (lib/selected/envelopeArt.js) for a business without the client's own file.
 const photoAsset=envelopeArt?{filename:'envelope.jpg',cid:'envelope-'+z.candidateId+'@selected.localgifts.nl',contentType:'image/jpeg',content:envelopeArt}:asset(z.slug+'.jpg','envelope-'+z.candidateId)
 const assets=[asset('localgifts.png','brand'),photoAsset,asset('contact.png','contact'),asset('call.png','call'),asset('mail.png','letter')]
 const [brand,photo,topPhone,lowerPhone,envelope]=assets.map(cidUrl)
 const headerSize=greeting.length<=15?'short':greeting.length<=21?'medium':'long'
 const giftNames=`${z.proposals[0].gift.name} · ${z.proposals[1].gift.name}`
 const preheader=followUp?followUp.body.split('\n')[0].slice(0,140):`${giftNames}. ${assurance}`
 const text=[`Geef Haarlem cadeau\n\n${greeting} ${line} van de 30.`,intro,giftNames,insert,
  manual?'Je kunt op deze mail reageren. Laat je liever terugbellen? Stuur dan je nummer en een handig moment mee.':`${label}\n${ideas}`,
  assurance,`${sender} · ${signature}`,`Bel ons op ${dial} of mail ${partner}.`,
  manual?'':`Laat je terugbellen\n${call}`,
  `${partner} · ${dial}\n${info.address} · ${links.webLabel}`].filter(Boolean).join('\n\n')
 // Text, button and contact links are independent of images. No CSS backgrounds, forms or scripts.
 const html=`<!doctype html>
<html lang="nl" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,address=no,email=no,date=no">
<meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${esc(subject)}</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
:root{color-scheme:dark;supported-color-schemes:dark}
body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table,td{mso-table-lspace:0;mso-table-rspace:0}img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic}a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important}
@media screen and (max-width:530px){
 .pad{padding-left:5.25%!important;padding-right:5.25%!important}
 .top{padding-top:10px!important;padding-bottom:4px!important}
 .logo{width:120px!important}.sel{font-size:11px!important;letter-spacing:1.55px!important;padding-left:9px!important}
 .contact{font-size:14px!important;padding:9px 13px!important}
 .kicker{font-size:12px!important;letter-spacing:1.6px!important;padding-top:1px!important;padding-bottom:14px!important}
 .title{font-size:46px!important;line-height:47px!important;letter-spacing:-1.85px!important}
 .short{font-size:46px!important;letter-spacing:-1.85px!important}.medium{font-size:35px!important;line-height:38px!important}.long{font-size:27px!important;line-height:32px!important;letter-spacing:-1px!important}
 .intro{font-size:17px!important;line-height:24px!important;padding-top:18px!important}
 .signature{padding:14px 0 20px!important;font-size:14px!important}.signature strong{font-size:18px!important}
 .cta{font-size:16px!important;line-height:21px!important;padding:16px 8px!important}
 .assure{font-size:13px!important;line-height:19px!important;padding:11px 0 12px!important}
 .links{font-size:15px!important}.bottom{padding-bottom:26px!important}
}
@media screen and (max-width:367px){.lg-pad{padding-left:3.5%!important;padding-right:3.5%!important}.lg-main{font-size:13px!important}.lg-meta{font-size:11px!important}}
@media screen and (max-width:305px){.lg-item{display:block!important;text-align:left!important;padding-left:0!important}}
@media screen and (max-width:374px){
 .title{font-size:38px!important;line-height:39px!important;letter-spacing:-1.5px!important}
 .short{font-size:38px!important;letter-spacing:-1.5px!important}.medium{font-size:30px!important;line-height:33px!important}.long{font-size:23px!important;line-height:26px!important;letter-spacing:-.7px!important}
 .logo{width:102px!important}.sel{font-size:10px!important;letter-spacing:1.25px!important;padding-left:6px!important}.contact{padding:8px 10px!important;font-size:13px!important}
 .intro{font-size:16px!important;line-height:22px!important}.cta{font-size:15px!important}.assure{font-size:12px!important}
}
</style></head>
<body bgcolor="${ink}" style="margin:0;padding:0;width:100%;background-color:${ink};color:${paper}">
<div style="display:none;font-size:1px;line-height:1px;color:${ink};max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${esc(preheader)}</div>
<table ${presentation} width="100%" bgcolor="${ink}" style="width:100%;border-collapse:collapse"><tr><td align="center" valign="top">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table ${presentation} width="100%" align="center" bgcolor="${ink}" style="margin:0 auto;width:100%;max-width:600px;table-layout:fixed;border-collapse:collapse">
<tr><td class="pad top" style="padding:18px 30px 6px">
<table ${presentation} width="100%"><tr>
<td valign="middle" align="left"><table ${presentation}><tr><td style="padding-right:9px"><img class="logo" width="168" alt="localgifts." src="${brand}" style="display:block;width:168px;height:auto;color:#ffffff;font:700 19px ${sans}"></td>
<td valign="middle"><span class="sel" style="display:inline-block;font:700 15px/18px ${sans};letter-spacing:2.1px;color:${gold};border-left:1px solid #695642;padding-left:14px">SELECTED</span></td></tr></table></td>
<td align="right" valign="middle"><a class="contact" href="${esc(contact)}" style="display:inline-block;color:${paper};font:700 17px/18px ${sans};text-decoration:none;padding:13px 20px;border:1px solid #514c46;border-radius:32px;white-space:nowrap"><img src="${topPhone}" width="15" height="15" alt="" style="display:inline-block;vertical-align:-2px">&nbsp; Contact</a></td>
</tr></table></td></tr>
<tr><td style="line-height:0;font-size:0"><a href="${esc(ideas)}" style="display:block;color:${gold};text-decoration:none"><img src="${photo}" width="600" alt="Persoonlijke uitnodiging voor ${esc(name)}" style="display:block;width:100%;max-width:600px;height:auto;border:0;color:${gold};font:italic 20px/28px ${serif}"></a></td></tr>
<tr><td class="pad bottom" style="padding:0 32px 38px">
<table ${presentation} width="100%" style="table-layout:fixed">
<tr><td class="kicker" style="padding:4px 0 20px;font:700 16px/19px ${sans};letter-spacing:2px;color:${gold}"><span style="color:#ff3343;letter-spacing:0">━━</span>&nbsp;&nbsp;GEEF HAARLEM CADEAU</td></tr>
<tr><td><h1 class="title" style="margin:0;color:${paper};font-family:${serif};font-size:64px;line-height:65px;font-weight:700;letter-spacing:-2.6px;mso-line-height-rule:exactly;overflow-wrap:anywhere"><span class="${headerSize}" style="font-size:${({short:64,medium:50,long:39})[headerSize]}px;line-height:1.02;letter-spacing:${headerSize==='long'?'-1.3':'-2'}px">${esc(greeting)}</span><br>${line}<br>van de <span style="font-style:italic;font-weight:400;color:${gold};border-bottom:4px double #dd1227;line-height:0.92">30</span><span style="color:#f22838">.</span></h1></td></tr>
<tr><td class="intro" style="padding:25px 0 0;font:400 21px/31px ${sans};color:#e4e0dc">${esc(intro).replace(/\n/g,'<br>')}${insert?'<br><span style="color:#e6ca9d">'+esc(insert)+'</span>':''}</td></tr>
<tr><td class="signature" style="padding:18px 0 26px;color:#b5b1ad;font:400 17px/23px ${sans}"><strong style="font-weight:700;font-size:22px;color:${paper}">${esc(sender)}</strong>&nbsp;&nbsp; ${esc(signature)}</td></tr>
<tr><td><table ${presentation} width="100%"><tr><td align="center" bgcolor="${red}" style="border-radius:11px;mso-padding-alt:18px 10px">
<a class="cta" href="${esc(ideas)}" style="display:block;border-radius:11px;padding:18px 10px;color:#ffffff;font:700 20px/25px ${sans};text-decoration:none;text-align:center"><img src="${envelope}" width="20" height="20" alt="" style="display:inline-block;vertical-align:-4px">&nbsp;&nbsp;${esc(label)}</a>
</td></tr></table></td></tr>
<tr><td align="center" class="assure" style="padding:15px 0 16px;color:#d7d1ca;font:400 17px/23px ${sans}"><span style="color:${gold}">&#10003;&nbsp;</span> ${assurance}</td></tr>
<tr><td><table ${presentation} width="100%"><tr>
<td align="left"><a data-lg-call="direct" href="${esc(links.tel)}" style="display:inline-block;font:700 16px/44px ${sans};color:#f2d9a6;text-decoration:none;white-space:nowrap"><img src="${lowerPhone}" width="17" height="17" border="0" alt="" aria-hidden="true" style="border:0;display:inline-block;vertical-align:-3px;margin-right:8px">Bel ons</a></td>
<td align="right"><a class="links" href="${esc(call)}" style="display:inline-block;padding:8px 0;font:700 18px/22px ${sans};color:${gold};text-decoration:none">Laat je terugbellen</a></td>
</tr></table></td></tr>
<tr><td style="padding:11px 0 0"><table ${presentation} width="100%" style="width:100%;border-collapse:collapse">
<tr><td style="border-top:1px solid #625f5a;padding:9px 0 4px"><table ${presentation} width="100%" style="width:100%;border-collapse:collapse"><tr>
<td class="lg-item" align="left" valign="middle" style="text-align:left"><a class="lg-main" href="${esc(links.mailto)}" style="display:inline-block;font:600 15px/30px ${sans};color:#ffffff;text-decoration:none;white-space:nowrap"><img src="${envelope}" alt="" aria-hidden="true" width="18" height="18" border="0" style="border:0;display:inline-block;width:18px;height:18px;vertical-align:-4px;margin-right:6px">${esc(partner)}</a></td>
<td class="lg-item" align="right" valign="middle" style="text-align:right;padding-left:6px"><a class="lg-main" href="${esc(links.tel)}" style="display:inline-block;font:600 15px/30px ${sans};color:#ffffff;text-decoration:none;white-space:nowrap"><img src="${topPhone}" alt="" aria-hidden="true" width="18" height="18" border="0" style="border:0;display:inline-block;width:18px;height:18px;vertical-align:-4px;margin-right:6px">${esc(dial)}</a></td>
</tr></table></td></tr>
<tr><td><table ${presentation} width="100%" style="width:100%;border-collapse:collapse"><tr>
<td class="lg-item lg-meta" align="left" valign="top" style="font:400 12px/18px ${sans};color:#d4d1cd;text-align:left">${esc(info.address)}</td>
<td class="lg-item lg-meta" align="right" valign="top" style="font:400 12px/18px ${sans};color:#d4d1cd;text-align:right;padding-left:6px"><a class="lg-meta" href="${esc(links.web)}" style="font:400 12px/18px ${sans};color:#d4d1cd;text-decoration:none;white-space:nowrap">${esc(links.webLabel)}</a></td>
</tr></table></td></tr>
</table></td></tr>
</table></td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`
 return {fromName:`${z.invitation.sender==="Clement"?"Clement":"Partnerteam"} | LocalGifts Selected`,replyTo:partner,subject,text,html,attachments:assets}
}

/**
 * The invitation email for one invitation record. `ideas` / `call` are the personal link with #ideeen / #bellen. `contact`: the
 * Admin contact details (defaults when left out).
 */
export function invitationEmail(z,{link,contact,envelope=null}){
 return template(z,{ideas:link+'#ideeen',call:link+'#bellen',contact,envelope})
}

/** Follow-up email (client, 1 Jan 2027): the same layout and the same personal link, with its own subject and text. */
export function followUpEmail(z,{link,contact,subject,body,envelope=null}){
 return template(z,{ideas:link+'#ideeen',call:link+'#bellen',contact,followUp:{subject,body},envelope})
}

/** Staff preview of a follow-up: data-URL images, links disabled. */
export function followUpPreviewHtml(z,{contact,subject,body,envelope=null}={}){
 return previewOf(template(z,{ideas:'#ideeen',call:'#bellen',contact,followUp:{subject,body},envelope}))
}

function previewOf(m){
 let html=m.html
 for(const a of m.attachments)html=html.replaceAll(cidUrl(a),inlineUrl(a))
 return {subject:m.subject,html:html.replace(/href="(?:mailto:|tel:|https?:\/\/)[^"]*"/g,'href="#contact"')}
}

/** Staff preview: inline images as data URLs and every link disabled (nothing can be opened or sent from the preview). */
export function invitationPreviewHtml(z,{contact,envelope=null}={}){
 return previewOf(template(z,{ideas:'#ideeen',call:'#bellen',contact,envelope}))
}
