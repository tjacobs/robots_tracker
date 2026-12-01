const metrics=[
  {key:"robotsDeployed",label:"ROBOTS DEPLOYED",type:"count"},
  {key:"robotsBuilt",label:"ROBOTS BUILT",type:"count"},
  {key:"monthsSinceLaunch",label:"MONTHS DEPLOYED",type:"count"},
  {key:"price",label:"PRICE",type:"money"},
  {key:"funding",label:"FUNDING",type:"money"}
];

const metricDescriptions={
  "robotsBuilt":"Number of completed robots built. * estimated; + lower bound.",
  "robotsDeployed":"Robots at outside customers, excluding internal tests. * estimated; + lower bound.",
  "monthsSinceLaunch":"Elapsed months since first documented external deployment; automatically calculated where an initial date is known. + lower bound.",
  "price":"Current listed purchase price.",
  "funding":"Amount of funding raised so far.",
  "location":"Headquarters city for each robotics company. Select a robot to view the source."
};

let headquarters,companyBadges,companyColors,estimateReasons,estimateSources,metricSources,companies;

const today=new Date();

let active="robotsDeployed";
let selected=null;
const groupsEl=document.querySelector("#groups");
const drawerRoot=document.querySelector("#drawerRoot");

function money(v){
  if(v==null)return"";
  if(v>=1e9)return"$"+(v/1e9).toFixed(v%1e9===0?0:2).replace(/\.00$/,"")+"B";
  if(v>=1e6)return"$"+(v/1e6).toFixed(v%1e6===0?0:1).replace(/\.0$/,"")+"M";
  if(v>=1e3)return"$"+Math.round(v/1e3)+"K";
  return"$"+v.toLocaleString();
}
function metric(){return metrics.find(m=>m.key===active)}
function metricValue(c,key){
  if(key!=="monthsSinceLaunch"||!c.deployedSince)return c[key];
  const [year,month,day]=c.deployedSince.split("-").map(Number);
  const months=(today.getFullYear()-year)*12+today.getMonth()+1-month-(day&&today.getDate()<day?1:0);
  return Math.max(0,months);
}
function statusFor(c,key=active){
  if(c.status?.[key])return c.status[key];
  if(c.estimate?.[key])return"estimated";
  return metricValue(c,key)==null?"unknown":"confirmed";
}
function labelFor(c,key=active){
  const st=statusFor(c,key),m=metrics.find(x=>x.key===key),v=metricValue(c,key);
  if(st==="na")return"N/A";
  if(v==null)return key==="robotsBuilt"&&(c.name==="Tesla"||c.name==="1X")?"N/D":"";
  let out;
  if(key==="funding") out=money(v);
  else if(key==="price"){
    const k=v/1000;
    out="$"+k.toLocaleString(undefined,{maximumFractionDigits:k<1?3:2})+"K";
  } else out=m.type==="money"?money(v):v.toLocaleString();
  if(c.greaterThan?.[key])out=">"+out;
  if(c.lowerBound?.[key])out+="+";
  if(c.estimate?.[key])out+="*";
  return out;
}
function changeBadgeFor(c,key){
  return c.latestUpdate?.key===key?'<span class="change-badge">UPDATED</span>':"";
}
function detailNoteFor(c,key){
  const notes=[];
  if(c.estimate?.[key])notes.push("Approximate estimate; review underlying source");
  else if(c.lowerBound?.[key])notes.push("Source-backed lower bound");
  else if(c.greaterThan?.[key])notes.push("Reported as greater than this value");
  else if(statusFor(c,key)==="na")notes.push("Not applicable / not publicly for sale");
  else if(metricValue(c,key)==null)notes.push("Not publicly disclosed / unverified");
  else notes.push("Company-disclosed or externally documented");
  if(c.metricNotes?.[key])notes.push(c.metricNotes[key]);
  return notes.join(" · ");
}
function evidenceFor(c,key){
  const reason=c.estimate?.[key]?(estimateReasons[c.name]?.[key]||""):"";
  const links=[
    ...(c.estimate?.[key]?(estimateSources[c.name]?.[key]||[]):[]),
    ...(metricSources[c.name]?.[key]||[])
  ].filter((link,i,arr)=>arr.findIndex(x=>x.url===link.url)===i);
  if(!links.length&&!reason)return"";
  return '<div class="estimate-basis">'+
    (reason?'<div class="estimate-reason">'+reason+'</div>':"")+
    (links.length?'<div class="estimate-links">'+links.map(link=>'<a href="'+link.url+'" target="_blank" rel="noreferrer">'+link.label+' ↗</a>').join("")+'</div>':"")+
    '</div>';
}

function handleImageError(img){
  if(img.dataset.fallback && img.dataset.fallbackUsed!=="1"){
    img.dataset.fallbackUsed="1";
    img.src=img.dataset.fallback;
    return;
  }
  img.closest(".product-strip, .drawer-product-image")?.remove();
}

function snapshotBarHeights(){
  const snap={};
  document.querySelectorAll(".company[data-company] .bar").forEach(bar=>{
    const company=bar.closest(".company")?.dataset.company;
    if(company)snap[company]=bar.getBoundingClientRect().height;
  });
  return snap;
}

function sortedRows(group,visibleCompanies){
  return visibleCompanies
    .filter(c=>c.group===group)
    .sort((a,b)=>{
      const sortKey=active==="location"?"robotsDeployed":active;
      const av=typeof metricValue(a,sortKey)==="number"?metricValue(a,sortKey):-Infinity;
      const bv=typeof metricValue(b,sortKey)==="number"?metricValue(b,sortKey):-Infinity;
      if(group==="HUMANOID"&&sortKey==="robotsDeployed"&&av===bv){
        const order={"Tesla":0,"Figure":1,"1X":2};
        const ao=order[a.name]??99,bo=order[b.name]??99;
        if(ao!==bo)return ao-bo;
      }
      return (bv-av)||a.name.localeCompare(b.name);
    });
}

function render(animateFrom=null){
  const note=document.querySelector(".metric-note");
  if(note){
    note.textContent=metricDescriptions[active]||"";
  }
  document.querySelectorAll(".tab").forEach(b=>b.classList.toggle("active",b.dataset.metric===active));

  const visibleCompanies=companies;
  const scaledHeight=(v,groupRows,group)=>{
    if(typeof v!=="number"||v<=0)return 0;
    const groupVals=groupRows.map(c=>metricValue(c,active)).filter(x=>typeof x==="number"&&x>0);
    const humanoidDeployed=group==="HUMANOID"&&active==="robotsDeployed";
    const groupMax=humanoidDeployed?Math.max(...groupVals,25):Math.max(...groupVals,1);
    const minHeight=humanoidDeployed?1:8;
    return Math.max(minHeight,v/groupMax*100);
  };

  const locationMode=active==="location";
  groupsEl.innerHTML=["HOME SEMI-HUMANOIDS","INDUSTRIAL SEMI-HUMANOIDS","HUMANOID","COMPACT ROBOTS"].map(group=>{
    const rows=sortedRows(group,visibleCompanies);
    const count=rows.length;
    const header='<div class="group-label">'+group+'</div>';
    const cards=rows.map(c=>{
      const color=companyColors[c.name]||"#d9dee3";
      const chartImage=c.image?'<div class="product-strip"><img class="chart-product-image" src="'+c.image+'" alt="" loading="lazy" data-fallback="'+(c.imageFallback||"")+'" onerror="handleImageError(this)"></div>':"";
      if(locationMode){
        const hq=headquarters[c.name];
        const place=hq?.city||"Unverified";
        const region=hq?.region||"Headquarters not confirmed";
        return '<button class="company location-company" data-company="'+c.name+'" style="--company-color:'+color+'"><div class="location-panel"><span class="location-pin" aria-hidden="true">📍</span><span class="location-city">'+place+'</span><span class="location-region">'+region+'</span></div><div class="company-brand"><div class="company-name">'+(c.shortName||c.name)+'</div>'+(c.latestUpdate?'<span class="company-update">UPDATED</span>':"")+'<div class="product-name">'+(c.product||"&nbsp;")+'</div></div>'+chartImage+'</button>';
      }
      const v=metricValue(c,active),st=statusFor(c),height=scaledHeight(v,rows,group);
      const initial=animateFrom&&animateFrom[c.name]!=null?animateFrom[c.name]+"px":height+"%";
      return '<button class="company" data-company="'+c.name+'" style="--company-color:'+color+'"><div class="value">'+labelFor(c)+'</div><div class="bar-stage"><div class="bar '+st+'" data-target-height="'+height+'" style="height:'+initial+'"></div></div><div class="company-brand"><div class="company-name">'+(c.shortName||c.name)+'</div>'+(c.latestUpdate?'<span class="company-update">UPDATED</span>':"")+'<div class="product-name">'+(c.product||"&nbsp;")+'</div></div>'+chartImage+'</button>';
    }).join("");
    const estimateNote=!locationMode&&rows.some(c=>c.estimate?.[active])?'<div class="group-estimate-note">* estimated</div>':"";
    const barsClass=locationMode?"bars location-bars":"bars";
    return '<section class="group">'+header+'<div class="'+barsClass+'" style="--count:'+count+'">'+cards+'</div>'+estimateNote+'</section>';
  }).join("");

  document.querySelectorAll(".company").forEach(b=>b.onclick=()=>{
    selected=companies.find(c=>c.name===b.dataset.company);
    renderDrawer();
  });
  if(animateFrom){
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      document.querySelectorAll(".bar[data-target-height]").forEach(bar=>{
        bar.style.height=bar.dataset.targetHeight+"%";
      });
    }));
  }
}
function renderDrawer(){
  if(!selected){drawerRoot.innerHTML="";return}
  const color=companyColors[selected.name]||"#d9dee3";
  const hq=headquarters[selected.name];
  drawerRoot.innerHTML=`<div class="backdrop"></div><aside class="drawer" style="--company-color:${color}"><button class="drawer-close">×</button><div class="drawer-kicker">${selected.group}</div><h2>${selected.name}</h2><p class="drawer-product">${selected.product||"Product not yet recorded"}</p>${selected.latestUpdate?`<div class="latest-update"><strong>UPDATED NOV 30, 2026</strong><p>${selected.latestUpdate.summary}</p><a href="${selected.latestUpdate.url}" target="_blank" rel="noreferrer">Source ↗</a></div>`:""}${selected.image?`<div class="drawer-product-image" style="--image-fit:${selected.imageFit||"cover"}"><img src="${selected.image}" alt="${selected.name} ${selected.product||"robot"}" loading="lazy" data-fallback="${selected.imageFallback||""}" onerror="handleImageError(this)"></div>`:""}${selected.productUrl?`<a class="product-link" href="${selected.productUrl}" target="_blank" rel="noreferrer">View product page <span>↗</span></a>`:""}${selected.additionalProducts?.length?`<div class="additional-products"><div class="source-title">ADDITIONAL PRODUCTS</div>${selected.additionalProducts.map(p=>`<div class="additional-product"><a href="${p.url}" target="_blank" rel="noreferrer">${p.name} ↗</a><strong>${p.price}</strong><small>${p.availability}</small></div>`).join("")}</div>`:""}<div class="detail-grid"><div class="detail-row"><span>HEADQUARTERS</span><strong>${hq?`${hq.city}, ${hq.region}`:"Not verified"}</strong><small>${hq?.source?`<a href="${hq.source}" target="_blank" rel="noreferrer">Headquarters source ↗</a>`:"No reliable headquarters source yet"}</small></div>${metrics.map(m=>`<div class="detail-row"><span>${m.label}</span><strong>${labelFor(selected,m.key)||"Not disclosed"}${changeBadgeFor(selected,m.key)}</strong><small>${detailNoteFor(selected,m.key)}${evidenceFor(selected,m.key)}</small></div>`).join("")}</div><div class="source-block"><div class="source-title">SOURCES</div>${selected.sources?.length?selected.sources.map(s=>`<a href="${s.url}" target="_blank" rel="noreferrer">${s.label}<span>↗</span></a>`).join(""):'<div class="no-source">No verified public source added yet.</div>'}</div></aside>`;
  document.querySelector(".drawer-close").onclick=closeDrawer;
  document.querySelector(".backdrop").onclick=closeDrawer;
}
function closeDrawer(){selected=null;renderDrawer()}
async function init(){
  try {
    const response=await fetch("./robots.json",{cache:"no-cache"});
    if(!response.ok)throw new Error("HTTP "+response.status);
    const data=await response.json();
    ({headquarters,companyBadges,companyColors,estimateReasons,estimateSources,metricSources,companies}=data);
    if(!Array.isArray(companies))throw new Error("Invalid tracker data");
    document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>{
      const snap=snapshotBarHeights();
      active=b.dataset.metric;
      render(snap);
    });
    document.addEventListener("keydown",e=>{
      if(e.key==="Escape"&&selected) closeDrawer();
    });
    render();
  }catch(error){
    console.error("Unable to load robot tracker data",error);
    groupsEl.textContent="Unable to load robot data. Please refresh the page.";
  }
}
init();
