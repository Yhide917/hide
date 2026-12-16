"use strict";
const CATS=[
  {id:"buy",name:"買い物",color:"#f2a65a"},
  {id:"left",name:"残り物",color:"#7fd6a4"},
  {id:"due",name:"賞味期限",color:"#f2786b"},
  {id:"msg",name:"伝言",color:"#8fb8e8"},
];
const KEY="fridge-memo-v1";
let state=load();
let selectedCat="buy";

function seed(){
  return {theme:"dark",items:[
    {id:id(),cat:"buy",text:"牛乳",done:false},
    {id:id(),cat:"buy",text:"卵",done:false},
    {id:id(),cat:"left",text:"カレー 2人分",done:false},
    {id:id(),cat:"due",text:"ヨーグルト",due:tomorrow(),done:false},
    {id:id(),cat:"msg",text:"帰り少し遅い",done:false},
  ],photo:""};
}
function id(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function tomorrow(){const d=new Date();d.setDate(d.getDate()+1);return d.toISOString().slice(0,10)}
function load(){
  try{const s=JSON.parse(localStorage.getItem(KEY));if(s&&Array.isArray(s.items))return s;}catch(e){}
  return seed();
}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){alert("保存できませんでした。写真が大きすぎるかもしれません。");}}

function dueLabel(due){
  if(!due)return "";
  const today=new Date();today.setHours(0,0,0,0);
  const d=new Date(due+"T00:00:00");
  const diff=Math.round((d-today)/86400000);
  if(diff<0)return "期限切れ";
  if(diff===0)return "今日まで";
  if(diff===1)return "明日まで";
  return (d.getMonth()+1)+"/"+d.getDate()+"まで";
}

function render(){
  document.body.classList.toggle("light",state.theme==="light");
  document.getElementById("themeBtn").textContent=state.theme==="light"?"☾":"☀";
  const wrap=document.getElementById("sections");
  wrap.innerHTML="";

  // 飾る写真
  const frame=document.createElement("section");
  frame.className="photo-frame";
  if(state.photo){
    frame.innerHTML='<img alt="飾った写真"><button class="photo-del" type="button" aria-label="写真を消す">×</button>';
    frame.querySelector("img").src=state.photo;
    frame.querySelector(".photo-del").onclick=()=>{state.photo="";save();render();};
  }else{
    frame.innerHTML='<button class="photo-add" type="button">＋ 写真を飾る</button>';
    frame.querySelector(".photo-add").onclick=()=>document.getElementById("photoInput").click();
  }
  wrap.appendChild(frame);

  for(const cat of CATS){
    const card=document.createElement("section");
    card.className="card";
    const h=document.createElement("h2");
    h.innerHTML='<span class="dot"></span>';
    h.querySelector(".dot").style.background=cat.color;
    h.append(document.createTextNode(cat.name));
    card.appendChild(h);
    const items=state.items.filter(i=>i.cat===cat.id);
    if(!items.length){
      const p=document.createElement("p");p.className="empty";p.textContent="なし";card.appendChild(p);
    }
    for(const item of items){
      const row=document.createElement("div");
      row.className="item"+(item.done?" done":"");
      const check=document.createElement("button");
      check.type="button";check.className="check";check.textContent=item.done?"✓":"";
      check.setAttribute("aria-label","終わった");
      check.onclick=()=>{item.done=!item.done;save();render();};
      const label=document.createElement("span");label.className="label";label.textContent=item.text;
      row.append(check,label);
      if(item.due){
        const due=document.createElement("span");
        const txt=dueLabel(item.due);
        due.className="due"+((txt==="今日まで"||txt==="明日まで"||txt==="期限切れ")?" soon":"");
        due.textContent=txt;row.appendChild(due);
      }
      const del=document.createElement("button");
      del.type="button";del.className="del";del.textContent="×";del.setAttribute("aria-label","消す");
      del.onclick=()=>{state.items=state.items.filter(i=>i.id!==item.id);save();render();};
      row.appendChild(del);
      card.appendChild(row);
    }
    wrap.appendChild(card);
  }
  document.getElementById("clearDone").style.display=state.items.some(i=>i.done)?"block":"none";
}

function renderChips(){
  const chips=document.getElementById("chips");
  chips.innerHTML="";
  for(const cat of CATS){
    const b=document.createElement("button");
    b.type="button";b.className="chip"+(cat.id===selectedCat?" on":"");b.textContent=cat.name;
    b.onclick=()=>{selectedCat=cat.id;renderChips();};
    chips.appendChild(b);
  }
  document.getElementById("dateField").hidden=selectedCat!=="due";
}

document.getElementById("themeBtn").onclick=()=>{
  state.theme=state.theme==="light"?"dark":"light";save();render();
};
document.getElementById("addBtn").onclick=()=>{
  document.getElementById("sheetWrap").hidden=false;renderChips();
  setTimeout(()=>document.getElementById("textInput").focus(),60);
};
function closeSheet(){document.getElementById("sheetWrap").hidden=true;}
document.getElementById("cancelBtn").onclick=closeSheet;
document.getElementById("backdrop").onclick=closeSheet;
document.getElementById("addForm").onsubmit=e=>{
  e.preventDefault();
  const text=document.getElementById("textInput").value.trim();
  if(!text)return;
  const item={id:id(),cat:selectedCat,text,done:false};
  if(selectedCat==="due"){
    const due=document.getElementById("dateInput").value;
    if(due)item.due=due;
  }
  state.items.push(item);save();
  document.getElementById("textInput").value="";
  document.getElementById("dateInput").value="";
  closeSheet();render();
};
document.getElementById("clearDone").onclick=()=>{
  state.items=state.items.filter(i=>!i.done);save();render();
};

// 写真を飾る（端末に保存）
document.getElementById("photoInput").onchange=e=>{
  const file=e.target.files&&e.target.files[0];
  e.target.value="";
  if(!file)return;
  const img=new Image();
  const url=URL.createObjectURL(file);
  img.onload=()=>{
    const max=900;
    const scale=Math.min(1,max/Math.max(img.width,img.height));
    const canvas=document.createElement("canvas");
    canvas.width=Math.round(img.width*scale);
    canvas.height=Math.round(img.height*scale);
    canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);
    URL.revokeObjectURL(url);
    state.photo=canvas.toDataURL("image/jpeg",0.82);
    save();render();
  };
  img.src=url;
};

const q=new URLSearchParams(location.search);
if(q.get("theme")==="light"||q.get("theme")==="dark")state.theme=q.get("theme");
render();
if("serviceWorker" in navigator){navigator.serviceWorker.register("sw.js").catch(()=>{});}
